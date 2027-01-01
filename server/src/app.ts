import Fastify, { FastifyError, FastifyInstance, FastifyReply, FastifyRequest } from 'fastify';
import { dump } from 'js-yaml';

import {
  computeConfigVersion,
  DashboardConfigSchema,
  omitBlankBackgroundImages,
} from '../../src/app/core/models/dashboard.models';

import { deleteBackup, listBackups, readBackup } from './backups';
import { readConfigVersion, writeConfigAtomically } from './write-config';
import { DEFAULT_STATUS_CHECK_INTERVAL_MS, StatusPoller } from './status-poller';

export interface AppOptions {
  configWriteToken: string;
  targetPath: string;
  /** Max request body size in bytes. Defaults to 256KB — generous for a dashboard config JSON. */
  bodyLimit?: number;
  /** Owns the cached app statuses served by GET /api/status. Optional for tests of other routes. */
  statusPoller?: StatusPoller;
  /** A public demo: nothing here can be written, and visitors' changes stay in their browsers. */
  demoMode?: boolean;
}

const DEFAULT_BODY_LIMIT = 256 * 1024;

/** Mirrors src/app/core/services/yaml-parser.service.ts's ParseError shape (see design.md). */
interface ParseError {
  path: string[];
  message: string;
  code?: string;
}

const CONFIG_TOKEN_HEADER = 'x-config-token';

/** Builds the sidecar's Fastify instance. Everything that reads or changes a file needs the token. */
export function buildApp({
  configWriteToken,
  targetPath,
  bodyLimit = DEFAULT_BODY_LIMIT,
  statusPoller,
  demoMode = false,
}: AppOptions): FastifyInstance {
  const app = Fastify({ logger: false, bodyLimit });

  // Runs before Fastify parses the body, so an unauthorized request never has its payload read. An
  // unset token never matches, so a token-less sidecar 401s everything instead of becoming writable.
  const requireToken = async (request: FastifyRequest, reply: FastifyReply): Promise<void> => {
    const provided = request.headers[CONFIG_TOKEN_HEADER];
    if (demoMode || !configWriteToken || provided !== configWriteToken) {
      await reply.code(401).send({ status: 'unauthorized' });
    }
  };

  // Saves and deletions run one at a time: saves share the temporary path, and pruning lists files.
  let queue: Promise<unknown> = Promise.resolve();
  const enqueue = <T>(task: () => Promise<T>): Promise<T> => {
    const result = queue.then(task);
    queue = result.catch(() => undefined);
    return result;
  };

  // Normalizes Fastify's own body-parsing failures (oversized payload, malformed JSON) into the
  // same response shapes the route handler uses, instead of leaking Fastify's default error format.
  app.setErrorHandler((error: FastifyError, _request, reply) => {
    if (error.code === 'FST_ERR_CTP_BODY_TOO_LARGE') {
      return reply.code(413).send({ status: 'error', message: error.message });
    }
    if (error.statusCode === 400) {
      return reply
        .code(400)
        .send({ status: 'invalid', errors: [{ path: [], message: error.message }] });
    }
    const statusCode = error.statusCode ?? 500;
    if (statusCode < 500) {
      return reply.code(statusCode).send({ status: 'error', message: error.message });
    }
    // The message can carry server paths: it goes to the log only.
    console.error('Request failed:', error);
    return reply.code(statusCode).send({ status: 'error', message: 'Internal server error.' });
  });

  // Unauthenticated and read-only: exposes only { status, checkedAt } per app id — no URLs or
  // other config data, mirroring the already-public GET /config/dashboard.yaml.
  app.get('/api/status', async (_request, reply) => {
    return reply.code(200).send({
      intervalMs: statusPoller?.getIntervalMs() ?? DEFAULT_STATUS_CHECK_INTERVAL_MS,
      apps: statusPoller?.getStatuses() ?? {},
    });
  });

  // Unauthenticated and read-only: three booleans, so the app knows where to save and the editor can
  // disable Save and Restore up front. Never the token, nor any backup name, date or content.
  app.get('/api/capabilities', async (_request, reply) => {
    const hasBackups =
      !demoMode &&
      (await listBackups(targetPath).then(
        (backups) => backups.length > 0,
        () => false,
      ));
    const write = !demoMode && configWriteToken !== '';
    return reply.code(200).send({ write, hasBackups, demo: demoMode });
  });

  // These routes answer fixed messages: `fs` errors carry server paths.
  const failed = (reply: FastifyReply, message: string) =>
    reply.code(500).send({ status: 'error', message });

  app.get('/api/backups', { onRequest: requireToken }, async (_request, reply) => {
    try {
      return reply.code(200).send({ backups: await listBackups(targetPath) });
    } catch {
      return failed(reply, 'Unable to list the backups.');
    }
  });

  app.get<{ Params: { id: string } }>(
    '/api/backups/:id',
    { onRequest: requireToken },
    async (request, reply) => {
      try {
        const content = await readBackup(targetPath, request.params.id);
        if (!content) return reply.code(404).send({ status: 'not-found' });
        return reply.code(200).type('text/yaml; charset=utf-8').send(content);
      } catch {
        return failed(reply, 'Unable to read the backup.');
      }
    },
  );

  app.delete<{ Params: { id: string } }>(
    '/api/backups/:id',
    { onRequest: requireToken },
    async (request, reply) => {
      try {
        const deleted = await enqueue(() => deleteBackup(targetPath, request.params.id));
        if (!deleted) return reply.code(404).send({ status: 'not-found' });
        return reply.code(204).send();
      } catch {
        return failed(reply, 'Unable to delete the backup.');
      }
    },
  );

  app.post('/api/config', { onRequest: requireToken }, async (request, reply) => {
    const result = DashboardConfigSchema.safeParse(request.body);
    if (!result.success) {
      const errors: ParseError[] = result.error.issues.map((issue) => ({
        path: issue.path.map(String),
        message: issue.message,
        code: issue.code,
      }));
      return reply.code(400).send({ status: 'invalid', errors });
    }

    const canonicalConfig = {
      ...result.data,
      settings: omitBlankBackgroundImages(result.data.settings),
    };
    const yamlContent = dump(canonicalConfig, { lineWidth: -1, noRefs: true, sortKeys: false });

    const ifMatch = request.headers['if-match'];
    const createOnly = request.headers['if-none-match'] === '*';
    let conflict: { version: string | null } | undefined;

    try {
      const keep = result.data.settings.backups;
      // The check runs in the queue with the write, so no other save can land between them.
      conflict = await enqueue(async () => {
        if (ifMatch !== undefined || createOnly) {
          const version = await readConfigVersion(targetPath);
          const unchanged = createOnly ? version === null : ifMatch === `"${version}"`;
          if (!unchanged) return { version };
        }
        await writeConfigAtomically(targetPath, yamlContent, { keep });
        return undefined;
      });
    } catch (error) {
      console.error('Failed to save the configuration:', error);
      return reply.code(500).send({
        status: 'error',
        message: 'The configuration could not be saved. Check the server log.',
      });
    }

    if (conflict) return reply.code(412).send({ status: 'conflict', ...conflict });
    return reply.code(200).send({ status: 'saved', version: computeConfigVersion(yamlContent) });
  });

  return app;
}

import { mkdir, mkdtemp, readdir, readFile, rm, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';

import { load } from 'js-yaml';
import { afterEach, beforeEach, describe, expect, it, type MockInstance, vi } from 'vitest';

import { computeConfigVersion } from '../../src/app/core/models/dashboard.models';

import { buildApp } from './app';
import { CachedAppStatus, StatusPoller } from './status-poller';

const token = 'secret-token';

const validConfig = {
  metadata: { title: 'Mando', description: 'My Selfhosted Applications' },
  categories: [{ id: 'homelab', name: 'Homelab' }],
  applications: [
    {
      id: 'app1',
      name: 'App One',
      description: 'An app',
      url: 'https://example.com',
      icon: { type: 'name', value: 'app' },
      category: 'homelab',
    },
  ],
  bookmarks: [],
  settings: {},
};

describe('GET /api/status', () => {
  let dir: string;
  let targetPath: string;

  beforeEach(async () => {
    dir = await mkdtemp(join(tmpdir(), 'config-write-api-'));
    targetPath = join(dir, 'dashboard.yaml');
  });

  afterEach(async () => {
    await rm(dir, { recursive: true, force: true });
  });

  const pollerWith = (intervalMs: number, apps: Record<string, CachedAppStatus>): StatusPoller => ({
    start: vi.fn(),
    stop: vi.fn(),
    getIntervalMs: () => intervalMs,
    getStatuses: () => apps,
  });

  it('returns the cached statuses and the configured interval without any token header', async () => {
    const apps = { app1: { status: 'up' as const, checkedAt: '2026-01-01T00:00:00.000Z' } };
    const app = buildApp({
      configWriteToken: token,
      targetPath,
      statusPoller: pollerWith(30_000, apps),
    });

    const response = await app.inject({ method: 'GET', url: '/api/status' });

    expect(response.statusCode).toBe(200);
    expect(response.json()).toEqual({ intervalMs: 30_000, apps });
  });

  it('exposes only status and checkedAt per app — no url or other config fields', async () => {
    const app = buildApp({
      configWriteToken: token,
      targetPath,
      statusPoller: pollerWith(60_000, {
        app1: { status: 'down', checkedAt: '2026-01-01T00:00:00.000Z' },
      }),
    });

    const response = await app.inject({ method: 'GET', url: '/api/status' });

    const body = response.json();
    expect(Object.keys(body.apps.app1).sort()).toEqual(['checkedAt', 'status']);
    expect(response.body).not.toContain('url');
  });

  it('responds 200 with empty apps before any check has completed', async () => {
    const app = buildApp({
      configWriteToken: token,
      targetPath,
      statusPoller: pollerWith(60_000, {}),
    });

    const response = await app.inject({ method: 'GET', url: '/api/status' });

    expect(response.statusCode).toBe(200);
    expect(response.json()).toEqual({ intervalMs: 60_000, apps: {} });
  });

  it('responds 200 with the default interval when no poller is wired up', async () => {
    const app = buildApp({ configWriteToken: token, targetPath });

    const response = await app.inject({ method: 'GET', url: '/api/status' });

    expect(response.statusCode).toBe(200);
    expect(response.json()).toEqual({ intervalMs: 60_000, apps: {} });
  });
});

describe('POST /api/config — token auth', () => {
  let dir: string;
  let targetPath: string;

  beforeEach(async () => {
    dir = await mkdtemp(join(tmpdir(), 'config-write-api-'));
    targetPath = join(dir, 'dashboard.yaml');
  });

  afterEach(async () => {
    await rm(dir, { recursive: true, force: true });
  });

  it('rejects a request with no token header, without reaching the route handler', async () => {
    const app = buildApp({ configWriteToken: token, targetPath });

    const response = await app.inject({ method: 'POST', url: '/api/config', payload: validConfig });

    expect(response.statusCode).toBe(401);
    expect(response.json()).toEqual({ status: 'unauthorized' });
  });

  it('rejects a request with an incorrect token', async () => {
    const app = buildApp({ configWriteToken: token, targetPath });

    const response = await app.inject({
      method: 'POST',
      url: '/api/config',
      headers: { 'x-config-token': 'wrong' },
      payload: validConfig,
    });

    expect(response.statusCode).toBe(401);
  });

  it.each([
    ['no token header', undefined],
    ['an empty token header', ''],
    ['any non-empty token header', 'attacker-guess'],
  ])('401s %s when CONFIG_WRITE_TOKEN is unset', async (_label, headerValue) => {
    const app = buildApp({ configWriteToken: '', targetPath });

    const response = await app.inject({
      method: 'POST',
      url: '/api/config',
      ...(headerValue === undefined ? {} : { headers: { 'x-config-token': headerValue } }),
      payload: validConfig,
    });

    expect(response.statusCode).toBe(401);
    expect(response.json()).toEqual({ status: 'unauthorized' });
  });

  it('serves GET /api/status without CONFIG_WRITE_TOKEN being set', async () => {
    const app = buildApp({ configWriteToken: '', targetPath });

    const response = await app.inject({ method: 'GET', url: '/api/status' });

    expect(response.statusCode).toBe(200);
    expect(response.json()).toEqual({ intervalMs: 60_000, apps: {} });
  });
});

describe('GET /api/capabilities', () => {
  const targetPath = '/unused/dashboard.yaml';

  it('reports that writing is enabled when a token is configured, without exposing the token', async () => {
    const app = buildApp({ configWriteToken: token, targetPath });

    const response = await app.inject({ method: 'GET', url: '/api/capabilities' });

    expect(response.statusCode).toBe(200);
    expect(response.json()).toEqual({ write: true, hasBackups: false, demo: false });
    expect(response.body).not.toContain(token);
  });

  it('reports that writing is disabled when the token is unset, so the editor can disable Save', async () => {
    const app = buildApp({ configWriteToken: '', targetPath });

    const response = await app.inject({ method: 'GET', url: '/api/capabilities' });

    expect(response.statusCode).toBe(200);
    expect(response.json()).toEqual({ write: false, hasBackups: false, demo: false });
  });
});

describe('demo mode', () => {
  let dir: string;
  let targetPath: string;
  const headers = { 'x-config-token': token };
  const backup = 'dashboard-20260101-000000-aaaaaa.yaml';

  beforeEach(async () => {
    dir = await mkdtemp(join(tmpdir(), 'config-write-api-'));
    targetPath = join(dir, 'dashboard.yaml');
    await writeFile(targetPath, '# demo\n', 'utf8');
    await mkdir(join(dir, 'backups'));
    await writeFile(join(dir, 'backups', backup), '# old\n', 'utf8');
  });

  afterEach(async () => {
    await rm(dir, { recursive: true, force: true });
  });

  const start = () => buildApp({ configWriteToken: token, targetPath, demoMode: true });

  it.each([
    ['POST', '/api/config'],
    ['GET', '/api/backups'],
    ['GET', `/api/backups/${backup}`],
    ['DELETE', `/api/backups/${backup}`],
  ] as const)('rejects %s %s even with the configured token', async (method, url) => {
    const response = await start().inject({ method, url, headers, payload: validConfig });

    expect(response.statusCode).toBe(401);
    expect(await readFile(targetPath, 'utf8')).toBe('# demo\n');
    expect(await readFile(join(dir, 'backups', backup), 'utf8')).toBe('# old\n');
  });

  it('reports demo, no writing and no backups', async () => {
    const response = await start().inject({ method: 'GET', url: '/api/capabilities' });

    expect(response.json()).toEqual({ write: false, hasBackups: false, demo: true });
  });
});

describe('POST /api/config — schema validation and write', () => {
  let dir: string;
  let targetPath: string;

  beforeEach(async () => {
    dir = await mkdtemp(join(tmpdir(), 'config-write-api-'));
    targetPath = join(dir, 'dashboard.yaml');
  });

  afterEach(async () => {
    await rm(dir, { recursive: true, force: true });
  });

  it('accepts a valid config, writes it as YAML, and reports saved', async () => {
    const app = buildApp({ configWriteToken: token, targetPath });

    const response = await app.inject({
      method: 'POST',
      url: '/api/config',
      headers: { 'x-config-token': token },
      payload: validConfig,
    });

    expect(response.statusCode).toBe(200);
    expect(response.json()).toEqual({ status: 'saved', version: expect.any(String) });

    const written = load(await readFile(targetPath, 'utf8'));
    expect(written).toMatchObject({
      metadata: validConfig.metadata,
      applications: [expect.objectContaining({ id: 'app1', category: 'homelab' })],
    });
  });

  it('accepts the committed example configuration and writes every field of it', async () => {
    const exampleText = await readFile(
      fileURLToPath(new URL('../../config/dashboard.example.yaml', import.meta.url)),
      'utf8',
    );
    const example = load(exampleText) as object;
    const app = buildApp({ configWriteToken: token, targetPath });

    const response = await app.inject({
      method: 'POST',
      url: '/api/config',
      headers: { 'x-config-token': token },
      payload: example,
    });

    expect(response.statusCode).toBe(200);
    expect(load(await readFile(targetPath, 'utf8'))).toMatchObject(example);
  });

  it('omits a blank background image override instead of writing it verbatim', async () => {
    const app = buildApp({ configWriteToken: token, targetPath });
    const configWithBlankBackground = {
      ...validConfig,
      settings: { lightBackgroundImage: '', darkBackgroundImage: '   ' },
    };

    const response = await app.inject({
      method: 'POST',
      url: '/api/config',
      headers: { 'x-config-token': token },
      payload: configWithBlankBackground,
    });

    expect(response.statusCode).toBe(200);
    const written = load(await readFile(targetPath, 'utf8')) as { settings: object };
    expect(written.settings).not.toHaveProperty('lightBackgroundImage');
    expect(written.settings).not.toHaveProperty('darkBackgroundImage');
  });

  it('keeps a non-blank background image override', async () => {
    const app = buildApp({ configWriteToken: token, targetPath });
    const configWithCustomBackground = {
      ...validConfig,
      settings: { lightBackgroundImage: 'custom-light.jpg' },
    };

    await app.inject({
      method: 'POST',
      url: '/api/config',
      headers: { 'x-config-token': token },
      payload: configWithCustomBackground,
    });

    const written = load(await readFile(targetPath, 'utf8')) as {
      settings: { lightBackgroundImage: string };
    };
    expect(written.settings.lightBackgroundImage).toBe('custom-light.jpg');
  });

  it('writes a vertical layout verbatim', async () => {
    const app = buildApp({ configWriteToken: token, targetPath });

    const response = await app.inject({
      method: 'POST',
      url: '/api/config',
      headers: { 'x-config-token': token },
      payload: { ...validConfig, settings: { layout: 'vertical' } },
    });

    expect(response.statusCode).toBe(200);
    const written = load(await readFile(targetPath, 'utf8')) as { settings: { layout: string } };
    expect(written.settings.layout).toBe('vertical');
  });

  it('writes the horizontal layout when the payload does not name one', async () => {
    const app = buildApp({ configWriteToken: token, targetPath });

    await app.inject({
      method: 'POST',
      url: '/api/config',
      headers: { 'x-config-token': token },
      payload: { ...validConfig, settings: {} },
    });

    const written = load(await readFile(targetPath, 'utf8')) as { settings: { layout: string } };
    expect(written.settings.layout).toBe('horizontal');
  });

  it('rejects an unknown layout with its path and writes nothing', async () => {
    const app = buildApp({ configWriteToken: token, targetPath });

    const response = await app.inject({
      method: 'POST',
      url: '/api/config',
      headers: { 'x-config-token': token },
      payload: { ...validConfig, settings: { layout: 'sideways' } },
    });

    expect(response.statusCode).toBe(400);
    expect(response.json().errors).toEqual(
      expect.arrayContaining([expect.objectContaining({ path: ['settings', 'layout'] })]),
    );
    await expect(readFile(targetPath, 'utf8')).rejects.toThrow(/ENOENT/);
  });

  it.each(['auto', 'light', 'catppuccin-mocha'])('writes the %s theme verbatim', async (theme) => {
    const app = buildApp({ configWriteToken: token, targetPath });

    const response = await app.inject({
      method: 'POST',
      url: '/api/config',
      headers: { 'x-config-token': token },
      payload: { ...validConfig, settings: { theme } },
    });

    expect(response.statusCode).toBe(200);
    expect(await readFile(targetPath, 'utf8')).toContain(`theme: ${theme}\n`);
  });

  it('rejects an unknown theme with its path and writes nothing', async () => {
    const app = buildApp({ configWriteToken: token, targetPath });

    const response = await app.inject({
      method: 'POST',
      url: '/api/config',
      headers: { 'x-config-token': token },
      payload: { ...validConfig, settings: { theme: 'neon' } },
    });

    expect(response.statusCode).toBe(400);
    expect(response.json().errors).toEqual(
      expect.arrayContaining([expect.objectContaining({ path: ['settings', 'theme'] })]),
    );
    await expect(readFile(targetPath, 'utf8')).rejects.toThrow(/ENOENT/);
  });

  it('rejects a semantically invalid config (dangling category reference) and writes nothing', async () => {
    const app = buildApp({ configWriteToken: token, targetPath });
    const invalidConfig = {
      ...validConfig,
      applications: [{ ...validConfig.applications[0], category: 'ghost' }],
    };

    const response = await app.inject({
      method: 'POST',
      url: '/api/config',
      headers: { 'x-config-token': token },
      payload: invalidConfig,
    });

    expect(response.statusCode).toBe(400);
    const body = response.json();
    expect(body.status).toBe('invalid');
    expect(body.errors).toEqual(
      expect.arrayContaining([
        expect.objectContaining({
          path: ['applications', '0', 'category'],
          message: expect.stringContaining("'ghost' does not exist"),
        }),
      ]),
    );
    await expect(readFile(targetPath, 'utf8')).rejects.toThrow(/ENOENT/);
  });

  it('rejects a structurally invalid config (missing required field) and writes nothing', async () => {
    const app = buildApp({ configWriteToken: token, targetPath });
    const { metadata: _metadata, ...withoutMetadata } = validConfig;

    const response = await app.inject({
      method: 'POST',
      url: '/api/config',
      headers: { 'x-config-token': token },
      payload: withoutMetadata,
    });

    expect(response.statusCode).toBe(400);
    expect(response.json().status).toBe('invalid');
    await expect(readFile(targetPath, 'utf8')).rejects.toThrow(/ENOENT/);
  });

  it('leaves an existing file untouched when the new payload is invalid', async () => {
    await writeFile(targetPath, 'metadata:\n  title: Existing\n', 'utf8');
    const app = buildApp({ configWriteToken: token, targetPath });
    const invalidConfig = {
      ...validConfig,
      applications: [{ ...validConfig.applications[0], category: 'ghost' }],
    };

    await app.inject({
      method: 'POST',
      url: '/api/config',
      headers: { 'x-config-token': token },
      payload: invalidConfig,
    });

    await expect(readFile(targetPath, 'utf8')).resolves.toBe('metadata:\n  title: Existing\n');
  });
});

describe('POST /api/config — body size limit and malformed JSON', () => {
  let dir: string;
  let targetPath: string;

  beforeEach(async () => {
    dir = await mkdtemp(join(tmpdir(), 'config-write-api-'));
    targetPath = join(dir, 'dashboard.yaml');
  });

  afterEach(async () => {
    await rm(dir, { recursive: true, force: true });
  });

  it('rejects a body over the configured limit before parsing, and writes nothing', async () => {
    const app = buildApp({ configWriteToken: token, targetPath, bodyLimit: 64 });

    const response = await app.inject({
      method: 'POST',
      url: '/api/config',
      headers: { 'x-config-token': token },
      payload: validConfig,
    });

    expect(response.statusCode).toBe(413);
    expect(response.json()).toEqual({ status: 'error', message: expect.any(String) });
    await expect(readFile(targetPath, 'utf8')).rejects.toThrow(/ENOENT/);
  });

  it('rejects a malformed JSON body with a 400 in the standard error shape', async () => {
    const app = buildApp({ configWriteToken: token, targetPath });

    const response = await app.inject({
      method: 'POST',
      url: '/api/config',
      headers: { 'x-config-token': token, 'content-type': 'application/json' },
      payload: '{ not valid json',
    });

    expect(response.statusCode).toBe(400);
    const body = response.json();
    expect(body.status).toBe('invalid');
    expect(body.errors).toEqual([expect.objectContaining({ path: [] })]);
    await expect(readFile(targetPath, 'utf8')).rejects.toThrow(/ENOENT/);
  });
});

describe('POST /api/config — saving over the version that was loaded', () => {
  let dir: string;
  let targetPath: string;

  beforeEach(async () => {
    dir = await mkdtemp(join(tmpdir(), 'config-write-api-'));
    targetPath = join(dir, 'dashboard.yaml');
  });

  afterEach(async () => {
    await rm(dir, { recursive: true, force: true });
  });

  const save = (app: ReturnType<typeof buildApp>, precondition: Record<string, string> = {}) =>
    app.inject({
      method: 'POST',
      url: '/api/config',
      headers: { 'x-config-token': token, ...precondition },
      payload: validConfig,
    });
  const onDisk = 'metadata:\n  title: Café\n';
  const ifMatches = (content: string) => ({ 'if-match': `"${computeConfigVersion(content)}"` });

  it('writes when the file is still the one that was loaded, and names the new version', async () => {
    await writeFile(targetPath, onDisk);

    const response = await save(
      buildApp({ configWriteToken: token, targetPath }),
      ifMatches(onDisk),
    );

    expect(response.statusCode).toBe(200);
    const written = await readFile(targetPath, 'utf8');
    expect(response.json()).toEqual({ status: 'saved', version: computeConfigVersion(written) });
  });

  it('accepts a file with a BOM, which the browser drops when it reads it', async () => {
    await writeFile(targetPath, `\uFEFF${onDisk}`);

    const response = await save(
      buildApp({ configWriteToken: token, targetPath }),
      ifMatches(onDisk),
    );

    expect(response.statusCode).toBe(200);
  });

  it.each([
    ['the file changed', () => ifMatches('metadata:\n  title: Older\n')],
    ['a file appeared', () => ({ 'if-none-match': '*' })],
  ])('refuses when %s, keeping the file and making no backup', async (_case, precondition) => {
    await writeFile(targetPath, onDisk);

    const response = await save(buildApp({ configWriteToken: token, targetPath }), precondition());

    expect(response.statusCode).toBe(412);
    expect(response.json()).toEqual({ status: 'conflict', version: computeConfigVersion(onDisk) });
    await expect(readFile(targetPath, 'utf8')).resolves.toBe(onDisk);
    await expect(readdir(dir)).resolves.toEqual(['dashboard.yaml']);
  });

  it('refuses a save made from a file that is gone', async () => {
    const response = await save(
      buildApp({ configWriteToken: token, targetPath }),
      ifMatches(onDisk),
    );

    expect(response.statusCode).toBe(412);
    expect(response.json()).toEqual({ status: 'conflict', version: null });
    await expect(readdir(dir)).resolves.toEqual([]);
  });

  it('creates the file when none was loaded and none exists', async () => {
    const response = await save(buildApp({ configWriteToken: token, targetPath }), {
      'if-none-match': '*',
    });

    expect(response.statusCode).toBe(200);
  });

  it('lets only one of two saves made from the same version through', async () => {
    await writeFile(targetPath, onDisk);
    const app = buildApp({ configWriteToken: token, targetPath });

    const responses = await Promise.all([
      save(app, ifMatches(onDisk)),
      save(app, ifMatches(onDisk)),
    ]);

    expect(responses.map((response) => response.statusCode).sort()).toEqual([200, 412]);
  });

  it('still overwrites for a request without a precondition', async () => {
    await writeFile(targetPath, onDisk);

    const response = await save(buildApp({ configWriteToken: token, targetPath }));

    expect(response.statusCode).toBe(200);
  });
});

describe('internal failures', () => {
  let dir: string;
  let logged: MockInstance<typeof console.error>;

  beforeEach(async () => {
    dir = await mkdtemp(join(tmpdir(), 'config-write-api-'));
    logged = vi.spyOn(console, 'error').mockImplementation(() => undefined);
  });

  afterEach(async () => {
    logged.mockRestore();
    await rm(dir, { recursive: true, force: true });
  });

  it('answers a failed save without server paths, and logs the cause', async () => {
    const targetPath = join(dir, 'missing', 'dashboard.yaml');
    const app = buildApp({ configWriteToken: token, targetPath });

    const response = await app.inject({
      method: 'POST',
      url: '/api/config',
      headers: { 'x-config-token': token },
      payload: validConfig,
    });

    expect(response.statusCode).toBe(500);
    expect(response.json()).toEqual({
      status: 'error',
      message: 'The configuration could not be saved. Check the server log.',
    });
    expect(logged).toHaveBeenCalledWith(
      expect.any(String),
      expect.objectContaining({ code: 'ENOENT' }),
    );
  });

  it('answers an unexpected error of any route without its message', async () => {
    const failure = new Error("ENOENT: open '/app/config/dashboard.yaml'");
    const app = buildApp({
      configWriteToken: token,
      targetPath: join(dir, 'dashboard.yaml'),
      statusPoller: {
        start: vi.fn(),
        stop: vi.fn(),
        getIntervalMs: () => 30_000,
        getStatuses: () => {
          throw failure;
        },
      },
    });

    const response = await app.inject({ method: 'GET', url: '/api/status' });

    expect(response.statusCode).toBe(500);
    expect(response.json()).toEqual({ status: 'error', message: 'Internal server error.' });
    expect(logged).toHaveBeenCalledWith(expect.any(String), failure);
  });
});

describe('backups through the API', () => {
  let dir: string;
  let targetPath: string;
  const headers = { 'x-config-token': token };

  beforeEach(async () => {
    dir = await mkdtemp(join(tmpdir(), 'config-write-api-'));
    targetPath = join(dir, 'dashboard.yaml');
  });

  afterEach(async () => {
    await rm(dir, { recursive: true, force: true });
  });

  const start = () => buildApp({ configWriteToken: token, targetPath });

  const save = (app: ReturnType<typeof start>, title: string) =>
    app.inject({
      method: 'POST',
      url: '/api/config',
      headers,
      payload: { ...validConfig, metadata: { ...validConfig.metadata, title } },
    });

  const list = async (app: ReturnType<typeof start>): Promise<{ id: string }[]> =>
    (await app.inject({ method: 'GET', url: '/api/backups', headers })).json().backups;

  it('lists, serves and deletes what saving backed up', async () => {
    const app = start();
    await writeFile(targetPath, '# by hand\n', 'utf8');
    await save(app, 'New');

    const [{ id }] = await list(app);
    const content = await app.inject({ method: 'GET', url: `/api/backups/${id}`, headers });
    const capabilities = await app.inject({ method: 'GET', url: '/api/capabilities' });

    expect(content.body).toBe('# by hand\n');
    expect(content.headers['content-type']).toBe('text/yaml; charset=utf-8');
    expect(capabilities.json()).toEqual({ write: true, hasBackups: true, demo: false });
    expect(capabilities.body).not.toContain(id);

    const deleted = await app.inject({ method: 'DELETE', url: `/api/backups/${id}`, headers });

    expect(deleted.statusCode).toBe(204);
    await expect(list(app)).resolves.toEqual([]);
  });

  it.each([
    ['GET', '/api/backups'],
    ['GET', '/api/backups/ID'],
    ['DELETE', '/api/backups/ID'],
  ] as const)('answers 401 to %s %s without the token, deleting nothing', async (method, url) => {
    const app = start();
    await save(app, 'First');
    await save(app, 'Second');
    const [{ id }] = await list(app);

    const response = await app.inject({ method, url: url.replace('ID', id) });

    expect(response.statusCode).toBe(401);
    expect(response.body).not.toContain('First');
    await expect(list(app)).resolves.toHaveLength(1);
  });

  it.each(['..%2Fdashboard.yaml', 'dashboard-20261230-101500-abcdef.yaml'])(
    'answers 404 for %s',
    async (id) => {
      const app = start();
      await save(app, 'First');

      for (const method of ['GET', 'DELETE'] as const) {
        const response = await app.inject({ method, url: `/api/backups/${id}`, headers });
        expect(response.statusCode).toBe(404);
      }
      await expect(readFile(targetPath, 'utf8')).resolves.toContain('First');
    },
  );

  it('does not put server paths in an error', async () => {
    await writeFile(join(dir, 'backups'), 'not a folder', 'utf8');

    const response = await start().inject({ method: 'GET', url: '/api/backups', headers });

    expect(response.statusCode).toBe(500);
    expect(response.body).not.toContain(dir);
  });

  it('holds the retention limit under simultaneous saves', async () => {
    const app = start();
    const limited = (title: string) =>
      app.inject({
        method: 'POST',
        url: '/api/config',
        headers,
        payload: {
          ...validConfig,
          metadata: { ...validConfig.metadata, title },
          settings: { backups: 2 },
        },
      });

    const responses = await Promise.all(['a', 'b', 'c', 'd', 'e'].map(limited));

    expect(responses.map((response) => response.statusCode)).toEqual([200, 200, 200, 200, 200]);
    await expect(list(app)).resolves.toHaveLength(2);
    await expect(readFile(targetPath, 'utf8')).resolves.toContain('title: e');
  });
});

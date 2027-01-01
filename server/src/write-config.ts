import * as fsp from 'node:fs/promises';

import { computeConfigVersion } from '../../src/app/core/models/dashboard.models';

import { createBackup, isFsError, pruneBackups } from './backups';

export interface WriteOptions {
  /** Backups to keep in `backups/`; 0 makes none and deletes none. */
  keep: number;
}

async function readIfExists(path: string): Promise<Buffer | undefined> {
  try {
    return await fsp.readFile(path);
  } catch (error) {
    if (isFsError(error, 'ENOENT')) return undefined;
    throw error;
  }
}

/** The version of the file on disk, or `null` when there is none. */
export async function readConfigVersion(targetPath: string): Promise<string | null> {
  const current = await readIfExists(targetPath);
  return current ? computeConfigVersion(current.toString('utf8')) : null;
}

/**
 * Writes `content` to `targetPath` atomically: the previous contents (if any, and if they differ) are
 * copied into `backups/` before the swap, and the new content lands via write-to-temp + rename so a
 * failure at any step never leaves `targetPath` truncated or partially written. Callers serialize
 * writes: they share the temporary path.
 */
export async function writeConfigAtomically(
  targetPath: string,
  content: string,
  { keep }: WriteOptions,
): Promise<void> {
  const tmpPath = `${targetPath}.tmp`;

  const handle = await fsp.open(tmpPath, 'w');
  try {
    await handle.writeFile(content, 'utf8');
    await handle.sync();
  } finally {
    await handle.close();
  }

  let backupPath: string | undefined;
  try {
    const current = keep > 0 ? await readIfExists(targetPath) : undefined;
    if (current && !current.equals(Buffer.from(content))) {
      backupPath = await createBackup(targetPath, new Date());
    }
    await fsp.rename(tmpPath, targetPath);
  } catch (error) {
    await fsp.unlink(tmpPath).catch(() => undefined);
    // It would equal the live file and take a retention slot.
    if (backupPath) await fsp.unlink(backupPath).catch(() => undefined);
    throw error;
  }

  // The save already happened: a backup that cannot be deleted does not turn it into a failure.
  if (keep > 0) await pruneBackups(targetPath, keep).catch(() => undefined);
}

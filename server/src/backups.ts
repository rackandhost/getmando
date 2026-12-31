import { createHash } from 'node:crypto';
import { constants } from 'node:fs';
import * as fsp from 'node:fs/promises';
import { dirname, join } from 'node:path';

export interface BackupInfo {
  id: string;
  createdAt: string;
  size: number;
}

/** The only files of `backups/` the sidecar lists, reads or deletes. It also rules out traversal. */
const BACKUP_NAME = /^dashboard-(\d{4})(\d\d)(\d\d)-(\d\d)(\d\d)(\d\d)-[0-9a-f]{6}\.yaml$/;

export function isFsError(error: unknown, code: string): boolean {
  return (error as NodeJS.ErrnoException).code === code;
}

function backupDir(targetPath: string): string {
  return join(dirname(targetPath), 'backups');
}

function buildName(instant: Date): string {
  const iso = instant.toISOString();
  const stamp = iso.slice(0, 19).replace(/[-:]/g, '').replace('T', '-');
  const hash = createHash('sha256').update(iso).digest('hex').slice(0, 6);
  return `dashboard-${stamp}-${hash}.yaml`;
}

/** Path of an existing backup, or `undefined` for any other id. */
async function resolveBackup(targetPath: string, id: string): Promise<string | undefined> {
  if (!BACKUP_NAME.test(id)) return undefined;

  const path = join(backupDir(targetPath), id);
  try {
    return (await fsp.lstat(path)).isFile() ? path : undefined;
  } catch (error) {
    if (isFsError(error, 'ENOENT')) return undefined;
    throw error;
  }
}

/** Copies the current file into `backups/` and returns the copy's path. */
export async function createBackup(targetPath: string, now: Date): Promise<string> {
  const directory = backupDir(targetPath);
  await fsp.mkdir(directory, { recursive: true });

  for (let instant = now; ; instant = new Date(instant.getTime() + 1)) {
    const path = join(directory, buildName(instant));
    try {
      await fsp.copyFile(targetPath, path, constants.COPYFILE_EXCL);
    } catch (error) {
      if (isFsError(error, 'EEXIST')) continue;
      await fsp.unlink(path).catch(() => undefined);
      throw error;
    }
    // The name only has seconds: the mtime orders copies made within one. Not every mount allows it.
    await fsp.utimes(path, instant, instant).catch(() => undefined);
    return path;
  }
}

/** Newest first. */
export async function listBackups(targetPath: string): Promise<BackupInfo[]> {
  const directory = backupDir(targetPath);
  let names: string[];
  try {
    names = await fsp.readdir(directory);
  } catch (error) {
    if (isFsError(error, 'ENOENT')) return [];
    throw error;
  }

  const found = await Promise.all(
    names.map(async (id) => {
      const match = BACKUP_NAME.exec(id);
      if (!match) return undefined;

      const stats = await fsp.lstat(join(directory, id));
      if (!stats.isFile()) return undefined;

      const [, year, month, day, hour, minute, second] = match;
      const createdAt = `${year}-${month}-${day}T${hour}:${minute}:${second}Z`;
      return { id, createdAt, size: stats.size, mtime: stats.mtimeMs };
    }),
  );

  return found
    .filter((backup) => backup !== undefined)
    .sort((a, b) => b.createdAt.localeCompare(a.createdAt) || b.mtime - a.mtime)
    .map(({ id, createdAt, size }) => ({ id, createdAt, size }));
}

export async function pruneBackups(targetPath: string, keep: number): Promise<void> {
  const excess = (await listBackups(targetPath)).slice(keep);
  await Promise.all(excess.map(({ id }) => fsp.unlink(join(backupDir(targetPath), id))));
}

export async function readBackup(targetPath: string, id: string): Promise<Buffer | undefined> {
  const path = await resolveBackup(targetPath, id);
  return path ? fsp.readFile(path) : undefined;
}

/** `false` when there is no such backup. */
export async function deleteBackup(targetPath: string, id: string): Promise<boolean> {
  const path = await resolveBackup(targetPath, id);
  if (!path) return false;

  await fsp.unlink(path);
  return true;
}

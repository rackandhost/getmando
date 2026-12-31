import { mkdir, mkdtemp, readdir, readFile, rm, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';

import { afterEach, beforeEach, describe, expect, it } from 'vitest';

import { createBackup, deleteBackup, listBackups, pruneBackups, readBackup } from './backups';

const at = new Date('2026-12-30T10:15:00.250Z');
const later = (ms: number): Date => new Date(at.getTime() + ms);

describe('backups', () => {
  let dir: string;
  let targetPath: string;

  beforeEach(async () => {
    dir = await mkdtemp(join(tmpdir(), 'config-backups-'));
    targetPath = join(dir, 'dashboard.yaml');
    await writeFile(targetPath, '# mine\nversion: 1\n', 'utf8');
  });

  afterEach(async () => {
    await rm(dir, { recursive: true, force: true });
  });

  const ids = async (): Promise<string[]> => (await listBackups(targetPath)).map(({ id }) => id);

  it('copies the file byte for byte under a dated, hashed name', async () => {
    await createBackup(targetPath, at);

    const [backup] = await listBackups(targetPath);
    expect(backup.id).toMatch(/^dashboard-20261230-101500-[0-9a-f]{6}\.yaml$/);
    expect(backup.createdAt).toBe('2026-12-30T10:15:00Z');
    expect(backup.size).toBe(18);
    await expect(readFile(join(dir, 'backups', backup.id), 'utf8')).resolves.toBe(
      '# mine\nversion: 1\n',
    );
  });

  it('never overwrites a backup made at the same instant', async () => {
    await createBackup(targetPath, at);
    await writeFile(targetPath, 'version: 2\n', 'utf8');
    await createBackup(targetPath, at);

    const [newest, oldest] = await ids();
    await expect(readBackup(targetPath, newest)).resolves.toEqual(Buffer.from('version: 2\n'));
    await expect(readBackup(targetPath, oldest)).resolves.toEqual(
      Buffer.from('# mine\nversion: 1\n'),
    );
  });

  it('lists newest first, also within one second', async () => {
    for (let version = 1; version <= 6; version++) {
      await writeFile(targetPath, `v${version}`, 'utf8');
      await createBackup(targetPath, later(version * 10));
    }

    const contents = await Promise.all(
      (await ids()).map(async (id) => String(await readBackup(targetPath, id))),
    );
    expect(contents).toEqual(['v6', 'v5', 'v4', 'v3', 'v2', 'v1']);
  });

  it('prunes the oldest ones and leaves other files alone', async () => {
    for (let second = 0; second < 4; second++) await createBackup(targetPath, later(second * 1000));
    await writeFile(join(dir, 'backups', 'notes.txt'), 'keep me', 'utf8');
    const newestThree = (await ids()).slice(0, 3);

    await pruneBackups(targetPath, 3);

    await expect(ids()).resolves.toEqual(newestThree);
    await expect(readdir(join(dir, 'backups'))).resolves.toContain('notes.txt');
  });

  it('lists nothing before the folder exists', async () => {
    await expect(listBackups(targetPath)).resolves.toEqual([]);
  });

  it.each(['../dashboard.yaml', 'notes.txt', 'dashboard-20261230-101500-zzzzzz.yaml'])(
    'neither reads nor deletes %s',
    async (id) => {
      await mkdir(join(dir, 'backups'));
      await writeFile(join(dir, 'backups', 'notes.txt'), 'x', 'utf8');

      await expect(readBackup(targetPath, id)).resolves.toBeUndefined();
      await expect(deleteBackup(targetPath, id)).resolves.toBe(false);
      await expect(readFile(targetPath, 'utf8')).resolves.toContain('version: 1');
      await expect(readdir(join(dir, 'backups'))).resolves.toEqual(['notes.txt']);
    },
  );

  it('deletes one backup', async () => {
    await createBackup(targetPath, at);
    const [id] = await ids();

    await expect(deleteBackup(targetPath, id)).resolves.toBe(true);
    await expect(ids()).resolves.toEqual([]);
  });
});

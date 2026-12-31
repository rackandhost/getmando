import {
  copyFile,
  mkdtemp,
  open,
  readdir,
  readFile,
  rename,
  rm,
  writeFile,
} from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';

import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

import { writeConfigAtomically } from './write-config';

vi.mock('node:fs/promises', async (importOriginal) => {
  const actual = await importOriginal<typeof import('node:fs/promises')>();
  return {
    ...actual,
    open: vi.fn(actual.open),
    rename: vi.fn(actual.rename),
    copyFile: vi.fn(actual.copyFile),
  };
});

describe('writeConfigAtomically', () => {
  let dir: string;
  let targetPath: string;

  beforeEach(async () => {
    dir = await mkdtemp(join(tmpdir(), 'config-write-api-'));
    targetPath = join(dir, 'dashboard.yaml');
  });

  afterEach(async () => {
    await rm(dir, { recursive: true, force: true });
  });

  const write = (content: string, keep = 5): Promise<void> =>
    writeConfigAtomically(targetPath, content, { keep });

  const backups = async (): Promise<string[]> => {
    const names = await readdir(join(dir, 'backups')).catch(() => []);
    return Promise.all(names.map((name) => readFile(join(dir, 'backups', name), 'utf8')));
  };

  const expectUntouched = async (): Promise<void> => {
    await expect(readFile(targetPath, 'utf8')).resolves.toBe('title: Old\n');
    await expect(readFile(`${targetPath}.tmp`, 'utf8')).rejects.toThrow(/ENOENT/);
    await expect(backups()).resolves.toEqual([]);
  };

  it('creates the target file when none exists yet, without a backup', async () => {
    await write('title: Mando\n');

    await expect(readFile(targetPath, 'utf8')).resolves.toBe('title: Mando\n');
    await expect(backups()).resolves.toEqual([]);
  });

  it('keeps the previous contents as a backup, not as .bak', async () => {
    await writeFile(targetPath, '# by hand\ntitle: Old\n', 'utf8');

    await write('title: New\n');

    await expect(readFile(targetPath, 'utf8')).resolves.toBe('title: New\n');
    await expect(backups()).resolves.toEqual(['# by hand\ntitle: Old\n']);
    await expect(readFile(`${targetPath}.bak`, 'utf8')).rejects.toThrow(/ENOENT/);
  });

  it('makes no backup when nothing changes', async () => {
    await writeFile(targetPath, 'title: Old\n', 'utf8');

    await write('title: Old\n');

    await expect(backups()).resolves.toEqual([]);
  });

  it('keeps only as many backups as asked, the newest ones', async () => {
    for (let version = 1; version <= 6; version++) await write(`v${version}`, 3);

    expect((await backups()).sort()).toEqual(['v3', 'v4', 'v5']);
  });

  it('stops making backups with 0 and keeps the existing ones', async () => {
    await write('v1');
    await write('v2');
    await write('v3', 0);

    await expect(backups()).resolves.toEqual(['v1']);
  });

  it.each([
    ['the tmp-file write', () => vi.mocked(open).mockRejectedValueOnce(new Error('ENOSPC'))],
    ['the backup', () => vi.mocked(copyFile).mockRejectedValueOnce(new Error('EACCES'))],
    ['the rename', () => vi.mocked(rename).mockRejectedValueOnce(new Error('EBUSY'))],
  ])('leaves the file and the backups untouched when %s fails', async (_step, fail) => {
    await writeFile(targetPath, 'title: Old\n', 'utf8');
    fail();

    await expect(write('title: New\n')).rejects.toThrow(/E[A-Z]+/);

    await expectUntouched();
  });
});

import { computed, inject, Injectable, signal } from '@angular/core';
import { firstValueFrom } from 'rxjs';

import type { DashboardConfig } from '../../core/models/dashboard.models';
import {
  ConfigWriteService,
  type BackupFailure,
  type BackupInfo,
} from '../../core/services/config-write.service';
import { NotificationService } from '../../core/services/notification.service';
import { YamlCodecService } from '../../core/services/yaml-codec.service';

/** A backup as read: its configuration, `null` when it is not valid, or `unreadable`. */
export type BackupContent = DashboardConfig | null | 'unreadable';

export interface BackupEntry extends BackupInfo {
  /** `undefined` while it is being read. */
  readonly content: BackupContent | undefined;
}

/**
 * The server's backups: what there is, what each file holds and whether the write token opens them.
 * Every failure is reported here, and a rejected token locks them again.
 */
@Injectable()
export class ConfiguratorBackups {
  private readonly configWrite = inject(ConfigWriteService);
  private readonly notifications = inject(NotificationService);
  private readonly yamlCodec = inject(YamlCodecService);

  private readonly list = signal<readonly BackupInfo[] | null>(null);
  /** Backup files never change, so each one is read once; a failed read is tried again. */
  private readonly contents = signal<ReadonlyMap<string, BackupContent>>(new Map());
  private readonly lockedState = signal(!this.configWrite.hasToken());

  /** The write token is missing or was rejected. */
  readonly locked = this.lockedState.asReadonly();
  /** Newest first; `null` until listed. */
  readonly entries = computed<readonly BackupEntry[] | null>(() => {
    const contents = this.contents();
    return this.list()?.map((backup) => ({ ...backup, content: contents.get(backup.id) })) ?? null;
  });

  /** Lists the backups and reads the ones not read yet. The token may have arrived from Save. */
  async refresh(): Promise<void> {
    const locked = !this.configWrite.hasToken();
    this.lockedState.set(locked);
    if (!locked) await this.load();
  }

  unlock(token: string): Promise<void> {
    this.configWrite.setToken(token);
    this.lockedState.set(false);
    return this.load();
  }

  /** Reads a file again if it could not be read. */
  async retry(id: string): Promise<void> {
    if (this.contents().get(id) === 'unreadable') await this.fetch(id);
  }

  /** The file exactly as it was kept, or `undefined` when it cannot be read. */
  async read(id: string): Promise<string | undefined> {
    const result = await firstValueFrom(this.configWrite.readBackup(id));
    if (result.status === 'ok') return result.value;
    this.fail(result);
    return undefined;
  }

  /** `true` once the server has deleted it. */
  async remove(id: string): Promise<boolean> {
    const result = await firstValueFrom(this.configWrite.deleteBackup(id));
    if (result.status !== 'ok') {
      this.fail(result);
      return false;
    }
    this.list.update((list) => list?.filter((backup) => backup.id !== id) ?? null);
    this.notifications.success('Backup deleted.');
    return true;
  }

  private async load(): Promise<void> {
    const result = await firstValueFrom(this.configWrite.listBackups());
    if (result.status !== 'ok') {
      this.fail(result);
      return;
    }
    this.list.set(result.value);

    const contents = this.contents();
    const unread = result.value.filter(
      ({ id }) => !contents.has(id) || contents.get(id) === 'unreadable',
    );
    await Promise.all(unread.map((backup) => this.fetch(backup.id)));
  }

  private async fetch(id: string): Promise<void> {
    const result = await firstValueFrom(this.configWrite.readBackup(id));
    let content: BackupContent = 'unreadable';
    if (result.status === 'ok') {
      const parsed = this.yamlCodec.parse(result.value);
      content = parsed.success ? parsed.config : null;
    } else if (result.status === 'unauthorized') {
      this.fail(result);
      return;
    }
    this.contents.update((contents) => new Map(contents).set(id, content));
  }

  private fail(failure: BackupFailure): void {
    this.notifications.error(failure.message);
    if (failure.status === 'unauthorized') {
      this.list.set(null);
      this.lockedState.set(true);
    }
  }
}

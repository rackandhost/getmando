import { HttpClient } from '@angular/common/http';
import { inject, Injectable, InjectionToken, signal } from '@angular/core';
import { catchError, map, Observable, of, shareReplay, tap, timeout } from 'rxjs';
import { z } from 'zod';

import type { DashboardConfig } from '../models/dashboard.models';

import { LoggerService } from './logger.service';
import { NotificationService } from './notification.service';
import { YamlCodecService } from './yaml-codec.service';

export const RELOAD_PAGE = new InjectionToken<() => void>('RELOAD_PAGE', {
  factory: () => () => location.reload(),
});

const CAPABILITIES_URL = '/api/capabilities';
const DETECTION_TIMEOUT_MS = 2000;
const STORAGE_KEY = 'dashboard-demo';

const DemoBackupSchema = z.object({
  id: z.string(),
  createdAt: z.string(),
  content: z.string(),
});
/** One key for both, so a save is a single write: it lands whole or not at all. */
const DemoStateSchema = z.object({ config: z.string(), backups: z.array(DemoBackupSchema) });

type DemoBackup = z.infer<typeof DemoBackupSchema>;
type DemoState = z.infer<typeof DemoStateSchema>;

function buildBackup(content: string, now: Date): DemoBackup {
  const createdAt = `${now.toISOString().slice(0, 19)}Z`;
  const stamp = createdAt.slice(0, 19).replace(/[-:]/g, '').replace('T', '-');
  // The same shape as the sidecar's file names: it is also the name of the download.
  const suffix = Math.floor(Math.random() * 0x1000000)
    .toString(16)
    .padStart(6, '0');
  return { id: `dashboard-${stamp}-${suffix}.yaml`, createdAt, content };
}

/**
 * The public demo (`DEMO_MODE` on the sidecar): whether this is one, and the configuration and backups
 * a visitor saves, which stay in their browser. The mounted file is what they start from.
 */
@Injectable({ providedIn: 'root' })
export class DemoService {
  private readonly http = inject(HttpClient);
  private readonly yamlCodec = inject(YamlCodecService);
  private readonly logger = inject(LoggerService);
  private readonly notifications = inject(NotificationService);
  private readonly reload = inject(RELOAD_PAGE);

  private readonly demoState = signal(false);
  readonly isDemo = this.demoState.asReadonly();

  private detection?: Observable<boolean>;
  /** The mounted configuration, which the first save keeps as a backup. */
  private mounted?: DashboardConfig;

  /** Asks the sidecar once. Anything but a timely `demo: true` is a normal installation. */
  detect(): Observable<boolean> {
    this.detection ??= this.http.get<{ demo?: unknown }>(CAPABILITIES_URL).pipe(
      timeout(DETECTION_TIMEOUT_MS),
      map((body) => body?.demo === true),
      catchError(() => of(false)),
      tap((demo) => this.demoState.set(demo)),
      shareReplay({ bufferSize: 1, refCount: false }),
    );
    return this.detection;
  }

  /** What this browser saved, if anything usable; unusable data is removed. */
  load(mounted: DashboardConfig | undefined): DashboardConfig | undefined {
    this.mounted = mounted;
    const raw = this.readRaw();
    if (raw === null) return undefined;

    const state = this.parseState(raw);
    const parsed = state && this.yamlCodec.parse(state.config);
    if (parsed?.success) return parsed.config;

    this.logger.warn('[DemoService] Removing unusable demo data');
    this.remove();
    this.notifications.warning(
      'The demo changes saved in this browser could not be read and were removed.',
    );
    return undefined;
  }

  /** `false` when the browser refuses to keep it; what was there stays. */
  save(config: DashboardConfig): boolean {
    const content = this.yamlCodec.serialize(config);
    const state = this.readState();
    const previous = state?.config ?? (this.mounted && this.yamlCodec.serialize(this.mounted));
    const keep = config.settings.backups;
    let backups = state?.backups ?? [];
    // Like the sidecar: 0 makes no backup and deletes none.
    if (keep > 0) {
      if (previous && previous !== content) {
        backups = [buildBackup(previous, new Date()), ...backups];
      }
      backups = backups.slice(0, keep);
    }
    return this.write({ config: content, backups });
  }

  /** Newest first. */
  listBackups(): { id: string; createdAt: string; size: number }[] {
    return (this.readState()?.backups ?? []).map(({ id, createdAt, content }) => ({
      id,
      createdAt,
      size: content.length,
    }));
  }

  readBackup(id: string): string | undefined {
    return this.readState()?.backups.find((backup) => backup.id === id)?.content;
  }

  /** `false` when there is no such backup or the browser refuses the change. */
  deleteBackup(id: string): boolean {
    const state = this.readState();
    const backups = state?.backups.filter((backup) => backup.id !== id);
    if (!state || !backups || backups.length === state.backups.length) return false;

    return this.write({ config: state.config, backups });
  }

  /** Back to the mounted configuration. The page reloads, so nothing keeps the old state. */
  reset(): void {
    if (this.remove()) this.reload();
    else this.notifications.error('The demo could not be reset in this browser.');
  }

  private readState(): DemoState | undefined {
    const raw = this.readRaw();
    return raw === null ? undefined : this.parseState(raw);
  }

  private parseState(raw: string): DemoState | undefined {
    try {
      return DemoStateSchema.safeParse(JSON.parse(raw)).data;
    } catch {
      return undefined;
    }
  }

  private readRaw(): string | null {
    try {
      return localStorage.getItem(STORAGE_KEY);
    } catch (error) {
      this.logger.warn('[DemoService] Failed to read demo data from localStorage', error);
      return null;
    }
  }

  private write(state: DemoState): boolean {
    try {
      localStorage.setItem(STORAGE_KEY, JSON.stringify(state));
      return true;
    } catch (error) {
      this.logger.warn('[DemoService] Failed to save demo data to localStorage', error);
      return false;
    }
  }

  private remove(): boolean {
    try {
      localStorage.removeItem(STORAGE_KEY);
      return true;
    } catch (error) {
      this.logger.warn('[DemoService] Failed to remove demo data from localStorage', error);
      return false;
    }
  }
}

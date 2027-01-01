import type { Observable } from 'rxjs';

import type { DashboardConfig } from '../models/dashboard.models';

import type {
  BackupFailure,
  BackupInfo,
  BackupResult,
  ConfigWriteResult,
  ServerCapabilities,
} from './config-write.service';

/** Where saves and backups go: the sidecar, or this browser in the public demo. */
export interface ConfigTarget {
  /** Whether a save can be sent without asking for the write token first. */
  hasToken(): boolean;
  getCapabilities(): Observable<ServerCapabilities>;
  /**
   * `baseVersion` is what the file must still be for the save to replace it: that version, `null` for
   * no file at all, or `undefined` to replace whatever is there.
   */
  save(config: DashboardConfig, baseVersion?: string | null): Observable<ConfigWriteResult>;
  /** Newest first. */
  listBackups(): Observable<BackupResult<readonly BackupInfo[]>>;
  /** The file exactly as it was kept. */
  readBackup(id: string): Observable<BackupResult<string>>;
  deleteBackup(id: string): Observable<BackupResult<void>>;
}

export const MISSING_BACKUP: BackupFailure = {
  status: 'error',
  message: 'That backup no longer exists.',
};

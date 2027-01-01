import { HttpClient, HttpErrorResponse } from '@angular/common/http';
import { inject, Injectable } from '@angular/core';
import { catchError, map, Observable, of } from 'rxjs';

import { DashboardConfig } from '../models/dashboard.models';

import { DemoService } from './demo.service';
import { ParseError } from './yaml-parser.service';

export type ConfigWriteResult =
  /** `version` names what the server now holds; the demo has none. */
  | { readonly status: 'saved'; readonly version?: string }
  /** The server's file is not the one the draft was made from; `null` when it is gone. */
  | { readonly status: 'conflict'; readonly version: string | null }
  | { readonly status: 'invalid'; readonly errors: readonly ParseError[] }
  | { readonly status: 'unauthorized' | 'error'; readonly message: string };

/** What the sidecar says it can do. Without an answer Save stays available and there is nothing to restore. */
export interface ServerCapabilities {
  readonly reachable: boolean;
  readonly write: boolean;
  readonly hasBackups: boolean;
}

export interface BackupInfo {
  readonly id: string;
  readonly createdAt: string;
  readonly size: number;
}

export interface BackupFailure {
  readonly status: 'unauthorized' | 'error';
  readonly message: string;
}

export type BackupResult<T> = { readonly status: 'ok'; readonly value: T } | BackupFailure;

const BACKUPS_URL = '/api/backups';
const TOKEN_STORAGE_KEY = 'config-write-token';
const CONFIG_WRITE_URL = '/api/config';
const TOKEN_HEADER = 'X-Config-Token';
const CAPABILITIES_URL = '/api/capabilities';
const MISSING_BACKUP: BackupFailure = { status: 'error', message: 'That backup no longer exists.' };

/**
 * POSTs the configurator draft to the write-api sidecar. The shared-secret token has no
 * server-side session to live in, so it's entered once client-side and kept in localStorage; a
 * 401 clears it so the next save prompts for it again (see design.md § Decisions/Auth).
 *
 * In the public demo nothing is sent: saves and backups go to `DemoService`, and there is no token.
 */
@Injectable({ providedIn: 'root' })
export class ConfigWriteService {
  private readonly http = inject(HttpClient);
  private readonly demo = inject(DemoService);

  hasToken(): boolean {
    return this.demo.isDemo() || this.readToken() !== null;
  }

  setToken(token: string): void {
    this.writeStorage(() => localStorage.setItem(TOKEN_STORAGE_KEY, token));
  }

  /**
   * What the sidecar offers, so the editor can disable Save and Restore up front. Only an explicit
   * `write: false` disables Save: an unreachable sidecar, a missing endpoint or an unexpected body tell
   * nothing about the token, and Save then reports the real error itself.
   */
  getCapabilities(): Observable<ServerCapabilities> {
    if (this.demo.isDemo()) {
      const hasBackups = this.demo.listBackups().length > 0;
      return of({ reachable: true, write: true, hasBackups });
    }

    return this.http.get<{ write?: unknown; hasBackups?: unknown }>(CAPABILITIES_URL).pipe(
      map((body) => ({
        reachable: typeof body?.hasBackups === 'boolean',
        write: body?.write !== false,
        hasBackups: body?.hasBackups === true,
      })),
      catchError(() => of({ reachable: false, write: true, hasBackups: false })),
    );
  }

  /** Newest first, as the server orders them. */
  listBackups(): Observable<BackupResult<readonly BackupInfo[]>> {
    if (this.demo.isDemo()) return of({ status: 'ok', value: this.demo.listBackups() });

    return this.withToken((headers) =>
      this.http
        .get<{ backups?: unknown }>(BACKUPS_URL, { headers })
        .pipe(
          map((body): BackupResult<readonly BackupInfo[]> =>
            Array.isArray(body?.backups)
              ? { status: 'ok', value: body.backups as BackupInfo[] }
              : { status: 'error', message: 'Unable to list the backups.' },
          ),
        ),
    );
  }

  /** The file exactly as it was kept. */
  readBackup(id: string): Observable<BackupResult<string>> {
    if (this.demo.isDemo()) {
      const value = this.demo.readBackup(id);
      return of(value === undefined ? MISSING_BACKUP : { status: 'ok', value });
    }

    return this.withToken((headers) =>
      this.http
        .get(`${BACKUPS_URL}/${encodeURIComponent(id)}`, { headers, responseType: 'text' })
        .pipe(map((value): BackupResult<string> => ({ status: 'ok', value }))),
    );
  }

  deleteBackup(id: string): Observable<BackupResult<void>> {
    if (this.demo.isDemo()) {
      return of(this.demo.deleteBackup(id) ? { status: 'ok', value: undefined } : MISSING_BACKUP);
    }

    return this.withToken((headers) =>
      this.http
        .delete(`${BACKUPS_URL}/${encodeURIComponent(id)}`, { headers })
        .pipe(map((): BackupResult<void> => ({ status: 'ok', value: undefined }))),
    );
  }

  private withToken<T>(
    request: (headers: Record<string, string>) => Observable<BackupResult<T>>,
  ): Observable<BackupResult<T>> {
    const token = this.readToken();
    if (!token) return of({ status: 'unauthorized', message: 'No write token is set.' });

    return request({ [TOKEN_HEADER]: token }).pipe(
      catchError((error: unknown) => of(this.toBackupFailure(error))),
    );
  }

  private toBackupFailure(error: unknown): BackupFailure {
    const status = error instanceof HttpErrorResponse ? error.status : 0;
    if (status === 401) {
      this.clearToken();
      return { status: 'unauthorized', message: 'The write token was rejected.' };
    }
    return {
      status: 'error',
      message: status === 404 ? MISSING_BACKUP.message : 'Unable to reach the backups.',
    };
  }

  /**
   * `baseVersion` is what the server's file must still be for the save to replace it: that version,
   * `null` for no file at all, or `undefined` to replace whatever is there.
   */
  save(config: DashboardConfig, baseVersion?: string | null): Observable<ConfigWriteResult> {
    if (this.demo.isDemo()) {
      return of(
        this.demo.save(config)
          ? { status: 'saved' }
          : { status: 'error', message: 'Your changes could not be saved in this browser.' },
      );
    }

    const token = this.readToken();
    if (!token) {
      return of({ status: 'unauthorized', message: 'No write token is set.' });
    }

    const headers: Record<string, string> = { [TOKEN_HEADER]: token };
    if (baseVersion === null) headers['If-None-Match'] = '*';
    else if (baseVersion !== undefined) headers['If-Match'] = `"${baseVersion}"`;

    return this.http.post<{ version?: unknown }>(CONFIG_WRITE_URL, config, { headers }).pipe(
      map((body): ConfigWriteResult => {
        const version = typeof body?.version === 'string' ? body.version : undefined;
        return { status: 'saved', version };
      }),
      catchError((error: unknown) => of(this.toResult(error))),
    );
  }

  private toResult(error: unknown): ConfigWriteResult {
    if (!(error instanceof HttpErrorResponse)) {
      return { status: 'error', message: 'Unable to reach the write endpoint.' };
    }

    if (error.status === 401) {
      this.clearToken();
      return { status: 'unauthorized', message: 'The write token was rejected.' };
    }

    if (error.status === 412) {
      const version = typeof error.error?.version === 'string' ? error.error.version : null;
      return { status: 'conflict', version };
    }

    if (error.status === 400 && Array.isArray(error.error?.errors)) {
      return { status: 'invalid', errors: error.error.errors };
    }

    return {
      status: 'error',
      message:
        typeof error.error?.message === 'string'
          ? error.error.message
          : 'Unable to save to the server.',
    };
  }

  private clearToken(): void {
    this.writeStorage(() => localStorage.removeItem(TOKEN_STORAGE_KEY));
  }

  private readToken(): string | null {
    try {
      return localStorage.getItem(TOKEN_STORAGE_KEY);
    } catch {
      return null;
    }
  }

  /** Storage can throw (private browsing, disabled storage) — a failed save then just re-prompts. */
  private writeStorage(write: () => void): void {
    try {
      write();
    } catch {
      // See above.
    }
  }
}

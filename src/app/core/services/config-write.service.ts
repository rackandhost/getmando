import { inject, Injectable } from '@angular/core';
import { Observable } from 'rxjs';

import { DashboardConfig } from '../models/dashboard.models';

import type { ConfigTarget } from './config-target';
import { DemoService } from './demo.service';
import { SidecarConfigService } from './sidecar-config.service';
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

/** The configurator's saves and backups: to the sidecar, or to this browser in the public demo. */
@Injectable({ providedIn: 'root' })
export class ConfigWriteService implements ConfigTarget {
  private readonly demo = inject(DemoService);
  private readonly sidecar = inject(SidecarConfigService);

  /** Chosen on each call: the demo is only known once `DemoService.detect` has an answer. */
  private get target(): ConfigTarget {
    return this.demo.isDemo() ? this.demo : this.sidecar;
  }

  /** Only the sidecar has a token. */
  setToken(token: string): void {
    this.sidecar.setToken(token);
  }

  hasToken(): boolean {
    return this.target.hasToken();
  }

  getCapabilities(): Observable<ServerCapabilities> {
    return this.target.getCapabilities();
  }

  save(config: DashboardConfig, baseVersion?: string | null): Observable<ConfigWriteResult> {
    return this.target.save(config, baseVersion);
  }

  listBackups(): Observable<BackupResult<readonly BackupInfo[]>> {
    return this.target.listBackups();
  }

  readBackup(id: string): Observable<BackupResult<string>> {
    return this.target.readBackup(id);
  }

  deleteBackup(id: string): Observable<BackupResult<void>> {
    return this.target.deleteBackup(id);
  }
}

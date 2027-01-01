import { HttpClient, HttpErrorResponse } from '@angular/common/http';
import { inject, Injectable, signal } from '@angular/core';
import {
  catchError,
  forkJoin,
  map,
  Observable,
  of,
  retry,
  shareReplay,
  tap,
  throwError,
  timer,
} from 'rxjs';

import { computeConfigVersion, type DashboardConfig } from '../models/dashboard.models';

import { DemoService } from './demo.service';
import { LoggerService } from './logger.service';
import { NotificationService } from './notification.service';
import { ParseError, YamlParserService } from './yaml-parser.service';

export type MountedConfigResult =
  /** `version` identifies the file that was read (see `computeConfigVersion`); the demo's saves have none. */
  | { readonly status: 'valid'; readonly config: DashboardConfig; readonly version?: string }
  | { readonly status: 'missing' }
  | {
      readonly status: 'invalid';
      readonly errors: readonly ParseError[];
      readonly version?: string;
    }
  | { readonly status: 'unavailable'; readonly message: string };

/** Loads the mounted dashboard YAML while preserving its startup outcome for the configurator. */
@Injectable({ providedIn: 'root' })
export class YamlLoaderService {
  private readonly http = inject(HttpClient);
  private readonly yamlParser = inject(YamlParserService);
  private readonly logger = inject(LoggerService);
  private readonly notifications = inject(NotificationService);
  private readonly demo = inject(DemoService);
  /** Where the mounted dashboard YAML is served from. */
  readonly mountedPath = '/config/dashboard.yaml';
  private readonly mountedResultState = signal<MountedConfigResult | undefined>(undefined);
  private mountedRequest?: Observable<MountedConfigResult>;

  readonly mountedConfigResult = this.mountedResultState.asReadonly();

  /** Returns and caches the result of the single mounted-config startup request. */
  loadMountedConfig(): Observable<MountedConfigResult> {
    if (!this.mountedRequest) {
      this.mountedRequest = this.fetchMountedConfig();
    }
    return this.mountedRequest;
  }

  /** Re-fetches the mounted YAML, replacing the cached result — e.g. after a server-side save. */
  refreshMountedConfig(): Observable<MountedConfigResult> {
    this.mountedRequest = this.fetchMountedConfig();
    return this.mountedRequest;
  }

  /** Like a refresh, but a file that cannot be fetched this time keeps the previous outcome. */
  rereadMountedConfig(): Observable<MountedConfigResult> {
    this.mountedRequest = this.fetchMountedConfig({ keepWhenUnavailable: true });
    return this.mountedRequest;
  }

  /** In the public demo, what this browser saved stands for the mounted file. */
  private fetchMountedConfig({
    keepWhenUnavailable = false,
  } = {}): Observable<MountedConfigResult> {
    return forkJoin([this.demo.detect(), this.requestMountedFile()]).pipe(
      map(([isDemo, mounted]): MountedConfigResult => {
        if (!isDemo) return mounted;

        const saved = this.demo.load(mounted.status === 'valid' ? mounted.config : undefined);
        return saved ? { status: 'valid', config: saved } : mounted;
      }),
      tap((result) => {
        const keep = keepWhenUnavailable && result.status === 'unavailable';
        if (!keep || !this.mountedResultState()) this.mountedResultState.set(result);
      }),
      shareReplay({ bufferSize: 1, refCount: false }),
    );
  }

  private requestMountedFile(): Observable<MountedConfigResult> {
    let version: string | undefined;
    return this.http.get(this.mountedPath, { responseType: 'text' }).pipe(
      retry({
        count: 3,
        delay: (error: unknown, retryCount) =>
          this.isTransientHttpError(error)
            ? timer(250 * 2 ** (retryCount - 1))
            : throwError(() => error),
      }),
      tap(() => this.logger.debug('[YamlLoader] YAML content loaded successfully')),
      map((content) => {
        // Before parsing: an invalid file has a version too, and saving over it must name it.
        version = computeConfigVersion(content);
        return {
          status: 'valid' as const,
          config: this.yamlParser.parseYamlOrThrow(content),
          version,
        };
      }),
      tap(({ config }) =>
        this.logger.info('[YamlLoader] Dashboard config loaded:', {
          title: config.metadata.title,
          apps: config.applications.length,
          categories: config.categories.length,
        }),
      ),
      catchError((error: unknown) => {
        const result = this.toMountedResult(error, version);
        if (result.status !== 'missing') {
          this.logger.error('[YamlLoader] Failed to load dashboard config:', error);
        }
        return of(result);
      }),
    );
  }

  /** Uses defaults when YAML is missing and warns only when configuration cannot be used. */
  loadDashboardConfig(): Observable<DashboardConfig> {
    return this.loadMountedConfig().pipe(
      map((result) => {
        if (result.status === 'valid') return result.config;
        if (result.status !== 'missing') {
          this.logger.warn('[YamlLoader] Falling back to default configuration');
          this.notifications.warning(
            'Dashboard configuration could not be loaded. Using defaults.',
          );
        }
        return this.yamlParser.getDefaultConfig();
      }),
    );
  }

  configExists(): Observable<boolean> {
    return this.http.head(this.mountedPath).pipe(
      map(() => true),
      catchError(() => of(false)),
    );
  }

  private toMountedResult(error: unknown, version: string | undefined): MountedConfigResult {
    if (error instanceof HttpErrorResponse && error.status === 404) return { status: 'missing' };
    if (error instanceof HttpErrorResponse) {
      return { status: 'unavailable', message: 'The saved configuration is unavailable.' };
    }
    return {
      status: 'invalid',
      errors: [{ path: [], message: error instanceof Error ? error.message : 'Invalid YAML.' }],
      version,
    };
  }

  private isTransientHttpError(error: unknown): error is HttpErrorResponse {
    return (
      error instanceof HttpErrorResponse &&
      (error.status === 0 ||
        error.status === 408 ||
        error.status === 429 ||
        (error.status >= 500 && error.status < 600))
    );
  }
}

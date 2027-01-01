import { computed, inject, Injectable, signal } from '@angular/core';
import { firstValueFrom } from 'rxjs';

import { DashboardConfig } from '../../core/models/dashboard.models';
import { AppService } from '../../core/services/app.service';
import {
  ConfigWriteService,
  type ServerCapabilities,
} from '../../core/services/config-write.service';
import { DemoService } from '../../core/services/demo.service';
import { NotificationService } from '../../core/services/notification.service';
import { SettingsService } from '../../core/services/settings.service';
import { ThemeService } from '../../core/services/theme.service';
import { YamlLoaderService } from '../../core/services/yaml-loader.service';

import { ConfiguratorStore } from './configurator.store';

/**
 * What the configurator does with the server: saving the store's draft and keeping it in step with the
 * file. Provided by the route beside the store, so it too outlives the page; `enter` starts a visit.
 */
@Injectable()
export class ConfiguratorSession {
  private readonly store = inject(ConfiguratorStore);
  private readonly appService = inject(AppService);
  private readonly configWrite = inject(ConfigWriteService);
  private readonly isDemo = inject(DemoService).isDemo;
  private readonly settingsService = inject(SettingsService);
  private readonly themeService = inject(ThemeService);
  private readonly notifications = inject(NotificationService);
  private readonly yamlLoader = inject(YamlLoaderService);

  private readonly capabilitiesState = signal<ServerCapabilities | undefined>(undefined);
  /** Asked again after a save and after a deletion; `undefined` until the server answers. */
  readonly capabilities = this.capabilitiesState.asReadonly();
  /** `false` only when the server says it has no write token; until it answers (or if it cannot), Save stays available. */
  readonly writeEnabled = computed(() => this.capabilities()?.write !== false);
  private readonly savingState = signal(false);
  readonly saving = this.savingState.asReadonly();
  private readonly tokenNeededState = signal(false);
  /** Save asked for the write token. */
  readonly tokenNeeded = this.tokenNeededState.asReadonly();
  /** Whether the next save keeps the current file as a backup. */
  readonly makesBackup = computed(
    () => this.store.canReloadSavedConfig() && this.store.draft().settings.backups > 0,
  );

  private beforeInstall: (next: DashboardConfig) => void = () => undefined;

  /**
   * `beforeInstall` is called just before a saved configuration replaces the live one, which is the
   * page's last chance to note where the user is.
   */
  enter(beforeInstall: (next: DashboardConfig) => void): void {
    this.beforeInstall = beforeInstall;
    this.tokenNeededState.set(false);
    this.capabilitiesState.set(undefined);
    void this.refreshCapabilities();
    void this.loadSavedConfigAgain();
  }

  /**
   * Resolves `true` when the configuration was rejected, here or by the server, and the store holds the
   * errors to show. An invalid draft is not sent. The same goes for `confirmToken` and `overwrite`.
   */
  async save(): Promise<boolean> {
    const config = this.store.toDashboardConfig();
    if (!config) return true;

    if (!this.configWrite.hasToken()) {
      this.tokenNeededState.set(true);
      return false;
    }

    return this.send(config);
  }

  async confirmToken(token: string): Promise<boolean> {
    this.configWrite.setToken(token);
    this.tokenNeededState.set(false);

    const config = this.store.toDashboardConfig();
    return config ? this.send(config) : true;
  }

  /** Saves over the version the server reported when it refused. */
  async overwrite(): Promise<boolean> {
    const conflict = this.store.conflict();
    if (!conflict) return false;

    this.store.rebase(conflict.version);
    return this.save();
  }

  cancelToken(): void {
    this.tokenNeededState.set(false);
  }

  discard(): void {
    this.cancelToken();
    this.store.discard();
  }

  async loadServerVersion(): Promise<void> {
    const result = await firstValueFrom(this.yamlLoader.rereadMountedConfig());
    if (result.status === 'valid') {
      this.store.reloadSavedConfig();
      return;
    }

    this.notifications.error(
      'The configuration on the server could not be loaded. Your draft is unchanged.',
    );
  }

  async refreshCapabilities(): Promise<void> {
    this.capabilitiesState.set(await firstValueFrom(this.configWrite.getCapabilities()));
  }

  /**
   * The file may have changed since the app loaded it. The draft follows it unless it has unsaved
   * changes, which the route keeps while the user is away, or it was touched while the file was read.
   */
  private async loadSavedConfigAgain(): Promise<void> {
    const entered = this.store.draft();
    const result = await firstValueFrom(this.yamlLoader.rereadMountedConfig());
    if (result.status === 'valid' && !this.store.isDirty() && this.store.draft() === entered) {
      this.store.discard();
    }
  }

  private async send(config: DashboardConfig): Promise<boolean> {
    this.savingState.set(true);
    this.store.conflict.set(null);
    const sent = this.store.draft();
    // Read before `markSaved` changes what counts as the saved configuration.
    const keepsBackup = this.makesBackup();
    const result = await firstValueFrom(this.configWrite.save(config, this.store.baseVersion));
    this.savingState.set(false);

    if (result.status === 'saved') {
      // Also when edits arrived meanwhile: the next save replaces what this one wrote.
      this.store.rebase(result.version);
      // Edits made while the request was in flight were not sent.
      if (this.store.draft() === sent) this.store.markSaved();
      const saved = this.isDemo()
        ? 'Configuration saved in this browser.'
        : 'Configuration saved to the server.';
      this.notifications.success(
        keepsBackup ? 'Configuration saved. The previous version is now the latest backup.' : saved,
      );
      // A saved default that differs from the live one replaces this device's own choice, so the page
      // shows what was just saved. The choice goes before the refresh, which then delivers the new default.
      if (config.settings.theme !== this.settingsService.settings().theme) {
        this.themeService.clearPreference();
      }
      // Not awaited: the live dashboard must not wait for it.
      void this.refreshCapabilities();
      await this.installSavedConfig();
      return false;
    }

    if (result.status === 'conflict') {
      this.store.conflict.set({ version: result.version });
      // So that the saved configuration the page compares with, and Discard, are the server's.
      await firstValueFrom(this.yamlLoader.rereadMountedConfig());
      return false;
    }

    if (result.status === 'invalid') {
      this.store.reportServerValidationErrors(result.errors);
      this.notifications.error('The server rejected the configuration. Check the errors below.');
      return true;
    }

    if (result.status === 'unauthorized') {
      this.tokenNeededState.set(true);
    }

    this.notifications.error(result.message);
    return false;
  }

  /**
   * Re-fetches the just-saved YAML and installs it in the live dashboard state, so the running app
   * reflects the save immediately instead of only after a manual reload (F5).
   */
  private async installSavedConfig(): Promise<void> {
    const result = await firstValueFrom(this.yamlLoader.refreshMountedConfig());
    if (result.status !== 'valid') return;

    this.beforeInstall(result.config);
    this.appService.initializeConfig(result.config);
  }
}

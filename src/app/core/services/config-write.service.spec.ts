import { HttpClient, HttpErrorResponse } from '@angular/common/http';
import { TestBed } from '@angular/core/testing';
import { firstValueFrom, of, throwError } from 'rxjs';

import { DEFAULT_DASHBOARD_CONFIG } from '../models/dashboard.models';

import type { Mock } from 'vitest';
import { ConfigWriteService } from './config-write.service';
import { DemoService } from './demo.service';

describe('ConfigWriteService', () => {
  let service: ConfigWriteService;
  let httpClient: { post: Mock; get: Mock; delete: Mock };

  beforeEach(() => {
    localStorage.clear();
    httpClient = { post: vi.fn(), get: vi.fn(), delete: vi.fn() };

    TestBed.configureTestingModule({
      providers: [ConfigWriteService, { provide: HttpClient, useValue: httpClient }],
    });

    service = TestBed.inject(ConfigWriteService);
  });

  it('reports no token until one is set', () => {
    expect(service.hasToken()).toBe(false);

    service.setToken('shared-secret');

    expect(service.hasToken()).toBe(true);
  });

  it('does not call the API and reports unauthorized when no token is set', async () => {
    const result = await firstValueFrom(service.save(DEFAULT_DASHBOARD_CONFIG));

    expect(result).toEqual({ status: 'unauthorized', message: expect.any(String) });
    expect(httpClient.post).not.toHaveBeenCalled();
  });

  it('POSTs the config with the stored token in the X-Config-Token header', async () => {
    service.setToken('shared-secret');
    httpClient.post.mockReturnValue(of({ status: 'saved' }));

    await firstValueFrom(service.save(DEFAULT_DASHBOARD_CONFIG));

    expect(httpClient.post).toHaveBeenCalledWith('/api/config', DEFAULT_DASHBOARD_CONFIG, {
      headers: { 'X-Config-Token': 'shared-secret' },
    });
  });

  it.each([
    ['the version it was loaded from', 'abc12345', { 'If-Match': '"abc12345"' }],
    ['no file at all', null, { 'If-None-Match': '*' }],
  ])('asks the server to replace only %s', async (_case, baseVersion, precondition) => {
    service.setToken('shared-secret');
    httpClient.post.mockReturnValue(of({ status: 'saved' }));

    await firstValueFrom(service.save(DEFAULT_DASHBOARD_CONFIG, baseVersion));

    expect(httpClient.post).toHaveBeenCalledWith('/api/config', DEFAULT_DASHBOARD_CONFIG, {
      headers: { 'X-Config-Token': 'shared-secret', ...precondition },
    });
  });

  it('reports the version the server now has after a save', async () => {
    service.setToken('shared-secret');
    httpClient.post.mockReturnValue(of({ status: 'saved', version: 'def67890' }));

    await expect(firstValueFrom(service.save(DEFAULT_DASHBOARD_CONFIG))).resolves.toEqual({
      status: 'saved',
      version: 'def67890',
    });
  });

  it.each(['def67890', null])(
    'maps a 412 response to a conflict with version %s',
    async (version) => {
      service.setToken('shared-secret');
      httpClient.post.mockReturnValue(
        throwError(
          () => new HttpErrorResponse({ status: 412, error: { status: 'conflict', version } }),
        ),
      );

      await expect(
        firstValueFrom(service.save(DEFAULT_DASHBOARD_CONFIG, 'abc12345')),
      ).resolves.toEqual({ status: 'conflict', version });
      expect(service.hasToken()).toBe(true);
    },
  );

  it('maps a successful response to saved', async () => {
    service.setToken('shared-secret');
    httpClient.post.mockReturnValue(of({ status: 'saved' }));

    await expect(firstValueFrom(service.save(DEFAULT_DASHBOARD_CONFIG))).resolves.toEqual({
      status: 'saved',
    });
  });

  it('maps a 400 response to invalid with the server-reported errors', async () => {
    service.setToken('shared-secret');
    const errors = [{ path: ['applications', '0', 'category'], message: "Category 'x' missing." }];
    httpClient.post.mockReturnValue(
      throwError(
        () => new HttpErrorResponse({ status: 400, error: { status: 'invalid', errors } }),
      ),
    );

    await expect(firstValueFrom(service.save(DEFAULT_DASHBOARD_CONFIG))).resolves.toEqual({
      status: 'invalid',
      errors,
    });
  });

  it('maps a 401 response to unauthorized and clears the stored token', async () => {
    service.setToken('stale-secret');
    httpClient.post.mockReturnValue(
      throwError(() => new HttpErrorResponse({ status: 401, error: { status: 'unauthorized' } })),
    );

    const result = await firstValueFrom(service.save(DEFAULT_DASHBOARD_CONFIG));

    expect(result).toEqual({ status: 'unauthorized', message: expect.any(String) });
    expect(service.hasToken()).toBe(false);
  });

  it('maps a 500 response to error with the server-reported message', async () => {
    service.setToken('shared-secret');
    httpClient.post.mockReturnValue(
      throwError(
        () =>
          new HttpErrorResponse({
            status: 500,
            error: { status: 'error', message: 'Disk full.' },
          }),
      ),
    );

    await expect(firstValueFrom(service.save(DEFAULT_DASHBOARD_CONFIG))).resolves.toEqual({
      status: 'error',
      message: 'Disk full.',
    });
  });

  it('maps a network failure (no HTTP response) to a generic error', async () => {
    service.setToken('shared-secret');
    httpClient.post.mockReturnValue(throwError(() => new ProgressEvent('error')));

    await expect(firstValueFrom(service.save(DEFAULT_DASHBOARD_CONFIG))).resolves.toEqual({
      status: 'error',
      message: expect.any(String),
    });
  });

  describe('backups', () => {
    it('lists, reads and deletes with the token', async () => {
      service.setToken('secret');
      const headers = { 'X-Config-Token': 'secret' };
      httpClient.get.mockReturnValueOnce(of({ backups: [] })).mockReturnValueOnce(of('a: 1\n'));
      httpClient.delete.mockReturnValue(of(null));

      await expect(firstValueFrom(service.listBackups())).resolves.toEqual({
        status: 'ok',
        value: [],
      });
      await expect(firstValueFrom(service.readBackup('x.yaml'))).resolves.toEqual({
        status: 'ok',
        value: 'a: 1\n',
      });
      await firstValueFrom(service.deleteBackup('x.yaml'));

      expect(httpClient.get).toHaveBeenNthCalledWith(1, '/api/backups', { headers });
      expect(httpClient.get).toHaveBeenNthCalledWith(2, '/api/backups/x.yaml', {
        headers,
        responseType: 'text',
      });
      expect(httpClient.delete).toHaveBeenCalledWith('/api/backups/x.yaml', { headers });
    });

    it('clears a rejected token', async () => {
      service.setToken('stale');
      httpClient.get.mockReturnValue(throwError(() => new HttpErrorResponse({ status: 401 })));

      await expect(firstValueFrom(service.listBackups())).resolves.toMatchObject({
        status: 'unauthorized',
      });
      expect(service.hasToken()).toBe(false);
    });
  });

  describe('getCapabilities', () => {
    it('reports what the sidecar offers', async () => {
      httpClient.get.mockReturnValue(of({ write: false, hasBackups: true }));

      await expect(firstValueFrom(service.getCapabilities())).resolves.toEqual({
        reachable: true,
        write: false,
        hasBackups: true,
      });
      expect(httpClient.get).toHaveBeenCalledWith('/api/capabilities');
    });

    it.each([
      ['an unreachable sidecar', throwError(() => new ProgressEvent('error'))],
      ['a missing endpoint', throwError(() => new HttpErrorResponse({ status: 404 }))],
      ['an unexpected body', of({ unexpected: true })],
    ])(
      'assumes writing is possible and no backups after %s, so Save can report the real error',
      async (_label, response) => {
        httpClient.get.mockReturnValue(response);

        await expect(firstValueFrom(service.getCapabilities())).resolves.toEqual({
          reachable: false,
          write: true,
          hasBackups: false,
        });
      },
    );
  });

  describe('demo mode', () => {
    const config = {
      ...DEFAULT_DASHBOARD_CONFIG,
      categories: [{ id: 'media', name: 'Media' }],
      applications: [
        {
          id: 'plex',
          name: 'Plex',
          description: '',
          url: 'https://plex.example.test',
          icon: { type: 'name' as const, value: 'plex' },
          category: 'media',
          openNewTab: true,
          tags: [],
          favorite: false,
          healthCheck: false,
        },
      ],
    };
    const renamed = { ...config, metadata: { ...config.metadata, title: 'Mine' } };

    beforeEach(async () => {
      httpClient.get.mockReturnValue(of({ demo: true }));
      const demo = TestBed.inject(DemoService);
      await firstValueFrom(demo.detect());
      demo.load(config);
      httpClient.get.mockClear();
    });

    afterEach(() => vi.restoreAllMocks());

    it('saves in the browser, with no token and no request', async () => {
      expect(service.hasToken()).toBe(true);

      await expect(firstValueFrom(service.save(renamed))).resolves.toEqual({ status: 'saved' });

      expect(TestBed.inject(DemoService).load(config)?.metadata.title).toBe('Mine');
      expect(httpClient.post).not.toHaveBeenCalled();
    });

    it('says when the browser refuses to keep it', async () => {
      vi.spyOn(Storage.prototype, 'setItem').mockImplementation(() => {
        throw new Error('quota');
      });

      await expect(firstValueFrom(service.save(renamed))).resolves.toEqual({
        status: 'error',
        message: 'Your changes could not be saved in this browser.',
      });
    });

    it('lists, reads and deletes the browser backups without requests', async () => {
      await firstValueFrom(service.save(renamed));

      await expect(firstValueFrom(service.getCapabilities())).resolves.toEqual({
        reachable: true,
        write: true,
        hasBackups: true,
      });
      const listed = await firstValueFrom(service.listBackups());
      const id = listed.status === 'ok' ? listed.value[0].id : '';
      await expect(firstValueFrom(service.readBackup(id))).resolves.toMatchObject({
        status: 'ok',
        value: expect.stringContaining('Plex'),
      });
      await expect(firstValueFrom(service.deleteBackup(id))).resolves.toMatchObject({
        status: 'ok',
      });
      await expect(firstValueFrom(service.readBackup(id))).resolves.toMatchObject({
        status: 'error',
      });
      await expect(firstValueFrom(service.deleteBackup(id))).resolves.toMatchObject({
        status: 'error',
      });
      expect(httpClient.get).not.toHaveBeenCalled();
      expect(httpClient.delete).not.toHaveBeenCalled();
    });
  });
});

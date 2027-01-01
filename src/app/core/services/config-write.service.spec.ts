import { signal } from '@angular/core';
import { TestBed } from '@angular/core/testing';

import { DEFAULT_DASHBOARD_CONFIG } from '../models/dashboard.models';

import { ConfigWriteService } from './config-write.service';
import { DemoService } from './demo.service';
import { SidecarConfigService } from './sidecar-config.service';

describe('ConfigWriteService', () => {
  const isDemo = signal(false);
  const createTarget = () => ({
    hasToken: vi.fn(),
    getCapabilities: vi.fn(),
    save: vi.fn(),
    listBackups: vi.fn(),
    readBackup: vi.fn(),
    deleteBackup: vi.fn(),
  });
  const browser = { isDemo, ...createTarget() };
  const sidecar = { setToken: vi.fn(), ...createTarget() };
  let service: ConfigWriteService;

  beforeEach(() => {
    vi.resetAllMocks();
    TestBed.configureTestingModule({
      providers: [
        { provide: DemoService, useValue: browser },
        { provide: SidecarConfigService, useValue: sidecar },
      ],
    });
    service = TestBed.inject(ConfigWriteService);
  });

  it.each<[keyof ReturnType<typeof createTarget>, () => unknown]>([
    ['hasToken', () => service.hasToken()],
    ['getCapabilities', () => service.getCapabilities()],
    ['save', () => service.save(DEFAULT_DASHBOARD_CONFIG, 'v1')],
    ['listBackups', () => service.listBackups()],
    ['readBackup', () => service.readBackup('x.yaml')],
    ['deleteBackup', () => service.deleteBackup('x.yaml')],
  ])('sends %s to the sidecar, or to the browser once this is the demo', (operation, call) => {
    isDemo.set(false);
    call();
    expect(sidecar[operation]).toHaveBeenCalledOnce();
    expect(browser[operation]).not.toHaveBeenCalled();

    // Detection answers after the service exists: the choice cannot be made once.
    isDemo.set(true);
    call();

    expect(browser[operation]).toHaveBeenCalledOnce();
    expect(sidecar[operation]).toHaveBeenCalledOnce();
  });

  it('keeps the token with the sidecar', () => {
    service.setToken('shared-secret');

    expect(sidecar.setToken).toHaveBeenCalledWith('shared-secret');
  });
});

import { TestBed } from '@angular/core/testing';

import { SearchModalService } from './search-modal.service';

describe('SearchModalService', () => {
  let service: SearchModalService;
  const created: HTMLElement[] = [];

  const trigger = (connected = true): HTMLButtonElement => {
    const button = document.createElement('button');
    if (connected) document.body.appendChild(button);
    created.push(button);
    return button;
  };

  beforeEach(() => {
    service = TestBed.inject(SearchModalService);
  });

  afterEach(() => {
    created.splice(0).forEach((element) => element.remove());
  });

  it('opens and closes', () => {
    expect(service.isOpen()).toBe(false);

    service.open();
    expect(service.isOpen()).toBe(true);

    service.close();
    expect(service.isOpen()).toBe(false);
  });

  describe('focusTrigger', () => {
    it('focuses the registered trigger', () => {
      const button = trigger();
      service.registerTrigger(button);

      service.focusTrigger();

      expect(document.activeElement).toBe(button);
    });

    it('skips a trigger that cannot take focus and uses the next one', () => {
      // The rail renders two triggers and shows one: the hidden one ignores focus().
      const hidden = trigger(false);
      const shown = trigger();
      service.registerTrigger(hidden);
      service.registerTrigger(shown);

      service.focusTrigger();

      expect(document.activeElement).toBe(shown);
    });

    it('forgets a trigger once it is unregistered', () => {
      const first = trigger();
      const second = trigger();
      const unregisterFirst = service.registerTrigger(first);
      service.registerTrigger(second);

      unregisterFirst();
      service.focusTrigger();

      expect(document.activeElement).toBe(second);
    });

    it('leaves focus alone when no trigger is registered', () => {
      const other = trigger();
      other.focus();

      service.focusTrigger();

      expect(document.activeElement).toBe(other);
    });
  });
});

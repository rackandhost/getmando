import '@testing-library/jest-dom';

class MemoryStorage {
  readonly #data = new Map<string, string>();

  get length(): number {
    return this.#data.size;
  }

  clear(): void {
    this.#data.clear();
  }

  getItem(key: string): string | null {
    return this.#data.get(String(key)) ?? null;
  }

  key(index: number): string | null {
    return [...this.#data.keys()][index] ?? null;
  }

  removeItem(key: string): void {
    this.#data.delete(String(key));
  }

  setItem(key: string, value: string): void {
    this.#data.set(String(key), String(value));
  }
}

if (!window.matchMedia) {
  Object.defineProperty(window, 'matchMedia', {
    configurable: true,
    value: vi.fn((query: string) => ({
      matches: false,
      media: query,
      onchange: null,
      addEventListener: vi.fn(),
      removeEventListener: vi.fn(),
      addListener: vi.fn(),
      removeListener: vi.fn(),
      dispatchEvent: vi.fn(),
    })),
  });
}

/**
 * Node 25+ exposes an experimental `localStorage` getter that returns `undefined`
 * unless `--localstorage-file` is set. That shadows jsdom's Storage and breaks
 * browser-code tests that call `localStorage` as a global.
 *
 * The fallback is also installed as the global `Storage`, with its methods on the prototype, so a
 * test can make it fail with `vi.spyOn(Storage.prototype, 'setItem')` exactly as it can with jsdom's.
 */
if (!globalThis.localStorage) {
  Object.defineProperty(window, 'Storage', {
    configurable: true,
    writable: true,
    value: MemoryStorage,
  });
  Object.defineProperty(window, 'localStorage', {
    configurable: true,
    enumerable: true,
    value: new MemoryStorage(),
  });
}

/**
 * jsdom 27 has `HTMLDialogElement.open` but neither `showModal()` nor `close()`. This is the part a
 * unit test can observe: `open` and the `close` event. The focus trap, the inertness of the page and the
 * top layer are the browser's and are checked in the browser smoke, not here.
 */
if (!HTMLDialogElement.prototype.showModal) {
  HTMLDialogElement.prototype.showModal = function showModal(this: HTMLDialogElement) {
    this.setAttribute('open', '');
  };
  HTMLDialogElement.prototype.close = function close(this: HTMLDialogElement) {
    if (!this.open) return;
    this.removeAttribute('open');
    this.dispatchEvent(new Event('close'));
  };
}

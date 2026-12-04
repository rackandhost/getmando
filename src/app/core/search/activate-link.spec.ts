import { activateLink } from './activate-link';

describe('activateLink', () => {
  interface Dispatched {
    anchor: HTMLAnchorElement;
    event: MouseEvent;
    attachedDuringClick: boolean;
  }

  let dispatched: Dispatched[];

  const record = (event: Event): void => {
    // jsdom does not implement navigation; cancel it and keep what the browser would have seen.
    event.preventDefault();
    const anchor = event.target as HTMLAnchorElement;
    dispatched.push({
      anchor,
      event: event as MouseEvent,
      attachedDuringClick: anchor.isConnected,
    });
  };

  beforeEach(() => {
    dispatched = [];
    document.addEventListener('click', record);
  });

  afterEach(() => {
    document.removeEventListener('click', record);
  });

  it('opens a new tab through a link with target and rel', () => {
    activateLink({ href: 'https://plex.example', newTab: true }, {});

    expect(dispatched).toHaveLength(1);
    const { anchor } = dispatched[0];
    expect(anchor.tagName).toBe('A');
    expect(anchor.getAttribute('href')).toBe('https://plex.example');
    expect(anchor.getAttribute('target')).toBe('_blank');
    expect(anchor.getAttribute('rel')).toBe('noopener noreferrer');
  });

  it('sets neither target nor rel when the current tab navigates', () => {
    activateLink({ href: 'https://github.com', newTab: false }, {});

    const { anchor } = dispatched[0];
    expect(anchor.getAttribute('href')).toBe('https://github.com');
    expect(anchor.hasAttribute('target')).toBe(false);
    expect(anchor.hasAttribute('rel')).toBe(false);
  });

  it('forwards Ctrl, Meta and Shift of the triggering event', () => {
    activateLink(
      { href: 'https://plex.example', newTab: false },
      { ctrlKey: true, metaKey: true, shiftKey: true },
    );

    const { event } = dispatched[0];
    expect(event.ctrlKey).toBe(true);
    expect(event.metaKey).toBe(true);
    expect(event.shiftKey).toBe(true);
  });

  it('forwards only the modifiers that were held', () => {
    activateLink({ href: 'https://plex.example', newTab: false }, { ctrlKey: true });

    const { event } = dispatched[0];
    expect(event.ctrlKey).toBe(true);
    expect(event.metaKey).toBe(false);
    expect(event.shiftKey).toBe(false);
  });

  it('accepts the triggering keyboard or mouse event directly', () => {
    activateLink(
      { href: 'https://plex.example', newTab: false },
      new KeyboardEvent('keydown', { key: 'Enter', metaKey: true }),
    );

    expect(dispatched[0].event.metaKey).toBe(true);
    expect(dispatched[0].event.ctrlKey).toBe(false);
  });

  it('dispatches the click synchronously and leaves no link behind', () => {
    activateLink({ href: 'https://plex.example', newTab: true }, {});

    expect(dispatched).toHaveLength(1);
    expect(dispatched[0].attachedDuringClick).toBe(true);
    expect(dispatched[0].anchor.isConnected).toBe(false);
    expect(document.querySelector('a[href="https://plex.example"]')).toBeNull();
  });
});

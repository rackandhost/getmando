import { TestBed } from '@angular/core/testing';
import { render, screen, type RenderResult } from '@testing-library/angular';
import userEvent from '@testing-library/user-event';

import { SearchModalService } from '../../../core/search/search-modal.service';

import { SearchModalComponent } from './search-modal.component';

describe('SearchModalComponent', () => {
  let modal: SearchModalService;
  let view: RenderResult<SearchModalComponent>;
  const outside: HTMLElement[] = [];

  const setup = async () => {
    view = await render(SearchModalComponent);
    modal = TestBed.inject(SearchModalService);
  };

  const sync = () => {
    TestBed.flushEffects();
    view.fixture.detectChanges();
  };

  const open = () => {
    modal.open();
    sync();
  };

  const dialog = () => document.querySelector('dialog') as HTMLDialogElement;
  const field = () => screen.getByRole('textbox', { name: 'Search', hidden: true });
  const closeButton = () => screen.getByRole('button', { name: 'Close', hidden: true });

  const button = (): HTMLButtonElement => {
    const element = document.createElement('button');
    document.body.appendChild(element);
    outside.push(element);
    return element;
  };

  afterEach(() => {
    outside.splice(0).forEach((element) => element.remove());
  });

  it('is closed until the service opens it', async () => {
    await setup();

    expect(dialog()).not.toHaveAttribute('open');
  });

  describe('when it opens', () => {
    it('shows a native modal dialog named Search with the query field focused and empty', async () => {
      await setup();

      open();

      expect(dialog()).toHaveAttribute('open');
      expect(screen.getByRole('dialog', { name: 'Search' })).toBe(dialog());
      expect(field()).toHaveFocus();
      expect(field()).toHaveValue('');
    });

    it('names the field Search and keeps the placeholder free of any engine', async () => {
      await setup();

      open();

      expect(field()).toHaveAttribute('placeholder', 'Search applications, bookmarks and the web…');
    });

    it('shows the ESC button named Close and the platform-neutral hints', async () => {
      await setup();

      open();

      expect(closeButton()).toHaveTextContent('ESC');
      const hints = dialog().querySelector('[data-testid="search-hints"]');
      expect(hints).toHaveTextContent('↑ ↓ navigate');
      expect(hints).toHaveTextContent('↵ open');
      expect(hints).toHaveTextContent('esc close');
    });

    it('does not show the dialog twice when asked to open again', async () => {
      await setup();
      open();
      const showModal = vi.spyOn(dialog() as HTMLDialogElement, 'showModal');

      open();

      expect(showModal).not.toHaveBeenCalled();
    });
  });

  describe('every way out closes the modal, clears the query and tells the service', () => {
    const typeQuery = async (text: string) => {
      await userEvent.type(field(), text);
      expect(field()).toHaveValue(text);
    };

    it('the ESC button', async () => {
      await setup();
      open();
      await typeQuery('media');

      await userEvent.click(closeButton());

      expect(dialog()).not.toHaveAttribute('open');
      expect(modal.isOpen()).toBe(false);
      open();
      expect(field()).toHaveValue('');
    });

    it('the ESC button from the keyboard', async () => {
      await setup();
      open();
      await typeQuery('media');
      closeButton().focus();

      await userEvent.keyboard('{Enter}');

      expect(dialog()).not.toHaveAttribute('open');
      expect(modal.isOpen()).toBe(false);
    });

    it('the native close of the dialog, as Escape does', async () => {
      await setup();
      open();
      await typeQuery('media');

      (dialog() as HTMLDialogElement).close();
      sync();

      expect(modal.isOpen()).toBe(false);
      open();
      expect(field()).toHaveValue('');
    });

    it('the service closing it', async () => {
      await setup();
      open();
      await typeQuery('media');

      modal.close();
      sync();

      expect(dialog()).not.toHaveAttribute('open');
      open();
      expect(field()).toHaveValue('');
    });

    it('a press and release on the backdrop', async () => {
      await setup();
      open();
      await typeQuery('media');

      await userEvent.pointer([
        { keys: '[MouseLeft>]', target: dialog() },
        { keys: '[/MouseLeft]', target: dialog() },
      ]);

      expect(dialog()).not.toHaveAttribute('open');
      expect(modal.isOpen()).toBe(false);
    });

    it('but not a press inside the dialog released on the backdrop, as a text selection does', async () => {
      await setup();
      open();

      await userEvent.pointer([
        { keys: '[MouseLeft>]', target: field() },
        { keys: '[/MouseLeft]', target: dialog() },
      ]);

      expect(dialog()).toHaveAttribute('open');
      expect(modal.isOpen()).toBe(true);
    });

    it('and not a click on the dialog content', async () => {
      await setup();
      open();

      await userEvent.click(field());

      expect(dialog()).toHaveAttribute('open');
    });
  });

  describe('focus on close', () => {
    it('returns to the element that had focus before opening', async () => {
      await setup();
      const origin = button();
      origin.focus();
      open();

      await userEvent.click(closeButton());

      expect(origin).toHaveFocus();
    });

    it('returns to the search trigger when that element was body, as after "/"', async () => {
      await setup();
      const trigger = button();
      modal.registerTrigger(trigger);
      expect(document.activeElement).toBe(document.body);
      open();

      await userEvent.click(closeButton());

      expect(trigger).toHaveFocus();
    });

    it('prefers the trigger that can take focus when the rail renders two', async () => {
      await setup();
      const hidden = document.createElement('button');
      const shown = button();
      modal.registerTrigger(hidden);
      modal.registerTrigger(shown);
      open();

      await userEvent.click(closeButton());

      expect(shown).toHaveFocus();
    });

    it('goes to the trigger when the element that had focus left the page', async () => {
      await setup();
      const trigger = button();
      modal.registerTrigger(trigger);
      const origin = button();
      origin.focus();
      open();
      origin.remove();

      await userEvent.click(closeButton());

      expect(trigger).toHaveFocus();
    });
  });

  describe('Tab', () => {
    it('wraps from the ESC button to the query field', async () => {
      await setup();
      open();
      closeButton().focus();

      await userEvent.tab();

      expect(field()).toHaveFocus();
    });

    it('wraps from the query field back to the ESC button with Shift', async () => {
      await setup();
      open();

      await userEvent.tab({ shift: true });

      expect(closeButton()).toHaveFocus();
    });
  });
});

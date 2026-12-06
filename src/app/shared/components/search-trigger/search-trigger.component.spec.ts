import { TestBed } from '@angular/core/testing';
import { render, screen } from '@testing-library/angular';
import userEvent from '@testing-library/user-event';

import { SearchModalService } from '../../../core/search/search-modal.service';
import { expectNoAxeViolations } from '../../../../testing/a11y';

import { SearchTriggerComponent } from './search-trigger.component';

describe('SearchTriggerComponent', () => {
  const setup = async () => {
    const view = await render(SearchTriggerComponent);
    return { ...view, modal: TestBed.inject(SearchModalService) };
  };

  it('is a button named Search that announces the shortcut and the dialog it opens', async () => {
    await setup();

    const trigger = screen.getByRole('button', { name: 'Search' });

    expect(trigger).toHaveAttribute('aria-keyshortcuts', '/');
    expect(trigger).toHaveAttribute('aria-haspopup', 'dialog');
    expect(trigger).toHaveAttribute('title', 'Search  /');
  });

  it('draws only the magnifier: no keycap and no visible text', async () => {
    const view = await setup();

    expect(screen.getByRole('button', { name: 'Search' }).textContent?.trim()).toBe('');
    expect(view.container.querySelector('ng-icon[name="heroMagnifyingGlass"]')).not.toBeNull();
  });

  it('opens the modal on click', async () => {
    const { modal } = await setup();

    await userEvent.click(screen.getByRole('button', { name: 'Search' }));

    expect(modal.isOpen()).toBe(true);
  });

  it.each([['{Enter}'], [' ']])('opens the modal from the keyboard (%j)', async (key) => {
    const { modal } = await setup();
    screen.getByRole('button', { name: 'Search' }).focus();

    await userEvent.keyboard(key);

    expect(modal.isOpen()).toBe(true);
  });

  it('reports whether the modal is open', async () => {
    const { modal, fixture } = await setup();
    const trigger = screen.getByRole('button', { name: 'Search' });
    expect(trigger).toHaveAttribute('aria-expanded', 'false');

    modal.open();
    fixture.detectChanges();

    expect(trigger).toHaveAttribute('aria-expanded', 'true');
  });

  it('is where focus returns after the modal opened from "/"', async () => {
    const { modal } = await setup();
    expect(document.activeElement).toBe(document.body);

    modal.focusTrigger();

    expect(screen.getByRole('button', { name: 'Search' })).toHaveFocus();
  });

  it('stops being a focus target once it is destroyed', async () => {
    const { modal, fixture } = await setup();
    fixture.destroy();

    modal.focusTrigger();

    expect(document.activeElement).toBe(document.body);
  });

  it('has no accessibility violations', async () => {
    const view = await setup();

    await expectNoAxeViolations(view.container);
  });

  describe('in the rail', () => {
    const setupRail = async () => {
      const view = await render(SearchTriggerComponent, { inputs: { variant: 'rail' } });
      return { ...view, modal: TestBed.inject(SearchModalService) };
    };

    it('is a button named Search that announces the shortcut and the dialog it opens', async () => {
      await setupRail();

      const trigger = screen.getByRole('button', { name: 'Search' });

      expect(trigger).toHaveAttribute('aria-keyshortcuts', '/');
      expect(trigger).toHaveAttribute('aria-haspopup', 'dialog');
    });

    it('shows the word Search and a / keycap hidden from assistive technology', async () => {
      await setupRail();

      const trigger = screen.getByRole('button', { name: 'Search' });
      const keycap = trigger.querySelector('[data-keycap]');

      expect(trigger).toHaveTextContent('Search');
      expect(keycap).toHaveTextContent('/');
      expect(keycap).toHaveAttribute('aria-hidden', 'true');
      // The name is the visible text, without the keycap (WCAG 2.5.3, label-content-name-mismatch).
      expect(trigger).toHaveAccessibleName('Search');
      expect(trigger).not.toHaveAttribute('aria-label');
    });

    it('opens the modal on click and from the keyboard', async () => {
      const { modal } = await setupRail();
      const trigger = screen.getByRole('button', { name: 'Search' });

      await userEvent.click(trigger);
      expect(modal.isOpen()).toBe(true);

      modal.close();
      trigger.focus();
      await userEvent.keyboard('{Enter}');
      expect(modal.isOpen()).toBe(true);
    });

    it('is where focus returns after the modal opened from "/"', async () => {
      const { modal } = await setupRail();

      modal.focusTrigger();

      expect(screen.getByRole('button', { name: 'Search' })).toHaveFocus();
    });

    it('has no accessibility violations', async () => {
      const view = await setupRail();

      await expectNoAxeViolations(view.container);
    });
  });
});

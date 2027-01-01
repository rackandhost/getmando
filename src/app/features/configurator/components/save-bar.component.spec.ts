import { render, screen } from '@testing-library/angular';
import userEvent from '@testing-library/user-event';

import { expectNoAxeViolations } from '../../../../testing/a11y';
import { METRICS_SOURCE, type MetricsSource } from '../../../core/scroll/metrics-source';
import { NotificationService } from '../../../core/services/notification.service';
import { SaveBarComponent } from './save-bar.component';

describe('SaveBarComponent', () => {
  const inputs = { dirty: false, writeEnabled: true, saving: false, tokenNeeded: false };

  afterEach(() => document.documentElement.style.removeProperty('scroll-padding-bottom'));

  it.each([
    [false, 'No unsaved changes'],
    [true, 'Unsaved changes'],
  ])('announces the status when dirty is %s', async (dirty, status) => {
    await render(SaveBarComponent, { inputs: { ...inputs, dirty } });

    expect(screen.getByRole('status')).toHaveTextContent(status);
  });

  it('asks to save when Save is pressed, and not while a save is running', async () => {
    const user = userEvent.setup();
    const save = vi.fn();
    const view = await render(SaveBarComponent, {
      inputs: { ...inputs, dirty: true },
      on: { save },
    });

    await user.click(screen.getByRole('button', { name: 'Save' }));
    view.fixture.componentRef.setInput('saving', true);
    view.fixture.detectChanges();
    await user.click(screen.getByRole('button', { name: 'Save' }));

    expect(save).toHaveBeenCalledOnce();
  });

  it('marks Save unavailable with nothing to save, keeping it focusable', async () => {
    const user = userEvent.setup();
    const save = vi.fn();
    await render(SaveBarComponent, { inputs, on: { save } });
    const button = screen.getByRole('button', { name: 'Save' });

    await user.click(button);

    expect(button).toHaveAttribute('aria-disabled', 'true');
    expect(button).toHaveFocus();
    expect(save).not.toHaveBeenCalled();
  });

  it.each([
    [{ dirty: true }, 'Nothing is kept until you save'],
    [{ dirty: false }, 'Everything matches what this browser has saved'],
    [{ dirty: false, justSaved: true }, 'Saved in this browser'],
  ])('speaks of this browser in the demo (%o)', async (state, detail) => {
    await render(SaveBarComponent, { inputs: { ...inputs, ...state, demo: true } });

    expect(screen.getByRole('status')).toHaveTextContent(detail);
    expect(screen.getByRole('status')).not.toHaveTextContent(/server|dashboard\.yaml/);
  });

  it('disables Save without a write token on the server, and says why', async () => {
    await render(SaveBarComponent, { inputs: { ...inputs, writeEnabled: false } });

    const save = screen.getByRole('button', { name: 'Save' });
    expect(save).toBeDisabled();
    expect(save).toHaveAccessibleDescription(/CONFIG_WRITE_TOKEN/);
  });

  it('moves focus to the token field when the prompt opens, and back to Save on Cancel', async () => {
    const user = userEvent.setup();
    const cancelToken = vi.fn();
    const view = await render(SaveBarComponent, { inputs, on: { cancelToken } });

    view.fixture.componentRef.setInput('tokenNeeded', true);
    view.fixture.detectChanges();
    await view.fixture.whenStable();
    expect(screen.getByLabelText('Write token')).toHaveFocus();
    await expectNoAxeViolations(view.container);

    await user.click(screen.getByRole('button', { name: 'Cancel' }));
    expect(cancelToken).toHaveBeenCalledOnce();
    expect(screen.getByRole('button', { name: 'Save' })).toHaveFocus();
  });

  it('confirms the typed token trimmed, and says what is missing for a blank one', async () => {
    const user = userEvent.setup();
    const confirmToken = vi.fn();
    const view = await render(SaveBarComponent, {
      inputs: { ...inputs, tokenNeeded: true },
      on: { confirmToken },
    });
    const notifications = view.fixture.debugElement.injector.get(NotificationService);

    await user.click(screen.getByRole('button', { name: 'Save token & save' }));
    expect(notifications.notifications()).toMatchObject([
      { level: 'error', message: expect.stringContaining('Enter the write token to save.') },
    ]);
    await user.type(screen.getByLabelText('Write token'), '  secret {Enter}');

    expect(confirmToken).toHaveBeenCalledExactlyOnceWith('secret');
  });

  it('reserves its height as scroll padding while mounted, so focus stays above it', async () => {
    let resized: () => void = () => undefined;
    const source: Partial<MetricsSource> = {
      observeSize: (element, listener) => {
        Object.defineProperty(element, 'offsetHeight', { configurable: true, value: 68 });
        resized = listener;
        return () => undefined;
      },
    };
    const view = await render(SaveBarComponent, {
      inputs,
      providers: [{ provide: METRICS_SOURCE, useValue: source }],
    });

    resized();
    expect(document.documentElement.style.scrollPaddingBottom).toBe('68px');

    view.fixture.destroy();
    expect(document.documentElement.style.scrollPaddingBottom).toBe('');
  });
});

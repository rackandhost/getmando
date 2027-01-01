import { render, screen } from '@testing-library/angular';
import userEvent from '@testing-library/user-event';

import { expectNoAxeViolations } from '../../../../testing/a11y';
import { DemoService } from '../../../core/services/demo.service';
import { DemoNoticeComponent } from './demo-notice.component';

describe('DemoNoticeComponent', () => {
  const demo = { reset: vi.fn() };

  const setup = async () => {
    const view = await render(DemoNoticeComponent, {
      providers: [{ provide: DemoService, useValue: demo }],
    });
    return { ...view, user: userEvent.setup() };
  };
  const button = (name: string) => screen.getByRole('button', { name });

  beforeEach(() => demo.reset.mockReset());

  it('says where changes are kept', async () => {
    await setup();

    expect(screen.getByRole('region', { name: 'Demo' })).toHaveTextContent(
      'your changes are saved only in this browser',
    );
  });

  it('resets only after confirmation, which takes focus', async () => {
    const { user } = await setup();

    await user.click(button('Reset demo'));

    expect(demo.reset).not.toHaveBeenCalled();
    expect(button('Delete and reset')).toHaveFocus();

    await user.click(button('Delete and reset'));

    expect(demo.reset).toHaveBeenCalledOnce();
  });

  it('can be cancelled from the keyboard, returning focus', async () => {
    const { user } = await setup();
    await user.click(button('Reset demo'));

    await user.tab();
    await user.keyboard('{Enter}');

    expect(demo.reset).not.toHaveBeenCalled();
    expect(button('Reset demo')).toHaveFocus();
  });

  it('has no accessibility violations, asking or not', async () => {
    const { container, user } = await setup();
    await expectNoAxeViolations(container);

    await user.click(button('Reset demo'));

    await expectNoAxeViolations(container);
  });
});

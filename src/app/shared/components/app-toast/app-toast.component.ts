import {
  afterNextRender,
  ChangeDetectionStrategy,
  Component,
  ElementRef,
  inject,
  Injector,
  viewChildren,
} from '@angular/core';

import { Notification, NotificationService } from '../../../core/services/notification.service';

@Component({
  selector: 'app-toast',
  templateUrl: './app-toast.component.html',
  host: {
    class:
      'pointer-events-none fixed top-5 right-5 z-[1000] w-[min(380px,calc(100vw-40px))] max-[640px]:top-3 max-[640px]:right-3 max-[640px]:left-3 max-[640px]:w-auto',
  },
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class AppToastComponent {
  private readonly notificationService = inject(NotificationService);
  private readonly injector = inject(Injector);
  private readonly dismissButtons = viewChildren<ElementRef<HTMLButtonElement>>('dismissButton');

  protected readonly notifications = this.notificationService.notifications;

  /** Decorative level icon; the level label carries the meaning. Literal classes for Tailwind. */
  protected readonly icons: Record<Notification['level'], { tone: string; path: string }> = {
    error: { tone: 'bg-down/16 text-down', path: 'M12 7v6M12 16.5v.5' },
    success: { tone: 'bg-up/16 text-up', path: 'M6 12.5l4 4L18 8' },
    warning: { tone: 'bg-accent/16 text-accent', path: 'M12 11v6M12 7.5v.5' },
    info: { tone: 'bg-text/16 text-text', path: 'M12 11v6M12 7.5v.5' },
  };

  protected dismiss(id: number): void {
    const notifications = this.notifications();
    const dismissedIndex = notifications.findIndex((notification) => notification.id === id);
    const focusIndex =
      dismissedIndex === notifications.length - 1 ? dismissedIndex - 1 : dismissedIndex;

    this.notificationService.dismiss(id);

    if (focusIndex < 0 || notifications.length === 1) return;

    afterNextRender(() => this.dismissButtons()[focusIndex]?.nativeElement.focus(), {
      injector: this.injector,
    });
  }
}

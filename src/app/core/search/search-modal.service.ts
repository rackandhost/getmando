import { Injectable, signal } from '@angular/core';

/**
 * Open state of the search modal, shared by its triggers (the `/` shortcut, the dock and the rail
 * buttons) and the modal that renders it.
 */
@Injectable({ providedIn: 'root' })
export class SearchModalService {
  private readonly openState = signal(false);
  readonly isOpen = this.openState.asReadonly();

  private readonly triggers = new Set<HTMLElement>();

  open(): void {
    this.openState.set(true);
  }

  close(): void {
    this.openState.set(false);
  }

  /**
   * Register a button that opens the modal; focus returns to it when the modal was opened from
   * no element in particular (the `/` shortcut).
   * @returns A function that forgets the button
   */
  registerTrigger(trigger: HTMLElement): () => void {
    this.triggers.add(trigger);
    return () => this.triggers.delete(trigger);
  }

  /**
   * Focus the first registered trigger that takes focus. The rail renders two and shows one at a
   * time; `focus()` does nothing on the hidden one, so the shown one is the one that ends up focused.
   */
  focusTrigger(): void {
    for (const trigger of this.triggers) {
      trigger.focus({ preventScroll: true });
      if (trigger.ownerDocument.activeElement === trigger) return;
    }
  }
}

import { Injectable, signal } from '@angular/core';

/**
 * Open state of the search modal, shared by its triggers (the `/` shortcut, the dock and the rail
 * buttons) and the modal that renders it.
 */
@Injectable({ providedIn: 'root' })
export class SearchModalService {
  private readonly openState = signal(false);
  readonly isOpen = this.openState.asReadonly();

  open(): void {
    this.openState.set(true);
  }

  close(): void {
    this.openState.set(false);
  }
}

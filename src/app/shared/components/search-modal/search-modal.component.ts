import {
  ChangeDetectionStrategy,
  Component,
  DestroyRef,
  effect,
  ElementRef,
  inject,
  signal,
  untracked,
  viewChild,
} from '@angular/core';
import { DOCUMENT } from '@angular/common';
import { NgIcon, provideIcons } from '@ng-icons/core';
import { heroMagnifyingGlass } from '@ng-icons/heroicons/outline';

import { SearchModalService } from '../../../core/search/search-modal.service';

let nextId = 0;

/**
 * The Spotlight-style search dialog, shared by both layouts. It is a native `<dialog>` shown with
 * `showModal()`, so the browser gives it the focus trap, makes the page behind inert, handles `Esc`
 * and draws it in the top layer. `SearchModalService` owns whether it is open; every way out (`Esc`,
 * the `ESC` button, the backdrop, the service) ends in the dialog's `close` event, which clears the
 * query and returns focus.
 */
@Component({
  selector: 'app-search-modal',
  imports: [NgIcon],
  templateUrl: 'search-modal.component.html',
  viewProviders: [provideIcons({ heroMagnifyingGlass })],
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class SearchModalComponent {
  private readonly modal = inject(SearchModalService);
  private readonly document = inject(DOCUMENT);

  private readonly dialog = viewChild.required<ElementRef<HTMLDialogElement>>('dialog');
  private readonly queryField = viewChild.required<ElementRef<HTMLInputElement>>('queryField');
  private readonly closeButton = viewChild.required<ElementRef<HTMLButtonElement>>('closeButton');

  protected readonly queryId = `search-modal-${nextId++}-query`;
  protected readonly query = signal('');

  private returnFocusTo: HTMLElement | null = null;
  private pressedOnBackdrop = false;

  constructor() {
    effect(() => {
      const open = this.modal.isOpen();
      const dialog = this.dialog().nativeElement;
      untracked(() => (open ? this.show(dialog) : this.hide(dialog)));
    });
    inject(DestroyRef).onDestroy(() => this.modal.close());
  }

  private show(dialog: HTMLDialogElement): void {
    if (dialog.open) return;
    this.returnFocusTo = this.document.activeElement as HTMLElement | null;
    dialog.showModal();
    this.queryField().nativeElement.focus();
  }

  private hide(dialog: HTMLDialogElement): void {
    if (dialog.open) dialog.close();
  }

  /** Runs for every way the dialog closes. */
  protected onClosed(): void {
    this.query.set('');
    this.modal.close();

    const previous = this.returnFocusTo;
    this.returnFocusTo = null;
    if (previous && previous !== this.document.body && previous.isConnected) {
      previous.focus({ preventScroll: true });
    } else {
      this.modal.focusTrigger();
    }
  }

  protected close(): void {
    this.dialog().nativeElement.close();
  }

  protected setQuery(event: Event): void {
    this.query.set((event.target as HTMLInputElement).value);
  }

  /**
   * The native modal keeps focus off the page but lets it leave for the browser's own interface after
   * the last control. The dialog has two focusable controls, the query field and `ESC`, so wrapping at
   * those two edges keeps `Tab` and `Shift+Tab` cycling inside it.
   */
  protected onDialogKeydown(event: KeyboardEvent): void {
    if (event.key !== 'Tab') return;
    const first = this.queryField().nativeElement;
    const last = this.closeButton().nativeElement;
    const [leaving, entering] = event.shiftKey ? [first, last] : [last, first];
    if (event.target !== leaving) return;
    event.preventDefault();
    entering.focus();
  }

  /** A press and release on the backdrop closes; a text selection dragged out of the field does not. */
  protected onDialogMouseDown(event: MouseEvent): void {
    this.pressedOnBackdrop = event.target === event.currentTarget;
  }

  protected onDialogClick(event: MouseEvent): void {
    if (this.pressedOnBackdrop && event.target === event.currentTarget) this.close();
  }
}

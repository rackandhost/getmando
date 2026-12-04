import { DOCUMENT } from '@angular/common';
import { Directive, inject } from '@angular/core';

import { SearchModalService } from '../../core/search/search-modal.service';

const EDITABLE = 'input, textarea, select, [contenteditable]:not([contenteditable="false"])';

/**
 * Opens the search modal on `/`. The dashboard views mount it, not `AppShell`, because the shell
 * also wraps `/configure`, which has no search modal.
 *
 * It matches the produced character (`event.key === '/'`), so Shift is allowed: on Spanish, French and
 * German layouts `/` needs it. Ctrl, Meta and Alt are left to the browser and the OS. It stays out of
 * the way of an IME composition, of any open dialog (the search modal itself and the theme picker) and
 * of editable targets, and only calls `preventDefault` when it opens the modal.
 */
@Directive({
  selector: '[appSearchShortcut]',
  host: { '(document:keydown)': 'onKeydown($event)' },
})
export class SearchShortcutDirective {
  private readonly modal = inject(SearchModalService);
  private readonly document = inject(DOCUMENT);

  protected onKeydown(event: KeyboardEvent): void {
    if (event.key !== '/') return;
    if (event.ctrlKey || event.metaKey || event.altKey || event.isComposing) return;
    if (this.document.querySelector('dialog[open]')) return;
    if (event.target instanceof Element && event.target.closest(EDITABLE)) return;

    event.preventDefault();
    this.modal.open();
  }
}

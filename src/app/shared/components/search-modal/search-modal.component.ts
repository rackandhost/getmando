import {
  ChangeDetectionStrategy,
  Component,
  computed,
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
import { heroGlobeAlt, heroMagnifyingGlass } from '@ng-icons/heroicons/outline';

import { BOOKMARKS_CATEGORY, SearchEngine } from '../../../core/models/dashboard.models';
import { activateLink, type LinkTarget } from '../../../core/search/activate-link';
import { SearchModalService } from '../../../core/search/search-modal.service';
import { buildWebSearchUrl } from '../../../core/search/web-search-url';
import { AppService } from '../../../core/services/app.service';
import { AppStatusService } from '../../../core/services/app-status.service';
import { IconService } from '../../../core/services/icon.service';
import { SearchService } from '../../../core/services/search.service';
import { SettingsService } from '../../../core/services/settings.service';

let nextId = 0;

type GroupId = 'applications' | 'bookmarks' | 'web';

interface SearchRow {
  /** Position in the flattened list, which is what the highlight walks. */
  index: number;
  title: string;
  subtitle: string;
  /** Icon of an application or bookmark; web rows draw a globe instead. */
  iconUrl: string | null;
  /** Health of an application with `healthCheck: true` once a check has run. */
  status: 'up' | 'down' | null;
  /** What activating the row opens. */
  link: LinkTarget;
}

interface SearchGroup {
  id: GroupId;
  label: string;
  rows: SearchRow[];
}

const GROUP_LABELS: Record<GroupId, string> = {
  applications: 'Applications',
  bookmarks: 'Bookmarks',
  web: 'Search the web',
};

/**
 * The Spotlight-style search dialog, shared by both layouts. It is a native `<dialog>` shown with
 * `showModal()`, so the browser gives it the focus trap, makes the page behind inert, handles `Esc`
 * and draws it in the top layer. `SearchModalService` owns whether it is open; every way out (`Esc`,
 * the `ESC` button, the backdrop, the service) ends in the dialog's `close` event, which clears the
 * query and returns focus.
 *
 * The modal does its own matching over every application and bookmark: its query never reaches the
 * dashboard grid. Focus stays in the query field; the highlighted option is exposed through
 * `aria-activedescendant`.
 */
@Component({
  selector: 'app-search-modal',
  imports: [NgIcon],
  templateUrl: 'search-modal.component.html',
  viewProviders: [provideIcons({ heroGlobeAlt, heroMagnifyingGlass })],
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class SearchModalComponent {
  private readonly modal = inject(SearchModalService);
  private readonly appService = inject(AppService);
  private readonly appStatusService = inject(AppStatusService);
  private readonly iconService = inject(IconService);
  private readonly searchService = inject(SearchService);
  private readonly settingsService = inject(SettingsService);
  private readonly document = inject(DOCUMENT);

  private readonly dialog = viewChild.required<ElementRef<HTMLDialogElement>>('dialog');
  private readonly queryField = viewChild.required<ElementRef<HTMLInputElement>>('queryField');
  private readonly closeButton = viewChild.required<ElementRef<HTMLButtonElement>>('closeButton');

  private readonly id = nextId++;
  protected readonly queryId = `search-modal-${this.id}-query`;
  protected readonly listId = `search-modal-${this.id}-list`;
  protected readonly query = signal('');
  /** Index of the highlighted row; clamped by `highlighted` when the list shrinks. */
  private readonly highlight = signal(0);

  protected readonly groups = computed<SearchGroup[]>(() => {
    const query = this.query().trim();
    const showDescriptions = this.settingsService.settings().showDescriptions;
    const statuses = this.appStatusService.statuses();
    const matches = this.searchService.matchApps(this.appService.apps(), this.query());
    let index = 0;

    const itemRows = (bookmarks: boolean): SearchRow[] =>
      matches
        .filter((app) => (app.category === BOOKMARKS_CATEGORY.id) === bookmarks)
        .map((app) => ({
          index: index++,
          title: app.name,
          subtitle: showDescriptions ? app.description : new URL(app.url).hostname,
          iconUrl: this.iconService.getIconUrl(app),
          status: app.healthCheck ? (statuses[app.id]?.status ?? null) : null,
          link: { href: app.url, newTab: app.openNewTab },
        }));

    const webRows = (): SearchRow[] =>
      query === ''
        ? []
        : this.searchService
            .searchEngines()
            .filter((engine): engine is SearchEngine => engine !== undefined)
            .map((engine) => ({
              index: index++,
              title: `Search “${query}” on ${engine.name}`,
              subtitle: engine.name,
              iconUrl: null,
              status: null,
              link: { href: buildWebSearchUrl(engine, query), newTab: true },
            }));

    const groups: SearchGroup[] = [
      { id: 'applications', label: GROUP_LABELS.applications, rows: itemRows(false) },
      { id: 'bookmarks', label: GROUP_LABELS.bookmarks, rows: itemRows(true) },
      { id: 'web', label: GROUP_LABELS.web, rows: webRows() },
    ];
    return groups.filter((group) => group.rows.length > 0);
  });

  private readonly rows = computed(() => this.groups().flatMap((group) => group.rows));
  private readonly rowCount = computed(() => this.rows().length);

  /** Index of the highlighted row, or -1 when the list is empty. */
  protected readonly highlighted = computed(() => Math.min(this.highlight(), this.rowCount() - 1));

  /** A query nothing answers: no match and no engine to search the web with. */
  protected readonly noResults = computed(
    () => this.query().trim() !== '' && this.rowCount() === 0,
  );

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

  protected optionId(index: number): string {
    return `${this.listId}-option-${index}`;
  }

  protected groupId(id: GroupId): string {
    return `${this.listId}-group-${id}`;
  }

  protected statusName(status: 'up' | 'down'): string {
    return status === 'up' ? 'online' : 'offline';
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
    this.highlight.set(0);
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
    this.highlight.set(0);
  }

  protected setHighlight(index: number): void {
    this.highlight.set(index);
  }

  protected onQueryKeydown(event: KeyboardEvent): void {
    if (event.key === 'ArrowDown' || event.key === 'ArrowUp') {
      event.preventDefault();
      this.move(event.key === 'ArrowDown' ? 1 : -1);
    } else if (event.key === 'Enter') {
      // Enter confirms an IME composition: it must not open anything.
      if (event.isComposing) return;
      const row = this.rows()[this.highlighted()];
      if (!row) return;
      event.preventDefault();
      this.activate(row, event);
    }
  }

  /**
   * Opens the row through a real link, inside the user's own key or click event (see `activateLink`),
   * then closes, clears and returns focus.
   */
  protected activate(row: SearchRow, event: MouseEvent | KeyboardEvent): void {
    activateLink(row.link, event);
    this.close();
  }

  /** Moves the highlight one row, wrapping at both ends, and keeps it in view in the scrolling list. */
  private move(step: 1 | -1): void {
    const count = this.rowCount();
    if (count === 0) return;
    const next = (this.highlighted() + step + count) % count;
    this.highlight.set(next);
    this.dialog()
      .nativeElement.querySelector(`#${this.optionId(next)}`)
      ?.scrollIntoView({ block: 'nearest' });
  }

  /**
   * `Escape` closes and clears from anywhere in the dialog. `Tab` is wrapped by hand: the native modal
   * keeps focus off the page but lets it leave for the browser's own interface after the last control.
   * The dialog has two focusable controls, the query field and `ESC`, so wrapping at those two edges
   * keeps `Tab` and `Shift+Tab` cycling inside it.
   */
  protected onDialogKeydown(event: KeyboardEvent): void {
    if (event.key === 'Escape') {
      event.preventDefault();
      this.close();
      return;
    }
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

/** What a search row opens: a URL, in a new tab or in the current one. */
export interface LinkTarget {
  href: string;
  newTab: boolean;
}

/** The modifier state of the key or click event that triggered the activation. */
export type ActivationModifiers = Partial<Pick<MouseEvent, 'ctrlKey' | 'metaKey' | 'shiftKey'>>;

/**
 * Open a target by clicking a transient real link, so the browser applies its own rules
 * (modifier keys, new-tab policy) exactly as for an application card.
 *
 * Call it synchronously inside the user's key or click event: the click then belongs to the
 * user's gesture and the new tab is not treated as a blocked popup.
 * @param link - URL and whether it opens in a new tab
 * @param trigger - Triggering event (or its modifiers); Ctrl, Meta and Shift are forwarded
 */
export function activateLink(link: LinkTarget, trigger: ActivationModifiers): void {
  const anchor = document.createElement('a');
  anchor.href = link.href;
  if (link.newTab) {
    anchor.target = '_blank';
    anchor.rel = 'noopener noreferrer';
  }

  // Attached for the dispatch: some browsers only follow links that are in the document.
  document.body.appendChild(anchor);
  try {
    anchor.dispatchEvent(
      new MouseEvent('click', {
        bubbles: true,
        cancelable: true,
        ctrlKey: trigger.ctrlKey ?? false,
        metaKey: trigger.metaKey ?? false,
        shiftKey: trigger.shiftKey ?? false,
      }),
    );
  } finally {
    anchor.remove();
  }
}

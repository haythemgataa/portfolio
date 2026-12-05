"use client";

import { useEffect, type RefObject } from "react";

/**
 * Escape, and the Tab trap that makes `aria-modal` a promise rather than a claim — for the site's
 * two dialogs, the colophon and the message form.
 *
 * It was written inline in `Colophon.tsx` and became a hook the day a second dialog needed it, for
 * the reason `useScrollLock` gives about itself: the two copies would be the same thirty lines
 * agreeing only until one of them was fixed. `Lightbox.tsx` keeps its own handler, because its keys
 * are not these — the arrows step through the set there.
 *
 * On `window` rather than a React `onKeyDown`, which is the trap the lightbox documents: a subtree
 * handler only fires for keys pressed *inside* the subtree, so it stops working the moment focus
 * escapes — exactly the situation a trap exists for. The `!root.contains(active)` branch is the
 * recovery path for focus that has already leaked.
 */
export function useDialogKeys(dialogRef: RefObject<HTMLElement | null>, close: () => void): void {
  useEffect(() => {
    const handleKey = (event: KeyboardEvent) => {
      if (event.key === 'Escape') { close(); return }
      if (event.key !== 'Tab') { return }

      const root = dialogRef.current;
      if (!root) { return }
      const focusable = Array.from(
        root.querySelectorAll<HTMLElement>(
          'a[href], button:not([disabled]), input:not([disabled]), select, textarea:not([disabled]), [tabindex]:not([tabindex="-1"])'
        )
      ).filter(el => !el.hasAttribute('tabindex') || el.getAttribute('tabindex') !== '-1');
      if (focusable.length === 0) { return }

      const first = focusable[0];
      const last = focusable[focusable.length - 1];
      const active = document.activeElement as HTMLElement | null;

      if (event.shiftKey) {
        if (active === first || !root.contains(active)) {
          event.preventDefault();
          last.focus();
        }
      } else if (active === last || !root.contains(active)) {
        event.preventDefault();
        first.focus();
      }
    };

    window.addEventListener('keydown', handleKey);
    return () => { window.removeEventListener('keydown', handleKey); };
  }, [dialogRef, close]);
}

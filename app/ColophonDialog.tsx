"use client";

import { useEffect, useId, useRef } from "react";
import ReactDOM from "react-dom";
import { AnimatePresence, motion } from "framer-motion";
import { COLOPHON } from "./lib/colophon";
import { usePrefersReducedMotion } from "./usePrefersReducedMotion";
import { useScrollLock } from "./useScrollLock";
import { useDialogKeys } from "./useDialogKeys";
import styles from "./Colophon.module.css";

/**
 * The one spring every overlay on this site uses, taken from `Lightbox.tsx` rather than picked
 * again here. Two overlays easing differently is a difference a reader can feel and nobody chose.
 */
const CHROME_SPRING = { type: 'spring', stiffness: 700, damping: 50 } as const;

/**
 * The colophon's dialog and the `AnimatePresence` that lets it animate its own exit — a component
 * cannot animate its own unmount, so something that outlives it has to own that. The two are one
 * module because this is what `Colophon.tsx` fetches on demand: the trigger in the footer is on
 * every page of the site, and the dialog, with framer-motion and its stylesheet, is for the reader
 * who presses it.
 */
export default function ColophonHost({ open, close }: { open: boolean; close: () => void }) {
  return (
    <AnimatePresence>
      {open ? <ColophonDialog close={close} /> : null}
    </AnimatePresence>
  );
}

/**
 * The dialog. Mounted only while open, which is what lets it portal without a mount guard: it can
 * only be reached from client state that a press sets, so it is never part of a server render.
 * (`Lightbox.tsx` gets away without one for the same reason.)
 *
 * Everything structural here is the lightbox's, deliberately — it is the only shippable overlay
 * this codebase has. What is reused: the `window`-level key handler, the focus round trip, the
 * reference-counted scroll lock (as a shared hook, since a second copy of that counter is a bug),
 * the backdrop-as-sibling layering, and the close button's two-span cross.
 *
 * What differs, and only this: the backdrop **veils** rather than replaces. The lightbox is a total
 * takeover of the gallery and so paints an opaque `--background-primary`; this is a panel over a
 * page you are still reading, so it takes `--backdrop`.
 */
const ColophonDialog: React.FC<{ close: () => void }> = ({ close }) => {
  const dialogRef = useRef<HTMLDivElement>(null);
  const closeRef = useRef<HTMLButtonElement>(null);
  const titleId = useId();
  const prefersReducedMotion = usePrefersReducedMotion();

  useScrollLock();

  // Focus in on open. Handing it back is the caller's job — see the note on `close` above.
  useEffect(() => {
    closeRef.current?.focus();
  }, []);

  // Escape and the Tab trap — shared with the message dialog, see `useDialogKeys`.
  useDialogKeys(dialogRef, close);

  return ReactDOM.createPortal(
    <div
      ref={dialogRef}
      className={styles.root}
      role="dialog"
      aria-modal="true"
      aria-labelledby={titleId}
    >
      {/* A sibling under the sheet rather than its parent, which is what saves the content a
          `stopPropagation`: the sheet paints above by z-index, so a press on it never reaches
          here. `aria-hidden` because the close button already carries the dismiss. */}
      <motion.div
        initial={{ opacity: 0 }}
        animate={{ opacity: 1 }}
        exit={{ opacity: 0 }}
        transition={CHROME_SPRING}
        className={styles.backdrop}
        aria-hidden="true"
        onClick={close}
      />
      <motion.div
        // The fade carries *what changed* and the scale is the ornament, so reduced motion keeps
        // the first and drops the second — the split the lightbox's own stepping already makes.
        initial={{ opacity: 0, scale: prefersReducedMotion ? 1 : 0.97 }}
        animate={{ opacity: 1, scale: 1 }}
        exit={{ opacity: 0, scale: prefersReducedMotion ? 1 : 0.97 }}
        transition={CHROME_SPRING}
        className={styles.sheet}
      >
        <button
          ref={closeRef}
          type="button"
          className={styles.close}
          aria-label="Close colophon"
          onClick={close}
        >
          {/* Two real spans, not `::before`/`::after`: pseudo-elements cannot be moved as a unit,
              since each would carry its own rotation and the press would have to be written into
              both transforms. They stack in one grid cell, so there is no translate for those
              rotations to compose with. Straight from `Lightbox.module.css`. */}
          <span className={styles.closeIcon} aria-hidden="true">
            <span className={styles.closeBar} />
            <span className={styles.closeBar} />
          </span>
        </button>

        <h2 id={titleId} className={styles.title}>Colophon</h2>

        <div className={styles.groups}>
          {COLOPHON.map((group) => (
            <section key={group.label} className={styles.group}>
              <h3 className={styles.groupLabel}>{group.label}</h3>
              <ul className={styles.list}>
                {group.items.map((item) => (
                  <li key={item.name} className={styles.item}>
                    {item.href ? (
                      <a
                        className={styles.link}
                        href={item.href}
                        target="_blank"
                        rel="noreferrer"
                      >
                        {item.name}
                      </a>
                    ) : (
                      <span className={styles.name}>{item.name}</span>
                    )}
                    {item.note ? <span className={styles.note}>{item.note}</span> : null}
                  </li>
                ))}
              </ul>
            </section>
          ))}
        </div>
      </motion.div>
    </div>,
    document.body,
  );
};

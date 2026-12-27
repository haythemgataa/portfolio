"use client";

import { useRef, useState } from "react";
import { lazyOverlay } from "./lazyOverlay";
import footer from "./SiteFooter.module.css";

// Fetched when the reader reaches for the button, not with the page: see `lazyOverlay`.
const { Overlay: ColophonOverlay, warm } = lazyOverlay<{ open: boolean; close: () => void }>(
  () => import("./ColophonDialog"),
);

/**
 * What the site is made of, in a dialog off the footer — the note at the back of the book.
 *
 * This file is the trigger; the dialog is `ColophonDialog.tsx`, with the `AnimatePresence` that
 * plays its exit. They were one file until December 2026, which put framer-motion in the script
 * of every page for a dialog few readers open. The trigger starts the fetch when a pointer or
 * keyboard focus reaches it, so the code is normally there by the press; if it is not, the dialog
 * opens when it lands, and if it cannot be fetched the button goes back to closed.
 */
const Colophon: React.FC = () => {
  const [open, setOpen] = useState(false);
  const triggerRef = useRef<HTMLButtonElement>(null);

  return (
    <>
      <button
        ref={triggerRef}
        type="button"
        className={footer.colophon}
        aria-haspopup="dialog"
        aria-expanded={open}
        onPointerEnter={warm}
        onFocus={warm}
        onClick={() => setOpen(true)}
      >
        Colophon
      </button>
      <ColophonOverlay
        wanted={open}
        onFail={() => setOpen(false)}
        open={open}
        close={() => {
          setOpen(false);
          // Handed back explicitly rather than left to the dialog's own unmount cleanup: the
          // element that had focus when the dialog opened *is* this button, and it is the only
          // thing on screen that says what just closed.
          triggerRef.current?.focus();
        }}
      />
    </>
  );
};

export default Colophon;

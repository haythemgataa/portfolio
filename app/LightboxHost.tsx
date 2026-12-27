"use client";

import { AnimatePresence } from "framer-motion";
import Lightbox from "./Lightbox";
import type { OpenedLightbox } from "./LazyLightbox";

/**
 * The lightbox and the `AnimatePresence` that lets it animate its own exit, as one module, which
 * is the unit `LazyLightbox` fetches: everything on the site that needs framer-motion to show a
 * picture is behind this import and nothing in front of it.
 *
 * Keyed by the caller, because `startingIndex` is seeded into the lightbox's state and read only
 * at mount: a new key is what re-seeds it. See `Gallery`'s note where it builds the key.
 */
export default function LightboxHost({ open }: { open: OpenedLightbox | null }) {
  return (
    <AnimatePresence>
      {open && (
        <Lightbox
          key={open.key}
          attachments={open.attachments}
          startingIndex={open.startingIndex}
          close={open.close}
        />
      )}
    </AnimatePresence>
  );
}

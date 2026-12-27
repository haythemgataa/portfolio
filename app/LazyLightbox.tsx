"use client";

import type { ResolvedMedia } from "./lib/contentTypes";
import { lazyOverlay } from "./lazyOverlay";

/** What the lightbox reads of a picture or a video: a gallery item has these as well as a pool asset. */
export type LightboxMedia = Pick<ResolvedMedia, 'type' | 'url' | 'width' | 'height' | 'posterUrl'> & {
  floating?: boolean;
  alt?: string;
};

/** What is open: the set the lightbox steps through, where it starts, and how it closes. */
export type OpenedLightbox = {
  /** Remounts the lightbox when it changes. See `LightboxHost`. */
  key: string;
  attachments: LightboxMedia[];
  startingIndex: number;
  close: () => void;
};

const { Overlay, warm } = lazyOverlay<{ open: OpenedLightbox | null }>(
  () => import("./LightboxHost"),
  // Nearly every picture on the site opens it, so its code follows the page in rather than
  // waiting for the first press.
  { whenIdle: true },
);

/** Start fetching the lightbox's code, for a caller that can see a press coming. */
export const warmLightbox = warm;

/**
 * The lightbox, with its code and framer-motion fetched after the page rather than with it (see
 * `lazyOverlay`). Rendered where `<AnimatePresence>{open && <Lightbox … />}</AnimatePresence>`
 * used to be, by the conversation, the gallery, a thumbnail row and a case study's pictures.
 *
 * If the code cannot be fetched, the caller's `close` runs, so its state does not go on saying
 * something is open and the next press asks again.
 */
const LazyLightbox: React.FC<{ open: OpenedLightbox | null }> = ({ open }) => (
  <Overlay wanted={open !== null} onFail={() => open?.close()} open={open} />
);

export default LazyLightbox;

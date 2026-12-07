"use client";

import { createContext, useContext, useEffect, useMemo, useRef, useState } from "react";
import { AnimatePresence } from "framer-motion";
import Lightbox from "./Lightbox";
import Attachments from "./Attachments";
import { usePrefersReducedMotion } from "./usePrefersReducedMotion";
import styles from "./ProseImage.module.css";
import { cloudflareImageUrl, DETAIL_QUALITY } from "./lib/cloudflareImage";
import { COLUMN_WIDTH } from "./lib/column";
import type { ResolvedMedia } from "./lib/contentTypes";

/**
 * A picture inside a body of prose — `![alt](filename.webp)` in a case study — and the lightbox
 * that opens it.
 *
 * **It is a client module and `RichText` is not, which is the whole reason it is a separate file.**
 * `RichText` renders from both sides of the RSC boundary: the layout's About and a case study's
 * body are server components, `Profile`'s descriptions are client. Marking `RichText` itself
 * `"use client"` to get an onClick would drag About across the boundary for a feature it does not
 * use. A server component may render a client one, so the split costs nothing and the boundary
 * lands exactly where the interactivity starts.
 */

/**
 * How a picture reaches the lightbox.
 *
 * Context rather than a prop, because the images are rendered by `react-markdown` from deep inside
 * a body of text — there is no call site to thread a handler through. `enabled` is false in the
 * default value, so a `RichText` with no viewer above it (About, a CV description) renders the
 * same figure without a button around it rather than throwing.
 *
 * **The opened media travel through here, not urls into an ordered set.** A lone picture opens as
 * a one-item set and a group as its own items — see `ProseImageViewer` — so there is no document-
 * wide set for an index to be resolved against. `isOpen` is what lets a group hold its advance
 * while the lightbox covers it.
 */
type ViewerApi = {
  enabled: boolean;
  isOpen: boolean;
  open: (items: ResolvedMedia[], index: number) => void;
};

const ViewerContext = createContext<ViewerApi>({ enabled: false, isOpen: false, open: () => {} });

/**
 * Wraps a document so every picture in it opens in the shared lightbox.
 *
 * **A lone picture opens as a single asset: no pager, no arrows, nothing to step to.** The
 * pictures in a case study are spread through a document with prose between them, so they are not
 * a set a reader is browsing — stepping from a v0 screenshot into an unrelated explainer diagram is
 * a move nobody asked for. That needs no option on `Lightbox`: it already hides the control
 * cluster and the click-halves when it is handed fewer than two items, and `next`/`prev` wrap.
 *
 * **A group is the exception, and it is one because the author made it a set** — see
 * `ProseImageGroup`. Its pictures open together, at whichever one was showing, with the pager.
 */
export const ProseImageViewer: React.FC<{
  children: React.ReactNode,
}> = ({ children }) => {
  const [opened, setOpened] = useState<{ items: ResolvedMedia[], index: number } | null>(null);

  // Changes identity only when the lightbox opens or closes, which is the one thing a consumer
  // (a group holding its advance) needs to hear about.
  const api = useMemo(() => ({
    enabled: true,
    isOpen: opened !== null,
    open: (items: ResolvedMedia[], index: number) => setOpened({ items, index }),
  }), [opened]);

  return (
    <ViewerContext.Provider value={api}>
      {children}
      <AnimatePresence>
        {opened && (
          // Keyed on the opened item for the same reason `Gallery` keys it: `startingIndex` is
          // seeded into state and read only at mount, so remounting is what re-seeds it.
          <Lightbox
            key={opened.items[opened.index].url}
            attachments={opened.items}
            startingIndex={opened.index}
            close={() => setOpened(null)}
          />
        )}
      </AnimatePresence>
    </ViewerContext.Provider>
  );
};

/** The steps offered to the browser, capped at the file's own width so Cloudflare never upscales. */
const IMAGE_WIDTHS = [COLUMN_WIDTH, COLUMN_WIDTH * 1.5, COLUMN_WIDTH * 2, COLUMN_WIDTH * 3];

/**
 * The mat's width in CSS px, reaching the stylesheet as a custom property because the Cloudflare
 * request has to subtract it — the `THUMBNAIL_PADDING` pattern. Asking for the whole frame while
 * matted would over-fetch by twice this on each axis.
 */
const MAT = 24;

type ProseImageProps = {
  media: ResolvedMedia,
  alt: string,
  title?: string,
};

const ProseImage: React.FC<ProseImageProps> = ({ media, alt, title }) => {
  const { enabled: openable, open } = useContext(ViewerContext);

  // **Matted is the default, and only an explicit `framed: false` opts out** — the same rule and
  // the same flag a CV thumbnail follows, because it follows from what the file *is* rather than
  // from where it is shown. An app screenshot is a print and wants the mat; artwork that already
  // carries its own margin, or a photograph meant to bleed, sets the flag.
  const matted = media.framed;

  // The box the picture actually occupies, which is the frame less the mat on each side. Asking
  // Cloudflare for the frame instead would over-fetch, the same arithmetic `Attachments` documents.
  const boxWidth = matted ? COLUMN_WIDTH - MAT * 2 : COLUMN_WIDTH;
  const widths = [...new Set([...IMAGE_WIDTHS.filter((w) => w < media.width), media.width])];

  const picture = (
    <div
      className={styles.mount}
      style={{ aspectRatio: `${media.width} / ${media.height}` }}
    >
      {/* eslint-disable-next-line @next/next/no-img-element -- next/image cannot emit a srcset of
          Cloudflare transform URLs, and `images.unoptimized` is on for the whole site anyway: the
          edge does the resizing, not the Next loader. The same call `Gallery.tsx` already makes. */}
      <img
        className={styles.image}
        src={cloudflareImageUrl(media.url, { width: boxWidth, fit: 'contain', quality: DETAIL_QUALITY })}
        srcSet={widths
          .map((w) => `${cloudflareImageUrl(media.url, { width: w, dpr: 1, fit: 'contain', quality: DETAIL_QUALITY })} ${w}w`)
          .join(', ')}
        // The column is `min(COLUMN_WIDTH, 100vw - 48px)` — `.page` pads 24px either side — less the mat.
        // Spelled as a breakpoint rather than a `min()` so it is understood everywhere.
        sizes={
          `(max-width: ${COLUMN_WIDTH + 48}px) calc(100vw - ${48 + (matted ? MAT * 2 : 0)}px), ${boxWidth}px`
        }
        alt={alt}
        width={media.width}
        height={media.height}
        loading="lazy"
        decoding="async"
      />
    </div>
  );

  return (
    <figure className={styles.figure}>
      {/* The aspect-ratio box is on the *mount* rather than the frame, and that is what makes the
          mat exact: inset the picture inside a frame that carries the media's own ratio and the
          picture's box is no longer that ratio, so `object-fit` crops it by the mat. Sizing the
          mount and letting the frame be padding around it keeps the picture uncropped. */}
      <div
        className={styles.frame}
        data-matted={matted}
        style={{ '--mat': `${MAT}px` } as React.CSSProperties}
      >
        {openable ? (
          // No `aria-label`: the button's accessible name falls through to the picture's `alt`,
          // which in a case study is the description of what changed and is worth keeping. A short
          // label like the gallery's "View image" would replace it rather than add to it.
          <button type="button" className={styles.trigger} onClick={() => open([media], 0)}>
            {picture}
          </button>
        ) : (
          picture
        )}
      </div>
      {title ? <figcaption className={styles.caption}>{title}</figcaption> : null}
    </figure>
  );
};

/** How long each picture in a group is shown before the next, in ms. */
const ADVANCE_MS = 5000;

/** One picture of a group, as the markdown named it. */
export type GroupItem = { media: ResolvedMedia, alt: string, title?: string };

/**
 * A run of pictures the author wrote as one paragraph — consecutive `![…]()` lines with no blank
 * line between them — shown as one: a main picture in the gallery's frame, its caption, and the
 * whole run under it as the CV's thumbnail row, advancing on its own.
 *
 * **The main picture is the gallery's object, whatever the asset's `framed` flag says.** A lone
 * prose picture follows the flag and takes a mat; here the row underneath already shows every
 * picture as a matted print, so the main one is the large, flush view of the selected print —
 * the gallery's treatment, media to the frame's edge.
 *
 * **The row is `Attachments`, not a copy of it.** It takes `onSelect`, the prop the Studio's
 * canvas already uses to turn a press into something other than the lightbox, plus `activeIndex`
 * and `advance`, so the strip is the Home page's thumbnails to the pixel — the frame arithmetic,
 * the mat, the drag and the fades included.
 *
 * Every picture is mounted at once, stacked in one box, and the active one is the one at full
 * opacity. That is what makes the change a cross-fade rather than a blank frame while the next
 * file arrives: all of them load with the group, lazily, as the box nears the viewport. The box
 * takes the tallest picture's proportions so the frame never changes height between pictures,
 * and the captions are stacked the same way so a two-line caption cannot move the row under it.
 *
 * **The advance holds whenever a reader is plausibly looking at something else in it**: the
 * pointer is over the group, a keyboard has focus inside it, under half of it is on screen, the
 * tab is hidden, or the lightbox is open. Under `prefers-reduced-motion` it does not run at all —
 * pictures changing by themselves is the motion — and the row is a plain picker.
 */
export const ProseImageGroup: React.FC<{ items: GroupItem[] }> = ({ items }) => {
  const { enabled: openable, isOpen, open } = useContext(ViewerContext);
  const reducedMotion = usePrefersReducedMotion();
  const figureRef = useRef<HTMLElement>(null);
  const [active, setActive] = useState(0);
  const [hovered, setHovered] = useState(false);
  const [keyboardFocus, setKeyboardFocus] = useState(false);
  const [inView, setInView] = useState(false);
  const [pageVisible, setPageVisible] = useState(true);

  useEffect(() => {
    const el = figureRef.current;
    if (!el) return;
    const observer = new IntersectionObserver(
      ([entry]) => setInView(entry.isIntersecting),
      { threshold: 0.5 },
    );
    observer.observe(el);
    return () => observer.disconnect();
  }, []);

  useEffect(() => {
    const onChange = () => setPageVisible(document.visibilityState === "visible");
    document.addEventListener("visibilitychange", onChange);
    return () => document.removeEventListener("visibilitychange", onChange);
  }, []);

  const running = !hovered && !keyboardFocus && inView && pageVisible && !isOpen;
  const media = items.map((item) => item.media);

  // The tallest proportions in the group, so the frame holds one height for all of them.
  const ratio = items.reduce(
    (tallest, { media: m }) => (m.height / m.width > tallest.height / tallest.width ? m : tallest),
    items[0].media,
  );
  const widths = (m: ResolvedMedia) =>
    [...new Set([...IMAGE_WIDTHS.filter((w) => w < m.width), m.width])];

  const stack = (
    <div className={styles.mount} style={{ aspectRatio: `${ratio.width} / ${ratio.height}` }}>
      {items.map(({ media: m, alt }, index) => (
        // eslint-disable-next-line @next/next/no-img-element -- see ProseImage above
        <img
          key={m.url}
          className={styles.slide}
          data-active={index === active}
          aria-hidden={index === active ? undefined : true}
          src={cloudflareImageUrl(m.url, { width: COLUMN_WIDTH, fit: "contain", quality: DETAIL_QUALITY })}
          srcSet={widths(m)
            .map((w) => `${cloudflareImageUrl(m.url, { width: w, dpr: 1, fit: "contain", quality: DETAIL_QUALITY })} ${w}w`)
            .join(", ")}
          sizes={`(max-width: ${COLUMN_WIDTH + 48}px) calc(100vw - 48px), ${COLUMN_WIDTH}px`}
          alt={alt}
          width={m.width}
          height={m.height}
          loading="lazy"
          decoding="async"
        />
      ))}
    </div>
  );

  return (
    <figure
      ref={figureRef}
      className={`${styles.figure} ${styles.group}`}
      // A touch "hover" is the tap itself and is followed by no leave until the next tap
      // elsewhere, so it would park the advance indefinitely. Only a real pointer holds it.
      onPointerEnter={(event) => { if (event.pointerType !== "touch") setHovered(true); }}
      onPointerLeave={() => setHovered(false)}
      // Keyboard focus only: a mouse press focuses a button in most engines, and holding the
      // advance for as long as that focus lingers would stop it after any click.
      onFocus={(event) => setKeyboardFocus(event.target.matches(":focus-visible"))}
      onBlur={(event) => {
        if (!event.currentTarget.contains(event.relatedTarget as Node | null)) {
          setKeyboardFocus(false);
        }
      }}
    >
      <div className={styles.frame} data-matted={false}>
        {openable ? (
          // The name falls through to the visible picture's `alt`; the others are hidden.
          <button type="button" className={styles.trigger} onClick={() => open(media, active)}>
            {stack}
          </button>
        ) : (
          stack
        )}
      </div>
      {items.some((item) => item.title) ? (
        <div className={styles.captions}>
          {/* Divs, not `<figcaption>`s: a figure takes one caption, as its first or last child,
              and this one sits between the picture and the row. */}
          {items.map(({ media: m, title }, index) => (
            <div
              key={m.url}
              className={styles.caption}
              data-active={index === active}
              aria-hidden={index === active ? undefined : true}
            >
              {title}
            </div>
          ))}
        </div>
      ) : null}
      <div className={styles.strip}>
        <Attachments
          attachments={media}
          onSelect={setActive}
          activeIndex={active}
          advance={reducedMotion ? undefined : {
            ms: ADVANCE_MS,
            running,
            onDone: () => setActive((index) => (index + 1) % items.length),
          }}
        />
      </div>
    </figure>
  );
};

export default ProseImage;

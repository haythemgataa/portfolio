import Colophon from "./Colophon";
import LastUpdated from "./LastUpdated";
import LocalTime from "./LocalTime";
import NightStars from "./NightStars";
import layout from "./layout.module.css";
import styles from "./SiteFooter.module.css";
import type { MutedSegment } from "./lib/contentTypes";

type SiteFooterProps = {
  /** `profile.location`, already split — see `splitMuted`. Omitted or empty renders nothing. */
  location?: MutedSegment[],
};

/**
 * The page's closing line: where its author is, when the site was last published, and what it is
 * made of.
 *
 * A server component with no state, so `LAST_UPDATED` below is evaluated once during the build
 * and baked into the export — which is exactly what "last updated" means for a static site. It
 * is deliberately not a content field: a date that has to be remembered is a date that goes
 * stale, and this one cannot, because the only way to change what is published is to rebuild.
 *
 * `timeZone: 'UTC'` pins the answer to the build machine's clock rather than its locale. Without
 * it a build a few hours either side of midnight on the 1st could name the wrong month.
 *
 * **The layout is a stack against a control, and which end each thing sits at is load-bearing.**
 * The place goes above the date because the cursor animation ends *below* the date and hangs some
 * 61px past it — `.footer`'s `padding-bottom` is the room reserved for that — so anything under
 * the date is something the hand lands on top of. The colophon sits at the far right of the row rather
 * than in the stack for the same kind of reason: it is a control, and the stack is two lines of
 * text the cursor is measured against.
 *
 * **It is the night at the end of the page, and the page is a card resting on it.** The footer is
 * a section on a deeper ground; as it scrolls in, the page above pulls in from the window's sides
 * and rounds its bottom corners, so the end of the conversation reads as a lighter card on the
 * night, keeping an even gap around the chat input where the two meet. A dot grid covers the
 * night, margins included, and a few of its dots light up and go out, like stars; the page's glow
 * is mirrored at the foot, rising out of the window's bottom edge as the footer scrolls in and
 * breathing slowly once it is there. See `.night` and `.cardEdge` in the stylesheet for the card
 * and the sky, and `NightStars` for the stars.
 */
const LAST_UPDATED = new Date().toLocaleDateString("en-US", {
  month: "short",
  year: "numeric",
  timeZone: "UTC",
});

const SiteFooter: React.FC<SiteFooterProps> = ({ location }) => {
  return (
    <footer className={`${styles.footer} ${styles.night}`}>
      {/* The sky: decoration only, so hidden from assistive technology and click-through. The
          ground and the dots scroll with the footer; the glow is pinned to the window's bottom
          while the footer scrolls in — see `.skyRail`. */}
      <div className={styles.sky} aria-hidden="true">
        <div className={styles.skyRail}>
          <div className={styles.skyScene}>
            {/* The top of the page's glow, reused rather than restated and drawn upwards from the
                foot — see `.glowMirror`. Pinned to the window's bottom while the footer arrives. */}
            <div className={styles.glowStretch}>
              <div className={`${layout.topGradient} ${styles.glowMirror}`}>
                <div className={layout.topGradientBand} />
              </div>
            </div>
          </div>
        </div>
        {/* The dot grid over the whole night, and the stars that light some of its dots. */}
        <NightStars className={styles.dots} starClassName={styles.star} />
      </div>
      {/* The card's margins and its rounded bottom corners: night, dots included, laid over the
          page's sides and sliding in as the footer arrives. See `.cardEdge`. */}
      <div className={styles.cardEdge} data-side="left" aria-hidden="true">
        <div className={styles.cardEdgeDots} />
      </div>
      <div className={styles.cardEdge} data-side="right" aria-hidden="true">
        <div className={styles.cardEdgeDots} />
      </div>
      <div className={styles.cardCorner} data-side="left" aria-hidden="true" />
      <div className={styles.cardCorner} data-side="right" aria-hidden="true" />
      <div className={styles.row}>
        <div className={styles.stack}>
          {/* The place, and its `{(GMT+1)}` run swapped for the actual clock on hover, focus or a
              press. A client component beside a server one, which is the whole point: this one is
              the visitor's *now*, where the date below it must stay the build's. */}
          <LocalTime segments={location} />
          {/* The date is computed here, in a server component, so it stays the build's date —
              see the note on LastUpdated for why that boundary matters. It renders the whole
              line, label included, because the cursor is positioned against it. */}
          <LastUpdated date={LAST_UPDATED} />
        </div>
        <Colophon />
      </div>
    </footer>
  );
};

export default SiteFooter;

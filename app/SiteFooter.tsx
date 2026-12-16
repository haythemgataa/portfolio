import Colophon from "./Colophon";
import { PlatformIcon, hasPlatformIcon } from "./ContactIcon";
import LastUpdated from "./LastUpdated";
import LocalTime from "./LocalTime";
import styles from "./SiteFooter.module.css";
import { isAddressContact, type ContactItem, type MutedSegment } from "./lib/contentTypes";

type SiteFooterProps = {
  /** `profile.location`, already split — see `splitMuted`. Omitted or empty renders nothing. */
  location?: MutedSegment[],
  /** `contact.items`. The profiles among them become the row of pills; the address does not. */
  contacts?: ContactItem[],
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
 * **It opens on a row of pills, one per profile, sharing the column's width**, and under them the
 * date at one end and the place at the other, with the colophon under the place. The date stands
 * alone on its side because the cursor animation ends *below* it and hangs some 61px past it —
 * `.footer`'s `padding-bottom` is the room reserved for that — so anything under the date is
 * something the hand lands on top of. The colophon, being the one control, goes under the place
 * instead, at the far side from the hand.
 *
 * (The Studio's canvas still draws the older arrangement from the same stylesheet: the place over
 * the date in `.stack`, the colophon on the date's line. Its notes in the stylesheet describe it.)
 */
const LAST_UPDATED = new Date().toLocaleDateString("en-US", {
  month: "short",
  year: "numeric",
  timeZone: "UTC",
});

const SiteFooter: React.FC<SiteFooterProps> = ({ location, contacts = [] }) => {
  // The profiles, in the document's order. The address is left out: it is copied rather than
  // visited, and the header's contact card and the conversation both offer it already.
  const profiles = contacts.filter((item) => !isAddressContact(item));

  return (
    <footer className={styles.footer}>
      {/* One pill per profile, sharing the column's width between them. Each one leaves the site,
          so it opens in a new tab, as the header's contact card does. */}
      {profiles.length > 0 && (
        <ul className={styles.socials} aria-label="Elsewhere">
          {profiles.map((item) => (
            <li key={item.id} className={styles.socialItem}>
              <a
                className={styles.social}
                href={item.url}
                target="_blank"
                rel="noreferrer"
                data-umami-event="Profile opened"
                data-umami-event-platform={item.platform}
                data-umami-event-from="footer"
              >
                {hasPlatformIcon(item.platform) && (
                  <PlatformIcon platform={item.platform} className={styles.socialIcon} />
                )}
                <span className={styles.socialLabel}>{item.platform}</span>
              </a>
            </li>
          ))}
        </ul>
      )}
      <div className={`${styles.row} ${styles.rowDateFirst}`}>
        {/* The date is computed here, in a server component, so it stays the build's date — see
            the note on LastUpdated for why that boundary matters. It renders the whole line, label
            included, because the cursor is positioned against it. */}
        <LastUpdated date={LAST_UPDATED} />
        <div className={styles.stackEnd}>
          {/* The place, and its `{(GMT+1)}` run swapped for the actual clock on hover, focus or a
              press. A client component beside a server one, which is the whole point: this one is
              the visitor's *now*, where the date beside it must stay the build's. */}
          <LocalTime segments={location} />
          <Colophon />
        </div>
      </div>
    </footer>
  );
};

export default SiteFooter;

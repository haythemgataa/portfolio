"use client"

import { useEffect, useId, useLayoutEffect, useRef, useState } from "react";
import Image from "next/image";
import Link from "next/link";
import { usePathname } from "next/navigation";
import styles from "./ChatHeader.module.css";
import profile from "./ProfileHeader.module.css";
import StickyFade from "./StickyFade";
import { CvIcon } from "./ActionIcon";
import Arrow12 from "./Arrow12";
import { CheckIcon, CopyIcon, EnvelopeIcon, PlatformIcon, hasPlatformIcon } from "./ContactIcon";
import { isAddressContact, type ContactItem, type MutedSegment } from "./lib/contentTypes";
import { IS_DEV_BRANCH } from "./lib/site";
import { track } from "./lib/analytics";
import { useCopied } from "./useCopied";
import { keepHeader, navigatesHere, takeKeptHeader } from "./keepHeader";

type ChatHeaderProps = {
  photoUrl: string,
  displayName: string,
  /** The byline, split into plain and muted runs: the status line when there is no availability. */
  status: MutedSegment[],
  /** "Available for work", drawn under the name with a green dot. */
  availability?: string,
  /** Where you are, for the contact card. */
  location: MutedSegment[],
  /** The whole contact row: the address and every profile. They live in the contact card. */
  contacts: ContactItem[],
  /** The downloadable CV, or null when `public/cv.pdf` is absent. */
  cv: { url: string, filename: string } | null,
  /** Whether to offer the Gallery tab: false while the gallery has nothing in it. */
  showGallery: boolean,
};

/**
 * The top of the site as a floating conversation header: a capsule pinned near the top of the
 * window holding who you are talking to, the two pages as a segmented control, and the CV.
 *
 * The links moved off the bar and into a contact card, opened by pressing the name — what pressing
 * a name does in a messaging app. Five platform marks beside the name were five things competing
 * with it, and on a phone they had to be moved down to another row anyway.
 *
 * Shared by `/` and `/gallery` through the layout, so it is never remounted by a tab switch, which
 * is what lets the segment's thumb travel on the press rather than on the route change. Both pages
 * open with it lower down, as part of the opening, and a switch keeps it as it was: docked stays
 * docked, and open stays open until the reader scrolls (see `keepHeader`).
 */
const ChatHeader: React.FC<ChatHeaderProps> = ({
  photoUrl,
  displayName,
  status,
  availability,
  location,
  contacts,
  cv,
  showGallery,
}) => {
  const pathname = usePathname();
  const spaceRef = useRef<HTMLDivElement>(null);
  const [cardOpen, setCardOpen] = useState(false);
  const triggerRef = useRef<HTMLButtonElement>(null);
  const cardRef = useRef<HTMLDivElement>(null);
  const cardId = useId();

  // The tab pressed but not yet navigated to, so the thumb moves with the press: driven off
  // `usePathname()` alone it sat still until the router had the new route, then jumped. Dropped
  // during render when the route catches up — the adjust-state-on-input pattern rather than an
  // effect, which would let a frame with the stale thumb paint.
  const [pendingHref, setPendingHref] = useState<string | null>(null);
  const [lastPathname, setLastPathname] = useState(pathname);
  if (lastPathname !== pathname) {
    setLastPathname(pathname);
    setPendingHref(null);
    setCardOpen(false);
  }
  const selected = pendingHref ?? pathname;

  // A page switch keeps the header as it was (`keepHeader`). This runs once the new page is in the
  // document and before it is painted, so no frame shows it at another offset. The scroll read here
  // is the old page's, or the most the new page allows if it is shorter, which only happens far past
  // the drop. Kept below the drop it is left alone, and the header is exactly as open as it was;
  // past it, the new page goes to the end of the drop: its top, with the header docked.
  useLayoutEffect(() => {
    if (!takeKeptHeader(pathname)) return;
    const drop = spaceRef.current?.offsetHeight ?? 0;
    if (window.scrollY > drop) window.scrollTo(0, drop);
  }, [pathname]);

  // The card closes on Escape (handing focus back to the name) and on a press anywhere outside it.
  useEffect(() => {
    if (!cardOpen) return;
    const onKey = (event: KeyboardEvent) => {
      if (event.key !== 'Escape') return;
      setCardOpen(false);
      triggerRef.current?.focus();
    };
    const onPointer = (event: PointerEvent) => {
      const target = event.target as Node;
      if (cardRef.current?.contains(target) || triggerRef.current?.contains(target)) return;
      setCardOpen(false);
    };
    window.addEventListener('keydown', onKey);
    document.addEventListener('pointerdown', onPointer);
    return () => {
      window.removeEventListener('keydown', onKey);
      document.removeEventListener('pointerdown', onPointer);
    };
  }, [cardOpen]);

  const tabs = [
    { href: '/', label: 'Home' },
    ...(showGallery || pathname === '/gallery' ? [{ href: '/gallery', label: 'Gallery' }] : []),
  ];
  const activeIndex = Math.max(0, tabs.findIndex((tab) => tab.href === selected));

  return (
    <>
      {/* The header starts lower, in the opening's air, and rises to dock at the top as the page
          scrolls, on both pages: by being placed lower in the document, so the rise is the page's own
          scrolling and the docking is `position: sticky`'s, neither of them scripted. The opening
          starts with the print in the corner, the page switch on the right and no capsule yet;
          scrolling forms the capsule (`HeroMorph`). */}
      <div ref={spaceRef} className={styles.heroSpace} data-hero-space="" aria-hidden="true" />
      <header className={styles.bar} data-chat-header="">
        {/* The page's ground behind the docked header, coming up as the page scrolls on past the
            drop rather than switching on as it docks. See `.band`. */}
        <span className={styles.band} data-header-band="" aria-hidden="true" />
        <div className={styles.capsule}>
          {/* Not a heading: the signature under the header is the page's, on both pages. */}
          <div className={styles.heading}>
            <button
              ref={triggerRef}
              type="button"
              className={styles.contact}
              aria-expanded={cardOpen}
              aria-controls={cardId}
              onClick={() => {
                if (!cardOpen) track('Contact card opened');
                setCardOpen((open) => !open);
              }}
            >
              <span className={styles.avatar}>
                {/* The old portfolio's print: drawn large in the corner at the top of the page,
                    tilted, and turned into the capsule's round avatar as the page scrolls. */}
                <span className={`${profile.profilePhoto} ${styles.print}`} aria-hidden="true">
                  <Image src={photoUrl} alt="" width={48} height={48} priority fetchPriority="high" />
                </span>
              </span>
              <span className={styles.identity}>
                <span className={styles.nameRow}>
                  <span className={styles.name}>{displayName}</span>
                  {IS_DEV_BRANCH && <span className={profile.betaBadge}>beta</span>}
                  <svg className={styles.chevron} viewBox="0 0 12 12" aria-hidden="true">
                    <path d="M4.5 3 7.5 6l-3 3" fill="none" stroke="currentColor" strokeWidth="1.5" strokeLinecap="round" strokeLinejoin="round" />
                  </svg>
                </span>
                {availability ? (
                  // A presence line, the way a chat shows someone is online: the green is
                  // `--green`, the one semantic colour the site already ships, meaning "this works".
                  <span className={`${styles.status} ${styles.available}`}>
                    <span className={styles.srOnly}>, </span>
                    <span className={styles.dot} aria-hidden="true" />
                    <span className={styles.availableText}>{availability}</span>
                  </span>
                ) : status.length > 0 && (
                  <span className={styles.status}>
                    <span className={styles.srOnly}>, </span>
                    {status.map((segment, i) => (
                      <span key={i} className={segment.kind === 'muted' ? styles.muted : undefined}>
                        {segment.text}
                      </span>
                    ))}
                  </span>
                )}
              </span>
            </button>
          </div>

          {/* A segmented control rather than tabs on a line: two equal segments and a thumb that
              slides between them. Equal widths are what let the thumb's position be derived
              (`--index` × its own width) instead of measured. */}
          <nav
            className={styles.segments}
            aria-label="Pages"
            style={{ '--count': tabs.length, '--index': activeIndex } as React.CSSProperties}
          >
            <span className={styles.thumb} aria-hidden="true" />
            {tabs.map((tab) => (
              <Link
                key={tab.href}
                href={tab.href}
                // The header puts the scroll where it keeps its look (see `keepHeader`), so the
                // router is told to leave it alone.
                scroll={false}
                className={styles.segment}
                data-active={selected === tab.href}
                aria-current={pathname === tab.href ? 'page' : undefined}
                onClick={(event) => {
                  // Only a press that will navigate this tab moves the thumb early: a cmd-click
                  // opens a new tab and never changes this page's route, so nothing would ever
                  // reset it, and the thumb would sit on the other tab for the rest of the visit.
                  if (!navigatesHere(event) || tab.href === pathname) return;
                  setPendingHref(tab.href);
                  keepHeader(tab.href);
                }}
              >
                {tab.label}
              </Link>
            ))}
          </nav>

          {cv && (
            <a className={styles.cv} href={cv.url} download={cv.filename} data-umami-event="CV downloaded" data-umami-event-from="header">
              <CvIcon className={styles.cvIcon} />
              <span className={styles.srOnly}>Download CV (PDF)</span>
              <span className={styles.tip} aria-hidden="true">Download CV</span>
            </a>
          )}

          {cardOpen && (
            <div ref={cardRef} id={cardId} className={styles.card} role="group" aria-label="Contact">
              <div className={styles.cardHead}>
                <span className={styles.cardAvatar}>
                  <Image src={photoUrl} alt="" width={48} height={48} />
                </span>
                <div>
                  <p className={styles.cardName}>{displayName}</p>
                  {status.length > 0 && (
                    <p className={styles.cardLine}>{status.map((segment) => segment.text).join('')}</p>
                  )}
                  {availability && (
                    <p className={`${styles.cardLine} ${styles.available}`}>
                      <span className={styles.dot} aria-hidden="true" />
                      {availability}
                    </p>
                  )}
                  {location.length > 0 && (
                    <p className={styles.cardLine}>
                      {location.map((segment, i) => (
                        <span key={i} className={segment.kind === 'muted' ? styles.muted : undefined}>
                          {segment.text}
                        </span>
                      ))}
                    </p>
                  )}
                </div>
              </div>
              <ul className={styles.cardList}>
                {contacts.map((item) => (
                  <li key={item.id}>
                    {isAddressContact(item)
                      ? <CopyRow item={item} />
                      : (
                        <a
                          className={styles.row}
                          href={item.url}
                          target="_blank"
                          rel="noreferrer"
                          data-umami-event="Profile opened"
                          data-umami-event-platform={item.platform}
                        >
                          {hasPlatformIcon(item.platform)
                            ? <PlatformIcon platform={item.platform} className={styles.rowIcon} />
                            : <span className={styles.rowIcon} aria-hidden="true" />}
                          <span className={styles.rowPlatform}>{item.platform}</span>
                          <span className={styles.rowHandle}>{item.handle}</span>
                          <span className={styles.rowArrow} aria-hidden="true"><Arrow12 /></span>
                        </a>
                      )}
                  </li>
                ))}
              </ul>
              {cv && (
                <a className={styles.cardCv} href={cv.url} download={cv.filename} data-umami-event="CV downloaded" data-umami-event-from="contact card">
                  <CvIcon className={styles.rowIcon} />
                  Download CV
                </a>
              )}
            </div>
          )}
        </div>
      </header>
      <StickyFade rise />
      {/* Air under the header that scrolls away, so content starts clear of it at rest but the
          pinned header keeps only its own height. The old tab bar's `.airBottom`, for the same
          reason. */}
      <div className={styles.air} aria-hidden="true" />
    </>
  );
};

/** The address row: a press copies it, the contact row's own behaviour. */
const CopyRow: React.FC<{ item: ContactItem }> = ({ item }) => {
  const [copied, copy] = useCopied(item.handle);

  return (
    <button
      type="button"
      className={styles.row}
      onClick={copy}
      data-copied={copied || undefined}
      data-umami-event="Email copied"
    >
      <EnvelopeIcon className={styles.rowIcon} />
      <span className={styles.rowPlatform}>{item.platform}</span>
      <span className={styles.rowHandle}>{item.handle}</span>
      <span className={styles.copyMark} aria-hidden="true">
        <CopyIcon className={styles.copyGlyph} />
        <CheckIcon className={styles.checkGlyph} />
      </span>
      <span className={styles.srOnly} role="status" aria-live="polite">
        {copied ? 'Copied to clipboard' : ''}
      </span>
    </button>
  );
};

export default ChatHeader;

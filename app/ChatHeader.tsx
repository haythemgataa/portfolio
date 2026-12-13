"use client"

import { useEffect, useId, useRef, useState } from "react";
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
 * is what lets the segment's thumb travel on the press rather than on the route change.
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
  const sentinelRef = useRef<HTMLDivElement>(null);
  const [stuck, setStuck] = useState(false);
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

  useEffect(() => {
    const sentinel = sentinelRef.current;
    if (!sentinel) return;
    const observer = new IntersectionObserver(
      ([entry]) => setStuck(!entry.isIntersecting),
      { threshold: 0 },
    );
    observer.observe(sentinel);
    return () => observer.disconnect();
  }, []);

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
  // The home page opens with a hero, and the header starts there as part of it: the print in the
  // corner, the page switch on the right, no capsule yet. Scrolling forms the capsule (`HeroMorph`).
  // The hero's signature is then the page's heading, so the header's name is not a second one.
  const hasHero = pathname === '/';
  const Heading = hasHero ? 'div' : 'h1';

  return (
    <>
      {/* On the home page the header starts lower, in the opening's air, and rises to dock at the
          top as the page scrolls — by being placed lower in the document, so the rise is the page's
          own scrolling and the docking is `position: sticky`'s, neither of them scripted. The
          sentinel comes after it, so "stuck" means docked. */}
      {hasHero && <div className={styles.heroSpace} data-hero-space="" aria-hidden="true" />}
      <div ref={sentinelRef} className={styles.sentinel} aria-hidden="true" />
      <header className={styles.bar} data-stuck={stuck} data-hero={hasHero || undefined} data-chat-header="">
        <div className={styles.capsule}>
          <Heading className={styles.heading}>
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
                <span className={styles.disc}>
                  <Image src={photoUrl} alt="" width={36} height={36} priority fetchPriority="high" />
                </span>
                {/* The old portfolio's print, which the disc is at the top of the home page: drawn
                    large in the corner, tilted, and turned into the disc as the page scrolls. */}
                {hasHero && (
                  <span className={`${profile.profilePhoto} ${styles.print}`} aria-hidden="true">
                    <Image src={photoUrl} alt="" width={48} height={48} priority fetchPriority="high" />
                  </span>
                )}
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
          </Heading>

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
                className={styles.segment}
                data-active={selected === tab.href}
                aria-current={pathname === tab.href ? 'page' : undefined}
                onClick={(event) => {
                  // Only a press that will navigate this tab moves the thumb early: a cmd-click
                  // opens a new tab and never changes this page's route, so nothing would ever
                  // reset it, and the thumb would sit on the other tab for the rest of the visit.
                  if (event.defaultPrevented || event.button !== 0) return;
                  if (event.metaKey || event.ctrlKey || event.shiftKey || event.altKey) return;
                  if (tab.href === pathname) return;
                  setPendingHref(tab.href);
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
      <StickyFade stuck={stuck} />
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

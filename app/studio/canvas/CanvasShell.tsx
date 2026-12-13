'use client';

import Image from 'next/image';
import { useEffect, useMemo, useRef, useState } from 'react';
import About from '../../About.module.css';
import { CvIcon, MessageIcon } from '../../ActionIcon';
import LastUpdated from '../../LastUpdated';
import RichText from '../../RichText';
import Signature from '../../Signature';
import StickyFade from '../../StickyFade';
import footer from '../../SiteFooter.module.css';
import header from '../../ProfileHeader.module.css';
import layout from '../../layout.module.css';
import tabs from '../../Tabs.module.css';
import { splitMuted } from '../../lib/contentTypes';
import { SIGNATURE } from '../../lib/signature';
import { useStudio } from '../lib/studioContext';
import Editable from './Editable';
import styles from './canvas.module.css';

/**
 * Everything the site's root layout renders around a page — the glow, the avatar block, the tab
 * bar, About and the footer — with the text made editable.
 *
 * It is the layout's markup restated rather than the layout itself, and that boundary is worth
 * being clear about. `layout.tsx` is a server component that reads `content/cv.json` off disk,
 * so it renders what is *saved*; the canvas has to render what is being typed. The stylesheets
 * are imported from the real modules, so everything measurable here — the 600px column, the
 * bar's height and its two gaps, the avatar's well, About's margins — comes from the site's own
 * files and cannot drift. What is restated is only the shape of the DOM.
 */

/**
 * Where the site's sticky section headers park, restated from `layout.tsx` — which is now a
 * single token rather than a sum, because the pinned bar is no longer as tall as the resting one
 * and the arithmetic belongs beside the numbers it adds up. See `--tab-bar-gap-stuck`.
 */
const STICKY_TOP = 'var(--tab-bar-stuck-height)';

/**
 * The old CV's tab bar, switching the canvas instead of navigating.
 *
 * This is now the only copy. The site's tab bar (`Tabs.tsx`, deleted when the home page became a
 * conversation; `git show 6217706:app/Tabs.tsx`) was the original, and its stylesheet,
 * `Tabs.module.css`, is still the one this draws from. The travelling pill is that file's
 * construction — one masked cell per tab, a counter-slid copy of the row inside each, and the two
 * custom properties its geometry is derived from. It was restated rather than imported for one
 * reason: the site's tabs were `<Link>`s, because they are real routes. Here they select which
 * document the canvas is showing, which is not navigation and must not unmount the editor.
 *
 * `data-stuck` is driven by a zero-height sentinel, as the site's bar did, and pinning it to
 * `true` was wrong in both directions: the fade hanging below the bar washed out the top of
 * About at rest, and the pill's glow reflection — which fades out precisely because a stuck bar
 * has no glow overhead any more — was off while the glow was still on screen. The observer's
 * root is the canvas rather than the viewport, because the canvas is the scroller here.
 */
const CanvasTabs: React.FC = () => {
  const { tab, setTab } = useStudio();
  const sentinelRef = useRef<HTMLDivElement>(null);
  const [isStuck, setIsStuck] = useState(false);

  useEffect(() => {
    const sentinel = sentinelRef.current;
    if (!sentinel) return;
    // `root: null` would measure against the viewport, which the canvas is not: it is a
    // scroller inset below the toolbar, so the sentinel leaves *its* box, not the window's.
    const root = sentinel.closest(`.${styles.canvas}`);
    const observer = new IntersectionObserver(([entry]) => setIsStuck(!entry.isIntersecting), {
      root,
      threshold: 0,
    });
    observer.observe(sentinel);
    return () => observer.disconnect();
  }, []);

  // The labels are the site's — "Home" and "Gallery", which `ChatHeader`'s segments still use —
  // renamed from "CV" once both tabs were named as places rather than one as a document. The keys are internal and stay as they were.
  const entries = [
    { key: 'cv' as const, label: 'Home' },
    { key: 'gallery' as const, label: 'Gallery' },
  ];
  const activeIndex = entries.findIndex((entry) => entry.key === tab);

  return (
    <>
      {/* The bar's resting air, the half of it that scrolls away rather than travelling with the
          pinned bar. Restated from the old `Tabs.tsx` along with the rest of this markup; leaving
          it out put the canvas 20px out against the CV page on each side of the bar — see
          `.airTop` in Tabs.module.css. */}
      <div className={tabs.airTop} aria-hidden="true" />
      <div ref={sentinelRef} className={tabs.sentinel} aria-hidden="true" />
      <div className={tabs.sticky} data-stuck={isStuck}>
        {/* `tabs.bar` is not optional here: it is where `--tab-inner-gap` is declared now, so a
            canvas nav without it has an undefined gap and the pill's geometry collapses. */}
        <div className={tabs.bar}>
          <nav
            className={tabs.tabs}
            // The site's name for the same bar. It was "Canvas", which named the tool rather than
            // what the bar switches between.
            aria-label="Pages"
            style={
              {
                '--tab-count': entries.length,
                '--active-index': Math.max(activeIndex, 0),
              } as React.CSSProperties
            }
          >
            {entries.map((entry) => (
              <button
                key={entry.key}
                type="button"
                className={[tabs.tab, styles.canvasTab].join(' ')}
                onClick={() => setTab(entry.key)}
                data-active={tab === entry.key}
                aria-current={tab === entry.key ? 'page' : undefined}
              >
                {entry.label}
              </button>
            ))}
            {activeIndex >= 0 && (
              <span className={tabs.pillLayer} aria-hidden="true">
                {entries.map((cell, cellIndex) => (
                  <span
                    key={cell.key}
                    className={tabs.pillCell}
                    style={{ '--cell-index': cellIndex } as React.CSSProperties}
                  >
                    <span className={tabs.pillWindow}>
                      <span className={tabs.pillTravel}>
                        <span className={tabs.pillFill} />
                        {entries.map((entry) => (
                          <span key={entry.key} className={tabs.pillLabel}>
                            {entry.label}
                          </span>
                        ))}
                      </span>
                    </span>
                  </span>
                ))}
              </span>
            )}
          </nav>
          {/* The site's two round actions, drawn and inert. They are not content — nothing in the
              three files names them — so there is nothing to edit; they are here so the bar has
              the shape it has on `/`. Always both, where the site draws each only when it can
              work (a Turnstile key, a `public/cv.pdf`): the canvas cannot see either from the
              browser. The tabs are fixed-width, so a missing button on `/` moves nothing else. */}
          <div className={tabs.actions} aria-hidden="true">
            <span className={tabs.action}>
              <MessageIcon className={tabs.actionIcon} />
            </span>
            <span className={tabs.action}>
              <CvIcon className={tabs.actionIcon} />
            </span>
          </div>
        </div>
      </div>
      {/* The site's own fade, handed this bar's stuck state as `ChatHeader` hands it the site's.
          It was `tabs.fade`, which stopped existing when the fade moved out of Tabs.module.css
          into `StickyFade`, so the canvas had drawn no fade under a pinned bar since. */}
      <StickyFade stuck={isStuck} />
      {/* After the fade, not before it: the fade pins at `--sticky-top` and a spacer between the
          two would delay that pin. The order the old `Tabs.tsx` used. */}
      <div className={tabs.airBottom} aria-hidden="true" />
    </>
  );
};

/**
 * The photo and the signature, exactly as on the site.
 *
 * **The name is not edited here, and that is the split holding rather than an omission.** What a
 * visitor can read is edited where it sits; the signature is not text a visitor reads but a
 * drawing traced from a nine-glyph subset of one script face, so there is no string on the page
 * to click and no way to retype it into a shape this font could set. `displayName` is therefore
 * a fact about the document — the heading's accessible name, the tab title, the card's
 * `og:siteName` — and facts about the document live in the inspector. Same move the contact
 * row's `platform` and `handle` made when they became marks on a pill.
 *
 * The real `Signature` component is used rather than restated, so the canvas cannot show a mark
 * the build does not.
 */
const CanvasHeader: React.FC = () => {
  const { cv, urlFor, select } = useStudio();
  const profile = cv.profile;

  return (
    <header className={header.header}>
      <button
        type="button"
        className={[header.profilePhoto, styles.photoButton].join(' ')}
        onClick={() => select({ kind: 'profile' })}
        title="The photo is swapped on disk — see the inspector"
      >
        <Image src={urlFor(profile.photo)} alt="" width={48} height={48} priority />
      </button>
      <h1
        className={header.name}
        style={{ '--signature-pad': `${SIGNATURE.pad}px` } as React.CSSProperties}
      >
        <Signature label={profile.displayName ?? ''} />
      </h1>
    </header>
  );
};

/** The introduction, above the bar and shared by both tabs — the layout renders it once. */
const CanvasAbout: React.FC = () => {
  const { cv, select, setProfileField } = useStudio();
  const about = cv.profile.about ?? '';

  return (
    <section className={About.about} aria-label="About">
      <div className={About.description}>
        <Editable
          as="div"
          multiline
          value={about}
          onChange={(next) => setProfileField('about', next)}
          placeholder="Markdown. Rendered under the signature, above the tabs, on both routes."
          label="About"
          onEdit={() => select({ kind: 'profile' })}
        >
          {about ? <RichText text={about} /> : null}
        </Editable>
      </div>
    </section>
  );
};

/**
 * The closing line. "Last updated" is the *build's* date on the site and cannot be authored, so
 * here it shows today's — which is what the next build would stamp. The location beside it is
 * content, and is editable.
 */
const CanvasFooter: React.FC = () => {
  const { cv, select, setProfileField } = useStudio();
  const location = cv.profile.location ?? '';
  const segments = useMemo(() => splitMuted(location), [location]);
  const today = useMemo(
    () => new Date().toLocaleDateString('en-US', { month: 'short', year: 'numeric', timeZone: 'UTC' }),
    []
  );

  return (
    <footer className={footer.footer}>
      <div className={footer.row}>
        <LastUpdated date={today} />
        <p className={footer.location}>
          <Editable
            value={location}
            onChange={(next) => setProfileField('location', next)}
            placeholder="Location"
            label="Location"
            onEdit={() => select({ kind: 'profile' })}
          >
            {segments.map((segment, i) =>
              segment.kind === 'muted' ? (
                <span key={i} className={footer.locationMuted}>
                  {segment.text}
                </span>
              ) : (
                <span key={i}>{segment.text}</span>
              )
            )}
          </Editable>
        </p>
      </div>
    </footer>
  );
};

const CanvasShell: React.FC<{ children: React.ReactNode }> = ({ children }) => {
  const { select } = useStudio();

  return (
    <div
      className={styles.canvas}
      // A press on the page's own background is how you stop editing one thing without
      // starting another. Anything selectable stops the event before it gets here.
      onMouseDown={() => select({ kind: 'none' })}
    >
      <div className={layout.page}>
        <div className={layout.column} style={{ '--sticky-top': STICKY_TOP } as React.CSSProperties}>
          <div className={layout.dotTexture} aria-hidden="true" />
          <div className={layout.topGradient} aria-hidden="true">
            <div className={layout.topGradientBand} />
          </div>
          <CanvasHeader />
          <CanvasAbout />
          <CanvasTabs />
          {children}
          <CanvasFooter />
        </div>
      </div>
    </div>
  );
};

export default CanvasShell;

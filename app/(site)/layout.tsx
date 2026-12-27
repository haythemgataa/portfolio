import type { Metadata } from "next";
import "../globals.css";
import styles from "../layout.module.css";
import Analytics from "../Analytics";
import EdgeGlow from "../EdgeGlow";
import GlowReturnScript, { returnColours } from "../GlowReturnScript";
import ChatHeader from "../ChatHeader";
import HeroMorph from "../HeroMorph";
import { HeroSignature } from "../Hero";
import SiteFooter from "../SiteFooter";
import ThemeScript from "../ThemeScript";
import HoverIntentScript from "../HoverIntentScript";
import ThemeSwitch from "../ThemeSwitch";
import { switzer } from "../lib/font";
import { chromeAssetUrlIfPresent, faviconIcons } from "../lib/chromeAsset";
import { loadProfileData } from "../lib/contentLoader";
import { hasGalleryItems } from "../lib/galleryLoader";
import { ogImages } from "../lib/ogImage";
import { IS_PRODUCTION_DEPLOY, PORTFOLIOS_HERE_URL, SITE_URL, pageTitle } from "../lib/site";
import { THEME_SWITCH_ENABLED } from "../lib/theme";

export async function generateMetadata(): Promise<Metadata> {
  const cv = await loadProfileData();
  const images = await ogImages();
  const { displayName, byline, availability } = cv.profile;
  // The name and what the person does. The name alone was the whole title, which told a search
  // result and a link preview who, and nothing about what for.
  const heading = byline ? `${displayName} — ${byline}` : displayName;
  // `profile.description`, with the availability after it as a sentence of its own. Appended here
  // rather than written into the description, so taking `availability` out of `cv.json` when it
  // stops being true takes it out of the search result too. The byline is the fallback: it was the
  // whole description before the field existed.
  const about = cv.profile.description || byline || '';
  const description = [about, availability]
    .filter((part): part is string => Boolean(part))
    .map((part) => (/[.!?]$/.test(part) ? part : `${part}.`))
    .join(' ');
  return {
    // The site had no idea what its own origin was. `metadataBase` is what resolves every
    // relative URL the metadata layer emits — canonicals here, and whatever a social card
    // eventually needs — against the real host instead of being dropped or guessed at.
    //
    // Deliberately *not* setting `alternates.canonical` at this level: metadata is inherited,
    // so a canonical here would be handed to every route that does not override it, and
    // /gallery would claim to be a duplicate of /. Each page declares its own.
    metadataBase: new URL(SITE_URL),
    // Suffixed on the dev deploy — see `pageTitle`, which is also why the two `title` fields in
    // the card blocks below are left bare.
    title: pageTitle(heading),
    description,
    // One favicon per theme, picked by a `media` query on the link rather than swapped by
    // script — the same reason a heading's `-dark` icon goes through `<picture>`. See
    // `faviconIcons`, which both this and the 404 read so the pair cannot drift.
    icons: faviconIcons(),
    // **Keeps every non-production deploy out of search.** Verified live before this existed:
    // `dev.haythem.cv` served `User-Agent: * / Allow: /`, no `X-Robots-Tag` and no robots meta,
    // so the whole preview was crawlable and indexable.
    //
    // Declared here rather than per route because metadata is inherited *per field*: `/` and
    // `/gallery` each override `alternates` and `openGraph` without touching this, so both pick it
    // up. `global-not-found.tsx` deliberately declares none — Next already injects `noindex` into
    // that route, and a second, competing tag is a bug its comment records.
    //
    // `undefined` on production rather than an explicit `index: true`: a page with nothing to say
    // about indexing is the normal case, and emitting `all` would be one more tag to keep honest.
    // `robots.txt` stays permissive on every branch precisely so this tag can be read — see the
    // note in `app/robots.ts`.
    robots: IS_PRODUCTION_DEPLOY ? undefined : { index: false, follow: false },
    // The card's image is named here, and it did not used to be. `app/opengraph-image.png` is a
    // file convention, and a convention attaches to the *segment* it sits in — which used to be
    // this layout's own, so declaring `openGraph` here still got the image for free. Splitting the
    // routes into `(site)` and `(study)` root layouts moved `/` into a group and ended that: the
    // home page silently lost its `og:image` while `/gallery`, which names the file by hand, kept
    // one. Every route that declares this block now goes through `ogImages()`, which derives the
    // dimensions, the alt text and a cache-busting hash from the bytes — see the note there.
    openGraph: {
      type: 'website',
      url: '/',
      siteName: displayName,
      title: heading,
      description,
      images,
    },
    twitter: {
      card: 'summary_large_image',
      title: heading,
      description,
      images,
    },
  };
}

/**
 * The header and tab bar live here rather than in each page so they survive navigation
 * between `/` and `/gallery`. Those are sibling route segments, so anything rendered
 * inside their pages is unmounted and remounted on every switch — which would reset the
 * sticky bar's state and make it impossible to animate the active pill between tabs.
 * Keeping them in the layout also stops the avatar from re-mounting on each switch.
 */
export default async function RootLayout({
  children,
}: Readonly<{
  children: React.ReactNode;
}>) {
  const [cv, showGallery] = await Promise.all([
    loadProfileData(),
    hasGalleryItems(),
  ]);
  const hasReturn = Object.keys(returnColours(cv.caseStudies.items)).length > 0;
  const cvUrl = chromeAssetUrlIfPresent('cv.pdf');

  /* The theme script below writes `data-theme` onto `<html>` before React hydrates, which is the
     entire point of it being inline and blocking — and it is also, unavoidably, a hydration
     mismatch: the server sent no such attribute and React's own render produces none, so React
     reports the DOM it found as wrong. The attribute is *deliberately* not part of the render,
     because there is nothing to render it from on the server — the value lives in the visitor's
     `localStorage` — so the warning has nothing to tell us and no way to be satisfied.
     `suppressHydrationWarning` covers exactly one element's own attributes and text, not its
     subtree, so nothing below is silenced.

     It was gated on the same flag as the theme script, while that script was the only thing that
     touched this element. `HoverIntentScript` now writes a class here on every branch, production
     included, for the same reason and with the same consequence, so the suppression is on
     everywhere. It still covers this one element's own attributes and nothing below it.

     A plain block comment rather than a JSX one, and that is not a style choice: a JSX comment is
     an expression container, valid only among an element's children, so at the top of a
     `return (` it does not parse. */
  return (
    <html lang="en" className={switzer.variable} suppressHydrationWarning>
      <head>
        {/* Applies a stored theme before the first paint, so a forced dark never flashes light on
            the way in — see ThemeScript.tsx for why it is inline and blocking. It is a component
            rather than a literal here because `global-not-found.tsx` bypasses this layout and has
            to emit the same script itself, and two copies of one string is one copy too many. */}
        <ThemeScript />
        {/* Hover effects wait for the pointer to really move — see HoverIntentScript.tsx. */}
        <HoverIntentScript />
        {/* Hands the CV's glow a study's colour when the reader has just come back from that
            study, so it can turn back into the sweep. Inline and blocking for the same reason as
            the theme, and it renders nothing when no study has a colour of its own. */}
        <GlowReturnScript studies={cv.caseStudies.items} />
        {/* Production only, and a component rather than the tag inline because the 404 bypasses
            this layout and has to emit the same thing — see Analytics.tsx. */}
        <Analytics />
        {/* An introduction of this person on another site — see `PORTFOLIOS_HERE_URL`. Written
            here because `<head>` is, and the Metadata API has no field for an arbitrary `<link>`;
            it is in the HTML the server sends and it draws nothing. On `/` and `/gallery` both,
            since both are this person's site. */}
        <link rel="me" href={PORTFOLIOS_HERE_URL} />
      </head>
      <body>
        <div className={styles.page}>
          <div
            className={styles.column}
            // Sticky elements below park under the conversation header, which is always there.
            // The header sits flush with the top of the document, so the column's top padding
            // goes: a chat header starts at the window's edge.
            style={{
              '--sticky-top': 'var(--chat-header-height)',
              paddingTop: 0,
            } as React.CSSProperties}>
            {/* Drawn in CSS, not loaded. Sized against this column rather than the viewport
                so the glow lands on the content at every browser width, and nested in two
                elements so the horizontal and vertical falloffs multiply without
                `mask-composite`. See `.topGradient` in layout.module.css. */}
            {/* Page grain, under the glow. See `.dotTexture` in layout.module.css. */}
            <div className={styles.dotTexture} aria-hidden="true" />
            <div className={styles.topGradient} aria-hidden="true">
              <div className={styles.topGradientBand}>
                {/* The way back from a case study: paints nothing unless `GlowReturnScript` has
                    defined a study's colour, and then turns that colour back into the sweep.
                    Rendered only when there is a study it could return from. */}
                {hasReturn ? (
                  <div className={`${styles.topGradientBrand} ${styles.topGradientReturn}`} />
                ) : null}
              </div>
            </div>
            {/* Everything above the bar has to be identical on both routes, and that is the
                whole constraint: the bar is sticky and shared, so whatever sits above it decides
                where it rests, and anything route-specific up there makes it jump when the tabs
                are switched.

                The signature block and About both satisfy that — the introduction reads the
                same on `/` and `/gallery` — so they sit together as one opening, which is what
                the design asks for. The layout renders About rather than each page for the same
                reason: the text is one fact, not two.

                What must stay *below* the bar is anything that differs per route, and the CV's
                gallery teaser is the case that proves it: 500px of CV-only content up here
                moved the bar by exactly that much between the two tabs. */}
            {/* The conversation header: a floating capsule with the name (which opens a contact
                card holding the links), the pages as a segmented control, and the CV. It replaces
                the old tab bar, whose message button became the chat input on `/`. Its drop, which
                is the one thing above it, is the same on both routes. */}
            <ChatHeader
              photoUrl={cv.profile.profilePhoto}
              displayName={cv.profile.displayName}
              status={cv.profile.bylineSegments}
              availability={cv.profile.availability}
              contacts={cv.contact.items}
              // `public/cv.pdf`, if one has been put there: chrome at the `public/` root rather
              // than in the media pool. Named for the person on the way out.
              cv={cvUrl ? { url: cvUrl, filename: `${cv.profile.displayName} CV.pdf` } : null}
              showGallery={showGallery}
            />
            {/* The page's main landmark: its heading and whatever the route renders, between the
                header and the footer, which are landmarks of their own. A plain block with no
                box of its own, so margins collapse through it and every sticky thing inside is
                bounded as it was: the header stays outside, a child of the column, and the chat
                input and the gallery's filter bar are bounded by their own parents. */}
            <main>
              {/* The name, written across the header's print: the opening's other half, and the
                  page's heading. Here rather than in each page because both pages open with it, and
                  in the layout a switch leaves it drawn where it is instead of drawing it again. */}
              <HeroSignature displayName={cv.profile.displayName} />
              {/* Renders nothing: it turns the scroll into the header's morph and the signature's
                  fade. Here for the same reason as the two it drives, so a switch leaves it running. */}
              <HeroMorph />
              {children}
            </main>
            {/* Below the bar, so unlike the header it does not have to be identical per route —
                it is here rather than in the home page because it closes *every* page, and the
                gallery would otherwise just stop after its last item. */}
            <SiteFooter location={cv.profile.locationSegments} contacts={cv.contact.items} />
          </div>
        </div>
        {/* Outside `.page` because it is `fixed` and belongs to the session rather than the
            document — inside the column it would be a child of a stacking context and could end
            up under the tab bar. */}
        {THEME_SWITCH_ENABLED && <ThemeSwitch />}
        {/* Renders nothing: it writes the cursor's position onto `<html>` for every lit edge on
            the page to read. Deliberately not in `global-not-found.tsx`, which is a server
            component with no client JavaScript at all and is worth keeping that way for one
            effect. */}
        <EdgeGlow />
      </body>
    </html>
  );
}

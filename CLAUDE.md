# CLAUDE.md

This file provides guidance to Claude Code (claude.ai/code) when working with code in this repository.

## Commands

- `npm run dev` — Start dev server (localhost:3000)
- `npm run build` — Build static export to `out/`, then strip the placeholder route (`scripts/clean-export.mjs`)
- `npm run lint` — Run ESLint (flat config in `eslint.config.mjs`)
- `npm run check:cdn` — Assert the Cloudflare image gate emits `/cdn-cgi/image/` URLs for
  production builds and none outside them. Runs two builds; not part of `npm run build`.

`scripts/` holds `branch.mjs` — which is where `PRODUCTION_BRANCH` and the `CF_PAGES_BRANCH`
lookup live, read by both `next.config.ts` and `clean-export.mjs` so the two cannot come to
disagree about what "production" is — plus `clean-export.mjs` and `fetch-font.mjs`, both of which `npm run build` runs
(the second via `prebuild`, and also on `postinstall` and `predev`), plus `gen-signature.mjs`,
which is wired to nothing and is meant to be. The one-shot migrations that produced the current
content model are gone — see git history if you need them.

- `node scripts/gen-signature.mjs <path to ThePrestigeSignature-Subset.otf>` — re-trace the
  signature into `app/lib/signature.ts`. Run it by hand, on a machine that has the OTF, when the
  name or its size changes; see **The signature** below for why the font is neither committed nor
  served, and therefore why a fresh clone can build without ever having it.

- `npm run fetch:font` — download `app/fonts/Switzer-Variable.woff2` if it is missing or does not
  match the pinned hash. Normally there is no reason to run it by hand; it is wired to the three
  lifecycle hooks above so a fresh checkout, an install and a build all get the file.

No test framework is configured.

`out/` is gitignored, so the export is never committed.

**Cloudflare Pages does *not* run `npm run build` on deploy — its build command is
`npx next build`.** This line said otherwise and was wrong. npm lifecycle scripts only run for
`npm run <script>`, so on a deploy neither `prebuild` nor `clean-export.mjs` executes; the font
still arrives because `postinstall` runs during `npm clean-install`. Two consequences, and the
second is the one that bites: `/__placeholder__` is a live 200 URL on the deployed site (see the
404 section), and **anything added to the `build` script is a local-only step.** An `X-Robots-Tag`
injection was added to `clean-export.mjs` and was silently a no-op on every deploy — verified only
after the fact, which is the lesson. Check a claim like this against the project's actual build
config before relying on it.

**`functions/` is the one thing a deploy builds besides the export.** Pages compiles every file under
it as a Pages Function on each deploy, independently of the build command, and routes only `/api/*`
to them. Today that is `functions/api/contact.ts`, the message form's endpoint — see **The CV
download and messages**. `npm run dev` has no Pages runtime, so `app/api/contact/route.dev.ts` stands in
for it locally. `.dev.ts` counts as a route only under `npm run dev`, through the `pageExtensions` in
`next.config.ts`, and `output: 'export'` is applied to production builds only for the same file's sake,
since it rejects a non-static route handler even in dev. The tradeoff is that static-export violations
surface at `npm run build` rather than in dev. Like the `X-Robots-Tag` lesson above, the first deploy
is the place to verify it rather than assume it: `POST /api/contact` on `dev.haythem.cv` should answer JSON, not the 404 page.

### Editing content

**By hand, in `content/`.** There was a dev-only editor at `/studio` until 2026-12-25, which drew the
old CV page and made it editable; it was removed with everything only its canvas used (in git history:
`git show 31eb377:app/studio/Studio.tsx`). Three things it did are now the author's to do:

- **Dimensions are measured by hand.** A new file in `public/media/` needs its `media.json` entry with
  its real `width` and `height`, and a replaced one needs them checked: nothing warns when a record
  disagrees with its file. CONTENT-SCHEMA.md has a script that finds the ones that do.
- **Nothing collects unused files.** Removing a reference leaves the file in the pool. Before deleting
  one, search `content/` for its name, and remember the references nothing names: a `-dark` or `-tile`
  sibling is found by convention, a video's `poster` is named in `media.json`, and the platform tiles
  are named in `app/lib/conversation.ts`.
- **Some of `cv.json` is a record rather than something drawn.** `profile.galleryPreview`, an item's
  `media` and `icon`, and a case study's `cover` were the old CV page's, and nothing reads them today.

## Architecture

This is a **static portfolio/CV site** built with Next.js 16 (App Router) + React 19 + TypeScript. It uses `output: 'export'` in next.config.ts to produce a fully static site deployed to **Cloudflare Pages**.

### Routing

- `/` — Home page: the hero (`Hero.tsx`) and the conversation (`Conversation.tsx`), drawn from
  `content/conversation.md` and `cv.json` (see **The home page** below)
- `/gallery` — Standalone media gallery (see **Gallery** below)
- `/[slug]` — Dynamic case study pages generated from markdown files in `content/case-studies/`

**There are two root layouts, and `app/layout.tsx` no longer exists.** The routes sit in
`app/(site)/` and `app/(study)/` route groups, each with its own `layout.tsx`. A route group's
folder name is not part of the URL, so every path above is unchanged.

This is the only way the App Router gives a route a different `<html>` shell, and the alternative
was worse. `/` and `/gallery` are sibling segments under `(site)`'s layout, which is precisely what
keeps `ChatHeader` mounted across a tab switch — remount it and the segment's thumb has nothing to
slide from. Moving that chrome down into the two pages so a third page could opt out of it would
have broken the thumb to fix the wrong thing. The same was true of the old `ProfileHeader` and
`Tabs`, and was verified then: a probe attribute stamped on the live `Tabs` node survived a `/` →
`/gallery` navigation.

Three consequences worth knowing:

- **`(study)/layout.tsx` re-declares `metadataBase`.** It is a *root*, not a child, so it inherits
  nothing — the same trap `global-not-found.tsx` documents. Unset, Next bakes `http://localhost:3000`
  into every absolute URL.
- **It imports the font from `lib/font.ts` rather than calling `localFont()`.** A second call emits
  a second `@font-face` and an extra stylesheet link on *every page of the site*. Measured after
  the split: one `@font-face` each for Switzer and Bellina, and all four pages — `/`, `/gallery`,
  `/deeppcb`, `404` — carry the identical font variable class.
- **Moving between root layouts is a full page load**, per Next's own docs. So the links to a study and
  the case study's `← Back` are hard navigations. On a static export that costs nothing, and both
  were tested end to end: `next/link` works in both directions here, unlike on `global-not-found`,
  which has no app tree for the router to reconcile into at all.
- `/robots.txt`, `/sitemap.xml` — generated by `app/robots.ts` and `app/sitemap.ts`
- `/llms.txt` — generated by `app/llms.txt/route.ts` (see **Readable without JavaScript** below)
- `404.html` — `app/global-not-found.tsx` (see **The 404** below)
- All pages are statically generated at build time via `generateStaticParams()`

#### The 404

**It is `app/global-not-found.tsx`, not `app/not-found.tsx`, and the whole design follows from
that.** A `not-found.tsx` renders as the root layout's `children` — measured, that leaves 286px of
clear space at 1280x800 and **134px at 375px wide**, in a hole between About and the real footer,
with ~514px of chrome fixed above and below it whatever the viewport (measured when the CV was the
home page). The conversation below does not go in that, and the page would scroll (the default 404
already did: 1314px of document in an 800px window). `global-not-found` is the only convention that steps
outside the layout, which is why `experimental.globalNotFound` is on in `next.config.ts`. It is
experimental and taken deliberately: Next's own production checklist recommends the file, and a
break would fail the build rather than ship a bad page. Verified against `output: 'export'` — it
emits `out/404.html` (byte-identical to `_not-found.html`) carrying none of the layout's chrome.

Bypassing the layout means re-declaring what it provides, and each is **imported rather than
restated**, because a second copy is the failure mode:

- **The font moved to `app/lib/font.ts`.** Calling `localFont()` a second time does not dedupe the
  *CSS*: the woff2 is emitted once but Next generates a second `@font-face`, a second variable
  class and an extra stylesheet `<link>` **on every page of the site**. Verified: one `@font-face`,
  one woff2, and all three pages share one variable class.
- **The pre-paint theme script moved to `app/ThemeScript.tsx`**, gated on `THEME_SWITCH_ENABLED`,
  which moved to `lib/theme.ts` beside the storage key. Otherwise the 404 is the one page that
  ignores a forced theme.
- **`metadataBase` is not inherited.** Unset, Next bakes `http://localhost:3000` into the card
  tags. **No `robots` entry is declared** — Next already injects `noindex` into this route at build
  time, and adding one emitted a competing second tag whose `nofollow` would have discouraged
  crawlers from following the link home.
- The glow and dot texture are `layout.module.css`'s own elements, reused so the transcribed alpha
  ramps keep one home. `.dotTexture`'s fixed `height: 560px` is the one thing that needed a local
  override (`.grain`): as an absolutely positioned box it still contributes scrollable overflow, so
  on a short window it handed the page exactly `560 − viewportHeight` of scroll — 170px at 844x390.

**The way out is a plain `<a href="/">`, never `next/link`, and that is a fix rather than a
preference.** It is a link in the conversation now ("the main site"), and the rule binds every link
on the page. Because this file replaces the root layout instead of rendering inside it, the client
router has no app tree here to reconcile a new route into. A `<Link>` still intercepted the press
and pushed `/` into the address bar, then aborted the fetch — leaving the 404 on screen at the
site's own URL, which is worse than doing nothing. Reproduced from a real 404 path and from
`/404.html` alike, and fixed by letting the browser do a full document load. It is a link home
rather than a `history.back()` button for a separate reason: on a 404 the history is unknowable,
and in a fresh tab `back()` does nothing at all.

**The page is a short conversation, played one message at a time** (`NotFoundChat.tsx`, December
2026): the visitor says hello and that they are lost, I say that is fine, they ask where to go, and
I point them to the main site and then to MelodySheep. It replaced a numeral in the footer date's
Figma *selected* frame, a sentence and a "Back to the CV" pill (in git history:
`git show 512eb72:app/NotFound.module.css`). Six things:

- **It is the home page's chat, drawn from `Conversation.module.css`**: the visitor's bubbles
  orange on the right, mine muted on the left, runs, squircles through `SmoothSkin`
  and the narrowing to the widest line through `useFitWidth`. None of the home page's furniture —
  no times, no receipts, no thread buttons. `TypingDots` and `BubbleTail` moved out of
  `Conversation.tsx` into `BubbleParts.tsx` for it, so the 404 draws them without importing the
  conversation's module (markdown, the lightbox, the composer).
- **That makes it a client component, and the 404 used to ship none.** The squircles and the
  narrowing need a measured layout, and restating the bubbles as server markup would have drawn
  circular corners and bubbles as wide as their cap, the one look a reader arriving from `/` would
  notice. With JavaScript off it still plays and ends on every message, with circular corners.
- **The motion is CSS, timed per message** (`.paced`, `.pacedTyping` and `.tailPasses`, beside the home page's
  opening in `Conversation.module.css` so the keyframes stay in one place). `schedule()` in the
  component gives each message a reading time by its length (0.5s plus 45ms a character, about
  an average reading speed) and each of mine a run of dots before it (0.7s plus 12ms a
  character, at most 1.6s). The last message lands at 16.7s, and "the main site" at 12.6s — slow
for a reader who only wants out, which is the trade taken for a conversation that can be read.
  Under reduced motion every message is there at once.
- **The dots sit in the message's own slot, and the bubble animates, not the slot.** A second
  message of mine has dots of its own, and they belong where it will land; inside a box still at
  opacity 0 they would never be seen.
- **Every bubble carries the tail while it is the latest of its run**, and gives it up 150ms before
  the next one lands (`TAIL_LEAD`), where the home page draws one tail per run. A bubble that will
  give it up has two skins, tailless under tailed, plus the stand-in tail SVG, all marked
  `.tailPasses`. At `--tail-until` the tailed skin goes in one frame and the stand-in, waiting
  hidden *under* the tailless skin (`z-index: -2`), slides 8px in and 10px up over 220ms until the
  bubble covers it: the tail tucks in behind its bubble. A fade was the first version, and for its
  length left a half-transparent tail and a doubled edge round the corner. `BubbleTail` took a
  `className` for it. Two bugs here are worth knowing, since neither shows when the animations are
  frozen at a chosen time, which is how this was first checked:
  - **A 1ms hiding animation after a long delay does not end at a progress of exactly 1**
    (0.9999999999994 after 9.3s, measured), and `visibility: hidden` only lands at exactly 1, so
    the 5th message kept its tail in real time while every frozen frame looked right. Every hiding
    keyframe is now hidden at both ends.
  - **An animation's clock starts when its element is first displayed with it.** The skins were
    `display: none` until the script measured them, so every hand-over ran late by however long the
    script took. The tailed skin is now displayed from the first frame, with no size until
    measured, and nothing switches animations when the script arrives. Check it by sampling the
    page as it plays, not by freezing it: every `startTime` should be the same.
- **A message waiting its turn is `visibility: hidden`**, through a `hiddenUntil` animation riding
  with `messageIn`, so its links are out of the tab order until they are on screen.
- **Every message takes its place from the start**, so the conversation is one fixed box centred in
  the window and nothing already read moves. On a landscape phone it is taller than the window
  (451px at 844x390) and the page scrolls about 109px, leaving the last message below the fold; the
  `min-height` on `.page` is what makes that a scroll rather than a clip.

The CRT-style animated grain in the reference this was drawn from was left out: the page keeps the
site's glow and dot texture, and a second texture over the dots would fight them.

**The site's origin lives once, in `app/lib/site.ts`.** Three things must agree on it and the
failure when they do not is quiet — a sitemap pointing at the wrong host is still valid XML. It
feeds `metadataBase` in the root layout, the `Sitemap:` line in robots.txt, and every `<loc>`.

**`pageTitle()` lives beside it, and suffixes the dev deploy's tab with ` | Dev`.** Every route
that declares a title goes through it — `/`, `/gallery` and the 404 — so there is no page where
the dev build is indistinguishable from production in the tab strip. Three things about it:

- **Only the `<title>`, never `og:title` or `twitter:title`.** Those are what a link preview
  renders, and they describe the site rather than the build that served it; a card announcing
  itself as "… | Dev" would be wrong the moment a preview URL was shared or scraped. Verified in
  the dev export, when the title was the name alone: the tab read `Haythem Gataa | Dev` while both
  card titles stayed bare.
- **`IS_DEV_BRANCH` is shared with the `beta` badge** beside the name in `ChatHeader` (it was
  `ProfileHeader`'s, which once carried its own `=== "dev"` literal). They mark the same thing —
  *the* dev deploy — so one constant, or they drift.
- **It tests `=== 'dev'` where `THEME_SWITCH_ENABLED` tests `!== PRODUCTION_BRANCH`**, and the
  difference is deliberate: the theme switch is a working tool that should exist anywhere that is
  not production, feature-branch previews and local dev included, while this marks the one deploy
  that gets looked at alongside the real site. Both are build-time literals, so a
  `CF_PAGES_BRANCH=main` export contains neither — measured, zero occurrences of `| Dev` anywhere
  in `out/`.

Two things about the metadata that are easy to get wrong:

- **`alternates.canonical` is declared per route, never in the root layout.** Metadata is
  inherited, so a canonical there is handed to every route that does not override it and
  `/gallery` ends up asking to be de-indexed in favour of `/`. `metadataBase` is the opposite —
  it *wants* to be inherited, which is what lets each page write `canonical: '/gallery'` as a
  path.
- **`app/robots.ts` and `app/sitemap.ts` each need `export const dynamic = 'force-static'`.** A
  metadata route is a Route Handler underneath, and `output: 'export'` refuses one that has not
  committed to being static even when it reads nothing request-shaped. Per the note above about
  `output: 'export'` applying to production builds only, this surfaces at `npm run build` and
  not in dev.

`sitemap.ts` derives its entries rather than listing them: `/` always, `/gallery` only when
`hasGalleryItems()` — the same question the layout asks before offering the tab, since the empty
route still answers 200 and is not worth indexing — and one entry per real markdown file in
`content/case-studies/`. It reads that directory directly instead of calling
`generateStaticParams()`, which keeps the synthetic `__placeholder__` slug out by construction
rather than by filtering for its name. `lastModified` is the build clock for the same reason
`SiteFooter`'s "Last updated" is: publishing *is* rebuilding, so that date cannot go stale.

**The social card is `app/opengraph-image.png`** — a Next file convention, not a `public/` asset,
and not a `public/media/` one (that pool is content, and each file in it has a record in `media.json`). The convention buys three things a hand-written
`images` entry does not: the type and the *real* pixel dimensions read off the artwork, and a
content hash in the query so a redrawn card busts caches — which matters because `_headers` gives
`/*.png` a year of `immutable`. `opengraph-image.alt.txt` beside it supplies `og:image:alt`;
**it must not end in a newline**, because the file's bytes go into the attribute verbatim and a
trailing one lands inside the quotes.

The awkward part is inheritance, and it is worth knowing before touching either block:
**metadata is replaced wholesale, never deep-merged.** A route that declares `openGraph` to
change its title *loses the file convention's image*; a route that declares none inherits the
parent's `og:url` and title, so `/gallery` announces itself as the CV at the site root. Neither
is right alone, so `/gallery` declares the block and names the image again through `OG_IMAGE` in
`site.ts`. It carries no width/height: the root's are measured from the artwork, and a
hand-written second pair is exactly the copy that goes stale the day the card is redrawn.

Because that path is named by hand rather than by the convention, `/gallery` checks the file
exists before pointing at it — the same shape as `hasGalleryItems()` gating the sitemap entry.
Without it a build with no artwork still advertises `/opengraph-image.png` and every scraper
following it gets a 404, where the root simply emits no `og:image` at all.

**The two paragraphs above describe the single-root-layout arrangement, and it no longer holds.**
Splitting into `(site)` and `(study)` moved `/` into a route group, where the file convention no
longer attaches, so every route that declares a card, `/` included, now names the image through
`ogImages()`, which derives the dimensions, the alt text and the cache-busting hash from the bytes.
See **The case study page** for how that was found and what it measures.

**The placeholder slug only exists for an empty `content/case-studies/`.** `output: 'export'`
requires `generateStaticParams()` to return at least one route, so with no markdown there
`[slug]/page.tsx` emits a synthetic `__placeholder__` slug that calls `notFound()`, and
`scripts/clean-export.mjs` deletes the page the export still writes. With `deeppcb.md` present,
`generateStaticParams()` returns real slugs, so neither the placeholder nor the cleanup does
anything. Both stay for the day the directory is empty again.

**On a deploy built without a study, that cleanup does not run and `/__placeholder__` is live.**
That is production until this branch lands. Measured:
`https://haythem.cv/__placeholder__` answers 200 with a 44 KB page. The cause is the build command
— see Deployment — not this file. What it costs is smaller than it sounds and worth stating
precisely, because the fix is a settings change nobody should make in a panic: Next stamps
`<meta name="robots" content="noindex">` on that render, the route is in no sitemap, and nothing
links to it, so it is not an indexing problem. It is a URL that should not exist answering as
though it does — and answering with Next's *default* not-found UI inside the root layout, which is
exactly the cramped hole `global-not-found.tsx` exists to avoid (the note at the end of that file
already predicted this shape).

### Data Layer

There is no database or CMS. Content is **three JSON files plus a flat media pool**, and two
kinds of markdown edited by hand:

```
content/                      # build-time input — NOT served
  cv.json                     # sections, items, order
  gallery.json                # gallery entries and captions
  media.json                  # per-asset facts, keyed by filename
  conversation.md             # the home page's messages (see **The home page**)
  case-studies/<slug>.md      # markdown stays as files
public/media/<file>           # ONE flat pool, shared by the CV and the gallery
```

The top-of-page glow is **drawn in CSS, not loaded** — see `.topGradient` in
`layout.module.css`. It began as a 127 KB webp; that file's alpha field turned out to be
separable (`alpha(x, y) = fx(x) * fy(y)` to within 4/255), so it is reproduced by one hue
sweep multiplied by two measured 1-D ramps, matching the original to within 10/255 on the
worst pixel with a median difference of 0. It is also sized against the content column rather
than the viewport, so it looks the same at every browser width.

`--glow-fraction` is the one knob for its size: it is the share of the box the original's
colour spanned, so *lowering* it widens the glow. The ramps inside are expressed in
percentages of that box, which is why the glow also gets proportionally taller — widening it
without that would mean re-deriving both transcribed ramps.

Behind the glow, `.dotTexture` is a full-bleed dot grid masked to fade out down the page —
page grain rather than part of the content column, at `z-index: -2` so the glow reads over it.

Site chrome that needs a real image file does **not** belong in `public/media/`. That pool is
content, described file by file in `content/media.json`; chrome has no such record, so it
belongs at the `public/` root instead. **The favicons are the first files to take that route**
(`favicon-light.png` / `favicon-dark.png`), and they surfaced the second half of the rule:

**A `public/` root asset needs its own cache key, and `app/lib/chromeAsset.ts` is where it comes
from.** `_headers` gives `/*.png` a year of `immutable`, so the filename *is* the cache key and
nothing ever re-checks it — publishing new bytes at a fixed path is exactly the bug the pool's
`?v=` hashes were introduced to fix, observed live on `dev.haythem.cv` serving a previous encode
with `Cf-Cache-Status: HIT`. `chromeAssetUrl()` is `assetUrl()`'s shape for the `public/` root: a
content hash (never the mtime — git does not preserve those, so every fresh clone would invent
new URLs and throw away a warm cache), memoised per file per build, and a missing file degrades
to an unversioned path rather than failing the build. It is deliberately *not* folded into
`mediaRegistry.ts`, whose neighbour is the registry — teaching that module a second root would blur the
distinction between content and chrome. It is
server-only, which is also why it is not in `lib/site.ts`: `ChatHeader` pulls that into the
browser.

**The favicons are one per theme, and the metadata config is what makes that possible.**
`faviconIcons()` in the same module returns the `icons` block, with a `prefers-color-scheme`
query on *both* entries rather than on the dark one alone — naming only dark leaves the light PNG
unconditional, so two candidates match in light mode and the choice falls to document order.
Next's `app/icon.png` file convention would hash the URL for free but has no way to express a
media query, which is the whole request; hence config for the `media` and `chromeAssetUrl` for
the hash. `app/favicon.ico` stays as the unconditional fallback and Next emits it alongside. Both
`layout.tsx` and `global-not-found.tsx` read the helper, because the 404 replaces the root layout
and inherits nothing from it — the same trap the pre-paint theme script and the font already
document there. Verified in the export: three `<link rel="icon">` on `/`, `/gallery` (inherited)
and `/404.html`, each PNG carrying its `?v=` hash.

There is a third option worth reaching for before either: inline chrome, needing no file at all.
`Arrow12.tsx` writes its single monochrome path straight into the document, which also solves
the theming — a mark has to be near-black on the light ground and near-white on the dark one,
and `currentColor` only sees the page's colour when the SVG is part of the document. An `<img>`
is an independent document, so a file would have meant either a second `-dark` copy or a filter,
plus a request for one path.

**The footer's two hands are the case that proves the rule the hard way.** The reader's hand was
`public/hand-cursor.svg` until it wasn't, and the file's own comment explained why it had to be
one: the clap zone carried a CSS `cursor`, which takes a URL and so has nothing to inline into.
That stopped being true the day the clap was added — a native cursor image is stamped by the
compositor and cannot be animated, so the zone became `cursor: none` with the hand *drawn* in its
place. The constraint lapsed at that moment and the comment outlived it by a long way.

The cost of the leftover file was a bug with a distinctive shape: **the `<img>` is only rendered
once the pointer is already inside a zone that has just hidden its own cursor**, so on a cold
cache the first arrival hid the real pointer and then waited on a round trip with nothing drawn
in its place. The hand appeared on the *second* hover and only then, which reads as broken rather
than slow. Inline, there is nothing to wait for.

Two things worth keeping from the fix. `handPaths.ts` holds the three path `d` strings once,
because the file and `FigmaCursor.tsx` had held byte-identical copies of all three — verified,
not assumed — so a redraw meant finding both; only the fill differs, and it is the whole
difference between the site's hand and the reader's (two identical hands read as one object
doubled rather than as someone arriving to meet it). And an inline `<svg>` needs `aria-hidden`
where the `<img>` had `alt=""`, and needs no `draggable={false}`, which existed only because
images are natively draggable and the drag pre-empted the pointer it stands in for.

`content/` sits outside `public/` deliberately: it is compiler input, not a static asset.
Keeping it in `public/` shipped 27 never-requested JSON files to the CDN and made the whole
CV fetchable at `/content/.../item.json`. Media has to stay under `public/`.

**Resolution — authored JSON to what components render — lives once, in `app/lib/resolveContent.ts`,
and that module touches no filesystem.** Which files exist, what a heading's `[token]` becomes, what a
missing dimension means, how tags are normalised: all of it is decided there, for every loader. The one
half that needs disk is the URL, which carries a hash of the file's bytes, so the URL function is
*injected*; `mediaRegistry.resolveAsset` is the module's `resolveMedia` bound to `assetUrl`.

The schema and its rationale are documented in **`CONTENT-SCHEMA.md`**; the types are in
`app/lib/contentTypes.ts`. Key rules:

- **Array order is display order.** There are no `NNN-` filename prefixes anywhere. Reordering
  is a pure JSON edit.
- **`profile` is pinned first, `contact` pinned last**, and neither lives in `sections[]`.
  `sections[]` therefore holds only the homogeneous, timeline-shaped sections — every entry
  renders identically, which is *why* reordering it is safe. This replaced a `kind` discriminator:
  a flag that can be wrong became a shape that cannot. It also killed two
  `collection.name === "Contact"` string comparisons in `Profile.tsx` that silently broke the
  contact layout if the section was renamed.
- **`section.key` is machine-facing and stable; `section.label` is free text** and safe to rename.
  This replaced the hardcoded `SECTION_MAP`, so adding a section needs no code change.
- **`item.id` is stable and unique across the whole document.** It no longer names anything on
  disk, but it is what `conversation.md` addresses an entry by (`cv="…"`), so `contentLoader.ts`
  throws on a duplicate rather than shipping it.
- **Media lives in one flat pool, described once in `media.json`.** `cv.json` and `gallery.json`
  reference filenames only. This replaced per-item folders because a file used by both tabs had
  two dimension records that drifted — the awards video was recorded 1920x1080 (the 16:9 fallback,
  since `sharp` cannot measure video) against a true 1254x704. Dedup saved 6.5 MB of 51.7 MB, but
  the point is that an asset can no longer disagree with itself.
- **`[filename]` in a heading names a pool image that belongs inline, where the token sits** (see
  CONTENT-SCHEMA.md). On the home page a heading appears only as an entry's title inside a thread that
  groups several entries (`cv="a, b"`), where the conversation's own token handling (`remarkChatIcons`)
  draws the icon as a tile. Everywhere else, which today is `/llms.txt`, wants plain text:
  `plainHeading` drops the tokens, and leaves one that does not resolve as its literal text. The parser,
  `splitHeading`, builds its regex per call — a shared `g` regex carries `lastIndex` and would skip
  tokens depending on who ran it last.
- **An icon's `-dark` sibling is found by convention and swapped by `<picture>`, not by JavaScript.**
  `darkVariant()` derives the name and `resolveIcon` looks it up in the registry. Dark mode here is
  `prefers-color-scheme` on a static export — there is no theme state to read, so a scripted swap
  would paint the light file and correct itself after hydration, and do nothing with JS off. A
  `<source media="(prefers-color-scheme: dark)">` is resolved before the request, so one file is
  downloaded and the right one paints on the first frame. `next/image` cannot emit a `<picture>`,
  which is why the icon is a plain `<img>` (and why `no-img-element` stays quiet — the rule
  accepts an `<img>` inside a `<picture>`).
- **Every video carries a `poster`, and that is a load-time contract rather than a nicety.**
  Nothing resizes video: Cloudflare Image Resizing does not accept it, so a `<video>` always
  fetches the whole file whatever box it is shown in. The poster is what both surfaces show at
  rest — see the CV row below, and `Gallery.tsx`'s `preload="none"` — so a video without one is
  not a missing detail but an asset that reverts to downloading megabytes to fill a thumbnail.
  Posters are pool files like any other.
- **Pool video has no single resolution cap, and `media.json` is the only record of what each
  file is.** A re-encode is 30 fps, VP9 CRF 30, no audio, and never upscales either axis. Audio is
  stripped because every `<video>` on the site — row, gallery and lightbox alike — is `muted`.
  Anything that changes a file's real dimensions means updating `media.json` in the same pass;
  nothing measures video at build time.

  Width is chosen per clip, not by rule — today 3444 (`design-ruler-*`), 2560
  (`personal-website-framer`), 1920 (`instanovo-404-page`). What decides it is where the clip is
  looked at, and the trap is that `calc(100vw - 48px)` is **CSS** pixels: on a Retina display a
  1728px window is ~1680 CSS px and so ~3360 *device* pixels, where a 1920-wide file is upscaled
  nearly 1.75x. That is why 1920 is not self-evidently enough, and why the two Design Ruler
  screencasts — whose whole subject is fine UI text — are kept at native width.

  The cap was 1080px at CRF 32 for one release, and the lesson from raising it is **which axis was
  actually costing the bytes**. At 1080px the Design Ruler clips measured 0.946 luma SSIM against
  their source, visible as softened UI text. Framerate is the cheap axis and resolution the
  expensive one, which is what paid for 1920 at 30 fps (0.963-0.986 across the pool as it then
  stood). Measure SSIM with the encode upscaled back to the source's size, the way the lightbox
  shows it — at column width every one of these looks fine and the loss only surfaces where the clip is
  opened.

  **Re-encoding is not automatically an improvement, and on one clip it was strictly a loss.** That
  lesson binds any capture that arrives *already* VP9, which is the case to watch for rather than a
  fact about the file in the pool today (see the re-capture note below).
  `design-ruler-alignment-guides.webm` used to be the untouched ReplayKit capture: VP9, 3456x2234,
  container-declared 120 fps but variable-rate — 912 real frames over 18.8s, so ~48 fps average
  rather than the 2260 the declaration implies. Every re-encode of it came out **both larger and
  worse**, because a quality target spends bits faithfully reproducing the source's own
  compression artifacts:

  | | frames | size | bits/frame |
  |---|---|---|---|
  | capture | 912 | 7.60 MB | 69.9 kbit |
  | CRF 30, all frames | 912 | 10.94 MB | 100.6 kbit |
  | CRF 30, 30 fps | 565 | 8.46 MB | 125.5 kbit |

  At equal frame count CRF 30 costs +44% for fidelity the capture already had; dropping to 30 fps
  gives back 23%, leaving +11% over doing nothing at all. Decimation also makes each surviving
  frame *more* expensive (100.6 -> 125.5 kbit), because the residual against a predecessor further
  away in time is larger — so frames removed never equals bytes saved.

  That file was therefore **remuxed, not re-encoded** — `-c copy -map_metadata -1 -fflags +bitexact`
  leaves the coded bitstream bit-identical (verify with matching `framemd5`) and only rewrites the
  container. Two things follow, and they still bind the next VP9 capture:

  - **The remux is not optional.** Captures arrive carrying
    `COM.APPLE.QUICKTIME.AUTHOR=ReplayKitRecording` and siblings, and `public/media/` is served
    publicly, so a straight copy publishes them. `bitexact` reduces the muxer's own tag to a bare
    `encoder=Lavf`; Matroska requires a MuxingApp element, so that is the floor, not a leak.
  - **`-c copy` cannot change the framerate**, which is why this one file keeps its VFR timing.
    VP9 frames are inter-coded, so discarding any means decoding and re-encoding all of them:
    there is no way to strip the metadata *and* cap the fps without paying for the re-encode. The
    30 fps rule binds re-encodes; it does not bind a capture that is already smaller than every
    re-encode of it.

  **Neither of those applies to the three clips re-captured in Aug 2026.** `design-ruler-measure`,
  `design-ruler-alignment-guides` and `personal-website-framer` were re-recorded to crop the macOS
  menu bar out of frame, and they arrive as 30 fps CFR **H.264** at 3444x2160. WebM cannot carry
  H.264, so `-c copy` is not on the table and the remux exception lapses: all three are ordinary
  CRF 30 re-encodes, at native width for the two Design Ruler clips and 2560 for the Framer one.
  The re-crop changes the aspect (1.594 against the old 1.547), so their posters were regenerated
  too — a poster is its own asset with its own `media.json` dimensions, and nothing derives one from
  the other. Measured 0.987-0.993 mean luma SSIM against those sources, better than the pool's
  older numbers because an H.264 export is an easier thing to reproduce than a raw capture.

  One thing that surfaced there and is worth knowing before tuning CRF on a screencast: **on
  near-static UI footage SSIM barely responds to CRF at all.** On `design-ruler-measure`, CRF 30 /
  34 / 38 measured 0.9911 / 0.9907 / 0.9903 mean and 0.8169 / 0.8167 / 0.8167 at the 1st percentile,
  while the file went 6.87 -> 5.16 -> 4.01 MB; 1:1 crops of static text are indistinguishable. Almost
  every frame is identical to its predecessor, so the metric is dominated by frames that cost nearly
  nothing either way and the bits all go to the moving stretch. CRF 30 is still the rule, but do not
  read a flat SSIM curve as proof that a higher CRF is free — judge these by looking at the moving
  section.

  This is affordable because nothing fetches a video on page load — the CV row and the gallery
  both rest on a poster, and `Gallery.tsx` waits out `PLAY_DWELL_MS` before `play()` commits to
  the download. Weight here is paid by a reader who actually opens the clip, not by everyone.
- **Dimensions are always authored**, so the build never runs `sharp`; `type` is inferred from the
  extension rather than stored, so there is one source of truth for it.
- **`{...}` sets that run in the lightest grey** (see CONTENT-SCHEMA.md). The second free-text
  token, and deliberately not the heading's `[...]`: sharing a delimiter would make `[Engineer]`
  a missing-image reference rather than a muted span. It names no pool file, so unlike the icon
  token it needs no reference counting. `profile.byline` and `profile.location` both take it —
  `splitMuted`/`plainText` are named for the treatment rather than for the byline they were
  written for, so a third field reuses them instead of growing another delimiter. The half worth
  remembering is that the byline is *also* in the home page's `<title>` and card titles, and is the
  description's fallback — so the loader hands the metadata layer a brace-stripped string and the
  component renders `bylineSegments`. Writing the raw string into metadata would ship a literal `{` into the
  search result and the social card.
- Optional fields are **omitted, not written as `""`**.

One naming seam to know about: media is authored under `media` but the loader resolves it to
`attachments`, because that is the prop `Attachments.tsx` already takes. Renaming the component
prop was deliberately kept separate from migrating the data.

`loadProfileData()` returns `{ profile, sections, contact }`. The previous loader also spread
per-section keys onto its return value (`cv.talks`, `cv.workExperience`); nothing ever read them,
so they are gone.

### The home page

**`/` is a conversation, opened by a hero.** `(site)/page.tsx` renders `Hero` and `Conversation`
under the `ChatHeader` the layout renders for both routes. It replaced the CV page in December
2026, in rounds decided with the owner; the old CV is in git history
(`git show 6217706:app/Profile.tsx`). Most of what follows is stated at length in the files' own comments; this is
the map, and the parts that are load-bearing across files.

#### The header (`ChatHeader.tsx`)

A capsule pinned `--chat-header-inset` (10px) from the top of the window: the avatar and the name
(with the `beta` badge on the dev deploy and the availability line under it), the pages as a
segmented control, and the CV download. Eight things:

- **It is the layout's, so a tab switch never remounts it**, which is what lets the segment's thumb
  move on the press rather than on the route change: a `pendingHref` set by a plain primary click
  that will really navigate, dropped during render when the pathname catches up — the old tab
  bar's pattern, for its reasons (written out in the component).
- **A page switch keeps it as it was: docked stays docked, and open stays open until the reader
  scrolls.** Both pages open the same way (see **The opening**), so how it looks is decided by the
  scroll alone, and a navigation sent the new page to its top, reopening a docked header. A press
  on a segment, or on the carousel's front picture, calls `keepHeader` (`keepHeader.ts`) and its
  `<Link>` carries `scroll={false}`; once the new page is in the document, a layout effect in
  `ChatHeader` leaves the scroll where it was if it is inside the drop, so the header is exactly as
  formed as it was, and otherwise sets it to the drop, the new page's top with the header docked.
  The request names the page it is for and is spent on the next arrival, and `navigatesHere` keeps
  a cmd-click from making one. Measured frame by frame on both pages, phone and desktop, from 0,
  40px and deep in the page: the first frame of the new page is already at the kept offset. Back and
  forward are left to the router.
- **The thumb's position is derived, not measured**: equal segments, offset `--index` times its own
  width.
- **Its height is a token, and everything sticky parks at it.** `--chat-header-height` is
  `--chat-capsule-height` plus the inset above and below (72px), and `(site)/layout.tsx` sets
  `--sticky-top` to it on both routes and drops the column's top padding, since a chat header
  starts at the window's edge. The band behind it is full-bleed, and it and the fade under it
  (`StickyFade`'s `rise`) come up over the `--header-band-rise` (160px) of scroll after the header
  docks, rather than switching on as it docks, which cut off the glow and the dots at the top of the
  page in one frame. Each is an element's `opacity`, a scroll-driven animation where supported
  (composited, measured) and `--hero-band` from `HeroMorph` elsewhere.
- **The links moved off the bar into a contact card**, opened by pressing the name, as pressing a
  name does in a messaging app: five marks beside the name competed with it, and on a phone they
  needed a row of their own anyway. The card holds every contact row (the address copies through
  `useCopied`; profiles carry `Arrow12`) and the CV, and nothing else: it had a head repeating the
  avatar and the name with the byline, the availability and the location, which went in December
  2026, since the capsule above it says who and the footer says where. On a phone it is the
  capsule's full width. It closes on Escape, handing focus back to the name, and on a press outside
  it. **While it is open the header's `z-index` goes from 20 to 22** (`data-card`): the signature is
  drawn at 21 so that it crosses the print, and at the top of the page it lay across the card.
- **The capsule's contents sit 8px from its edges on all four sides**, phone and desktop: the
  avatar 2px inside its button, so it is centred in the hover pill's rounded end. On a phone the
  sides were 5px, and the room that took back (with segments of 58px rather than 54, 82px on a
  desktop) leaves the availability line about a pixel to spare at 375px wide, measured from the
  old comment's Switzer figure since the face cannot be fetched here; narrower, it ellipsises.
- **`profile.availability`** (optional, in `cv.json`) is the presence line: the words under the
  name, ending in an ellipsis on a narrow phone rather than pushing into the segments, and a
  `--green` dot on the avatar's bottom-right edge. The dot comes in with `data-formed` (on the
  print at the top it would sit mid-photo), and the avatar is cut away around it by a mask on the
  print rather than ringed in a colour, since the capsule is frosted and the hover fill differs;
  the mask is on only while formed, because it clips the print's shadow too. Without availability
  the byline takes that slot. On a phone the CV moves into the card.
- **The name is a `div`**: the signature under the header is the page's heading, on both pages.

#### The opening (`Hero.tsx`, `HeroParts.tsx`, `HeroMorph.tsx`)

On both pages: the header lower down, with the print in its corner, and the signature written
across the print (`HeroSignature`). The layout renders the signature and `HeroMorph`, so a page
switch leaves them where they are, drawn and running. Then, on `/` only, `profile.about` (through
`About.tsx`), a "Worked with" row of company tiles, and the gallery as a carousel (`Hero`) — air
before the chat, which the page had lost when the conversation was the whole of it. On `/gallery`
the list follows the signature after 32px.

- **The header starts as part of the opening and forms as the page scrolls.** A
  `[data-hero-space]` block (`--hero-drop`: 110px, 56px on phones) sits above the sticky header, so
  the header rises with the page's own scrolling and docks by `position: sticky`. `HeroMorph` writes
  the scroll's progress through that drop as `--hero-p` onto the two elements that read it, the
  header and the signature (`[data-hero-name]`), plus `data-formed` on the header at 0.95 and
  `data-faded` on the signature at 0.6, where it has faded out and stops taking presses (lying
  invisible across the docked header, it swallowed presses on the name). The header's `--p` and the
  signature's opacity are `calc()`s of it. It measures the drop up front and on resize, never per
  frame, and stops writing once the value holds at 1. Six things about it:
  - **What moves is a scroll-driven CSS animation as well** (`animation-timeline: scroll(root)`,
    `animation-range: 0 var(--hero-drop)`, behind `@supports`): the avatar's slot, the print's
    scale and tilt, the header's name, the segments and the CV, and the signature's fade. Where
    supported the animation wins over the `--p` rule, which stays as the fallback. The reason is
    that the main thread hears of a scroll after the compositor has drawn it, so anything it moves
    trails by a frame or more, and the segments and CV rise 40px over a phone's 56px drop. Measured
    with the main thread blocked for 2.5s while the page was wheeled through the drop, captured off
    the X screen: on `--p` the segments sat 40px from their place; animated, 0px. All of them trace
    as composited. The colours, outlines, shadows and the print's corner and mask stay on `--p`,
    since a colour that lags cannot be seen.
  - **The capsule's surface was one of those animations and came back to `--p`.** Chromium starts no
    transition on a property whose animation is removed in the same style change, so leaving the
    home page from its top, back when the gallery opened with the header docked, snapped the surface
    on instead of fading it in. It fades in place, so it loses nothing to the main thread's lag.
  - **The animations are only on while the morph is happening.** At `data-formed` the header's
    parts go back to `--p`, and at `data-faded` the signature does, and those rules draw exactly the
    keyframes' end. Left on, they sat at 100% for the whole read, which WebKit counts as finished,
    and threaded WebKit (iOS from 26.4) gets that state wrong: an iPhone switching from Home to
    Gallery with the header docked drew the avatar, the name, the segments and the signature at the
    top's positions inside a docked capsule, while every computed style said formed. WebKitGTK does
    not thread these animations and never showed it, so the fix is verified on an iPhone or not at
    all. The trade: scrolling back up from a docked header with the main thread held up, the header
    opens on `--p` until the main thread hears of the scroll.
  - **Test that sync on production, or with the theme switch hidden.** On any other build the theme
    switch carries a lit edge, a `background-attachment: fixed` ring (see **Lit edges**), and that
    makes Chromium scroll the whole page on the main thread: in the test above the page did not move
    at all until the block ended, in both builds, until the switch was hidden. So Chrome on
    `dev.haythem.cv` is not a fair test of it. iOS Safari has no fixed backgrounds and scrolls off
    the main thread either way.
  - **Never on `<html>`, which is where it was, and that was the mobile jitter.** A custom property
    inherits, so a write on the root restyled all ~1,800 elements every frame: a 57ms recalc per
    frame, 53% of frames dropped through the morph, on an emulated phone at 4x CPU throttle. On the
    two readers it is 35 elements and 3.3ms, and 3–7% dropped. The header region is pixel-identical
    either way.
  - **`--hero-p` is registered `inherits: false` (`globals.css`)**, so the write on the signature
    stops at the `<h1>` rather than restyling the 53 elements of its SVG. `--p` is the header's own
    and does inherit, since its whole subtree reads it.
- **The print is the header's, and it becomes the avatar rather than handing over to it.** At the
  top the avatar slot draws the old print (`.profilePhoto`, 52px, tilted) in the corner the
  signature starts from. A cross-fade into a separate 36px disc showed the face twice, at two sizes
  and offsets, as the header docked, so there is no disc: the print morphs on `--p` into a round
  avatar — the corner rounds from 8px to a circle, the rim, tilt and shadow fade, the hairline moves
  out to the picture's edge (at a constant 1px through the scale), and the picture's edge softens
  into the contact card avatar's radial fade, written against the farthest corner so it can start as
  no fade at all. It stands on `--background-muted`, the old print's well, not the page's ink. The
  segments and the CV start lower and rise into the capsule's row, but are the docked pills from
  the first frame: `--background-muted`, a `--border` outline at `-1px` offset (so nothing moves),
  and no shadow, the thumb included. They used to start as blurred glass with a soft shadow, turning
  into the pills on `--p`; against the glow that read as a weaker control than the docked one, and
  dropping it took a backdrop filter and two repainting colours off the morph. The CV has no hover
  fill, only its glyph coming forward, as a segment's label does. `.opening` is
  pulled up by `--chat-header-height` so the signature lands on the print with the old overlap (see
  **The signature**).
- **The company tiles** are `profile.companies` (`{ name, tile }`, tile a `*-tile.svg` in the pool),
  resolved through `resolveIcon` like any icon.
- **The carousel is the gallery's pictures**, in `gallery.json`'s order, videos left out — a
  poster standing still among pictures read as one that would not load. The page passes each
  one's URL and shape and nothing else. Slides keep their own ratio, clamped to 0.75–1.8, and are
  placed by transform from the track's centre (`--shift`, `--gaps`), so a step is every slide's
  transform changing at once, on a 900ms ease-out with no overshoot. Every slide is the front's
  height and as solid (the others were drawn at 0.82 and 70% until December 2026), with 14px
  between neighbours, **out to the window's edges with no fade**. Three fades were tried and
  dropped, each one more than the last: a gradient mask (opaque across 1.15 slide heights either
  side of the centre), the same mask broken into a pixel dissolve, and the end pictures breaking
  into a grain of their own pixels on a WebGL canvas, after shadcnblocks' Gallery 133 (in git
  history, `857e885`), which was too much. With no fade, every picture on the window is drawn, so
  the mounted slides have to reach the edges: the gallery's pictures are 1.13–1.8 wide, so the two
  each side that carry a picture cover a window up to about 3400px. A gallery of narrower pictures
  would need `LOADED_RANGE` raised, or a slide on a very wide window shows its ground. The edge and
  shadow are the gallery's, on squircles: the line is `SmoothSkin`'s ring in the slide's 1px border,
  outside the picture, and the shadow a `drop-shadow` filter on the slide, which follows what was
  drawn — a `box-shadow` traced the circular corner and left a sliver of page between it and the
  squircle. The picture is an inner face clipped by `SmoothClip`, since a clip on the slide takes
  its shadow with it. The corner is the gallery's: 8px on the picture, 9px on the slide around its
  1px edge. Only three
  each side of the front are mounted, and all of them carry their picture, eagerly: the third one out
  is the spare that makes a slide's picture arrive a step before the slide is on screen, where it
  used to be an empty card that slid in from the window's edge and faded its picture in. The front
  one is high priority and the ones past its neighbours low, and each is offered at five heights with a `sizes` that restates the slide's CSS width,
  so a phone or a short window no longer downloads the 1080px-tall version. **A picture in the
  server's HTML is never hidden**: it paints as it arrives, with JavaScript off and before
  hydration. Only a slide mounted later fades in, marked `data-waiting` in its ref before its first
  paint. The pictures used to be hidden until the script marked them loaded, which left empty cards
  without JavaScript and held the opening's largest picture back for the whole bundle. A picture that
  loads within 150ms of mounting was cached and is shown without its 400ms fade (`CACHED_MS`). The front
  opens `/gallery`, keeping the header as the segments do, a neighbour steps forward, a 40px drag is
  a swipe. It advances every 4.2s, held by `useAdvanceHold` (shared with a
  case study's image group): a real pointer over it, keyboard focus in it, under 30% on screen, or
  a hidden tab. Under reduced motion it does not advance on its own.
- **The opening draws once per page load.** The signature is the layout's, so it is drawn once
  whichever page is loaded first and a switch never redraws it. Four seconds after the layout mounts,
  `HeroMorph` marks `<html>` `data-opening-played`, and About's bold phrase (and the signature's
  strokes, to no visible effect) drop their entrance animations, whose resting states are the finished
  ones.
  Coming back from the gallery the opening is simply there; redrawn each time, it read as the page
  loading slowly. A timer rather than the unmount, because React's development double mount would
  set it at once.
- **On a desktop the conversation starts at 78% of the window's height, at any height.** `.hero` is
  a flex column with `min-height: calc(78vh - 214px)` (214px is the drop, the header's air and the
  signature's block above it), and
  the carousel's vertical margins are `auto`, so whatever the content leaves over becomes air around
  the pictures. The picture's height is `clamp(210px, 56vh - 240px, 540px)`, so a taller window gets
  a larger picture as well as more air. Measured: 78% at 900, 1080 and 1117px tall (pictures 264,
  365 and 386px), and 81% at 800, where the floors take over; on a phone it is 76% with no
  `min-height` at all.

#### The conversation

**Written in `content/conversation.md`**: markdown split by marker comments
(`<!-- visitor -->`, `<!-- me cv="id" -->`, `<!-- works label="…" -->`, `<!-- thread -->`, a
forwarded testimonial, `draft`), and inside a message a few additions to markdown — `[file.svg]`
tiles, links drawn as tags, `mailto:` links that copy, `` `labels` ``, `![alt](file)` inline
thumbnails, a link alone on its line unfurled as a card. The full grammar is the header comment of
`app/lib/conversation.ts`. Comments as separators because they are invisible in any other markdown
viewer, where the file still reads as the conversation.

`app/lib/conversationLoader.ts` resolves it on the server, so the client only maps filenames to
finished URLs — `RichText`'s split, for the same reason. Five things:

- **A message about a CV entry takes its dates and bullets from `cv.json`**, so the chat and the
  CV cannot disagree. `cv="id"` gives the bubble the entry's `year` as its time and its
  `description` as the thread; `cv="a, b"` gives a span ("2021 — Now", years only) and the bullets
  grouped under each entry's heading. An id that names nothing warns and renders without. It reads
  the raw file through `readCvFile()` in `contentLoader.ts`, because it wants headings with their
  tokens, not resolved ones.
- **`draft` messages never reach production** (`IS_PRODUCTION_DEPLOY`), so a placeholder cannot
  ship by accident. Nothing in the file is a draft today: the testimonials it was written for are
  real recommendations now.
- **A tile's look is read from the logo's bytes** (`TileStyle`): a hand-edited `<name>-tile.svg`
  beside the logo wins (`tileVariant`), else a single-colour SVG becomes a mark on a tile of its own
  fill, several colours keep themselves on a dark tile, and a raster is an app icon as it is. All
  the tiles in use today are hand-edited, at 84px. A profile link with no logo gets its platform's
  tile (`PLATFORM_TILES`, and `Email` for the address).
- **A link card's screen follows the theme when the pool has its `-dark` sibling**: the loader
  hands those over as `darkMedia` and `LinkCard` swaps them in with `<picture>`, as a heading icon
  does, so it follows the OS rather than the dev deploy's theme switch. The DeepPCB demo card is the
  one that has one (`deeppcb-demo.webp` / `deeppcb-demo-dark.webp`). The screen is offered at four
  widths with a `sizes` that restates the card's width (`CARD_COVER_WIDTHS`, `CARD_COVER_SIZES` in
  `Conversation.tsx`). It was one request at 1040px whatever the screen, 82 KB at the edge; a 1x
  desktop now takes the 520 (29 KB) and a 2x phone the 720 (47 KB).
- **`![…]()` is parsed by `markdownImageFiles`** in `contentTypes.ts`, the one parser case studies use too.
- **The three reads (markdown, `cv.json`, `media.json`) and the tile reads run in parallel**, and
  `<!-- thread -->` text is folded into `details` so the page is sent the thread once.

`Conversation.tsx` draws it. The parts that are easy to break:

- **A message's markdown is rendered on the server, in `ConversationText.tsx`, and the client is
  handed the result** (December 2026). `(site)/page.tsx` passes the loader's messages through
  `drawMessages`, which turns each one's words and thread into React nodes (`DrawnMessage`) and
  leaves the markdown behind. Before, the markdown was sent and parsed in the browser with
  react-markdown, to rebuild markup the server had already rendered. Six things:
  - **`ConversationText.tsx` must stay a server component**: no `"use client"`, and nothing a client
    component imports. That is the whole of what keeps the parser out of the page's script. The
    check is that no chunk the home page's HTML names contains `micromark`.
  - **The server decides the structure and the client draws what does something.** Which paragraph
    is a link card, which token leads a link and which link is an address are read off the
    elements react-markdown built, where a child's `type` is the override registered for its tag
    (`RichText`'s `imageRun` rule). Whatever reads `ChatContext` or answers a press is a component
    `Conversation.tsx` exports (`ChatLink`, `CopyPill`, `LogoTile`, `InlineThumb`, `LinkCard`,
    `MessageFiles`), given plain props. They get the context because they are rendered inside
    `Conversation`'s provider, wherever the nodes were made.
  - **A forwarded message's words stay a string** (`quote`): they are read as a quote, not as
    markdown. So do a `works` row's filenames.
  - **The chat's own notes are plain text**, written at run time, so they have no markdown to
    parse: the words, then the address as a `CopyPill` where the note offers one.
  - **The markup is the same.** The conversation's HTML in the export is byte-identical to the
    build before, apart from React's generated ids; hydrated, on a desktop and a phone, and after
    a switch from the gallery, it is identical too, with every measured rect in place. Checked as
    well with a temporary message holding what today's file does not use: inline thumbnails,
    `` `labels` ``, a platform link, a card with no screen.
  - **It saved bytes, not blocking time.** The scripts the home page names went from 271 to 238 KB
    gzipped, and its HTML grew 1.4 KB gzipped for the rendered nodes in the payload. Blocking time
    on an emulated phone at 4x CPU did not move: 570ms before and 573ms after, medians of seven.
    A profile of that load puts about 1.4s in script and 2.1s in the browser's own style, layout
    and paint, so the parser was never what held the page up.

- **Each run starts with a hidden label saying who is speaking**: "Visitor", my first name, or
  "You" for a message the reader wrote. On screen that is the side and the colour, and the markup
  said neither. The words are `/llms.txt`'s. It is an absolutely positioned `.srOnly` span in the
  group, so it takes no part in the flex column: every rect in the conversation is identical with
  the labels hidden. The 404's conversation has the same labels.
- **A picture's alt reaches the page, in `media`** (`ResolvedMedia.alt`): the loader reads every
  `![alt](file)` in the file and gives each file the first alt that says something, about 1.4 KB
  for 38 pictures. A row's thumbnail is named by it ("DeepPCB board viewer — view image 2 of 8",
  where it was "InstaDeep — view image 2 of 8" eight times), and the lightbox's picture carries it
  as `alt`, which was empty. A case study passes its alts to the lightbox the same way, but its
  group's thumbnails keep the short name: they pick the picture above, which reads its own alt.
- **Bubbles group in runs, Telegram's way**: only the last carries the tail, joints tighten on the
  sender's side, and a message about a new CV entry starts a new run after a longer pause unless
  its marker says `continues` (`startsEntry`). **There are two spacings and only two, on both
  sides**: `--run-gap` (4px) inside a run, and `--group-gap` (24px) between one side and the other
  and before a new entry, on `.thread`. They were 8px for my runs, 3px for the reader's and 36px
  before an entry, and the three read as a mistake rather than as a rhythm; the 404's conversation
  uses the same two. Times sit inside the bubble (`InlineMeta`): an
  invisible copy glued to the last word by a word joiner reserves the room, and a visible copy is
  pinned to the corner, so a time never overlaps the words or drops onto a line alone. The
  reader's side shows receipts — a clock sending, one check delivered, two read — the authored
  ones stamped with the time the page was opened, from a `useSyncExternalStore` with an empty server snapshot, since the export was
  built long before anyone reads it.
- **A bubble of text is narrowed to its widest line, by script** (`useFitWidth.ts`). CSS sizes a
  wrapped box to what is available, not to the lines it wrapped into, so a two-line message kept
  the bubble's whole cap with the end of its first line left empty — up to 87px on a 402px phone,
  and worse in Safari, whose `text-wrap: pretty` evens the lines out and shortens them. The hook
  reads the right edge of every word (not a whole text node: in `pre-wrap` the space before a
  break hangs past the line), tile and padded inline. It fits every reader's message and only my
  text-only ones: a thread's foot, a pile and a forwarded card set widths of their own, and a link
  card makes it give up. All bubbles are measured in one batch, on mount (a microtask, before the
  paint), when their `.message` changes width, and on a font's `loadingdone`. The server HTML is
  unfitted, so a bubble on screen before hydration narrows once. Three things:
  - **The narrowing is a search, because of Safari**, and the first version, one step and an undo,
    did nothing there at all. Safari's `pretty` weighs the whole paragraph and does not keep the
    fewest lines: set to its own widest line, a bubble re-broke into one line more nearly every
    time, so the height check put it back. Each bubble now keeps the narrowest width known to hold
    its height and the widest known to add a line, probes its widest line first (all Chromium
    needs: its `pretty` only weighs the last lines and keeps their number), then halves between
    the two, one layout per round for every bubble at once. It never ends taller than it began.
  - **Safari's line count is a step function of the width**, measured in WebKitGTK 2.52 at 402px:
    one pixel under the narrowest width that holds, the bubble takes a line more and its widest line
    drops by 50px or so, and nothing narrower holds again. So the search finds the real minimum,
    and a few bubbles keep 6–15px beside their widest line there: that margin is what `pretty` asks
    for to lay out those lines, mostly beside the time in the corner. Plain wrapping is tight to the
    pixel in WebKit too. Closing the rest would mean giving up `pretty` in Safari.
  - **Test Safari in WebKit, not with Chromium standing in.** `text-wrap: balance` forced in Chromium
    was the stand-in for the first version, and it passed: balance keeps the line count, and
    Safari's `pretty` does not. `apt-get install webkit2gtk-driver xvfb` gives `WebKitWebDriver`
    and MiniBrowser; under Xvfb with `GDK_SCALE=3` it renders at an iPhone's density, and an iframe
    sets a phone's width, since the window will not go below about 450px.
- **A thread opens inside its bubble.** The button rolls "View 5 highlights" into "Hide highlights"
  with Scritto, which keeps the glyphs two labels share, at `--weight-action` like every control
  label, beside the avatar on the page's ground with the disc's hairline; the body is the CV's own collapse
  (`grid-template-rows` 0fr → 1fr, `inert` while closed) with `contain: inline-size`, so closed
  content never widens the bubble. Its image rows mount the first time it opens and stay: mounted
  while closed they fetched eleven thumbnails and started five drag scrollers on every load.
- **A reply's pictures are a pile in its bubble** (`WorksPile`): the first three prints, "+N" on
  the top one, fanned under a pointer that has really moved, and the lightbox on a press. Opening
  the reply spreads them into the row as one movement — a FLIP on the Web Animations API, measured
  before the switch (`capture`) and played after it. Closing runs it backwards, and while the
  prints fly the slot clips to the bubble's padding box (`data-settling`, `clip-path: inset(-12px
  -14px)`): a print starting on a thumbnail the row had half scrolled out of the bubble was drawn
  whole, hanging past the edge. Only for the flight, since the open row's phone bleed and the
  resting fan reach past it. The pile is exactly as tall as the row it opens into
  (`THREAD_ROW_HEIGHT`, 110), so nothing under it moves; its numbers reach the stylesheet inline
  (`--pile-height`, `--pile-card-height`, `--pile-card-rim`). **Every pile but the opening's asks
  for its prints at `fetchPriority="low"`** (`BELOW_THE_FOLD`), as do the recommendations' avatars
  and an app's icon in a message. It is there to stop a preload, not to slow a request: React
  preloads every `<img>` in the server's HTML that is neither lazy nor low, which was 27
  `<link rel="preload">` for pictures screens down the page, and Cloudflare lifts those into the
  response's `Link` header as Early Hints, ahead of the stylesheet and the font. They stay eager.
  The home page's HTML went from 31 image preloads to 7: the photo, three slides and the opening's
  pile, which sits at the foot of the first window. **The prints are drawn from the row's
  own thumbnail URLs** (`thumbnailSrc`, exported from `Attachments`), not from images cut to 88px, and
  the rest of the row is fetched on intent (`warmRow`: the pointer reaching the message, a press,
  focus). The row mounts only when the reply opens, so before this every thumbnail was a new request
  at that moment and the spread landed on blank rims.
- **The rows are `Attachments`**, with four props it grew for them: `height` (150 between messages,
  110 in a thread), `rim` (4px), `scrollbar={false}` and `smooth`. They are handed copies with
  `framed: false`, except floating artwork, which keeps its mat. The row's own 12px top offset is
  zeroed through `--row-offset` rather than cancelled with a negative margin.
- **The opening plays once per page load, in CSS.** `schedule()` times the first two groups
  (`OPENING_GROUPS`) — the reader's message, my dots, my reply — and hands them to the stylesheet
  as `--enter`, `--seen-at` and `--stagger`; with `animation-fill-mode: both` a page with
  JavaScript off still ends on every message showing. A later mount (back from `/gallery`) skips it
  (`introPlayed`), as does reduced motion. Note it is choreographed by position: editing the first
  two groups of the file changes it.
- **Only those two groups are ever hidden, and that is a fix.** A message waiting its turn is held
  at `opacity: 0` by the fill. The schedule used to cover four groups and give every later one the
  fourth's time, "below the fold" — so for the first 3.7 to 5 seconds of every load the rest of the
  conversation was blank. Measured on the live site: scrolled to the middle within a second of
  loading, all 5 messages in view were invisible until 3.7s, and a reload half-way down the page
  did the same. The groups the opening times carry `data-opening` and the stylesheet's rules are
  scoped to it, so a group without a timing cannot be hidden. Two groups rather than four because
  the second question sits about 1,400px down a 900px window: the four dated from a file that
  opened on a greeting. Check it by scrolling down right after the load, not from the top.
- **`nothread` drops a message's thread** (the awards and the talks): the entry's dates stay, its
  bullets and the button go, and a press on its pile spreads the pile into the row (`onPress` on
  `WorksPile`), once, instead of opening the lightbox; the row's thumbnails open it from there.
- **`study="slug"` turns the thread button into a link to that case study** (DeepPCB's message):
  "View case study", in the button's place and look, as a plain `<a>` like the prose's, since the
  study is under the other root layout. It replaces the thread, so whatever the message would
  have had behind the button is not shown. The loader checks `content/case-studies/<slug>.md`
  exists and otherwise warns and draws no button, the rule the case study cards follow.
- **The live half is module state**, so a reader who writes, visits the gallery and comes back
  finds their message; nothing is persisted beyond the page load. A sent message waits in the
  conversation as a faded draft while a **note from the chat** — centred, muted, in no one's voice —
  asks for an optional name and email (`ChatComposer`'s second step, with Skip). Either button sends
  it, though Send stays disabled until there is an email, since a name alone gives nowhere to
  reply and Skip already covers it: a clock in the bubble's corner while it goes (`SENDING_MS` at least, so it reads), then one
  check and the time it was delivered, then a thank-you note, once a visit. Never a second check,
  since nobody has read it. A failed send goes back to the draft with a "Not sent" note, the details
  still filled in, so Send retries; a send cut off by leaving the page comes back as a draft too.
  None of this is a reply of mine, which would say I had read it, so the live half has no dots.
  A second message in the visit is not asked about again and goes straight to sending. The
  reader's words are shown as typed, and a note is plain text too, with the fallback address as a
  `CopyPill` after it, so nothing the reader wrote needs escaping. A receipt takes room on the last line as it changes, so `useFitWidth` takes a
  `revision` and fits the bubble again when it does. **The time is in that revision too**: the
  authored messages hydrate with the server's empty time and are fitted then, before the clock's
  value arrives, and with only the receipt in the revision a bubble narrowed to lines without its
  time took a third line once the time landed (four of the ten at 402px, measured on a production
  export in WebKit; dev hid it, because the font arriving late refitted everything).
- **The input comes up only once the page has been scrolled** past the opening's drop
  (`usePastOpening` in `ChatComposer.tsx`, measured off `[data-hero-space]` like `HeroMorph`), rising
  from the window's bottom edge, and goes again back at the top. At the top the opening is the page,
  and an input over the first messages asked for a reply before anything had been said. Hidden, it
  is transparent and click-through but stays in the tab order and the accessibility tree:
  `:focus-within` brings it up, and so does a send in progress (`step`). The server renders it
  hidden, so a page opened at the top never shows it and then takes it away.
- **A recommendation leads with its best part** (`ForwardedCard`). A forwarded message's body is the
  person's words verbatim, rendered as plain paragraphs rather than markdown (they are someone
  else's), and `==the best part==` inside one paragraph is all the card shows until it is pressed —
  its inline "See more", LinkedIn's wording, or anywhere on the card for a pointer. Open, the picked
  part keeps the full ink (`<mark>`) and the rest takes the secondary one. `forwardedQuote` in
  `lib/conversation.ts` parses it and decides the ellipses: one at each end where the quote has
  words left out, whether at the start, the end, or both, and whether the cut falls mid-sentence or
  between whole sentences. The height animates on the Web Animations API, the bubble is full width
  so it only grows downwards, and a keyboard press hands focus from "See more" to "See less". A
  quote short enough to read in passing marks nothing and is shown whole, with no "See more"
  (Alain-Sam's). The four avatars are 192px pool files like the case study chat's
  (`avatar-alain-sam.webp`, `avatar-nabil.webp`, `avatar-sirine.webp`, `avatar-brian.webp`), cropped
  to the face from the photos supplied.
- **Links are tiles and words, nothing trailing**: a leading `[file]` becomes the tile, a profile
  URL with none gets its platform's, a `mailto:` copies (the tile turns into a green check, in its
  own box, so the sentence does not move), and anything else is underlined text. In a sentence an
  external arrow or a copy mark broke the words up; the contact card keeps its arrows.

#### Smooth corners (`smoothCorners.tsx`)

Bubbles, cards, prints and tiles are squircles through Lisse (`@lisse/core`), at Figma's smoothing.
Not Lisse's own `clip-path`, which would cut off a bubble's tail: `SmoothSkin` draws only the
surface, an SVG behind the content measured to the element, with the radii read from its CSS
`border-radius` — so CSS stays the one place they are written, and is what shows before the
script runs. `plain` keeps a corner a circular arc. **A bubble's tail is drawn by its skin**
(`tail`), as a second contour in the skin's own paths, outer with outer and inner with inner, so
bubble and tail are one shape with one edge; it keeps the corner it covers plain. As an SVG of its
own over the corner, WebKit snapped it to the device pixels apart from the skin, and on an iPhone its
bottom edge stepped up to a device pixel off the bubble's where the two met (reproduced in WebKitGTK
at 3x on three bubbles in twenty, none after). Laid over the skin as layers instead, its anti-aliased
sides left a faint line down its square half. Both contours run clockwise, which is what makes the
overlap a union under the non-zero rule; the mirrored left tail is traced backwards to stay so. The
bubble's own `BubbleTail` SVG is the stand-in until the skin is measured, and with no script.
`SmoothClip` clips where the
picture has to follow the corner (the link card) and redraws the border on top. Fixed sizes take
precomputed `printPaths`: `PrintSkin` draws the outline, rim and face in the print's defaults
(`--edge-ink`, the page's ground, nothing), which a host changes through `--print-outline`,
`--print-rim` and `--print-face`, and `PrintHairline` the picture's edge. **A tile's picture is
drawn inside the skin** (`image`), clipped by the face's own path: as an `<img>` clipped in CSS it
was snapped to whole device pixels while the SVG rim around it was not, so on a line at a
fractional position the rim came out thinner on top than at the bottom and the colour looked cut
off. **A shadow goes on the
HTML element, never on its SVG skin**: WebKit clips a filter on an inline `<svg>` to the SVG's own
box, which cut a downward shadow off flat.

#### Motion and hover intent

`--ease-spring` (a spring's small overshoot, for movement only — a colour that overshoots is a
flicker) and `--press-scale`, applied through the `scale` property so a press composes with
whatever transform an element already has. **Hover effects wait for the pointer to really move**:
`HoverIntentScript.tsx` puts `hover-cold` on `<html>` before the first paint and removes it on the
first mouse move of more than 12px or the first press, and responses to being pointed at are
written `:root:not(.hover-cold) …` — so a pointer resting where the page loads does not fan a pile
nobody reached for. It writes an attribute React did not render, so `<html>` carries
`suppressHydrationWarning` on every branch now, where it used to be gated on the theme switch;
that trades away React reporting a genuine `<html>` mismatch in production.

### Gallery

The `/gallery` tab is a vertical list — one item per row at the same 600px column width as
the CV — with captions below each item. It has its own content pipeline, independent of
the CV sections:

**Both routes sit on the same ground.** The gallery used to swap `--background-primary` and
`--background-muted` on `body:has([data-page="gallery"])`, so its page took the wash and its raised
surfaces took white. That swap is gone, and with it the `--ground-*` plumbing it needed (the two
tokens could not trade values directly — a custom property referring to another that refers back to
it resolves to nothing) and the wrapper div in `gallery/page.tsx` that carried the attribute.

`body` still transitions `background-color` over `--ground-fade`, which now only does visible work
when the theme switch changes the ground rather than when a tab is clicked.

**Each item is lifted off the page by the site's lifted edge rather than framed by a border**:
a 1px `outline` in `--edge-ink` just outside the frame, over a soft two-layer shadow. The media sits
flush to the frame's edge. `--edge-ink` is translucent (8% of the page's ink in light, a white at
10% in dark), so where it crosses the shadow the shadow shows through and the edge reads as the
shadow beginning rather than as a drawn line. The header's capsule, the contact card, the chat
input and the conversation's prints wear the same edge. Two things about it:

- **The outline is the only line.** It replaced a half-pixel spread ring *and* an inner
  `.frame::after` hairline; drawn just inside the edge, the hairline sat against the outline and
  doubled it, so it went. In dark, where the shadow barely registers, the outline's white ink is
  what carries the edge.
- **`overflow: hidden` on `.frame` clips the media, not its own outline or shadow.** Both paint
  outside the border box regardless of the element's overflow, and nothing above it in the list
  clips either.

- `content/gallery.json` — an **ordered** `items` array; array order is display order.
- `app/lib/galleryLoader.ts` — resolves entries to `GalleryItem`s, typed in
  `app/lib/galleryTypes.ts`. Entries reference the shared pool; dimensions come from
  `media.json` via `app/lib/mediaRegistry.ts`, which both loaders share.
- **`tags` are filters, joined to the date by middots** — `2026 · DeepPCB · UI`, each with a mark
  of its own. Blanks, repeats and stray whitespace are stripped in `resolveTags` on read. That is what
  makes `GalleryItem.tags` a plain `string[]` the component maps over without re-checking, and what
  makes the tag safe as a React key.

  That normalising used to be tidiness and is now correctness: **a tag is the filter key**, so two
  entries agreeing on a tag is precisely what puts them in one filtered set, and a trailing space
  would split a tag in two without changing how either copy looks.
- **Clicking a tag filters the list to it; clicking it again clears.** One tag at a time, held in
  `Gallery`'s own state rather than in a `?tag=` search param — this is a static export, so the
  prerendered HTML cannot know the tag, and seeding state from `location.search` at mount is
  exactly the hydration mismatch the theme script already has to be forgiven for. The cost is that
  a filtered view is not linkable, which is the trade taken deliberately. Five things follow:
  - **`openable` is built from the filtered list, not from `items`.** The lightbox arrow-keys
    through whatever array it is handed, so stepping would otherwise walk into rows that are not
    on the page behind the backdrop.
  - **The filter bar is sticky at `--sticky-top` with `z-index: 15`** — the CV's section-title
    slot exactly, between the header's fade (`StickyFade`, 12) and the header itself (20). It has to
    be: it lands inside the fade's band, which washes out anything at that height, and painting over
    the fade is how the section titles already solve that. `--sticky-top` is `--chat-header-height`
    on both routes now, set by `(site)/layout.tsx`. Pushing it below the band instead would open
    a 128px hole above the list. It carries no background for the same reason those titles do not.
  - **It is a section header, so it takes `.sectionHeader`'s whole box** — the same
    `6px 0 calc((var(--type-size) * var(--line-height)) / 2)` padding and 16px column gap, restated
    from those tokens rather than from their resolved pixels. Sharing the sticky offset is what
    makes this matter: with no padding of its own the bar's label baseline sat **12.4px** above a
    section title's, which read as the bar being tucked up against the tabs while the CV's headers
    were not. And `.filterTag` takes the `h2` treatment from `.profileSection h2` — `--type-size`,
    `--weight-emphasis`, `-0.02em` — because the active tag *is* the title of the list beneath it;
    at the byline's 12px it read as a caption and left the bar half a header tall. Verified with
    one measurement method across both routes: baseline 22.5px from the box top and height 39.6px,
    identical on each.
  - **`.filter + .list` is 12px, not 24px**, because the bar now contributes
    `.sectionHeader`'s 11.2px bottom padding — the two together land within a pixel of the 24px
    that was there before the padding arrived.
  - **The mark in the bar needs no `vertical-align`, and adding one does nothing.** This is the
    trap: `.metaIcon`'s -3px is tuned to 12px text, the bar's label is 14px, so the arithmetic
    invites a ~-2px override. `.filterTag` is a flex container, so the mark is a flex item and
    `align-items: center` places it — confirmed by setting an absurd value and measuring no
    movement at all. Centring the 14px box in the 22.4px line box happens to land the ink 0.45px
    off the cap's optical centre, so there is nothing to tune. Note the matching hazard when
    *measuring* in there: a zero-size baseline probe inside `align-items: center` reports the
    line's centre, not its baseline, which is off by half the line box and looks like a real
    misalignment. Measure from the text's font box instead.
  - **Clear is a quiet text button, not a pill**, because this bar is sticky: a filled pill parked under
    the header for the length of the list would compete with the label beside it. A case study's Back
    and the footer's colophon button restate its declarations by hand, the same trade `.srOnly`
    makes, so if this changes, they have to follow.
  - **The jump back to the top is `scrollTo`, never `scrollIntoView`** — and that is a consequence
    of the bar being sticky. A pinned sticky element's rect reports the *pinned* position, so
    `scrollIntoView` on it sees something already exactly where it asked to be and does nothing at
    all, which reads as the scroll silently failing. The clearance is measured off `.list` instead:
    its `scroll-margin-top` (the header), its `margin-top` (which `.filter + .list` already
    varies), and the bar's own height. All three are read from the DOM rather than restated in JS.
  - **The scroll happens at all** because filtering shortens the list under a reader who is
    somewhere down it, leaving them in blank space past the last surviving row.
  - **Pressed and hover must not resolve to the same colour.** Hover takes one step off the line's
    resting tertiary; pressed goes the whole way to `--foreground-primary`, so an active filter is
    legible without the pointer anywhere near it. They were briefly both `--foreground-secondary`,
    which made an active tag indistinguishable from one under the cursor.
- **The tag marks are inlined in `app/TagIcon.tsx`, not files**, and they are drawn through the
  shared `DuotoneMark.tsx` — see **The drawn marks** below for why every mark on this site is
  inline SVG and what a closed vocabulary buys. `TAG_MARKS`'s keys **are** the vocabulary: an
  unlisted tag still filters, it just renders unadorned, which is what a newly hand-authored label
  should look like until a mark is drawn for it. The date's mark is deliberately *not* in that
  record — it is not a tag and filters nothing. `.metaIcon`'s `vertical-align: -3px` is half the
  14px box less half the measured 8.3px cap height; verified at 0.15px off the text's optical
  centre, so changing the size means revisiting it.

  **The set is duotone now, and it is a redesign rather than a duotone pass over the old marks.**
  Animation, Design System and Framer are different glyphs, so nothing in the record is its
  predecessor with a silhouette added. `Personal` is the exception, and it is the reason
  `DuotoneMark` carries its grid per mark: it arrived on a 16 grid where the other nine are 14, and
  a family that assumed one grid would have drawn it 14% large. Measured with `getBBox`, its ink
  fractions are 0.6875 x 0.8749 — identical to the 14-grid mark it replaces, so it renders
  unchanged in the same 14px box. The line still costs nothing: the byline measures 19.1953px with
  the new marks, exactly as it did with the old.
- **That line is inline flow, not flex, and it was flex once.** Flex was right while the tags were
  filled pills, because a pill is a box and boxes need aligning; text does not. Inline layout puts
  the date and every tag on one baseline for free, wraps at the spaces, and needs no `gap`. The
  flex version measured 3px taller than its own text — a flex item that is itself a flex container
  contributes a *synthesized* baseline rather than its text's, so `align-items: baseline` did not
  actually put the date and the tags on the same line. Two consequences: the `<span>` around the
  date **must stay**, because the leading middot is `.tags:not(:first-child)::before` and the
  date's presence is what decides whether it is drawn — which is also why an entry with tags and
  no date needs no branch in the component; and `.date` carries **layout only**. It has a class
  again now that a mark travels with it (`white-space: nowrap`, so the line never wraps between a
  mark and what it labels), but still no type or colour — those stay inherited from `.byline`, or
  the line drifts into two weights.

  The marks cost this line nothing, which was worth checking rather than assuming: a 14px box in
  12px text at `line-height: 1.6` sits inside the 19.2px line box, measured identical with the
  marks, without them, and with the tag buttons laid out `inline-block` instead of `inline`. So
  `.tagButton { display: inline }` is the smaller change rather than the fix for a bug — a UA
  button is `inline-block`, and `inline` is simply what leaves the byline's flow untouched.
- **Dropping the pills also dropped a whole class of bug**, worth remembering before reaching for
  one again. A short pill needs `line-height: 1`, which puts this font's 15px ascent + descent
  inside a 12px content box, leaving the cap height off-centre in a way no round padding fixes.
  Worse, it is easy to measure *backwards*: `Range.getBoundingClientRect()` returns the **font**
  box, which already has the negative half-leading folded in, not the line box — treat it as the
  line box and add half-leading again and the computed baseline lands 1.5px high, which argues for
  nudging the text down when it in fact needs nudging up. That mistake shipped a padding that
  dropped the descender of a "p" through the pill's bottom edge. Measure a baseline with a
  zero-size `display: inline-block; vertical-align: baseline` probe, whose top *is* the baseline.
- **A row's title is an `<h3>`, under a hidden `<h2>` "Gallery".** The `<h1>` is the signature,
  which the layout draws once for both routes, so it cannot become "Gallery" here without
  remounting the drawing on every tab switch. The outline is the name, the page, then one heading
  a picture; before, the page had the one heading and thirty `<div>`s. `.title` states
  `font-weight: inherit`, since a heading is bold by default.
- **The lightbox is handed each item's title as `alt`** (the caption when there is no title), the
  words the row's own picture already carries.
- Each entry carries a **required, authored `id`**. It used to be derived from the array index
  (`${index}-${entry.file}`), which meant every id changed whenever the gallery was reordered.
- `width`/`height` are **required**, not measured. This retires a live footgun: `sharp` cannot
  measure video, so an undeclared video used to fall back silently to 16:9 and shift the layout. Now
  real numbers are always written, and images and videos behave alike.
- Missing files listed in `gallery.json` are skipped with a build warning rather than
  failing the build.
- Each entry's `id` must be **unique**, enforced in `loadGalleryItems` the way `contentLoader`
  enforces CV item ids. `Gallery` tracks the open item by id and `findIndex` stops at the first
  match, so a duplicate opens the earlier entry whichever was clicked.
- An absent/empty `gallery.json` renders a neutral empty state, so the route always builds.
  While the gallery has no media, the layout calls `hasGalleryItems()` and the header drops the
  Gallery segment — visitors are never offered an empty tab, and it appears on its own once media
  is added. `/gallery` stays reachable directly, and **`ChatHeader` re-adds the segment when the
  pathname is already `/gallery`**: the header is rendered by the shared root layout, which
  computes `showGallery` once for both routes, so an emptied gallery would otherwise take the tab
  off `/gallery` itself, and leave a visitor arriving from a link with no way back.

Videos autoplay muted when scrolled into view and pause when they leave, via
`IntersectionObserver`, so only one video decodes at a time. Under
`prefers-reduced-motion: reduce` they stay paused and expose native controls instead
(`app/usePrefersReducedMotion.ts`).

Two things about *when* that costs anything:

- **A video's poster is an `<img>`, not the `poster` attribute.** That attribute has no lazy
  option — the browser fetches it as soon as the element is parsed, however far down the list it
  sits — so with seven clips spread down a nine-screen page every poster was pulled before the
  reader had scrolled a pixel, while the plain images beside them deferred correctly. As an
  `<img>` it takes `loading="lazy"` and behaves like the rest of the page. It is layered *over*
  the video so there is no empty frame while the file arrives, and hides on `loadeddata` rather
  than `playing` — under reduced motion `playing` never comes, and there `preload` is
  `"metadata"` precisely so the video can paint the frame its controls sit on. `pointer-events:
  none` on it is load-bearing for the same reason: it covers those controls until it fades.
- **`play()` waits for `PLAY_DWELL_MS` of the item staying on screen.** `play()` is what commits
  to downloading the whole clip — `preload` is `"none"` until then — so starting on the
  intersection alone meant a reader who flicked from the top of the list to the bottom pulled
  every clip in it, several MB, having seen none of them. The `clearTimeout` on the way out is
  the half that actually does the work. Measured: a full-page flick now starts zero videos.

Hovering a video shows its playback position. Three things about it are deliberate. The value is
read in a `requestAnimationFrame` loop **gated on hover**, not from `timeupdate` — that event
fires about four times a second, which is visible as a bar that steps rather than travels, and the
gate is what keeps six idle loops from running down the page. The bar's element is far taller than
the 5px bar and carries a scrim in its own background: these are UI screencasts, often near-white
at the bottom edge, where a white bar alone disappears; the scrim is a background on that element
rather than a `::before` because an absolutely positioned pseudo-element paints *over* an in-flow
child whatever the source order says, and the inset is padding there rather than a margin on the
track so the scrim still runs full-bleed behind it. And the fill is sized by `width`, not the
cheaper `scaleX` it started with: a transform squashes the radius along with the box, so at 5%
played a 999px radius comes out about a twentieth as wide as it is tall and the pill cap reads as a
hard edge. Laying out a 5px-tall element in a three-node subtree 60 times a second is not the
expensive part of a page decoding video. The whole bar is skipped under reduced motion, where the
native controls already show progress.

**Both images and videos open in the lightbox**, with one exception: a video under
`prefers-reduced-motion` is showing native controls, and wrapping those in a button means every
press on the scrubber also opens the lightbox — so there the video stays put and the controls win.
The lightbox is handed exactly that openable subset rather than the full list, because it
arrow-keys through whatever array it is given and an index into `items` would step onto something
with no opened form. `Gallery` tracks the open item by **id**, not index: the subset depends on a
media query, so it changes shape one commit after mount and a stored index would then point at
whatever moved into that slot. Captions are deliberately not passed along — the text that
introduced an item stays on the page behind it.

Each item is wrapped in an aspect-ratio box derived from its intrinsic dimensions, which
holds the row's height before the media loads — verified at CLS 0.

### Shared chrome: the pages, the fade, About

What outlived the CV page's tab bar and header (`Tabs.tsx`, `ProfileHeader.tsx`, both in git history at
`6217706`), and is still true of the site:

- **`/` and `/gallery` are real routes, not client-side tab state**, so `ChatHeader`'s segments are
  `<Link>`s with `aria-current="page"` rather than `role="tab"`. They read "Home" and "Gallery", both
  places, and the `<nav>` is "Pages".
- **The fade is `StickyFade.tsx`, a sibling of what is pinned rather than its `::after`.** The gallery's
  filter bar parks inside the fade's band and has to paint over it, which a pseudo-element could not
  allow because the header's `z-index: 20` makes it a stacking context. The stack is fade (12) < filter
  bar or section title (15) < header (20). Two callers: `ChatHeader` asks for `rise`, and the fade comes
  up with the scroll after the header docks (see **The header**); a case study leaves it out, and the
  component observes its own sentinel.
- **Each layout wraps what the route renders in `<main>`**: in `(site)` the signature, `HeroMorph`
  and the page, between the header and the footer; in `(study)` the whole document. A plain block
  with no box of its own. Measured against the same pages with it set to `display: contents`, on
  all three routes, phone and desktop: every rect and the document's height are identical, and the
  sticky things inside (the chat input, the gallery's filter bar, a study's titles and demo button)
  park where they did. Before it, axe reported no main landmark and content outside any landmark
  on all three.
- **`--sticky-top` is where every sticky thing below the header parks.** It is `0px` in `globals.css` and
  set by the layouts: `--chat-header-height` in `(site)`, `0px` in `(study)`, which has nothing pinned.
- **The byline renders only without `profile.availability`**, in the header's status slot. The *field*
  stays in `cv.json` either way: it is the second half of the home page's title ("Haythem Gataa —
  Product Designer & Engineer", in `<title>` and both card titles), the Person block's `jobTitle`,
  and the description's fallback. **The description itself is `profile.description`**, with the
  availability added after it as its own sentence by `(site)/layout.tsx`, so removing
  `availability` from `cv.json` removes it from the search result too. Until December 2026 the
  title was the name alone and the description the byline, 27 characters.
- **`.description strong` is a real rule, not the browser's `bolder`.** The opening claim is
  `**Product Designer & Engineer**` in the markdown, and left to the UA a variable face
  resolves `bolder` to 700 — a step past `--weight-emphasis` and, beside 350 body copy, a
  different voice rather than an emphasis. It takes `--foreground-primary` with it, so the
  phrase reads as the page's ink and the rest of the sentence as secondary. Declared on the
  element because `RichText` emits classless markdown; there is no other handle — which is
  safe because the paragraph has exactly one bold phrase and it is this one.
- **That phrase starts at the sentence's weight and ink and thickens into its own, a letter at a
  time, as the signature finishes writing it** (`Embolden.tsx`, December 2026). It replaced two
  orange bands sweeping across the bold phrase (in git history: `git show 84d7fa7:app/About.module.css`).
  It opens at 82% of the signature's hand, 1.25s, with the hand still writing until 1.5s:
  waiting for it to lift reads as the second item in a queue. **That is why
  `--signature-duration` and `--signature-delay` are in `globals.css`**, since two components have to
  agree about when the hand finishes. 32ms between letters, 480ms each, done by about 2.6s. Six things:
  - **The words stay text and the letters that move are drawn over them**, the signature's
    arrangement. Each word is one unbroken text node in its final bold, transparent while the letters
    are up; the letters are `content: attr(data-letter)` inside an `aria-hidden` box, so they are in
    no copied, searched, spoken or scraped text.
  - **Nothing moves, and that is what the drawing is for.** A letter widens as it gets heavier, so
    animating the words would push the line along (about 5px over the phrase) and at some widths move
    a word to the next line. The words underneath hold the finished width from the first frame.
    Measured at 1280, 402, 375 and 320px: one paragraph height and one phrase position across every
    frame.
  - **`.letters` is a zero-width inline-block, not absolutely positioned.** In the line it sits on the
    word's baseline with nothing to measure, and an absolutely positioned box is blockified, which
    puts a line break in the copied text (see **Insertion marks**). It is per word, with `nowrap` on
    the word, so it stays with its word wherever the line breaks.
  - **The letters go once `data-opening-played` is set** and the text shows itself. `font-kerning:
    none` on the phrase is what makes the two agree, since boxes placed one by one cannot kern: worth
    0.3px over the phrase. The hand-over is pixel-identical in WebKit and within 0.06px in Chromium.
  - **Pointing at it sends the wave through again**, each letter thinning to the sentence's weight and
    coming back, since starting from the light weight would drop all of them at once. It is available
    only after `data-opening-played`: a `:hover` animation over a resting rule that declares one
    restarts the resting one, delay and all, when the pointer leaves, and by then there is none.
  - **Reduced motion draws no letters**: the plain bold phrase. The split comes in through
    `RichText`'s `strong` prop, which only `About.tsx` passes.

  These figures were measured with Inter's variable font standing in for Switzer, which Fontshare's
  block kept out of that session.
- **`--page-gutter` and `--content-indent` live in globals.css because `Attachments.module.css` is
  measured against them.** Its mobile rule bleeds the thumbnail row out to the viewport's edges: the left
  bleed is gutter plus indent, the right bleed is the gutter alone, and the first child's compensating
  margin puts it back on the column edge by the same sum. As literals they would stop agreeing the
  moment either number moved, and `overflow-x: clip` would hide it.
- **The content column is centred** (`margin: 0 auto`), which is what makes the full-bleed
  `calc(50% - 50vw)` margins land symmetrically: `ChatHeader`'s band, the fade and the hero's carousel.
- `globals.css` uses `overflow-x: clip` (not `hidden`) on `html, body`: `hidden` makes them scroll
  containers, which silently breaks `position: sticky` — the header, the filter bar, a case study's
  titles and the chat input all depend on it. `hidden` is still declared first as a fallback for
  browsers without `clip` support.

### The CV download and messages

**The CV is a download in the header; a message is written in the chat input at the foot of the
home page.** Five things:

- **The CV button exists only when it can work**, the `hasGalleryItems()` rule. It needs
  `public/cv.pdf` — chrome at the `public/` root, not the media pool, for the reason the favicons
  give — checked on the server by `chromeAssetUrlIfPresent()`, which also gives it a `?v=` hash. It
  downloads as `<displayName> CV.pdf`. **Replacing the CV is replacing that file**, nothing else:
  the hash follows the bytes, so the new URL busts every cache. **That check is memoised per
  process, so in `npm run dev` a newly added PDF only appears after restarting the dev server**; a
  build is always fresh. It sits in the capsule and again at the foot of the contact card; on a
  phone only in the card, since the capsule gives its room to the name.
- **Its tooltip hangs below it** (`.tip` in `ChatHeader.module.css`):
  above it is 10px of window once the header is pinned. The offset is a variable (`--tip-y`), so a
  state never restates the whole transform, and it
  anchors to the button's right edge, or "Download CV" would hang past the column.
- **The mark is Phosphor's `ReadCvLogo`** (`CvIcon` in `ActionIcon.tsx`, on Phosphor's own 256
  grid — see **The drawn marks**); the logo nods to the platform the old layout was built after,
  and the tooltip and accessible name say what it does.
- **Control labels are `--weight-action` (450), not the prose's 350** — the segments, Send and
  Skip, the contact card's rows, Close, the colophon button, the gallery's Clear and a case study's
  Back. `--tab-type-size` (14px) is read by the chat input's buttons and the footer's pills. The gallery's tag filters stay at the prose's
  weight, being values a reader reads rather than control labels.
- **If the gallery empties, the Gallery segment goes** and Home stands alone, and `ChatHeader`
  re-adds it when the pathname is already `/gallery`, so a visitor arriving from a link still has a
  way back. `--sticky-top` no longer changes with it: the header is always there.

#### Messages

The chat input (`ChatComposer.tsx`, see **The home page**) posts to `POST /api/contact`, a Pages
Function (`functions/api/contact.ts`) that sends it through Cloudflare Email Service to the inbox
`hello@haythem.cv` already forwards to, with the visitor in `reply_to` when they gave an address,
so Reply answers them.

- **The REST API, not the `send_email` binding**, because Pages Functions do not support that binding;
  it is Workers-only. Sending to a *verified destination address* is free on every plan and outside
  every quota, so this needs no paid Email Sending and no onboarding of the domain for it.
- **Turnstile in `interaction-only` mode, loaded the first time the reader focuses the input**
  (`useMessageSender`'s `prime`, in `ChatComposer.tsx`). Its slot takes room only while a challenge
  is shown (`data-asking`, from the widget's interactive callbacks): the invisible widget fills the
  slot too, and a margin on `:not(:empty)` lifted the input 8px under the tap that focused it. Not in `<head>`, or every visitor would
  fetch a third-party script for a form most never open. Invisible for nearly everyone. A send
  that beats the token waits for it, up to 30 seconds, under the typing dots. Every delivery resets
  the widget, since the server has spent that token whatever went wrong after it. The key and the
  memoised script loader are `app/turnstile.ts`, so a second form must import them.
- **The site key is committed** (`next.config.ts`), because a site key is public by design and the
  widget was made in the dashboard. Cloudflare builds inline the real one (verified: it is the only
  key in a `CF_PAGES=1` export); every other build gets Cloudflare's always-passes test key, so the
  flow runs locally with no account and no dependency on the widget's hostnames. A
  `TURNSTILE_SITE_KEY` variable overrides either, and `""` takes the chat input off the page
  (`MESSAGES_ENABLED`).
- **The Function's siteverify check is the canonical one from Cloudflare's own Turnstile setup
  flow**: `success`, the `contact` action (`MESSAGE_ACTION`, shared with the widget's render), and a
  hostname, failing closed on a network error, a non-2xx, a non-JSON body or a 10s timeout. **The
  hostname is the request's own, not a configured allowlist**, because `isSameOrigin` has already
  made the page and the endpoint one origin: each deployment accepts only tokens solved on itself,
  with nothing to configure, and the `localhost` the widget lists for development cannot let a
  locally minted token through in production. One consequence: **these checks can only be tested
  with the real key and secret.** Cloudflare's test secret answers with hostname `example.com` and
  no action, so it fails them by design.
- **This browser pane cannot mint a real token.** Rendering the real widget on `localhost` returns
  error `600010`, Turnstile's bot-behaviour family, rather than `110100` (bad key) or `110200`
  (hostname not allowed). That proves the key and the `localhost` entry and nothing more; the first
  real token comes from an ordinary browser on a deploy.
- **`app/lib/contactMessage.ts` is the contract**, imported by the Function, the dev stand-in and the
  chat input's `maxLength`s, so the browser cannot accept what the server refuses. **Name and email
  are optional** on both sides, because the chat asks for them *after* the message, as a step a
  visitor may skip: an empty one is simply absent, a present one still has to be a real shape. The
  Function then falls back to "Someone" for the sender's display name and the subject, and sets no
  `reply_to` without an address. It imports nothing,
  because the Function bundles it into a Workers runtime with no Node and no Next. It also strips
  control characters from the name, which goes into a header (verified: a `\r\nBcc:` in the name
  arrives as one line), and holds the honeypot rule: a filled `website` field answers success and
  sends nothing.
- **Each of the chat input's two forms has its own honeypot, and the first one's value travels with
  the message.** A first message is written in the compose form and sent from the details step,
  whose field is a fresh, empty one, so the compose form's value is kept on the waiting message
  (`Unsent.trap` in `Conversation.tsx`) and either being filled is a trap. Before that, a bot that
  filled the compose form's field had it dropped and only the details form's reached the server.
  Verified in Chromium with the field filled the way a bot would fill it: the old build posted
  `website: ""` after Skip or Send, the fixed one posts the value, and a person still posts `""`.
- **The input is 48px with 6px of padding and 36px inside it** (the fields, Skip, Send), so Send sits
  6px from the top, side and bottom, and its 18px radius is concentric with the 24px corner, the
  stacked phone layout included. At 34px it sat 8px from the top while typing.
- **The input's text is `max(16px, var(--type-size))`**, a pixel over the 15px prose, because
  mobile Safari zooms into any focused field under 16px and leaves the page zoomed afterwards.
- **Both outside calls in the Function have a 10s timeout**, the spam check and, since December
  2026, the email send, which had none: a request that never answered held the visitor's message
  under its clock, and a thrown fetch left the Function answering with an error page instead of
  JSON. A timed-out send is reported as not sent, though the API may have accepted it, so the worst
  case is a message arriving twice. The browser gives its own request 30s (`DELIVER_TIMEOUT_MS`).
- **The Function's types are local shapes**, not `@cloudflare/workers-types`: `tsconfig.json`
  includes every `.ts`, so `next build` type-checks `functions/` too.

Configuration lives in the Pages project (Settings → Variables and Secrets), for Production *and*
Preview, and none of it is in the repo, which is public. `TURNSTILE_SECRET` and `EMAIL_API_TOKEN`
(secrets; the token needs the Email Sending permission; the secret's name is the one Cloudflare's
Turnstile dashboard tells you to use);
`CF_ACCOUNT_ID`; `CONTACT_TO`, the verified destination; `CONTACT_FROM`, an address on the routed
domain such as `contact@haythem.cv`. The Turnstile widget has to list every host it runs on —
`haythem.cv`, `www.haythem.cv` and `dev.haythem.cv` — and since the chat input ships on every
deploy, a deploy that lacks `TURNSTILE_SECRET` shows it and answers a send with "Messages are not set
up yet", which the conversation follows with the fallback address.

### The drawn marks

**Every icon on this site is inline SVG, and `app/DuotoneMark.tsx` is the one renderer.** Three
families go through it — the gallery's tag marks and its date (`TagIcon.tsx`, a 14 grid), the
contact row's platform glyphs and its envelope/copy/check trio (`ContactIcon.tsx`, 16), and the header's CV button
(`ActionIcon.tsx`, Phosphor's own 256, taken straight from `@phosphor-icons/core`'s duotone SVGs
rather than exported from Figma at display size; Phosphor's 16-unit stroke on 256 is the same
1px-on-16 the other sets measure). All of them are Phosphor-style duotone: a
20%-opacity silhouette with a full-strength outline over it.

It exists because the files that draw them were copies of the same eleven-line `<svg>` wrapper
carrying copies of the same rationale. That is the `handPaths.ts` move — the shape lives
once, and what actually differs between callers (the grid, the CSS box, the colour) is a prop.
The rationale, stated once there rather than three times:

- **`currentColor` only sees the page's colour when the SVG is part of the document**, the
  `Arrow12.tsx` rule. As an `<img>` every mark that follows the theme would have needed either a
  `-dark` sibling or a filter, plus a request apiece for one or two paths.
- **They are chrome, so `public/media/` is the wrong home even for the orange ones**, which do not
  follow the theme: that pool is content, and chrome has no record in `content/media.json`.

Every record is keyed by name and is a **closed vocabulary with an honest empty case** — an
unlisted tag or platform draws no mark, which is what a newly authored one should
look like until a mark is drawn for it. (The contact row is the one place that cannot leave it at
that: a compact pill *is* its mark, so an unmarked platform falls back to a wider pill spelling
out its name. That is `ChatHeader`'s contact card and the footer's pills.)

Four things about the data are load-bearing, and three of them are traps the obvious
representation walks into:

- **The grid is carried per mark, not per family.** They are not all the same: the tag set is a 14
  export and `Personal` arrived on 16. A `viewBox` scales to the CSS box either way, so being
  right about it is free — and assuming one grid for the family would have drawn that mark 14%
  large.
- **Each layer is an array of `d`, not one string.** Joining a layer's contours into a single path
  is *not* equivalent: under nonzero winding two overlapping contours drawn in opposite directions
  cancel to a hole. Two marks arrived as two separate paths (`DeepPCB`'s silhouette,
  `Unsplash`'s), so the general case is the only safe one. Most carry a single entry.
- **The silhouette is one `<g opacity>`, never an `opacity` per path.** That is what the exports
  themselves do, and it is not interchangeable: with the opacity applied per path, two overlapping
  contours composite to 0.36 instead of staying at 0.2.
- **Every layer is a fill, and that invariant is worth defending.** `Unsplash` arrived once drawn
  as two nested *stroked* polygons — the only `stroke=` in the set — which needed a `strokeFg`
  flag on `DuotoneMark` and a second branch in the renderer, because filled, those contours are
  the outline's centrelines and paint the mark as two solid blocks instead of the notch it is. It
  was redrawn as fills and the flag is gone. If a future export arrives stroked, redraw it rather
  than reviving the branch: one mark carrying its own rendering mode is a mark that will be
  visually out of step with the other 27 at some size nobody checked.

The `evenOdd` flag the previous single-path exports needed for the octocat and Unsplash's notch is
gone: nothing in the set declares a `fill-rule`, because a duotone export states its counters as
separate contours rather than relying on a winding rule to punch them out.

**The paths were extracted from the source SVGs by script rather than transcribed**, and the
result was diffed back: all 29 marks match their source file's `d` strings, grid and stroke flag
exactly. Worth repeating if the set is ever redrawn — these are 2-5 KB of path data apiece and a
hand-copied one is a mark that is subtly wrong in a way review will not catch.

One dropped clip worth knowing about. Most exports arrive wrapped in a full-bounds `clipPath`
whose rect is the whole grid; every one is a no-op and is dropped rather than repeated. `toolbox`
is the single exception — measured, its path reaches 16.004 in a 16 box, so that clip was doing
0.004 units of real work. At 16px on a 3x screen that is 0.012 of a device pixel, which is why it
is not worth carrying.

### Lit edges

**Every hairline on the site lights orange under the cursor, and the light is one light.**
`EdgeGlow.tsx` writes the pointer's position onto `<html>` and renders nothing else;
`EdgeGlow.module.css` turns that into a ring on a border. Adding a lit border is a class and,
where the geometry is unusual, three lines — no JavaScript at all.

**`background-attachment: fixed` is the whole mechanism.** A fixed background's positioning area
is the viewport, so one `at var(--edge-glow-x) var(--edge-glow-y)` lands on the same spot of the
screen in every ring on the page: the light is continuous as it crosses from a tab pill to the
frame below it, and nothing has to be measured. The first version of this lit only the gallery
teaser and handed each ring the cursor in *its own* coordinates — a rect read and two writes per
ring per frame, which would not have survived being asked of the 60 rings the CV page now
carries. Three things fell out of the change, and all three are deletions: no scroll listener
(scrolling moves the borders *under* a stationary light, which is what a light in a room does),
no `IntersectionObserver` (nothing per-element to switch on), and no proximity ramp — how near
the pointer must be is the gradient's own falloff, so `--edge-glow-strength` is now only the
pointer's presence: the fade when it leaves the window, and the reason a page never pointed at
draws nothing. The one thing the driver still does per element is the transformed-host exception
below, and it is bounded to whichever single element is under the pointer plus the one host that
is transformed at rest — the profile photo. That host is also why there is a scroll listener
again after all: its light is written relative to its own box, so a scroll under a still pointer
would carry the light along with it. It only queues a repaint while the light is on.

Measured rather than assumed, because 59 masked gradients repainting on every pointer frame is
the obvious objection: frame intervals are identical with the gradients live and with them
switched off (median 8.3ms, p95 9.3 against 9.2), so there is no proximity gate and no need for
one.

**What is lit, and what is not.** The `.ring` class goes on hosts whose `::after` is free. On the
site today that is the theme switch and a case study's demo button, which pair it with
`.onBorder` because their hairline is the element's own border, plus the thumbnails (`.ringUnder`,
below). The header's print and capsule are unlit. The 59-ring measurement above was taken on the CV
page, which had many more of them.
`.ringUnder` is the second slot, for a host whose `::after` *is* its hairline: `Attachments`'
thumbnails draw theirs as an inset pseudo-element, so the light takes `::before` and paints under
it — which costs almost nothing, since `--border` is 6% of an ink and 94% of the light comes
through. That host places its own ring, because an inset hairline sits where its owner decided
and carries that box's radius rather than the element's.

Four deliberate exclusions:

- **The gallery's items.** A light chasing the cursor down a column of large media reads as
  restless where the same light on a small control reads as attention. Excluded by not carrying
  the class; `/gallery` therefore lights only the chrome it shares with the CV — the avatar, the
  tabs, the switch. A case study's prose images are left dark for the same reason.
- **The lightbox.** It was lit for one commit and came out: an opened image is a takeover, with
  nothing around it to relate the light to and the reader's whole attention already on the one
  object. A hairline stirring at the edge of it is interference rather than attention.
- **The 404.** `global-not-found.tsx` bypasses the root layout and renders no driver, so its
  borders simply never light. Its only script is the conversation's measuring, and the bubbles it
  draws have no hairline worth lighting.
- **The colophon's sheet.** It is its own scroll container, and an absolutely positioned ring
  inside one scrolls with the content — the light would drift off the border as the list moves.
  Fixable only by moving the scroll to an inner element, which is a change to the dialog's layout
  rather than to this effect.

Five traps, four of them paid for in full before they were understood:

- **The band must be the ring's `padding`, never a `border` of the same width.** They look
  interchangeable — both leave exactly the same gap between content box and border box for the
  mask to keep — and they are not: a background *image*'s positioning area is the padding box,
  so a band cut out of the border area lies outside the gradient's own box and gets filled by
  the repeated tile's far edge, which on this gradient is its transparent end. It draws nothing,
  in total silence. What makes it vicious is that a background *colour* paints there perfectly,
  so the obvious way to check a ring's geometry — swap the gradient for flat lime — reports the
  geometry as fine. `background-origin: border-box` does not rescue it. This is why `.ringUnder`
  exists at all rather than the light simply being added to an existing bordered pseudo-element.
- **`inset: 0` is the padding box, not the border box.** An absolutely positioned box is laid
  out against its containing block's padding box, so a ring at `0` starts inside the hairline and
  the light lands *beside* the border rather than on it — two parallel lines, one grey and one
  orange. `.onBorder` pulls it out by the border's own width, which is also what makes
  `border-radius: inherit` right there: that is the border-box radius.
- **A clip at the padding edge deletes the ring.** `overflow: hidden` on a host clips at the
  padding edge and an `.onBorder` ring lies outside that, on the border — so the picture-rounding
  clip that `.tile` and `.profilePhoto` both used to carry had to go, with the media taking the
  border's *inner* radius instead (`calc(radius - hairline)`, the curve the clip was drawing
  anyway). `overflow-clip-margin` looks like the alternative and is a worse bug: pushing the clip
  edge out stops it trimming anything at the corners, so each picture's square corner fills the
  arc its own border draws.
- **It re-anchors inside a transformed, filtered or `will-change`d ancestor**, which is the one
  real limit: such a ring is positioned against *that* ancestor and its light sits in the wrong
  place. `Attachments`' `filter: drop-shadow` is on `.frame`, a child of the lit `.media`, so it
  costs nothing — but **the hover lift is a `transform` on `.media` itself**, which made a
  hovered thumbnail the one place the effect looked broken rather than absent: its own ring
  re-anchored to a 140x90 box, the light landed far outside it, and hovering a thumbnail put it
  out. Such a host marks itself `data-edge-glow-local` and the driver writes the cursor in *that
  element's* coordinates into `--edge-glow-at`, the seam `EdgeGlow.module.css` leaves for it, so
  the ramp is not restated. **Centring the light on the element was the first attempt and it
  flashed on the way out**: a light centred on a thumbnail lights its whole ring at once, which
  is not what the shared light a pixel outside the element was doing, so the handover was a
  visible jump in both directions. Tracking the cursor makes the two states agree exactly where
  they swap — both put the light on the same point of the screen — which is the whole reason
  this is worth one `:hover` match and one rect read per frame. The element's rotation is
  ignored: 1.2° across 140px is under 1.5px of error on a soft 90px light, against inverting a
  transform matrix every frame. Where neither route is possible, leave the edge unlit rather
  than ship a light that disagrees with the others.
- **`@supports` gates the whole thing**, because two mask layers with no compositing operator
  fall back to their *union* — the whole box — so an engine without `mask-composite` would paint
  an orange blob over the element rather than a hairline. Drawing nothing is the honest fallback.

**There is no hue in it, which is worth saying because the files are named for a glow: the light
is the hairline itself, turned up.** `--edge-glow-ink` is `--overlay-ink` at 16%, laid over
whatever `--border` already is, so a lit border is the colour it was made of rather than a second
colour arriving. Alpha of one ink over the same ink adds, so the 6% resting hairline composites to
21% and the dark theme's 8% to 22.7% — measured on a pill, rgb(228 229 231) → rgb(192 192 194) in
light and rgb(60 63 68) → rgb(91 94 98) in dark. Stating it as the *overlay* ink rather than as a
black is what buys that second row: one declaration darkens a light hairline and brightens a dark
one, where a black would be invisible on the dark theme. The other dial is `--edge-glow-radius`,
at 130px, and it is the one that decides the character rather than the strength — at 150 the light
spanned most of a tab pill and read as a treatment along the edge. Both numbers were settled on
the page with a throwaway slider panel rather than argued about; it is gone, and this is where
they live.

**Three versions with orange in them were tried and dropped**, which is worth knowing before
reaching for the hue again: full-strength orange to nothing *shouted*, a saturated line on a page
whose loudest ink is a 6% hairline; orange over a darkened hairline was one thing too many on a
1px line, where the darkening read as the border thickening rather than as light falling on it;
and half-strength orange alone, which was still a colour statement on a palette of seven. The
darkening alone is what survived.

`--edge-glow-ink-fade` is that same ink at zero alpha rather than `transparent`, the rule the
section-title tint and the page glow both follow. It takes relative colour syntax
(`rgb(from var(--overlay-ink) r g b / 0)`) rather than a second `color-mix`, because
`color-mix(… var(--overlay-ink) 0%, transparent)` resolves to transparent *black* whatever the
ink was — which on the dark theme is a white-to-black ramp, harmless in any engine that
interpolates premultiplied and exactly the assumption the rule exists to avoid depending on.

The selected tab pill shows no light, and that is correct rather than missed — the travelling
pill's opaque ground covers the tab it is over, so the selection reads as a solid object passing
over a surface the light plays on.

Gated on a hovering pointer *and* on motion being allowed. Under `prefers-reduced-motion` it is
dropped rather than stilled: unlike `LocalTime`'s clock there is no information under the
animation to keep, so the listeners are never attached and every ring's opacity resolves through
a `--edge-glow-strength` that is then never written.

### The signature

**The name is drawn, not set.** `app/Signature.tsx` renders an inline SVG whose outlines
`scripts/gen-signature.mjs` traced once from The Prestige Signature (Sigit Dwipa / Nirmana
Visual) and wrote into `app/lib/signature.ts`; `HeroSignature` in `Hero.tsx` lays it over the
header's print on `/` and `/gallery`, from the layout. Nothing
at runtime reads a font file, and none is committed.

That is a licensing constraint answered by a technical one, and both point the same way. The face
is commercial, and the copy here is subset to the nine glyphs of one name, so it can set exactly
one string: shipping it as a webfont would mean publishing licensed Font Software from a public
repo (the thing `scripts/fetch-font.mjs` exists to avoid for Switzer) to render a fixed piece of
artwork. Tracing it is also what makes the mark behave like the rest of this site's chrome — it is
the `Arrow12.tsx` / `handPaths.ts` rule again: `currentColor` only sees the page's colour when the
SVG is part of the document, so an inline mark needs no `-dark` sibling and no filter.

The animation is the one spell.sh's Signature component uses, with the two things that make it
free here changed. It is worth knowing both, because the obvious way to adopt that component
would have undone them:

- **The paths are precomputed, not parsed in the browser.** spell.sh fetches the OTF at mount and
  runs `opentype.js` over it — a parser, a font request and a layout pass in front of the first
  pixel, for a string that cannot change. Traced at build time this is a **server component that
  ships no JavaScript at all**.
- **It animates in CSS, not framer-motion**, and that is what keeps the *finished* signature the
  thing an inert page shows. `animation-fill-mode: both` holds the hidden state through each
  stroke's delay and the drawn state after it, so with JavaScript off the marks still draw and
  under `prefers-reduced-motion` they are simply already there. A motion component would have had
  to render its hidden `initial` state into the server payload and wait for hydration to undo it.

How it draws: the letterforms are painted as an ordinary `fill`, and *masked* by the same outlines
stroked with a fat round nib whose `stroke-dashoffset` runs 1 → 0. So ink appears exactly where
the pen has reached, and the resting state is the plain filled letterform. Eight details are
load-bearing, and most of them were found by rendering the thing and looking:

- **The mask is split per contour and the fill is grouped per glyph, and the two halves want
  opposite things.** SVG restarts a dash pattern at the start of every subpath, so a `d` carrying
  a letter's outer contour *and* its counters cannot be revealed progressively as a whole — every
  contour in it starts at once and the reveal jumps. So the mask gets 18 one-contour elements, in
  writing order. But winding is a property of a *path*: an `e`'s loop is cut out of the `e` only
  while the two share one. Filled separately, every counter in the signature came out **solid** —
  the `e`, the `a`s, the `H`, the `G` all blocked in — which is the bug that split introduced and
  `GLYPH_PATHS` undoes by re-joining each glyph's contours for the fill alone. Hence `glyph` on
  every stroke in the generated module.
- **Per glyph, not one path for the whole name.** These letters overlap: script advances are
  tight and the side bearings negative. Nonzero winding across the entire string would let one
  letter's counter punch a hole through its neighbour's stem wherever the two crossed.
- **The path data therefore appears twice in the markup**, once in `<defs>` for the nib and once
  as the fill. That costs almost nothing on the wire — it is a byte-identical repeat well inside
  deflate's window, and the whole SVG gzips to ~4.5 KB either way — so it is not worth a cleverer
  arrangement. It is stored once: `signature.ts` carries only the contours and the component
  joins them.
- **`WEIGHT` is a 0.5-unit `currentColor` stroke on the filled paths, not a scale.** At 40px this
  script's thinnest connectors land near a pixel, so the mark wanted a hair more body; a stroke
  grows every stem by half that on each side, counters included, and leaves the letterforms'
  proportions alone. It lives *inside* the masked group, so the pen reveals it along with the ink
  it thickens. Small on purpose: at 1 unit the stem very nearly doubles and it reads as a
  different, bolder script.
- **`stroke-dasharray: 1 2`, not `1 1`.** With `pathLength="1"` the units are normalised, so `1 1`
  looks like exactly "one whole contour, then one whole gap" — and it leaks. Measured at
  `stroke-dashoffset: 1`, which should be blank: fragments of half a dozen letters sitting on the
  page before the pen reaches them. A gap longer than the path cannot wrap, and is blank.
- **Butt caps, not round.** Every contour is closed, so the two ends meet and there is nothing for
  a cap to round — while a round cap on a *zero-length* dash is drawn as a dot, which is a stray
  blob of ink in the mask before its stroke has started.
- **The nib is 0.22em, and the figure is a threshold rather than a taste.** The outlines are
  contours, so the pen runs up one side of a stroke and back down the other; a brush centred on
  that contour has to reach across the stroke on the way *out* or the letter fills in two passes
  and reads as a retrace. Checked against a plain filled render: at 8.8px the finished reveal is
  identical to it, which is the proof that nothing is left behind.
- **No hairline over the fill.** spell.sh lays a permanent 2px stroke on top of the filled paths.
  At this face's weights that very nearly doubles the stem — rendered side by side it reads as a
  different, much bolder script — so it is left out and the mark rests as pure fill.
- **Timing is a share of contour length, not a share of the letters.** `span` in the generated
  module is proportional to how far the nib travels through that contour, and
  `Signature.module.css` multiplies it by one `--signature-duration` (1.4s, and declared in
  `globals.css` — About's bold phrase starts while this hand is still moving, so the two cannot be
  allowed to disagree about when that is). A fixed beat per
  glyph would crawl through `t` and sprint through the `H`; this is one hand at one speed.
- **The strokes overlap, and the schedule for that is computed in the generator, not in CSS.**
  Because the nib traces a *contour*, it runs up one side of a stroke and back down the other,
  and the return reveals nothing the outbound pass has not already covered — so every contour
  ends in a dead beat of roughly half its length. On an `a` that is invisible; the `H` is a fifth
  of the signature, and its tail read as the pen stopping mid-name. `OVERLAP` opens each contour
  when the one before it is 60% done, which is also what a hand does.

  It has to accumulate, which is exactly what CSS cannot do here — a rule sees one stroke's
  numbers and no others. Expressed per stroke as "start a share of the previous span early", the
  shift does not carry forward: a short contour pulled back into the `G`'s tail finishes early,
  and the one after it, whose own predecessor is now short, barely moves. Measured on the union
  of the eighteen animations, that left a **66ms hole** two thirds of the way through the name.
  Walking the schedule forward in the generator makes every stroke open before its predecessor
  ends by construction — re-measured: no holes at all, delays monotonic, the whole hand 0.1s →
  1.5s.
- **`--signature-min-stroke` is a floor, and 55ms is not a round number by accident.** Four of
  the eighteen contours are under 1% of the timeline — 6–15ms — and they pop into existence
  rather than being drawn. The floor has to lift those and leave the rest alone: at 90ms it
  caught thirteen of the eighteen and flattened the length-proportional pacing into a metronome.
  A floored stroke only ever runs *longer* than its slot, which the overlapping schedule already
  tolerates, so it cannot reopen a gap.

**The name is selectable, and that is an invisible `<text>` under the mark rather than an HTML
span over it.** A drawing cannot be selected, copied or found with Cmd-F, and a name is a thing
people reasonably want to take, so the string is in the SVG at `fill="transparent"` with the
drawing laid over it. Five things:

- **`textLength` with `lengthAdjust="spacingAndGlyphs"` is the whole reason it is SVG text.** It
  pins the run to the ink's exact width — measured, `getComputedTextLength()` comes back 167.04
  against an ink width of 167.04 — so the highlight matches the mark whatever font resolves, and
  goes on matching while Switzer is still loading and Arial is standing in. An HTML overlay would
  have needed a font-size and a letter-spacing guessed per face.
- **It is *before* the ink in document order**, because selection paints its background and then
  the text over it. Under the drawing, the highlight goes behind the letterforms the way it goes
  behind glyphs; after it, the highlight would cover the signature it is meant to be
  highlighting.
- **`fill="transparent"`, never `fill="none"`.** `none` is unpainted, and an unpainted glyph is
  not hit-testable under the default `visiblePainted` — there would be nothing to start a drag
  on. The ink above it takes `pointer-events: none` for the same reason: a press that landed on a
  letterform rather than between two would otherwise begin no selection at all.
- **The baseline is derived, and the font's own is the wrong line.** In this face the lowercase
  floats 7.6px above the em box's baseline while the flourishes hang 10-12px below it, so text
  set on it sits visibly under the word. The generator emits the *median* glyph ink bottom
  instead — the eight letters resting on the writing line outvote the two capitals and the
  descenders — which comes out at 31.36 and is robust to whatever string is traced next.
- **`role="img"` stays on the wrapper.** The role prunes the subtree, so assistive technology
  reads `aria-label` once rather than meeting the name twice; selection, copy and find-in-page do
  not care about roles. Verified both ways: a drag across the mark selects and copies
  `Haythem Gataa`, and the highlight spans the signature edge to edge.

Two things about the box. It is the *ink's* box, not the em square — a script face's ascender and
descender are enormous and mostly empty — so the SVG's `width`/`height` attributes reserve
exactly the drawing's space and there is nothing to shift. And `--signature-pad` (1.5px of slack
for antialiasing at the edges) travels with the data and is cancelled by a negative
`margin-left` on `.name`, so the first stroke lands on the same column edge as the photo, the
tabs and About rather than 1.5px inside it. Verified in the browser: ink `x` = the column's `x`.

**The overlap is arithmetic, not a nudge.** The photo is a 48px picture in a 2px white rim — a
52px print, 8px outside and 6px on the picture — and a square specifically because a disc has no
bottom edge for a mark to cross, only a tangent. It
ships at 192x192 (`profile.webp`, 9.3 KB at quality 85), which is 4x for that box, so it holds up
to a 3x screen with room over. Two things about that file: it does **not** go through Cloudflare —
the profile photo is a plain `assetUrl`, not a `cloudflareImageUrl` — so its own pixel size is the
delivered size and `media.json` has to be updated by hand whenever it is swapped; and it is a
**cutout**, opaque subject on a transparent ground, which is what the well's `--background-muted`
fill is actually for. The ground behind the photograph is therefore the page's own surface colour
and follows the theme, so an alpha-preserving encode is not optional here (`alphaQuality: 100`) —
flattening it would bake the light theme's wash into the picture —
and `.name`'s `margin-top: -16px` puts the ink's top 12.5px above the picture's lower edge, about a
quarter of the picture. It was `-14px` against the 48px well before the rim and moved by exactly
the rim, so the face is crossed by the same amount. Enough for the `H`'s flourish to read as crossing it, little enough that
none of the face is covered.

**On the site the photo is the header's print, and the arithmetic is unchanged.** `ChatHeader`'s
avatar slot wears `.profilePhoto` at the same 52px while the page is at the top, and the signature's
block is pulled up by `--chat-header-height` (`.opening` in `Hero.module.css`, with 44px of padding)
so `.name` lands against it as it did against the old header's well. The difference is that the
print moves: `HeroMorph` turns it into the capsule's 36px round avatar as the page scrolls, and the
signature fades over the first part of that (see **The home page**). The print carries no lit edge.

**`.name` carries `position: relative` to keep that overlap the right way up**, and it is a fix
rather than tidiness. The well above became positioned the day it took a lit edge — a ring is an
absolutely positioned pseudo-element and needs a containing block — and a positioned element
paints above in-flow content whatever the source order says, so the picture started covering the
ascender that is supposed to cross it. It read as the signature having *moved below* the photo
when only the paint order had changed, which is the shape to recognise: anything given a ring can
quietly start painting over whatever used to overlap it. Positioned too and later in the tree, the
signature is back on top and neither needs a `z-index`.

**The photo wears a CV thumbnail's *hovered* look at rest, and does nothing on hover.** The 2px
light rim, the −1.2° tilt and the shadow are `.media:hover`'s, transcribed into
`ProfileHeader.module.css` because a CSS module cannot export a rule; the rim's colour is the
hovered thumbnail's too — the page's white in light, `--background-hover` in dark. The thumbnail's
`translateY(-2px)` is left out, being a lift relative to a rest the photo no longer has. Two
things follow:

- **It takes no `z-index`.** A hovered thumbnail raises itself to keep its shadow whole; here the
  transform already makes the well a stacking context at the auto level, painted in tree order,
  so the signature stays on top. A `z-index: 1` would put the picture over the ascender.
- **The rim is outside the picture**, so the box grew 48 → 52 and the picture kept its size, the
  `next/image` request included. The hairline moved off the border onto `::before`, drawn over
  the picture's edge as the thumbnail's is, on `::before`.

**`displayName` is a fact about the document rather than a string on the page**: the heading's
accessible name, the header's text, every page's `<title>` and the card's `og:siteName`. Changing it does
not change the drawing, which has to be traced again (`scripts/gen-signature.mjs`).

### The thumbnail row

**`Attachments.tsx`, drawn by the conversation's rows and a case study's image groups**, with the props
described in **The home page**. It began as the CV page's row, which is where the measurements below that
mention the CV were taken. What is easy to break by accident:

- **A video thumbnail shows its poster, and fetches the video only on hover.** The row is 90px
  tall and used to render an `autoPlay` video per attachment, which downloads the whole file:
  `autoPlay` does that regardless of the `preload` hint, and there was no viewport gate here the
  way there is in `Gallery.tsx`. The CV page therefore spent ~11 MB — one clip of it 5.9 MB —
  animating thumbnails the size of a postage stamp, above and below the fold alike. A poster is
  an ordinary image, so it goes through Cloudflare like every other thumbnail and costs ~12 KB.
  Four things hold it together:
  - **The preview is layered over the poster, not swapped with it.** A swap blanks the thumbnail
    for as long as the file takes to arrive, which on the first hover is precisely the wait this
    moves off the page load. `.media video[data-preview]` is what stacks it, gated on the
    attribute because the no-poster fallback still renders a plain in-flow video — styling *all*
    videos to `opacity: 0` would leave that one an empty frame.
  - **It fades in on `playing`, not on mount or `loadeddata`.** Those land a paint too early and
    the cross-fade cuts to a frozen frame.
  - **`useHasHover` gates the mount, not the handler.** `pointerenter` fires on a touch tap too,
    and there the tap is a request to open the lightbox — loading a preview about to be covered
    by it is pure waste. Focus/blur mirror hover so the keyboard gets the same affordance.
  - **A video with no poster falls back to the old autoplaying element.** `media.json` gives
    every video one today; the branch exists so that adding one without a poster degrades to
    heavy rather than to blank.
  - **`.playBadge` is what tells a reader it is a video at all**, since a still thumbnail is
    otherwise an image. It carries literal black-and-white rather than theme tokens on purpose:
    it sits on arbitrary media — a near-white screenshot in one thumbnail, a dark editor in the
    next — so it cannot borrow the page's foreground and stay legible, which is why every video
    player converges on a dark scrim under a white glyph. It is `aria-hidden` because the
    button's accessible name already says "video", and `pointer-events: none` because the row is
    dragged by grabbing the thumbnails and anything laid over one is a patch the drag dies on.
    It hides on `data-ready`, not `data-preview`: hovering a cold thumbnail leaves the poster up
    for the length of the fetch, and that is the moment the badge is most reassuring.
- **No CV thumbnail is `loading="lazy"`, and that is deliberate.** The tabs are real routes, so
  switching to `/gallery` unmounts this tree and destroys every `<img>` in it — decoded pixels
  belong to the element, not to the URL. Coming back builds a fresh element per thumbnail with
  no memory of having been loaded, and each one then needs the browser to decide to fetch it
  again from scratch. Chrome settles that on the next scroll; WebKit does not reliably settle it
  at all, which showed on iOS as thumbnails that had been on screen before the round trip coming
  back permanently blank. Measured on the live site: **0 of 44 elements survive the navigation,
  and the return trip issues 0 requests** — the bytes were never the problem, the decision was.
  What makes eager affordable is the resizing: the whole set is ~190 KB of AVIF, less than one
  of the source images it replaced, and it returns from cache as `immutable`. This reverses the
  earlier rationing, which was correct when these were full-size originals that genuinely
  competed; at 2-6 KB apiece `fetchPriority` is enough to order them.
- **Order is rationed with `fetchPriority`.** No row is on screen at load, so none is hinted `high`; past
  `DEPRIORITISE_AFTER` in a row a thumbnail is hinted `low`, so when a reader scrolls, the row's leading
  edge arrives first.
- **`--hover-room` is padding on `.images`, never on `.scrollableArea`.** The hover state paints
  outside a thumbnail's own box (the tilt lifts two corners, the shadow falls further), and
  `.scrollableArea` is a scroll container that clips both axes — `overflow-y: scroll` forces the x
  axis to `auto` even where it is declared `visible` — so the room has to exist inside it. Which
  element owns it is load-bearing, because Scrollbooster bounds a drag at
  `content.offsetWidth - viewport.clientWidth`: `clientWidth` includes padding on the container
  but `offsetWidth` cannot, so with the room on the container every drag stopped
  `2 x --hover-room` short of the native maximum and the row visibly sprang back at the end.
  Owned by `.images`, the 20px is inside its own border-box `offsetWidth` and the two maxima agree
  exactly. `min-width: 100%` still resolves to the container's full width with the padding inside
  it, so the row's content area is unchanged either way — which is what makes the mistake quiet.
- **Edge arrows are siblings of the scroll container, not children**, and they step the row via
  Scrollbooster's `scrollTo` rather than the native one. Children would scroll away with the row
  and be dimmed by the very fade they sit in; `.scrollableArea`'s `mask-image` also makes it a
  stacking context, so a hovered thumbnail's `z-index` stays inside it and the arrows paint over
  cleanly. Going through `scrollTo` keeps Scrollbooster's idea of the position and the real
  `scrollLeft` in agreement — it eases with the same friction a flick does, and its `onUpdate` is
  what writes `scrollLeft`. It deliberately does *not* clamp during a target scroll, so the
  target is clamped at the call site or a press at either end sails past the edge and bounces.
  Each arrow renders only when its side has something hidden past it, off the same flags as the
  fades, and is `display: none` under `hover: none` so touch is not left with two permanently
  invisible tab stops.
- **Scrollbooster is configured with `inputsFocus: false`, and it has to be.** Its default aborts
  `pointerdown` outright when the target is one of input/textarea/button/select/label — and every
  thumbnail *is* a `<button>`. On a matted thumbnail the mat is a 14px band of button surface
  around the print, so a grab that landed there started no drag at all while one on the picture
  worked: the row appeared to drag only *sometimes*, depending on where the press happened to
  fall. Nothing in this row wants focus-on-press instead of dragging. Clicking to open the
  lightbox is unaffected — Scrollbooster suppresses the click only once the drag has passed its
  own threshold.
- **Thumbnail images set `draggable={false}` and `-webkit-user-drag: none`.** A second, separate
  cause of the same symptom: images are draggable by default, and a native image drag pre-empts
  the pointer-move scroll — press, move, and the browser carries a ghost of the picture instead of
  scrolling. Both declarations are needed: Safari honours the CSS, the others the attribute.
- **The row's edges dissolve rather than being cut flat**, the same treatment the tab bar's fade
  gives content passing under it — a horizontal `mask-image` on `.scrollableArea`. It is gated the
  same way too: each side is only softened while it actually has something hidden past it, so a
  row that fits is untouched and the leading edge of a scrollable one is sharp at rest.
  `Attachments.tsx` sets `data-fade-start` / `data-fade-end`, and a zero-width fade collapses
  every gradient stop onto position 0, which renders as fully opaque from the edge. The test
  compares the row's rectangle against the container's *border box* — where the mask actually
  fades — rather than `scrollLeft` against `scrollWidth - clientWidth`: that formula has to agree
  with wherever `--hover-room` currently lives, and it did not when the room was padding on the
  container, which left the trailing edge faded with nothing behind it. Both rectangles include
  the room whoever owns it, so the comparison cannot go stale.
- **A thumbnail has two treatments, chosen per asset by `framed` in `media.json`.** Matted is
  a print in a mat: wash, inset, shadow, and a frame locked to `MATTED_RATIO` (14:9) whatever
  the media's own shape, so a row of them reads as a set. Unmatted is the image edge to edge at
  its own (clamped) ratio. The white rim is on **both** — it began as the mat's outer edge, but
  it reads just as well unmatted and it is what gives the hover shadow an edge to lift. In the dark
  theme (`prefers-color-scheme: dark`) it is still there at rest but wears
  `--background-primary` instead, so it reads as a margin of ground held around the image rather than
  as a light edge — a light rim on every thumbnail at once is the loudest thing on a dark
  page, which is why it was already dimmed there — and takes `--background-hover` on hover. That
  colour change *is* the dark hover state, because the lift's shadow is dark on a dark page and
  barely registers, where in the light theme it carries the hover on its own. It was previously
  hidden outright at rest, which left the image sitting straight on the ground with nothing between
  them. The variable rather than a literal, so it follows the gallery route's ground too. Only the
  *colour* ever changes — the widths are constant, because the width calculation and the hairline's
  radius are both measured against them. **Only the `:hover` half is gated on `hover: hover`**, and
  the split is the fix for a real bug: with the whole block gated, a touch device fell through to
  the base rule and showed the light theme's white rim on a dark page. The rest colour is the dark
  theme's *treatment*, not a state waiting to be revealed, so it applies whatever the pointer is;
  `:hover` stays behind the gate because on touch it sticks after a tap, which would leave a
  thumbnail lit behind the lightbox it just opened. The `::after` hairline is unconditional in both
  themes: it is the edge between the rim and the image, and the rim needs an inside whichever
  colour it is wearing. Two consequences of the rim
  existing on unmatted thumbnails, and both are about `box-sizing: border-box` making it eat into
  the width the component sets: the resize request asks for the frame *minus the border on each
  side* (asking for the whole frame would over-fetch and, with `fit: cover`, crop by two pixels),
  and `thumbnailWidth` applies the media's ratio to the **inner** height and adds the border back,
  because the box that has to match the media's shape is the one the image fills. Applying it to
  the outer height instead leaves the inner box slightly the wrong shape and `object-fit` answers
  with a ~1.4px bar down each side. Unmatted also uses `object-fit: cover` rather than `contain`,
  which absorbs the half-pixel rounding leaves and makes dev match production, where the
  `fit=cover` request already delivers a bitmap cropped to exactly that box. **Omitting the flag means matted** — that was
  every thumbnail's behaviour before it existed, so only an explicit `false` opts out and no
  existing asset changed. It lives on the asset, not the reference, because it follows from
  what the file is: screenshots want the mat, photographs want to bleed. Leave
  it out for the default rather than writing `true`, so the flag only appears in the file when it is
  turning the treatment off.
  `THUMBNAIL_BORDER` and `THUMBNAIL_PADDING` live in `Attachments.tsx` and reach the stylesheet
  as inline custom properties, because three things derive from them — the frame's width, the
  Cloudflare request, and the CSS — and a second copy of the numbers would drift. Three things
  here are easy to undo by accident:
  - **A matted frame's ratio is not the media's, and the image's box inside it is.** The frame
    takes the locked ratio; `imageBox()` then fits the media's ratio inside the padded box and
    `margin: auto` centres it, so the inset is exactly the padding on the constraining axis and
    wider on the other. Sizing that inner box to the *padded box* instead would letterbox the
    image inside it — which is what the pre-`framed` code did by giving the frame the media's
    ratio: at 16:9 in a 90px row the sides came out ~10.6px against 6px top and bottom.
  - **The shadow is a `filter: drop-shadow()` on the `.frame` wrapper, not a `box-shadow`, and
    not on the `img`.** Two separate reasons. Not on the img: with `object-fit` its border box
    is still the whole frame — only the bitmap inside is inset — so a shadow there traces the
    frame's edge and is swallowed by `overflow: hidden`. Not `box-shadow`: much of this pool is
    `yuva420p`, mockup collages floating on transparency, and a box shadow draws a rectangle
    around artwork that has no rectangle in it. A filter shadows the alpha of what the element
    rendered, so it follows the collage's silhouette and, for an opaque image, the rounded rect
    exactly as a box shadow would.
    **The element carrying that filter must not also carry a clip**, which is why the print's 3px
    rounding is on the `img` (and the preview `video`) rather than on `.frame`. `.frame` used to
    take `overflow: hidden` alongside the filter, and on WebKit an element's own overflow clip is
    applied to its *filter output* — so the shadow, which lies entirely outside that box, was
    thrown away. Every matted thumbnail on iOS Safari was therefore shadowless, and had been
    silently: the loss is invisible on an opaque screenshot and obvious on a collage whose artwork
    reaches the frame's edge, which is how it was eventually reported. Blink does not apply the
    clip that way, so no width in Chrome shows it — this reads like a mobile bug and is an engine
    one. Reproduced minimally in the iOS Simulator: two identical mats, one with `filter` +
    `overflow: hidden` on the same element and one with the clip moved to the `img`; the first
    renders no shadow at all, the second renders it. Nothing was lost by dropping the clip — the
    frame *is* the image's box under `object-fit: contain`, so there was never anything to
    overflow, and `border-radius: inherit` on the media reproduces the same corner.
    `.media`'s own `overflow: hidden` went the same way: it was scoped to the unmatted treatment,
    the only one whose image reaches the button's edges, and has since moved off `.media`
    altogether onto the unmatted `.frame` (which is `inset: 0`, so the same radius cuts the same
    pixels) — on the button it clipped a case-study group's advance bar, which hangs below it. On a matted thumbnail
    it clipped nothing — `.frame` is the only child and is inset 14px — while leaving the shadow
    dependent on 12px of mat happening to exceed its ~6px reach. The shadow is now bounded only by
    `.scrollableArea`, which already reserves `--hover-room` for overpaint.
    The production URL keeps that alpha: `cloudflareImageUrl()` emits no `background` and never
    `fit=pad`, and `format=auto` negotiates AVIF or WebP, both of which carry alpha.
  - The Cloudflare request asks for whichever box the image actually occupies — the inner box
    with `fit=contain` when matted, the whole frame with `fit=cover` when not. Asking for the
    frame while matted would over-fetch, and `cover` there would crop what the inset exists to
    reveal. The outer border is a real `border`, not a ring outside the box: `.scrollableArea`
    is a scroll container and clips anything painted beyond the thumbnail — the same reason the
    focus ring is inset.
  - **Hovering a thumbnail tilts and lifts it, and that needed room made for it.**
    `.scrollableArea` is a scroll container, so it clips *both* axes — `overflow-y: scroll`
    forces the x axis to `auto` even though it is declared `visible` — and the row's box was
    exactly the thumbnails' box, so the shadow was cut off flat at the edge. The fix is the
    `--hover-room` pairing in `Attachments.module.css`: the container is grown by 10px on
    every side (`inset: -10px`) and given exactly that much padding back, so its content box
    is the row's original box and nothing in the layout moves. The mobile rule's bleed offsets
    add `--hover-room` on top of their own for the same reason, so the first child's
    compensating `margin-left: 40px` still lands on the column edge. The hover is gated on
    `hover: hover` — on touch, `:hover` sticks after a tap and would leave a thumbnail tilted
    behind the lightbox it just opened — and under `prefers-reduced-motion` the lift and shadow
    stay while the rotation goes.

- **A `floating` asset drops its border when opened.** The other per-asset flag in
  `media.json` (see CONTENT-SCHEMA.md), and the mirror of `framed` in its default: omitted
  means no. It marks a file with no rectangle in it — a mockup collage on transparency — for
  which the lightbox's hairline and rounded corner trace an edge the artwork has not got.
  `.imageWrap[data-floating="true"]` removes both and substitutes a `drop-shadow`, which
  shadows the *alpha* of what was rendered and so follows the collage's silhouette. That needs
  `overflow: visible`, since the shadow falls outside the wrapper and the default clip would
  swallow all of it. The opened image's radius is 2px, down from 12 and originally 24.
  The reasoning has gone the same way twice: at full-screen size a rounded corner is a shape in
  its own right, and the intent is only to stop the corner reading as a hard cut. It no longer
  tries to match a thumbnail's — that held while the value was near the thumbnail's 10px, but
  nothing animates between the two, so there is no corner for a reader to see change.

### Case studies

A study is two halves: `content/case-studies/<slug>.md`, the document, and an entry in `cv.json`'s
`caseStudies`, the facts about it — its title, its colour, its mark, its demo. The conversation links to
it in prose (`[[deeppcb-logo.svg] DeepPCB](/deeppcb)`) and from a message's thread button
(`study="deeppcb"`), and `/llms.txt` lists it. The CV page drew each one as a folder card, which went with
that page.

`caseStudies` is its own key beside `profile`, `sections` and `contact` rather than a section, because
`sections[]` holds only the homogeneous timeline-shaped entries (CONTENT-SCHEMA.md, "Fixed vs. orderable
sections").

Two guards live in the loader rather than in `resolveContent.ts`, because both need disk — which
is exactly the seam that module exists to stay on the other side of:

- **A study whose `content/case-studies/<slug>.md` is missing is dropped**, with a warning, since
  anything listing it would link to a 404. Same shape as the empty-section filter beside it, and as
  `hasGalleryItems()` gating the Gallery tab.
- **A slug that would shadow a real route throws.** `app/[slug]` is a catch-all at the *root*, so
  `gallery`, `robots.txt`, `sitemap.xml`, `llms.txt` and `__placeholder__` can never resolve to the
  case study — the more specific route simply wins and the link goes somewhere else, with nothing
  erroring anywhere. `RESERVED_SLUGS` catches it at build time instead.

`description` is the study page's sentence in a search result and a link preview, and in its
Article block (`caseStudyDescription` in `lib/agentReadable.ts`, so the two cannot disagree). It
falls back to the subtitle, which is what the page announced itself with until December 2026: a
list of roles rather than a description.

`color` is validated as hex and falls back to the page's ink with a warning. A malformed
value does not throw where it lands, it silently paints the badge black, which is the quiet failure worth
guarding.

#### The case study page

`app/(study)/[slug]/`, under its own root layout. It renders **no `ChatHeader`, no hero and no
`SiteFooter`** (it was "no `ProfileHeader`, no `Tabs`, no `About`" when the CV was the home page)
— a case study is a document, and the site's header and introduction above it would frame it as a
subsection of the home page rather than as the thing you navigated to. What
it does keep is the glow and the dot texture, imported from `layout.module.css`, which is what
makes it read as this site rather than as a detached page, at the cost of no request.

- **The glow takes the study's colour, and the page draws it, not the layout.** A layout sits
  above `[slug]` and is never told which study it wraps, so `CaseStudy.tsx` renders the glow and
  writes `study.color` onto it as `--glow-brand`. `.topGradientBrand` derives seven stops from
  that one hex, walked lighter and a touch yellower to the left and darker and redder to the
  right, in OKLCH so one `--lift` reads the same on any colour. A study with no valid colour (the
  fallback is the page's ink) keeps the site's own sweep rather than a grey glow.
- **On load it turns from the site's sweep into the brand's, 1.4s after a 150ms hold.** It is a
  load animation because opening a study crosses root layouts, which is a full page load, so no
  element survives to transition. It reads as one glow changing because frame 0 is the CV's glow
  in exactly the CV's place. Three things about it:
  - **Each stop is `color-mix(in oklch, …)` of its sweep colour and its brand colour**, driven by
    one registered `--glow-arrival` percentage. A cross-fade (the brand layer's `opacity`) was the
    first version, and at the midpoint the right half of the glow went grey: sRGB blending of the
    sweep's cyan with the brand's red-orange, which are nearly complementary. In OKLCH the hue
    moves instead, the cool stops turning through violet and pink into the orange.
  - **The sweep's stops are therefore tokens** (`--glow-stop-1…7` in globals.css), since a built
    gradient cannot be taken apart. The gradient is `in srgb` so frame 0 matches the sweep between
    stops too: mixed stops are OKLCH colours, which would otherwise switch interpolation to OKLab.
  - **It also plays on a direct visit and a reload**, where it reads as the site's glow taking on
    the study's colour. That is a choice: the return trip below is gated, and this could be gated
    the same way. Under reduced motion the brand colour is simply there, and where relative colour
    syntax is unsupported the layer paints nothing and the site's sweep shows through.
- **Leaving a study for the CV runs it backwards**, brand colour into the sweep. The CV's layout
  always renders the same layer (`.topGradientReturn`), which paints nothing while `--glow-brand` is
  unset, rests at 0% (the sweep, so after running it is identical to what it covers), and holds its
  animation paused behind `--glow-return`. `GlowReturnScript.tsx` runs in `<head>` before the first
  paint and, when this load came from a study, appends a `<style>` defining both on `:root`. Three
  things:
  - **It decides from `document.referrer`**, which a same-origin navigation carries in full under the
    site's `strict-origin-when-cross-origin`. So the study page needs no click handler, and the
    return covers every way of leaving a study for the CV: the Back link, a prose link, a new tab.
  - **Only a `navigate` load counts.** A reload keeps its original referrer and would replay the
    return every time. A back/forward-cache restore runs no script at all and comes back as the page
    was left, which was the sweep, so the browser's own Back button does not animate.
  - **A `<style>` element, never an attribute on `<html>`.** React 19 skips unexpected tags in
    `<head>` while hydrating but reports an attribute it did not render, which is why `ThemeScript`
    needs `suppressHydrationWarning` and this does not. Verified: a study → Back → Gallery → CV round
    trip logs no hydration warning. The one "script tag while rendering" error seen in dev came from
    Fast Refresh re-rendering the layout on the client, and `ThemeScript` does the same thing.

- **`--sticky-top` is `0px` here.** The section titles are sticky at that offset, and there is
  nothing pinned above them to clear, so they park at the top.
- **The layout renders a `StickyFade`.** A section title carries no background, so without it
  the document scrolls visibly behind a pinned title. The same component as the header's, in its self-observing mode; stack unchanged at fade (12) < header (15).
- **The section box is `Profile.module.css`'s** `.profileSection` and `.sectionHeader`, which is what is
  left of the CV page's stylesheet. The spacing between sections is padding rather than margin: a sticky
  title is confined to its own section box, so margins would leave a 60px window with no title pinned.
  Each title is numbered by `SectionNumber`, because a study's sections are an outline read in order; the
  numeral is centred on the title's line box, so it stays inside the 42px header.
- **A title sits `--section-content-gap` (12px) above its content**, here and under the gallery's filter
  bar, on top of the header's own 12px bottom padding.
- **The numerals are drawn in the study's colour**, like the badge and the glow. `SectionNumber`
  takes an optional `color` and writes it inline as `--section-number-color`; every stop of its band
  is a `color-mix()` of that one value against `transparent`, with Figma's `#fb4107` as the
  fallback when nothing sets it. A study on the fallback ink keeps the orange. `color-mix` rather
  than relative colour syntax because it is supported further back, and a colour function the
  engine rejects would leave the numeral with no paint at all. It still honours the numeral's
  never-`transparent` rule: a premultiplied mix keeps the hue and only lowers the alpha, and the
  lowest stop is 25%.
- **The ordinal is derived, and `parseCaseStudy` strips the authored one.** The draft numbers its
  own headings ("## 1. Board Viewer…") because it was written as one flat document; leaving that in
  would print "01 1. Board Viewer" and the two could disagree the moment a section moved. Same rule
  `SectionNumber` already states. `---` rules between sections are dropped too — the section headers
  are the dividers now, and a rule left in place draws a line immediately under the title that
  already separates them.
- **The title comes from `cv.json`, not from the markdown's `h1`.** The page has to agree with
  everything that lists it. The `h1` is parsed out so it can be *removed* rather than rendered twice,
  and is used only as the fallback for a markdown file with no entry pointing at it — which is
  possible, since the route is derived from the directory and the facts from the document.
- **DeepPCB is published as a short version while its write-up is drafted, and three pieces make
  that work.** All three are general rather than DeepPCB-specific:
  - **`<!-- draft -->` in the markdown ends what `parseCaseStudy` returns.** The full draft stays in
    the same file below it, and the pictures it names stay in the pool while they wait: they are
    referenced below the marker, so search the whole file before deleting one. What shows today is the opening of the Notion write-up ("DeepPCB Deep Dive"): a callout,
    the Intro — the Slack exchange that started it and the three inherited beta 0.8.0 screens
    (`deeppcb-legacy-*.webp`, cut from one 11840px strip into three 2560x1440 encodes) — and The
    Redesign's opening with the four board-viewer iterations. Those are the draft's own
    `deeppcb-board-viewer-v1`–`v4.webp`, referenced twice rather than re-encoded: the PNGs supplied
    for them measured as the same captures (no full-resolution pixel off by more than 40 in luma).
  - **A blockquote is a callout** (`.body blockquote` / `.intro blockquote`): the case study card's
    surface — muted fill, `--border` hairline, 12px radius — with the body's own ink and rhythm
    inside. `margin: 0` matters: the UA indents a blockquote 40px either side.
  - **`cv.json`'s `demo` is a button that floats at the bottom of the window for the whole read
    and docks at the end of the page** — the study's mark in its colour, "Try the demo" with its
    first letters tinted by that colour (the section-title tint, behind `@supports` for relative
    colour syntax, since without it the title would be `color: transparent` and invisible), and
    `demo.note` beside it, wrapping under the title if the row ever does not fit. The host is in
    the accessible name only. Five things:
    - **`position: sticky; bottom: 24px`, which gives both states for free.** Its place in the
      document is the very end, so for the whole read that place is below the window and it holds
      at the offset; at the end it settles into the place itself. It has to be a child of the
      column, not of a section — sticky is bounded by the containing block, and inside a section it
      would only float while that section was on screen. `.study` is `display: contents`, so the
      column is its containing block.
    - **Pinned on every device, phones and tablets included.** It was `position: static` under
      `max-width: 480px` or `hover: none` with a coarse pointer while the note read "Desktop only
      for now", on the argument that a float advertising something a reader cannot use there is an
      obstruction. The note now says "Optimized for desktop, mobile in progress", so the demo is
      offered everywhere and the float came back. Below 480px the note wraps under the title and
      steps down to `--secondary-type-size`: at 15px it broke after "in" and made a 96px,
      three-line float. At 12px it is a title and a one-line caption, 67px tall, down to 375px.
      Measured with Inter standing in for Switzer, which Fontshare's block kept out of that
      session; re-check the 15px wrap against the real face before relaxing the step-down.
    - **White, with a shadow, because it floats over prose.** `--background-primary` in light,
      stepping to `--background-muted` on hover; the raised `--background-muted` in dark, where the
      ground's own colour would vanish into the page. The shadow is darker in dark through
      `light-dark()`; without one it read as a stray card laid on a paragraph. `z-index: 16`, over
      the section titles' 15. It was 14 on the claim that the two never meet, one pinning to the top
      and this to the bottom, which was wrong: a title that has not pinned yet is still a box at 15,
      and it scrolls up through the bottom of the window, sliding over the button on the way.
    - **Content-width and centred, 48px tall**: 11px around a 24px line, the mark 14px from the
      top, left and bottom, 10px from the mark to the title, the card's 12px corner.
    - **A hidden ", " between the title and the note**, because the two are flex items and a
      screen reader ran them together as "demoOptimized".
  - **"More coming soon…" closes a study the draft marker cut short.** `parseCaseStudy` reports
    `unfinished` when it hits `<!-- draft -->`, and the page adds a numbered section with only a
    title; it carries no bottom padding, so the docked demo button sits 24px under it.

  **The demo is the page's, never the card's.** The card briefly opened `deeppcb.haythem.cv`
  directly, with the in-progress note on a third line, and was reverted: a card under "Case
  Studies" promises a write-up, so the write-up's page is where the explanation and the demo belong.
  The demo itself, "baby DeepPCB", is a separate static project (`~/Developer/deeppcb-demo`,
  deployed to the Cloudflare Pages project `baby-deeppcb` with its own `npm run deploy`),
  noindexed by its own `_headers` and counted by the same Umami as this site.
- **The title takes the old `ProfileHeader`'s exact settings** — 20px, `--weight-emphasis`,
  `-0.04em`, `line-height: 1.2` — transcribed rather than shared, because a CSS module cannot export
  a selector. `ChatHeader`'s name is set differently, so nothing on the site now has to match it.
  The same trade `.srOnly` and the gallery's Clear button make: if that one changes, this follows by
  hand.
- **The subtitle sits under the title, beside the badge**, the two as one `.titleText` block
  centred on it, so the mark stands beside two
  lines. The block is 46.4px (the title's 24 and the subtitle's 22.4) against the 40px badge, so the badge anchors the pair without setting
  its height. Measured: the badge's centre is 0.01px from the block's. There is no gap between the
  two lines, because their half-leading already separates them.
- **The mark is a white mask over the brand colour, and the tile and the mark have to be two
  boxes.** A `mask` clips the element's *own* background, so putting both on one element gives a
  mark cut out of the colour floating on the page — the inverse of what is wanted. The tile is
  `.badge` and the mark its `::before`. Painting it this way rather than showing the logo file as
  drawn is what means it needs no `-dark` sibling.
- **`← Back` sits above the title**, which is where a way out belongs: first in the reading order
  and the first thing Tab reaches, so it is answerable before the document starts. It wears the site's
  quiet text button, the gallery's Clear, because a filled pill
  above an `h1` would compete with it. Its `:hover` is
  *not* gated on `hover: hover`: it is a text link with no fill for a tap to leave stuck.
- **`ArrowRight12` moved to `app/ArrowRight12.tsx`.** The Back arrow is that same path mirrored with
  `scaleX(-1)`, not a second `d` string — the `handPaths.ts` rule, and the mirror trick
  `Lightbox.module.css` already uses for its previous chevron.

#### Images in a case study

`![alt](filename.webp)` in the markdown, resolved against the pool. Three things follow.

- **`RichText`'s `images` prop is plain data rather than a component override** (its other prop,
  `strong`, is a component, and may be: only About passes it, from the server). That is forced, not chosen: a server component cannot hand a *function* across the
  boundary to a client one, and `RichText` is rendered from both sides. So the page resolves the
  filenames — which is where the registry and the build warning belong anyway — and `RichText` owns
  the markup. Every other caller passes nothing and keeps the module-level `components` constant
  with its memoised `Link`.
- **A `title` becomes the visible caption; `alt` stays the accessible description.** The standard
  markdown affordance, and it keeps the two jobs apart instead of printing the alt text under every
  picture, which would say the same thing twice to a screen reader.
- **The frame is the gallery's `.frame`, transcribed.** Same 8px radius (it was 12, and read as a
  different object beside the gallery's), fill, hairline and two-layer shadow, so
  a picture in a case study and a picture in the gallery are the same object. The aspect-ratio box
  comes from `media.json`, which is what makes it CLS 0.

**Every picture opens in the site's own lightbox**, and the pieces sit where the interactivity
starts rather than where the markup does.

- **`ProseImage` is its own `"use client"` module and `RichText` is not.** `RichText` is a
  server component, rendering the hero's About and a case study's body, so marking it `"use client"` to get an `onClick` would drag About
  across for a feature it does not use. (The conversation renders its markdown on the server too, with `react-markdown`
  directly and its own components, not through `RichText`.) A server component may render a client
  one, so the split is free.
- **`ProseImageViewer` is a client provider wrapping server-rendered children**, which is the
  supported shape and what keeps `CaseStudy` on the server. It has to be context rather than a
  prop: the images are rendered by `react-markdown` from deep inside a body of text, so there is no
  call site to thread a handler through. Its context carries an `enabled` flag, and the default
  value's `false` is what makes a `RichText` with no viewer above it — About, a CV description —
  render the same figure unwrapped.
- **Each picture opens as a single asset, with nothing to step to.** No pager, no arrows, no
  click-halves, and the arrow keys are inert. The pictures in a case study are spread through a
  document with prose between them, so they are not a set a reader is browsing — they are whatever
  happened to be illustrated, and stepping from a v0 screenshot into an unrelated explainer diagram
  is a move nobody asked for.

  **This needed no option on `Lightbox`.** It already hides the control cluster *and* the
  click-halves when handed fewer than two items — both were gated on `attachments.length > 1`
  already — and `next`/`prev` wrap, so with one item they are no-ops. Handing it a one-item array
  says exactly what is meant and adds no API. A first attempt added a `showPager` prop and was
  backed out once that existing gate turned up.

  Because only the pressed picture opens, the viewer needs no document-wide ordered set: the
  media travel through the context as `open(items, index)` rather than as urls resolved against
  an array, which retired the `imageOrder` the page used to build alongside its filename map. A
  lone picture passes itself as a one-item set; **a group passes its own items**, because the
  author made those a set — see below. The `Lightbox` is still keyed on the opened item, for the
  reason `Gallery` documents.

#### Image groups

**Consecutive `![…]()` lines with no blank line between them are one group** — markdown makes
them one paragraph, and `RichText`'s `p` override (`imageRun`, which replaced `isLoneImage`)
renders a paragraph of two or more images as `ProseImageGroup` in `ProseImage.tsx`. DeepPCB has
two: the three beta 0.8.0 screens and the four board-viewer iterations. No new syntax was the
point: in any other markdown viewer the run still shows as pictures, and `caseStudyImageFiles()`
already finds every `![…]()` in the raw file. A group with an
unresolved reference falls back to the pictures one by one, so the bad one still shows.

A group is one main picture, its caption, and the whole run beneath as the CV's thumbnail row.
Six things:

- **The main picture is the gallery's object**, media flush to an 8px frame with its two-layer
  shadow, whatever the asset's `framed` flag says. A lone prose picture follows the flag and takes
  a mat; in a group the row underneath already shows each one as a matted print.
- **The row is `Attachments` itself**, driven through three optional props: `onSelect`, which
  makes a press select the main picture instead of opening the lightbox, `activeIndex`, which gives that thumbnail the *hovered* look for as long as it is
  active (state, so not hover-gated) with `aria-current`, and `advance`. `.strip` zeroes
  `--content-indent` for the row's phone bleed, since nothing in a case study is indented, and
  drops the row's 12px top margin, which is its spacing under a CV heading.
- **The advance bar is the timer.** A 2px line fills under the active thumbnail by CSS animation,
  and its `animationend` is what moves the group on — so pausing is `animation-play-state` and
  there is no second clock to keep in step. 5s a picture, looping. It sits in the row's
  `--hover-room`, so `.group` carries 12px of bottom padding or the next paragraph starts 6px
  under it.
- **It holds** while the pointer is over the group (a real pointer — a touch "hover" never
  leaves), while a *keyboard* focus is inside it (`:focus-visible`, since a mouse press focuses
  a button and would otherwise stop it after any click), under half of it is on screen, the tab is
  hidden, or the lightbox is open. Under `prefers-reduced-motion` it does not run at all and the
  row is a plain picker.
- **Every picture is mounted, stacked, and cross-faded**, so a change never shows an empty frame
  while the next file arrives; they load together, lazily. The box is the *tallest* picture's
  shape, and the captions are stacked in one grid cell too, so neither the frame nor the row under
  it moves between pictures.
- **The active thumbnail is transformed at rest**, so it is a `data-edge-glow-local="always"`
  host like the profile photo; and when it changes, the row scrolls it into view sideways through
  Scrollbooster — never `scrollIntoView`, which would scroll the page as well. Measured at 375px:
  the four-picture row went 0 → 199 → 249px across two advances with the page's scroll unchanged.

**The mat is the CV thumbnail's treatment at page scale, chosen by the same `framed` flag.** An app
screenshot whose own background is near-white otherwise dissolves into the page; a band of the wash
around it makes it read as a print. The flag lives on the asset because it follows from what the
file *is* — the four annotated explainers here arrive with their own margin baked into the artwork,
so they carry `framed: false` and bleed to the frame's edge. Two things about the geometry:

- **The aspect-ratio box is on the mount, not the frame.** Inset a picture inside a frame carrying
  the media's ratio and the picture's own box is no longer that ratio, so `object-fit` crops it by
  exactly the mat. Sizing the mount and letting the frame be padding around it keeps it uncropped.
- The Cloudflare request asks for the frame **less the mat on each side**, the same arithmetic
  `Attachments` documents for a matted thumbnail.
- **The mat is 24px, not the thumbnail's 12.** That number was set against a 90px thumbnail; at a
  600px column the same value reads as a hairline gap rather than as a mat, which is the whole
  point of the treatment.

**A markdown image on its own line is still a paragraph**, so react-markdown emits `<p><img></p>` —
and a `<figure>` is flow content, which cannot legally be a descendant of `<p>`. The parser closed
the paragraph early and hoisted the figure out, so the DOM did not match React's: nine invalid
`<p><figure>` pairs in the export and a hydration failure that threw away the server HTML and
re-rendered the page. **Nothing looked wrong** — the browser's recovery happens to put the figure
somewhere sensible — and it was caught only from the dev overlay's error count. A `p` override
unwraps a paragraph whose only child is an image; every other paragraph is untouched, which is what
keeps an image used *inline* in a sentence working.

The test compares the child against **the `img` override itself**, not against `ProseImage` or the
string `'img'`. react-markdown builds the tree from the `components` map, so a `<p>`'s child is an
element whose `type` *is* that function — never the component it returns. The first attempt got
this wrong and failed silently: the condition simply never matched and the nesting stayed broken
through a full rebuild.

#### Conversations in a case study

**A ```` ```chat ```` fence is drawn as the conversation, not pasted as a screenshot.** DeepPCB's
story opens on a Slack exchange that was a 668x260 PNG: text nobody could select, search or have
read aloud, in Slack's typeface, white on a dark page. `lib/chatBlock.ts` parses the fence (one
message per paragraph: `Name | avatar.webp`, the message lines, `+ 🙌 1` for a reaction) and
`ChatThread.tsx` draws it — server-rendered markup, so the page still ships no JavaScript for it.
Four things:

- **`RichText` overrides `pre`, never `code`.** A fence is `<pre><code>`; a `<figure>` in place of
  the `code` would sit inside a `<pre>`, the `<p><figure>` hydration failure in a new place. The
  fence is recognised from the hast `node` react-markdown passes, not from the rendered children,
  whose element type is whichever override happens to be registered — the trap `isLoneImage`
  documents. Elsewhere `RichText` renders a `chat` fence as plain code, which is also what any other
  markdown viewer shows: a readable transcript.
- **The avatars are pool files named inside free text**, so `caseStudyImageFiles()` returns them too
  (via `chatAvatarFiles()`), and the page's single `images` map already holds them; `ChatThread` needs no lookup of
  its own. They go through `cloudflareImageUrl` at the 36px box.
- **Every rule in `ChatThread.module.css` that touches a list is `.thread .x`.** The thread sits in
  a study's `.body`, whose `.body ol`/`ul`/`li` (0,1,1) give prose lists an indent, a flex column
  and a gap, and outrank a lone class. `.reactions` states `flex-direction: row` for the same
  reason: inherited `column` stretched the 🙌 pill across the whole message, which is how this was
  found.
- **It borrows a chat client's anatomy and none of its branding** — 36px rounded-square avatars, a
  bold name over the message at full ink, a reaction pill in the "you reacted" blue the original
  showed — in Switzer, straight on the page's ground with no card around it. Hence `aria-label="Chat"` rather than "Slack". The avatars are the two people's own Slack
  photos at 192px, no larger than the smaller source, so neither was upscaled.
- **It has no surface, and had one.** It sat on a prose figure's frame, lift and hairline, with a
  6px inset chosen so the 6px avatar's corner was concentric with the card's 12px. Two lines of
  quoted exchange in a card read as a widget dropped into the prose, so the card went and the
  avatars start on the column edge where the paragraphs do. The avatar kept its 6px: it is also the
  profile photo's picture radius, and the first avatar is the same person.

#### Insertion marks

**`^[words]` draws an editor's insertion**: the words handwritten above the line, a caret drawn down
into the gap. DeepPCB's opening uses it — "This is the ^[in progress] story" — so the in-progress
status is said by the prose itself, the way a reviewer marks up a draft. `lib/remarkInsertions.ts`
turns the syntax into an `<ins>` (case studies only, via `RichText`'s `remarkPlugins`), and
`Insertion.tsx` draws it. Five things, most found by measuring:

- **It is a real `<ins>`, and the words stay inline.** An absolutely positioned element is
  blockified, and text extraction gives a block its own line, so the first version copied as "This
  is the⏎in progress⏎story". The words are a zero-size *inline-block* instead, moved up by a
  transform on the inner `.ink`, which never affects layout. Verified: a selection of the paragraph
  copies as one sentence, and the paragraph's height is 45px with or without the mark.
- **The `<ins>` is a plain inline, not an inline-block**, because the caret measures from it. As a
  zero-size inline-block it took on the baseline of the inline-block inside it — the handwriting's —
  and the caret rose 16px into the words and disappeared. An inline's containing block is the
  sentence's own content area, so `bottom: 0.85em` (descent plus 0.6em) puts the point just above
  the x-height. Measured: point 8px over the baseline, and the caret's top meeting the bottom of the
  words exactly.
- **The emitted mdast node is an `emphasis` with `data.hName: 'ins'`.** mdast-util-to-hast applies
  `hName` to a node type it already converts; an unknown type would become a `div`. Only `text`
  nodes are rewritten, so a `^[` inside code stays literal.
- **The face is Caveat SemiBold, subset and committed** (`app/fonts/Caveat-SemiBold-Subset.woff2`,
  OFL, licence beside it), declared in `Insertion.module.css` rather than through `lib/font.ts`,
  whose `localFont()` would preload it on every route. The declaration itself still rides in the
  stylesheet `RichText` shares with every page — a few hundred bytes — but a face is fetched only
  when something is drawn in it. Measured: on `/` the face reports `unloaded` with zero requests for
  the file; on `/deeppcb` it is requested once and loads. Contextual alternates
  (`calt`) are kept although they are 23 of those KB: they are what draw the second `s` of "progress"
  differently from the first, the tell between a hand and a font. `font-display: block`, so the words
  never flash in Switzer in a spot built for handwriting.
- **The pen is `--study-color`**, handed down by a `display: contents` wrapper in `CaseStudy.tsx`
  (no box, so neither layout nor the sticky sections notice it), falling back to the numeral's
  `#fb4107`. The handwriting rises into the space above its line, which is part of why the callout
  now carries `margin: 16px 0 32px`: 40px above the note, 43px from it to the prose, and 17px between
  it and the handwriting.

**The social card had to be re-plumbed, and the bug was silent.** `app/opengraph-image.png` is a
file convention, and a convention attaches to the *segment* it sits in. It used to share a segment
with the root layout, so `/` got the image, its type, its real dimensions and a cache-busting hash
for free, while `/gallery` — which declares its own `openGraph` and therefore has to name the file
by hand — got a bare URL. Splitting into two root layouts moved `/` into `(site)` and it silently
lost `og:image` altogether. Moving the artwork into `(site)` fixed `/` and broke the other two:
**Next suffixes a convention path inside a route group** (`/opengraph-image-12o0cb.png`), so the
hand-named `/opengraph-image.png` 404s. Measured, both ways.

So the file stays at the `app/` root, where the emitted route keeps a stable nameable path, and
`ogImages()` now *derives* what the convention was giving — dimensions straight out of the PNG's
IHDR chunk, alt text from the sibling file, and a `?v=` hash of the bytes. Every route that
declares `openGraph` goes through it, including `/` now. The upshot is that `/gallery` and
`/[slug]` gained dimensions and alt text they never had. Two things worth knowing: reading IHDR
rather than calling `sharp` keeps the "the build never runs sharp" rule intact for the sake of a
20-byte header read; and **declaring `openGraph` drops the convention image even with no `images`
key at all** — re-measured in this Next version, because the whole design rests on it.

**`ogImages()` moved to `app/lib/ogImage.ts`.** `/gallery` and `/[slug]` both declare their own
`openGraph` block, and both therefore have to name the artwork again — metadata is replaced
wholesale, so declaring the block at all drops the file convention's image. That check reads disk,
which is why it cannot live in `site.ts`: `ChatHeader` imports `IS_DEV_BRANCH` from there, and
an `fs` import would follow it into the browser bundle.

### Component Patterns

- **Server components** (async): `layout.tsx`, `page.tsx`, `[slug]/page.tsx` — handle data loading
- **Client components** (`"use client"`): `Conversation.tsx`, `NotFoundChat.tsx` (the 404's),
  `ChatHeader.tsx`, `ChatComposer.tsx`,
  `HeroParts.tsx`, `HeroMorph.tsx` (renders nothing), `smoothCorners.tsx`, `Attachments.tsx`, `Lightbox.tsx`
  (behind `LazyLightbox.tsx` and `LightboxHost.tsx`), `ColophonDialog.tsx`, `Gallery.tsx`,
  `ProseImage.tsx`, `StickyFade.tsx`, `ThemeSwitch.tsx`,
  `LastUpdated.tsx`, `LocalTime.tsx`, `Colophon.tsx`, `LeaveEvent.tsx` (renders nothing), `EdgeGlow.tsx` (renders nothing — see **Lit
  edges**), and the hooks `useCopied.ts`, `useAdvanceHold.ts` and `useFitWidth.ts`. `Hero.tsx`, `RichText.tsx`, `ConversationText.tsx` and
  `About.tsx` are server components.
- **`SiteFooter.tsx` is in the root layout**, below the bar, so it closes both routes — the gallery
  would otherwise just stop after its last item. The date is at one end, and the place over the colophon at
  the other. Things worth knowing:
  - **It sits on the column's own edge at every width.** It is page chrome closing both routes, and the
    chrome around it is all on that edge.
  - **Hovering, focusing or pressing the place swaps `{(GMT+1)}` for the actual time there**
    (`LocalTime.tsx`). Five things:
    - **It is a `<button>` reset to inherit the line it used to be.** Hover alone would make this
      invisible on every phone and to every keyboard, which is the same argument that makes the
      contact row's address pill a button rather than a link. The element changed and the
      appearance deliberately did not — the only chrome it gains is a focus ring. `font: inherit`
      is load-bearing: a `<button>` inherits neither the family nor the size, so one
      that states neither falls back to Arial.
    - **The resting render is the authored label, on the server and on the hydrating client's
      first render alike**, and the clock is only ever read inside an event handler. So there is no
      hydration mismatch and — the half that matters — no build-time `new Date()` leaking onto the
      page. That is the same boundary `LastUpdated` exists to hold, now running both ways in one
      footer: the date must stay the build's, and this must be the visitor's *now*.
    - **`Africa/Tunis`, not a fixed `+01:00`.** Tunisia has not observed DST since 2008, so the
      offset is right today — and that is exactly the kind of fact that goes stale unnoticed, where
      an IANA zone cannot.
    - **24-hour, which is a measurement rather than a taste**: `(17:54)` is exactly as many
      characters as the `(GMT+1)` it replaces, where `(5:54 PM)` is two longer and visibly
      stretches the line under the pointer that asked for it.
    - **`.locationMuted` is monospaced, and that turns "nothing moves" from an observation into a
      guarantee.** Proportionally set, the run narrowed ~11px on the swap — harmless, because
      nothing sits to its right, but the scramble below cycles arbitrary glyphs through every
      position and each frame would have been its own width. One advance per glyph plus one
      character count makes the label, the clock and every frame between them identical by
      construction. Measured across a full reveal: **110 consecutive frames, one distinct width**
      for the run, for the button and for the colophon's left edge.

      **It is not there because Switzer lacks tabular figures — Switzer's figures are already
      tabular, and the `tabular-nums` it replaced was a no-op.** Measured with the real face
      loaded: all ten digits are 8.0703px at 14px, and neither `font-variant-numeric` nor
      `font-feature-settings: 'tnum' 1` moves one advance, because there is no proportional figure
      set to switch away from. Monospacing answers a requirement tabular figures cannot reach:
      **this swap trades letters for digits, not digits for digits.** `(GMT+1)` is 55.336px in
      Switzer against `(17:54)`'s 44.133px — the 11.2px the run used to narrow by — and the
      scramble is worse, since its A–Z plus 0–9 pool has **24 distinct widths spanning 11.368px**
      in Switzer (`I` 3.398px, `W` 14.766px), so every frame of every position would be its own
      width. In the mono face all 36 share one width and both strings measure 54.789px. Keeping
      Switzer would mean pinning the box and letting the glyphs shift inside it, which is the one
      thing a resolve-in-place effect must not do.

      A system stack (`ui-monospace` first), so it costs no request — the site self-hosts exactly
      one face and this is not worth a second. **The size steps down a pixel from `--type-size`,
      and that is measured rather than eyeballed**: a mono face carries a large cap for its nominal
      size, so at a matched 14px its cap came to 10.39px against the place's 10.08px — *larger*
      than the primary text it is an aside to. A pixel down it is 96% of the place, with the
      x-heights at the same ratio and the baseline shared. That was 13 against 14; it is written as
      `calc(var(--type-size) - 1px)` so the ratio, which is what was chosen, follows the type.
    - **The transition scrambles into place (`scrambleText.ts`); the clock ticking does not.** A
      380ms resolve, staggered left to right. Four things about the driver: a position whose
      character is the same at both ends never scrambles, which is what holds the parentheses
      still without a special case for them; glyphs re-roll on a ~34% chance per frame rather than
      every frame, because ~23 fresh characters in 380ms is a strobe; the pool is uppercase letters
      and digits, the two classes the real endpoints are drawn from, after punctuation read as line
      noise; and it is a plain function returning its own cancel rather than a hook, because it is
      driven from event handlers and there is no render to synchronise with.

      **The once-a-second catch-up writes the new value straight in, and only while no run owns the
      span.** Re-scrambling on a minute rollover would fire at an arbitrary moment under a
      reader's eye. That gate is also the one place this can break badly: the completion callback
      has to clear the cancel ref, or the tick sees a run that never ended and the clock freezes
      permanently after the first reveal. Verified across a real rollover — `(19:50)` → `(19:51)`,
      no scramble, one width throughout.
    - **`prefers-reduced-motion` drops the animation, not the feature.** The value swaps instantly;
      what it says is the information and the resolve is the ornament. Verified by forcing the
      branch: 86 frames, zero of them noise.
    - **The accessible name renames itself instead of carrying `aria-pressed`** — both would make
      a screen reader announce the state twice, the argument the CV's old details control
      already makes. An `.srOnly` span says what a press would do next ("Show local time" /
      "Show time zone") while the visible text says what is on screen now.
    - The press is filtered by `pointerType`. A mouse press would otherwise *cancel* the reveal
      that the pointer arriving had just produced, so it reads as the feature refusing to work;
      touch and pen toggle, because Safari does not focus a button on press and there is no hover
      there to fall back on. `pointerleave` also declines to hide anything while the button still
      holds focus, or a mouse user who clicks and moves away is left with a focus ring around a
      reverted label.

  - **The colophon button opens `Colophon.tsx`, and the list it shows lives in `app/lib/colophon.ts`.**
    Named for the publishing sense of the word — the note at the back of a book naming the
    typefaces, the materials and the people — which is both what the panel contains and where it
    sits. It was "Credits", which is the label anything would carry: it says a list exists without
    saying what kind, where this one names a shut-down platform, a signature face and a hosting
    edge in one breath. The cost is a reader who has to open it to learn the word, which on a
    footer link is a small price and arguably the invitation.
    Four things:
    - **A quiet text button, not a pill.** The gallery's Clear, restated: resolving to nothing at rest and to
      `--foreground-primary` under the pointer. A filled `--background-muted` pill here would be
      the loudest thing in the footer for the whole length of the page's ending. It is set at
      `--type-size` rather than Clear's `--secondary-type-size`, because the register it
      has to match is the footer's text, not a bar of 12px labels.
    - **The list is code, not content.** `content/` is what the site says and
      `media.json` describes; credits are neither, so this is the `TAG_MARKS` /
      `PLATFORM_MARKS` shape — a hand-authored closed vocabulary with an honest empty case, and a
      fourth content file avoided. **It carries no version numbers**, because nothing would keep
      them honest against `package.json`; that is the social card's hand-written dimensions and a
      video's `media.json` measurements again. `href` is omitted where there is no address worth
      sending a reader to, and such an entry renders as a plain name.
    - **It credits what a reader could not infer, and nothing else.** TypeScript and CSS Modules
      were listed and are gone: naming them says nothing a developer looking at a 2026 Next.js
      site does not already assume, and a list padded with the obvious is one nobody reads to the
      end of. The test for an entry is whether someone would be surprised to learn it. One
      consequence of applying it: the brand-marks disclaimer that used to sit under `Icons` is
      gone, because that claim is load-bearing in `LICENSE-CONTENT` and was only UI copy here.
      `CreditGroup` lost its `note` field with it rather than keeping an unused one. **It lists
      what ships**: a `Foundation` group held Read.cv while the home page rebuilt its layout, and
      went, with the traced signature face, once the home page became a conversation.
    - **A credit line is inline flow, not flex, and it was flex once** — the call
      `Gallery.module.css` documents for its date-and-tags line, made here for a reason of its own.
      As a wrapping flex row, a note too long for the remaining width was pushed onto a line of its
      own flush under the name (measured: two of the eleven were), and a full-width tertiary line
      directly beneath an entry reads as *another entry*. Inline, the note continues the line and
      wraps mid-phrase like the prose it is — and gets baseline alignment for free, which the flex
      version needed `align-items: baseline` to buy back.
    - **The dialog is structurally the lightbox's**, which is the only shippable overlay this
      codebase has. It is `ColophonDialog.tsx`, fetched on demand like the lightbox. Reused: the `window`-level key handler
      with its `!root.contains(active)` recovery branch, the focus round trip, the shared
      `useScrollLock`, the backdrop-as-sibling layering — which is what saves the content a
      `stopPropagation` — and the close button's two-span cross. It portals without a mount guard
      for the lightbox's reason: it is only reachable from state a press sets, so it is never part
      of a server render. `z-index: 990`, deliberately below the lightbox's 999.
    - **The backdrop veils rather than replaces**, through `--backdrop`. The lightbox's opaque `--background-primary` is right for a
      total takeover of the gallery and wrong for a panel over a page still being read. The sheet
      takes `max-height: calc(100dvh - 48px)`; `dvh` and not `vh`, or mobile Safari's toolbar
      covers the last group.
  - Its "Last updated" is `new Date()` at module scope in a *server* component, so it is evaluated
    once during the build and baked into the export. That is what the phrase means for a static
    site, and it is deliberately not a content field: a date that has to be remembered goes stale,
    while this one cannot, because publishing *is* rebuilding. `timeZone: 'UTC'` keeps a build near
    midnight on the 1st from naming the wrong month.
  - **That is also why the typing animation lives in `TypedDate.tsx` and the footer stays a server
    component.** The animation needs `"use client"`; moving the whole footer across that boundary
    would move `new Date()` into the visitor's browser, quietly turning "last updated" into *today*
    for everyone. The date is computed in the footer and arrives in the child as a finished string.
  - **The date renders complete and is emptied on approach**, not on mount. Complete is what the
    export contains, so a reader with JavaScript off — or with `prefers-reduced-motion` set, where
    there is no animation at all — simply reads it. The emptying happens in the IntersectionObserver
    callback rather than in the effect body, which keeps a wasted render off every page load; the
    observer's `rootMargin` fires it ~240px before the box is on screen, so nobody watches the
    finished date blank itself and retype. Measured on a stepped scroll: zero frames where the
    complete date is visible before the animation starts. Reduced motion is *derived* during render
    rather than written back as state — assigning it in the effect trips `set-state-in-effect`.
  - **Once the sequence parks, the hand has gravity: it leans up to 6px towards the reader's
    pointer from 120px out, and settles back when that pointer goes away.** The radius is six
    times the clap's 20px on purpose — the two are halves of one approach rather than two
    thresholds, the lean being the hand noticing someone coming and the clap the arrival. Four
    things:
    - **It moves the whole cursor, name pill included**, where the click, wave and clap move the
      pointer group alone. Those are gestures *of* the hand and a pill riding along unchanged is
      what a multiplayer cursor does; this is the cursor being pulled, and a hand drifting out
      from under its own name reads as coming loose. So it needs a box of its own
      (`.cursorPull`): `.cursorPointer` already animates `transform` for all three gestures, and
      two things cannot own one property.
    - **The anchor is `.clapZone`, which is deliberately left *outside* that box.** An anchor
      that moved with the lean would feed its own output back in. `.userHand` stays outside it
      for a different reason — it stands in for the reader's own pointer, so it has to sit
      exactly where that pointer is. Verified: the drawn fingertip lands on the pointer to the
      pixel while the hand is leaning, and `.cursor`'s own rect does not move.
    - **The falloff is a smoothstep, flat at both ends**, so the lean neither switches on as the
      pointer crosses the radius nor snatches the last pixels as the two meet — measured, 0.44px
      at 100px out, 3.0px at 60px, 4.4px at 40px, 5.56px at 20px. It is capped at the gap itself, or the hand reaches
      through the pointer and the direction it is reaching in goes to noise as the two coincide.
    - **The offset is written to the DOM, not to state, and the transition is the damping.**
      This is a value per animation frame, so it is a custom property on one element (the
      `EdgeGlow` argument) rather than a render of the subtree 60 times a second. Re-easing
      towards a fresh target each frame *is* the follow: the box covers a fraction of what is
      left per frame, so the hand trails by a few frames instead of tracking rigidly, and the
      release eases home for free. `display: block` on that box is load-bearing — `transform`
      does not apply to a non-replaced inline element, so as a plain span the rule would
      silently do nothing. Measured against the pre-change tree: the cursor's rect, the clap
      zone, `.updated`, the footer's 126.8px and the document's height are all identical.
    - Gated on a hovering pointer and on motion being allowed, and only while the hand is out —
      so nothing listens while the arrow is still working (the sequence is a performance, not
      something to shove) and nothing listens at all for a reader who never reached the footer.
      The listener also returns early while the footer is off screen, which is what keeps its
      cost for the whole page above at one boolean.
  - **It opens on a row of pills, one per profile, sharing the column's width** (`.socials`), the
    profiles from `contact.items` with the address left out, since it is copied rather than
    visited and the header's card and the conversation already offer it. `(site)/layout.tsx`
    passes them in. Each is the header's segmented control at rest: `--background-muted` with the
    `--border` hairline inside the edge. Counted as `Profile opened` with `from: footer`. **A pill
    narrower than 108px shows its mark alone**, by a container query on the pill's own share rather
    than a viewport breakpoint, because it is the share that runs out: 108px is the padding, the
    mark, the gap and "Unsplash", the longest name today. At 560px wide the names were clipped to
    "Un…"; a phone's shares are 61px. The name stays as the accessible name. A longer platform name
    means raising the figure.
  - **Under the pills, the date at one end and the place at the other, with the colophon under the
    place** (`.row`, `.stackEnd`). The date stands alone on its side because the cursor
    hangs below it; the colophon, being the control, goes to the far end from the hand. Plain
    `baseline` puts the date on the place's line. The place is `profile.location`, "Tunisia {(GMT+1)}"
    since December 2026; it also opens `/llms.txt`.
  - **A dark "night" footer was built and taken out** (December 2026): a block on a deeper ground
    under a hard edge, the page's glow mirrored at its foot and breathing, stars, a dot grid, a
    parallax reveal, and before that a card the page rested on. The card read as a component on a
    site whose every surface is flat ground or a small lifted control, and the whole of it as more
    than a footer should be. In git history at `b1d8ce9` if any piece of it is wanted again; one
    lesson worth keeping without digging: `color-scheme: dark` on a subtree does not recolour its
    text here, because the build polyfills `light-dark()` into toggle variables and every token is
    resolved once at `:root`.
  - The gap above it is **padding, not margin**, and that is the only reason the two routes agree.
    The gallery's list ends in a margin, which collapses with an adjacent margin — a 16px top
    margin disappeared into the list's 60px and left the gallery 16px tighter than the CV, whose
    section padding cannot collapse. `Gallery.module.css` gives its list a matching 60px bottom
    margin for the same reason.
  - **The gap *below* it is split across two files, and `.column`'s half is deliberately not
    symmetric.** The footer's own `padding-bottom: 60px` is reserved room rather than air: the
    cursor is absolutely positioned, so it adds nothing to the page's height and reaches within a
    pixel of that padding's edge. `.column` used to match its top padding underneath, which put
    72px of genuine emptiness below the lowest thing on the page — 132px in total against 72px
    above the avatar. Its `padding-bottom` is 24px now, so the total is 84px and ~23px of that is
    clear below the cursor's lowest frame. It cannot go much lower: below ~588px wide the top
    clamp is already at its 24px floor, and that is where the cursor's reserve is thinnest — the
    footer's 60px plus whatever is left here has to cover the ~61px the cursor hangs below its
    line, or the end of the document cuts it off, which is the bug the 60px was added to fix.
    Measured after the change: 23.1px clear at 873px wide, 13.1px at 375px (the footer stacks
    there, so the cursor starts lower), nothing clipped on either route.
- Lightbox uses React Portal to render to `document.body`
- **The lightbox and the colophon's dialog are fetched apart from the page** (`lazyOverlay.tsx`,
  December 2026). Both are drawn with framer-motion, and imported the ordinary way they put it in
  the script every page hydrates with, for two dialogs nobody has opened yet. Callers render
  `<LazyLightbox open={…} />` where `<AnimatePresence>{open && <Lightbox … />}</AnimatePresence>`
  was, and `LightboxHost.tsx` is that pair as one module, so nothing in front of the import names
  framer-motion; `Colophon.tsx` is the trigger and `ColophonDialog.tsx` the dialog and its
  `AnimatePresence`. Measured on the export: the scripts a page's HTML names went from 311 to 271 KB
  gzipped on `/`, 266 to 227 on `/gallery` and 233 to 195 on a case study. Five things:
  - **The lightbox's code follows the page in**: after `load`, at the first idle moment, and on the
    reader's first press or key in case they are quicker. So the bytes are still fetched by nearly
    everyone, just not before the page can be used. Blocking time on an emulated phone at 4x CPU
    went 600 to 538ms on `/` and 185 to 156ms on a case study, medians of five; `/gallery` did not
    move. A reader with `Save-Data` on gets it on their first press only. The colophon waits for a
    pointer or focus on its button.
  - **Not `React.lazy`.** That throws a failed fetch during render, and with no error boundary
    above it React unmounts the page. Here a failed fetch calls the caller's `close`, nothing opens,
    and the next press asks again. Tested by blocking the chunk: the page stays, and the same
    picture opens once the block is lifted.
  - **Once loaded, the overlay's module is rendered whether or not anything is open**, because it
    owns the `AnimatePresence`, which has to outlive its child for the exit to play.
  - **The stylesheet comes with the code and is waited for**: on a press that beat the fetch, with
    every chunk held 700ms, the dialog's first frame was already `position: fixed` at full width.
  - **A thumbnail row's lightbox is keyed by the index it opened at**, where it had no key, so a
    press during another's exit mounts a new one.
- **The lightbox requests a resized image, and used to request the original.** `LightboxImage`
  rendered `src={media.url}` and never imported `cloudflareImageUrl`, so opening one downloaded
  the source file — up to 394 KB of 2560x1440 webp — whatever box it landed in. It now offers a
  `srcSet` across `LIGHTBOX_WIDTHS` with `sizes="calc(100vw - 48px)"`, capped at the media's own
  width so Cloudflare is never asked to upscale. Most of the saving is not the resizing but
  `format=auto` negotiating AVIF: 23-27% at full size, 65-77% once a viewport picks a smaller
  step. `sizes` deliberately errs wide — a height-constrained picture is narrower than the
  viewport and the attribute cannot say so, and guessing low shows as a soft image.
- **A blurred stand-in covers the wait, and a spinner covers a long one.** `.placeholder` is a
  24px-wide copy (under a kilobyte) blown up and blurred, sharpening as it fades once the real
  media has a frame. Four things there are load-bearing:
  - **The real media has no opacity of its own** — only the stand-in animates. That is the safe
    direction: a failure can leave a blur up a moment too long, where hiding the media until
    `load` risks pinning a sharp picture invisible behind a stand-in that never leaves.
  - **`loaded` checks before it subscribes.** The media is usually already cached from the
    thumbnail or gallery row that opened the lightbox, so it can be `complete` before any
    listener is live — and an event that already fired is one you never hear. `error` counts as
    done, so a broken file does not mean a permanent blur.
  - **That check defers through `setTimeout`, not `requestAnimationFrame`.** Animation frames only
    run while the page paints, so in a backgrounded tab the reveal never fires and the reader
    comes back to the stand-in still up.
  - **The blur sits on the image inside a plain clipping span.** `filter` applies to the *result*
    of a clip, so blurring the clipping box feathers the blur back out past the edge that box
    exists to contain — and the clip is needed at all because `.imageWrap` drops its
    `overflow: hidden` for the floating and video treatments. `.placeholder`'s `scale(1.06)` is
    sized against the blur radius, so changing one means revisiting the other.

  Note for anyone verifying this in a preview pane that does not paint: CSS transitions and rAF
  are both driven by the frame clock, so computed styles freeze at their starting values and
  correct code reads as broken. Check the *inline* style, or set `transition: none` first.
- **The lightbox's controls are one cluster at the bottom** — prev, the pager dots, next — in
  `.controls`. Two things about it are deliberate. The steps are anchored to the *viewport* rather
  than to the media: there are also invisible click-halves over the media, and those alone were not
  enough, because for a portrait or square item (704px wide in a 1280px viewport) most of the screen
  is backdrop and clicking backdrop *closes*, leaving no reachable way to step through a tall item.
  And the steps are flex siblings of the dots rather than pinned to the left and right edges, which
  is what keeps them beside the dots at any item count — the dots' width grows with the number of
  items, so an offset from the centre would have to be recomputed to match.
  **The cluster spans the viewport and centres its contents**, rather than being a shrink-to-fit box
  pushed to the middle with `left: 50%` and a counter-translate. Those two are the same thing while
  it fits, and only one of them has a width for the dots to wrap against: a shrink-to-fit box simply
  grew past both viewport edges, symmetrically, so the outermost dots were cut off — at the
  gallery's 30 entries the row is 414px, wider than any phone. Measured before the change at 390px:
  the first dot at x = -12; at 320px, x = -47. Its 24px gutter is `.lightboxImage`'s own horizontal
  padding restated, so the cluster stops where the media does. Three consequences:
  - **It is `pointer-events: none`, with `auto` on the steps and the dots.** The box is now far
    wider than its contents, and without that the full-width band would swallow every press in the
    bottom 48px of the backdrop — a click either side of the arrows would stop dismissing the
    viewer. The dots opt back in because a press on the pager has always landed on them and done
    nothing, and letting it through instead would make pressing the position indicator close the
    viewer.
  - **`min-height: 48px`, not `height`.** A wrapped block has to be able to make the cluster
    taller than one row, and it grows upwards from `bottom: 0`. Three rows still fit inside the
    48px `.lightboxImage` already reserves below the media, so nothing has to be measured: 30
    entries wrap to two rows (22px) at 390px and three (36px) at 320px, both clear of the media.
    A fourth row would reach into it, which takes ~70 items at phone width.
  - **`.dots` is the only shrinkable item** (the steps are `flex: 0 0 auto`), so it gives up
    exactly the overflow: the arrows stay beside it and, at a width where the rows wrap, sit
    against the gutter with the block between them. `justify-content: center` is what centres
    every row including the last partial one, and the cluster's `align-items: center` centres a
    two- or three-row block on the arrows rather than aligning it to either edge.
  The cluster sits at `z-index: 11`, above `.carousel` (10), which matters for the opposite case: on
  a wide image the click-half lands on top of a button and swallows the press, so the step still
  happened but the button never saw its own hover or focus. The halves are `aria-hidden` and out of
  the tab order — the visible pair carries the accessible names, or a screen reader announces
  "Previous media" twice.
  **The steps take `--background-muted`** — the same token the header's segments wear, so
  the two read as one family of raised controls against the `--background-primary` backdrop. They
  hover to `--background-hover` like everything else. `.close` takes the same pair, since it sits
  on the same backdrop, plus the same `--foreground-secondary` → `--foreground-primary` glyph
  move — it used to sit a step lighter at `--foreground-tertiary`, which read as two weights of the
  same control rather than one set. Its bars paint with `currentColor`, so the `color` on the
  button drives both of them and the hover with one declaration. **It is also the steps' 28px box**,
  at `border-radius: 50%`: it was 24px at a 16px radius, and a 4px difference between two controls
  wearing identical tokens on the same backdrop read as a mistake rather than as a hierarchy.
- **The pager's active dot is a full 8px and the rest are 5px**, so the size carries the state
  alongside the opacity — 25 identical marks with one of them slightly darker did not. Three things:
  - **The 8px *box* is constant; only a `transform: scale()` changes.** The dots are a flex row with
    a fixed gap, so animating `width`/`height` would shift every dot after the one that changed, and
    a step changes two of them at once. Verified: the pitch stays 14px in every state. Now that the
    row wraps, that argument is stronger rather than weaker — a size that changed the layout could
    re-flow which dot lands on which row, so a step would reshuffle the whole block.
  - **The inactive opacity went 0.1 → 0.15.** A 5px dot at 10% of the foreground is very nearly not
    there; the shrink and the fade would otherwise compound.
  - Scale and opacity ride one transition, so the dot growing and the dot shrinking are a single
    exchange rather than two effects landing at different times.
- **Every button in the lightbox answers a press by animating its icon, not itself.** `:active` with
  a transition on the icon, rather than a framer gesture: it covers both directions — the glyph eases
  into the pressed state and back out on release — with no state to hold. The button's fill is
  already spent on hover, so the press needed something else to move. The chevrons lean 2px in the
  direction they travel (`.stepPrev` needs its own rule: the 180° mirror is on the `svg` *inside*
  `.stepIcon`, so composing both on one element would mean writing the rotation into every state);
  the close cross and the play badge can only compress, having no direction to lean in.
  Two things are load-bearing: the icon wrappers are `pointer-events: none`, or a span over the
  button's middle swallows the click; and **the close cross is two real spans now, not the button's
  `::before`/`::after`** — pseudo-elements cannot be moved as a unit, since each carries its own
  rotation. They stack in one grid cell under `place-items: center`, so there is no translate for
  those rotations to compose with.
- **Stepping slides the media as well as crossfading it**, `SLIDE_SHIFT_PX` (24) either side of
  centre, off a softer spring than the chrome's 700/50 — which lands in ~150ms, over before 24px of
  travel reads as movement. Three things:
  - **Direction is derived, not remembered.** Each slide gets `relative` = `Math.sign(index -
    currentIndex)`, so the outgoing item leaves the way the incoming one came in and nothing has to
    store which way the reader went.
  - **It is skipped in carousel mode**, where `scrollLeft` decides what is on screen and offsetting
    or fading the neighbours would fight the scroller for the same job. Under
    `prefers-reduced-motion` the crossfade stays — that is what says *which* item is up — and only
    the travel goes.
  - **`.lightboxImage` lost its `visibility: hidden` for `aria-hidden`.** Visibility flips in one
    frame, so the slide being stepped away from vanished instead of leaving, and the step read as
    the media blinking out and a new one arriving over bare backdrop. The neighbours animate to
    `opacity: 0` instead, and `aria-hidden` is what keeps them out of the accessibility tree the way
    visibility did — safe only because everything focusable inside an inactive slide is already
    `tabIndex={-1}`. Bytes are unaffected: `autoPlay`, `preload` and `loading` were always gated on
    `active`, never on visibility.
- **A video in the lightbox shows its position in a bar below the media**, at `top: 100%` on a box
  spanning `.imageWrap` — so it is exactly the media's width and takes no part in the aspect-ratio
  arithmetic that sizes the wrap. `.imageWrap` normally clips (that is what rounds the media's
  corners), so `data-video` lifts the clip and moves the radius onto the media itself, the same
  trade the `floating` treatment makes. `.lightboxImage[data-video]` also grows its bottom padding
  to 88px, and that is what keeps the bar clear of the control cluster: `containerRef` measures
  `.lightboxInner` *inside* that padding, so the media shrinks to fit rather than the bar being
  pushed down into the controls. Only height-constrained media needs it — a 1:1 video reaches the
  bottom padding where a landscape one leaves slack — but reserving it for both keeps the bar the
  same distance from the media either way. Measured at 1400x600, where the media is
  height-constrained: 14px between the bar and the cluster. The playhead is read in a
  `requestAnimationFrame` loop gated on `active` — the carousel keeps the neighbours mounted and
  would otherwise run three loops at once — and on the video actually *moving*, since a paused or
  scrubbed video's position is written by whoever moved it.
- **That bar is the scrubber, and the media itself is the play/pause button.** Both were added
  after the fact; six things about them are load-bearing:
  - **A video gets no click-halves.** An image's `.navigation` pair steps through the set on a
    press anywhere over the picture, and pressing a video means pausing it — the two cannot share
    one surface. `.playToggle` replaces them, covering the same box. Stepping stays reachable from
    the control cluster's arrows and from the arrow keys, neither of which it covers, and the
    backdrop still closes because the toggle only spans the media.
  - **The transport badge is hidden while playing and shown while paused**, the inverse of a
    thumbnail's play badge and for the same reason: the motion is the signal, so a dark disc
    parked mid-picture is only in the way. **Hover does not bring it back** — the whole surface
    is the button, so there is nothing hovering would disambiguate, and a disc appearing the
    moment the mouse crosses the clip is exactly the interruption hiding it was avoiding. Focus
    does, and that is not an inconsistency: a keyboard user gets the ring around the media and
    otherwise nothing saying what pressing it would do. Literal black-and-white, not theme tokens
    — it sits on arbitrary media.
  - **`isPlaying` and `duration` are read off the element, never tracked beside it.** Playback
    stops for reasons this component never asked for — an autoplay refusal, a step to another
    item, a media key — so a flag set wherever `pause()` happens to be called goes stale, and it
    is the button's accessible name. Both are read once up front *and* subscribed to, the same
    check-before-you-subscribe shape as `loaded`: duration does not exist at mount and may land
    before a listener is live.
  - **The scrubber is a real `role="slider"`, which collides with the dialog's arrow keys.** The
    lightbox listens for ArrowLeft/Right on `window` to step through items; a focused slider owns
    those keys for seeking. The element is beneath `window` in the bubble path, so its handler's
    `stopPropagation` is what stops one press doing both. Verified: ArrowRight on the slider moves
    the playhead 5s and leaves the pager dot alone; on `body` it still steps items.
  - **The hit band is 24px around a 5px bar, and exactly as wide.** A 5px drag target is a 5px
    drag target. `ratioFromPointer` measures against the band, not the bar, which is only correct
    because the two share a width — horizontal padding on `.scrubber` would silently skew every
    press. Pointer capture is what lets a drag survive leaving the band, which at this height is
    most drags. `touch-action: none` is required: the carousel scrolls horizontally on an
    ancestor, and a scrub is a horizontal drag.
  - **Everything transport-related is `tabIndex={active ? 0 : -1}`.** In carousel mode every slide
    is laid out at once and the dialog's Tab trap enumerates the whole portal, so without it
    tabbing walked through the controls of items that were not on screen.
- **`display` and `active` are two different questions, and `LightboxImage` takes both.** `display`
  is layout — in carousel mode (`data-mobile`) every slide has to be laid out and painted, because
  scrolling between them is how you navigate. `active` is "this is the slide on screen", and it is
  what gates everything that costs bytes: `autoPlay`, `preload`, `loading`, the rAF playhead loop,
  the spinner. It also gates the window-level Space listener, so exactly one of the mounted slides
  answers a keypress rather than all of them at once. They were one flag, and the flag was `isVisible || isMobileNow` — so on any
  touch-capable device (`'ontouchstart' in window`, which a touchscreen laptop satisfies as much as
  a phone) opening the lightbox marked *every* entry active: every video autoplaying at
  `preload="auto"`, every image `eager` at full viewport width, for the one item that was tapped.
- **Playback is driven imperatively, because `autoPlay`/`preload` are read once at mount.** Nothing
  in the file called `pause()`, so a video that had started kept streaming for as long as the
  lightbox stayed open, whichever item had since been stepped to — and the neighbours are
  deliberately kept mounted, so off-screen is the normal state for most of them. `play()` rejects
  routinely (AbortError from a pause landing mid-play, or an autoplay refusal) and the rejection is
  swallowed: the stand-in is still on screen either way.
- **In carousel mode `scrollLeft` is what shows an item, so stepping has to write it.** `next()`
  and `prev()` only moved `currentIndex`, which on a touch-capable device with a keyboard meant
  ArrowRight advanced the pager dot while the media stayed put and the dots then named an item that
  was not on screen. An effect assigns `scrollLeft` from `currentIndex` — *instantly*, not
  smoothly, because `handleScroll` derives the index back out of `scrollLeft` and a smooth scroll
  would feed a run of intermediate indices back in for the effect to chase.
- **The step buttons are gated on `hover: hover`, not on touch capability.** Those come apart on a
  touchscreen laptop, which has both, and the touch test was removing the only visible way to step
  through the carousel while a keyboard sat right there. A phone still hides them — `hover: none`,
  and there the swipe is the control.
- **`aria-modal` is a promise, so Tab is trapped.** The key handler cycles focus within the portal
  root; without it one Tab off the close button walked into the page behind the backdrop, where
  Enter on a thumbnail opened a *second* lightbox over the first.
- **The scroll lock is reference-counted at module scope, and it lives in `useScrollLock.ts`
  rather than here.** Each instance used to save the inline values it found and restore them on
  unmount, which is right for one lightbox and destructive for two: the second captures the
  *locked* values, and whichever unmounts last writes `overflow: hidden` and the gutter padding
  back onto the document — an unscrollable page with nothing open and no recovery but a reload.

  **That counter is module state, which is what makes the hook mandatory rather than tidy.** A
  second copy of the file gets a second counter and a second saved snapshot, and the bug above
  comes straight back — silently, and only for a reader who has opened both overlays in one
  session. There are two callers now, this and the footer's colophon (the old tab bar's message
  dialog was a third, and went with it); a third must import it.
  Verified after the extraction: opening and closing the colophon, then a lightbox, leaves
  `document.body.style.overflow` empty and `overflow-x` still computing to `clip` from
  `globals.css` (an inline `unset` overriding that is the *other* trap the hook documents).
- **Opening the lightbox reserves the scrollbar's width as `padding-right` on `<html>`.** Locking
  the scroll takes the scrollbar away, which widens the viewport by its width and slides the
  centred content column sideways by half of that — 7.5px at a 15px scrollbar — then back again on
  close, which was the visible snap as the scrollbar returned. Putting the same width back as
  padding on the element that lost it keeps every box where it was, so nothing reflows in either
  direction. `scrollbar-gutter: stable` is the declarative version and does not work here: the
  gutter is dropped the moment `overflow` becomes `hidden` (measured — `clientWidth` still jumps
  the full 15px), so it has to be measured and restored by hand. It measures 0 with overlay
  scrollbars, which is right — nothing was taken away, so nothing is added.
- `Attachments.tsx` references Cloudflare Image Resizing via `/cdn-cgi/image/...` paths in `getThumbnailUrl()`

### Styling

- **CSS Modules** for component-scoped styles (`.module.css` files)
- **CSS custom properties** in `globals.css` for theming (light/dark via `prefers-color-scheme`)
- Font: **Switzer**, self-hosted through `next/font/local` from `app/fonts/Switzer-Variable.woff2`
  (one 42 KB variable file, 100-900), with `--default-font` in `globals.css` pointing at the
  `--font-switzer` variable it emits. Both faces are declared in `app/lib/font.ts` rather than
  beside their callers, because `localFont()` does not dedupe: calling it twice emits a second
  `@font-face` and a second stylesheet `<link>` on every page.
- Second face: **Bellina Slant Condensed**, `app/fonts/Bellina-Numbers.woff2`, which is the
  section ordinal's, and **the ordinal renders only on a case study.** Know what that costs, because it is not nothing: `lib/font.ts` still calls
  `localFont()` for it at module scope and that module is imported by the layout for Switzer, so
  the build still emits the woff2 and still generates a `@font-face` and a variable class in the
  shared CSS chunk. Verified in the export (before case studies landed): `Bellina_Numbers.p.*.woff2` is
  emitted and `--font-bellina` appears in the CSS whether or not anything applies the class.

  It is 1,688 bytes — the source is already a numbers-only cut, and
  `pyftsubset --unicodes=U+0030-0039` with hinting and layout features dropped loses nothing:
  `GPOS` and `GSUB` are both present but carry zero lookups and zero features, so there was never
  any kerning between these digits. **Unlike Switzer it is committed**, since a hand-made subset
  has no upstream for `scripts/fetch-font.mjs` to pull it from — which is why `.gitignore` now
  names `Switzer-Variable.woff2` instead of globbing `app/fonts/*.woff2`. That glob read as a
  policy about the directory when it was only ever a fact about one file's licence, and it
  silently swallowed the next font added beside it: a build that then fails only off a clean
  clone, since the file is present on the machine that added it.
- Third face, and the reason for the scare quotes: **The Prestige Signature is not shipped as a
  font at all.** See **The signature** below — it is traced to SVG paths at author time, so there
  is no `@font-face`, no woff2, and nothing in `app/fonts/` for it.
- Fourth face: **Caveat SemiBold**, a 40 KB subset committed with its OFL licence, for the case
  study's handwritten insertion marks alone. Its `@font-face` lives in `Insertion.module.css`, not
  `lib/font.ts`, so it is never preloaded and the file downloads only on a page that draws an
  insertion — see **Insertion marks**.
- **The type is 15px and the column 600px**, and they moved together from 14 and 540 so the
  measure grew with the type. `--column-width` is the one CSS home for the column (`.column` and
  the 404 read it), and `COLUMN_WIDTH` in `lib/column.ts` restates it for the two components that
  size a Cloudflare request from it — the gallery rows and a case study's prose images — because a URL
  cannot read a custom property. Change both or neither.
- No UI component library — all custom components
- **Every paragraph of running prose is `text-wrap: pretty`**, declared once on `p` in
  `globals.css` rather than per surface — `RichText` emits classless `<p>`s, so the element is the
  only handle that covers About and a case study's whole body at once. A gallery `.caption` carries it by
  hand, being a `<div>` only because it renders as plain text. Titles, the byline and the gallery's
  metadata line are deliberately left out: they are labels, not paragraphs. Measured both ways:
  it does real work (4–5 CV paragraphs end on a longer last line at 917px/480px) and it costs no
  height — every paragraph, list item, section and header measures identically with the rule and
  with it neutralised, at 917/600/480/375px on both routes, with no paragraph changing line count.

#### The palette

**Seven colour tokens, and adding an eighth should feel expensive.** The set was 19 names carrying
duplicate and near-duplicate values — `#ffffff` alone answered to four of them — and the audit
that cut it is worth knowing about before adding anything back. The conversation paid that price
once, for an orange in three jobs (`--accent`, `--accent-ink`, `--on-accent`, the second table
below), and added one ink for the lifted edge.

| Token | Light | Dark | What it is |
|---|---|---|---|
| `--background-primary` | `#fff` | `#191b1f` | The page, on both routes |
| `--background-muted` | `#f3f4f6` | `#2b2e34` | Every surface on it: pills at rest, the gallery frame, the thumbnail mat, the avatar well, the scrollbar and scrubber tracks, the lightbox controls |
| `--foreground-primary` | `#111827` | `#e9ebef` | The name, section titles, a hovered icon — and the selected segment's thumb |
| `--foreground-secondary` | `#4b5563` | `#b4bac4` | Most running text and iconography |
| `--foreground-tertiary` | `#70757f` | `#868d99` | Dates, quiet text, the scrollbar thumb |
| `--blue` | `#0788f5` | — | Links and every focus ring |
| `--green` | `#10a530` | — | The copied check (the contact card, the chat's address tile) and the availability dot |
| `--backdrop` | `rgb(0 0 0 / .3)` | `rgb(0 0 0 / .5)` | The veil behind the footer's colophon |

The conversation's orange is theme-independent, like the Figma cursor it came from, and each is
declared as a hex first and an `oklch()` second, the hex being the same colour for an engine
without `oklch()`:

| Token | Value | What it is |
|---|---|---|
| `--accent` | `#ca3500` | A fill: the reader's bubbles, the send button, the footer's Figma cursor |
| `--accent-ink` | `#f54900` | Orange as text on the page |
| `--on-accent` | `#fff7ed` | The light ink set on that fill |
| `--edge-ink` | `rgb(2 6 23 / .08)`, white at 10% in dark | The lifted edge: a 1px outline outside a raised thing (the header's capsule, the contact card, the chat input, the gallery's pictures, the conversation's prints), translucent so the shadow under it shows through |

`--edge-ink` is the one tinted alpha, against the rule below, because it is the shadow's own ink:
it reads as the shadow beginning, which a neutral black would not. Two motion tokens sit beside
these, `--ease-spring` (a spring's small overshoot, for movement only) and `--press-scale`.

Plus two values derived from `--overlay-ink` (`#000` light, `#fff` dark), which is not a palette
colour so much as the direction "away from the ground":

| Derived | Value | What it is |
|---|---|---|
| `--border` | the overlay ink at `--overlay-strength` | Every hairline |
| `--background-hover` | `--background-muted` with the same overlay laid over it | Every hover: the header's and the footer's pills, the lightbox steppers and close, the dark theme's thumbnail rim |

`--overlay-strength` is **6% in light and 8% in dark**, and the asymmetry is the point: black over a
near-white surface bites harder than white over a near-black one, so matching the numbers makes
light heavy-handed and dark absent. It is a number, which is the one thing `light-dark()` cannot
carry, so it is one of the two values that still need the `[data-theme]` rules;
`--section-title-tint-strength`, the tint on a case study's demo button, is the other. Resolved: `#f3f4f6 → #e4e5e7` in light,
`#2b2e34 → #3c3f44` in dark.

**The thumbnail mat does not change on hover.** It holds `--background-muted` throughout: the mat
sits *behind* the print, so darkening it moved a colour the pointer is not pointing at, and against
a photo with any transparency it read as the image changing rather than the frame lifting. The lift
and its shadow are the hover in light; the rim is, in dark.

**The light tertiary was darkened in December 2026, from `#9499a3` to `#70757f`.** It sets 12px
text (a gallery row's date and tags, a message's time, the footer's "Last updated") and was 2.86:1
on the page. The new value is the same hue and chroma at a lower OKLab lightness (0.682 to 0.562),
the lightest step that clears 4.5:1 on white with a margin: 4.63:1 on the page, 4.20:1 on
`--background-muted`, so a time inside one of my bubbles is still under 4.5. It sits about as far
from secondary (ΔE 0.116) as the dark ramp's tertiary already did from its own (0.146). Dark is
unchanged at 5.16:1 on the page and 4.07:1 on muted. The fills that take the token moved with it:
the typing dots, a case study group's advance bar and the scrollbar thumb. axe reports no contrast
failure on any route in either theme, where the gallery alone had 83.

Five rules that keep it at seven:

- **Every themed value is one `light-dark()`, and there is no `prefers-color-scheme` block left
  in the codebase.** The pair sits on one line, so a value cannot be updated in light and
  forgotten in dark, and switching theme becomes a matter of setting `color-scheme` — which is
  all `:root[data-theme]` does. Each token declares its light value first as a bare fallback, the
  same shape as the `overflow-x: clip` and `.fade` fallbacks. Note that Lightning CSS *polyfills*
  `light-dark()` into a pair of toggle variables; it emits flips for `prefers-color-scheme` **and**
  for any rule that sets `color-scheme`, which is why the switch drives it correctly. Verified in
  the built CSS rather than assumed.
- **Solid colours are tinted, alpha overlays are neutral.** The ramp carries a slight blue bias so
  it reads as chosen against the `#f3f4f6` wash, but `--border` and `--dot-color` are pure
  black or white. A tinted alpha over arbitrary media casts a colour on it; a neutral one only
  darkens or lightens.
- **A colour that follows the ground is not a token.** The selected pill's fill and label, the
  unselected pill, and the thumbnail's rim were all tokens with their own dark entries; each now
  resolves through `--background-primary` / `--foreground-primary` / `--background-muted` /
  `--background-hover`.
- **Judge closeness perceptually, not by contrast ratio.** A ratio knows nothing about hue. Rank candidates by OKLab ΔE and use contrast only
  between two neutrals, where it is the better measure at the dark end.
- **A rule drawn on text derives from the text.** Prose link underlines are
  `color-mix(in srgb, currentColor 22%, transparent)` rather than a grey. The fixed pair they
  replaced was ~11% of the text in light and ~21% in dark, so no single value could have matched
  both — and the light half was too faint to read as an underline.

**Both routes now sit on the same ground.** The gallery used to swap `--background-primary` and
`--background-muted` on `body:has([data-page="gallery"])`; that swap is gone, along with the
`--ground-*` plumbing it needed and the wrapper div that carried the attribute.

**The theme switch (`ThemeSwitch.tsx`) is a working tool, not a site feature.** It writes
`data-theme` onto `<html>` and nothing else — every themed value resolves through `color-scheme`,
so one attribute repaints the site. Four things about it:

- It renders only off the production branch, via `NEXT_PUBLIC_THEME_SWITCH` in `next.config.ts`.
  A `CF_PAGES_BRANCH=main` export contains no markup, no script tag and no `data-theme` — measured.
  It does **not** keep the component out of the client bundle: the layout's `import` is static and
  Next registers every client component in its manifest regardless of which branch renders it.
- An inline script in `<head>` applies the stored theme before first paint. It has to be inline
  and blocking; anything deferred to React runs after the browser has painted, which is the flash.
  **That is also a hydration mismatch, and `<html>` carries `suppressHydrationWarning` because of
  it.** The script writes `data-theme` before React hydrates, while the server sent no such
  attribute and the render produces none — deliberately, since the value lives in the visitor's
  `localStorage` and does not exist on the server. So React reported the DOM as wrong about
  something no change to the render could satisfy. The prop is gated on the same flag as the
  script rather than set unconditionally: production emits no script, nothing mutates that
  element, and a real `<html>` mismatch there should still be reported. It covers one element's
  own attributes and text, never its subtree. Verified: `<html lang="en">` is byte-identical in
  both builds, and the prop reaches the production payload only as `"suppressHydrationWarning":
  false` — data, not an attribute.
- The stored mode is read with `useSyncExternalStore`, not copied into state from an effect —
  `localStorage` is the store, and `set-state-in-effect` is an error in this repo's lint config.
- "System" removes the attribute rather than setting `data-theme="system"`, since `:root`'s
  `color-scheme: light dark` already means exactly that.

Shadows are the remaining gap, with one exception: `--float-shadow` in `globals.css` is the
shadow under the two things that float over the conversation, the header's capsule and the chat
input. Four layers, each twice the last's reach, the outer two pulled in by a negative spread so it
falls below the thing rather than ringing it; tinted with the edge ink's hue in light and black in
dark, where it is about half the strength it was first written at (0.12 to 0.26, from 0.25 to 0.5),
which pooled into a black band under the capsule. The rest are still hardcoded per component. The media scrims (`rgba(0,0,0,.55)` play badge, spinner, progress
scrim) are deliberately literal — they sit on arbitrary screenshots and video frames and cannot
borrow the page's foreground and stay legible.

### Key Dependencies

- `framer-motion` — the lightbox's and the colophon's animations, and only theirs: it is in no
  page's initial script (see `lazyOverlay.tsx`). Importing it from a component that renders with
  the page puts it back
- `react-markdown` — the About, case studies and the conversation's messages, on the server only:
  it is in no page's script. A client component that imports it puts it back (33 KB gzipped)
- `react-scrollbooster` — Horizontal gallery scrolling on desktop
- `opentype.js` (dev only) — read by `scripts/gen-signature.mjs` and by nothing else. The site
  does not import it, and no lifecycle hook runs that script, so it never reaches a
  bundle and a build with it uninstalled would still succeed.

### Readable without JavaScript

**The page never needed JavaScript to be read**: measured with curl on 2026-12-02, the whole CV
is in the HTML the server sends, because client components are prerendered like the rest — all
of it but the email address, which Cloudflare rewrites at the edge (below).
What a reader of that HTML could not get is what the *layout* says, and three additions say it in
words. None draws anything — verified by diffing the export's markup against the unchanged build:
the only new elements are a `<link>` in `<head>` and a `display: none` script.

- **A schema.org Person block on `/`**, rendered by `(site)/page.tsx` — a server component, so it
  is in the HTML, and the page rather than the layout, so `/gallery` does not get it. `description`
  is the About's first sentence, `jobTitle` the byline, `image` the header's photo, `homeLocation`
  the footer's place and `sameAs` the contact row's profiles; see `lib/agentReadable.ts`, which
  also explains why everything there is derived from `cv.json`, and why `worksFor` and
  `knowsAbout` are left out (the content has no current employer and no list of disciplines).
- **A schema.org Article block on each case study**, rendered by `(study)/[slug]/page.tsx`: the
  title, the description, the author and the social card. No dates, since the content records
  none for a study.
- **`/llms.txt`**, everything the site says, in its own words: the old CV page's whole record and
  the home page's conversation together. It is a route handler because neither alternative ships:
  a file in `public/` is a second copy of the CV, and anything `npm run build` writes afterwards
  never runs on Cloudflare (see the build-command note above). `llms.txt` is therefore a reserved
  slug in `contentLoader.ts`. Since December 2026 it holds: the About, availability and location,
  the "Worked with" companies, the pages and the CV's PDF, the conversation as a transcript
  (each message's time, its recommendations quoted whole, its pictures listed by their alt text
  and linked), the case study with its demo, and every CV section with every item's description,
  which the CV page hid behind Details and the home page shows only for the entries it mentions.
  A message about a CV entry carries the entry's dates and leaves its bullets to that entry's
  section, so they are said once. The alt text is read from `conversation.md` again
  (`readConversationFile`, `markdownImages`), reference by reference: the page's payload carries
  one alt per file, for the thumbnails and the lightbox.
- **`<link rel="me">` to the portfolios.here entry**, in `(site)/layout.tsx`'s `<head>`, from
  `PORTFOLIOS_HERE_URL` in `lib/site.ts`.

Three things found while doing it:

- **The name's visible text is the header's.** The page's heading is the signature, on `/` and
  `/gallery`, a drawing that reaches a text-only reader through its `aria-label`; the header's
  capsule sets the name as real text beside it, in a `<div>`. No hidden copy was added
  for agents, which is exactly what one is right to distrust; the name also reaches them through
  `<title>` and the Person block.
- **Cloudflare's Email Address Obfuscation hides the address from these readers.** The live HTML
  carries `[email protected]` and a decode script injected at the edge, so the address in the
  contact row is legible only to a reader that runs JavaScript. It is a zone setting, not
  something in this repo. `/llms.txt` is unaffected — the feature never rewrites a response that
  is not `text/html` — and so is the Person block, since it skips `<script>`.
- **robots.txt blocks none of OAI-SearchBot, ChatGPT-User, Claude-User or PerplexityBot.** On
  2026-12-02 it was exactly this file's three lines, with no Cloudflare-managed block above them,
  and a request sent with each of those user-agent strings got the home page with a 200 — which
  shows no user-agent rule in the way, though not how Cloudflare treats the verified bots.

### Deployment

Static export (`out/`) deployed to Cloudflare Pages. Cache headers and baseline security headers are
configured in `public/_headers`. Images are unoptimized by Next.js (Cloudflare handles optimization
via CDN).

**The `/*` block carries two headers added in December 2026, and one of them is not enforced yet.**

- **`Strict-Transport-Security: max-age=15552000`**, six months, for the host that answered. No
  `includeSubDomains`, which would bind every name under the domain to a line in this file, and no
  `preload`, which is a registration with browser vendors that takes months to undo. The live site
  sent no such header before, so there is no second one from the zone to collide with.
- **`Content-Security-Policy-Report-Only`**, the policy the site would hold itself to. In this mode
  it blocks nothing and names no reporting endpoint, so a violation is a "[Report Only]" line in
  the browser's console. Enforcing it is renaming the header, after a pass over the live site shows
  no such line: every page, a lightbox, the colophon, and the message form through to sent.
  - **It allows inline scripts and styles, and has to.** Next writes the page's data as inline
    scripts, and a static export has no per-request nonce; hashes would need a step after the
    build, which a deploy does not run (see the build-command note above). So it does not stop an
    injected inline script. What it does is limit where a script file, a frame, a font or a
    connection may come from, and close `base-uri`, `form-action` and `object-src`.
  - **Two outside hosts**: `stats.haythem.cv` (Umami's script and its `/api/send`) and
    `challenges.cloudflare.com` (Turnstile's script and iframe). Cloudflare's email-decode script
    and image resizing are under `/cdn-cgi/` on the site's own origin. A new third party needs a
    source here, or it works today and breaks the day the policy is enforced.
  - **Tested enforced, locally**: the same policy sent as a real `Content-Security-Policy` on the
    export, through every route, the lightbox from each caller, the colophon, the contact card, a
    client navigation and the chat input's focus, with no violation. That run could not reach
    Turnstile or Umami, so what their scripts do once loaded is the part only the host can show.

**`_headers` has no rule for HTML.** It had `/*.html` at an hour, which never matched a response:
Pages serves every page at its clean URL and redirects the `.html` form to it. A page arrives with
Pages' own `max-age=0, must-revalidate`, measured at the host.

`_headers` matches the pool at `/media/*`. The rule it replaced matched `/content/*`, a path that
stopped existing when `content/` moved out of `public/` to keep the JSON off the CDN — so the whole
media pool had been served uncached, silently, since that migration. Extension rules are the
backstop and `.webm` was missing from them, which is the pattern to watch: a new media type needs
adding in both places or it inherits no cache policy at all.

**Only the production branch is indexed, and until this existed none of that was true.** Verified
live rather than reasoned about: `dev.haythem.cv/robots.txt` ended in `User-Agent: * / Allow: /`
with a `Sitemap:` line pointing at production, `curl -I` returned no `X-Robots-Tag`, and `/` carried
no robots meta — so the whole preview was crawlable and indexable, and its `sitemap.xml` handed any
crawler that read it the *real* site's two URLs (because `SITE_URL` is hardcoded). Cloudflare's
injected Managed Content block above our directives bars a handful of AI crawlers — `GPTBot`,
`ClaudeBot`, `CCBot`, `Google-Extended` — and not `Googlebot`, so it was never doing this job.

`NEXT_PUBLIC_IS_PRODUCTION` in `next.config.ts` feeds `IS_PRODUCTION_DEPLOY` in `lib/site.ts`, and
three things read it. Five things about the arrangement:

- **`robots.txt` still says `Allow: /` on every branch, and that is the deliberate, load-bearing
  half.** `Disallow: /` is the obvious move for a preview host and the wrong one: a path a crawler
  is forbidden to fetch is a path whose `noindex` it can never read, so anything already listed
  keeps its stale entry indefinitely. Serving `noindex` on a *crawlable* page is the documented
  removal path. What does change per branch is the `Sitemap:` line, which is omitted — a preview
  has no sitemap worth submitting, and the one it would advertise is production's.
- **The `robots` meta tag is declared once per root layout**, because metadata is inherited
  *per field*: `/` and `/gallery` override `alternates` and `openGraph` without touching it, so
  both pick it up from `(site)/layout.tsx`, and every case study picks it up from
  `(study)/layout.tsx`. Nothing is inherited across root layouts, so the study shell restates it,
  along with the favicons; before the merge that brought this rule in, the dev deploy's case
  studies would have been the one indexable page on the host. `global-not-found.tsx` still declares none — Next injects `noindex` into that
  route itself, and a second competing tag is the bug its own comment records. Measured on a dev
  export: one tag on `/`, one on `/gallery`, exactly one on `404.html`.
- **`X-Robots-Tag: noindex, nofollow` is declared per hostname in `public/_headers`**, and it is
  not a duplicate of the meta tag — it reaches what a meta tag cannot. `sitemap.xml` and every file
  in the pool are indexable URLs with nowhere to put a `<meta>`. `_headers` matches absolute URLs
  by hostname (ignoring port and protocol), and every matching rule's headers apply cumulatively,
  so the three hostname blocks coexist with the `/*` block below them.

  **This replaced a build-time injection, and the way that failed is the more useful half of the
  story.** It was written into `out/_headers` by `scripts/clean-export.mjs`, gated on
  `IS_PRODUCTION_DEPLOY`, verified in the local export — and it never reached a single deploy,
  because Cloudflare's build command is `npx next build` and no npm lifecycle script runs there.
  It was caught by checking the live host afterwards and finding four of the `/*` block's five
  headers arriving; the build log settled it, showing none of the script's output and
  `Parsed 10 valid header rules`. **Verify a header at the host, not in `out/`.**

  Stated by hostname it is also strictly better than the version it replaced: a branch gate could
  only ever cover `dev.haythem.cv`, where `:project.pages.dev` and `:version.:project.pages.dev`
  cover `readcv.pages.dev` and every per-deployment preview URL as well.
- **`haythem.cv` and `www.haythem.cv` are deliberately not in those rules.** The apex is the site.
  The `www` alias serves the same build and is kept out of the index by its canonical pointing at
  the apex — measured, both it and `readcv.pages.dev` already carry that canonical. A canonical is
  the right tool for a duplicate; noindex is the right tool for a host that should not be in search
  at all.
- **A dev page's canonical still points at production**, which is the one thing that was already
  right — `SITE_URL` is hardcoded, so a crawler that reaches a preview is told where the real page
  is. That is why it stays hardcoded rather than becoming per-branch.

**Analytics is a self-hosted Umami at `stats.haythem.cv`, gated on the same constant**
(`app/Analytics.tsx`). It replaced Simple Analytics. It is a component rather than the tag written
inline for `ThemeScript`'s reason: `global-not-found.tsx` bypasses the layout and has to emit the
same thing, and a 404 is arguably the page most worth counting. Eight things worth knowing:

- **The host must be public and HTTPS, and nothing fails loudly when it is not.** The tracker posts
  to `/api/send` on whatever origin its own `src` names. On this HTTPS site an `http://` src is
  blocked as mixed content before any request, and a tailnet-only `*.ts.net` name is NXDOMAIN on
  public DNS. That was the first address tried, which is how this is known. Either way every page
  renders normally and nothing is counted.
- **`defer`, as Umami ships it, rendered inside `<head>` by each caller.** React 19 only hoists and
  dedupes `async` scripts, so the layouts place it there themselves, once each. Verified in the
  export: exactly one tag per page, in `<head>`.
- **`data-domains` replaces a rule Simple Analytics had built in.** A local build on `main` passes
  the branch gate. Simple Analytics ignored `localhost`, and Umami does not, so the tracker is
  limited to `haythem.cv` and `www.haythem.cv`. Verified by serving the production export on
  localhost: the script loads, `window.umami` is defined, and no `/api/send` request is made.
- **Dev traffic is the author's own**, so counting it would corrupt the numbers rather than add to
  them, which is why this is branch-gated and not merely domain-limited.
- **No `data-do-not-track`, so DNT visitors are counted**, the choice Simple Analytics'
  `data-collect-dnt="true"` made. The argument is that a page view collects the same nothing either
  way. Add the attribute to exclude them.
- **Umami's `recorder.js` is deliberately not loaded**, and it is the line between needing no
  banner and needing one. It is rrweb session replay plus heatmaps: a replay is the page's DOM as
  the visitor saw it. The CNIL's self-evaluation tool for its audience-measurement exemption
  requires session-replay features to be switched off, and its February 2026 draft recommendation
  says replay always needs prior consent. Under GDPR Art. 3(2)(b) that applies to EU visitors
  wherever the site is run from. It is also 57 KB gzipped against the counter's 2.3 KB, downloaded
  by every visitor before sampling decides whether to record them. Adding it means adding a consent
  step first.
- **A visit's length is its last event minus its first, so the site has to send a last one.** Umami
  has no clock, and a reader of one page who pressed nothing tracked was recorded at 0s. `LeaveEvent.tsx`,
  rendered by `Analytics`, sends `Page left` as the page is hidden, after ten seconds on screen since
  the last one. The ten seconds are there for the bounce rate: recent Umami (read in 3.6's source) does
  not count a visit with any custom event as a bounce, so an event on every exit would take it to zero.
  A visit under ten seconds therefore still reads 0s. The length is wall time, so it includes time
  spent in another tab between two events.
- **Events say that something happened, never what was written.** Clicks that need no state are
  counted with Umami's own `data-umami-event` attributes and no script — the CV download, a
  profile, a link card, a tag link, a case study from the chat, the copied address, the hero's
  carousel. The few that depend on what the page was doing go through `track()` in `app/lib/analytics.ts`: a thread opened (not
  closed), a recommendation opened, a message sent or failed, the contact card opened. `track()` swallows errors, and does
  nothing wherever the tracker is not loaded, which is everywhere but production.

**Every pool URL therefore carries a `?v=<hash>` content hash, built in `assetUrl()`** — the one
place a `/media/` URL is constructed, so item media, posters, item icons, dark variants and the
profile photo all get it from one line. A year of `immutable` means the filename *is* the cache
key and nothing ever re-checks it, so re-cutting a clip in place published new bytes at a URL every
cache had promised not to look at again. Observed exactly that on `dev.haythem.cv` after the Design
Ruler re-cut: `Cf-Cache-Status: HIT`, `Age: 67532`, serving the previous encode and the previous
posters — whose cached sizes matched the pre-commit bytes to the byte — while the origin had the new
files all along. It is the mechanism `app/opengraph-image.png` already gets free from Next's file
convention, which is why the fix was to copy that rather than to shorten the cache policy. Five
things about it:

- **The hash is derived from the bytes, never authored.** A number written into `media.json` by hand
  can disagree with the file it describes, which is the whole failure being fixed.
- **Not the mtime.** Git does not preserve mtimes, so every fresh clone and every CI checkout would
  invent new URLs and discard a warm cache for bytes that never changed. A content hash is stable
  across checkouts by construction.
- **`/cdn-cgi/image/<options>/<source>` tolerates a query on its source**, which the whole design
  rests on — every image is wrapped by `cloudflareImageUrl`, so a transform that rejected `?v=`
  would 404 all of the site's imagery, and that endpoint exists only on Cloudflare's edge where
  neither a local build nor `npm run check:cdn` would see it. Verified against production rather
  than assumed: 200 with byte-identical output beside the unversioned request, correct pixel
  dimensions back, and a different hash reported `MISS` — which is the busting itself, confirmed.
- **A srcset entry survives it.** Those URLs already contain commas from the transform options, and
  srcset is comma-separated; checked in the browser that a versioned candidate is still parsed whole
  rather than split, and that `currentSrc` comes back as one intact URL.
- **The already-poisoned entries need no purge.** The stale objects are cached under the
  *unversioned* key, and the site now asks for a different one, so the first request misses and
  fetches from origin. Purging is still the way to fix a URL that is already wrong in the wild;
  this is what stops the next re-cut needing one.

Reading the pool to hash it costs ~0.15s for 34 MB across 84 files, memoised per file per build
process — which is the only reason deriving it at build time is affordable at all.

**The font is self-hosted through `next/font/local`, and it used to come from Fontshare.** That
arrangement put a strictly serial chain in front of the first paint: DNS and TLS to
`api.fontshare.com`, a render-blocking stylesheet, and only then the woff2 — from a *second*
origin, `cdn.fontshare.com`, whose URL is not known until that CSS has arrived. Two `preconnect`s
overlapped the handshakes and that was the ceiling; the chain itself is what self-hosting removes.
The file now ships under `/_next/static/media/` with a content hash in its name, which
`public/_headers` already caches `immutable` for a year, and Next emits a `<link rel="preload">`
for it. Measured on the export: zero third-party hosts requested.

**`adjustFontFallback` is off, and that is the opposite of the obvious setting.** Because
`line-height` is an explicit 1.6, line *boxes* never move with the font — so the only shift this
page can suffer is a change in advance width rewrapping a paragraph and pushing everything below
it down one 22.4px line. Left on, Next synthesises an Arial-backed fallback at
`size-adjust: 101.38%`, derived from the OS/2 `xAvgCharWidth` ratio: an average over a fixed
character set rather than over real text. Against this page's own prose the ideal is 99.98% at the
font's default weight and **99.38% at the 350 the body copy is actually set in**, so the applied
value overshoots ~2%. Swapping through it moved 551 elements and grew the document 22px —
*worse* than no adjustment at all. Plain Arial moves **one** element by 1.2px and does not change
the document's height; test faces at 99.38% and 99.7% measured identically to it, so no constant is
carried. Nothing is given up where Arial is absent, since the synthesised face is itself
`src: local(Arial)` and fails there the same way.

The lesson generalises past this font: **a derived metric-match is a guess about the text, and this
site's off-grid weights are exactly where that guess misses.** Re-measure it rather than trusting
it if `--weight-base` changes.

**The woff2 is fetched at build time and is not in git**, which is a licensing constraint rather
than a size one. The ITF Free Font License permits — and recommends — self-hosting and serving the
file from your own origin, so the deployed site is unaffected by any of this. What §02 forbids is
making the Font Software available through a "repository" or "publicly accessible servers", and a
public repo with the binary committed is exactly that. `scripts/fetch-font.mjs` therefore pulls it
per checkout, and `.gitignore` covers `app/fonts/*.woff2`; `LICENSE.txt` and `README.md` beside it
stay committed, since a licence document is not the Font Software.

Four things about that script are deliberate:

- **The woff2's URL is read out of the Fontshare stylesheet, never hardcoded.** That hashed CDN
  path is Fontshare's to rotate, and a pinned one would break on the day it does — silently, if
  the failure were tolerated.
- **The bytes are pinned by SHA-256**, so an upstream re-cut fails loudly instead of shipping
  different metrics. That matters more here than it looks: `adjustFontFallback` is off *because*
  the fallback was measured against these exact bytes, so a changed file is a reason to re-measure
  rather than to carry on.
- **A matching local file short-circuits before any network call**, which is what keeps offline
  development working after the first install.
- **`postinstall` passes `--optional` and the build hooks do not.** A transient network blip
  should not fail `npm install`, but it must fail a build — a site built without the font is not
  a site worth deploying. Verified by running both against a deliberately wrong pin: strict exits
  1, optional warns and exits 0.

The trade is that a Fontshare outage can now fail a deploy. That is strictly the better place for
the dependency than where it used to be, which was in front of every visitor's first paint.

`app/lib/cloudflareImage.ts` builds Cloudflare Image Resizing URLs (`/cdn-cgi/image/...`) for
both `Attachments.tsx` and `Gallery.tsx`. That endpoint only exists on Cloudflare's edge, so it
is applied in production builds only — in development the original URL is used, otherwise every
image 404s. `npm run check:cdn` asserts both directions of that gate; nothing else catches a
break, since `npm run build` succeeds either way.

Two things there are easy to get wrong:

- **SVG skips the transform entirely.** It is vector, so there are no pixels to save and
  `format=auto` would rasterise a logo — strictly worse. Cloudflare also does not treat SVG as a
  resizable input, so wrapping one risks a 404 that `npm run check:cdn` cannot catch: that script
  counts variant URLs, it never fetches them.
- **Request the real displayed box, not a square.** Cloudflare's default `fit=scale-down` fits
  *inside* the requested box, so asking for `width=180,height=180` on a 4:3 thumbnail returns
  180x135 — fewer pixels than the 240x180 the layout needs, and the browser upscales it. The
  helper takes CSS dimensions and multiplies by `DPR`, and callers pass `fit: 'cover'` to mirror
  `object-fit: cover`. Measured across all 28 CV thumbnails, fixing this was worth ~9 dB PSNR,
  far more than any quality change.
- **`quality` applies to whatever `format=auto` negotiates** (AVIF for most current browsers,
  WebP otherwise). It is 80 by default; 50 was visibly soft on UI screenshots, where fine text
  degrades first.
- **The large surfaces ask for 85 and the small ones for sharpening, and the split is
  measured.** `DETAIL_QUALITY` (85) is passed by the gallery list, a case study's pictures and
  the lightbox — where a screenshot is shown big enough to be read. `THUMBNAIL_SHARPEN` (0.5) is
  passed by the thumbnail rows, which are heavy downscales. Both
  were measured against the live edge, scoring each output against Cloudflare's own q100 at the
  same box so the resizer is identical and only compression differs:
  - **80 -> 85 is the knee.** About +2.5 dB SSIM on UI screenshots for 25-30% more bytes, and the
    ringing round text goes. 85 -> 90 buys the same again for 30-100% more, and doubles anything
    with gradients or texture (`pcb-cube` 28 -> 57 KB). On `/gallery` that is 260 -> 345 KB for
    the four rows that load before any scroll, and 1.2 -> 1.66 MB fully scrolled.
  - **On a thumbnail, quality is the wrong lever.** The SSIM gain from 85 is just as large there,
    and invisible: a 90px-tall copy of a 2560px screenshot cannot be read at any quality, and what
    it actually loses is edge definition to the downscale. Sharpening restores that for about the
    bytes q85 would have cost, checked on a photo collage as well as on screenshots with no halos.
  - **0.5, not Cloudflare's suggested 1.** 1 shipped first and read as a treatment: photos went
    contrasty and UI text slightly etched. The scale is continuous — fractional values are
    honoured, confirmed by the bytes rising steadily through 0 / 0.3 / 0.5 / 0.7 / 1 — and 0.5
    sits visibly between untouched and 1, for about half of 1's extra bytes.
  - **The default stays 80** so every other caller — item icons, chat avatars, the folder's sheet
    — is unchanged. The blurred stand-ins keep their own 40.
  - **Changing either value changes every URL that carries it**, so each Cloudflare location
    starts cold and the first visitor there waits on the transform once; it also mints a new set
    of unique transformations against the account's monthly allowance.

# Next.js's agent rules

@AGENTS.md

**That block now lives in `AGENTS.md`, imported here rather than copied.** Up to 16.3 `next dev`
wrote its "This is NOT the Next.js you know" block into this file; from 16.4 it writes `AGENTS.md`
instead and leaves this file alone, so a copy here would be one nothing keeps current. Run under a
coding agent, it re-creates `AGENTS.md` whenever it finds the block missing or edited, so commit
whatever it writes there. Next's own scaffold makes the same arrangement: a `CLAUDE.md` of just
`@AGENTS.md`.

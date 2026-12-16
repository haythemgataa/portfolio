# Content schema

The authoring contract for `content/`. The types are in
`app/lib/contentTypes.ts` and `app/lib/galleryTypes.ts`; this document is the
*why*, which the types cannot carry.

## File layout

```
content/                      # build-time input, NOT served
  cv.json                     # sections, items, order
  gallery.json                # gallery entries and captions
  media.json                  # per-asset facts, keyed by filename
  conversation.md             # the home page's messages, edited by hand
  case-studies/<slug>.md      # markdown stays as files
public/media/<file>           # ONE flat pool, shared by both tabs
```

Two files, not one: the CV is sections → items → media, the gallery is a flat
media list. They share conventions (media references, stored dimensions) via a
common types module, not a common schema. Two files also keep a bad write from
taking out both.

Content JSON sits outside `public/` because it is compiler input, not a static
asset. It is read with Node `fs` and baked into prerendered HTML; no client code
fetches it (`grep -rn "fetch(.*content" app` returns nothing outside the Studio).
Media has to stay under `public/`.

Two things that follow from that, worth stating because they are easy to assume:

- **The content model has no effect on SEO.** A crawler receives identical HTML
  either way. There is no JSON-LD, sitemap, or robots route in the app.
- **It has no effect on runtime network cost**, for the same reason. Moving JSON
  out of `public/` did stop shipping 27 never-requested files to the CDN, but
  that is the move, not the schema.

## `content/cv.json`

```json
{
  "version": 1,
  "profile": {
    "displayName": "Haythem Gataa",
    "byline": "Software Designer {& Engineer}",
    "location": "Tunisia {(GMT+1)}",
    "availability": "Open to remote opportunities",
    "about": "I'm a detail-oriented Software Designer…",
    "photo": "profile.webp",
    "galleryPreview": ["invoices-page.webp", "clicky.webp", "stolen-from-a-bento.webp"],
    "companies": [{ "name": "InstaDeep", "tile": "instadeep-tile.svg" }]
  },
  "caseStudies": {
    "label": "Case Studies",
    "items": [
      {
        "slug": "deeppcb",
        "title": "DeepPCB (AI EDA Tool for PCB layout)",
        "subtitle": "Full Product Ownership / UI / Motion / AI-assisted Dev",
        "color": "#F4741B",
        "logo": "deeppcb-logo.svg",
        "cover": "board-viewer-evolution-2023-2026-poster.webp"
      }
    ]
  },
  "sections": [
    {
      "key": "workExperience",
      "label": "Work Experience",
      "items": [
        {
          "id": "product-designer-at-instadeep",
          "year": "2023 — Now",
          "heading": "Product Designer at InstaDeep",
          "url": "https://instadeep.com",
          "subheading": "Tunis, Tunisia",
          "icon": "instadeep-app-icon.png",
          "description": "* Collaborating on a design system…",
          "media": ["board-view-running.webp", "pcb-layout-editing.webm"]
        }
      ]
    }
  ],
  "contact": {
    "label": "Contact",
    "items": [
      {
        "id": "contact-email",
        "platform": "Email",
        "handle": "gataa.haythem@gmail.com",
        "url": "mailto:gataa.haythem@gmail.com"
      }
    ]
  }
}
```

`profile.availability` is optional: a short status the home page's header draws under the name
with a green dot. Omit it when it is not true, and the header shows the byline there instead.

Rules:

- **Array order is display order.** No numeric prefixes anywhere. Reordering is a
  pure JSON edit, which is what lets the Studio avoid renaming anything on disk.
- `profile` is pinned first, `contact` pinned last; neither lives in `sections[]`.
- `sections[]` is homogeneous — every entry is timeline-shaped.
- `key` is stable and machine-facing; it replaces a hardcoded section map, so
  adding a section needs no code change. `label` is free text and safe to rename.
- `id` is stable and **globally unique**. It names nothing on disk, but it is a
  React key and the Studio's addressing scheme, so `contentLoader.ts` throws on a
  duplicate rather than shipping it.
- `subheading` is the one free-text line under the heading. It is not
  location-specific despite its origins — Work Experience uses it for a city,
  Personal Projects for a stack (`"Swift (w/ Claude)"`). It was called `location`
  until that second use made the name a lie.
- `item.icon` is **one pool filename**, drawn at 40px to the left of the heading
  *and* the subheading — the App Store arrangement, with the description and the
  thumbnails running full width below rather than indented behind it. It is a
  field on the **item**, not a setting on the section, even though only Personal
  Projects uses it today: `sections[]` is homogeneous precisely so reordering it
  is safe, and a treatment that switched on which section an item sat in would be
  the `kind` discriminator this model already replaced with a shape. A `-dark`
  sibling is picked up by convention, exactly as for a heading icon.

  Distinguish it from the `[filename]` token below: a token puts a 20px logo
  *inline in the heading's words*, where this stands beside the two lines that
  name the thing. An item can carry both.

  Like `profile.galleryPreview`, it is a new **kind** of reference and so is
  counted: `collectReferences` in `app/studio/lib/cv-fs.ts` bumps it and its
  derived `-dark` sibling, and `cvUses` in `Studio.tsx` mirrors that. Without it
  the sweep would report an icon the CV is currently drawing as an orphan and
  delete it.
- `description` is markdown. Start a line with `* ` for a bullet.
- `item.media` is a **list of filenames** into the pool; array order is display
  order. Dimensions live in `media.json`, so the build skips `sharp` entirely.
- Media `type` stays **inferred from the extension** — storing it would be a
  second source of truth that can drift.
- Omit optional fields rather than writing `""`.

One naming seam: media is authored under `media` but the loader resolves it to
`attachments`, because that is the prop `Attachments.tsx` already takes.

### `profile.galleryPreview`

An ordered list of pool filenames — array order is display order, like everywhere else —
rendered as a 2x2 grid under About that teases the gallery. Omit it, or leave it empty, and
the block does not render at all. Since the home page became a conversation the grid is drawn
only on the Studio's canvas; the home page's hero shows the whole gallery as a carousel instead,
in `gallery.json`'s order, and does not read this field.

```json
"galleryPreview": ["invoices-page.webp", "clicky.webp", "stolen-from-a-bento.webp", "ios-app-icon.webp"]
```

Three things to know:

- **These are pool filenames, not gallery entry ids**, even though in practice the four are
  usually gallery entries too. The pool is the shared vocabulary both content files already
  speak; an id would make `cv.json` depend on `gallery.json`'s addressing scheme.
- **It is therefore a new *kind* of reference, and it is counted.** `collectReferences` in
  `app/studio/lib/cv-fs.ts` bumps each of these, and `cvUses` in `Studio.tsx` mirrors it.
  Without that the sweep would report a file as an orphan the moment it left the gallery —
  while the home page was still showing it. "Usually also a gallery entry" is not a
  reference count.
- **Four is what the layout expects**, since the grid is two fixed columns. A fifth entry
  starts a third row rather than being dropped, which is legal but is not the design.

### `profile.companies`

The "Worked with" row in the home page's hero: an ordered list of `{ name, tile }`, where `name` is
the tile's tooltip and accessible name and `tile` a pool file, a square tile face (`*-tile.svg`,
84x84 today). Omit it, or leave it empty, and the row does not render.

```json
"companies": [
  { "name": "InstaDeep", "tile": "instadeep-tile.svg" },
  { "name": "BioNTech", "tile": "biontech-tile.svg" }
]
```

Each tile resolves through `resolveIcon`, so it has to be an image with dimensions in
`media.json`; one that does not resolve is dropped with a build warning. Like `galleryPreview` it is
a kind of reference nothing else names, so `collectReferences` bumps each tile and `cvUses` mirrors
it — without that the sweep would offer to delete a tile the home page is showing.

### Muted runs in free text

`{...}` sets that run in `--foreground-tertiary`, the lightest of the three text greys — so a string can
lead with what matters and let the rest sit back. Two fields take it, `profile.byline` and
`profile.location`:

```json
"byline": "Product Designer {& Engineer}",
"location": "Tunisia {(GMT+1)}"
```

Five things to know:

- **Braces, not the heading's square brackets.** The two tokens mean different things and
  both are hand-authored, so sharing a delimiter would make `[Engineer]` a missing-image
  reference instead of a muted span.
- **The helpers are named for the treatment, not the field.** `splitMuted` and `plainText`
  in `app/lib/contentTypes.ts` — a third field that wants this should reuse them rather than
  introduce another delimiter.
- **The braces are stripped from the plain string.** `byline` is also the site's
  `description`, `og:description` and `twitter:description`, so the loader hands the metadata
  layer a brace-free string and the component renders `bylineSegments` instead. Same split as
  a heading's `heading` vs `headingSegments`, for the same reason.
- **It names no pool file**, so unlike `[filename]` it needs no reference counting — there is
  nothing for the sweep to delete and nothing to mirror in the Studio's `cvUses`.
- **Empty braces render nothing** rather than an empty span, and an unclosed `{` is left as
  the literal character — the pattern only matches a closed pair on one line.

### Inline icons in headings

`[filename]` anywhere inside a `heading` renders that pool image inline at 18px,
**exactly where the token sits** — so a logo can go mid-title rather than only at
one end:

```json
{ "heading": "Product Designer at [instadeep-logo.svg] InstaDeep" }
{ "heading": "[figma-logo.svg] Figma" }
```

The spaces you leave around the token are the gaps you get; nothing adds margin
for you. Any item in any section can use it, as many times as it likes.

Three things worth knowing:

- **The filename is a pool reference living inside free text.** It is counted by
  `collectReferences()` via `headingIconFiles()`, so the sweep will not delete a
  logo that is rendering. Anything else that ever embeds a filename in prose has
  to be added there too.
- **A token that does not resolve stays visible** as its literal `[filename]`
  text, with a build warning. Rendering nothing would make a typo look like a
  feature that silently does not work.
- **Square brackets are safe because a heading is plain text, not markdown.** If
  headings ever become markdown this collides with link syntax and the delimiter
  has to change.

Drawn at 20px with `fit: contain`, so a wordmark or non-square logo is never
cropped. A video token is refused with a warning. SVG is served as-is — see the
note in `cloudflareImage.ts` on why it skips the transform.

#### Dark-theme variants

A mark that vanishes against a dark ground needs a different file, not a filter.
Add a sibling whose name ends `-dark` before the extension and it is picked up
automatically in dark mode:

```
rive-logo.svg        →  used in light mode
rive-logo-dark.svg   →  used in dark mode
```

Only the light file is ever named in a heading. The variant is found by
convention, which has one consequence worth remembering: **that is also how it
becomes referenced.** `collectReferences()` derives the sibling and counts it as
referenced exactly when the light one is — the same rule a video's poster follows
— because nothing else would ever count it and the sweep would delete it.

It is optional per logo. A file with no `-dark` sibling serves both themes, so
only the marks that actually need one get one. It still has to be registered in
`media.json` like any pool file.

The swap is `<picture>` with a `media="(prefers-color-scheme: dark)"` source, not
JavaScript: this is a static export with no theme state to read, so a scripted
swap would paint the light file first and correct itself after hydration, and do
nothing at all with JS disabled.

In the Studio, the Heading field has a **+ Insert icon** picker that drops a token
at the cursor, so the filename never has to be typed. A file dropped into
`public/media/` by hand is *unregistered* until it has a `media.json` entry, and
unregistered files are unusable and absent from the picker.

### `caseStudies`

A column of cards above the first numbered section, each one a folder in the
study's own colour with a page from it peeking out and the product's mark on the
front flap. It is pinned rather than living in `sections[]` for the reason the
next section gives: that array is homogeneous by construction, and this renders
nothing like a timeline row.

| Field | Required | What it is |
|---|---|---|
| `slug` | yes | Names `content/case-studies/<slug>.md` and the route `/<slug>` |
| `title` | yes | The card's first line |
| `subtitle` | no | The card's second line |
| `color` | yes | The folder's fill, as a hex literal |
| `logo` | no | Pool filename for the mark on the front flap |
| `cover` | no | Pool filename for the page peeking out |
| `demo` | no | `{ "url": "https://…", "note": "…" }`: a live build, offered as the study page's last section |

Seven things worth knowing:

- **`slug` is the identity; there is no `id`.** It already has to be unique (it
  names a file in a flat directory) and stable (it is the URL), so it is the
  React key too. A second `"id": "deeppcb"` beside it would write the same word
  twice — see "Dropped fields" below for the same argument applied to `role` and
  `org`. Uniqueness is enforced among slugs only: a case study and a CV item
  sharing a word collides in nothing.
- **A study whose markdown file is missing is dropped, with a warning.** The card
  would otherwise link to a 404. Adding the entry and writing the file are two
  steps and the order does not matter; the card appears when both are done.
- **Reserved slugs are refused at build time.** `app/[slug]` is a catch-all at the
  *root*, so `gallery`, `studio`, `robots.txt`, `sitemap.xml` and
  `__placeholder__` can never resolve to a case study. A collision throws rather
  than silently rendering a card that goes somewhere else.
- **`color` is hex only, and a bad value warns rather than throwing.** It reaches
  an SVG `fill`, where a malformed string does not fail — it silently paints the
  folder black. The fallback is the page's own ink, which reads as deliberate.
  Hex rather than arbitrary CSS colour syntax because one flat brand value is all
  this ever needs.
- **`logo` and `cover` are pool references**, so both are counted by
  `collectReferences()` and mirrored in the Studio's `cvUses`. Missing either
  would have the sweep report a mark that is on screen as an orphan.
- **The logo is painted as a white CSS mask**, so the file's own colours are
  discarded and any logo works on any folder. It needs no `-dark` sibling: the
  folder is a brand colour on both themes, and white holds on it either way.
- **`demo` belongs to the page, never the card.** The page appends it as a final
  numbered section, "Try the demo", whose card shows the study's mark, the URL's
  host and `note` (what to know before opening it: "Optimized for desktop, mobile in progress"). The
  card under Case Studies always opens `/<slug>`. It briefly opened the demo
  instead, which made a card that promises a write-up land on an app. A `url`
  that is not an absolute `https:` URL warns and the section is not rendered.

**The Studio renders this block read-only.** It is edited in `content/cv.json` by
hand. The canvas also cannot apply the missing-markdown filter above — that check
needs disk — so it shows every authored study, including one the site drops.

#### How the markdown is read

`content/case-studies/<slug>.md` is a plain document, but the page does not render
it as one flat block: `parseCaseStudy` splits it into the numbered, sticky-titled
sections the CV uses. What that expects of the file:

- **An `h1` for the title, and one `h2` per section.** Nothing else is
  interpreted; each section's body goes to `RichText` verbatim, so lists, bold
  runs and links all behave as they do in a CV description.
- **The `h1` is not what the page prints.** `caseStudies[].title` is, because the
  page has to agree with the card the reader pressed. The `h1` is parsed out so it
  is not rendered twice, and is used only as a fallback for a file with no entry
  pointing at it.
- **Do not number your own headings.** The ordinal is derived from position, the
  same as a CV section's. A leading `1. ` is stripped from the label, so an older
  draft still reads correctly, but there is no reason to write one.
- **A line reading `<!-- draft -->` ends what is published.** Everything below it
  stays in the file and is not rendered, which is how a study shows a short
  version while the full write-up is drafted underneath. Its images still count
  as referenced, because `caseStudyImageFiles()` scans the whole file, so the
  sweep cannot delete a picture waiting to be published. Keep the draft in this
  file for that reason, not in a copy elsewhere. Delete the marker to publish.
- **A blockquote renders as a callout**: the card's muted surface and hairline,
  for a note *about* the document ("this case study is still in progress")
  rather than a line of it.
- **A ```` ```chat ```` fence renders as a conversation**, in place of a
  screenshot of one. One message per paragraph; its first line is the sender,
  optionally `| avatar-file.webp` (a pool filename); then the message; then any
  `+ 🙌 1` reaction lines:

  ````
  ```chat
  Haythem G. | avatar-haythem.webp
  While I’m at it, can I improve the design?

  Aliou K. | avatar-aliou.webp
  oui
  + 🙌 1
  ```
  ````

  The avatars count as pool references, exactly like `![alt](file)`. A sender
  with no avatar gets their initial on a tile.
- **`^[words]` is a handwritten insertion**: the words written above the line in
  the study's colour, with a caret drawn down into the gap where they go —
  `This is the ^[in progress] story of how…`. It is an `<ins>`, so copying the
  sentence gives it whole. Use it sparingly; it is an editor's mark, not a style.
- **`---` between sections is dropped.** The section headers are the dividers; a
  rule left at the top or bottom of a body would draw a line right under the title
  that already separates them. A `---` *inside* a section survives.
- A file with no `h2` at all still renders, as one untitled block.

#### Images in a case study

Standard markdown image syntax, with a **bare pool filename** as the source:

```markdown
![A description of what the picture shows](deeppcb-board-viewer-v4.webp)
![Old sidebar and new, side by side](deeppcb-v4-explorer.webp "Display Settings became an explorer")
```

- **`alt` is the accessible description; a `title` is the visible caption.** Two
  jobs, kept apart — printing the alt text under every picture would say the same
  thing twice to anyone reading the page aloud. The caption is optional; most
  pictures do not need one.
- **The file must be registered in `media.json`,** like every other pool
  reference. That is where the dimensions come from, and they are what hold the
  row's height before the image loads.
- **It is reference-counted.** `caseStudyImageFiles()` parses these out and
  `readDoc` gathers them onto `Doc.caseStudyImages`, which `collectReferences`
  takes as an argument — it cannot read disk, and this is the one kind of
  reference that does not live in the JSON. Verified by removing a reference and
  watching the file appear in the orphan report.
- Only bare filenames count. An absolute or `https://` source is somebody else's
  file: it renders as a plain `<img>` and nothing tries to protect it.
- An unresolved filename renders as a broken `<img>` with a build warning, rather
  than vanishing — the same call a heading's `[token]` makes.
- **Every picture opens in the lightbox**, and the arrow keys step through them in
  the order they appear in the document.
- **`framed` controls the mat here too**, exactly as it does for a CV thumbnail:
  omitted means matted, and only an explicit `false` opts out. An app screenshot
  wants the mat — its own near-white background would otherwise dissolve into the
  page. Artwork that already carries its own margin, like an annotated explainer,
  sets `framed: false` so it is not matted twice.

### Fixed vs. orderable sections

The sections do not all render the same way, and the ones that differ are the
ones whose position is load-bearing for the layout. Rather than let the Studio
drag them anywhere and hope, the document makes position structural:

| Region | Position | Orderable? | Source |
|---|---|---|---|
| Header — photo, name, byline | always first | no | `profile` |
| About | always second, directly below the tab bar; renders untitled | no | `profile.about` |
| Gallery teaser — a 2x2 grid | always third, below About; **CV route only** | no | `profile.galleryPreview` |
| Case studies — a column of folder cards | always fourth, above the first numbered section; **CV route only** | no | `caseStudies` |
| Work Experience, Education, Awards, Speaking, … | between | **yes** | `sections[]` |
| Contact | always last | no | `contact` |
| Footer — published date and location | below both routes, outside the CV | no | `profile.location` |

`sections[]` therefore holds **only** the homogeneous timeline-shaped sections —
every entry renders identically (`year` gutter + heading + subheading +
description + attachments). That is what makes reordering safe: there is no entry
in the array that needs different CSS.

Two consequences worth stating:

- **No `kind` discriminator is needed.** An earlier draft gave each section a
  `kind: "timeline" | "contact"`. Hoisting contact to its own key makes the array
  homogeneous by construction, so the field disappears — a flag that can be wrong
  is replaced by a shape that cannot. It also retired two
  `collection.name === "Contact"` string comparisons in `Profile.tsx` that
  silently broke the contact layout if the section was renamed.
- **Contact's *items* are still orderable**, and its heading is still editable
  via `contact.label`. Only the section's position is pinned.

### Dropped fields

`role` and `org` were once carried alongside `heading` as its structured halves,
on the theory that they would later enable a JSON-LD `Person` / `worksFor` graph.
They are gone: nothing ever read them, and authoring them by hand next to
`heading` wrote the same words twice. If a graph is ever wanted, splitting
`heading` is a migration, not a blocker.

## `content/media.json`

```json
{
  "version": 1,
  "assets": {
    "board-view-running.webp": { "width": 2560, "height": 1440 },
    "mentor-nations.webp": { "width": 1802, "height": 1130, "framed": false },
    "kairouan-mosque-photos.webp": { "width": 1546, "height": 1112, "floating": true },
    "award-ceremony.webm": { "width": 1254, "height": 704, "poster": "award-ceremony-poster.webp" }
  }
}
```

Keyed by filename, so an asset structurally cannot carry two records. Holds only
*intrinsic* facts — dimensions, the poster frame, and the two treatment flags
below. Presentation (captions, dates, ordering) stays with the referring entry.

Both flags sit here rather than on the reference because both follow from what the
file *is*, not from where it appears — and a per-reference copy could disagree with
itself, which is the drift the pool exists to prevent.

`framed` has a non-obvious default: **omitted means matted**, which is what every
thumbnail did before the flag existed, so `false` is the only value ever written.
A screenshot wants the mat; a photograph wants to bleed. Note that it no longer
controls the white rim — every thumbnail carries that now — only the wash, the
inset and the locked 14:9 frame.

`floating` is the mirror image — **omitted means no**, so `true` is the only value
ever written — and it describes an asset with no rectangle in it: a mockup collage
or photo montage sitting on transparency. It affects only the opened (lightbox)
view, where such an asset drops the hairline border and the rounded corner that
would otherwise trace an edge the artwork has not got, and gains instead the
silhouette-following `drop-shadow` its thumbnail already has. The test is the alpha
channel: if the corners are transparent, the flag applies. All six of the pool's
current collages carry it.

Note that the two are independent. `framed` is about the *thumbnail* and `floating`
about the *opened view*, so a collage is normally both matted and floating — the mat
gives the small version a consistent frame in the row, and the flag stops the large
version being boxed.

**Dimensions are always authored**, so the build never runs `sharp`. The Studio
measures images on upload; video it cannot measure, so a new video lands on a
1600x900 placeholder until corrected.

That is a real tradeoff, and the failure mode has happened: **replacing a file in
`public/media/` without updating its record leaves the dimensions stale, and nothing
warns.** Eleven of the collages were once re-exported with their transparent padding
trimmed — every one exactly 180px smaller in both axes — and the ratios derived from
the old numbers letterboxed the thumbnails inside their own mats and mis-sized the
gallery's aspect-ratio boxes. `resolveAsset` only rejects a record that is *missing*
width or height, not one that disagrees with the file. So: replace media through the
Studio, or correct the record by hand afterwards. To find drift, compare each
record against the file:

```
python3 -c "
import json
from PIL import Image
for f, a in json.load(open('content/media.json'))['assets'].items():
    if f.lower().endswith(('.webm', '.mp4', '.mov')): continue
    im = Image.open('public/media/' + f)
    if (im.width, im.height) != (a['width'], a['height']):
        print(f, a['width'], a['height'], '->', im.width, im.height)
"
```

Editable from the Studio: selecting a gallery entry, or clicking a CV thumbnail,
opens that asset's entry. That is the supported way to fix a video's dimensions.
Because the record is shared, correcting it fixes every place the file is used.

Not added: `alt`. It belongs here, and CV thumbnails currently render `alt=""`,
but wiring it up changes rendered output and is its own change. The registry is
where it goes when you want it.

### One pool, one description per asset

Media lives in a single flat pool and each file is described exactly once.
`cv.json` and `gallery.json` reference filenames only.

This replaced per-item folders (`public/media/cv/<itemId>/`) for a reason that
had already cost a bug. Two videos existed twice on disk — once under the CV
item, once under the gallery — so each had **two** dimension records, and they
drifted: the awards video was `1920x1080` on the CV side (the 16:9 fallback,
because `sharp` cannot measure video) against a true `1254x704` on the gallery
side. One file, two descriptions, one wrong.

Merging the folders alone would have deduped 6.5 MB of 51.7 MB and left that bug
class alive. The registry retires it: an asset cannot disagree with itself.

The costs, which are real:

- **Deletion needs reference counting.** With per-item folders, deleting an item
  deleted its folder and orphans were impossible. In a pool, a file may only be
  deleted once nothing references it — CV items, the profile photo, gallery
  entries, and poster frames all count, so a thumbnail whose item is deleted
  survives if the gallery still shows it. `planGarbage()` is pure and the route
  writes JSON *before* deleting files, so a rejected write cannot destroy media.
  Detaching a thumbnail from an item is not one of these paths: it drops the
  reference and leaves the file in the pool, to be attached elsewhere.
- **Filename collisions are global**, so uploads check the whole registry.
- **Per-item locality is gone.** The registry is the index now, not the folder
  tree.

Uploading bytes already in the pool resolves to the existing asset instead of
writing a second copy, which is what stops the duplication recurring.

## `content/gallery.json`

```json
{
  "version": 1,
  "items": [
    {
      "id": "poster-series",
      "file": "kairouan-mosque-portrait.webp",
      "title": "Poster series",
      "caption": "Print work for We Are Kairouan.",
      "date": "2025",
      "tags": ["Print", "Branding"]
    }
  ]
}
```

An **ordered** `items` array; array order is display order. Entries carry only
presentation — which asset, in what order, with what caption:

- `id` is required and **authored**. It used to be derived from the array index
  (`${index}-${file}`), which meant every id changed on reorder.
- `file` references the shared pool and must exist in `media.json`. A missing
  file is skipped with a build warning rather than failing the build.
- `title`, `caption` and `date` are optional. `caption` doubles as the image alt
  text; `date` is a free-form label (`"2025"`, `"March 2026"`).
- `tags` is an optional array of free-text labels, joined to the date by middots
  as one quiet metadata line — `2026 · DeepPCB · UI`. Display only — nothing
  filters or links on them, and they name no pool file, so unlike a heading's
  `[icon.webp]` token they need no reference counting.

  Blanks and repeats are dropped and whitespace is trimmed, in **two** places
  that are not redundant: the Studio normalises on write so the file cannot
  record them, and `galleryLoader` normalises on read so a hand edit that never
  went through the Studio is covered too. A non-array `tags` warns and renders
  nothing rather than failing the build, the same call the loader makes for a
  missing file.

  Emptying the field **removes the key** rather than writing `"tags": []` — the
  same rule every optional field follows, done the same way `removeMediaRef`
  does it for `media` (normalise to `undefined` at the call site rather than
  teaching `mergePatch` about empty arrays).
- Dimensions live in `media.json`, never here. They are required there, not
  measured — `sharp` cannot measure video, so an undeclared video used to fall
  back silently to 16:9 and shift the layout.

An absent or empty `gallery.json` renders a neutral empty state, so the route
always builds. While it has no items, the header drops the Gallery segment
rather than offering an empty tab.

## `content/conversation.md`

The home page's messages. Not JSON and not in the Studio: a long reply with paragraphs, links and
lists is what a JSON string is worst at holding, so it is markdown, edited by hand, split into
messages by marker comments on lines of their own:

```markdown
<!-- visitor -->
Tell me about your experience.

<!-- me cv="product-designer-at-instadeep" -->
Most recently at [[instadeep-logo.svg] InstaDeep](https://instadeep.com), …

<!-- works label="InstaDeep" -->
![Patients list for a cancer vaccine programme](main-screen.webp)
```

The full grammar — `visitor`, `me`, `works`, `thread`, the `cv`, `time`, `continues`, `label`,
`in="thread"`, `nothread`, `forwarded` and `draft` attributes, and the additions inside a message — is the
header comment of `app/lib/conversation.ts`, which is the parser. Four things that bind it to the
rest of the content:

- **A `cv="id"` marker names `cv.json` items by `id`**, and the message takes their `year` and
  `description` from there, so the chat's dates and bullets are the CV's. Renaming an item's `id`
  breaks the reference: the build warns and the message renders without them.
- **Everything it names is a pool file**, and those references live in prose, so they are counted
  the way a case study's are: `conversationFiles()` lists them (images, works, icons with their
  `-dark` and `-tile` siblings, the platform tiles, forwarded avatars) and the Studio adds them to
  the markdown-borne list `collectReferences` already takes.
- **A logo's hand-edited tile is found by name** — `<name>-tile.svg` for `<name>-logo.svg`, and for
  any other `<name>.svg` — and is used instead of a tile composed from the logo.
- **`draft` on a marker keeps that message out of production builds**, for placeholders.

## Write safety

The Studio rewrites whole files, which has a much larger blast radius than a
per-item write, so two guards are required rather than optional:

1. **Atomic write** — write `cv.json.tmp`, then `fs.rename` onto `cv.json`.
   `rename` is atomic within a filesystem, so no reader ever sees a partial file.
2. **Stale-write rejection** — the Studio sends the content hash it loaded; the
   route recomputes it before writing and rejects a mismatch with a 409. The hash
   covers all three content files, so a change to any of them invalidates a
   pending edit. Without this, a tab left open would silently revert the whole CV
   on its next keystroke.

A third behaviour is an optimisation, not a guard: **selective writes** mean only
files whose serialization actually changed are rewritten, so a CV-only edit
leaves `gallery.json` out of the diff.

Media upload still touches the filesystem; only ordering and text live in JSON.

The Studio's API surface is `GET /tree`, `POST /mutate` (a patch on the
document), `POST /media` (upload), `DELETE /media`. Both `profile` and `contact`
are editable panels with no drag handle; `section.create` / `section.delete`
apply to `sections[]` only, and contact cannot be deleted.

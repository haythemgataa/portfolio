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
fetches it.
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
    "description": "Software Designer & Engineer with 6+ years of experience…",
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
        "description": "How I redesigned DeepPCB, an AI that routes circuit boards…",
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

`profile.description` is optional: a sentence or two of plain text for a search result and a link
preview (`<meta name="description">`, `og:description`, `twitter:description`). The layout adds
the availability after it as a sentence of its own, so do not write it in: the two together should
stay under about 150 characters. Without the field those three fall back to the byline. The home
page's title is the name and the byline, "Haythem Gataa — Product Designer & Engineer".

Rules:

- **Array order is display order.** No numeric prefixes anywhere. Reordering is a
  pure JSON edit.
- `profile` is pinned first, `contact` pinned last; neither lives in `sections[]`.
- `sections[]` is homogeneous — every entry is timeline-shaped.
- `key` is stable and machine-facing; it replaces a hardcoded section map, so
  adding a section needs no code change. `label` is free text and safe to rename.
- `id` is stable and **globally unique**. It names nothing on disk, but it is
  what `conversation.md` addresses an entry by, so `contentLoader.ts` throws on a
  duplicate rather than shipping it.
- `subheading` is the one free-text line under the heading. It is not
  location-specific despite its origins — Work Experience uses it for a city,
  Personal Projects for a stack (`"Swift (w/ Claude)"`). It was called `location`
  until that second use made the name a lie.
- `item.icon` is **one pool filename**, an app icon that stands for the item. It is
  a field on the **item**, not a setting on the section. Recorded rather than
  drawn: it was the old CV page's, and nothing reads it today.
- `description` is markdown. Start a line with `* ` for a bullet.
- `item.media` is a **list of filenames** into the pool; array order is display
  order. Recorded rather than drawn: the home page's pictures are named in
  `conversation.md`. Dimensions live in `media.json`.
- Media `type` stays **inferred from the extension** — storing it would be a
  second source of truth that can drift.
- Omit optional fields rather than writing `""`.

### `profile.galleryPreview`

An ordered list of pool filenames for the 2x2 grid that teased the gallery on the old CV page.
Recorded rather than drawn: the home page's hero shows the whole gallery as a carousel instead, in
`gallery.json`'s order, and does not read this field.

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
`media.json`; one that does not resolve is dropped with a build warning.

### Muted runs in free text

`{...}` sets that run in `--foreground-tertiary`, the lightest of the three text greys — so a string can
lead with what matters and let the rest sit back. Two fields take it, `profile.byline` and
`profile.location`:

```json
"byline": "Product Designer {& Engineer}",
"location": "Tunisia {(GMT+1)}"
```

Four things to know:

- **Braces, not the heading's square brackets.** The two tokens mean different things and
  both are hand-authored, so sharing a delimiter would make `[Engineer]` a missing-image
  reference instead of a muted span.
- **The helpers are named for the treatment, not the field.** `splitMuted` and `plainText`
  in `app/lib/contentTypes.ts` — a third field that wants this should reuse them rather than
  introduce another delimiter.
- **The braces are stripped from the plain string.** `byline` is also the second half of the
  home page's `<title>` and card titles, the Person block's `jobTitle`, and the description's
  fallback when `profile.description` is absent, so the loader hands the metadata layer a
  brace-free string and the component renders `bylineSegments` instead.
- **Empty braces render nothing** rather than an empty span, and an unclosed `{` is left as
  the literal character — the pattern only matches a closed pair on one line.

### Inline icons in headings

`[filename]` anywhere inside a `heading` names a pool image that belongs inline,
**exactly where the token sits** — so a logo can go mid-title rather than only at
one end. The conversation draws it as a tile, in a thread that groups several entries
under their headings; `/llms.txt` leaves it out:

```json
{ "heading": "Product Designer at [instadeep-logo.svg] InstaDeep" }
{ "heading": "[figma-logo.svg] Figma" }
```

The spaces you leave around the token are the gaps you get; nothing adds margin
for you. Any item in any section can use it, as many times as it likes.

Three things worth knowing:

- **The filename is a pool reference living inside free text**, so search `content/` for a
  file's name, not only its `media` lists, before deleting it.
- **A token that does not resolve stays visible** as its literal `[filename]`
  text, with a build warning. Rendering nothing would make a typo look like a
  feature that silently does not work.
- **Square brackets are safe because a heading is plain text, not markdown.** If
  headings ever become markdown this collides with link syntax and the delimiter
  has to change.

A video token is refused with a warning. SVG is served as-is — see the note in
`cloudflareImage.ts` on why it skips the transform.

#### Dark-theme variants

A mark that vanishes against a dark ground needs a different file, not a filter.
Add a sibling whose name ends `-dark` before the extension and it is picked up
automatically in dark mode:

```
rive-logo.svg        →  used in light mode
rive-logo-dark.svg   →  used in dark mode
```

Only the light file is ever named in a heading. The variant is found by
convention, which has one consequence worth remembering: **nothing in `content/`
names it**, so it looks unused when it is not.

It is optional per logo. A file with no `-dark` sibling serves both themes, so
only the marks that actually need one get one. It still has to be registered in
`media.json` like any pool file.

The swap is `<picture>` with a `media="(prefers-color-scheme: dark)"` source, not
JavaScript: this is a static export with no theme state to read, so a scripted
swap would paint the light file first and correct itself after hydration, and do
nothing at all with JS disabled.

### `caseStudies`

The facts about each case study that its page, the glow and `/llms.txt` read. It is
its own key rather than living in `sections[]` for the reason the next section
gives: that array is homogeneous by construction, and this is nothing like a
timeline row.

| Field | Required | What it is |
|---|---|---|
| `slug` | yes | Names `content/case-studies/<slug>.md` and the route `/<slug>` |
| `title` | yes | The page's title |
| `subtitle` | no | The line under it |
| `description` | no | A sentence for the page's search result, link preview and Article block. Plain text, about 150 characters. Falls back to the subtitle |
| `color` | yes | The study's colour, as a hex literal: the badge, the glow, the numerals |
| `logo` | no | Pool filename for the mark on the badge |
| `cover` | no | Pool filename. Recorded rather than drawn: the old CV page's folder card showed it |
| `demo` | no | `{ "url": "https://…", "note": "…" }`: a live build, offered as the study page's last section |

Six things worth knowing:

- **`slug` is the identity; there is no `id`.** It already has to be unique (it
  names a file in a flat directory) and stable (it is the URL), so it needs nothing
  beside it. A second `"id": "deeppcb"` beside it would write the same word
  twice — see "Dropped fields" below for the same argument applied to `role` and
  `org`. Uniqueness is enforced among slugs only: a case study and a CV item
  sharing a word collides in nothing.
- **A study whose markdown file is missing is dropped, with a warning.** Whatever
  lists it would otherwise link to a 404. Adding the entry and writing the file are
  two steps and the order does not matter.
- **Reserved slugs are refused at build time.** `app/[slug]` is a catch-all at the
  *root*, so `gallery`, `robots.txt`, `sitemap.xml`, `llms.txt` and
  `__placeholder__` can never resolve to a case study. A collision throws rather
  than silently shipping a link that goes somewhere else.
- **`color` is hex only, and a bad value warns rather than throwing.** A
  malformed string does not fail where it lands — it silently paints the badge
  black. The fallback is the page's own ink, which reads as deliberate.
  Hex rather than arbitrary CSS colour syntax because one flat brand value is all
  this ever needs.
- **The logo is painted as a white CSS mask**, so the file's own colours are
  discarded and any logo works on any colour. It needs no `-dark` sibling: the
  badge is a brand colour on both themes, and white holds on it either way.
- **`demo` is a button that floats at the bottom of the page and docks at its end**,
  "Try the demo", with the study's mark and `note` (what to know before opening
  it: "Optimized for desktop, mobile in progress"). A `url` that is not an
  absolute `https:` URL warns and the button is not rendered.

#### How the markdown is read

`content/case-studies/<slug>.md` is a plain document, but the page does not render
it as one flat block: `parseCaseStudy` splits it into numbered, sticky-titled
sections. What that expects of the file:

- **An `h1` for the title, and one `h2` per section.** Nothing else is
  interpreted; each section's body goes to `RichText` verbatim, so lists, bold
  runs and links all work.
- **The `h1` is not what the page prints.** `caseStudies[].title` is, because the
  page has to agree with everything that lists it. The `h1` is parsed out so it
  is not rendered twice, and is used only as a fallback for a file with no entry
  pointing at it.
- **Do not number your own headings.** The ordinal is derived from position. A leading `1. ` is stripped from the label, so an older
  draft still reads correctly, but there is no reason to write one.
- **A line reading `<!-- draft -->` ends what is published.** Everything below it
  stays in the file and is not rendered, which is how a study shows a short
  version while the full write-up is drafted underneath. The
  draft's pictures have to stay in the pool, so search the whole file, marker and
  all, before deleting one. Delete the marker to publish.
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

  The avatars are pool files, exactly like `![alt](file)`. A sender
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
- Only bare filenames count. An absolute or `https://` source is somebody else's
  file: it renders as a plain `<img>`.
- An unresolved filename renders as a broken `<img>` with a build warning, rather
  than vanishing — the same call a heading's `[token]` makes.
- **Every picture opens in the lightbox**, and the arrow keys step through them in
  the order they appear in the document.
- **`framed` controls the mat here too**, exactly as it does for a thumbnail:
  omitted means matted, and only an explicit `false` opts out. An app screenshot
  wants the mat — its own near-white background would otherwise dissolve into the
  page. Artwork that already carries its own margin, like an annotated explainer,
  sets `framed: false` so it is not matted twice.

### Fixed vs. orderable sections

Position is structural in `cv.json`: `profile` first, `caseStudies` and `contact` as keys of their
own, and the timeline-shaped entries between them in `sections[]`, the one part whose order is the
author's. It mattered most while a page drew the file top to bottom; today `/llms.txt` does.

`sections[]` therefore holds **only** the homogeneous timeline-shaped sections —
every entry has the same shape (`year`, heading, subheading, description, media).
That is what makes reordering safe.

Two consequences worth stating:

- **No `kind` discriminator is needed.** An earlier draft gave each section a
  `kind: "timeline" | "contact"`. Hoisting contact to its own key makes the array
  homogeneous by construction, so the field disappears — a flag that can be wrong
  is replaced by a shape that cannot. 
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

**Dimensions are always authored**, by hand, so the build never measures anything.

That is a real tradeoff, and the failure mode has happened: **replacing a file in
`public/media/` without updating its record leaves the dimensions stale, and nothing
warns.** Eleven of the collages were once re-exported with their transparent padding
trimmed — every one exactly 180px smaller in both axes — and the ratios derived from
the old numbers letterboxed the thumbnails inside their own mats and mis-sized the
gallery's aspect-ratio boxes. `resolveAsset` only rejects a record that is *missing*
width or height, not one that disagrees with the file. So: correct the record
whenever a file is added or replaced. To find drift, compare each record against
the file (images only; read a video's size with `ffprobe`):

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

- **Deleting a file safely means knowing what uses it.** With per-item folders,
  deleting an item deleted its folder. In a pool, a file may only go once nothing
  references it — CV items, the profile photo, the companies' tiles, gallery
  entries, poster frames, the markdown files, and the siblings found by name
  (`-dark`, `-tile`) all count. Nothing checks this, so search before deleting.
- **Filename collisions are global.**
- **Per-item locality is gone.** The registry is the index now, not the folder
  tree.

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
  as one quiet metadata line — `2026 · DeepPCB · UI`. Pressing one filters the
  gallery to it, so two entries share a filter exactly when the tag is spelled the
  same.

  Blanks and repeats are dropped and whitespace is trimmed on read. A non-array
  `tags` warns and renders nothing rather than failing the build, the same call the
  loader makes for a missing file. Leave the key out rather than writing `[]`.
- Dimensions live in `media.json`, never here. They are required there, not
  measured — `sharp` cannot measure video, so an undeclared video used to fall
  back silently to 16:9 and shift the layout.

An absent or empty `gallery.json` renders a neutral empty state, so the route
always builds. While it has no items, the header drops the Gallery segment
rather than offering an empty tab.

## `content/conversation.md`

The home page's messages. Not JSON: a long reply with paragraphs, links and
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
- **Everything it names is a pool file**: images, works, icons with their `-dark` and `-tile`
  siblings, and forwarded avatars.
- **A logo's hand-edited tile is found by name** — `<name>-tile.svg` for `<name>-logo.svg`, and for
  any other `<name>.svg` — and is used instead of a tile composed from the logo.
- **`draft` on a marker keeps that message out of production builds**, for placeholders.

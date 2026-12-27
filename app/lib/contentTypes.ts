/**
 * Schema for content/cv.json, content/gallery.json and content/media.json.
 * See CONTENT-SCHEMA.md for the authoring contract.
 *
 * Three naming/shape notes that are deliberate:
 *
 * - Per-asset facts (dimensions, poster) live ONCE in content/media.json, keyed
 *   by filename. cv.json and gallery.json only reference filenames. A file used
 *   by both tabs previously had two dimension records and they drifted apart.
 * - Authored media is a list of filenames; the loader resolves it to
 *   `attachments` because that is the prop Attachments.tsx already takes.
 * - Media `type` is inferred from the file extension rather than stored, so
 *   there is only one source of truth for it.
 */

export type MediaType = 'image' | 'video';

/**
 * One entry in the content/media.json registry — the single description of a
 * file in the public/media/ pool. Keyed by filename, so the same asset cannot
 * carry two conflicting records.
 */
export type MediaAsset = {
  /** Intrinsic pixel dimensions. Always stored so the build never runs sharp. */
  width: number;
  height: number;
  /** Poster frame filename for video, also in the pool. */
  poster?: string;
  /** Overrides the extension-based type guess. Rarely needed. */
  type?: MediaType;
  /**
   * Whether the CV thumbnail mats this asset: an inset, a shadow and a border, in a frame
   * locked to a fixed ratio. **Omitted means yes** — that is the treatment every thumbnail
   * had before the flag existed, so leaving it out preserves it and only `false` opts out,
   * into an image that fills its thumbnail edge to edge at its own ratio.
   *
   * It belongs to the asset rather than to the reference because it follows from what the
   * file *is*: a UI screenshot wants the mat, a photograph wants to bleed. Recording it per
   * reference would let the same file disagree with itself, which is the problem the pool
   * exists to prevent.
   */
  framed?: boolean;
  /**
   * Whether the asset has no rectangle of its own — a mockup collage or a photo montage
   * sitting on transparency rather than filling its frame. **Omitted means no**, so nothing
   * authored before the flag changes.
   *
   * It only affects the opened view. There, a `floating` asset drops the hairline border and
   * the frame it traces — a rectangle drawn around artwork that has none reads as a mistake —
   * and gains the silhouette shadow its thumbnail already has, so it still sits on the page
   * rather than being pasted onto it. Like `framed` it belongs to the asset and not to the
   * reference, because it follows from what the file *is*: the alpha channel either has a
   * rectangle in it or it does not.
   */
  floating?: boolean;
};

/** content/media.json */
export type MediaRegistry = {
  version?: number;
  /** filename -> facts about that file. */
  assets: Record<string, MediaAsset>;
};

/** An item in one of the orderable, timeline-shaped sections. */
export type CvItem = {
  /** Stable and unique across the whole document; what `conversation.md` addresses an entry by. */
  id: string;
  year?: string;
  heading?: string;
  url?: string;
  /** Free text under the heading — a location, a stack, whatever the section needs. */
  subheading?: string;
  /** Markdown. */
  description?: string;
  /**
   * Filenames in the public/media/ pool, in order. Recorded rather than drawn: the home page's
   * pictures are named in `conversation.md`, and nothing reads this list today.
   */
  media?: string[];
  /**
   * One pool filename, drawn at 40px to the left of the heading *and* the subheading — an app
   * icon standing beside the two lines that name the thing, where a `[filename]` token in the
   * heading puts a 20px logo inline in the words themselves. Optional and omitted where absent.
   *
   * Deliberately a field on the item and **not** a section-level setting, though only Personal
   * Projects uses it today. `sections[]` is homogeneous precisely so reordering it is safe, and a
   * treatment that switched on which section an item was in would be the `kind` discriminator
   * this content model already replaced with a shape. An item either names an icon or it does
   * not, in any section.
   *
   * Recorded rather than drawn: nothing on the site shows it today.
   */
  icon?: string;
};

/** A row in the pinned contact section. */
export type ContactItem = {
  id: string;
  platform: string;
  handle: string;
  url?: string;
};

/**
 * Whether a contact row is an address rather than a profile — which is what decides its pill's
 * whole treatment: wide, showing the address, and copying it on press, against a compact mark
 * that links out.
 *
 * The test is the URL's *scheme*, not the row's position or its label. That is the same choice
 * `section.key` makes over `section.label`: a rename or a reorder cannot invalidate it, where
 * "the first row" and "the one called Email" both can. It lives here beside the type, rather
 * than in one component, because the header's contact card, the footer and the home page all have
 * to make the same call for the same row.
 */
export function isAddressContact(item: ContactItem): boolean {
  return item.url?.startsWith('mailto:') ?? false;
}

/**
 * An orderable section. Every entry renders identically, which is what makes
 * reordering safe — see CONTENT-SCHEMA.md, "Fixed vs. orderable sections".
 */
export type CvSection = {
  /** Stable, machine-facing. Replaces the old hardcoded SECTION_MAP. */
  key: string;
  /** Free text, safe to rename — nothing branches on it. */
  label: string;
  items: CvItem[];
};

/** Pinned to the top of the page: header plus the About block. */
export type CvProfile = {
  displayName: string;
  byline?: string;
  /**
   * A sentence or two for a search result and a link preview: the `<meta name="description">`,
   * `og:description` and `twitter:description`. Plain text, with no `{...}` runs, and aim for
   * under about 150 characters with the availability, which the layout adds after it. Optional:
   * without it those three fall back to the byline, which is a job title rather than a description.
   */
  description?: string;
  /**
   * Where you are, shown in the footer. Takes `{...}` muted runs like the byline does —
   * "Tunisia {(GMT+1)}" sets the offset back from the place. Content rather than markup
   * because it is a fact about the person.
   */
  location?: string;
  /** Markdown. */
  about?: string;
  /**
   * A short status, drawn under the name in the header with a green dot — "Open to remote opportunities".
   * Content rather than markup because it is a fact about the person that changes, and omitted
   * when it is not true: the header then shows the byline in that slot instead, with no dot.
   */
  availability?: string;
  /** Filename in the public/media/ pool. */
  photo: string;
  /**
   * Pool filenames for a grid that teased the gallery on the old CV page. Recorded rather than
   * drawn: the home page's carousel shows the whole gallery instead.
   */
  galleryPreview?: string[];
  /**
   * The companies at the top of the home page, as tiles: each a name (the tile's tooltip and
   * accessible name) and a pool file, a square tile face (`*-tile.svg`). Ordered.
   */
  companies?: { name: string; tile: string }[];
};

/**
 * A case study — the facts about one that its page, the glow and `/llms.txt` read.
 *
 * **`slug` is the identity; there is deliberately no separate `id`.** It already has to be
 * unique (it names a file in the flat `content/case-studies/` directory) and stable (it is the
 * URL), so it serves as the React key too. A second `"id": "deeppcb"` beside it would write the
 * same word twice — the exact criticism CONTENT-SCHEMA.md levels at the dropped `role`/`org`
 * fields.
 *
 * `title` and `subtitle` are plain text, deliberately *not* `{...}` muted runs: each line is one
 * ink, and the muted convention is `profile.byline`'s and
 * `profile.location`'s.
 *
 * `logo` and `cover` name pool files. The logo is the study page's badge; the cover was the page
 * peeking out of the old CV's folder card, and is recorded rather than drawn.
 */
export type CaseStudy = {
  /** Names `content/case-studies/<slug>.md` and the route `/<slug>`. Unique among case studies. */
  slug: string;
  title: string;
  subtitle?: string;
  /**
   * A sentence for a search result and a link preview of the study's page, and for its Article
   * block. Plain text. Optional: without it they fall back to the subtitle, which is a list of
   * roles rather than a description of the page.
   */
  description?: string;
  /** The badge's fill and the page's accent — the product's own colour, so it is a hex literal, not a token. */
  color: string;
  /** Pool filename for the mark on the badge. Drawn as a white CSS mask. */
  logo?: string;
  /** Pool filename. Recorded rather than drawn. */
  cover?: string;
  /** A live build of the product, offered at the end of the study page. Never on the card. */
  demo?: CaseStudyDemo;
};

/**
 * A study's live demo. The page renders it as its own last section, after whatever the markdown
 * says, so it closes the document whether that is a finished write-up or the short version a
 * `<!-- draft -->` marker leaves showing.
 *
 * It is the page's to offer and not the card's: the card under "Case Studies" promises a write-up,
 * and a card that landed on an app instead was tried and reverted.
 */
export type CaseStudyDemo = {
  /** An absolute `https://` URL. Anything else warns and the section is not rendered. */
  url: string;
  /** One line under the link — what a visitor should know before opening it ("Optimized for desktop, mobile in progress"). */
  note?: string;
};

/** Pinned above `sections[]`. Its items are orderable; its position is not. */
export type CvCaseStudies = {
  label: string;
  items: CaseStudy[];
};

/** Pinned to the bottom. Its items are orderable; its position is not. */
export type CvContact = {
  label: string;
  items: ContactItem[];
};

export type CvFile = {
  version: number;
  profile: CvProfile;
  /** Optional: a CV with none simply renders no such section, and the ordinals shift back. */
  caseStudies?: CvCaseStudies;
  sections: CvSection[];
  contact: CvContact;
};

// ---------------------------------------------------------------------------
// Resolved shapes — what the loader hands to components
// ---------------------------------------------------------------------------

/** Matches the media shape Attachments.tsx and Lightbox.tsx already consume. */
export type ResolvedMedia = {
  type: MediaType;
  url: string;
  width: number;
  height: number;
  posterUrl: string | null;
  /** Resolved from `MediaAsset.framed`, where omitted means true. */
  framed: boolean;
  /** Resolved from `MediaAsset.floating`, where omitted means false. */
  floating: boolean;
  /**
   * What the picture shows, in the words of whoever referenced it: a markdown `![alt](file)`'s
   * alt, or a gallery entry's title. It belongs to the reference rather than to the file, so
   * `resolveMedia` never sets it; the caller that knows the words adds it. A thumbnail's
   * accessible name and the lightbox's `alt` read it, and without it both fall back to saying
   * only that there is a picture.
   */
  alt?: string;
};

/**
 * A resolved inline icon. Deliberately narrower than `ResolvedMedia`: an icon has no poster,
 * no mat and no lightbox, so carrying those fields would only invite the question of what
 * `framed` means on one.
 */
export type ResolvedIcon = {
  url: string;
  width: number;
  height: number;
  /**
   * The `-dark` sibling, when one is in the pool — a mark that disappears against a dark ground
   * needs a different file, not a filter. Null when there is none, in which case the one image
   * serves both themes. See `darkVariant`.
   */
  darkUrl: string | null;
};

/**
 * An item as `/llms.txt` reads it. The pool files an item names (`media`, `icon`) are left out:
 * nothing draws them.
 */
export type ResolvedItem = Omit<CvItem, 'media' | 'icon'>;

export type ResolvedSection = {
  key: string;
  label: string;
  items: ResolvedItem[];
};

export type ResolvedProfile = Omit<CvProfile, 'photo' | 'galleryPreview' | 'companies'> & {
  /** Absolute public URL. */
  profilePhoto: string;
  /** `companies` with each tile resolved to its URL; a tile missing from the pool is dropped. */
  companies: { name: string; tileUrl: string }[];
  /**
   * `byline` split into plain and muted runs — what actually renders. `byline` itself is the
   * brace-stripped plain string, which is what the metadata layer wants.
   */
  bylineSegments: MutedSegment[];
  /** `location` split the same way. Empty when none is authored. */
  locationSegments: MutedSegment[];
};

export type ResolvedContact = {
  label: string;
  items: ContactItem[];
};

/**
 * A case study with its logo resolved.
 *
 * `logoUrl` is a bare URL rather than a `ResolvedMedia`: the mark is painted as a CSS mask, so
 * nothing downstream wants its intrinsic size, its poster or its mat.
 */
export type ResolvedCaseStudy = Omit<CaseStudy, 'logo' | 'cover'> & {
  logoUrl: string | null;
};

export type ResolvedCaseStudies = {
  label: string;
  items: ResolvedCaseStudy[];
};

export type ResolvedCv = {
  profile: ResolvedProfile;
  /** Always present; `items` is empty when the CV has no case studies. */
  caseStudies: ResolvedCaseStudies;
  sections: ResolvedSection[];
  contact: ResolvedContact;
};

// ---------------------------------------------------------------------------
// Shared helpers
// ---------------------------------------------------------------------------

export const IMAGE_EXTS = ['jpg', 'jpeg', 'png', 'gif', 'webp', 'avif', 'svg', 'bmp'];
export const VIDEO_EXTS = ['mp4', 'webm', 'ogg', 'mov', 'avi'];

export function extensionOf(filename: string): string {
  return filename.toLowerCase().split('.').pop() ?? '';
}

export function inferMediaType(filename: string): MediaType | null {
  const ext = extensionOf(filename);
  if (IMAGE_EXTS.includes(ext)) return 'image';
  if (VIDEO_EXTS.includes(ext)) return 'video';
  return null;
}

// ---------------------------------------------------------------------------
// Inline icons in headings
// ---------------------------------------------------------------------------

/**
 * `[filename]` inside a heading names a pool image that belongs inline, exactly where it sits — so a
 * logo can go mid-title ("Product Designer at [instadeep.webp] InstaDeep") rather than only before
 * it. The conversation draws it as a tile; the plain heading `/llms.txt` prints leaves it out.
 *
 * Square brackets are safe here because a heading is rendered as plain text, not markdown. If
 * headings ever become markdown this collides with link syntax and the delimiter has to change.
 *
 * Built fresh on each call rather than held at module scope: a `g` regex carries `lastIndex`
 * between uses, which would make a shared instance skip tokens depending on who ran it last.
 */
function tokenPattern(): RegExp {
  return /\[([^[\]\n]+)\]/g;
}

export type HeadingPart =
  | { kind: 'text'; text: string }
  | { kind: 'token'; file: string };

/** Split a heading into literal text and icon tokens. */
export function splitHeading(heading: string): HeadingPart[] {
  const parts: HeadingPart[] = [];
  const pattern = tokenPattern();
  let last = 0;

  for (let m = pattern.exec(heading); m !== null; m = pattern.exec(heading)) {
    if (m.index > last) parts.push({ kind: 'text', text: heading.slice(last, m.index) });
    parts.push({ kind: 'token', file: m[1].trim() });
    last = m.index + m[0].length;
  }
  if (last < heading.length) parts.push({ kind: 'text', text: heading.slice(last) });

  return parts;
}

/**
 * Every `![alt](file)` in a stretch of markdown, in document order — the pool references a case
 * study and the home page's conversation hold in prose. One parser for both, so a fix to what counts
 * as a reference cannot reach one and miss the other.
 *
 * Only bare filenames count. An absolute or protocol-relative URL is somebody else's file, and
 * is not in the pool. The regex is
 * rebuilt per call for the `lastIndex` reason above.
 */
export function markdownImageFiles(markdown: string): string[] {
  return markdownImages(markdown).map((image) => image.file);
}

/**
 * The same references with the alt text each was written with, for `/llms.txt`, which names the
 * conversation's pictures by what they show. `markdownImageFiles` is this with the alt dropped,
 * so the two cannot disagree about what counts.
 */
export function markdownImages(markdown: string): { alt: string; file: string }[] {
  const pattern = /!\[([^\]]*)\]\(\s*([^)\s]+)(?:\s+"[^"]*")?\s*\)/g;
  const images: { alt: string; file: string }[] = [];
  for (let match = pattern.exec(markdown); match !== null; match = pattern.exec(markdown)) {
    const src = match[2];
    if (/^[a-z][a-z0-9+.-]*:/i.test(src) || src.startsWith('/')) continue;
    images.push({ alt: match[1].trim(), file: src });
  }
  return images;
}

/**
 * The dark-theme sibling of an icon filename: `-dark` before the extension, so
 * `rive-logo.svg` pairs with `rive-logo-dark.svg`.
 *
 * A convention rather than a second field, because the pairing is a fact about the files and
 * authoring it twice invites the two halves to disagree. Nothing is required to exist — the
 * caller checks the registry and simply gets no variant when there is none.
 */
export function darkVariant(file: string): string | null {
  const dot = file.lastIndexOf('.');
  if (dot <= 0) return null;

  const stem = file.slice(0, dot);
  // Already a dark file — deriving again would look for `-dark-dark`.
  if (stem.endsWith('-dark')) return null;

  return `${stem}-dark${file.slice(dot)}`;
}

// ---------------------------------------------------------------------------
// Muted runs in free text
// ---------------------------------------------------------------------------

/**
 * `{...}` in an authored string renders that run in the muted grey — "Product Designer
 * {& Engineer}" sets the second half back so the first reads as the primary role, and
 * "Tunisia {(GMT+1)}" does the same for the footer's offset.
 *
 * Named for the treatment rather than for the byline it was written for, because two fields
 * use it now. Anything else that wants the same thing should reuse it rather than grow a
 * second delimiter.
 *
 * Braces rather than the heading's square brackets, and that is not arbitrary: the two tokens
 * mean different things and both are authored by hand, so a shared delimiter would make
 * "[Engineer]" silently a missing-image reference instead of a muted span. Braces are also
 * absent from every byline this CV is likely to carry, where brackets are not.
 *
 * Built fresh on each call for the same reason `tokenPattern` is — a `g` regex carries
 * `lastIndex` between uses and a shared instance would skip tokens depending on who ran last.
 */
function mutedPattern(): RegExp {
  return /\{([^{}\n]*)\}/g;
}

export type MutedSegment = { kind: 'text' | 'muted'; text: string };

/**
 * Split an authored string into plain and muted runs. Pure and dependency-free, matching
 * `splitHeading`.
 */
export function splitMuted(text: string): MutedSegment[] {
  const segments: MutedSegment[] = [];
  const pattern = mutedPattern();
  let last = 0;

  for (let m = pattern.exec(text); m !== null; m = pattern.exec(text)) {
    if (m.index > last) segments.push({ kind: 'text', text: text.slice(last, m.index) });
    if (m[1]) segments.push({ kind: 'muted', text: m[1] });
    last = m.index + m[0].length;
  }
  if (last < text.length) segments.push({ kind: 'text', text: text.slice(last) });

  return segments;
}

/**
 * An authored string with its braces removed — the plain text.
 *
 * This is the half that is easy to forget and expensive to get wrong: the byline is also in the
 * home page's `<title>`, its `og:title` and its `twitter:title`, and stands in for the description
 * when `profile.description` is absent (see `layout.tsx`), so without stripping, a literal `{`
 * would ship into the search result and the social card.
 */
export function plainText(text?: string): string {
  if (!text) return '';
  return splitMuted(text)
    .map((s) => s.text)
    .join('');
}

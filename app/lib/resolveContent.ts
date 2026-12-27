import type {
  CaseStudy,
  CvItem,
  CvProfile,
  MediaAsset,
  ResolvedCaseStudy,
  ResolvedIcon,
  ResolvedItem,
  ResolvedMedia,
  ResolvedProfile,
} from './contentTypes';
import { darkVariant, inferMediaType, plainText, splitHeading, splitMuted } from './contentTypes';
import type { GalleryEntry, GalleryItem } from './galleryTypes';

/**
 * Turning authored JSON into the shapes the components render — with **no filesystem access**.
 * Which files exist, what a missing dimension means, how tags are normalised: all of it is decided
 * here, once, for every loader.
 *
 * The one half that needs disk is the URL, which carries a hash of the file's bytes. That is
 * injected (`AssetUrlFn`, `assetUrl` in `mediaRegistry.ts`), so nothing here imports `fs`, `path` or
 * `crypto`. A bad reference is reported with `console.warn`, which lands in the build log.
 */

/** How a pool filename becomes a URL. See the note above — this is the only fs-shaped seam. */
export type AssetUrlFn = (file: string) => string;

/**
 * Turn a filename reference into something a component can render. Returns null — with a
 * warning naming the referrer — rather than throwing, so one bad reference cannot fail a whole
 * export.
 */
export function resolveMedia(
  file: string,
  assets: Record<string, MediaAsset>,
  urlFor: AssetUrlFn,
  referrer: string
): ResolvedMedia | null {
  const asset = assets[file];
  if (!asset) {
    console.warn(`${referrer}: "${file}" is not in content/media.json, skipping`);
    return null;
  }

  const type = asset.type ?? inferMediaType(file);
  if (!type) {
    console.warn(`${referrer}: cannot determine media type for "${file}", skipping`);
    return null;
  }
  if (!asset.width || !asset.height) {
    // Without dimensions the aspect-ratio box collapses and the layout shifts.
    console.warn(`media.json: "${file}" is missing width/height, skipping`);
    return null;
  }

  return {
    type,
    url: urlFor(file),
    width: asset.width,
    height: asset.height,
    posterUrl: asset.poster ? urlFor(asset.poster) : null,
    // Omitted means matted — see MediaAsset.framed. Only an explicit false opts out, so
    // every asset authored before the flag keeps the treatment it had.
    framed: asset.framed !== false,
    // The mirror of the above: omitted means *not* floating, so only an explicit true opts
    // in. See MediaAsset.floating.
    floating: asset.floating === true,
  };
}

/**
 * A pool filename as an icon: a picture with no poster, no mat and no lightbox, plus whichever
 * `-dark` sibling the registry happens to hold.
 *
 * The conversation's icons and the hero's company tiles go through here, and a heading's tokens are
 * checked by it. Returns null for anything unrenderable; the caller decides what to show instead.
 */
export function resolveIcon(
  file: string,
  assets: Record<string, MediaAsset>,
  urlFor: AssetUrlFn,
  referrer: string
): ResolvedIcon | null {
  const resolved = resolveMedia(file, assets, urlFor, referrer);
  if (!resolved) return null;
  if (resolved.type !== 'image') {
    console.warn(`${referrer}: "${file}" is not an image, skipping`);
    return null;
  }

  // The dark sibling is looked up in the registry rather than probed on disk, so an
  // unregistered file is correctly treated as absent: it could not be served anyway.
  const dark = darkVariant(file);

  return {
    url: resolved.url,
    width: resolved.width,
    height: resolved.height,
    darkUrl: dark && assets[dark] ? urlFor(dark) : null,
  };
}

/**
 * A heading as plain text, its `[filename]` tokens dropped: what `/llms.txt` lists an item under.
 *
 * A token that does not resolve stays as its literal text rather than vanishing, so a typo is
 * visible where it was made as well as in the build log.
 */
export function plainHeading(
  heading: string | undefined,
  assets: Record<string, MediaAsset>,
  urlFor: AssetUrlFn,
  referrer: string
): string {
  if (!heading) return '';

  return splitHeading(heading)
    .map((part) => {
      if (part.kind === 'text') return part.text;
      return resolveIcon(part.file, assets, urlFor, `${referrer} heading icon`) ? '' : `[${part.file}]`;
    })
    .join('')
    // Collapse the whitespace a removed token leaves behind, so a label does not carry a double
    // space where a logo used to be.
    .replace(/\s{2,}/g, ' ')
    .trim();
}

/** One item in an orderable section, with its heading as plain text. */
export function resolveItem(
  item: CvItem,
  assets: Record<string, MediaAsset>,
  urlFor: AssetUrlFn,
  sectionKey: string
): ResolvedItem {
  // `media` and `icon` are destructured out because `...rest` is spread verbatim, and both are bare
  // filenames that nothing downstream draws.
  // eslint-disable-next-line @typescript-eslint/no-unused-vars
  const { media, icon, ...rest } = item;
  return {
    ...rest,
    heading: plainHeading(item.heading, assets, urlFor, `cv.json ${sectionKey}/${item.id}`),
  };
}

/**
 * The pinned profile block. `byline` and `location` come back brace-stripped because that is
 * what the metadata layer reads — the braces render through the `*Segments` fields instead.
 * Writing the raw string into metadata would ship a literal `{` into the search result and the
 * social card.
 */
export function resolveProfile(
  profile: CvProfile,
  assets: Record<string, MediaAsset>,
  urlFor: AssetUrlFn
): ResolvedProfile {
  return {
    displayName: profile.displayName,
    byline: plainText(profile.byline),
    bylineSegments: splitMuted(profile.byline ?? ''),
    ...(profile.description?.trim() ? { description: profile.description.trim() } : {}),
    location: plainText(profile.location),
    locationSegments: splitMuted(profile.location ?? ''),
    about: profile.about,
    ...(profile.availability?.trim() ? { availability: profile.availability.trim() } : {}),
    profilePhoto: urlFor(profile.photo),
    // An icon like any other, so a tile is held to the same image and dimension rules.
    companies: (profile.companies ?? []).flatMap((company) => {
      const tile = resolveIcon(company.tile, assets, urlFor, 'cv.json: profile.companies');
      return tile ? [{ name: company.name, tileUrl: tile.url }] : [];
    }),
  };
}

/**
 * A colour that is safe to hand to an SVG `fill`.
 *
 * The value is authored free text, and the failure it guards against is quiet rather than loud:
 * a malformed hex does not throw, it silently paints the badge black. So an unrecognised value
 * warns and falls back to the page's own ink, which reads as deliberate rather than broken.
 *
 * Hex only. The colour is a brand fact — one flat value per product — and accepting
 * arbitrary CSS colour syntax here would widen what a content file can inject into an attribute
 * for no authoring benefit.
 */
const HEX_COLOR = /^#(?:[0-9a-f]{3}|[0-9a-f]{4}|[0-9a-f]{6}|[0-9a-f]{8})$/i;

/** The fill a case study falls back to when its colour cannot be read. */
export const FALLBACK_STUDY_COLOR = 'var(--foreground-primary)';

/**
 * One case study, with its logo resolved through the registry.
 *
 * The logo comes back as a bare URL: it is painted as a CSS mask, so nothing downstream wants
 * its intrinsic size. It still goes *through* `resolveMedia` rather than straight through
 * `urlFor`, because that is what checks the file is actually registered — an unregistered name
 * would otherwise reach the stylesheet as a `url()` that quietly masks everything away, leaving
 * a blank badge and no warning.
 *
 * A `demo` whose `url` is not an absolute `https:` URL is dropped with a warning. It lands in an
 * `href`, where a typo fails nothing — it ships a link to a relative path on this site, or a
 * `javascript:` URL from a bad paste.
 */
export function resolveCaseStudy(
  entry: CaseStudy,
  assets: Record<string, MediaAsset>,
  urlFor: AssetUrlFn
): ResolvedCaseStudy {
  // `cover` is destructured out for the reason `media` is in `resolveItem`.
  // eslint-disable-next-line @typescript-eslint/no-unused-vars
  const { logo, cover, demo, ...rest } = entry;
  const referrer = `cv.json caseStudies/${entry.slug}`;

  const logoMedia = logo ? resolveMedia(logo, assets, urlFor, referrer) : null;

  let color = entry.color;
  if (!HEX_COLOR.test(color ?? '')) {
    console.warn(`${referrer}: color "${color}" is not a hex value, falling back to the page's ink`);
    color = FALLBACK_STUDY_COLOR;
  }

  const demoOk = demo !== undefined && isHttpsUrl(demo.url);
  if (demo !== undefined && !demoOk) {
    console.warn(`${referrer}: demo url "${demo.url}" is not an absolute https URL — skipping the demo`);
  }

  return {
    ...rest,
    ...(demoOk ? { demo } : {}),
    color,
    logoUrl: logoMedia?.url ?? null,
  };
}

function isHttpsUrl(value: unknown): boolean {
  if (typeof value !== 'string') return false;
  try {
    return new URL(value).protocol === 'https:';
  } catch {
    return false;
  }
}

/**
 * Tags are hand-authorable free text, so the array can arrive with blank strings, repeats, or
 * — from a bad edit — not be an array at all. Normalising here is what lets `GalleryItem.tags`
 * be a plain `string[]` that the component maps over without re-checking anything, and what
 * makes the rendered tag safe to use as a React key.
 *
 * A `Set` both dedupes and preserves authored order. A malformed value warns and renders
 * nothing rather than failing the build — the same call the loader already makes for a missing
 * file, since one bad label is not worth blocking a deploy over.
 */
export function resolveTags(raw: unknown, id: string): string[] {
  if (raw === undefined) return [];
  if (!Array.isArray(raw)) {
    console.warn(`gallery.json: "${id}" has a non-array "tags", ignoring it`);
    return [];
  }

  const tags = new Set<string>();
  for (const tag of raw) {
    if (typeof tag !== 'string') continue;
    const trimmed = tag.trim();
    if (trimmed) tags.add(trimmed);
  }
  return [...tags];
}

/** One gallery entry, resolved against the pool. Null for anything unrenderable. */
export function resolveGalleryEntry(
  entry: GalleryEntry,
  index: number,
  assets: Record<string, MediaAsset>,
  urlFor: AssetUrlFn
): GalleryItem | null {
  if (!entry.file) {
    console.warn(`gallery.json: item at index ${index} has no "file", skipping`);
    return null;
  }
  if (!entry.id) {
    console.warn(`gallery.json: "${entry.file}" has no "id", skipping`);
    return null;
  }

  const media = resolveMedia(entry.file, assets, urlFor, `gallery.json ${entry.id}`);
  if (!media) return null;

  return {
    id: entry.id,
    type: media.type,
    url: media.url,
    width: media.width,
    height: media.height,
    title: entry.title ?? null,
    caption: entry.caption ?? null,
    date: entry.date ?? null,
    tags: resolveTags(entry.tags, entry.id),
    posterUrl: media.posterUrl,
    floating: media.floating,
  };
}

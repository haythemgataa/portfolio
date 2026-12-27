import { promises as fs } from 'fs';
import { join } from 'path';
import { darkVariant, markdownImageFiles, markdownImages, type CvItem, type ResolvedIcon, type ResolvedMedia } from './contentTypes';
import { readCvFile } from './contentLoader';
import {
  PLATFORM_TILES,
  conversationIcons,
  parseConversation,
  tileVariant,
  type ConversationMessage,
} from './conversation';
import { MEDIA_DIR, assetUrl, loadMediaRegistry, resolveAsset } from './mediaRegistry';
import { resolveIcon } from './resolveContent';
import { IS_PRODUCTION_DEPLOY } from './site';

const CONVERSATION_PATH = join(process.cwd(), 'content', 'conversation.md');
const CASE_STUDIES_DIR = join(process.cwd(), 'content', 'case-studies');

/**
 * `content/conversation.md` as written, or null when there is none. `loadConversation` is what
 * reads it for the page; `/llms.txt` reads it again for the pictures' alt text reference by
 * reference, where the page's payload carries one alt per file (see `markdownImages`).
 */
export function readConversationFile(): Promise<string | null> {
  return fs.readFile(CONVERSATION_PATH, 'utf8').catch(() => null);
}

/**
 * Which of these `study="…"` slugs name a case study that exists. A button to a 404 is worse than
 * no button, the rule `cv.json`'s case study cards follow; and a slug is only looked up on disk if
 * it is shaped like one, so a stray `../` cannot reach outside the directory.
 */
async function existingStudies(slugs: string[]): Promise<Set<string>> {
  const found = await Promise.all([...new Set(slugs)].map(async (slug) => {
    const ok = /^[a-z0-9][a-z0-9-]*$/.test(slug)
      && await fs.access(join(CASE_STUDIES_DIR, `${slug}.md`)).then(() => true, () => false);
    if (!ok) console.warn(`conversation.md: study="${slug}" has no content/case-studies/${slug}.md, no button drawn`);
    return ok ? [slug] : [];
  }));
  return new Set(found.flat());
}

/**
 * Several entries' years as one span: the earliest year to the latest, or "Now" if any is ongoing.
 * Month precision is dropped on purpose — "2021 — 2022" says what a merged message covers, where
 * "Sep 2021 — Jun 2022" next to a year-only entry would read as a mistake.
 */
function spanOf(years: Array<string | undefined>): string | undefined {
  const numbers = years.flatMap((year) => (year?.match(/\d{4}/g) ?? []).map(Number));
  if (!numbers.length) return undefined;
  const first = Math.min(...numbers);
  const last = Math.max(...numbers);
  if (years.some((year) => year && /now|present/i.test(year))) return `${first} — Now`;
  return first === last ? `${first}` : `${first} — ${last}`;
}

/** Every item in `cv.json`'s sections, by id — what a `cv="…"` marker names. */
async function cvItems(): Promise<Map<string, CvItem>> {
  // `loadProfileData` is what reports a broken cv.json; here a missing one only means no details.
  const cv = await readCvFile().catch(() => null);
  const items = new Map<string, CvItem>();
  for (const section of cv?.sections ?? []) {
    for (const item of section.items ?? []) items.set(item.id, item);
  }
  return items;
}

/**
 * How a logo is drawn as a tile, decided from the file itself:
 *
 * - `mask`: a single-colour vector mark. The tile is filled with that colour and the mark is drawn
 *   white on it, the way an app icon sets a logo — the colour is read from the SVG's own fill, so
 *   adding a logo needs no colour authored anywhere.
 * - `full`: a vector mark of several colours (Figma's), which a single fill would flatten. The mark
 *   is drawn as it is, on a near-black tile, which is how its own app icon does it.
 * - `image`: a raster file, which here is an app icon already — drawn as itself, no tile around it.
 * - `file`: a hand-edited tile, `<name>-tile.svg` beside the logo (see `tileVariant`), drawn as it
 *   is, and nothing about it is read from the logo.
 */
export type TileStyle =
  | { kind: 'mask'; color: string }
  | { kind: 'full' }
  | { kind: 'image' }
  | { kind: 'file'; url: string };

export type ResolvedConversation = {
  messages: ConversationMessage[];
  /**
   * Every image and work the messages name, keyed by the filename they name it by, each with the
   * alt text it was written with. That is a few KB in the page's payload, for the thumbnails'
   * accessible names and the lightbox's `alt`: until December 2026 the page was sent no alt at
   * all, and a row read as "InstaDeep, view image 3 of 8" eight times.
   */
  media: Record<string, ResolvedMedia>;
  /**
   * The `-dark` sibling of an image the messages name, when the pool has one, keyed by the light
   * file: its URL. A link card's screen is drawn from it on a dark page (see `LinkCard`); nothing
   * else reads it, so a row or the lightbox still shows the file the markdown names.
   */
  darkMedia: Record<string, string>;
  /** Every `[file]` icon token, keyed the same way. A token missing here stays literal text. */
  icons: Record<string, ResolvedIcon>;
  /** How each icon is drawn as a tile, keyed the same way. */
  tiles: Record<string, TileStyle>;
  /** Hand-edited tiles for links that name no logo, keyed by platform (and `Email`): their URLs. */
  platformTiles: Record<string, string>;
};

/** Fills that are not a brand colour: unpainted, and white (in these files, only clip-path rects). */
const NOT_A_COLOUR = /^(none|transparent|currentcolor|white|#fff|#ffffff)$/i;

/**
 * A logo's tile, read from its bytes. An SVG's distinct paint colours decide it: one is the tile's
 * colour, several mean the mark keeps its own. A file that cannot be read falls back to a neutral
 * dark tile rather than failing the build.
 */
async function tileFor(file: string, assets: Record<string, unknown>): Promise<TileStyle> {
  if (!file.toLowerCase().endsWith('.svg')) return { kind: 'image' };
  const edited = tileVariant(file);
  if (edited && assets[edited]) return { kind: 'file', url: assetUrl(edited) };
  return composedTile(file);
}

async function composedTile(file: string): Promise<TileStyle> {
  let svg = '';
  try {
    svg = await fs.readFile(join(MEDIA_DIR, file), 'utf8');
  } catch {
    return { kind: 'mask', color: '#111827' };
  }
  const colours = new Set(
    [...svg.matchAll(/\b(?:fill|stop-color)\s*[=:]\s*"?([^";\s>]+)/gi)]
      .map((m) => m[1].toLowerCase())
      .filter((value) => !NOT_A_COLOUR.test(value)),
  );
  if (colours.size > 1) return { kind: 'full' };
  const [colour] = colours;
  return { kind: 'mask', color: colour === 'black' ? '#000' : colour ?? '#111827' };
}

/**
 * The home page's conversation with every pool reference resolved, so the client component that
 * draws it only ever maps filenames to finished URLs — the same split `RichText` gets from a case
 * study page, and for the same reason: the registry and the build warnings belong on the server.
 *
 * A missing file yields an empty conversation rather than failing the build; the page then shows
 * the header and nothing under it, which is the honest rendering of "nothing written yet".
 */
export async function loadConversation(): Promise<ResolvedConversation> {
  const [markdown, items, assets] = await Promise.all([
    readConversationFile().then((text) => {
      if (text === null) console.warn('content/conversation.md not found, rendering an empty conversation');
      return text ?? '';
    }),
    cvItems(),
    loadMediaRegistry(),
  ]);

  // A `draft` message is for looking at in development and on previews — a placeholder
  // testimonial, a reply still being written — and never reaches the production build.
  const parsed = parseConversation(markdown).filter((message) => !(IS_PRODUCTION_DEPLOY && message.draft));
  const studies = await existingStudies(
    parsed.flatMap((message) => (message.kind === 'text' && message.study ? [message.study] : [])),
  );

  const messages = parsed
    .map((message): ConversationMessage => {
      if (message.kind !== 'text' || !message.study || studies.has(message.study)) return message;
      const rest = { ...message };
      delete rest.study;
      return rest;
    })
    .map((message): ConversationMessage => {
      if (message.kind !== 'text') return message;
      // A `<!-- thread -->` block's text is folded into `details` here, so the page is sent the
      // thread once. For a message with no CV entry it is the whole of it.
      const { threadText, ...rest } = message;
      if (!rest.cv) return threadText && !rest.noThread ? { ...rest, details: threadText } : rest;
      // A message that names CV entries takes their dates and bullet points from them, so the chat
      // and the CV cannot disagree about either. An id that names nothing is a typo worth a
      // warning, and the message still renders, just without it.
      const named = rest.cv.split(',').map((id) => id.trim()).filter(Boolean);
      const found = named.flatMap((id) => {
        const item = items.get(id);
        if (!item) console.warn(`conversation.md: cv="${id}" is not an item in content/cv.json`);
        return item ? [item] : [];
      });
      if (!found.length) return rest;
      const time = rest.time ?? (found.length === 1 ? found[0].year : spanOf(found.map((item) => item.year)));
      // `nothread`: the entry's dates, and nothing for a thread to hold.
      if (rest.noThread) return { ...rest, ...(time ? { time } : {}) };
      // One entry's bullets are shown as they are; several are grouped under each entry's heading,
      // so it stays clear which bullet belongs to which role.
      const described = found.filter((item) => item.description);
      const parts = described.length === 1 && found.length === 1
        ? [{ cv: described[0].id, text: described[0].description as string }]
        : described.map((item) => ({
          cv: item.id,
          text: `**${item.heading ?? item.id}**${item.year ? ` · ${item.year}` : ''}\n\n${item.description}`,
        }));
      const thread = [...parts.map((part) => part.text), threadText].filter(Boolean).join('\n\n');
      return {
        ...rest,
        ...(time ? { time } : {}),
        ...(thread ? { details: thread } : {}),
        // Split only where something is placed under an entry; otherwise the thread is one text.
        ...(rest.threadWorksByEntry && parts.length
          ? { detailParts: threadText ? [...parts, { cv: '', text: threadText }] : parts }
          : {}),
      };
    });

  const media: Record<string, ResolvedMedia> = {};
  const darkMedia: Record<string, string> = {};
  const icons: Record<string, ResolvedIcon> = {};

  // The alt each picture was written with, read from the whole file rather than message by
  // message: a `works` block is parsed down to filenames, and a file named twice keeps the first
  // alt that says something.
  const alts: Record<string, string> = {};
  for (const { file, alt } of markdownImages(markdown)) {
    if (alt && !alts[file]) alts[file] = alt;
  }

  for (const message of messages) {
    const prose = message.kind === 'text' ? `${message.text}\n\n${message.details ?? ''}` : '';
    const files = message.kind === 'works'
      ? message.works
      : [
        ...markdownImageFiles(prose),
        ...(message.stackWorks ?? []),
        ...(message.threadWorks ?? []),
        ...Object.values(message.threadWorksByEntry ?? {}).flat(),
      ];
    for (const file of files) {
      if (media[file]) continue;
      const resolved = resolveAsset(file, assets, 'conversation.md');
      if (!resolved) continue;
      media[file] = alts[file] ? { ...resolved, alt: alts[file] } : resolved;
      // Found by convention, like an icon's: nothing names it, so a missing one is not a warning.
      const dark = resolved.type === 'image' ? darkVariant(file) : null;
      if (dark && assets[dark]) darkMedia[file] = assetUrl(dark);
    }
    if (message.kind === 'works') continue;
    // A forwarded message's avatar is a small picture with no lightbox: an icon, like a logo.
    const avatar = message.forwarded?.avatar;
    for (const file of [...conversationIcons(prose), ...(avatar ? [avatar] : [])]) {
      if (icons[file]) continue;
      const resolved = resolveIcon(file, assets, assetUrl, 'conversation.md');
      if (resolved) icons[file] = resolved;
    }
  }

  // Each icon's tile reads its file, so they are read together; keyed in the icons' order, so the
  // page's payload is the same from one build to the next.
  const tiles: Record<string, TileStyle> = Object.fromEntries(await Promise.all(
    Object.keys(icons).map(async (file) => [file, await tileFor(file, assets)] as const),
  ));

  const platformTiles: Record<string, string> = {};
  for (const [platform, tile] of Object.entries(PLATFORM_TILES)) {
    if (assets[tile]) platformTiles[platform] = assetUrl(tile);
  }

  return { messages, media, darkMedia, icons, tiles, platformTiles };
}

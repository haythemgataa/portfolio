/**
 * The home page's conversation — `content/conversation.md` — parsed into messages.
 *
 * The file is markdown split by a marker comment on a line of its own:
 *
 *   <!-- visitor -->                  a message from the reader, drawn on the right
 *   <!-- me -->                       a message from Haythem, drawn on the left
 *   <!-- me cv="item-id" -->          a message about a CV entry: its `year` is shown under the
 *                                     bubble like a send time, and its `description` sits behind a
 *                                     thread button. Both come from `cv.json`, so the bullets the
 *                                     Studio edits are the bullets the chat shows.
 *   <!-- me cv="a, b" -->             several CV entries in one message: their years become one
 *                                     span, and their bullets are grouped under their headings
 *   <!-- me time="2020 — 2022" -->    a time under the bubble, written here (overrides the CV's)
 *   <!-- works label="InstaDeep" -->  images for the reply before it: one `![alt](file)` per line,
 *                                     stacked in its bubble and spread into a row when its thread
 *                                     opens. The label is how the thumbnails are announced. After
 *                                     anything but a reply of mine, it stays a row of its own.
 *   <!-- works in="thread" -->        the same images, shown only inside the previous message's
 *                                     thread, with no stack in the bubble
 *   <!-- works in="thread" cv="id" --> in a message about several entries, the images go under
 *                                     that entry's bullets rather than after all of them
 *   <!-- me cv="…" continues -->      a new CV entry that carries on the run before it instead of
 *                                     starting a new one: no pause, tight corners, one tail
 *   <!-- me cv="…" nothread -->       no thread: the entry's dates without its bullets, and no
 *                                     thread button. Its stacked pictures spread into their row on a
 *                                     press, instead of opening the lightbox
 *   <!-- thread -->                   markdown added to the previous message's thread, after any
 *                                     bullets its CV entry brings
 *   <!-- me study="deeppcb" -->       the thread button opens that case study instead of a thread:
 *                                     "View case study", a link to `/deeppcb`. It replaces the
 *                                     thread, so any bullets or thread images the message would
 *                                     otherwise have are not shown. A slug with no
 *                                     `content/case-studies/<slug>.md` warns and draws no button
 *   <!-- me forwarded="Name" role="Role at Company" source="LinkedIn" avatar="file.webp" -->
 *                                     a forwarded message: someone else's words, quoted, with who
 *                                     they are above them — a testimonial in the chat's own form.
 *                                     Its body is their words verbatim, in plain paragraphs, and
 *                                     `==the best part==` inside one paragraph is all the card shows
 *                                     until it is pressed (see `forwardedQuote`)
 *
 * Any marker can carry the bare word `draft`: that message is shown in development and on preview
 * deploys and left out of production builds, so a placeholder cannot ship by accident.
 *
 * Markdown rather than strings in `cv.json`, because a long reply with paragraphs, quotes and
 * links is exactly what a JSON string is worst at holding. Comments as the separators because they
 * are invisible in any other markdown viewer, where the file still reads as the conversation — the
 * same reason a case study's `<!-- draft -->` is a comment.
 *
 * Inside a text message, on top of ordinary markdown:
 *
 *   [logo.svg]                  a pool image drawn inline as an icon, like a heading's token
 *   [label](url)                a link, drawn as a tag
 *   [[logo.svg] label](url)     a tag with an icon
 *   [label](mailto:…)           a tag that copies the address
 *   `label`                     a tag that is not a link
 *   ![alt](file.webp)           an inline thumbnail that opens in the lightbox
 *   a link alone on its line    a link card, like a chat app's preview: the text is the title,
 *                               the link's "title" its description, the host underneath
 *
 * Pure and dependency-free, because two callers need it and only one can read disk: the page
 * loader resolves what it names, and the Studio's reference counter has to know which pool files
 * it holds without rendering anything.
 */

import { IMAGE_EXTS, darkVariant, markdownImageFiles } from './contentTypes';

export type ConversationSender = 'visitor' | 'me';

/** Whose words a forwarded message carries. */
export type Forwarded = {
  name: string;
  role?: string;
  /** Where it was forwarded from, e.g. "LinkedIn". */
  source?: string;
  /** A pool image of them. Without one, their initials are drawn. */
  avatar?: string;
};

export type ConversationMessage =
  | {
    kind: 'text';
    from: ConversationSender;
    text: string;
    /** A `cv.json` item id: where the time and the details come from. */
    cv?: string;
    /** Shown under the bubble like a send time. */
    time?: string;
    /** Markdown behind the thread button. Filled in by the loader from the `cv` entry. */
    details?: string;
    /**
     * The same thread split by entry, for a message about several: each entry's heading and bullets
     * as its own part, so images placed under one entry (`threadWorksByEntry`) can sit there.
     */
    detailParts?: { cv: string; text: string }[];
    /** Images stacked in the bubble, from a `<!-- works -->` block after it; a row when open. */
    stackWorks?: string[];
    /** How those images are announced. */
    stackLabel?: string;
    /** Images shown inside the thread, from a `<!-- works in="thread" -->` block after it. */
    threadWorks?: string[];
    /** How those images are announced. */
    threadLabel?: string;
    /** Thread images placed under one entry's bullets, by its `cv` id (`<!-- works cv="id" -->`). */
    threadWorksByEntry?: Record<string, string[]>;
    /** Carries on the run before it although it is about a new CV entry (`continues`). */
    continues?: boolean;
    /** No thread (`nothread`): no details, no button, and the pile spreads on a press. */
    noThread?: boolean;
    /** Markdown from a `<!-- thread -->` block, added to the thread after `details`. */
    threadText?: string;
    /** A case study's slug (`study="…"`): the thread button links to it in place of a thread. */
    study?: string;
    forwarded?: Forwarded;
    draft?: boolean;
  }
  | { kind: 'works'; from: 'me'; works: string[]; label?: string; draft?: boolean };

const MARKER = /^<!--\s*(visitor|me|works|thread)\b(.*?)-->$/;

/** `key="value"` or `key=value` pairs from a marker, and bare words like `draft` as `"true"`. */
function attributesOf(source: string): Record<string, string> {
  const attributes: Record<string, string> = {};
  const pairs = /([a-z]+)\s*=\s*(?:"([^"]*)"|(\S+))/gi;
  for (const m of source.matchAll(pairs)) {
    attributes[m[1].toLowerCase()] = (m[2] ?? m[3]).trim();
  }
  for (const word of source.replace(pairs, ' ').match(/[a-z]+/gi) ?? []) {
    attributes[word.toLowerCase()] = 'true';
  }
  return attributes;
}

/** Extensions a `[token]` may name to be read as an icon rather than as literal brackets. */
const ICON_EXTENSIONS = IMAGE_EXTS.join('|');

/**
 * `[file.ext]` as a standalone token. Built per call: a shared `g` regex carries `lastIndex`
 * between uses, the trap `tokenPattern()` in `contentTypes.ts` documents.
 *
 * Narrower than a heading's token on purpose. A heading is plain text, so any `[...]` there can
 * be an icon; a message is prose, where brackets are ordinary punctuation, so only something that
 * looks like a pool filename counts.
 */
export function iconTokenPattern(): RegExp {
  return new RegExp(`\\[([A-Za-z0-9][\\w.-]*\\.(?:${ICON_EXTENSIONS}))\\]`, 'g');
}

export function parseConversation(markdown: string): ConversationMessage[] {
  const messages: ConversationMessage[] = [];
  let marker: string | null = null;
  let attributes: Record<string, string> = {};
  let lines: string[] = [];

  const flush = () => {
    if (marker === null) return;
    const body = lines.join('\n').trim();
    lines = [];
    if (!body) return;
    const draft = attributes.draft === 'true' ? { draft: true } : {};
    const previous = messages[messages.length - 1];
    if (marker === 'thread') {
      // Text for the thread of the reply before it; without one, there is no thread to add to.
      if (previous?.kind === 'text' && previous.from === 'me') {
        previous.threadText = previous.threadText ? `${previous.threadText}\n\n${body}` : body;
      }
      return;
    }
    if (marker === 'works') {
      const works = markdownImageFiles(body);
      // A row meant for the thread joins the reply before it. Anything else it could follow — the
      // reader, another row, nothing — has no thread, so the row stays a row.
      if (attributes.in === 'thread' && previous?.kind === 'text' && previous.from === 'me' && works.length) {
        if (attributes.cv) {
          const byEntry = previous.threadWorksByEntry ?? {};
          byEntry[attributes.cv] = [...(byEntry[attributes.cv] ?? []), ...works];
          previous.threadWorksByEntry = byEntry;
        } else {
          previous.threadWorks = [...(previous.threadWorks ?? []), ...works];
        }
        if (attributes.label) previous.threadLabel = attributes.label;
        return;
      }
      // Any other row after a reply of mine is that reply's pictures: a stack in its bubble.
      if (previous?.kind === 'text' && previous.from === 'me' && !previous.forwarded && works.length) {
        previous.stackWorks = [...(previous.stackWorks ?? []), ...works];
        if (attributes.label) previous.stackLabel = attributes.label;
        return;
      }
      if (works.length) {
        messages.push({ kind: 'works', from: 'me', works, ...(attributes.label ? { label: attributes.label } : {}), ...draft });
      }
      return;
    }
    const forwarded: Forwarded | undefined = marker === 'me' && attributes.forwarded
      ? {
        name: attributes.forwarded,
        ...(attributes.role ? { role: attributes.role } : {}),
        ...(attributes.source ? { source: attributes.source } : {}),
        ...(attributes.avatar ? { avatar: attributes.avatar } : {}),
      }
      : undefined;
    messages.push({
      kind: 'text',
      from: marker as ConversationSender,
      text: body,
      ...(attributes.cv ? { cv: attributes.cv } : {}),
      ...(attributes.time ? { time: attributes.time } : {}),
      ...(attributes.continues === 'true' ? { continues: true } : {}),
      ...(attributes.nothread === 'true' ? { noThread: true } : {}),
      ...(attributes.study ? { study: attributes.study } : {}),
      ...(forwarded ? { forwarded } : {}),
      ...draft,
    });
  };

  for (const line of markdown.split('\n')) {
    const match = MARKER.exec(line.trim());
    if (match) {
      flush();
      marker = match[1];
      attributes = attributesOf(match[2]);
      continue;
    }
    // Anything before the first marker is a note to the author and is never rendered.
    if (marker !== null) lines.push(line);
  }
  flush();

  return messages;
}

/** A run of a forwarded quote's paragraph; `picked` is the part the closed card shows. */
export type QuoteRun = { text: string; picked?: true };

export type ForwardedQuote = {
  /** The words as written, paragraph by paragraph, with the picked part split out. */
  paragraphs: QuoteRun[][];
  /**
   * The part the card shows until it is pressed, and whether words were cut from the sentence it
   * starts or ends in — which is what earns it an ellipsis at that end. Absent when nothing is
   * picked, and the card shows the whole quote with nothing to open.
   */
  excerpt?: { text: string; cutBefore: boolean; cutAfter: boolean };
};

/** Where a sentence ends: its stop, and any closing quote or bracket after it. */
const SENTENCE_END = /[.!?…]["'”’)\]]*$/;

/**
 * A forwarded message's body, read as quoted words rather than as markdown.
 *
 * Plain paragraphs, because they are someone else's: a LinkedIn recommendation has no formatting,
 * and a quote rendered through the chat's own markdown would turn their brackets into tags and their
 * asterisks into bold. A blank line is a paragraph, and any other line break is a space, as in
 * markdown, so the file can be wrapped however it reads best.
 *
 * `==…==` marks the part worth leading with — the markdown highlight extension's syntax, so it
 * reads as a highlight in an editor that knows it and as plain text in one that does not. Only the
 * first is the excerpt; it has to sit inside one paragraph. The ellipses follow quoting convention:
 * one where the excerpt starts or ends mid-sentence, none where it is whole sentences, however much
 * of the quote is left out around them. The "See more" beside it already says there is more.
 */
export function forwardedQuote(text: string): ForwardedQuote {
  let excerpt: ForwardedQuote['excerpt'];
  const paragraphs = text
    .split(/\n\s*\n/)
    .map((paragraph) => paragraph.replace(/\s+/g, ' ').trim())
    .filter(Boolean)
    .map((paragraph) => {
      const runs: QuoteRun[] = [];
      let last = 0;
      for (const match of paragraph.matchAll(/==(.+?)==/g)) {
        const at = match.index ?? 0;
        const picked = match[1].trim();
        if (at > last) runs.push({ text: paragraph.slice(last, at) });
        if (!excerpt) {
          const before = paragraph.slice(0, at).trim();
          excerpt = {
            text: picked,
            cutBefore: before !== '' && !SENTENCE_END.test(before),
            cutAfter: !SENTENCE_END.test(picked),
          };
          runs.push({ text: match[1], picked: true });
        } else {
          // A second mark is not a second excerpt: its words are simply part of the quote.
          runs.push({ text: match[1] });
        }
        last = at + match[0].length;
      }
      if (last < paragraph.length) runs.push({ text: paragraph.slice(last) });
      return runs;
    });
  return { paragraphs, ...(excerpt ? { excerpt } : {}) };
}

/** Every `[file.ext]` icon token in a stretch of markdown. */
export function conversationIcons(markdown: string): string[] {
  const pattern = iconTokenPattern();
  const files: string[] = [];
  for (let m = pattern.exec(markdown); m !== null; m = pattern.exec(markdown)) {
    // `![file.webp](…)` is an image whose alt happens to be a filename, not a token.
    if (m.index > 0 && markdown[m.index - 1] === '!') continue;
    files.push(m[1]);
  }
  return files;
}

/**
 * A logo's hand-edited tile, found by convention like a `-dark` sibling: `instadeep-logo.svg` pairs
 * with `instadeep-tile.svg`, and any other file with `<stem>-tile.svg`. When the registry holds one,
 * the conversation draws it instead of composing the tile from the logo.
 */
export function tileVariant(file: string): string | null {
  if (!/\.svg$/i.test(file)) return null;
  if (/-tile\.svg$/i.test(file)) return null;
  return /-logo\.svg$/i.test(file) ? file.replace(/-logo\.svg$/i, '-tile.svg') : file.replace(/\.svg$/i, '-tile.svg');
}

/** The tiles a link earns without naming a logo: each platform's, and the email address's. */
export const PLATFORM_TILES: Record<string, string> = {
  LinkedIn: 'linkedin-tile.svg',
  Dribbble: 'dribbble-tile.svg',
  GitHub: 'github-tile.svg',
  Unsplash: 'unsplash-tile.svg',
  Twitter: 'twitter-tile.svg',
  Email: 'email-tile.svg',
};

/**
 * Every pool filename the conversation names — images, works and icons.
 *
 * **This is what keeps the sweep from deleting them.** The references live in a markdown file
 * rather than in `cv.json`, so `collectReferences` cannot see them on its own; the Studio adds
 * them to the markdown-borne list it already gathers for case studies.
 *
 * An icon's `-dark` sibling is listed too, because nothing names it — it is found by convention,
 * and the counter only derives it for icons it finds in headings. So is an image's, which a link
 * card's screen swaps in on a dark page. A sibling that does not exist is harmless: the sweep only
 * ever considers files that are in the registry.
 */
export function conversationFiles(markdown: string): string[] {
  const images = markdownImageFiles(markdown);
  const icons = conversationIcons(markdown);
  // A forwarded message's avatar is named in its marker, not in the prose.
  const avatars = [...markdown.matchAll(/<!--[^>]*\bavatar\s*=\s*"([^"]+)"/g)].map((m) => m[1]);
  return [
    ...images,
    ...images.map(darkVariant).filter((file): file is string => file !== null),
    ...icons,
    ...icons.map(darkVariant).filter((file): file is string => file !== null),
    // Tiles are found by convention, not named, so they are counted here or swept as orphans.
    ...icons.map(tileVariant).filter((file): file is string => file !== null),
    ...Object.values(PLATFORM_TILES),
    ...avatars,
  ];
}

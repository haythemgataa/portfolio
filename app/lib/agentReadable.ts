import { isAddressContact } from './contentTypes';
import type { ContactItem, ResolvedCaseStudy, ResolvedCv, ResolvedMedia } from './contentTypes';
import { forwardedQuote, iconTokenPattern, type ConversationMessage } from './conversation';
import { SITE_URL } from './site';

/**
 * What the site states outright for software that reads its HTML without running JavaScript: the
 * Person JSON-LD on `/`, and the whole of `/llms.txt`.
 *
 * Neither is a fallback for a page that needs JavaScript, because this one does not. Measured
 * with curl against the live site: the whole CV is in the HTML the server sends, since the client
 * components are prerendered at build time like everything else (the email aside, which
 * Cloudflare rewrites at the edge — see CLAUDE.md). What a reader of
 * that HTML cannot get is what the *layout* says — that the drawing at the top is the name of the
 * person the page is about, that the marks at the bottom are that person's profiles elsewhere —
 * and these two say it in words.
 *
 * **Everything here is derived from the content, never written beside it** — `content/cv.json`,
 * and for `/llms.txt` the home page's `content/conversation.md` too. A summary authored separately
 * is a second copy of the CV, and it drifts in the one direction that matters: an agent being told
 * something the page no longer says. So every sentence below is the site's own, and the only words
 * this module adds are markdown and labels the site already uses: the header's two pages, its
 * "Download CV", the hero's "Worked with", "Conversation", "Forwarded from" and the pictures'
 * "{label} pictures".
 */

/**
 * The About paragraph as plain text, split after its first sentence.
 *
 * That sentence is the site's one line about the person, and it is what both the JSON-LD's
 * `description` and the llms.txt summary carry. It is preferred to `profile.byline` because the
 * byline is a title ("Product Designer & Engineer") where this is a line about someone — and
 * because this is on the page, where the byline is only in the page's title. The Person block
 * carries the byline too, as what it is: the `jobTitle`.
 *
 * A sentence ends at `.`, `!` or `?` followed by whitespace and then a capital, a digit or an
 * opening quote, so "6+ years," and a mid-sentence "e.g. the" do not end one. Without such a
 * break the whole paragraph is the line, which is the honest answer for a one-sentence About.
 *
 * ASCII capitals only, and not `\p{Lu}`: Unicode property escapes need an ES2018 target and
 * `tsconfig.json` targets ES2017. A sentence opening on an accented capital simply does not
 * split, which falls back to the case above.
 */
export function introduction(about: string | undefined): { line: string; rest: string } {
  const text = plainMarkdown(about ?? '');
  const end = /^([\s\S]+?[.!?])\s+(?=[A-Z0-9"'“‘(])/.exec(text);
  if (!end) return { line: text.replace(/\s+/g, ' '), rest: '' };
  return { line: end[1].replace(/\s+/g, ' '), rest: text.slice(end[0].length) };
}

/**
 * Inline markdown reduced to its text: what `RichText` shows, without the markup. Enough for the
 * About, which is a paragraph of prose with a bold phrase in it. Block syntax (lists, headings)
 * is not expected there and passes through as written.
 *
 * A single newline is a soft break, which markdown renders as a space; a blank line is a new
 * paragraph and is kept.
 */
function plainMarkdown(markdown: string): string {
  return markdown
    .replace(/!?\[([^\]]*)\]\([^)]*\)/g, '$1') // links and images → their text
    .replace(/(\*\*|__)(?=\S)([\s\S]*?\S)\1/g, '$2') // **strong**, __strong__
    .replace(/\*(?=\S)([\s\S]*?\S)\*/g, '$1') // *emphasis*
    .replace(/(^|[^A-Za-z0-9])_(?=\S)([\s\S]*?\S)_(?![A-Za-z0-9])/g, '$1$2') // _emphasis_, not snake_case
    .replace(/`([^`\n]+)`/g, '$1') // `code`
    .replace(/[ \t]*\n[ \t]*/g, '\n')
    .replace(/\n{3,}/g, '\n\n')
    .replace(/([^\n])\n(?=[^\n])/g, '$1 ')
    .replace(/[ \t]{2,}/g, ' ')
    .trim();
}

/**
 * The contact rows that are profiles elsewhere: every one with a URL, less the addresses.
 * `isAddressContact` is the test that decides which row the page draws as the wide copy-on-press
 * pill, so the two cannot disagree about which row is the email.
 */
function profileUrls(items: ContactItem[]): string[] {
  return items.flatMap((item) => (item.url && !isAddressContact(item) ? [item.url] : []));
}

/**
 * The schema.org Person for `/`, serialised for a `<script type="application/ld+json">`.
 *
 * `sameAs` is the contact row's profiles, which is that property's whole meaning: other pages
 * that identify the same person. The email is not one, and the page already carries it.
 *
 * `jobTitle` is the byline, `image` the header's photo and `homeLocation` the footer's place
 * without its muted time zone: each a fact the page shows and nothing here restates. Two
 * properties a Person usually carries are left out because the content has no source for them.
 * `worksFor` would name an employer, and the CV's latest role has an end date. `knowsAbout` would
 * need a list of disciplines, and the CV has a list of tools.
 *
 * `<` is escaped the way Next's JSON-LD guide recommends. Every string here is authored content
 * on its way into a `<script>`, where a literal `</script>` would close the element early.
 */
export function personJsonLd(cv: ResolvedCv): string {
  const sameAs = profileUrls(cv.contact.items);
  const place = cv.profile.locationSegments
    .filter((segment) => segment.kind === 'text')
    .map((segment) => segment.text)
    .join('')
    .trim();
  const person = {
    '@context': 'https://schema.org',
    '@type': 'Person',
    name: cv.profile.displayName,
    url: SITE_URL,
    // `JSON.stringify` drops a key whose value is `undefined`, which is how an empty one goes.
    jobTitle: cv.profile.byline || undefined,
    description: introduction(cv.profile.about).line || cv.profile.byline || undefined,
    // Absolute, since a reader of this block has no base URL to resolve a path against.
    image: cv.profile.profilePhoto ? new URL(cv.profile.profilePhoto, SITE_URL).href : undefined,
    homeLocation: place ? { '@type': 'Place', name: place } : undefined,
    sameAs: sameAs.length ? sameAs : undefined,
  };
  return JSON.stringify(person).replace(/</g, '\\u003c');
}

/**
 * What a case study's page says about itself in a search result and a link preview:
 * `description` from `cv.json`, else the subtitle it stood in for, else a line naming the author.
 * One function because the page's metadata and its Article block both say it, and two copies of a
 * fallback chain are two answers.
 */
export function caseStudyDescription(study: ResolvedCaseStudy | null, displayName: string): string {
  return study?.description?.trim() || study?.subtitle || `A case study by ${displayName}.`;
}

/**
 * The schema.org Article for a case study's page, serialised like the Person above.
 *
 * It says what the page is and who wrote it, from the study's record in `cv.json`. No dates: the
 * content records none for a study, and the build's clock would call every study modified on
 * every deploy. `image` is the social card, the one picture every study is known to have.
 */
export function caseStudyJsonLd(study: ResolvedCaseStudy, displayName: string, imageUrls: string[]): string {
  const url = `${SITE_URL}/${study.slug}`;
  const article = {
    '@context': 'https://schema.org',
    '@type': 'Article',
    headline: study.title,
    description: caseStudyDescription(study, displayName),
    url,
    mainEntityOfPage: url,
    image: imageUrls.length ? imageUrls.map((image) => new URL(image, SITE_URL).href) : undefined,
    author: { '@type': 'Person', name: displayName, url: SITE_URL },
  };
  return JSON.stringify(article).replace(/</g, '\\u003c');
}

/** What `/llms.txt` is built from besides the CV. */
export type LlmsSources = {
  /** Whether the header offers the Gallery tab. */
  showGallery: boolean;
  /** The downloadable CV's root-relative URL, when there is one to download. */
  cvUrl: string | null;
  /** The home page's conversation, as the page is given it. */
  messages: ConversationMessage[];
  /** Its pictures, by the filename the markdown names them by. */
  media: Record<string, ResolvedMedia>;
  /** Each picture's alt text, by filename: written in the markdown, and not in the page's payload. */
  alts: Record<string, string>;
};

/**
 * The text of `/llms.txt`, in the shape llmstxt.org proposes: the name as the title, the one line
 * as a blockquote, a little prose, then titled sections.
 *
 * **It holds everything the site says, the old CV page's record and the home page's conversation
 * alike.** It used to mirror the CV page — the case studies, every section in the page's order,
 * each item as its heading and the link the page gives it, then the contact row — and to stop short
 * of the descriptions, which were on the page it linked to. That page is gone: `/` is a hero and a
 * conversation now, and the descriptions are behind its thread buttons, or nowhere on the site for
 * the entries the conversation does not mention. So the CV's record is kept whole, descriptions
 * included, and the home page is added to it: the availability line, the companies, the CV's PDF,
 * the case study's demo, and the conversation as text, with its recommendations and the alt text
 * of its pictures, each linked. An agent reads it in one pass and needs no second fetch.
 *
 * One thing is said once rather than twice: a message about a CV entry shows the entry's dates
 * beside it, and its bullets are under the entry's section below rather than repeated in the
 * transcript. A message's own `<!-- thread -->` text, about no entry, is given with it.
 *
 * Section titles are the page's own labels, so nothing here is worded differently from the site.
 * An item the page does not link is listed without a link, rather than pointed at the CV: a link
 * here should lead somewhere the item's own name does not.
 */
export function llmsTxt(cv: ResolvedCv, sources: LlmsSources): string {
  const { profile, caseStudies, sections, contact } = cv;
  const { line, rest } = introduction(profile.about);
  const blocks: string[] = [`# ${profile.displayName}`];

  if (line) blocks.push(`> ${line}`);
  if (rest) blocks.push(rest);
  const status = [profile.availability, profile.location].filter(Boolean).join(' · ');
  if (status) blocks.push(status);
  if (profile.companies.length) {
    blocks.push(`Worked with: ${profile.companies.map((company) => company.name).join(', ')}`);
  }

  // The pages, named as the header's segments name them, and the CV it offers to download.
  // Restated rather than imported because `ChatHeader.tsx` is a client module; the gallery is
  // listed exactly when it offers that tab, and the CV exactly when the PDF is there.
  const transcript = conversationText(sources, profile.displayName.split(/\s+/)[0] || profile.displayName);
  blocks.push(
    list(null, [
      entry('Home', `${SITE_URL}/`, [transcript ? 'Introduction, Conversation' : 'Introduction']),
      sources.showGallery ? entry('Gallery', `${SITE_URL}/gallery`, []) : null,
      sources.cvUrl ? entry('Download CV', absolute(sources.cvUrl), []) : null,
    ])
  );

  if (transcript) blocks.push(`## Conversation\n\n${transcript}`);

  if (caseStudies.items.length) {
    blocks.push(
      list(
        caseStudies.label,
        caseStudies.items.map((study) => {
          const card = entry(study.title, `${SITE_URL}/${study.slug}`, [study.subtitle]);
          // The case study page's button, and the note beside it.
          const demo = study.demo ? entry('Try the demo', study.demo.url, [study.demo.note]) : null;
          return card && demo ? `${card}\n  ${demo}` : card;
        })
      )
    );
  }

  for (const section of sections) {
    blocks.push(
      list(
        section.label,
        section.items.map((item) =>
          described(entry(item.heading, item.url, [item.year, item.subheading]), item.description)
        )
      )
    );
  }

  blocks.push(
    list(
      contact.label,
      contact.items.map((item) => entry(item.platform, item.url, [item.handle]))
    )
  );

  return `${blocks.filter(Boolean).join('\n\n')}\n`;
}

/**
 * The home page's conversation as a transcript: each message under who sent it, `Visitor` for the
 * reader's side, which is the marker the file writes it with, and the first name for mine. A
 * message's time is the one under its bubble. Pictures follow the message they belong to, named by
 * their alt text and linked to the file; a forwarded recommendation is quoted whole, its picked part
 * included without the mark.
 */
function conversationText(sources: LlmsSources, me: string): string {
  const out: string[] = [];
  for (const message of sources.messages) {
    if (message.kind === 'works') {
      out.push(pictures(message.works, message.label, sources));
      continue;
    }
    if (message.forwarded) {
      const { name, role, source } = message.forwarded;
      const quote = forwardedQuote(message.text).paragraphs
        .map((runs) => `> ${runs.map((run) => run.text).join('').trim()}`)
        .join('\n>\n');
      out.push(`**${me}:** Forwarded${source ? ` from ${source}` : ''}: ${[name, role].filter(Boolean).join(', ')}\n\n${quote}`);
      continue;
    }
    const who = message.from === 'visitor' ? 'Visitor' : me;
    out.push(`**${who}${message.time ? ` (${message.time})` : ''}:** ${chatText(message.text, sources)}`);
    if (message.details && !message.cv) out.push(chatText(message.details, sources));
    out.push(
      pictures(message.stackWorks, message.stackLabel, sources),
      pictures(message.threadWorks, message.threadLabel, sources),
      ...Object.values(message.threadWorksByEntry ?? {}).map((files) => pictures(files, message.threadLabel, sources))
    );
  }
  return out.filter(Boolean).join('\n\n');
}

/**
 * A message's markdown as plain markdown: what the conversation draws, without what only it can
 * draw. A `[logo.svg]` icon goes, being a picture of the word beside it; a link card's screen goes
 * and its link stays; an inline thumbnail becomes a link to the picture; and a link within the site,
 * written from its root, is made absolute.
 */
function chatText(markdown: string, sources: LlmsSources): string {
  const icon = new RegExp(`${iconTokenPattern().source}(?!\\()\\s*`, 'g');
  return markdown
    .replace(/\[([^[\]]*?)\s*!\[[^\]]*\]\([^)]*\)\s*\]\(/g, '[$1](')
    .replace(/!\[([^\]]*)\]\(\s*([^)\s]+)(?:\s+"[^"]*")?\s*\)/g, (_, alt: string, file: string) => {
      const media = sources.media[file];
      return media ? `[${label(alt) || file}](${absolute(media.url)})` : alt;
    })
    .replace(icon, '')
    .replace(/\]\(\//g, `](${SITE_URL}/`)
    .trim();
}

/**
 * A row of pictures as a titled list, worded as the page announces the row: "InstaDeep pictures".
 * Empty when none of them resolved.
 */
function pictures(files: string[] | undefined, title: string | undefined, sources: LlmsSources): string {
  const lines = (files ?? []).flatMap((file) => {
    const media = sources.media[file];
    return media ? [`- [${label(sources.alts[file] ?? '') || file}](${absolute(media.url)})`] : [];
  });
  if (!lines.length) return '';
  const noun = lines.length === 1 ? 'picture' : 'pictures';
  return `${title ? `${title} ` : ''}${noun}:\n\n${lines.join('\n')}`;
}

/**
 * A list line with the item's description under it, as the CV page showed it behind its Details
 * control: each bullet as a nested bullet, and a paragraph as a paragraph of the item. A line break
 * inside a bullet or a paragraph is a space, as in markdown.
 */
function described(line: string | null, description: string | undefined): string | null {
  if (!line || !description?.trim()) return line;
  const parts: { bullet: boolean; text: string }[] = [];
  let current: { bullet: boolean; text: string } | null = null;
  for (const raw of description.split('\n')) {
    const text = raw.trim();
    if (!text) {
      current = null;
      continue;
    }
    const bullet = /^[*-]\s+(.*)$/.exec(text);
    if (bullet) {
      current = { bullet: true, text: bullet[1] };
      parts.push(current);
    } else if (current) {
      current.text += ` ${text}`;
    } else {
      current = { bullet: false, text };
      parts.push(current);
    }
  }
  return [line, ...parts.map((part) => (part.bullet ? `  - ${part.text}` : `\n  ${part.text}`))].join('\n');
}

/** A root-relative URL on this site, made absolute. */
function absolute(url: string): string {
  return url.startsWith('/') ? `${SITE_URL}${url}` : url;
}

/** Text for a link's brackets: trimmed, with what would end or escape them escaped. */
function label(text: string): string {
  return text.trim().replace(/[[\]\\]/g, '\\$&');
}

/**
 * A list, under an `##` title when it has one. Empty when every entry came out empty, which the
 * caller drops rather than leaving a title over nothing.
 */
function list(title: string | null, entries: (string | null)[]): string {
  const lines = entries.filter((line): line is string => line !== null);
  if (!lines.length) return '';
  return title ? `## ${title}\n\n${lines.join('\n')}` : lines.join('\n');
}

/**
 * One list line — `- [text](url): notes`, or `- text: notes` when there is no link — joining the
 * notes with the middot the site's own subheadings use. Null for an item with nothing to name it.
 */
function entry(
  text: string | undefined,
  url: string | undefined,
  notes: (string | undefined)[]
): string | null {
  const name = label(text ?? '');
  if (!name && !url) return null;

  const note = notes.filter((n): n is string => Boolean(n?.trim())).join(' · ');
  const head = url ? `[${name || url}](${linkTarget(url)})` : name;
  return `- ${head}${note ? `: ${note}` : ''}`;
}

/** A URL as a markdown link target, wrapped in `<>` when a space or a parenthesis would end it. */
function linkTarget(url: string): string {
  return /[\s()<>]/.test(url) ? `<${url.replace(/[<>]/g, encodeURIComponent)}>` : url;
}

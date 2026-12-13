import { isAddressContact } from './contentTypes';
import type { ContactItem, ResolvedCv } from './contentTypes';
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
 * **Everything here is derived from `content/cv.json`, never written beside it.** A summary
 * authored separately is a second copy of the CV, and it drifts in the one direction that
 * matters: an agent being told something the page no longer says. So every sentence below is the
 * site's own, and the only words this module adds are markdown and the tab bar's two labels.
 */

/**
 * The About paragraph as plain text, split after its first sentence.
 *
 * That sentence is the site's one line about the person, and it is what both the JSON-LD's
 * `description` and the llms.txt summary carry. It is preferred to `profile.byline` because the
 * byline is a title ("Product Designer & Engineer") where this is a line about someone — and
 * because this is on the page, where the byline now survives only as the meta description.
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
 * `<` is escaped the way Next's JSON-LD guide recommends. Every string here is authored content
 * on its way into a `<script>`, where a literal `</script>` would close the element early.
 */
export function personJsonLd(cv: ResolvedCv): string {
  const sameAs = profileUrls(cv.contact.items);
  const person = {
    '@context': 'https://schema.org',
    '@type': 'Person',
    name: cv.profile.displayName,
    url: SITE_URL,
    description: introduction(cv.profile.about).line || cv.profile.byline || undefined,
    // `JSON.stringify` drops a key whose value is `undefined`, which is how an empty one goes.
    sameAs: sameAs.length ? sameAs : undefined,
  };
  return JSON.stringify(person).replace(/</g, '\\u003c');
}

/**
 * The text of `/llms.txt`, in the shape llmstxt.org proposes: the name as the title, the one line
 * as a blockquote, a little prose, then titled lists of links.
 *
 * It mirrors the CV page rather than summarising it — the case studies, every section in the
 * page's order, each item as its heading and the link the page gives it, then the contact row —
 * and stops short of the descriptions, which are on the page it links to. That keeps it an index
 * an agent reads in one pass, with the full text one fetch away.
 *
 * Section titles are the page's own labels, so nothing here is worded differently from the site.
 * An item the page does not link is listed without a link, rather than pointed at the CV: a link
 * here should lead somewhere the item's own name does not.
 */
export function llmsTxt(cv: ResolvedCv, showGallery: boolean): string {
  const { profile, caseStudies, sections, contact } = cv;
  const { line, rest } = introduction(profile.about);
  const blocks: string[] = [`# ${profile.displayName}`];

  if (line) blocks.push(`> ${line}`);
  if (rest) blocks.push(rest);
  if (profile.location) blocks.push(profile.location);

  // The pages, named as the header's tabs name them. Restated rather than imported because
  // `ChatHeader.tsx` is a client module; the gallery is listed exactly when it offers that tab.
  const onHome = [
    ...(caseStudies.items.length ? [caseStudies.label] : []),
    ...sections.map((section) => section.label),
    contact.label,
  ];
  blocks.push(
    list(null, [
      entry('Home', `${SITE_URL}/`, [onHome.join(', ')]),
      showGallery ? entry('Gallery', `${SITE_URL}/gallery`, []) : null,
    ])
  );

  if (caseStudies.items.length) {
    blocks.push(
      list(
        caseStudies.label,
        caseStudies.items.map((study) =>
          entry(study.title, `${SITE_URL}/${study.slug}`, [study.subtitle])
        )
      )
    );
  }

  for (const section of sections) {
    blocks.push(
      list(
        section.label,
        section.items.map((item) => entry(item.heading, item.url, [item.year, item.subheading]))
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
 * notes with the middot the site's own subheadings use. Null for an item with nothing to name it,
 * which the Studio can leave behind while one is half-written.
 */
function entry(
  text: string | undefined,
  url: string | undefined,
  notes: (string | undefined)[]
): string | null {
  const label = (text ?? '').trim().replace(/[[\]\\]/g, '\\$&');
  if (!label && !url) return null;

  const note = notes.filter((n): n is string => Boolean(n?.trim())).join(' · ');
  const head = url ? `[${label || url}](${linkTarget(url)})` : label;
  return `- ${head}${note ? `: ${note}` : ''}`;
}

/** A URL as a markdown link target, wrapped in `<>` when a space or a parenthesis would end it. */
function linkTarget(url: string): string {
  return /[\s()<>]/.test(url) ? `<${url.replace(/[<>]/g, encodeURIComponent)}>` : url;
}

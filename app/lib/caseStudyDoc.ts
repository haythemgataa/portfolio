/**
 * Splitting a case study's markdown into the sections the page renders as the CV's own numbered,
 * sticky-titled blocks.
 *
 * Pure — no filesystem, no React: the page reads the file, this decides what the file *means*.
 *
 * The shape it expects is the shape a case study is already written in: an `h1` for the title,
 * then one `h2` per section. Nothing else about the markdown is interpreted; each section's body
 * is handed to `RichText` verbatim — with one exception, the draft marker below.
 *
 * **A line reading `<!-- draft -->` ends the published document.** Everything after it stays in the
 * file and is not rendered, which is how a study can show a short version while the full write-up
 * is still being drafted beneath it. An HTML comment because that is invisible in every markdown
 * preview an author might write in, so the file reads the same there as on the page.
 */

import { chatAvatarFiles } from './chatBlock';
import { markdownImageFiles } from './contentTypes';

export type CaseStudySection = {
  /** The `h2`'s text, with any authored ordinal stripped. */
  label: string;
  /** Everything under that heading, as markdown. */
  body: string;
};

export type CaseStudyDoc = {
  /**
   * The `h1`, if the file has one.
   *
   * The page does **not** use it as the title — `cv.json`'s `title` is what the card the reader
   * pressed said, and the page has to agree with the card. It is parsed out so it can be *removed*
   * rather than rendered twice, and returned only so a caller could fall back on it.
   */
  heading: string | null;
  /** Anything between the `h1` and the first `h2`. Usually empty. */
  intro: string;
  sections: CaseStudySection[];
  /**
   * Whether a `<!-- draft -->` marker cut the document short — the page's cue to close on a "More
   * coming soon" section rather than end as though it were finished.
   */
  unfinished: boolean;
};

/**
 * A `---` between sections is a divider in a flat document and noise in a sectioned one: the
 * section headers are the dividers now, so a rule left in place draws a line inside a body
 * immediately below the title that already separates it.
 *
 * Only whole-line rules at the very start or end of a body are removed, so a `---` a writer put
 * *inside* a section on purpose survives.
 */
function trimRules(body: string): string {
  return body
    .replace(/^(?:\s*(?:---|\*\*\*|___)\s*\n)+/, '')
    .replace(/(?:\n\s*(?:---|\*\*\*|___)\s*)+$/, '')
    .trim();
}

/**
 * **An authored ordinal is stripped from the label.** The draft numbers its own sections ("## 1.
 * Board Viewer…") because it was written as one flat document; the page derives the numeral from
 * position via `SectionNumber`, so leaving the authored one would print "01 1. Board Viewer" and
 * the two could disagree the moment a section moved. Deriving it is the rule everywhere else in
 * this content model — see the note in `SectionNumber.tsx`.
 */
function cleanLabel(raw: string): string {
  return raw.trim().replace(/^\d+[.)]\s+/, '');
}

export function parseCaseStudy(markdown: string): CaseStudyDoc {
  const lines = markdown.split('\n');

  let heading: string | null = null;
  const introLines: string[] = [];
  const sections: { label: string; lines: string[] }[] = [];

  // Fenced code blocks are tracked so a `#` or `##` inside one is never read as a heading.
  let inFence = false;
  let unfinished = false;

  for (const line of lines) {
    if (/^\s*(?:```|~~~)/.test(line)) {
      inFence = !inFence;
    }

    if (!inFence) {
      // The draft marker: nothing after it is published (see the module comment).
      if (/^\s*<!--\s*draft\s*-->\s*$/i.test(line)) {
        unfinished = true;
        break;
      }
      const h2 = /^##\s+(.*)$/.exec(line);
      if (h2) {
        sections.push({ label: cleanLabel(h2[1]), lines: [] });
        continue;
      }
      const h1 = /^#\s+(.*)$/.exec(line);
      if (h1 && heading === null && sections.length === 0) {
        heading = h1[1].trim();
        continue;
      }
    }

    if (sections.length === 0) introLines.push(line);
    else sections[sections.length - 1].lines.push(line);
  }

  return {
    heading,
    unfinished,
    intro: trimRules(introLines.join('\n')),
    sections: sections.map((section) => ({
      label: section.label,
      body: trimRules(section.lines.join('\n')),
    })),
  };
}

/**
 * Every pool filename a case study's markdown names: each `![alt](file)`, and each avatar in a
 * ```` ```chat ```` fence (`chatAvatarFiles`). The page resolves the lot into one map, which is how
 * a chat's avatars reach `RichText` the same way the prose's images do.
 *
 * The image parser is `markdownImageFiles()` in `contentTypes.ts`, shared with the home page's
 * conversation, which holds pool references in prose the same way.
 */
export function caseStudyImageFiles(markdown: string): string[] {
  return [...markdownImageFiles(markdown), ...chatAvatarFiles(markdown)];
}

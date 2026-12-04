/**
 * A conversation written into a case study's markdown, rendered as markup rather than pasted as a
 * screenshot.
 *
 * A picture of a chat is a picture of text: it cannot be selected, searched, read by a screen
 * reader or reflowed, it renders in someone else's typeface, and it ignores the dark theme. So a
 * fenced block tagged `chat` is parsed here and drawn by `ChatThread.tsx`:
 *
 *     ```chat
 *     Haythem G. | avatar-haythem.webp
 *     While I’m at it, can I improve the design?
 *
 *     Aliou K. | avatar-aliou.webp
 *     oui
 *     + 🙌 1
 *     ```
 *
 * One message per paragraph. Its first line is the sender, optionally followed by `|` and a pool
 * filename for their avatar; the lines after it are the message; a line of the form `+ <emoji>
 * <count>` is a reaction. A fence keeps the whole thing legible in any other markdown viewer,
 * where it degrades to a code block that still reads as the conversation.
 *
 * Pure, like `caseStudyDoc.ts`, because two callers need it and only one renders: `RichText` draws
 * the thread, and `caseStudyImageFiles` has to know which avatars it names without drawing it.
 */

export type ChatReaction = { emoji: string; count: number };

export type ChatMessage = {
  name: string;
  /** Pool filename. Optional: a sender with none gets their initial on a tile instead. */
  avatar?: string;
  /** The message, one entry per authored line. */
  lines: string[];
  reactions: ChatReaction[];
};

const REACTION = /^\+\s*(\S+)\s+(\d+)$/u;

export function parseChat(source: string): ChatMessage[] {
  const messages: ChatMessage[] = [];

  for (const block of source.split(/\n\s*\n/)) {
    const lines = block.split('\n').map((line) => line.trim()).filter(Boolean);
    if (lines.length === 0) continue;

    const [head, ...rest] = lines;
    const bar = head.indexOf('|');
    const name = (bar < 0 ? head : head.slice(0, bar)).trim();
    const avatar = bar < 0 ? '' : head.slice(bar + 1).trim();

    const text: string[] = [];
    const reactions: ChatReaction[] = [];
    for (const line of rest) {
      const reaction = REACTION.exec(line);
      if (reaction) reactions.push({ emoji: reaction[1], count: Number(reaction[2]) });
      else text.push(line);
    }

    messages.push({ name, ...(avatar ? { avatar } : {}), lines: text, reactions });
  }

  return messages;
}

/**
 * Every avatar filename the `chat` fences in a markdown file name.
 *
 * **A filename inside free text is a pool reference, so it has to be counted** — the rule
 * `caseStudyImageFiles` states for `![alt](file)`, which is what calls this. Miss it and the
 * Studio's sweep reports an avatar that is on screen as an orphan.
 *
 * The fence regex is rebuilt per call, for the `lastIndex` reason `caseStudyImageFiles` gives, and
 * matches the closing marker to the opening one so a ``` inside a ~~~ fence cannot end it. Only
 * bare filenames count, as there.
 */
export function chatAvatarFiles(markdown: string): string[] {
  const fence = /^(`{3,}|~{3,})chat[ \t]*\n([\s\S]*?)\n\1[ \t]*$/gm;
  const files: string[] = [];
  let match: RegExpExecArray | null;
  while ((match = fence.exec(markdown)) !== null) {
    for (const message of parseChat(match[2])) {
      const src = message.avatar;
      if (!src) continue;
      if (/^[a-z][a-z0-9+.-]*:/i.test(src) || src.startsWith('//') || src.startsWith('/')) continue;
      files.push(src);
    }
  }
  return files;
}

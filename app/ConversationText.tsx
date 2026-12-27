import { Children, isValidElement } from "react";
import Markdown from "react-markdown";
import {
  ChatLink,
  CopyPill,
  InlineThumb,
  LinkCard,
  LogoTile,
  MessageFiles,
  type DrawnMessage,
} from "./Conversation";
import type { ConversationMessage } from "./lib/conversation";
import { markdownImageFiles } from "./lib/contentTypes";
import remarkChatIcons from "./lib/remarkChatIcons";
import styles from "./Conversation.module.css";

/**
 * The conversation's markdown, rendered on the server.
 *
 * `Conversation.tsx` is a client component, and until December 2026 it was sent each message's
 * markdown and parsed it in the browser. The server had already rendered the same markup into the
 * page, so every visitor downloaded a markdown parser and ran it over the whole conversation while
 * the page was hydrating, to arrive at what was already on screen. Here the parsing happens once,
 * at build time, and the client is handed the result: see `DrawnMessage`.
 *
 * So this file must stay a server component (no `"use client"`, and nothing a client component
 * imports), or react-markdown goes straight back into the page's script. It decides the structure
 * (which link is a card, which token leads a link, which link is an address) by looking at the
 * elements react-markdown built, and it draws whatever needs no script itself. Whatever reads the
 * conversation's context or answers a press is one of `Conversation.tsx`'s exported components,
 * given plain props: nothing that crosses to the client is a function or a markdown node.
 */

const plugins = [remarkChatIcons];

type Props<Tag extends keyof React.JSX.IntrinsicElements> = React.JSX.IntrinsicElements[Tag];

type SpanProps = Props<'span'> & {
  'data-chat-icon'?: string,
  'data-chat-nowrap'?: string,
  /** Leads its paragraph: a tile inside it takes no room before it. See `remarkChatIcons`. */
  'data-lead'?: string,
};

/** Whether a markdown element leads its paragraph (`remarkChatIcons` marks it). */
function leads(props: object): boolean {
  return (props as Record<string, unknown>)['data-lead'] !== undefined;
}

/**
 * `[file.svg]`, and a link held together with the punctuation after it — both from
 * `remarkChatIcons`. Anything else that reaches a `<span>` passes through.
 */
const Span = (props: SpanProps) => {
  const file = props['data-chat-icon'];
  if (props['data-chat-nowrap'] !== undefined) {
    return <span className={styles.nowrap} data-lead={leads(props) ? '' : undefined}>{props.children}</span>;
  }
  if (!file) return <span>{props.children}</span>;
  // Loose in a sentence, the authored space after the token is already the gap.
  return <LogoTile file={file} loose lead={leads(props)} />;
};

/**
 * A link's children, split into the `[file]` token that leads it, if one does, and the rest.
 *
 * Read off the elements react-markdown built: a child's `type` *is* the override registered for its
 * tag (`Span` here), never the component that override returns. The trap `RichText.tsx`'s `imageRun`
 * documents.
 */
function splitLeadingIcon(children: React.ReactNode) {
  const parts = Children.toArray(children);
  const first = parts[0];
  const icon = isValidElement(first) && first.type === Span
    ? (first.props as SpanProps)['data-chat-icon']
    : undefined;
  return { icon, rest: icon ? parts.slice(1) : parts };
}

/**
 * A link in a message. A `mailto:` copies the address instead of opening a mail client — the
 * contact row's reasoning: a press on an address almost always means *give me that address*.
 * Anything else is a `ChatLink`, with the token that led its text handed over as its tile.
 */
const Link = (props: Props<'a'>) => {
  const { href, children } = props;
  if (href?.startsWith('mailto:')) {
    return <CopyPill address={decodeURIComponent(href.slice('mailto:'.length))} />;
  }
  const { icon, rest: label } = splitLeadingIcon(children);
  // The authored space between the token and the name is the tile's gap, which CSS already draws.
  if (icon && typeof label[0] === 'string') label[0] = label[0].replace(/^\s+/, '');
  return <ChatLink href={href} icon={icon} lead={leads(props)}>{label}</ChatLink>;
};

/** `![alt](file)` inside a sentence: a small print in the line. Drawn by `InlineThumb`. */
const Thumb = ({ src, alt }: Props<'img'>) => (
  <InlineThumb file={typeof src === 'string' ? src : ''} alt={alt || undefined} />
);

/**
 * A paragraph that is nothing but one web link becomes a link card, the way a chat app unfurls a
 * URL. The card's screen is the picture written inside the link's text, `[… ![alt](file)](url)`.
 */
const Paragraph = ({ children }: Props<'p'>) => {
  const real = Children.toArray(children).filter((child) => typeof child !== 'string' || child.trim() !== '');
  const only = real.length === 1 ? real[0] : null;
  if (isValidElement(only) && only.type === Link) {
    const link = only.props as Props<'a'>;
    if (typeof link.href === 'string' && /^https?:/i.test(link.href)) {
      const { icon, rest } = splitLeadingIcon(link.children);
      const label = rest.map((part) => (typeof part === 'string' ? part : '')).join('').trim();
      const picture = rest.find((part) => isValidElement(part) && part.type === Thumb);
      const cover = isValidElement(picture) ? String((picture.props as { src?: unknown }).src ?? '') : '';
      return (
        <p className={styles.cardParagraph}>
          <LinkCard href={link.href} label={label} title={link.title} icon={icon} cover={cover || undefined} />
        </p>
      );
    }
  }
  return <p>{children}</p>;
};

/** `` `label` `` — a pill that is not a link, for a stack or a tag named in passing. */
const Code = ({ children }: Props<'code'>) => (
  <span className={styles.label}>{children}</span>
);

const components = {
  a: Link,
  code: Code,
  img: Thumb,
  p: Paragraph,
  span: Span,
};

/** One stretch of a message's markdown, with the pictures it shows inline as its lightbox set. */
function ChatText({ text }: { text: string }) {
  const files = markdownImageFiles(text);
  const words = (
    <Markdown components={components as never} remarkPlugins={plugins}>
      {text}
    </Markdown>
  );
  return files.length ? <MessageFiles files={files}>{words}</MessageFiles> : words;
}

/**
 * The loader's messages as the page draws them: each one's words rendered, and the markdown they
 * were written in left behind on the server.
 *
 * A message that links to a case study has no thread (the button is the link), so whatever text
 * it would have had behind the button is not rendered for a browser that will never show it.
 */
export function drawMessages(messages: ConversationMessage[]): DrawnMessage[] {
  return messages.map((message): DrawnMessage => {
    if (message.kind !== 'text') return message;
    const { text, details, detailParts, ...rest } = message;
    // Already folded into `details` by the loader; named here so it cannot ride along as a string.
    delete rest.threadText;
    const shown = rest.study ? undefined : details;
    return {
      ...rest,
      ...(rest.forwarded ? { quote: text } : { body: <ChatText text={text} /> }),
      hasDetails: Boolean(details),
      bullets: (details?.match(/^\s*[*-]\s+/gm) ?? []).length,
      ...(shown && detailParts
        ? { threadParts: detailParts.map((part) => ({ cv: part.cv, body: <ChatText text={part.text} /> })) }
        : shown ? { thread: <ChatText text={shown} /> } : {}),
    };
  });
}

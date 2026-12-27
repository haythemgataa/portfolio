"use client"

import {
  Children,
  Fragment,
  createContext,
  isValidElement,
  memo,
  useCallback,
  useContext,
  useEffect,
  useMemo,
  useId,
  useImperativeHandle,
  useLayoutEffect,
  useRef,
  useState,
  useSyncExternalStore,
} from "react";
import { AnimatePresence } from "framer-motion";
import Markdown from "react-markdown";
import Scritto from "@scritto/react";
import "@scritto/core/ssr.css";
import Attachments, { PlayGlyph, imageBox, thumbnailSrc, thumbnailWidth } from "./Attachments";
import ChatComposer, { useMessageSender } from "./ChatComposer";
import Lightbox from "./Lightbox";
import { CheckIcon, EnvelopeIcon, PlatformIcon, hasPlatformIcon } from "./ContactIcon";
import { DETAIL_QUALITY, THUMBNAIL_SHARPEN, cloudflareImageUrl } from "./lib/cloudflareImage";
import { forwardedQuote, type ConversationMessage, type ConversationSender, type Forwarded } from "./lib/conversation";
import type { ResolvedConversation, TileStyle } from "./lib/conversationLoader";
import { markdownImageFiles, type ResolvedIcon, type ResolvedMedia } from "./lib/contentTypes";
import remarkChatIcons from "./lib/remarkChatIcons";
import { track } from "./lib/analytics";
import { MESSAGES_ENABLED } from "./turnstile";
import { usePrefersReducedMotion } from "./usePrefersReducedMotion";
import { useCopied } from "./useCopied";
import { useFitWidth } from "./useFitWidth";
import { PrintHairline, PrintSkin, SmoothClip, SmoothSkin, TILE, TileSkin, printPaths } from "./smoothCorners";
import { BubbleTail, TypingDots } from "./BubbleParts";
import styles from "./Conversation.module.css";

/** An inline thumbnail at rest — a print small enough to sit inside a line of text. */
const THUMB_HEIGHT = 22;
/** How far a thumbnail grows under the pointer; the request is sized for this, not for rest. */
const THUMB_PEEK = 2.4;
/**
 * The least a send shows its clock for, in ms, so a fast delivery still reads as a message going out
 * rather than a bubble that skipped a step.
 */
const SENDING_MS = 700;
/** The beat before a system note follows what prompted it, in ms; none under reduced motion. */
const NOTE_MS = 350;
/** A row of images between messages: taller than the CV's 90px, since here the row is the picture. */
const ROW_HEIGHT = 150;
/** A row inside a thread, a step smaller under the bullets it illustrates. */
const THREAD_ROW_HEIGHT = 110;
/** The white rim on a conversation thumbnail: twice the CV's 2px, so the larger thumbnails read as prints. */
const ROW_RIM = 4;

// ---------------------------------------------------------------------------
// Context: what every message's renderer needs without threading it through markdown
// ---------------------------------------------------------------------------

type ChatContextValue = {
  media: Record<string, ResolvedMedia>;
  darkMedia: Record<string, string>;
  icons: Record<string, ResolvedIcon>;
  tiles: Record<string, TileStyle>;
  platformTiles: Record<string, string>;
  /** Open the lightbox on `files`, at the one that was pressed. */
  open: (files: string[], index: number) => void;
};

const ChatContext = createContext<ChatContextValue>({
  media: {},
  darkMedia: {},
  icons: {},
  tiles: {},
  platformTiles: {},
  open: () => {},
});

/**
 * The pool files one message shows inline, in document order — the set its thumbnails step
 * through in the lightbox. Per message rather than per thread: a reader opening a picture from a
 * sentence expects to step through that sentence's pictures, not into the rows further down.
 */
const MessageFilesContext = createContext<string[]>([]);

// ---------------------------------------------------------------------------
// The live half: what the reader writes in the input, and the replies it gets
// ---------------------------------------------------------------------------

/**
 * Where a message the reader wrote has got to. A draft first, faded, while a note asks for a name and
 * an email: nothing has left the page yet, and the bubble says so. Sending once they are given or
 * skipped, with a clock where the time will be; delivered once the server has it, with the time it
 * arrived and one check. It never gets the second, read check: nobody has read it yet.
 */
type SendState = 'draft' | 'sending' | 'delivered';

/**
 * What the input adds to the conversation: the reader's messages, and notes from the chat itself —
 * centred, in no one's voice, the way a chat app says a message was not sent or a call was missed.
 * The asking for a name and the thanks are notes rather than replies of mine, because I have not
 * read anything yet and a reply in my name would say I had.
 */
type LiveMessage =
  | { id: number; kind: 'sent'; text: string; state: SendState; sentAt: string | null }
  | { id: number; kind: 'note'; text: string };

/** Where the input is in its two-step flow. */
export type ComposerStep = 'compose' | 'details' | 'sending';

export type Details = { name: string; email: string };

/**
 * A message the reader has written and not yet sent: its bubble's id, its words, and what the
 * compose form's honeypot held when it was sent (`trap`).
 *
 * The trap travels with the message because the first message of a visit is not sent from the form
 * it was written in: it waits while the details step asks for a name and email, and that step's
 * form has a honeypot of its own, a fresh empty field. Without this, a bot that filled the compose
 * form's field had it dropped there, and only the second form's ever reached the server.
 */
type Unsent = { id: number; text: string; trap: string };

type Session = {
  live: LiveMessage[];
  step: ComposerStep;
  /** The draft held while the name and email are asked for. */
  unsent: Unsent | null;
  /** Name and email once given (or skipped), so a second message in a visit is not asked again. */
  details: Details | null;
  /**
   * Whether the thanks has been said. Once a visit: a second message gets its check and nothing
   * more, where the same note under every message read as a form confirming itself.
   */
  thanked: boolean;
};

/**
 * The live conversation for this page load. Module state, so it survives the tab switch: the tabs
 * are real routes, and a reader who writes, wanders off to the gallery and comes back should find
 * what they wrote. Not persisted beyond the page load — a chat that remembered a stranger's message
 * across visits would be a stranger thing than one that forgot it.
 */
let session: Session = { live: [], step: 'compose', unsent: null, details: null, thanked: false };
let nextId = 1;

/**
 * Whether this page load has already played the opening. Read in a state initialiser and written in
 * an effect, which keeps hydration honest: the server and the hydrating client both see `false`,
 * and only a later client-side mount — back from `/gallery` — sees `true` and skips it.
 */
let introPlayed = false;

/** How a send time is written: the reader's own clock, on the 24-hour dial — "14:05". */
function clockLabel(date: Date): string {
  return date.toLocaleTimeString('en-GB', { hour: '2-digit', minute: '2-digit', hourCycle: 'h23' });
}

/**
 * "Now", read once per page load: the time the reader's side of the conversation is stamped with.
 * Frozen rather than ticking, so a message does not appear to be re-sent every minute it is read.
 * Through `useSyncExternalStore` with an empty server snapshot, because the export is built hours
 * or weeks before anyone reads it — the server has no "now" worth rendering, and a client value in
 * the first render would be a hydration mismatch. The time fills in right after hydration; it sits
 * beside "Seen", so nothing moves when it does.
 */
let openedAt: string | null = null;
const noSubscription = () => () => {};
function openedAtSnapshot(): string {
  openedAt ??= clockLabel(new Date());
  return openedAt;
}
function useOpenedAt(): string {
  return useSyncExternalStore(noSubscription, openedAtSnapshot, () => '');
}

/** Escapes a visitor's own words before they go into a note that is rendered as markdown. */
function literal(text: string): string {
  return text.replace(/([\\`*_{}[\]()#+\-.!<>|~])/g, '\\$1');
}

/**
 * The note after a delivery: thanks, by first name if one was given, and what happens next — a reply
 * to the address, or, without one, that there is nowhere to send one.
 */
function thanks({ name, email }: Details): string {
  const first = name.split(/\s+/)[0];
  const opening = first ? `Thanks, ${literal(first)}!` : 'Thanks!';
  return email
    ? `${opening} Your message is with Haythem, who'll reply to ${literal(email)}.`
    : `${opening} Your message is with Haythem. Without an email there's no way to reply, but it will be read.`;
}

// ---------------------------------------------------------------------------
// The conversation
// ---------------------------------------------------------------------------

/**
 * The reader's send time and its receipt: a clock while sending, one check when delivered, two when
 * read — the marks a chat draws instead of the words, which say the same in less room. A message
 * still sending has no time yet.
 */
type Receipt = { time: string; status: 'sending' | 'delivered' | 'seen' };

/** A message drawn as markdown: an authored one, or a live reply of mine, which is only its text. */
type TextMessage = Extract<ConversationMessage, { kind: 'text' }>;

type Bubble =
  | { key: string; kind: 'text'; message: TextMessage; meta?: Receipt }
  | { key: string; kind: 'plain'; text: string; meta?: Receipt; draft?: boolean }
  | { key: string; kind: 'works'; files: string[]; label?: string }
  | { key: string; kind: 'note'; text: string };

/** A run of bubbles from one side, or of the chat's own notes (`system`), which belong to neither. */
type Group = { from: ConversationSender | 'system'; bubbles: Bubble[]; live: boolean };

/** Where a bubble sits in its run — which corners tighten, and whether it carries the tail. */
type RunPosition = 'single' | 'first' | 'middle' | 'last';

/**
 * Each bubble's place in its run, the way Telegram groups consecutive messages: only the last
 * carries the tail, and the corners where two bubbles meet tighten on the sender's side. Rows of
 * images sit inside a run without being part of it. A message about a new CV entry starts a new run,
 * since it already starts after a pause — the gap a chat leaves when time has passed.
 */
function runPositions(group: Group): (RunPosition | null)[] {
  const runs: number[][] = [];
  group.bubbles.forEach((bubble, b) => {
    if (bubble.kind === 'works' || bubble.kind === 'note') return;
    if (!runs.length || startsEntry(bubble, b)) runs.push([]);
    runs[runs.length - 1].push(b);
  });
  const positions: (RunPosition | null)[] = group.bubbles.map(() => null);
  for (const run of runs) {
    run.forEach((b, i) => {
      positions[b] = run.length === 1 ? 'single' : i === 0 ? 'first' : i === run.length - 1 ? 'last' : 'middle';
    });
  }
  return positions;
}

/**
 * Whether a bubble is about a new CV entry, after other messages of mine. It starts a new run, after
 * a longer pause — the gap a chat leaves when time passed between two messages — unless its marker
 * says it `continues` the run before it.
 */
function startsEntry(bubble: Bubble, index: number): boolean {
  return index > 0 && bubble.kind === 'text' && Boolean(bubble.message.cv) && !bubble.message.continues;
}

/**
 * The fetch priority of a picture that is screens down the page when it loads: the piles after the
 * opening's, the recommendations' avatars, an app's icon in a message.
 *
 * **It is there to stop a preload, not to slow a request.** React preloads every `<img>` in the
 * server's HTML that is neither lazy nor low priority, on the reasoning that a picture in the
 * markup is one the first paint is waiting for. Here that was 27 `<link rel="preload">` at the top
 * of `<head>` for pictures nobody has scrolled to, which Cloudflare then lifts into the response's
 * `Link` header and sends as Early Hints, so the browser was told to fetch them before it had the
 * document, ahead of the stylesheet and the font. Marked low they are still eager — `loading` is
 * untouched, for the reason `Attachments` gives against lazy thumbnails — and the browser finds
 * them where they are in the markup.
 */
const BELOW_THE_FOLD = 'low' as const;

/** The gap between one message and the next inside a group during the opening, in seconds. */
const STAGGER = 0.28;

type Timing = { enter: number; typingAt: number | null; seenAt: number | null };

/**
 * How many groups the opening plays: the reader's first message and my reply to it, which is what a
 * reader at the top of the page can see arriving. Counted by position, so editing the first two
 * groups of `conversation.md` changes the opening.
 */
const OPENING_GROUPS = 2;

/**
 * When each group of the opening arrives, in seconds from mount: the reader's message, then my dots
 * for a beat, then my messages one after another — and the reader's "Seen" appearing as my dots
 * start, since that is the moment it was read.
 *
 * **Only the opening has a timing, and everything after it is there from the first frame.** Every
 * later group used to take the last choreographed group's time, on the reasoning that it was below
 * the fold and would not be seen landing. But a message waiting its turn is held at `opacity: 0`
 * by the animation's fill, so for the first four to five seconds of every page load the rest of the
 * conversation was blank: a reader who scrolled straight down, or reloaded half-way through the
 * page, was shown the header, the input and nothing between them. It was also four groups, from
 * when the file opened on a greeting; on today's file that reached two answers down the page.
 */
function schedule(groups: Group[], start: number): Timing[] {
  const times: Timing[] = [];
  let t = start;
  groups.slice(0, OPENING_GROUPS).forEach((group) => {
    if (group.from === 'me') {
      const typingAt = t;
      const enter = typingAt + 0.8;
      times.push({ enter, typingAt, seenAt: null });
      t = enter + (group.bubbles.length - 1) * STAGGER + 0.7;
    } else {
      times.push({ enter: t, typingAt: null, seenAt: null });
      t += 0.5;
    }
  });
  // The reader's message is marked Seen when the reply after it starts being typed.
  times.forEach((time, index) => {
    if (groups[index].from !== 'visitor') return;
    time.seenAt = times[index + 1]?.typingAt ?? time.enter + 0.4;
  });
  return times;
}

type ConversationProps = {
  conversation: ResolvedConversation;
  /** The address offered when a message fails to send. */
  contactEmail?: string;
  /** The avatar on a thread button. */
  photoUrl: string;
  /** My first name: who my side of the conversation is announced as. See the group's label. */
  name: string;
};

const Conversation: React.FC<ConversationProps> = ({ conversation, contactEmail, photoUrl, name }) => {
  const { messages, media, darkMedia, icons, tiles, platformTiles } = conversation;
  const reducedMotion = usePrefersReducedMotion();
  const [intro] = useState(() => !introPlayed);
  useEffect(() => {
    introPlayed = true;
  }, []);

  // ── The lightbox, for inline thumbnails (a row of images opens its own) ──
  const [opened, setOpened] = useState<{ items: ResolvedMedia[]; index: number; key: string } | null>(null);
  const context = useMemo<ChatContextValue>(() => ({
    media,
    darkMedia,
    icons,
    tiles,
    platformTiles,
    open: (files, index) => {
      const items: ResolvedMedia[] = [];
      let start = 0;
      files.forEach((file, i) => {
        const resolved = media[file];
        if (!resolved) return;
        if (i === index) start = items.length;
        items.push(resolved);
      });
      if (items.length) setOpened({ items, index: start, key: `${files[index]}:${index}` });
    },
  }), [media, darkMedia, icons, tiles, platformTiles]);

  // ── The live conversation ──
  // A send cut off by leaving the page comes back as the draft it was, and the input as the step
  // that sends it: what became of the request is not known here.
  const [live, setLive] = useState<LiveMessage[]>(() => session.live.map((message) => (
    message.kind === 'sent' && message.state === 'sending' ? { ...message, state: 'draft' } : message
  )));
  const [step, setStep] = useState<ComposerStep>(() => session.step === 'sending' ? 'details' : session.step);
  const [unsent, setUnsent] = useState<Unsent | null>(() => session.unsent);
  const [details, setDetails] = useState<Details | null>(() => session.details);
  const [thanked, setThanked] = useState(() => session.thanked);
  useEffect(() => {
    session = { live, step, unsent, details, thanked };
  }, [live, step, unsent, details, thanked]);

  const sender = useMessageSender();
  const timers = useRef<ReturnType<typeof setTimeout>[]>([]);
  useEffect(() => () => timers.current.forEach(clearTimeout), []);
  const later = useCallback((then: () => void, ms: number) => {
    timers.current.push(setTimeout(then, ms));
  }, []);

  const add = useCallback((message: LiveMessage) => {
    setLive((current) => [...current, message]);
  }, []);

  /** A note from the chat, a beat after what prompted it. */
  const note = useCallback((text: string) => {
    later(() => add({ id: nextId++, kind: 'note', text }), reducedMotion ? 0 : NOTE_MS);
  }, [add, later, reducedMotion]);

  const update = useCallback((id: number, change: Partial<Pick<Extract<LiveMessage, { kind: 'sent' }>, 'state' | 'sentAt'>>) => {
    setLive((current) => current.map((message) => (
      message.id === id && message.kind === 'sent' ? { ...message, ...change } : message
    )));
  }, []);

  const deliver = useCallback(async (message: Unsent, given: Details, honeypot: string) => {
    setStep('sending');
    update(message.id, { state: 'sending' });
    const started = Date.now();
    // Either form's honeypot filled is a bot: the details step's, or the one the message was
    // written in, carried on the message (see `Unsent`).
    const website = honeypot || message.trap;
    const result = await sender.deliver({ ...given, message: message.text, website });
    later(() => {
      track(result.ok ? 'Message sent' : 'Message failed', {
        name: Boolean(given.name),
        email: Boolean(given.email),
      });
      if (result.ok) {
        update(message.id, { state: 'delivered', sentAt: clockLabel(new Date()) });
        setUnsent(null);
        setStep('compose');
        if (!thanked) {
          setThanked(true);
          note(thanks(given));
        }
        return;
      }
      // Back to a draft, with the name and email still filled in, so Send tries again.
      update(message.id, { state: 'draft' });
      setUnsent(message);
      setStep('details');
      const fallback = contactEmail
        ? ` You can try again, or email [${contactEmail}](mailto:${contactEmail}).`
        : ' Try again in a moment.';
      note(`Not sent. ${literal(result.error)}${fallback}`);
    }, Math.max(0, SENDING_MS - (Date.now() - started)));
  }, [contactEmail, later, note, sender, thanked, update]);

  const submitMessage = useCallback((text: string, honeypot: string) => {
    const message: Unsent = { id: nextId++, text, trap: honeypot };
    const bubble = { id: message.id, text, kind: 'sent' as const, sentAt: null };
    // A second message in a visit goes straight out: the name and email were asked for once. It is
    // still held as `unsent` while it goes, as the first is, because a send cut off by leaving the
    // page comes back as the details step, and that step sends `unsent`: left empty, its Skip and
    // Send did nothing and the input never came back.
    if (details) {
      add({ ...bubble, state: 'sending' });
      setUnsent(message);
      void deliver(message, details, honeypot);
      return;
    }
    add({ ...bubble, state: 'draft' });
    setUnsent(message);
    setStep('details');
    note("Almost sent. If you'd like a reply, leave your name and email below. Both are optional, or skip to send it as it is.");
  }, [add, deliver, details, note]);

  const submitDetails = useCallback((given: Details, honeypot: string) => {
    if (!unsent) return;
    const clean = { name: given.name.trim(), email: given.email.trim() };
    setDetails(clean);
    void deliver(unsent, clean, honeypot);
  }, [deliver, unsent]);

  const openedAtLabel = useOpenedAt();

  // ── Messages become bubbles, consecutive bubbles from one sender become a group ──
  const groups = useMemo(() => {
    const result: Group[] = [];
    const push = (from: Group['from'], bubble: Bubble, isLive: boolean) => {
      const last = result[result.length - 1];
      if (last?.from === from && last.live === isLive) last.bubbles.push(bubble);
      else result.push({ from, bubbles: [bubble], live: isLive });
    };
    messages.forEach((message, m) => {
      if (message.kind === 'text') {
        push(message.from, {
          key: `m${m}`,
          kind: 'text',
          message,
          // The reader's side of the authored conversation was "sent" when they opened the page,
          // and I have read it — that is the premise of the whole page.
          meta: message.from === 'visitor' ? { time: openedAtLabel, status: 'seen' } : undefined,
        }, false);
      } else {
        push('me', { key: `m${m}`, kind: 'works', files: message.works, label: message.label }, false);
      }
    });
    live.forEach((message) => {
      if (message.kind === 'note') {
        push('system', { key: `live${message.id}`, kind: 'note', text: message.text }, true);
        return;
      }
      // The reader's own words are shown as typed, never as markdown.
      push('visitor', {
        key: `live${message.id}`,
        kind: 'plain',
        text: message.text,
        draft: message.state === 'draft',
        meta: message.state === 'sending'
          ? { time: '', status: 'sending' }
          : message.state === 'delivered' ? { time: message.sentAt ?? '', status: 'delivered' } : undefined,
      }, true);
    });
    return result;
  }, [messages, live, openedAtLabel]);

  const authoredCount = groups.filter((group) => !group.live).length;
  const times = schedule(groups.filter((group) => !group.live), 0.15);

  // A new live message, or the dots, scroll into view above the input — the way a chat jumps to the
  // latest. Not on mount: the restored session of a reader coming back from the gallery is not news.
  const endRef = useRef<HTMLDivElement>(null);
  const seen = useRef(live.length);
  useEffect(() => {
    if (live.length === seen.current) return;
    seen.current = live.length;
    endRef.current?.scrollIntoView({ block: 'end', behavior: reducedMotion ? 'auto' : 'smooth' });
  }, [live.length, reducedMotion]);

  return (
    <ChatContext.Provider value={context}>
      <section
        className={styles.thread}
        aria-label="Conversation"
        data-intro={intro || undefined}
        // The opening's stagger, handed to the stylesheet so the two cannot disagree about it.
        style={{ '--stagger': `${STAGGER}s` } as React.CSSProperties}
      >
        {groups.map((group, g) => {
          if (group.from === 'system') {
            return (
              <div key={group.bubbles[0].key} className={styles.group} data-from="system" data-live="" aria-live="polite">
                {group.bubbles.map((bubble) => bubble.kind === 'note' && (
                  <div key={bubble.key} className={`${styles.message} ${styles.noteMessage}`}>
                    <div className={styles.note}><MessageText text={bubble.text} /></div>
                  </div>
                ))}
              </div>
            );
          }
          const { from } = group;
          // Only the opening's groups have one; see `schedule`.
          const time = g < authoredCount ? times[g] : undefined;
          const positions = runPositions(group);
          return (
            <div
              key={group.bubbles[0].key}
              className={styles.group}
              data-from={group.from}
              // A live reply animates in on arrival; the authored conversation runs on the schedule.
              data-live={group.live || undefined}
              // What the stylesheet's opening is scoped to: a group without it is never hidden.
              data-opening={time ? '' : undefined}
              style={time ? {
                '--enter': `${time.enter}s`,
                ...(time.seenAt != null ? { '--seen-at': `${time.seenAt}s` } : {}),
              } as React.CSSProperties : undefined}
              // A live message's receipt is announced as it changes; the authored conversation is
              // just read.
              aria-live={group.live ? 'polite' : undefined}
            >
              {/* Who is speaking. On screen that is the side a bubble sits on and its colour, and
                  nothing in the markup said it: read aloud, the page was one voice asking itself
                  questions. The words are the ones `/llms.txt`'s transcript uses, and a reader's
                  own message is theirs. Once per run, as the tail is. */}
              <span className={styles.srOnly}>
                {from === 'me' ? name : group.live ? 'You' : 'Visitor'}:{' '}
              </span>
              {time?.typingAt != null && (
                <TypingDots
                  className={styles.introTyping}
                  aria-hidden="true"
                  style={{
                    '--typing-at': `${time.typingAt}s`,
                    '--typing-for': `${time.enter - time.typingAt}s`,
                  } as React.CSSProperties}
                />
              )}
              {group.bubbles.map((bubble, b) => (
                <BubbleView
                  key={bubble.key}
                  bubble={bubble}
                  from={from}
                  index={b}
                  position={positions[b]}
                  pause={startsEntry(bubble, b)}
                  opening={Boolean(time)}
                  photoUrl={photoUrl}
                />
              ))}
            </div>
          );
        })}

        <div ref={endRef} className={styles.end} aria-hidden="true" />

        {MESSAGES_ENABLED && (
          <ChatComposer
            step={step}
            details={details}
            widgetRef={sender.widgetRef}
            onPrime={sender.prime}
            onMessage={submitMessage}
            onDetails={submitDetails}
          />
        )}
      </section>
      <AnimatePresence>
        {opened && (
          <Lightbox
            // Keyed on what was opened, because `startingIndex` is read only at mount — the reason
            // `Gallery` keys its own.
            key={opened.key}
            attachments={opened.items}
            startingIndex={opened.index}
            close={() => setOpened(null)}
          />
        )}
      </AnimatePresence>
    </ChatContext.Provider>
  );
};

const BubbleView: React.FC<{
  bubble: Bubble;
  from: ConversationSender;
  index: number;
  /** Its place in its run; null for a row of images, which is not a bubble. */
  position: RunPosition | null;
  /** Starts a new CV entry: a longer gap above it. */
  pause: boolean;
  /** In one of the groups the opening plays, which is what sits at the first window's foot. */
  opening: boolean;
  photoUrl: string;
}> = ({ bubble, from, index, position, pause, opening, photoUrl }) => {
  const style = { '--i': index } as React.CSSProperties;
  const tail = position === 'last' || position === 'single';

  if (bubble.kind === 'note') return null;

  if (bubble.kind === 'works') {
    return (
      <div className={`${styles.message} ${styles.works}`} style={style}>
        <WorksRow files={bubble.files} label={bubble.label} height={ROW_HEIGHT} />
      </div>
    );
  }

  if (from === 'visitor') {
    return <SentMessage bubble={bubble} position={position} tail={tail} style={style} />;
  }

  // Mine are always markdown: the reader's own words are the only plain ones.
  if (bubble.kind !== 'text') return null;
  return (
    <ReceivedMessage
      message={bubble.message}
      position={position ?? 'single'}
      pause={pause}
      opening={opening}
      photoUrl={photoUrl}
      style={style}
    />
  );
};

/** One of the reader's messages, narrowed to its widest line: see `useFitWidth`. */
const SentMessage: React.FC<{
  bubble: Extract<Bubble, { kind: 'text' | 'plain' }>;
  position: RunPosition | null;
  tail: boolean;
  style: React.CSSProperties;
}> = ({ bubble, position, tail, style }) => {
  const frameRef = useRef<HTMLDivElement>(null);
  const bubbleRef = useRef<HTMLDivElement>(null);
  const draft = bubble.kind === 'plain' && bubble.draft;
  // The time and the receipt take room on the last line as they change, so the bubble is fitted
  // again each time. The time is part of it for the opening: the authored messages hydrate with the
  // server's empty time and are fitted then, before the clock's value replaces it, and a bubble
  // narrowed to lines without the time took a third line when the time arrived.
  useFitWidth(
    bubbleRef,
    frameRef,
    true,
    bubble.meta ? `${bubble.meta.time} ${bubble.meta.status ?? ''}` : draft ? 'draft' : undefined,
  );
  return (
    <div ref={frameRef} className={styles.message} style={style}>
      <div ref={bubbleRef} className={styles.sent} data-pos={position ?? undefined} data-draft={draft || undefined}>
        <SmoothSkin className={styles.skin} edge tail={tail ? 'right' : undefined} />
        {/* A plain message's text in a span of its own, so it can keep its line height where the
            bubble's is the time's: see `.metaSpacer`. */}
        {bubble.kind === 'plain' ? <span>{bubble.text}</span> : <MessageText text={bubble.message.text} />}
        {draft && <span className={styles.srOnly}>, not sent yet</span>}
        {bubble.meta && <InlineMeta text={bubble.meta.time} status={bubble.meta.status} />}
        {tail && <BubbleTail side="sent" />}
      </div>
    </div>
  );
};

/**
 * A send time inside a bubble, at its bottom-right corner — where a chat puts it. It is drawn twice:
 * once invisibly at the end of the text, which reserves its width on the last line, and once
 * visibly, pinned to the corner. So the time never overlaps the words and never costs a line it does
 * not need.
 *
 * The reserve is glued to the last word — a plain inline after the text with no space between them,
 * opened by a word joiner for the punctuation that would otherwise allow a break (`!`, `?`). When
 * the time does not fit, the last word goes down with it, so a date never sits on a line by itself;
 * and `text-wrap: pretty` reads the pair as one word, so it lifts another beside them instead of
 * leaving them as the paragraph's orphan. As a separate box the reserve counted as a second word,
 * and the orphan stayed.
 */
const InlineMeta: React.FC<{ text: string; status?: Receipt['status'] }> = ({ text, status }) => {
  const content = (
    <>
      {text}
      {status === 'sending' ? <SendingClock /> : status && <Checks status={status} />}
    </>
  );
  return (
    <>
      <span className={styles.metaSpacer} aria-hidden="true">{'\u2060'}{content}</span>
      <span className={styles.metaCorner}>
        {content}
        {status && <span className={styles.srOnly}>{RECEIPT_WORDS[status]}</span>}
      </span>
    </>
  );
};

const RECEIPT_WORDS: Record<Receipt['status'], string> = {
  sending: ', sending',
  delivered: ', delivered',
  seen: ', read',
};

/** A clock with its hand going round, where a chat shows a message still on its way. */
const SendingClock: React.FC = () => (
  <svg className={styles.clock} viewBox="0 0 12 12" aria-hidden="true">
    <circle cx="6" cy="6" r="4.85" />
    <path d="M6 6h2.1" />
    <path className={styles.clockHand} d="M6 6V3" />
  </svg>
);

/** One check for delivered, two for read — the second offset onto the first, the way chats draw it. */
const Checks: React.FC<{ status: 'delivered' | 'seen' }> = ({ status }) => (
  <svg className={styles.checks} viewBox="0 0 16 10" aria-hidden="true" data-status={status}>
    <path d="M1.5 5.5 4.5 8.5 10.5 1.5" />
    {status === 'seen' && <path d="M7 7.6 7.9 8.5 13.9 1.5" />}
  </svg>
);

/**
 * One of my messages: the bubble, and inside it, at its foot, the thread button and the dates, with
 * the thread opening below them — still inside the bubble, which grows to hold it.
 *
 * The thread is `contain: inline-size`, so while closed its bullets — and a row of pictures, which is
 * wider than anything — do not widen the bubble; open, they wrap to the width the message already
 * has. The collapse is `grid-template-rows` 0fr → 1fr, the CV's own Show Details mechanism, with
 * `inert` while closed so links inside leave the tab order too.
 */
const ReceivedMessage: React.FC<{
  message: TextMessage;
  position: RunPosition;
  pause: boolean;
  opening: boolean;
  photoUrl: string;
  style: React.CSSProperties;
}> = ({ message, position, pause, opening, photoUrl, style }) => {
  const {
    text, time, details, detailParts, stackLabel, threadLabel, forwarded,
    stackWorks: stackFiles, threadWorks: threadFiles, threadWorksByEntry: threadFilesByEntry,
  } = message;
  // What the thread is reported as when it is opened — its CV entry or its row's label.
  const trackAs = message.cv ?? threadLabel ?? stackLabel;
  // `study`: the button is a link to that case study, and there is no thread behind it.
  const study = message.study;
  // `nothread`: no button and nothing behind it, and the pile is what opens — into its row.
  const noThread = Boolean(message.noThread);
  const [open, setOpen] = useState(false);
  // A thread's rows are mounted the first time it opens and kept after. Mounted while closed, each
  // fetched its thumbnails and started a drag scroller, with its window listeners, on page load.
  const [rowsMounted, setRowsMounted] = useState(false);
  const id = useId();
  const pile = useRef<PileHandle>(null);
  const { media } = useContext(ChatContext);

  const bullets = (details?.match(/^\s*[*-]\s+/gm) ?? []).length;
  const placed = Object.values(threadFilesByEntry ?? {}).flat();
  const hasThread = !noThread && !study && Boolean(details || threadFiles?.length || stackFiles?.length || placed.length);
  const photos = (threadFiles?.length ?? 0) + (stackFiles?.length ?? 0) + placed.length;
  // One phrase, verb first: "View 5 highlights", "Hide details".
  const noun = bullets > 1
    ? `${bullets} highlights`
    : details ? 'details' : `${photos} ${photos === 1 ? 'photo' : 'photos'}`;
  const label = open ? `Hide ${bullets > 1 ? 'highlights' : noun.replace(/^\d+ /, '')}` : `View ${noun}`;
  const tail = position === 'last' || position === 'single';
  // Only a bubble of text is narrowed to its lines: a thread's foot, a pile or a forwarded card each
  // sets a width of its own.
  const frameRef = useRef<HTMLDivElement>(null);
  const bubbleRef = useRef<HTMLDivElement>(null);
  useFitWidth(bubbleRef, frameRef, !hasThread && !study && !stackFiles?.length && !forwarded);

  // Everything a press here would bring in as a row, fetched while the reader is still on the way
  // to pressing it. See `warmRow`.
  const warm = () => {
    if (open || (!hasThread && !stackFiles?.length)) return;
    warmRow([...(stackFiles ?? []), ...(threadFiles ?? []), ...placed], media);
  };

  const toggle = () => {
    if (!open) track('Thread opened', { message: trackAs ?? 'message' });
    // Where the pictures are now, before the switch, so they can travel to where they will be.
    pile.current?.capture();
    setOpen((value) => !value);
    setRowsMounted(true);
  };

  // With no thread, pressing the pile spreads it into the row, once; the row's own thumbnails then
  // open the lightbox.
  const spread = () => {
    if (open) return;
    track('Pictures spread', { message: trackAs ?? 'message' });
    pile.current?.capture();
    setOpen(true);
  };

  return (
    <div
      ref={frameRef}
      className={styles.message}
      style={style}
      data-open={open || undefined}
      data-pause={pause || undefined}
      onPointerEnter={warm}
      onPointerDown={warm}
      onFocus={warm}
    >
      <div className={styles.stack}>
        <div ref={bubbleRef} className={styles.received} data-pos={position}>
          <SmoothSkin className={styles.skin} edge tail={tail ? 'left' : undefined} />
          {forwarded ? <ForwardedCard forwarded={forwarded} text={text} /> : <MessageText text={text} />}
          {stackFiles?.length ? (
            <WorksPile
              ref={pile}
              files={stackFiles}
              label={stackLabel}
              open={open}
              eager={opening}
              onPress={noThread ? spread : undefined}
            />
          ) : null}
          {!hasThread && !study && time && <InlineMeta text={time} />}
          {study && (
            // The thread button's place and look, as a link: the case study is the whole story,
            // where a thread would be a few bullets of it. A plain `<a>`, as in the prose — the
            // study is under another root layout, so it is a full page load either way.
            <div className={styles.metaRow}>
              <a
                className={styles.threadButton}
                href={`/${study}`}
                data-umami-event="Case study opened"
                data-umami-event-study={study}
              >
                {/* eslint-disable-next-line @next/next/no-img-element -- a 16px avatar, already loaded by the header */}
                <img className={styles.threadAvatar} src={photoUrl} alt="" width={16} height={16} />
                <span className={styles.threadLabel}>View case study</span>
              </a>
              {time && <span className={styles.metaTime}>{time}</span>}
            </div>
          )}
          {hasThread && (
            <div className={styles.metaRow}>
              <button
                type="button"
                className={styles.threadButton}
                aria-expanded={open}
                aria-controls={id}
                onClick={toggle}
              >
                {/* eslint-disable-next-line @next/next/no-img-element -- a 16px avatar, already loaded by the header */}
                <img className={styles.threadAvatar} src={photoUrl} alt="" width={16} height={16} />
                {/* View and Hide roll into each other and the count and noun hold still: Scritto
                    keeps the glyphs two strings share. */}
                <Scritto className={styles.threadLabel} value={label} />
              </button>
              {time && <span className={styles.metaTime}>{time}</span>}
            </div>
          )}
          {hasThread && (
            <div id={id} className={styles.threadBody} inert={!open}>
              <div className={styles.threadClip}>
                <div className={styles.threadContent}>
                  {detailParts
                    // Entry by entry, each followed by any images placed under it.
                    ? detailParts.map((part) => (
                      <Fragment key={part.cv || 'more'}>
                        <MessageText text={part.text} />
                        {rowsMounted && threadFilesByEntry?.[part.cv]?.length ? (
                          <div className={styles.threadRow}>
                            <WorksRow files={threadFilesByEntry[part.cv]} label={threadLabel} height={THREAD_ROW_HEIGHT} />
                          </div>
                        ) : null}
                      </Fragment>
                    ))
                    : details && <MessageText text={details} />}
                  {rowsMounted && threadFiles?.length ? (
                    <div className={styles.threadRow}>
                      <WorksRow files={threadFiles} label={threadLabel} height={THREAD_ROW_HEIGHT} />
                    </div>
                  ) : null}
                </div>
              </div>
            </div>
          )}
          {tail && <BubbleTail side="received" />}
        </div>
      </div>
    </div>
  );
};

/**
 * A recommendation forwarded into my bubble, drawn the way a chat previews a shared post: a
 * "Forwarded from LinkedIn" line, then a card on the page's ground holding an opening quote mark,
 * their words, and who wrote them — photo or initials, name, role, and the platform's mark. The
 * card is what says plainly that the words are theirs, not mine.
 *
 * A recommendation is long and a chat is read in passing, so the card leads with the part marked
 * `==…==` (see `forwardedQuote`) and opens to the whole on a press — of its "See more", or anywhere
 * on the card for a pointer. Open, every word is there and the part it led with stays in the page's
 * full ink while the rest takes the secondary one, so the eye finds where it was. Five things:
 *
 * - **The words are rendered as written, never as markdown**: they are someone else's.
 * - **The height animates, on the Web Animations API**: the two states are different content, so
 *   the thread's `0fr → 1fr` has nothing to collapse. Measured before the switch and after it, the
 *   pile's `capture` arrangement, on the thread's 360ms ease-out.
 * - **The toggle is a different element in each state** (it sits inline at the end of different
 *   text), so a keyboard press hands focus to its successor rather than dropping it on the body.
 * - **A press on the card that ends a selection is a selection**, not a request to open it.
 * - **The card is the bubble's full width either way** (`.stack:has(.forwarded)`), so opening one
 *   grows it downwards only, and the two cards read as a set however short their excerpts are.
 */
const ForwardedCard: React.FC<{ forwarded: Forwarded; text: string }> = ({ forwarded, text }) => {
  const { icons } = useContext(ChatContext);
  const quote = useMemo(() => forwardedQuote(text), [text]);
  const { excerpt } = quote;
  const [open, setOpen] = useState(false);
  const id = useId();
  const reducedMotion = usePrefersReducedMotion();
  const bodyRef = useRef<HTMLQuoteElement>(null);
  const toggleRef = useRef<HTMLButtonElement>(null);
  /** The quote's height just before a switch, for the animation to start from. */
  const from = useRef<number | null>(null);
  const refocus = useRef(false);

  const toggle = (next: boolean) => {
    from.current = bodyRef.current?.getBoundingClientRect().height ?? null;
    refocus.current = document.activeElement === toggleRef.current;
    if (next) track('Recommendation opened', { from: forwarded.name });
    setOpen(next);
  };

  useLayoutEffect(() => {
    const body = bodyRef.current;
    const start = from.current;
    from.current = null;
    if (refocus.current) {
      refocus.current = false;
      toggleRef.current?.focus({ preventScroll: true });
    }
    if (!body || start === null || reducedMotion) return;
    const end = body.getBoundingClientRect().height;
    if (Math.abs(end - start) < 1) return;
    const easing = 'cubic-bezier(0.33, 1, 0.68, 1)';
    body.style.overflow = 'clip';
    const grow = body.animate({ height: [`${start}px`, `${end}px`] }, { duration: 360, easing });
    // The words that arrive fade in under the moving edge rather than being uncovered at full ink.
    const fade = body.animate({ opacity: [0.35, 1] }, { duration: 280, easing: 'ease-out' });
    const done = () => { body.style.overflow = ''; };
    grow.onfinish = done;
    return () => {
      grow.cancel();
      fade.cancel();
      done();
    };
  }, [open, reducedMotion]);

  const toggleButton = excerpt ? (
    <button
      ref={toggleRef}
      type="button"
      className={styles.seeMore}
      aria-expanded={open}
      aria-controls={id}
      onClick={() => toggle(!open)}
    >
      {open ? 'See less' : 'See more'}
      <span className={styles.srOnly}> of {forwarded.name}&rsquo;s recommendation</span>
    </button>
  ) : null;

  const avatar = forwarded.avatar ? icons[forwarded.avatar] : undefined;
  const initials = forwarded.name
    .split(/\s+/)
    .map((word) => word.replace(/[^\p{L}]/gu, '')[0] ?? '')
    .filter(Boolean)
    .slice(0, 2)
    .join('')
    .toUpperCase();
  const platform = forwarded.source && hasPlatformIcon(forwarded.source) ? forwarded.source : null;

  return (
    <div className={styles.forwarded}>
      <p className={styles.forwardedLabel}>
        <svg viewBox="0 0 12 12" aria-hidden="true">
          <path d="M7 2.5 10 5.5 7 8.5M10 5.5H5a3 3 0 0 0-3 3v1" fill="none" stroke="currentColor" strokeWidth="1.3" strokeLinecap="round" strokeLinejoin="round" />
        </svg>
        <span>
          Forwarded
          {forwarded.source && (
            <>
              {' from '}
              {platform && <PlatformIcon platform={platform} className={styles.forwardedSource} />}
              {platform ? ` ${forwarded.source}` : forwarded.source}
            </>
          )}
        </span>
      </p>
      <figure
        className={styles.forwardedCard}
        data-closed={(excerpt && !open) || undefined}
        onClick={(event) => {
          // The toggle handles its own press; and a drag that selected words is a selection.
          if (!excerpt || open || (event.target as Element).closest('button')) return;
          if (window.getSelection()?.isCollapsed === false) return;
          toggle(true);
        }}
      >
        <SmoothSkin className={styles.skin} edge />
        <span className={styles.quoteMark} aria-hidden="true">“</span>
        <blockquote ref={bodyRef} id={id} className={styles.forwardedQuote} data-open={(excerpt && open) || undefined}>
          {excerpt && !open ? (
            <p>
              {excerpt.cutBefore && '…'}
              {excerpt.text}
              {excerpt.cutAfter && '…'}
              {' '}
              {toggleButton}
            </p>
          ) : quote.paragraphs.map((runs, p) => (
            <p key={p}>
              {runs.map((run, r) => (
                run.picked ? <mark key={r}>{run.text}</mark> : <Fragment key={r}>{run.text}</Fragment>
              ))}
              {p === quote.paragraphs.length - 1 && toggleButton && <>{' '}{toggleButton}</>}
            </p>
          ))}
        </blockquote>
        <figcaption className={styles.forwardedAuthor}>
          <span className={styles.forwardedAvatar} aria-hidden="true">
            {avatar
              // eslint-disable-next-line @next/next/no-img-element -- a 30px pool image, resized by Cloudflare
              ? <img src={cloudflareImageUrl(avatar.url, { width: 30, height: 30, fit: 'cover' })} alt="" width={30} height={30} fetchPriority={BELOW_THE_FOLD} />
              : initials}
          </span>
          <span className={styles.forwardedWho}>
            <span className={styles.forwardedName}>{forwarded.name}</span>
            {forwarded.role && <span className={styles.forwardedRole}>{forwarded.role}</span>}
          </span>
        </figcaption>
      </figure>
    </div>
  );
};

/**
 * Pictures already asked for, kept so they stay decoded: a row that mounts later and asks for the
 * same URL paints at once. A few dozen thumbnails of a few KB each, at most, once a visit.
 */
const warmed = new Map<string, HTMLImageElement>();

/**
 * Starts loading a thread-height row's thumbnails before the row exists. The rows behind a reply
 * mount only when it opens (see `rowsMounted`), so without this every thumbnail was a fresh request
 * at the moment it was needed and showed its blank rim while the pile spread into it. Called on
 * intent — the pointer reaching the message, a press, keyboard focus — rather than on load, which
 * is what mounting the rows used to cost. The URLs come from `thumbnailSrc`, the one the row builds,
 * and the `framed` copy is `WorksRow`'s.
 */
function warmRow(files: string[], media: Record<string, ResolvedMedia>) {
  for (const file of files) {
    const item = media[file];
    const still = item && (item.type === 'video' ? item.posterUrl : item.url);
    if (!still) continue;
    const url = thumbnailSrc(still, { ...item, framed: item.floating && item.framed }, THREAD_ROW_HEIGHT, ROW_RIM);
    if (warmed.has(url)) continue;
    const img = new Image();
    img.decoding = 'async';
    img.src = url;
    img.decode().catch(() => {});
    warmed.set(url, img);
  }
}

/**
 * A row of images in the conversation: the CV's own thumbnail row — its drag, fades, arrows and
 * lightbox — taller, and mostly without the mat. The mat is the CV's treatment for a 90px footnote
 * under a heading; here the row is the picture, so a screenshot or a photo is shown edge to edge
 * whatever its asset says, by handing the row copies with `framed: false` rather than teaching it a
 * second mode.
 *
 * A `floating` asset keeps its mat, as it has on the CV: artwork on transparency (the volunteering
 * mockups) has no edge of its own, and edge to edge it sat straight on the rim with nothing to hold
 * it.
 */
const WorksRow: React.FC<{ files: string[]; label?: string; height: number }> = ({ files, label, height }) => {
  const { media } = useContext(ChatContext);
  const items = useMemo(
    () => files
      .map((file) => media[file])
      .filter((item): item is ResolvedMedia => Boolean(item))
      .map((item) => ({ ...item, framed: item.floating && item.framed })),
    [files, media],
  );
  if (!items.length) return null;
  return <Attachments attachments={items} label={label} height={height} rim={ROW_RIM} scrollbar={false} smooth />;
};

/**
 * A reply's pictures, kept in its bubble as a small pile of prints — the first three, the rest
 * counted on the top one — each the row's own thumbnail at a smaller size: its
 * picture's ratio, its rim, its outline and its hairline. Pressing the pile opens the pictures in
 * the lightbox; under the pointer it fans out, the way a hand spreads a stack of photos.
 *
 * **Opening the reply spreads the pile into the row, as one movement rather than a swap.** Before
 * the switch the reply asks the pile where its prints are (`capture`); after it, each of the row's
 * first thumbnails starts at the print it replaces — tilted, scaled, in the pile's place — and
 * travels to its own slot, and the thumbnails that were not in the pile slide in after them.
 * Closing runs the same thing backwards. It is a FLIP on the Web Animations API: measure, switch,
 * invert, play — so the layout is only ever the real pile or the real row.
 */
type PileHandle = { capture: () => void };

/** A print's height — a little under the row's 110px — and its rim and radius, the row's scaled. */
const PILE = { height: 88, radius: 8, rim: 3 };

/** The most prints a pile shows; the rest are counted on the top one. */
const PILE_SIZE = 3;

/** How far a print behind peeks out past the top one at rest, and how far it fans out. */
const PEEK = { rest: 10, fan: 56 };

/**
 * Room on the pile's left for a print peeking out there — and, fanned, a few px past the bubble's
 * text edge into its padding, which has room for it.
 */
const PILE_LEFT = 10;

type Pose = { x: number; y: number; r: number };

/**
 * Where each print rests and where it fans to, top print first, measured from the top print's edges
 * so prints of different widths stay in step. With three, one peeks out on the left and one on the
 * right, tilted away from each other, and they fan apart the same way; with two, the second peeks
 * out on the right.
 */
function pilePoses(widths: number[]): { rest: Pose; fan: Pose }[] {
  const [front] = widths;
  const left = widths.length > 2 ? PILE_LEFT : 0;
  const rightOf = (w: number, by: number) => left + front + by - w;
  const poses = widths.map((w, i) => {
    if (i === 0) return { rest: { x: left, y: 0, r: -1.5 }, fan: { x: left, y: -2, r: -2 } };
    if (i === 1 && widths.length > 2) {
      return { rest: { x: left - PEEK.rest, y: 1, r: -6 }, fan: { x: left - PEEK.rest - 8, y: -2, r: -9 } };
    }
    return { rest: { x: rightOf(w, PEEK.rest), y: -1, r: 6 }, fan: { x: rightOf(w, PEEK.fan), y: -4, r: 9 } };
  });
  // A print behind that is wider than the top one — a landscape photo under a portrait — reaches
  // past the top one's left edge when aligned by its right, and with it past the bubble's. So the
  // whole pile moves right until nothing at rest starts left of the pile, and nothing fanned starts
  // more than the fan's 8px into the bubble's padding.
  const shift = Math.max(0, ...poses.map((pose) => -pose.rest.x), ...poses.map((pose) => -8 - pose.fan.x));
  return poses.map((pose) => ({
    rest: { ...pose.rest, x: pose.rest.x + shift },
    fan: { ...pose.fan, x: pose.fan.x + shift },
  }));
}

/** The settle the site's motion uses: a spring's overshoot, as a curve. See `--ease-spring`. */
const SETTLE = 'cubic-bezier(0.34, 1.3, 0.64, 1)';

type PrintRect = { x: number; y: number; h: number };

/** The row's thumbnails, in order. */
function thumbnailsIn(slot: HTMLElement): HTMLElement[] {
  return [...slot.querySelectorAll<HTMLElement>('[data-thumbnail]')];
}

/** The pile's prints, top first — the markup has them back to front, so read their index. */
function printsIn(slot: HTMLElement): HTMLElement[] {
  return [...slot.querySelectorAll<HTMLElement>('[data-pile-card]')]
    .sort((a, b) => Number(a.dataset.pileCard) - Number(b.dataset.pileCard));
}

function centreOf(el: HTMLElement): PrintRect {
  const r = el.getBoundingClientRect();
  return { x: r.left + r.width / 2, y: r.top + r.height / 2, h: el.offsetHeight };
}

const WorksPile: React.FC<{
  ref: React.Ref<PileHandle>;
  files: string[];
  label?: string;
  open: boolean;
  /** The opening's pile, at the foot of the first window: its prints keep the browser's own priority. */
  eager?: boolean;
  /** What a press does instead of opening the lightbox: a reply with no thread spreads its pile. */
  onPress?: () => void;
}> = ({ ref, files, label, open, eager = false, onPress }) => {
  const { media, open: openLightbox } = useContext(ChatContext);
  const reduceMotion = usePrefersReducedMotion();
  const slotRef = useRef<HTMLDivElement>(null);
  const before = useRef<PrintRect[] | null>(null);
  const items = useMemo(
    () => files.map((file) => media[file]).filter((item): item is ResolvedMedia => Boolean(item)),
    [files, media],
  );

  // Each print's size, shapes and poses, from its picture: the row's rule for which are matted.
  const prints = useMemo(() => {
    const shown = items.slice(0, PILE_SIZE).map((item) => {
      const matted = item.floating && item.framed;
      const width = thumbnailWidth({ ...item, framed: matted }, PILE.height, PILE.rim);
      return { item, matted, width, paths: printPaths(width, PILE.height, PILE.radius, PILE.rim) };
    });
    const poses = pilePoses(shown.map((print) => print.width));
    return shown.map((print, i) => ({ ...print, ...poses[i] }));
  }, [items]);

  useImperativeHandle(ref, () => ({
    capture: () => {
      const slot = slotRef.current;
      if (!slot || reduceMotion) return;
      before.current = (open ? thumbnailsIn(slot) : printsIn(slot)).slice(0, PILE_SIZE).map(centreOf);
    },
  }), [open, reduceMotion]);

  useLayoutEffect(() => {
    const from = before.current;
    before.current = null;
    const slot = slotRef.current;
    if (!from?.length || !slot) return;
    delete slot.dataset.settling;

    if (open) {
      // Out of the pile: each thumbnail starts on the print it replaces. In the row they are in
      // reading order, so the later ones would paint over the first while they are still piled on
      // it; the top print stays on top until it has landed.
      thumbnailsIn(slot).forEach((el, i) => {
        const start = from[i];
        const end = centreOf(el);
        if (start) el.style.zIndex = String(PILE_SIZE - i + 1);
        const animation = el.animate(
          start
            ? [
              {
                transform: `translate(${start.x - end.x}px, ${start.y - end.y}px) rotate(${prints[i]?.rest.r ?? 0}deg) scale(${start.h / end.h})`,
              },
              { transform: 'none' },
            ]
            : [{ opacity: 0, transform: 'translateX(-24px) scale(0.92)' }, { opacity: 1, transform: 'none' }],
          { duration: start ? 560 : 440, easing: SETTLE, delay: start ? i * 30 : 90 + i * 30, fill: 'backwards' },
        );
        if (start) animation.finished.then(() => { el.style.zIndex = ''; }, () => {});
      });
      return;
    }

    // Back into it: each print starts on the thumbnail it came from, upright and full size. A
    // thumbnail the row had half scrolled or faded out past the bubble's edge would start as a whole
    // print hanging outside it, so the slot clips to the bubble (`data-settling`) until they land.
    slot.dataset.settling = '';
    const flights = printsIn(slot).flatMap((el, i) => {
      const start = from[i];
      const pose = prints[i]?.rest;
      if (!start || !pose) return [];
      const now = centreOf(el);
      // The print's centre without its resting offset, which the keyframes add back.
      const x = start.x - (now.x - pose.x);
      const y = start.y - (now.y - pose.y);
      return [el.animate(
        [
          { transform: `translate(${x}px, ${y}px) rotate(0deg) scale(${start.h / now.h})` },
          { transform: `translate(${pose.x}px, ${pose.y}px) rotate(${pose.r}deg)` },
        ],
        { duration: 480, easing: SETTLE, delay: i * 30, fill: 'backwards' },
      )];
    });
    // Settled or cut short (the reply reopened, which unmounts the prints), the clip goes.
    const land = () => { delete slot.dataset.settling; };
    Promise.all(flights.map((flight) => flight.finished)).then(land, land);
  }, [open, prints]);

  if (!prints.length) return null;
  const more = items.length - prints.length;

  return (
    <div ref={slotRef} className={styles.pileSlot} data-open={open || undefined}>
      {open ? (
        <div className={styles.threadRow}>
          <WorksRow files={files} label={label} height={THREAD_ROW_HEIGHT} />
        </div>
      ) : (
        <button
          type="button"
          className={styles.pile}
          data-spreads={onPress ? '' : undefined}
          style={{
            width: Math.max(...prints.map((print) => print.rest.x + print.width)) + 6,
            '--pile-height': `${THREAD_ROW_HEIGHT}px`,
            '--pile-card-height': `${PILE.height}px`,
            '--pile-card-rim': `${PILE.rim}px`,
          } as React.CSSProperties}
          onClick={onPress ?? (() => openLightbox(files, 0))}
          aria-label={`${onPress ? 'Show' : 'View'} the ${items.length} ${label ? `${label} ` : ''}${items.length === 1 ? 'picture' : 'pictures'}`}
        >
          {/* Back to front in the markup, so the top print paints last with no z-index. */}
          {prints.map((print, i) => ({ print, i })).reverse().map(({ print, i }) => {
            const { item, matted, width, paths, rest, fan } = print;
            const still = item.type === 'video' ? item.posterUrl ?? item.url : item.url;
            const face = matted
              ? imageBox(item, width, PILE.height, PILE.rim)
              : { width: width - 2 * PILE.rim, height: PILE.height - 2 * PILE.rim };
            return (
              <span
                key={item.url}
                className={styles.pileCard}
                data-pile-card={i}
                data-matted={matted || undefined}
                style={{
                  width,
                  '--rest-x': `${rest.x}px`,
                  '--rest-y': `${rest.y}px`,
                  '--rest-r': `${rest.r}deg`,
                  '--fan-x': `${fan.x}px`,
                  '--fan-y': `${fan.y}px`,
                  '--fan-r': `${fan.r}deg`,
                } as React.CSSProperties}
              >
                <PrintSkin className={styles.pileSkin} paths={paths} />
                <span className={styles.pileFace} style={matted ? undefined : { clipPath: paths.faceClip }}>
                  {/* eslint-disable-next-line @next/next/no-img-element -- a resized URL from Cloudflare, not next/image's pipeline */}
                  <img
                    // The row's own thumbnail, not one cut to the print's 88px: opening the reply
                    // puts these three in the row, and the same URL is already decoded there, so
                    // they land drawn rather than blank. See `warmRow`.
                    src={thumbnailSrc(still, { ...item, framed: matted }, THREAD_ROW_HEIGHT, ROW_RIM)}
                    alt=""
                    // See `BELOW_THE_FOLD`: every pile but the opening's is screens down the page.
                    fetchPriority={eager ? undefined : BELOW_THE_FOLD}
                    width={face.width}
                    height={face.height}
                    draggable={false}
                    style={matted ? { width: face.width, height: face.height } : undefined}
                  />
                </span>
                {/* The row's hairline at the picture's edge. */}
                <PrintHairline className={styles.pileHairline} paths={paths} />
                {i === 0 && item.type === 'video' && (
                  <span className={styles.pilePlay} aria-hidden="true">
                    <PlayGlyph />
                  </span>
                )}
                {i === 0 && more > 0 && <span className={styles.pileMore} aria-hidden="true">+{more}</span>}
              </span>
            );
          })}
        </button>
      )}
    </div>
  );
};

// ---------------------------------------------------------------------------
// Rich text inside a message
// ---------------------------------------------------------------------------

/**
 * Memoised on its text, because react-markdown parses on every render: without it, any change of
 * state above — a reply arriving, the dots, the lightbox — re-parsed every message on the page.
 */
const MessageText = memo(function MessageText({ text }: { text: string }) {
  const files = useMemo(() => markdownImageFiles(text), [text]);
  return (
    <MessageFilesContext.Provider value={files}>
      <Markdown components={components as never} remarkPlugins={plugins}>
        {text}
      </Markdown>
    </MessageFilesContext.Provider>
  );
});

const plugins = [remarkChatIcons];

/**
 * A paragraph that is nothing but one web link becomes a link card, the way a chat app unfurls a
 * URL. Read off the rendered children: the link's element type *is* the `a` override below, the
 * trap `RichText.tsx`'s `imageRun` documents.
 */
const Paragraph: React.FC<React.JSX.IntrinsicElements['p']> = ({ children }) => {
  const real = Children.toArray(children).filter((child) => typeof child !== 'string' || child.trim() !== '');
  const only = real.length === 1 ? real[0] : null;
  if (isValidElement(only) && only.type === PillLink) {
    const props = only.props as React.JSX.IntrinsicElements['a'];
    if (typeof props.href === 'string' && /^https?:/i.test(props.href)) {
      return <p className={styles.cardParagraph}><LinkCard {...props} /></p>;
    }
  }
  return <p>{children}</p>;
};

/**
 * A link card, unfurled the way a chat app previews a URL: the product's screen across the top,
 * fading out into the card, then the tile, the words and the arrow. The screen is the picture written
 * inside the link's text — `[… ![alt](file)](url)` — so a link without one is just the row.
 *
 * A screen with a `-dark` sibling in the pool is a product shown in the reader's theme: the sibling
 * is swapped in by `<picture>`, the way a heading icon's is, so the right file is the only one
 * fetched and it is there on the first frame. That follows the OS setting, not the theme switch on
 * a preview deploy, which a media query cannot see.
 */
/**
 * The widths a link card's screen is offered at, in device pixels, and how wide the card draws it.
 *
 * It was one request at twice the card's widest, whatever the window: 82 KB for the DeepPCB demo's
 * screen, measured at the edge, where a 1x desktop needs the 520 (29 KB) and a 2x phone the 720
 * (47 KB). `sizes` restates the card's width as measured: 490px from a 600px window up, where the
 * bubble's cap takes over, and the window less about 90px below that (296px at 390, 233px at 320).
 * It errs a few pixels wide on a phone, which is the safe side — the lightbox's rule.
 */
const CARD_COVER_WIDTHS = [360, 520, 720, 1040];
const CARD_COVER_SIZES = '(max-width: 600px) calc(100vw - 88px), 490px';

/** A `srcset` of a card's screen, never wider than the file itself. */
function cardCoverSet(url: string, intrinsicWidth: number): string {
  const widest = Math.min(intrinsicWidth, CARD_COVER_WIDTHS[CARD_COVER_WIDTHS.length - 1]);
  const widths = Array.from(new Set([...CARD_COVER_WIDTHS.filter((width) => width < widest), widest]));
  return widths
    .map((width) => `${cloudflareImageUrl(url, { width, quality: DETAIL_QUALITY, dpr: 1 })} ${width}w`)
    .join(', ');
}

const LinkCard: React.FC<React.JSX.IntrinsicElements['a']> = ({ href = '', title, children }) => {
  const { media, darkMedia } = useContext(ChatContext);
  const { icon, rest } = splitLeadingIcon(children);
  const label = rest.map((part) => (typeof part === 'string' ? part : '')).join('').trim();
  const coverPart = rest.find((part) => isValidElement(part) && part.type === InlineThumb);
  const coverFile = isValidElement(coverPart) ? String((coverPart.props as { src?: unknown }).src ?? '') : '';
  const cover = coverFile ? media[coverFile] : undefined;
  const coverDark = coverFile ? darkMedia[coverFile] : undefined;
  // A video's screen is its poster: Cloudflare resizes pictures only.
  const coverStill = cover ? (cover.type === 'video' ? cover.posterUrl ?? cover.url : cover.url) : '';
  // The fallback for a browser without `srcset`: the card's widest, at 2x, as it always was.
  const coverOptions = { width: 520, quality: DETAIL_QUALITY };
  let host = href;
  try {
    host = new URL(href).host;
  } catch {
    // Left as written.
  }

  return (
    <a
      className={styles.card}
      href={href}
      target="_blank"
      rel="noreferrer"
      // Counted by Umami itself on the click, no script: see `lib/analytics.ts`.
      data-umami-event="Link card opened"
      data-umami-event-host={host}
    >
      <SmoothClip className={styles.cardEdge} />
      {cover && (
        <picture className={styles.cardScreen}>
          {coverDark && (
            <source
              media="(prefers-color-scheme: dark)"
              srcSet={cardCoverSet(coverDark, cover.width)}
              sizes={CARD_COVER_SIZES}
            />
          )}
          {/* A resized URL from Cloudflare rather than next/image's pipeline; inside a `<picture>`,
              which next/image cannot emit, `no-img-element` lets a plain `<img>` through. */}
          <img
            className={styles.cardCover}
            src={cloudflareImageUrl(coverStill, coverOptions)}
            srcSet={cardCoverSet(coverStill, cover.width)}
            sizes={CARD_COVER_SIZES}
            alt=""
          />
        </picture>
      )}
      <span className={styles.cardRow}>
        {icon && <LogoTile file={icon} lead />}
        <span className={styles.cardText}>
          <span className={styles.cardTitle}>{label}</span>
          {title && <span className={styles.cardDescription}>{title}</span>}
        </span>
        <svg className={styles.cardArrow} viewBox="0 0 12 12" aria-hidden="true">
          <path d="M4 8 8 4M4.5 4H8v3.5" fill="none" stroke="currentColor" strokeWidth="1.4" strokeLinecap="round" strokeLinejoin="round" />
        </svg>
      </span>
    </a>
  );
};

type SpanProps = React.JSX.IntrinsicElements['span'] & {
  'data-chat-icon'?: string,
  'data-chat-nowrap'?: string,
  /** Leads its paragraph: a tile inside it takes no room before it. See `remarkChatIcons`. */
  'data-lead'?: string,
};

/** Whether a markdown element leads its paragraph (`remarkChatIcons` marks it). */
function leads(props: object): boolean {
  return (props as Record<string, unknown>)['data-lead'] !== undefined;
}

function iconFileOf(props: SpanProps): string | undefined {
  return props['data-chat-icon'];
}

/** A link's children, split into the `[file]` token that leads it, if one does, and the rest. */
function splitLeadingIcon(children: React.ReactNode) {
  const parts = Children.toArray(children);
  const first = parts[0];
  const icon = isValidElement(first) && first.type === Span ? iconFileOf(first.props as SpanProps) : undefined;
  return { icon, rest: icon ? parts.slice(1) : parts };
}

/**
 * `[file.svg]`, and a link held together with the punctuation after it — both from
 * `remarkChatIcons`. Anything else that reaches a `<span>` passes through.
 */
const Span: React.FC<SpanProps> = (props) => {
  const file = iconFileOf(props);
  if (props['data-chat-nowrap'] !== undefined) {
    return <span className={styles.nowrap} data-lead={leads(props) ? '' : undefined}>{props.children}</span>;
  }
  if (!file) return <span>{props.children}</span>;
  // Loose in a sentence, the authored space after the token is already the gap.
  return <LogoTile file={file} loose lead={leads(props)} />;
};

/**
 * A logo as a tile: a small app-icon-like square, styled the way a thumbnail is — the white rim, the
 * translucent outline, the shadow — sitting in the line of text before the name it stands for.
 *
 * How it is drawn comes from the file (`TileStyle`): a single-colour mark is set white on a tile of
 * its own colour, Figma's many colours keep themselves on a dark tile, and an app icon is shown as
 * it is. 24px, which is exactly what the line has room for: placed to span the line's ascent and
 * descent, it moves no line apart. A token that does not resolve stays visible as its own literal
 * text — the call `plainHeading` makes, so a typo fails where the author can see it.
 */
const LogoTile: React.FC<{ file: string; loose?: boolean; lead?: boolean }> = ({
  file,
  loose = false,
  lead = false,
}) => {
  const { icons, tiles } = useContext(ChatContext);
  const icon = icons[file];
  const tile = tiles[file];
  if (!icon || !tile) return <>[{file}]</>;

  if (tile.kind === 'file') return <FileTile url={tile.url} loose={loose} lead={lead} />;
  if (tile.kind === 'image') {
    return (
      // eslint-disable-next-line @next/next/no-img-element -- a resized URL from Cloudflare, not next/image's pipeline
      <img
        className={styles.appIcon}
        data-loose={loose || undefined}
        data-lead={lead || undefined}
        src={cloudflareImageUrl(icon.url, { width: 48, height: 48, fit: 'contain' })}
        alt=""
        width={24}
        height={24}
        fetchPriority={BELOW_THE_FOLD}
      />
    );
  }
  if (tile.kind === 'full') {
    return (
      <span className={styles.tile} data-full="" data-loose={loose || undefined} data-lead={lead || undefined}>
        <TileSkin className={styles.tileSkin} />
        {/* eslint-disable-next-line @next/next/no-img-element -- a vector logo, not next/image's pipeline */}
        <img className={styles.tileMark} src={icon.url} alt="" />
      </span>
    );
  }
  return (
    <span className={styles.tile} data-loose={loose || undefined} data-lead={lead || undefined} style={{ '--tile-color': tile.color } as React.CSSProperties}>
      <TileSkin className={styles.tileSkin} />
      <span
        className={styles.tileMark}
        style={{ WebkitMaskImage: `url("${icon.url}")`, maskImage: `url("${icon.url}")` }}
      />
    </span>
  );
};

/** A platform's brand colour, for its tile. Its mark is drawn white on it, like a logo's. */
const PLATFORM_COLOURS: Record<string, string> = {
  LinkedIn: '#0a66c2',
  Dribbble: '#ea4c89',
  GitHub: '#181717',
  Unsplash: '#111111',
  Twitter: '#1d9bf0',
};

/** A platform's tile: its hand-edited file when there is one, else drawn from its mark. */
const PlatformTile: React.FC<{ platform: string }> = ({ platform }) => {
  const { platformTiles } = useContext(ChatContext);
  const file = platformTiles[platform];
  if (file) return <FileTile url={file} />;
  return (
    <span className={styles.tile} style={{ '--tile-color': PLATFORM_COLOURS[platform] ?? '#111827' } as React.CSSProperties}>
      <TileSkin className={styles.tileSkin} />
      <PlatformIcon platform={platform} className={styles.tileGlyph} />
    </span>
  );
};

const FileTile: React.FC<{ url: string; loose?: boolean; lead?: boolean; children?: React.ReactNode }> = ({
  url,
  loose = false,
  lead = false,
  children,
}) => (
  <span className={styles.tile} data-file="" data-loose={loose || undefined} data-lead={lead || undefined}>
    {/* The face is drawn in the skin, so it cannot sit off its rim: see `PrintSkin`. */}
    <TileSkin className={styles.tileSkin} image={url} />
    {children}
  </span>
);

/** Which platform a profile URL belongs to, so a plain `[LinkedIn](…)` pill wears its mark. */
const PLATFORM_HOSTS: Record<string, string> = {
  'linkedin.com': 'LinkedIn',
  'dribbble.com': 'Dribbble',
  'github.com': 'GitHub',
  'unsplash.com': 'Unsplash',
  'twitter.com': 'Twitter',
  'x.com': 'Twitter',
};

function platformOf(href: string | undefined): string | null {
  if (!href) return null;
  try {
    const host = new URL(href).hostname.replace(/^www\./, '');
    const platform = PLATFORM_HOSTS[host];
    return platform && hasPlatformIcon(platform) ? platform : null;
  } catch {
    return null;
  }
}

/**
 * A link in a message: its tile, then its name. A leading `[file]` token becomes the tile, a profile
 * URL with none gets its platform's, and a `mailto:` copies the address instead of opening a mail
 * client — the contact row's reasoning: a press on an address almost always means *give me that
 * address*. A link with neither is plain underlined text.
 *
 * Nothing trails the name: no external-link arrow, no copy mark. In a sentence they broke the words
 * up, and the tile already says the name is something to press. (The contact card in the header
 * keeps its arrows; it is a list of links, not a sentence.)
 */
const PillLink: React.FC<React.JSX.IntrinsicElements['a']> = (props) => {
  const { href, children } = props;
  const { icon, rest: label } = splitLeadingIcon(children);
  // The authored space between the token and the name is the tile's gap, which CSS already draws.
  if (icon && typeof label[0] === 'string') label[0] = label[0].replace(/^\s+/, '');

  if (href?.startsWith('mailto:')) {
    return <CopyPill address={decodeURIComponent(href.slice('mailto:'.length))} />;
  }

  const platform = icon ? null : platformOf(href);
  const external = typeof href === 'string' && /^https?:/i.test(href);

  return (
    <a
      className={icon || platform ? styles.entity : styles.plainLink}
      data-lead={leads(props) ? '' : undefined}
      href={href}
      target={external ? '_blank' : undefined}
      rel={external ? 'noreferrer' : undefined}
      data-umami-event="Tag link opened"
      data-umami-event-href={href}
    >
      {icon && <LogoTile file={icon} />}
      {platform && <PlatformTile platform={platform} />}
      <span className={styles.entityLabel}>{label}</span>
    </a>
  );
};

/**
 * The address, which copies itself when pressed. With no copy mark beside it, the confirmation is
 * the tile: it turns into a green check for a moment, in its own box, so nothing in the sentence
 * moves.
 */
const CopyPill: React.FC<{ address: string }> = ({ address }) => {
  const emailTile = useContext(ChatContext).platformTiles.Email;
  const [copied, copy] = useCopied(address);

  const check = (
    <span className={styles.tileCopied} style={{ clipPath: TILE.faceClip }} aria-hidden="true">
      <CheckIcon className={styles.tileGlyph} />
    </span>
  );

  return (
    <button
      type="button"
      className={`${styles.entity} ${styles.copyEntity}`}
      data-copied={copied || undefined}
      onClick={copy}
      data-umami-event="Email copied"
    >
      <span className={styles.srOnly}>Copy email address </span>
      {emailTile
        ? <FileTile url={emailTile}>{check}</FileTile>
        : (
          <span className={styles.tile} data-accent="">
            <TileSkin className={styles.tileSkin} />
            <EnvelopeIcon className={styles.tileGlyph} />
            {check}
          </span>
        )}
      <span className={styles.entityLabel}>{address}</span>
      <span className={styles.srOnly} role="status" aria-live="polite">
        {copied ? 'Copied to clipboard' : ''}
      </span>
    </button>
  );
};

/** `` `label` `` — a pill that is not a link, for a stack or a tag named in passing. */
const Code: React.FC<React.JSX.IntrinsicElements['code']> = ({ children }) => (
  <span className={`${styles.tag} ${styles.label}`}>{children}</span>
);

/**
 * `![alt](file)` inside a sentence: a small print stuck into the line, tilted a degree or two, that
 * grows under the pointer and opens the lightbox on a press.
 *
 * Sized to fit inside the line box, so a paragraph with thumbnails is exactly as tall as the same
 * paragraph without them; the hover growth is a transform, which moves nothing around it.
 */
const InlineThumb: React.FC<React.JSX.IntrinsicElements['img']> = ({ src, alt }) => {
  const { media, open } = useContext(ChatContext);
  const files = useContext(MessageFilesContext);
  const file = typeof src === 'string' ? src : '';
  const resolved = media[file];
  if (!resolved) {
    // The author's own reference, left visible so a bad one fails where it can be seen.
    // eslint-disable-next-line @next/next/no-img-element -- see above
    return <img src={file} alt={alt ?? ''} />;
  }

  const still = resolved.type === 'video' ? resolved.posterUrl : resolved.url;
  const ratio = Math.min(Math.max(resolved.width / resolved.height, 1), 1.78);
  const peekHeight = THUMB_HEIGHT * THUMB_PEEK;

  return (
    <button
      type="button"
      className={styles.thumb}
      style={{ '--ratio': ratio, '--tilt': `${tiltOf(file)}deg` } as React.CSSProperties}
      onClick={() => open(files, files.indexOf(file))}
      aria-label={`Open ${resolved.type === 'video' ? 'video' : 'image'}: ${alt || file}`}
    >
      {still && (
        // eslint-disable-next-line @next/next/no-img-element -- a resized URL from Cloudflare, not next/image's pipeline
        <img
          src={cloudflareImageUrl(still, {
            height: peekHeight,
            width: peekHeight * ratio,
            fit: 'cover',
            sharpen: THUMBNAIL_SHARPEN,
          })}
          alt=""
          draggable={false}
        />
      )}
    </button>
  );
};

/**
 * A small, stable tilt per file: −2.5° to 2.5°, derived from the name so the same picture always
 * leans the same way and two side by side rarely lean together. Derived rather than random so the
 * server and the client agree.
 */
function tiltOf(file: string): number {
  let hash = 0;
  for (let i = 0; i < file.length; i++) hash = (hash * 31 + file.charCodeAt(i)) | 0;
  return ((Math.abs(hash) % 11) - 5) / 2;
}

const components = {
  a: PillLink,
  code: Code,
  img: InlineThumb,
  p: Paragraph,
  span: Span,
};

export default Conversation;

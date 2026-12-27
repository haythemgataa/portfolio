"use client"

import { useRef } from "react";
import chat from "./Conversation.module.css";
import { BubbleTail, TypingDots } from "./BubbleParts";
import { SmoothSkin } from "./smoothCorners";
import { useFitWidth } from "./useFitWidth";

/**
 * The 404 as a short conversation, played one message at a time: a lost visitor, and me pointing
 * them home and then somewhere better.
 *
 * It is the home page's chat, drawn from the same stylesheet — the visitor's bubbles orange on the
 * right, mine on the muted surface on the left, the same tails, squircles and narrowing to the
 * widest line — so a reader who arrives here from the site sees the same object. What it does not
 * carry is the home page's furniture: no times, no receipts, no thread buttons. A 404 has no history
 * to stamp, and the reference it was drawn from has none.
 *
 * **The timing is CSS, computed here and handed over as delays**, the home page opening's
 * arrangement (`schedule()` in Conversation.tsx) at the grain of one message rather than one group.
 * With `animation-fill-mode: both` a page with JavaScript off still plays it and still ends with
 * every message showing, and under reduced motion every message is simply there. The schedule is a
 * pure function of the script, so the server's markup and the client's agree.
 *
 * **Every message takes its place from the start, invisibly**, so the conversation is one fixed box
 * centred in the window and each message lands where it will stay. Letting the box grow as they
 * arrived would re-centre it, and move every message already read, every time.
 *
 * The links are plain `<a>`s, never `next/link`: this page replaces the root layout, so the client
 * router has no app tree to navigate into — see the note in `global-not-found.tsx`.
 */

/** A run of text, or a link. A link's label keeps its spaces unbreakable, so it never splits. */
type Part = string | { href: string; label: string };
type Line = { from: "visitor" | "me"; parts: Part[] };

const SCRIPT: Line[] = [
  { from: "visitor", parts: ["Hello..?"] },
  { from: "visitor", parts: ["I think I'm lost..."] },
  { from: "me", parts: ["It's okay"] },
  { from: "me", parts: ["This means you're exploring, which is good!"] },
  { from: "visitor", parts: ["I guess, thanks."] },
  { from: "visitor", parts: ["Where do you suggest I go from here?"] },
  { from: "me", parts: ["I suggest you finish exploring ", { href: "/", label: "the\u00a0main\u00a0site" }] },
  {
    from: "me",
    parts: [
      "Once you're done with that, I highly recommend you check out ",
      { href: "https://www.youtube.com/melodysheep", label: "MelodySheep" },
      " 🔭 You'll love it!",
    ],
  },
];

/** When the first message lands, in seconds: a beat for the page to arrive first. */
const FIRST_AT = 0.5;

/**
 * How long a message is left to be read before the next one starts, by its length: a beat to notice
 * it, then about 22 characters a second, about an average reading speed. Not faster, since this is read
 * by someone who did not come here to read.
 */
function readFor(text: string): number {
  return 0.5 + text.length * 0.045;
}

/**
 * How far ahead of the next message a tail goes, in seconds. Taken as the new one arrives, the tail
 * was still tucking away while the new bubble rose beside it, two movements in one corner; a beat
 * ahead, the corner has closed by the time the next message is there to take it.
 */
const TAIL_LEAD = 0.15;

/** How long my dots run before a message of mine: longer for a longer one, but never a wait. */
function typeFor(text: string): number {
  return Math.min(0.7 + text.length * 0.012, 1.6);
}

function plain(parts: Part[]): string {
  return parts.map((part) => (typeof part === "string" ? part : part.label)).join("");
}

type Timing = {
  enter: number;
  typingAt: number | null;
  /** When it gives up its tail, just before the next of its run lands; null for the last of a run. */
  tailUntil: number | null;
};

/** When each message lands, when its dots start if it is mine, and when it gives up its tail. */
function schedule(lines: Line[]): Timing[] {
  let t = FIRST_AT;
  const times: Timing[] = lines.map((line, index) => {
    const text = plain(line.parts);
    let timing: Timing;
    if (line.from === "me" && index > 0) {
      timing = { typingAt: t, enter: t + typeFor(text), tailUntil: null };
    } else {
      timing = { typingAt: null, enter: t, tailUntil: null };
    }
    t = timing.enter + readFor(text);
    return timing;
  });
  times.forEach((timing, index) => {
    if (lines[index + 1]?.from === lines[index].from) timing.tailUntil = times[index + 1].enter - TAIL_LEAD;
  });
  return times;
}

/** Seconds as whole milliseconds, for the stylesheet: sums of fractions carry float noise. */
function ms(seconds: number): string {
  return `${Math.round(seconds * 1000)}ms`;
}

type Position = "single" | "first" | "middle" | "last";

/**
 * Where each message sits in its run of one sender, which decides its top corner. Its tail is not
 * decided here: every message has one while it is the latest (see `tailUntil`).
 */
function positions(lines: Line[]): Position[] {
  return lines.map((line, index) => {
    const joinsPrevious = lines[index - 1]?.from === line.from;
    const joinsNext = lines[index + 1]?.from === line.from;
    if (joinsPrevious && joinsNext) return "middle";
    if (joinsPrevious) return "last";
    if (joinsNext) return "first";
    return "single";
  });
}

/** Consecutive messages from one sender, as the home page groups them. */
function runs(lines: Line[]): number[][] {
  const result: number[][] = [];
  lines.forEach((line, index) => {
    if (index > 0 && lines[index - 1].from === line.from) result[result.length - 1].push(index);
    else result.push([index]);
  });
  return result;
}

const TIMES = schedule(SCRIPT);
const POSITIONS = positions(SCRIPT);
const RUNS = runs(SCRIPT);

export default function NotFoundChat({ className, name }: { className?: string; name: string }) {
  return (
    <section className={className ? `${chat.thread} ${className}` : chat.thread} aria-label="Conversation">
      {RUNS.map((run) => (
        <div key={run[0]} className={chat.group} data-from={SCRIPT[run[0]].from}>
          {/* Who is speaking, once per run, for a reader who cannot see the side a bubble is on:
              the home page's labels. */}
          <span className={chat.srOnly}>{SCRIPT[run[0]].from === "visitor" ? "Visitor" : name}: </span>
          {run.map((index) => (
            <Message key={index} line={SCRIPT[index]} timing={TIMES[index]} position={POSITIONS[index]} />
          ))}
        </div>
      ))}
    </section>
  );
}

function Message({ line, timing, position }: { line: Line; timing: Timing; position: Position }) {
  const frameRef = useRef<HTMLDivElement>(null);
  const bubbleRef = useRef<HTMLDivElement>(null);
  useFitWidth(bubbleRef, frameRef);
  const style = {
    "--enter": ms(timing.enter),
    ...(timing.typingAt != null
      ? { "--typing-at": ms(timing.typingAt), "--typing-for": ms(timing.enter - timing.typingAt) }
      : {}),
    ...(timing.tailUntil != null ? { "--tail-until": ms(timing.tailUntil) } : {}),
  } as React.CSSProperties;

  // Every message carries the tail while it is the latest of its run, the way a chat draws the one
  // just sent, and hands it on when the next lands. One that will hand it on is drawn twice: a skin
  // without the tail, and over it a skin with the tail, which fades as the next message rises (see
  // `.tailPasses`). The last of a run keeps its tail, and needs only the one skin.
  const passes = timing.tailUntil != null;
  const side = line.from === "visitor" ? "right" : "left";
  const tailClass = passes ? chat.tailPasses : undefined;
  const skins = (
    <>
      {passes && <SmoothSkin className={chat.skin} edge />}
      <SmoothSkin className={passes ? `${chat.skin} ${chat.tailPasses}` : chat.skin} edge tail={side} />
    </>
  );

  const text = (
    <p>
      {line.parts.map((part, i) =>
        typeof part === "string" ? (
          part
        ) : (
          <a
            key={i}
            className={chat.plainLink}
            href={part.href}
            {...(/^https?:/.test(part.href) ? { target: "_blank", rel: "noreferrer" } : {})}
          >
            {part.label}
          </a>
        ),
      )}
    </p>
  );

  if (line.from === "visitor") {
    return (
      <div ref={frameRef} className={`${chat.message} ${chat.paced}`} style={style}>
        <div ref={bubbleRef} className={chat.sent} data-pos={position}>
          {skins}
          {text}
          <BubbleTail side="sent" className={tailClass} />
        </div>
      </div>
    );
  }

  return (
    <div ref={frameRef} className={`${chat.message} ${chat.paced}`} style={style}>
      {timing.typingAt != null && <TypingDots className={chat.pacedTyping} aria-hidden="true" />}
      <div className={chat.stack}>
        <div ref={bubbleRef} className={chat.received} data-pos={position}>
          {skins}
          {text}
          <BubbleTail side="received" className={tailClass} />
        </div>
      </div>
    </div>
  );
}

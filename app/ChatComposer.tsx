"use client"

import { useCallback, useEffect, useId, useLayoutEffect, useMemo, useRef, useState } from "react";
import type { ComposerStep, Details } from "./Conversation";
import { MESSAGE_ACTION, MESSAGE_LIMITS } from "./lib/contactMessage";
import { TURNSTILE_SITE_KEY, loadTurnstile } from "./turnstile";
import styles from "./ChatComposer.module.css";

/** How long a send waits for Turnstile before giving up, in ms. */
const TOKEN_TIMEOUT_MS = 30_000;
/** How long the send itself may take before it is given up, in ms. See `deliver`. */
const DELIVER_TIMEOUT_MS = 30_000;

type DeliverBody = Details & { message: string; website: string };
type DeliverResult = { ok: true } | { ok: false; error: string };

/**
 * Turnstile and the POST to `/api/contact`, for the chat input.
 *
 * The same contract as the old message dialog, rearranged for a conversation: the widget is
 * rendered the first time the reader focuses the input (`prime`), runs `interaction-only` so almost
 * nobody sees it, and `deliver` waits for its token if the reader was quicker than the check. A
 * token is single-use and the server spends it whatever happens after, so every delivery resets the
 * widget for the next one.
 */
export function useMessageSender() {
  const widgetRef = useRef<HTMLDivElement>(null);
  const widgetId = useRef<string | null>(null);
  const token = useRef<string | null>(null);
  const started = useRef(false);
  const waiters = useRef<Array<(token: string | null, error?: string) => void>>([]);

  const settle = useCallback((value: string | null, error?: string) => {
    const pending = waiters.current;
    waiters.current = [];
    pending.forEach((resolve) => resolve(value, error));
  }, []);

  const prime = useCallback(() => {
    if (started.current) return;
    started.current = true;
    loadTurnstile()
      .then((turnstile) => {
        const container = widgetRef.current;
        if (!container) return;
        widgetId.current = turnstile.render(container, {
          sitekey: TURNSTILE_SITE_KEY,
          // The Function rejects a token minted under any other action.
          action: MESSAGE_ACTION,
          appearance: 'interaction-only',
          size: 'flexible',
          theme: 'auto',
          callback: (value: string) => {
            token.current = value;
            settle(value);
          },
          // The slot takes room only while Cloudflare is asking for a click. It is not empty once
          // the widget is rendered, invisible or not, and a margin on `:not(:empty)` moved the input
          // up 8px the moment it was first tapped.
          'before-interactive-callback': () => { container.dataset.asking = ''; },
          'after-interactive-callback': () => { delete container.dataset.asking; },
          'expired-callback': () => { token.current = null; },
          'error-callback': () => {
            token.current = null;
            settle(null, 'The spam check could not run.');
          },
        });
      })
      .catch(() => {
        started.current = false;
        settle(null, 'The spam check could not load.');
      });
  }, [settle]);

  useEffect(() => () => {
    if (widgetId.current && window.turnstile) window.turnstile.remove(widgetId.current);
    widgetId.current = null;
    started.current = false;
  }, []);

  const getToken = useCallback(() => new Promise<string>((resolve, reject) => {
    if (token.current) {
      resolve(token.current);
      return;
    }
    const timer = setTimeout(() => {
      waiters.current = waiters.current.filter((waiter) => waiter !== done);
      reject(new Error('The spam check took too long.'));
    }, TOKEN_TIMEOUT_MS);
    const done = (value: string | null, error?: string) => {
      clearTimeout(timer);
      if (value) resolve(value);
      else reject(new Error(error ?? 'The spam check did not finish.'));
    };
    waiters.current.push(done);
    prime();
  }), [prime]);

  const deliver = useCallback(async (body: DeliverBody): Promise<DeliverResult> => {
    let value: string;
    try {
      value = await getToken();
    } catch (error) {
      return { ok: false, error: (error as Error).message };
    }
    // Spent from here on, whatever the server says.
    token.current = null;

    let result: DeliverResult = { ok: false, error: 'It could not be sent.' };
    try {
      const response = await fetch('/api/contact', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ ...body, token: value }),
        // The Function gives the spam check and the email API ten seconds each, so an answer is
        // due inside twenty; past `DELIVER_TIMEOUT_MS` the request is given up and the message goes
        // back to a draft, rather than sitting under its clock for as long as the browser allows.
        // Asked for only where it exists (Safari from 16): a missing timeout is not a reason to
        // fail the send.
        signal: typeof AbortSignal.timeout === 'function' ? AbortSignal.timeout(DELIVER_TIMEOUT_MS) : undefined,
      });
      const json = (await response.json().catch(() => null)) as { ok?: boolean, error?: string } | null;
      result = response.ok && json?.ok === true
        ? { ok: true }
        : { ok: false, error: json?.error ?? 'It could not be sent.' };
    } catch {
      result = { ok: false, error: 'The connection dropped.' };
    }

    if (widgetId.current && window.turnstile) window.turnstile.reset(widgetId.current);
    return result;
  }, [getToken]);

  // One object for the life of the input, so a caller's callbacks that use it stay memoised.
  return useMemo(() => ({ widgetRef, prime, deliver }), [prime, deliver]);
}

type ChatComposerProps = {
  step: ComposerStep,
  /** What was given last time, so a second round starts filled in. */
  details: Details | null,
  widgetRef: React.RefObject<HTMLDivElement | null>,
  onPrime: () => void,
  onMessage: (text: string, honeypot: string) => void,
  onDetails: (details: Details, honeypot: string) => void,
};

/** The opening's drop when `[data-hero-space]` cannot be measured: `--hero-drop` on a desktop. */
const OPENING_DROP = 110;

/**
 * Whether the page has been scrolled past the opening: the header's drop (`[data-hero-space]`), the
 * distance over which the header forms and docks. Measured up front and on resize, never per frame,
 * as `HeroMorph` measures it; the state changes only when the answer does, so scrolling the rest of
 * the page renders nothing.
 */
function usePastOpening(): boolean {
  const [past, setPast] = useState(false);
  useEffect(() => {
    const space = document.querySelector<HTMLElement>('[data-hero-space]');
    let distance = OPENING_DROP;
    let current = false;
    let frame = 0;
    const update = () => {
      frame = 0;
      const next = window.scrollY >= distance;
      if (next === current) return;
      current = next;
      setPast(next);
    };
    const onScroll = () => {
      if (!frame) frame = requestAnimationFrame(update);
    };
    const onResize = () => {
      distance = space?.offsetHeight || OPENING_DROP;
      onScroll();
    };
    // The first answer on the next frame, like every later one: a page opened part way down (a
    // reload, a way back) comes up shown, and nothing is set while the effect runs.
    onResize();
    window.addEventListener('scroll', onScroll, { passive: true });
    window.addEventListener('resize', onResize);
    return () => {
      window.removeEventListener('scroll', onScroll);
      window.removeEventListener('resize', onResize);
      cancelAnimationFrame(frame);
    };
  }, []);
  return past;
}

/**
 * The chat input, pinned to the bottom of the window for the length of the conversation and docked
 * under its last message at the end — `position: sticky`, so both states come from where it sits
 * in the document, the case study's demo button's arrangement.
 *
 * **It comes up once the page has been scrolled**, past the opening's drop, rising from the window's
 * bottom edge. At the top of the page the opening is the page — the signature, the introduction, the
 * pictures — and an input floating over the first messages under it was asking for a reply before
 * anything had been said. It goes again if the reader scrolls back up, unless it holds the focus or
 * the reader is part way through sending (`step`), so nothing they are typing into disappears.
 * Hidden, it is transparent and click-through but still in the tab order and the accessibility tree:
 * focus brings it up (`:focus-within`), so a keyboard or a screen reader reaches it wherever the page
 * is. The server renders it hidden, so it never shows and then leaves on a page opened at the top;
 * with no script it stays hidden, where it could not send anyway.
 *
 * Two steps. The message first, because that is what the reader came to write, and it waits in the
 * conversation as a faded draft; then, once a note from the chat has asked for them, a name and an
 * email, both optional, with Skip beside Send — either of which sends the draft, though Send only
 * once there is an email to reply to. Enter sends and
 * Shift+Enter breaks a line, the convention every chat app has taught.
 */
const ChatComposer: React.FC<ChatComposerProps> = ({
  step,
  details,
  widgetRef,
  onPrime,
  onMessage,
  onDetails,
}) => {
  const [draft, setDraft] = useState('');
  const [name, setName] = useState(details?.name ?? '');
  const [email, setEmail] = useState(details?.email ?? '');
  const messageRef = useRef<HTMLTextAreaElement>(null);
  const nameRef = useRef<HTMLInputElement>(null);
  const honeypotRef = useRef<HTMLInputElement>(null);
  const messageId = useId();
  const nameId = useId();
  const emailId = useId();
  const busy = step === 'sending';
  const pastOpening = usePastOpening();

  // Focus follows the step: into the name when it is asked for, back to the message after a send.
  // Only on a change of step, never on mount, so landing on the page does not pull the window down
  // to the input.
  const lastStep = useRef(step);
  useEffect(() => {
    if (lastStep.current === step) return;
    lastStep.current = step;
    if (step === 'details') nameRef.current?.focus({ preventScroll: true });
    if (step === 'compose') messageRef.current?.focus({ preventScroll: true });
  }, [step]);

  // The textarea grows with what is written, up to the cap in CSS, and back down after a send.
  useLayoutEffect(() => {
    const field = messageRef.current;
    if (!field) return;
    field.style.height = 'auto';
    field.style.height = `${field.scrollHeight}px`;
  }, [draft, step]);

  const honeypot = () => honeypotRef.current?.value ?? '';

  const sendMessage = () => {
    const text = draft.trim();
    if (!text || busy) return;
    onMessage(text, honeypot());
    setDraft('');
  };

  // Send is for giving a way to reply, so it waits for an email; without one, Skip is the way on.
  // A name alone is not enough to answer anyone, and Send beside an empty email read as a choice
  // between two buttons that did the same thing.
  const hasEmail = email.trim() !== '';

  const sendDetails = (skip: boolean) => {
    if (busy) return;
    if (skip) onDetails({ name: '', email: '' }, honeypot());
    else if (hasEmail) onDetails({ name, email }, honeypot());
  };

  return (
    <div className={styles.dock} data-shown={pastOpening || step !== 'compose' || undefined}>
      {/* Turnstile's slot. Empty to the eye for nearly everyone — `interaction-only` — and only
          shows a checkbox when Cloudflare wants one, right above the input it is guarding. */}
      <div ref={widgetRef} className={styles.widget} />

      {step === 'details' ? (
        <form
          className={`${styles.composer} ${styles.details}`}
          onSubmit={(event) => {
            event.preventDefault();
            sendDetails(false);
          }}
        >
          <label className={styles.srOnly} htmlFor={nameId}>Name (optional)</label>
          <input
            ref={nameRef}
            id={nameId}
            className={styles.field}
            type="text"
            name="name"
            autoComplete="name"
            placeholder="Name (optional)"
            maxLength={MESSAGE_LIMITS.name}
            value={name}
            onChange={(event) => setName(event.target.value)}
          />
          <label className={styles.srOnly} htmlFor={emailId}>Email (optional)</label>
          <input
            id={emailId}
            className={styles.field}
            type="email"
            name="email"
            autoComplete="email"
            inputMode="email"
            autoCapitalize="off"
            spellCheck={false}
            placeholder="Email (optional)"
            maxLength={MESSAGE_LIMITS.email}
            value={email}
            onChange={(event) => setEmail(event.target.value)}
          />
          <div className={styles.actions}>
            <button type="button" className={styles.skip} onClick={() => sendDetails(true)}>
              Skip
            </button>
            <SendButton label="Send message" disabled={!hasEmail} />
          </div>
          <Honeypot inputRef={honeypotRef} />
        </form>
      ) : (
        <form
          className={styles.composer}
          onSubmit={(event) => {
            event.preventDefault();
            sendMessage();
          }}
        >
          <label className={styles.srOnly} htmlFor={messageId}>Message Haythem</label>
          <textarea
            ref={messageRef}
            id={messageId}
            className={`${styles.field} ${styles.message}`}
            name="message"
            rows={1}
            placeholder="Message Haythem…"
            maxLength={MESSAGE_LIMITS.message}
            value={draft}
            disabled={busy}
            onFocus={onPrime}
            onChange={(event) => setDraft(event.target.value)}
            onKeyDown={(event) => {
              // Enter sends, Shift+Enter breaks the line — and never mid-composition, where Enter
              // is confirming an IME candidate rather than finishing the message.
              if (event.key === 'Enter' && !event.shiftKey && !event.nativeEvent.isComposing) {
                event.preventDefault();
                sendMessage();
              }
            }}
          />
          <SendButton label="Send" disabled={busy || draft.trim() === ''} />
          <Honeypot inputRef={honeypotRef} />
        </form>
      )}
    </div>
  );
};

const SendButton: React.FC<{ label: string; disabled: boolean }> = ({ label, disabled }) => (
  <button type="submit" className={styles.send} disabled={disabled} aria-label={label}>
    <svg viewBox="0 0 16 16" aria-hidden="true">
      <path
        d="M8 13V3M3.5 7.5 8 3l4.5 4.5"
        fill="none"
        stroke="currentColor"
        strokeWidth="1.75"
        strokeLinecap="round"
        strokeLinejoin="round"
      />
    </svg>
  </button>
);

/**
 * The honeypot the old dialog carried: off screen rather than `display: none`, which some bots read
 * as a signal to skip a field; out of the tab order and the accessibility tree, so no person fills it.
 */
const Honeypot: React.FC<{ inputRef: React.RefObject<HTMLInputElement | null> }> = ({ inputRef }) => (
  <div className={styles.honeypot} aria-hidden="true">
    <label>
      Website
      <input ref={inputRef} type="text" name="website" tabIndex={-1} autoComplete="off" />
    </label>
  </div>
);

export default ChatComposer;

"use client";

import { useCallback, useEffect, useId, useRef, useState } from "react";
import ReactDOM from "react-dom";
import { AnimatePresence, motion } from "framer-motion";
import { MessageIcon } from "./ActionIcon";
import { MESSAGE_ACTION, MESSAGE_LIMITS } from "./lib/contactMessage";
import { usePrefersReducedMotion } from "./usePrefersReducedMotion";
import { useScrollLock } from "./useScrollLock";
import { useDialogKeys } from "./useDialogKeys";
import tabs from "./Tabs.module.css";
import glow from "./EdgeGlow.module.css";
import dialog from "./Colophon.module.css";
import styles from "./MessageButton.module.css";

/**
 * The Turnstile site key, inlined at build time by `next.config.ts`: the real widget's key on a
 * Cloudflare build, Cloudflare's always-passes test key everywhere else. Empty only if a build is
 * deliberately given `TURNSTILE_SITE_KEY=""`, which is the switch for taking the button off the
 * page — a form whose spam check cannot pass is a form that loses every message written into it.
 */
const TURNSTILE_SITE_KEY = process.env.NEXT_PUBLIC_TURNSTILE_SITE_KEY ?? '';
export const MESSAGES_ENABLED = TURNSTILE_SITE_KEY !== '';

/** Same spring as every other overlay here — see `Colophon.tsx`. */
const CHROME_SPRING = { type: 'spring', stiffness: 700, damping: 50 } as const;

type Draft = { name: string, email: string, message: string };
const EMPTY_DRAFT: Draft = { name: '', email: '', message: '' };

/**
 * The tab bar's "send a message" action: the round button, and the dialog it opens.
 *
 * One component for both for the colophon's reason — the trigger owns the `AnimatePresence`, since
 * a component cannot animate its own unmount — and for one of its own: **the draft lives here, not
 * in the dialog.** Closing the dialog unmounts it, and Escape, a stray press on the backdrop and the
 * close button are all one gesture away while someone is halfway through a paragraph. Held up here,
 * reopening puts back what they wrote; only a message that actually sent clears it.
 */
const MessageButton: React.FC<{ contactEmail?: string }> = ({ contactEmail }) => {
  const [open, setOpen] = useState(false);
  const [draft, setDraft] = useState<Draft>(EMPTY_DRAFT);
  const triggerRef = useRef<HTMLButtonElement>(null);

  const close = useCallback(() => {
    setOpen(false);
    // Handed back explicitly, as the colophon does: this button is what the dialog came from.
    triggerRef.current?.focus();
  }, []);

  return (
    <>
      <button
        ref={triggerRef}
        type="button"
        className={`${tabs.action} ${glow.ring} ${glow.onBorder}`}
        aria-haspopup="dialog"
        aria-expanded={open}
        onClick={() => setOpen(true)}
      >
        <MessageIcon className={tabs.actionIcon} />
        <span className={tabs.srOnly}>Send a message</span>
        <span className={tabs.actionTip} aria-hidden="true">Send a message</span>
      </button>
      <AnimatePresence>
        {open ? (
          <MessageDialog
            draft={draft}
            setDraft={setDraft}
            onSent={() => setDraft(EMPTY_DRAFT)}
            close={close}
            contactEmail={contactEmail}
          />
        ) : null}
      </AnimatePresence>
    </>
  );
};

type Turnstile = {
  render(container: HTMLElement, options: Record<string, unknown>): string,
  reset(widgetId: string): void,
  remove(widgetId: string): void,
};

declare global {
  interface Window { turnstile?: Turnstile }
}

let turnstileScript: Promise<Turnstile> | null = null;

/**
 * Turnstile's script, loaded the first time the dialog opens and never before.
 *
 * Not in `<head>`: every visitor would then fetch a third-party script, and hand Cloudflare's
 * challenge the signals it collects, to support a form most of them never open. Memoised at module
 * scope so a second opening reuses the first load; cleared on failure so a later opening can retry.
 */
function loadTurnstile(): Promise<Turnstile> {
  if (window.turnstile) return Promise.resolve(window.turnstile);
  if (!turnstileScript) {
    turnstileScript = new Promise((resolve, reject) => {
      const script = document.createElement('script');
      script.src = 'https://challenges.cloudflare.com/turnstile/v0/api.js?render=explicit';
      script.async = true;
      script.onload = () => {
        if (window.turnstile) resolve(window.turnstile);
        else reject(new Error('Turnstile did not initialise'));
      };
      script.onerror = () => {
        turnstileScript = null;
        script.remove();
        reject(new Error('Turnstile failed to load'));
      };
      document.head.appendChild(script);
    });
  }
  return turnstileScript;
}

type Status = 'idle' | 'verifying' | 'sending' | 'sent' | 'error';

type DialogProps = {
  draft: Draft,
  setDraft: React.Dispatch<React.SetStateAction<Draft>>,
  onSent: () => void,
  close: () => void,
  contactEmail?: string,
};

/**
 * The dialog. Structurally the colophon's — the portal, the veil, the sheet, the close cross, the
 * scroll lock and the key handling are all reused rather than restated, the stylesheet included
 * (`Colophon.module.css` is imported as `dialog`; its shell classes are the site's dialog box, and a
 * second copy of them is the copy that drifts).
 *
 * **Turnstile runs in `interaction-only` mode**, so for nearly everyone it is invisible: the check
 * runs while they type and a token is waiting by the time they press Send. Only a visitor Cloudflare
 * is unsure about sees the widget, in the slot above the button. If Send is pressed before the token
 * has arrived, the press is held as `verifying` and sent the moment it does, rather than failing a
 * person for being quick.
 */
const MessageDialog: React.FC<DialogProps> = ({ draft, setDraft, onSent, close, contactEmail }) => {
  const dialogRef = useRef<HTMLDivElement>(null);
  const firstFieldRef = useRef<HTMLInputElement>(null);
  const messageRef = useRef<HTMLTextAreaElement>(null);
  const doneRef = useRef<HTMLButtonElement>(null);
  const honeypotRef = useRef<HTMLInputElement>(null);
  const widgetRef = useRef<HTMLDivElement>(null);
  const widgetIdRef = useRef<string | null>(null);
  const tokenRef = useRef<string | null>(null);
  const pendingRef = useRef(false);

  const [status, setStatus] = useState<Status>('idle');
  const [error, setError] = useState<string | null>(null);
  const [sentTo, setSentTo] = useState('');

  const titleId = useId();
  const nameId = useId();
  const emailId = useId();
  const messageId = useId();
  const prefersReducedMotion = usePrefersReducedMotion();

  useScrollLock();
  useDialogKeys(dialogRef, close);

  // Into the first field that still needs writing: a reopened draft resumes in the message rather
  // than sending someone back to a name they already typed.
  useEffect(() => {
    if (draft.name && draft.email) messageRef.current?.focus();
    else firstFieldRef.current?.focus();
    // Once, on open. The draft changes on every keystroke and must not move focus.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  const send = useCallback(async (token: string) => {
    pendingRef.current = false;
    setStatus('sending');
    setError(null);

    let ok = false;
    let reason: string | null = null;
    try {
      const response = await fetch('/api/contact', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ ...draft, token, website: honeypotRef.current?.value ?? '' }),
      });
      const result = (await response.json().catch(() => null)) as { ok?: boolean, error?: string } | null;
      ok = response.ok && result?.ok === true;
      reason = result?.error ?? null;
    } catch {
      reason = null;
    }

    if (ok) {
      setSentTo(draft.email.trim());
      setStatus('sent');
      onSent();
      return;
    }

    setError(reason ?? 'It could not be sent.');
    setStatus('error');
    // A token is single-use, and the server spent this one whatever went wrong after it, so the
    // next press needs a fresh one.
    tokenRef.current = null;
    if (widgetIdRef.current && window.turnstile) window.turnstile.reset(widgetIdRef.current);
  }, [draft, onSent]);

  // The send needs the latest draft, but the Turnstile callback is registered once at render. A ref
  // to the current `send` is what lets that callback reach it without re-rendering the widget.
  const sendRef = useRef(send);
  useEffect(() => { sendRef.current = send; }, [send]);

  useEffect(() => {
    let cancelled = false;
    const container = widgetRef.current;
    if (!container) return;

    loadTurnstile()
      .then((turnstile) => {
        if (cancelled) return;
        widgetIdRef.current = turnstile.render(container, {
          sitekey: TURNSTILE_SITE_KEY,
          // The Function rejects a token minted under any other action.
          action: MESSAGE_ACTION,
          appearance: 'interaction-only',
          size: 'flexible',
          theme: 'auto',
          callback: (token: string) => {
            tokenRef.current = token;
            if (pendingRef.current) void sendRef.current(token);
          },
          'expired-callback': () => { tokenRef.current = null; },
          'error-callback': () => {
            tokenRef.current = null;
            pendingRef.current = false;
            setError('The spam check could not run.');
            setStatus('error');
          },
        });
      })
      .catch(() => {
        if (cancelled) return;
        setError('The spam check could not load.');
        setStatus('error');
      });

    return () => {
      cancelled = true;
      if (widgetIdRef.current && window.turnstile) window.turnstile.remove(widgetIdRef.current);
      widgetIdRef.current = null;
    };
  }, []);

  useEffect(() => {
    if (status === 'sent') doneRef.current?.focus();
  }, [status]);

  const submit = (event: React.FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    if (status === 'sending' || status === 'verifying') return;
    const token = tokenRef.current;
    if (token) {
      void send(token);
    } else {
      pendingRef.current = true;
      setError(null);
      setStatus('verifying');
    }
  };

  const update = (field: keyof Draft) =>
    (event: React.ChangeEvent<HTMLInputElement | HTMLTextAreaElement>) => {
      const value = event.target.value;
      setDraft((current) => ({ ...current, [field]: value }));
    };

  const busy = status === 'sending' || status === 'verifying';

  return ReactDOM.createPortal(
    <div
      ref={dialogRef}
      className={dialog.root}
      role="dialog"
      aria-modal="true"
      aria-labelledby={titleId}
    >
      <motion.div
        initial={{ opacity: 0 }}
        animate={{ opacity: 1 }}
        exit={{ opacity: 0 }}
        transition={CHROME_SPRING}
        className={dialog.backdrop}
        aria-hidden="true"
        onClick={close}
      />
      <motion.div
        initial={{ opacity: 0, scale: prefersReducedMotion ? 1 : 0.97 }}
        animate={{ opacity: 1, scale: 1 }}
        exit={{ opacity: 0, scale: prefersReducedMotion ? 1 : 0.97 }}
        transition={CHROME_SPRING}
        className={dialog.sheet}
      >
        <button
          type="button"
          className={dialog.close}
          aria-label="Close"
          onClick={close}
        >
          <span className={dialog.closeIcon} aria-hidden="true">
            <span className={dialog.closeBar} />
            <span className={dialog.closeBar} />
          </span>
        </button>

        <h2 id={titleId} className={dialog.title}>Send a message</h2>

        {status === 'sent' ? (
          // Polite rather than assertive: it is good news arriving where the reader is already
          // looking, not an interruption. No check mark: it sat alone above the sentence as a
          // second, louder way of saying what the sentence's first words already say, and the
          // only control left to carry one is Close, which is not the thing that succeeded.
          <div className={styles.sent} role="status">
            <p className={styles.sentText}>
              Thanks for writing. Your message is on its way, and any reply will go
              to <span className={styles.sentAddress}>{sentTo}</span>.
            </p>
            <div className={styles.footer}>
              <button ref={doneRef} type="button" className={styles.secondary} onClick={close}>
                Close
              </button>
            </div>
          </div>
        ) : (
          // Native constraint validation (`required`, `type="email"`, `maxLength`) and nothing on
          // top: `onSubmit` only fires once the browser is satisfied, and the server re-checks
          // everything with the same limits regardless.
          <form className={styles.form} onSubmit={submit}>
            <div className={styles.row}>
              <div className={styles.field}>
                <label className={styles.label} htmlFor={nameId}>Name</label>
                <input
                  ref={firstFieldRef}
                  id={nameId}
                  className={`${styles.input} ${styles.line}`}
                  name="name"
                  type="text"
                  autoComplete="name"
                  required
                  maxLength={MESSAGE_LIMITS.name}
                  value={draft.name}
                  onChange={update('name')}
                />
              </div>
              <div className={styles.field}>
                <label className={styles.label} htmlFor={emailId}>Email</label>
                <input
                  id={emailId}
                  className={`${styles.input} ${styles.line}`}
                  name="email"
                  type="email"
                  autoComplete="email"
                  // The keyboard a phone shows for an address, and no capitalised first letter.
                  inputMode="email"
                  autoCapitalize="off"
                  spellCheck={false}
                  required
                  maxLength={MESSAGE_LIMITS.email}
                  value={draft.email}
                  onChange={update('email')}
                />
              </div>
            </div>
            <div className={styles.field}>
              <label className={styles.label} htmlFor={messageId}>Message</label>
              <textarea
                ref={messageRef}
                id={messageId}
                className={`${styles.input} ${styles.textarea}`}
                name="message"
                required
                rows={6}
                maxLength={MESSAGE_LIMITS.message}
                value={draft.message}
                onChange={update('message')}
              />
            </div>

            {/* The honeypot. Off screen rather than `display: none`, which some bots read as a
                signal to skip a field; out of the tab order and the accessibility tree, so no
                person reaches it. Uncontrolled, since nothing renders from it. */}
            <div className={styles.honeypot} aria-hidden="true">
              <label>
                Website
                <input ref={honeypotRef} type="text" name="website" tabIndex={-1} autoComplete="off" />
              </label>
            </div>

            {status === 'error' && error ? (
              <p className={styles.error} role="alert">
                {error}{' '}
                {contactEmail ? (
                  <>
                    You can also write to{' '}
                    <a className={styles.link} href={`mailto:${contactEmail}`}>{contactEmail}</a>.
                  </>
                ) : 'Try again in a moment.'}
              </p>
            ) : null}

            <div className={styles.footer}>
              {/* Turnstile's slot, beside Send rather than above it. It is zero-sized for nearly
                  everyone — `interaction-only` keeps the widget hidden unless Cloudflare wants a
                  click — but it is never *empty*, since Turnstile always inserts its hidden token
                  field, so as a row of its own in the form's column it cost a 12px gap of nothing
                  above the button. In the footer a zero-width item costs nothing visible. */}
              <div ref={widgetRef} className={styles.widget} />
              <button type="submit" className={styles.primary} disabled={busy}>
                {status === 'verifying' ? 'Checking…' : status === 'sending' ? 'Sending…' : 'Send'}
              </button>
            </div>
          </form>
        )}
      </motion.div>
    </div>,
    document.body,
  );
};

export default MessageButton;

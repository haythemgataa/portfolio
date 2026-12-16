/**
 * What a visitor's message is, and how one is checked — shared by the three places that handle it.
 *
 * - **`functions/api/contact.ts`**, the Cloudflare Pages Function that actually sends it.
 * - **`app/api/contact/route.studio.ts`**, the dev-only stand-in that lets `npm run dev` exercise
 *   the chat input without a Cloudflare runtime.
 * - **`ChatComposer.tsx`**, the chat input, which reads `MESSAGE_LIMITS` for its `maxLength`s.
 *
 * One module rather than three copies because the limits are a contract between the browser and
 * the server: a field the form lets you fill to 6,000 characters and the function rejects past
 * 5,000 is a message lost after the visitor pressed Send. It imports nothing — no Node API, no
 * Next — because the Pages Function bundles it with esbuild into a Workers runtime that has
 * neither.
 */

export const MESSAGE_LIMITS = {
  name: 100,
  // RFC 5321's ceiling for a whole address, which is the only number here not chosen by taste.
  email: 254,
  message: 5000,
  // Turnstile's own ceiling for a response token. Anything longer is not one.
  token: 2048,
} as const;

/**
 * The Turnstile action the widget is rendered with and the Function insists on getting back.
 *
 * Siteverify echoes the action the token was minted under, so checking it is what stops a token
 * solved for some other surface on a widget's allowed hostnames being spent here. One constant
 * because the two ends must agree exactly; Turnstile allows 1-32 letters, digits, `_` and `-`.
 */
export const MESSAGE_ACTION = 'contact';

/** The request body the dialog posts. `website` is the honeypot: see `parseMessage`. */
export type MessageRequest = {
  name?: unknown,
  email?: unknown,
  message?: unknown,
  token?: unknown,
  website?: unknown,
};

export type Message = {
  /** Empty when the visitor gave none. */
  name: string,
  /** Empty when the visitor gave none, in which case there is no `reply_to`. */
  email: string,
  message: string,
  /** The Turnstile response, single-use and verified server-side. */
  token: string,
};

export type ParsedMessage =
  | { kind: 'ok', value: Message }
  /** The honeypot was filled. The caller answers as though it sent, and sends nothing. */
  | { kind: 'trap' }
  | { kind: 'invalid', error: string };

/**
 * Deliberately loose. The point is to refuse what cannot be an address and to keep header-breaking
 * characters out, not to second-guess a real one — the reply is what proves an address works, and
 * a validator strict enough to matter is strict enough to turn someone away.
 */
const EMAIL_SHAPE = /^[^\s@<>()",;:]+@[^\s@<>()",;:]+\.[^\s@<>()",;:]+$/;

/**
 * Control characters, CR and LF included. The name goes into the email's `From` display name and
 * its subject, and a line break in a header is how one header becomes two — the API is expected to
 * refuse that anyway, but the cheapest place to stop it is before it is a header at all.
 */
const CONTROL = /[\u0000-\u001f\u007f]+/g;

function text(value: unknown): string {
  return typeof value === 'string' ? value : '';
}

/**
 * Validates and normalises a posted body.
 *
 * The honeypot is checked first and answered as a success: a bot that fills every field it can see
 * learns nothing from a refusal it could adjust to, and a person never sees the field to fill it.
 */
export function parseMessage(body: MessageRequest): ParsedMessage {
  if (text(body.website).trim() !== '') return { kind: 'trap' };

  const name = text(body.name).replace(CONTROL, ' ').trim();
  const email = text(body.email).replace(CONTROL, '').trim();
  // The message keeps its line breaks — it is the one field where they are content — and loses
  // only the other control characters.
  const message = text(body.message).replace(/\r\n?/g, '\n').replace(/[\u0000-\u0009\u000b-\u001f\u007f]/g, '').trim();
  const token = text(body.token).trim();

  // Both are optional: the home page's chat asks for them *after* the message, as a step a visitor
  // may skip. An empty one is simply absent; a present one still has to be a real shape, because the
  // email becomes `reply_to` and the name goes into headers.
  if (name.length > MESSAGE_LIMITS.name) return { kind: 'invalid', error: 'That name is too long.' };
  if (email && (email.length > MESSAGE_LIMITS.email || !EMAIL_SHAPE.test(email))) {
    return { kind: 'invalid', error: 'That email address does not look right.' };
  }
  if (!message) return { kind: 'invalid', error: 'Write a message first.' };
  if (message.length > MESSAGE_LIMITS.message) {
    return { kind: 'invalid', error: `Keep it under ${MESSAGE_LIMITS.message} characters.` };
  }
  if (!token || token.length > MESSAGE_LIMITS.token) {
    return { kind: 'invalid', error: 'The spam check did not finish. Try again.' };
  }

  return { kind: 'ok', value: { name, email, message, token } };
}

/**
 * The same-origin test for a POST, as the Studio's `assertLocalDev` does it: Fetch Metadata where
 * the browser sends it, `Origin` otherwise. Turnstile is what stops a script; this is what stops a
 * page on another site from posting a visitor's browser at this endpoint.
 */
export function isSameOrigin(request: Request): boolean {
  const site = request.headers.get('sec-fetch-site');
  if (site) return site === 'same-origin';

  const origin = request.headers.get('origin');
  if (!origin) return false;
  try {
    return new URL(origin).host === new URL(request.url).host;
  } catch {
    return false;
  }
}

/** The bytes a body may have. Five thousand characters of message is well inside it. */
export const MAX_BODY_BYTES = 32 * 1024;

/**
 * `POST /api/contact` — the message dialog's endpoint, as a Cloudflare Pages Function.
 *
 * The site is a static export, so this is the one piece of it that runs on a request. Pages builds
 * everything under `functions/` on every deploy **whatever the build command is**, which matters
 * here because the build command is `npx next build` and nothing in `npm run build` runs on a
 * deploy (see CLAUDE.md). It also generates a `_routes.json` that sends only `/api/*` to the
 * Function, so every static asset stays a free, uninvoked request.
 *
 * Three steps, each of which can refuse:
 *
 * 1. **Same origin, and a sane body.** `isSameOrigin` stops another page posting a visitor's
 *    browser here; the size cap keeps a hostile body from being parsed at all.
 * 2. **Turnstile**, the canonical siteverify check Cloudflare's own setup flow prescribes: the
 *    token is verified with the secret, and the answer must say `success`, carry the `contact`
 *    action the widget was rendered with, and name **this request's own hostname** as where the
 *    widget was solved. Anything else — a network error, a non-2xx, a non-JSON body, a timeout at
 *    10s — fails closed. Tokens are single-use and expire after five minutes, which is why the
 *    dialog resets its widget after any failed send.
 *
 *    The hostname is compared with the request's rather than with a configured allowlist (the
 *    flow's `TURNSTILE_HOSTNAMES`), because here the two cannot differ: `isSameOrigin` has already
 *    required the page and this endpoint to share an origin, so the page's hostname *is* this one.
 *    That keeps every deployment exact with nothing to configure — `haythem.cv` accepts only tokens
 *    solved on `haythem.cv`, `dev.haythem.cv` only its own — and it is why the widget listing
 *    `localhost` for local development cannot let a locally minted token through in production.
 * 3. **Send**, through Email Service's REST API to `CONTACT_TO`. That address has to be a
 *    *verified destination* in Email Routing (the inbox `hello@haythem.cv` already forwards to),
 *    and sends to one are free on every plan and outside every quota. The REST API rather than the
 *    `send_email` binding because Pages Functions do not support that binding — it is Workers-only
 *    (Cloudflare's own Pages → Workers comparison lists it as such).
 *
 * The visitor's address goes in `reply_to`, never in `from`: `from` must be on a domain this
 * account routes mail for, and a reply is the whole point, so Reply in the mail client goes
 * straight back to them.
 *
 * Configured entirely through the Pages project's variables and secrets — nothing about the
 * destination is in the repo, which is public:
 *
 * | Name                   | What                                                          |
 * |------------------------|---------------------------------------------------------------|
 * | `TURNSTILE_SECRET`     | The widget's secret (secret)                                  |
 * | `EMAIL_API_TOKEN`      | API token with Email Sending permission (secret)              |
 * | `CF_ACCOUNT_ID`        | The account the token belongs to                              |
 * | `CONTACT_TO`           | Where messages go; a verified Email Routing destination       |
 * | `CONTACT_FROM`         | The sender, on the routed domain, e.g. `contact@haythem.cv`   |
 *
 * Typed with local shapes rather than `@cloudflare/workers-types`: `tsconfig.json` includes every
 * `.ts` in the repo, so `next build` type-checks this file too, and a `PagesFunction` from a
 * package that is not installed would fail that build. Everything used here is in the DOM lib.
 */

import {
  MAX_BODY_BYTES,
  MESSAGE_ACTION,
  isSameOrigin,
  parseMessage,
  type Message,
  type MessageRequest,
} from '../../app/lib/contactMessage';

interface Env {
  /** Named as Cloudflare's Turnstile setup names it, so its instructions apply as written. */
  TURNSTILE_SECRET?: string;
  EMAIL_API_TOKEN?: string;
  CF_ACCOUNT_ID?: string;
  CONTACT_TO?: string;
  CONTACT_FROM?: string;
}

type Context = { request: Request; env: Env };

function reply(status: number, body: { ok: boolean; error?: string }): Response {
  return new Response(JSON.stringify(body), {
    status,
    headers: { 'Content-Type': 'application/json', 'Cache-Control': 'no-store' },
  });
}

type Siteverify = {
  success?: boolean;
  action?: string;
  hostname?: string;
  'error-codes'?: string[];
};

async function verifyTurnstile(
  token: string,
  secret: string,
  ip: string | null,
  expectedHostname: string,
): Promise<boolean> {
  const form = new URLSearchParams({ secret, response: token });
  if (ip) form.set('remoteip', ip);

  let result: Siteverify;
  try {
    const response = await fetch('https://challenges.cloudflare.com/turnstile/v0/siteverify', {
      method: 'POST',
      headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
      signal: AbortSignal.timeout(10_000),
      body: form,
    });
    if (!response.ok) throw new Error(`siteverify ${response.status}`);
    result = (await response.json()) as Siteverify;
  } catch (error) {
    console.error('[contact] siteverify unreachable', String(error));
    return false;
  }

  const ok =
    result.success === true &&
    result.action === MESSAGE_ACTION &&
    result.hostname === expectedHostname;
  if (!ok) {
    console.warn('[contact] turnstile refused', JSON.stringify({
      success: result.success,
      action: result.action,
      hostname: result.hostname,
      expectedHostname,
      errors: result['error-codes'],
    }));
  }
  return ok;
}

function escapeHtml(value: string): string {
  return value
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;');
}

/**
 * How long the email API gets to answer, in ms. Without one, a request that never answers holds
 * the visitor's message under its clock until the platform gives up on the Function, and an
 * exception here would leave the Function to answer with an error page rather than JSON.
 *
 * A timeout does not prove the message was not sent: the API may have accepted it and been slow to
 * say so. The visitor is told it could not be sent and may send it again, so the worst case is the
 * same message arriving twice, which is the better of the two ways to be wrong.
 */
const SEND_TIMEOUT_MS = 10_000;

async function send(message: Message, env: Required<Env>, host: string): Promise<boolean> {
  // Name and email are optional (the chat asks for them as a skippable step), so the signature
  // line, the sender's display name and the subject each fall back, and `reply_to` is only set
  // when there is an address to reply to.
  const who = message.name || 'Someone';
  const signature = [message.name, message.email && `<${message.email}>`].filter(Boolean).join(' ') || 'No name or email given';
  const text = `${message.message}\n\n— ${signature}\nSent from the form on ${host}`;
  // Both parts, because some clients show only one and a text part also helps the message's spam
  // score — the rule Email Service's own guidance gives. The HTML is the text, escaped, with its
  // line breaks kept.
  const html =
    `<div style="white-space:pre-wrap">${escapeHtml(message.message)}</div>` +
    `<p style="color:#6b7280">— ${escapeHtml(signature)}<br>` +
    `Sent from the form on ${escapeHtml(host)}</p>`;

  let response: Response;
  try {
    response = await fetch(
      `https://api.cloudflare.com/client/v4/accounts/${env.CF_ACCOUNT_ID}/email/sending/send`,
      {
        method: 'POST',
        headers: {
          Authorization: `Bearer ${env.EMAIL_API_TOKEN}`,
          'Content-Type': 'application/json',
        },
        // The REST API's own spelling: `address` inside `from`, and snake_case `reply_to` — both
        // differ from the Workers binding's `email` and `replyTo`.
        body: JSON.stringify({
          to: env.CONTACT_TO,
          from: { address: env.CONTACT_FROM, name: `${who} via ${host}` },
          ...(message.email
            ? { reply_to: message.name ? { address: message.email, name: message.name } : { address: message.email } }
            : {}),
          subject: `Message from ${who}`,
          text,
          html,
        }),
        signal: AbortSignal.timeout(SEND_TIMEOUT_MS),
      },
    );
  } catch (error) {
    // A network failure or the timeout. The error's own words, never the request's.
    console.error('[contact] send unreachable', String(error));
    return false;
  }

  if (response.ok) return true;
  // The error codes, never the body of the request — that is a stranger's message.
  const result = (await response.json().catch(() => null)) as { errors?: unknown } | null;
  console.error('[contact] send failed', response.status, JSON.stringify(result?.errors ?? null));
  return false;
}

export const onRequestPost = async ({ request, env }: Context): Promise<Response> => {
  if (!isSameOrigin(request)) return reply(403, { ok: false, error: 'Not allowed.' });

  const { TURNSTILE_SECRET, EMAIL_API_TOKEN, CF_ACCOUNT_ID, CONTACT_TO, CONTACT_FROM } = env;
  if (!TURNSTILE_SECRET || !EMAIL_API_TOKEN || !CF_ACCOUNT_ID || !CONTACT_TO || !CONTACT_FROM) {
    console.error('[contact] missing configuration');
    return reply(500, { ok: false, error: 'Messages are not set up yet.' });
  }

  const declared = Number(request.headers.get('content-length') ?? 0);
  if (declared > MAX_BODY_BYTES) return reply(413, { ok: false, error: 'That message is too long.' });

  let body: MessageRequest;
  try {
    const raw = await request.text();
    if (raw.length > MAX_BODY_BYTES) return reply(413, { ok: false, error: 'That message is too long.' });
    body = JSON.parse(raw) as MessageRequest;
  } catch {
    return reply(400, { ok: false, error: 'Something went wrong. Try again.' });
  }

  const parsed = parseMessage(body ?? {});
  if (parsed.kind === 'trap') return reply(200, { ok: true });
  if (parsed.kind === 'invalid') return reply(400, { ok: false, error: parsed.error });

  const url = new URL(request.url);
  const human = await verifyTurnstile(
    parsed.value.token,
    TURNSTILE_SECRET,
    request.headers.get('cf-connecting-ip'),
    url.hostname,
  );
  if (!human) return reply(403, { ok: false, error: 'The spam check failed. Try again.' });

  const sent = await send(
    parsed.value,
    { TURNSTILE_SECRET, EMAIL_API_TOKEN, CF_ACCOUNT_ID, CONTACT_TO, CONTACT_FROM },
    url.host,
  );
  return sent
    ? reply(200, { ok: true })
    : reply(502, { ok: false, error: 'It could not be sent.' });
};

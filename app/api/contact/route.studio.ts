import { MAX_BODY_BYTES, isSameOrigin, parseMessage, type MessageRequest } from '../../lib/contactMessage';

/**
 * `POST /api/contact` under `npm run dev` — a stand-in for `functions/api/contact.ts`, which only
 * exists on Cloudflare. Without it the message dialog could not be exercised locally at all: Next's
 * dev server has no Pages runtime, so the real endpoint is a 404 here.
 *
 * It runs the same `parseMessage` the Function does, so the dialog meets the same validation and
 * the same error strings; then, instead of verifying Turnstile and sending, it logs a one-line
 * summary to the dev server's console and answers as the Function would on success. Nothing leaves
 * the machine — the Turnstile check would need the network and the test secret proves nothing.
 *
 * Dev-only by the Studio's mechanism: `.studio.ts` only resolves as a route while `next.config.ts`
 * adds that page extension, which it does under `npm run dev` alone. So in a production export this
 * file is not a route, there is no `/api` in `out/`, and Cloudflare's Function owns the path.
 */
export async function POST(request: Request): Promise<Response> {
  if (process.env.NODE_ENV !== 'development' || !isSameOrigin(request)) {
    return Response.json({ ok: false, error: 'Not allowed.' }, { status: 403 });
  }

  let body: MessageRequest;
  try {
    const raw = await request.text();
    if (raw.length > MAX_BODY_BYTES) {
      return Response.json({ ok: false, error: 'That message is too long.' }, { status: 413 });
    }
    body = JSON.parse(raw) as MessageRequest;
  } catch {
    return Response.json({ ok: false, error: 'Something went wrong. Try again.' }, { status: 400 });
  }

  const parsed = parseMessage(body ?? {});
  if (parsed.kind === 'trap') {
    console.log('[contact] honeypot filled — would answer ok and send nothing');
    return Response.json({ ok: true });
  }
  if (parsed.kind === 'invalid') {
    return Response.json({ ok: false, error: parsed.error }, { status: 400 });
  }

  const { name, email, message } = parsed.value;
  console.log(`[contact] would send: from ${name || '(no name)'} <${email || 'no email'}>, ${message.length} characters`);
  return Response.json({ ok: true });
}

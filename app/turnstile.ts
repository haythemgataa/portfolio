/**
 * Cloudflare Turnstile, as the site's message forms use it: the key, and the script loader.
 *
 * A module of its own rather than part of the chat input that uses it, because the loader is
 * memoised at module scope: a second message form must import it, since two copies would be two
 * scripts and two promises.
 */

/**
 * The Turnstile site key, inlined at build time by `next.config.ts`: the real widget's key on a
 * Cloudflare build, Cloudflare's always-passes test key everywhere else. Empty only if a build is
 * deliberately given `TURNSTILE_SITE_KEY=""`, which is the switch for taking messaging off the
 * page — a form whose spam check cannot pass is a form that loses every message written into it.
 */
export const TURNSTILE_SITE_KEY = process.env.NEXT_PUBLIC_TURNSTILE_SITE_KEY ?? '';
export const MESSAGES_ENABLED = TURNSTILE_SITE_KEY !== '';

export type Turnstile = {
  render(container: HTMLElement, options: Record<string, unknown>): string,
  reset(widgetId: string): void,
  remove(widgetId: string): void,
};

declare global {
  interface Window { turnstile?: Turnstile }
}

let turnstileScript: Promise<Turnstile> | null = null;

/**
 * Turnstile's script, loaded the first time someone starts writing and never before.
 *
 * Not in `<head>`: every visitor would then fetch a third-party script, and hand Cloudflare's
 * challenge the signals it collects, to support a form most of them never use. Memoised so a
 * second use reuses the first load; cleared on failure so a later one can retry.
 */
export function loadTurnstile(): Promise<Turnstile> {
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

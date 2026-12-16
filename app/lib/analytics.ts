/**
 * Custom events for the self-hosted Umami (`Analytics.tsx`), which only loads on the production
 * deploy — so everywhere else `window.umami` is absent and this does nothing.
 *
 * Clicks that need no state are counted without any script at all, through Umami's own
 * `data-umami-event` attributes on the element. This is for the events that depend on what the
 * page was doing — a thread being opened rather than closed, a message actually delivered.
 *
 * Never the visitor's words or address: an event says *that* something happened and, at most,
 * which part of the page it happened on.
 */

type EventData = Record<string, string | number | boolean>;

declare global {
  interface Window { umami?: { track: (event: string, data?: EventData) => void } }
}

export function track(event: string, data?: EventData): void {
  try {
    window.umami?.track(event, data);
  } catch {
    // Analytics must never be the reason something on the page fails.
  }
}

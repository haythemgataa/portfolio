"use client";

import { useEffect, useSyncExternalStore } from "react";

/** How long the idle warm waits for a quiet moment before it goes ahead anyway, in ms. */
const IDLE_TIMEOUT_MS = 4000;
/** The same wait where there is no `requestIdleCallback` to ask (Safari), in ms after `load`. */
const IDLE_FALLBACK_MS = 1500;

type Options = {
  /**
   * Fetch the code once the page has loaded and gone quiet, and on the reader's first press or
   * key, rather than only when the overlay is first wanted. For an overlay most readers open,
   * where waiting for the press would put a download in front of the first open.
   */
  whenIdle?: boolean;
};

/**
 * An overlay whose code is fetched apart from the page's: a component that renders nothing until
 * its module has arrived, and a `warm` that starts the fetch early.
 *
 * It exists for the lightbox and the colophon. Both are drawn with framer-motion, and imported
 * the ordinary way they put it (39 KB gzipped) in the script every page waits on to become
 * interactive, for two dialogs nobody has opened yet. Behind this, the page hydrates without it.
 *
 * Not `React.lazy`, and the difference is what happens when the fetch fails. `lazy` throws that
 * failure during render, and with no error boundary above it React takes the whole page down:
 * a reader who pressed a picture on a train would be left with a blank document. Here a failed
 * fetch calls `onFail`, the caller puts its state back, and the next press tries again.
 *
 * The module is held outside React, so every instance of one overlay shares one fetch, and a
 * component mounted after the code has arrived (a page switch) has it on its first render.
 * `useSyncExternalStore` is what tells the mounted ones when it lands; its server snapshot is
 * null, which is also what hydration renders, so the two agree.
 *
 * Once loaded the overlay is rendered whether or not it is wanted, and that is what keeps an exit
 * animation: the loaded module owns the `AnimatePresence`, which has to outlive its child.
 */
export function lazyOverlay<P extends object>(
  importer: () => Promise<{ default: React.ComponentType<P> }>,
  { whenIdle = false }: Options = {},
) {
  let Loaded: React.ComponentType<P> | null = null;
  let pending: Promise<void> | null = null;
  let scheduled = false;
  const listeners = new Set<() => void>();

  const load = (): Promise<void> => {
    pending ??= importer().then(
      (module) => {
        Loaded = module.default;
        listeners.forEach((listener) => listener());
      },
      (error: unknown) => {
        // Forgotten, so the next call asks again rather than replaying this failure.
        pending = null;
        throw error;
      },
    );
    return pending;
  };

  /** Start fetching the overlay's code. Safe to call on every hover: there is one fetch. */
  const warm = () => {
    load().catch(() => {});
  };

  const subscribe = (listener: () => void) => {
    listeners.add(listener);
    return () => { listeners.delete(listener); };
  };
  const snapshot = () => Loaded;
  const serverSnapshot = () => null;

  /**
   * After `load`, not before: this is exactly the script that was taken out of the page's way, and
   * fetched while the page is still arriving it would compete with what the page needs. A reader
   * who has asked for less data gets it on their first press instead of unasked.
   */
  const warmWhenIdle = () => {
    if (scheduled) return;
    scheduled = true;
    const press = { once: true, capture: true, passive: true } as const;
    window.addEventListener('pointerdown', warm, press);
    window.addEventListener('keydown', warm, press);
    const connection = (navigator as Navigator & { connection?: { saveData?: boolean } }).connection;
    if (connection?.saveData) return;
    const idle = () => {
      if (typeof window.requestIdleCallback === 'function') {
        window.requestIdleCallback(warm, { timeout: IDLE_TIMEOUT_MS });
      } else {
        setTimeout(warm, IDLE_FALLBACK_MS);
      }
    };
    if (document.readyState === 'complete') idle();
    else window.addEventListener('load', idle, { once: true });
  };

  function Overlay({ wanted, onFail, ...props }: P & {
    /** Whether the overlay is open. What triggers the fetch if nothing warmed it first. */
    wanted: boolean;
    /** The code could not be fetched: put back whatever state asked for the overlay. */
    onFail: () => void;
  }) {
    const Component = useSyncExternalStore(subscribe, snapshot, serverSnapshot);

    useEffect(() => {
      if (whenIdle) warmWhenIdle();
    }, []);

    useEffect(() => {
      if (!wanted || Component) return;
      let live = true;
      load().catch(() => {
        if (live) onFail();
      });
      return () => { live = false; };
    }, [wanted, Component, onFail]);

    return Component ? <Component {...(props as unknown as P)} /> : null;
  }

  return { Overlay, warm };
}

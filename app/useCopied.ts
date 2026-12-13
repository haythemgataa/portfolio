"use client"

import { useCallback, useEffect, useRef, useState } from "react";

/** How long the confirmation stays up after a copy, matching the contact row. */
const COPIED_MS = 1600;

/**
 * Copies `text` when asked, then reports `copied` for a moment: the contact row's confirmation, for
 * the chat's address tile and the contact card's address row. A refused clipboard leaves `copied`
 * false and needs no other handling, since the address is on screen either way.
 */
export function useCopied(text: string): [copied: boolean, copy: () => Promise<void>] {
  const [copied, setCopied] = useState(false);
  const reset = useRef<ReturnType<typeof setTimeout> | undefined>(undefined);
  useEffect(() => () => clearTimeout(reset.current), []);

  const copy = useCallback(async () => {
    try {
      await navigator.clipboard?.writeText(text);
    } catch {
      return;
    }
    setCopied(true);
    clearTimeout(reset.current);
    reset.current = setTimeout(() => setCopied(false), COPIED_MS);
  }, [text]);

  return [copied, copy];
}

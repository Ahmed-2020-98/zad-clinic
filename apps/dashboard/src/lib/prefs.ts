"use client";

import { useCallback, useSyncExternalStore } from "react";

/**
 * Per-device UI preferences (language, theme, last branch) in localStorage.
 * useSyncExternalStore keeps server render on the fallback and hydrates to the stored value.
 */
const EVENT = "zad:prefs";

function read(key: string): string | null {
  try {
    return localStorage.getItem(key);
  } catch {
    return null;
  }
}

function subscribe(callback: () => void) {
  window.addEventListener("storage", callback);
  window.addEventListener(EVENT, callback);
  return () => {
    window.removeEventListener("storage", callback);
    window.removeEventListener(EVENT, callback);
  };
}

export function writePref(key: string, value: string) {
  try {
    localStorage.setItem(key, value);
  } catch {
    /* private mode: the preference just isn't remembered */
  }
  window.dispatchEvent(new Event(EVENT));
}

export function usePref<T extends string>(key: string, fallback: T): [T, (value: T) => void] {
  const value = useSyncExternalStore(
    subscribe,
    () => (read(key) as T | null) ?? fallback,
    () => fallback,
  );
  const set = useCallback((next: T) => writePref(key, next), [key]);
  return [value, set];
}

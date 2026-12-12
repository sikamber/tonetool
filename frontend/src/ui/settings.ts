import { useCallback, useState } from "react";

type Setting = boolean | number | string;

/**
 * `defaults` with the values of `stored` that fit: a key that `defaults` has, with a value of the same
 * type. Anything else (an old or hand-edited entry, something that is not an object) is ignored.
 */
export function mergeSettings<T extends Record<string, Setting>>(defaults: T, stored: unknown): T {
  const merged: Record<string, Setting> = { ...defaults };
  if (typeof stored === "object" && stored !== null && !Array.isArray(stored)) {
    for (const [key, value] of Object.entries(stored)) {
      if (key in defaults && typeof value === typeof defaults[key] && (typeof value !== "number" || Number.isFinite(value))) {
        merged[key] = value as Setting;
      }
    }
  }
  return merged as T;
}

function read<T extends Record<string, Setting>>(storageKey: string, defaults: T): T {
  try {
    const text = window.localStorage.getItem(storageKey);
    return mergeSettings(defaults, text === null ? null : JSON.parse(text));
  } catch {
    return defaults; // no storage (private window, blocked), or not JSON
  }
}

/**
 * The settings of one panel, remembered in this browser under `storageKey`. A convenience only: if the
 * browser will not store them they last as long as the page.
 */
export function useSettings<T extends Record<string, Setting>>(
  storageKey: string,
  defaults: T,
): [T, (change: Partial<T>) => void] {
  const [settings, setSettings] = useState(() => read(storageKey, defaults));
  const change = useCallback(
    (patch: Partial<T>) => {
      setSettings((current) => {
        const next = { ...current, ...patch };
        try {
          window.localStorage.setItem(storageKey, JSON.stringify(next));
        } catch {
          // not stored: the setting still applies to this page
        }
        return next;
      });
    },
    [storageKey],
  );
  return [settings, change];
}

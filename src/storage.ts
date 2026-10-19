import { Dispatch, SetStateAction, useEffect, useState } from "react";

export function readStored<T>(key: string, fallback: T): T {
  try {
    const raw = localStorage.getItem(key);
    return raw ? JSON.parse(raw) as T : fallback;
  } catch {
    return fallback;
  }
}

export function useStoredState<T>(key: string, initialValue: T | (() => T), normalize?: (value: unknown) => T): [T, Dispatch<SetStateAction<T>>] {
  const [value, setValue] = useState<T>(() => {
    const fallback = initialValue instanceof Function ? initialValue() : initialValue;
    const stored = readStored<unknown>(key, fallback);
    return normalize ? normalize(stored) : stored as T;
  });

  useEffect(() => {
    localStorage.setItem(key, JSON.stringify(value));
  }, [key, value]);

  useEffect(() => {
    const sync = (event: StorageEvent) => {
      if (event.key !== key || event.newValue === null) return;
      try {
        const stored = JSON.parse(event.newValue) as unknown;
        setValue(normalize ? normalize(stored) : stored as T);
      } catch {
        // Ignore incomplete writes from external tools.
      }
    };
    window.addEventListener("storage", sync);
    return () => window.removeEventListener("storage", sync);
  }, [key, normalize]);

  return [value, setValue];
}

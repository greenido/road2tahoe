import { useCallback, useState } from 'react';

/**
 * State persisted to localStorage. `isValid` checks the saved value; anything
 * that fails it (or isn't JSON) is replaced by `initialValue`.
 */
export function useLocalStorage<T>(
  key: string,
  initialValue: T,
  isValid: (value: unknown) => value is T,
): [T, (value: T | ((prev: T) => T)) => void] {
  const [storedValue, setStoredValue] = useState<T>(() => {
    try {
      const raw = window.localStorage.getItem(key);
      if (raw === null) return initialValue;
      const parsed: unknown = JSON.parse(raw);
      return isValid(parsed) ? parsed : initialValue;
    } catch {
      return initialValue;
    }
  });

  const setValue = useCallback(
    (value: T | ((prev: T) => T)) => {
      setStoredValue((prev) => {
        const nextValue =
          typeof value === 'function'
            ? (value as (prevState: T) => T)(prev)
            : value;
        try {
          window.localStorage.setItem(key, JSON.stringify(nextValue));
        } catch {
          // Ignore storage quota / private mode restrictions
        }
        return nextValue;
      });
    },
    [key],
  );

  return [storedValue, setValue];
}

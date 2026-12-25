import { useEffect, useState } from 'preact/hooks';

/** On a phone lying on its side there is room beside the board, but none below it. */
export const FLAT = '(max-height: 520px) and (min-aspect-ratio: 21/20)';
/** Half the screen of a phone, with another app in the other half. */
export const HALF = '(max-height: 520px) and (max-aspect-ratio: 21/20)';

/** Whether the window has this shape, also after it has changed. */
export function useMedia(query: string) {
  const [on, set] = useState(() => matchMedia(query).matches);
  useEffect(() => {
    const m = matchMedia(query);
    const look = () => set(m.matches);
    m.addEventListener('change', look);
    return () => m.removeEventListener('change', look);
  }, [query]);
  return on;
}

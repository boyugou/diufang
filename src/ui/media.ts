import { useEffect, useState } from 'preact/hooks';

// The style sheets ask for the same shapes. A window as narrow as a phone is upright, even where it is a little wider than
// high: half the screen, less the bars of a browser. There is no room beside anything.
export const UPRIGHT = '(max-aspect-ratio: 21/20), (max-width: 540px)';
/** On a phone lying on its side there is room beside the board, but none below it. */
export const FLAT = '(max-height: 520px) and (min-aspect-ratio: 21/20) and (min-width: 541px)';
/** Half the screen of a phone, with another app in the other half. */
export const HALF = '(max-height: 520px) and (max-aspect-ratio: 21/20), (max-height: 520px) and (max-width: 540px)';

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

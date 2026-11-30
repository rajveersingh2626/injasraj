import { useState, useEffect } from 'react';

/**
 * Tracks `window.innerWidth` with an SSR-safe fallback and resize listener.
 */
export function useViewportWidth(defaultWidth = 1024): number {
  const [viewportWidth, setViewportWidth] = useState<number>(() =>
    typeof window !== 'undefined' ? window.innerWidth : defaultWidth
  );

  useEffect(() => {
    if (typeof window === 'undefined') return;
    const handleResize = () => {
      setViewportWidth(window.innerWidth);
    };
    handleResize();
    window.addEventListener('resize', handleResize);
    return () => window.removeEventListener('resize', handleResize);
  }, []);

  return viewportWidth;
}

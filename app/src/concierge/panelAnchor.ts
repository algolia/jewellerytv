import { useLayoutEffect, useRef, useState } from 'react';

/* Keeps the panel's top edge flush with the bottom of the nav bar as the page
 * scrolls (sticky or not), down to a gutter when the nav is gone. */

/** Matches the panel's right-hand gutter. */
export const DESKTOP_GUTTER = 24;

// Same breakpoint as the stylesheet's full-screen block; the collapsed bar sits flush at the top.
const MOBILE = '(max-width: 48rem)';

/** Minimum top offset: 0 on mobile (full-screen panel), the gutter on desktop. */
export function minGutterFor(isMobile: boolean): number {
  return isMobile ? 0 : DESKTOP_GUTTER;
}

/** Top offset for the panel. Rounded so sub-pixel scroll does not re-render. */
export function anchorTop(navBottom: number | null, minGutter: number): number {
  if (navBottom === null || !Number.isFinite(navBottom)) return minGutter;
  return Math.max(minGutter, Math.round(navBottom));
}

/**
 * Tracks the bottom of the element matching `selector` (passive scroll, one read
 * per animation frame). Returns the panel's top in px, or null when disabled or
 * before the first measurement, in which case the CSS fallback applies.
 */
export function usePanelAnchorTop(selector: string | undefined, enabled: boolean): number | null {
  const [top, setTop] = useState<number | null>(null);
  const frame = useRef(0);

  // Layout effect so the first paint is already in place.
  useLayoutEffect(() => {
    if (!enabled || typeof window === 'undefined') {
      setTop(null);
      return;
    }

    function measure() {
      frame.current = 0;
      // Queried each time: the SPA re-renders its header across routes.
      const anchor = selector ? document.querySelector(selector) : null;
      const gutter = minGutterFor(window.matchMedia(MOBILE).matches);
      setTop(anchorTop(anchor ? anchor.getBoundingClientRect().bottom : null, gutter));
    }

    function schedule() {
      if (frame.current) return;
      frame.current = window.requestAnimationFrame(measure);
    }

    measure();
    window.addEventListener('scroll', schedule, { passive: true });
    window.addEventListener('resize', schedule);
    return () => {
      if (frame.current) window.cancelAnimationFrame(frame.current);
      frame.current = 0;
      window.removeEventListener('scroll', schedule);
      window.removeEventListener('resize', schedule);
    };
  }, [selector, enabled]);

  return top;
}

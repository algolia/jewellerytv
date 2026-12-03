import {
  useCallback,
  useEffect,
  useRef,
  useState,
  type PointerEvent,
  type KeyboardEvent,
} from 'react';
import type { PanelSize } from './panelState';
import {
  clampWindowRect,
  defaultWindowRect,
  moveWindowRect,
  resizeWindowRect,
  type WindowRect,
} from './windowGeometry';

type Interaction = {
  pointerId: number;
  kind: 'move' | 'resize';
  startX: number;
  startY: number;
  rect: WindowRect;
};

function viewport() {
  return { width: window.innerWidth, height: window.innerHeight };
}

/**
 * Drag-to-move (header) and corner resize for the panel on desktop. A collapsed
 * bar can be moved but not resized. Returns the panel ref, inline style and handlers.
 */
export function useConciergeWindowControls(size: PanelSize) {
  const panelRef = useRef<HTMLDivElement>(null);
  const interaction = useRef<Interaction | null>(null);
  const [rect, setRect] = useState<WindowRect | null>(null);
  const resizable = size === 'normal';
  // True once the pointer moved far enough to be a drag, so the release is not a click.
  const dragged = useRef(false);
  // Last expanded height, restored after dragging the collapsed bar.
  const lastNormalHeight = useRef<number | null>(null);

  /** Current panel rect. While collapsed, keeps the last expanded height, not the bar's ~50px. */
  const currentRect = useCallback((): WindowRect => {
    const keptHeight =
      rect?.height ?? lastNormalHeight.current ?? defaultWindowRect(viewport()).height;
    if (rect) return resizable ? rect : { ...rect, height: keptHeight };
    const bounds = panelRef.current?.getBoundingClientRect();
    return bounds
      ? clampWindowRect(
          {
            x: bounds.left,
            y: bounds.top,
            width: bounds.width,
            height: resizable ? bounds.height : keptHeight,
          },
          viewport(),
        )
      : defaultWindowRect(viewport());
  }, [rect, resizable]);

  const begin = useCallback(
    (kind: Interaction['kind'], event: PointerEvent<HTMLElement>) => {
      if (window.matchMedia('(max-width: 767px)').matches || event.button !== 0) return;
      if (kind === 'resize' && !resizable) return;
      event.preventDefault();
      dragged.current = false;
      interaction.current = {
        pointerId: event.pointerId,
        kind,
        startX: event.clientX,
        startY: event.clientY,
        rect: currentRect(),
      };
    },
    [currentRect, resizable],
  );

  const beginHeaderMove = useCallback(
    (event: PointerEvent<HTMLElement>) => {
      const target = event.target;
      if (
        target instanceof Element &&
        target.closest('button, a, input, select, textarea, [role="button"]')
      )
        return;
      begin('move', event);
    },
    [begin],
  );

  // Observed, not read at mount: the panel starts `hidden` and measures zero.
  useEffect(() => {
    const panel = panelRef.current;
    if (!panel || typeof ResizeObserver === 'undefined') return;
    const observer = new ResizeObserver(() => {
      if (size !== 'normal') return;
      const measured = panel.getBoundingClientRect().height;
      if (measured > 100) lastNormalHeight.current = measured;
    });
    observer.observe(panel);
    return () => observer.disconnect();
  }, [size]);

  useEffect(() => {
    function onPointerMove(event: globalThis.PointerEvent) {
      const active = interaction.current;
      if (!active || event.pointerId !== active.pointerId) return;
      const dx = event.clientX - active.startX;
      const dy = event.clientY - active.startY;
      // 4px slack so a shaky click on the bar still counts as a click.
      if (Math.abs(dx) > 4 || Math.abs(dy) > 4) dragged.current = true;
      setRect(
        active.kind === 'move'
          ? moveWindowRect(active.rect, dx, dy, viewport())
          : resizeWindowRect(active.rect, dx, dy, viewport()),
      );
    }
    function endInteraction(event: globalThis.PointerEvent) {
      if (interaction.current?.pointerId === event.pointerId) interaction.current = null;
    }
    function onResize() {
      const currentViewport = viewport();
      // Narrow screens are full-screen via CSS; drop the inline rect so it cannot override that.
      if (currentViewport.width < 768) {
        setRect(null);
        return;
      }
      setRect((current) => (current ? clampWindowRect(current, currentViewport) : current));
    }
    window.addEventListener('pointermove', onPointerMove);
    window.addEventListener('pointerup', endInteraction);
    window.addEventListener('pointercancel', endInteraction);
    window.addEventListener('resize', onResize);
    return () => {
      window.removeEventListener('pointermove', onPointerMove);
      window.removeEventListener('pointerup', endInteraction);
      window.removeEventListener('pointercancel', endInteraction);
      window.removeEventListener('resize', onResize);
    };
  }, []);

  function handleResizeKeyDown(event: KeyboardEvent<HTMLButtonElement>) {
    const distances: Record<string, [number, number]> = {
      ArrowUp: [0, -24],
      ArrowDown: [0, 24],
      ArrowLeft: [-24, 0],
      ArrowRight: [24, 0],
    };
    const delta = distances[event.key];
    if (!delta || !resizable) return;
    event.preventDefault();
    const scale = event.shiftKey ? 3 : 1;
    setRect(resizeWindowRect(currentRect(), delta[0] * scale, delta[1] * scale, viewport()));
  }

  // Collapsed: keep the dragged position but no height, so the bar shrink-wraps.
  const style = !rect
    ? undefined
    : size === 'normal'
      ? {
          left: `${rect.x}px`,
          top: `${rect.y}px`,
          right: 'auto',
          bottom: 'auto',
          width: `${rect.width}px`,
          height: `${rect.height}px`,
          maxHeight: 'none',
        }
      : {
          left: `${rect.x}px`,
          top: `${rect.y}px`,
          right: 'auto',
          bottom: 'auto',
          width: `${rect.width}px`,
        };

  return {
    panelRef,
    style,
    /** Whether the last pointer interaction was a drag (the bar ignores that click). */
    wasDragged: () => dragged.current,
    beginHeaderMove,
    beginResize: (event: PointerEvent<HTMLElement>) => begin('resize', event),
    handleResizeKeyDown,
  };
}

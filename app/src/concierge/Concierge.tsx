import { forwardRef, useCallback, useEffect, useImperativeHandle, useRef, useState } from 'react';
import type { CSSProperties } from 'react';
import type { ChatHandle } from 'react-instantsearch';
import { JtvChat } from './chat/JtvChat';
import { usePanelAnchorTop } from './panelAnchor';
import { readPanelState, writePanelState, type PanelSize } from './panelState';
import { useConciergeWindowControls } from './useConciergeWindowControls';
import { trackConciergeVisibility } from '../website/analytics';

export interface ConciergeHandle {
  /** Open the Concierge, optionally pre-filling the composer with the text. */
  ask: (text?: string) => void;
  /** Close the Concierge panel (used by the embed host). */
  close: () => void;
  /** Minimize the Concierge panel to its title bar (mobile PDP navigation). */
  minimize: () => void;
}

export const demoTrace: {
  context: Record<string, string> | null;
  contextError: string;
  requests: unknown[];
} = {
  context: null,
  contextError: '',
  requests: [],
};

/**
 * The Concierge panel shell around `JtvChat`: open/collapsed state (optionally
 * persisted), drag/resize, nav anchoring, and the imperative `ConciergeHandle`
 * used by the storefront's "Ask JTV" chip and the embed frame.
 */
export const Concierge = forwardRef<
  ConciergeHandle,
  {
    /** Ambient page facts, attached to each user turn as `turnContext`. */
    context?: () => Record<string, string>;
    /** Embed panel hook: tells the host frame the shopper closed the panel. */
    onClose?: () => void;
    /** Client-side navigation for storefront links, so opening a product keeps the conversation. */
    onNavigate?: (path: string) => void;
    /** Persist open/collapsed across reloads. The embed opts out (shared origin, host owns the frame). */
    persistState?: boolean;
    /** Called on mount and on every size change; the embed resizes its iframe from it. */
    onSizeChange?: (size: PanelSize) => void;
    /** Selector of the element the panel hangs below (usually the nav). No default: the embed has none. */
    anchorSelector?: string;
  }
>(function Concierge(
  { context, onClose, onNavigate, persistState = true, anchorSelector, onSizeChange },
  ref,
) {
  // Read once in the initialiser so the first render has the restored shape.
  const [restored] = useState(() =>
    persistState && typeof window !== 'undefined'
      ? readPanelState(window.sessionStorage)
      : { open: false, size: 'normal' as PanelSize },
  );
  const [open, setOpen] = useState(restored.open);
  const [askToken, setAskToken] = useState(0);
  const chat = useRef<ChatHandle>(null);
  const pendingDraft = useRef('');
  useImperativeHandle(
    ref,
    () => ({
      ask: (text?: string) => {
        setSize('normal');
        // The composer is not mounted yet: park the draft for the effect below.
        // The token re-triggers it when the panel is already open.
        pendingDraft.current = (text ?? '').trim();
        setAskToken((token) => token + 1);
        setOpen(true);
      },
      close: () => setOpen(false),
      minimize: () => setSize('minimized'),
    }),
    [],
  );
  useEffect(() => {
    trackConciergeVisibility(open);
  }, [open]);
  // Reveal the widget, then apply the parked draft once its composer exists.
  useEffect(() => {
    if (!open) return;
    chat.current?.setOpen(true);
    if (!pendingDraft.current) return;
    const draft = pendingDraft.current;
    pendingDraft.current = '';
    // Next tick: a value set during the mounting commit is discarded.
    const timer = window.setTimeout(() => chat.current?.setInput(draft), 0);
    return () => window.clearTimeout(timer);
  }, [open, askToken]);
  // A failing context provider sends the turn ungrounded rather than failing it.
  const turnContext = useCallback(() => {
    try {
      return context?.() ?? {};
    } catch {
      return {};
    }
  }, [context]);
  const [size, setSize] = useState<PanelSize>(restored.size);
  useEffect(() => {
    if (persistState && typeof window !== 'undefined')
      writePanelState(window.sessionStorage, { open, size });
  }, [persistState, open, size]);
  useEffect(() => {
    onSizeChange?.(size);
  }, [onSizeChange, size]);
  const restore = useCallback(() => setSize('normal'), []);
  const minimize = useCallback(() => setSize('minimized'), []);
  // Callbacks must stay stable: JtvChat memoizes its header on them.
  const closePanel = useCallback(() => {
    // Reopen at normal size, not as a collapsed bar.
    setSize('normal');
    setOpen(false);
    onClose?.();
  }, [onClose]);
  const controls = useConciergeWindowControls(size);
  // The collapsed bar restores on click, but not on the release that ends a drag.
  const restoreFromBar = useCallback(() => {
    if (!controls.wasDragged()) setSize('normal');
  }, [controls]);

  // Anchoring stops once the shopper has dragged the panel.
  const anchored = usePanelAnchorTop(anchorSelector, !controls.style);
  return (
    <div
      ref={controls.panelRef}
      className={size === 'minimized' ? 'jtv-concierge jtv-concierge--minimized' : 'jtv-concierge'}
      // A custom property, not `top`: the stylesheet derives both top and height from it.
      style={
        anchored === null
          ? controls.style
          : ({
              ...controls.style,
              '--jtv-concierge-top': `${anchored}px`,
            } as unknown as CSSProperties)
      }
      data-open={open}
      data-size={size}
      hidden={!open}
    >
      {/* Stays mounted while closed so reopening resumes the same conversation. */}
      <JtvChat
        ref={chat}
        context={turnContext}
        size={size}
        onRestore={restore}
        onRestoreFromBar={restoreFromBar}
        onMinimize={minimize}
        onHeaderPointerDown={controls.beginHeaderMove}
        onNavigate={onNavigate}
        onClose={closePanel}
      />
      {size === 'normal' ? (
        <button
          type="button"
          className="jtv-concierge-resize"
          aria-label="Resize the concierge panel"
          onPointerDown={controls.beginResize}
          onKeyDown={controls.handleResizeKeyDown}
        />
      ) : null}
    </div>
  );
});

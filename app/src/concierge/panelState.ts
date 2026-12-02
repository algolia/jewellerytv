/* Persists whether the panel is open and collapsed across reloads (sessionStorage).
 * The widget persists the transcript itself; closing ends the conversation (see JtvChat). */
export type PanelSize = 'normal' | 'minimized';
export type PanelState = { open: boolean; size: PanelSize };

const KEY = 'jtv.concierge.panel';
const CLOSED: PanelState = { open: false, size: 'normal' };

/** Reads the saved panel state. Returns closed/normal on missing, invalid, or denied storage. */
export function readPanelState(storage: Storage | undefined): PanelState {
  try {
    const raw = storage?.getItem(KEY);
    if (!raw) return CLOSED;
    const parsed: unknown = JSON.parse(raw);
    if (typeof parsed !== 'object' || parsed === null) return CLOSED;
    const { open, size } = parsed as Partial<PanelState>;
    return { open: open === true, size: size === 'minimized' ? 'minimized' : 'normal' };
  } catch {
    return CLOSED;
  }
}

/** Saves the panel state; storage errors (private mode, embed partitioning) are ignored. */
export function writePanelState(storage: Storage | undefined, state: PanelState): void {
  try {
    storage?.setItem(KEY, JSON.stringify(state));
  } catch {
    // Ignored: losing the saved shape is harmless.
  }
}

export type LinkIntent =
  { kind: 'ignore' } | { kind: 'external'; href: string } | { kind: 'internal'; path: string };

type ClickLike = {
  defaultPrevented?: boolean;
  button?: number;
  metaKey?: boolean;
  ctrlKey?: boolean;
  shiftKey?: boolean;
  altKey?: boolean;
};

type AnchorLike = { getAttribute(name: string): string | null; host?: string; href?: string };

/** A primary click with no modifiers; the browser already handles the others (new tab/window). */
function isPlainClick(event: ClickLike): boolean {
  if (event.defaultPrevented) return false;
  if (typeof event.button === 'number' && event.button !== 0) return false;
  return !(event.metaKey || event.ctrlKey || event.shiftKey || event.altKey);
}

/**
 * Classifies a click on a link inside the panel: `external` (other host, open
 * in a new tab), `internal` (storefront path for the host's router), or `ignore`.
 * The panel has no router of its own because it also runs standalone in `src/embed`.
 */
export function linkIntent(
  event: ClickLike,
  anchor: AnchorLike | null | undefined,
  currentHost: string,
): LinkIntent {
  if (!isPlainClick(event) || !anchor) return { kind: 'ignore' };
  const raw = anchor.getAttribute('href') ?? '';
  if (!raw) return { kind: 'ignore' };
  if (raw.startsWith('#') || /^(mailto|tel|javascript):/i.test(raw)) return { kind: 'ignore' };
  const absolute = /^https?:/i.test(raw);
  if (absolute && anchor.host && anchor.host !== currentHost) {
    return { kind: 'external', href: anchor.href ?? raw };
  }
  // Same host or relative: keep only path + query for the router.
  const path = absolute
    ? new URL(anchor.href ?? raw).pathname + new URL(anchor.href ?? raw).search
    : raw;
  return { kind: 'internal', path };
}

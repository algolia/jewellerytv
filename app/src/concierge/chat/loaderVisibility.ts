type Part = { type?: string; state?: string; text?: string; input?: unknown };

/** Number of groups the display tool has streamed so far (its input is typed `unknown`). */
function groupsSoFar(part: Part): number {
  const groups = (part.input as { groups?: unknown[] } | undefined)?.groups;
  return Array.isArray(groups) ? groups.length : 0;
}

const DISPLAY_TOOL = 'tool-algolia_grouped_results';

export type LoaderDecision = {
  defaultValue: boolean;
  status?: string;
  message?: { parts?: Part[]; role?: string };
};

/** Whether a part renders something the shopper can see (text or a tool). */
function isVisible(part: Part | undefined): boolean {
  const type = String(part?.type ?? '');
  return type === 'text' || type.startsWith('tool-');
}

/**
 * Loader visibility override for the chat widget. Keeps the turn status up
 * while the stream is open and the last visible part is text, or the display
 * tool before its first group lands.
 */
export function keepLoaderUp({ defaultValue, status, message }: LoaderDecision): boolean {
  if (defaultValue) return true;
  if (status !== 'streaming') return false;
  const parts = (message?.parts ?? []).filter(isVisible);
  const last = parts[parts.length - 1];
  if (!last) return false;
  if (last.type === DISPLAY_TOOL) return groupsSoFar(last) === 0;
  // Text arrives a sentence at a time, so nothing moves between sentences either.
  return last.type === 'text';
}

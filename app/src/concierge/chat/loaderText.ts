export type LoaderPhase = 'submitted' | 'tool' | 'reasoning' | 'thinking';

type Part = { type?: string; state?: string };
export type LoaderContext = {
  phase?: LoaderPhase;
  message?: { parts?: Part[] };
};

const SEARCHING = 'Searching…';
const CHOOSING = 'Choosing pieces…';
const THINKING = 'Thinking…';

/** Name of the latest tool part without output yet, if any. */
function runningTool(message: LoaderContext['message']): string | undefined {
  const parts = message?.parts ?? [];
  for (let index = parts.length - 1; index >= 0; index -= 1) {
    const part = parts[index];
    const type = String(part?.type ?? '');
    if (!type.startsWith('tool-')) continue;
    if (part?.state === 'output-available' || part?.state === 'output-error') continue;
    return type.slice('tool-'.length);
  }
  return undefined;
}

/**
 * Loader label for the current turn, named after the tool in flight: search
 * tools read "Searching…", the display tool "Choosing pieces…", anything else "Thinking…".
 */
export function loaderTextFor(context: LoaderContext | undefined): string {
  const tool = runningTool(context?.message);
  if (tool?.startsWith('algolia_search_index')) return SEARCHING;
  if (tool?.startsWith('algolia_search_for_facet_values')) return SEARCHING;
  if (tool === 'algolia_grouped_results') return CHOOSING;
  return context?.phase === 'tool' ? THINKING : THINKING;
}

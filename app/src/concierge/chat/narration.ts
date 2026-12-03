/* Detects model narration ("I'll search for…") that the shopper should not see.
 * Backstop for what the prompt's ban misses. Text counts as narration only if it
 * is short AND a sentence announces an action, because a false positive hides a reply. */

// "Let me know…" is an invitation, not an announcement.
const ANNOUNCES =
  /^\s*(?:ok(?:ay)?[,!.]?\s+)?(?:now\s+)?(?:i'?ll|i will|i'?m going to|let me(?!\s+know\b)|i need to|i should|first,?\s+i'?ll)\b/i;
const ACTION =
  /\b(search|look|check|find|pull|display|show|run|query|browse|correct|retry|try|start)\w*\b/i;
const MAX_LENGTH = 160;
// A trailing colon signals text introducing a tool call; it only widens the length limit.
const INTRODUCES_WORK = /:\s*$/;
const MAX_LENGTH_WITH_COLON = 240;

// Bare interjections only; anything with a noun is real content.
const FILLER =
  /^\s*(?:ok(?:ay)?|perfect|great|wonderful|excellent|absolutely|sure|nice|lovely|amazing|got it|of course|certainly|alright|good(?: news)?)\s*[!.,…]*\s*$/i;

/** Whether a sentence is an interjection and nothing else. */
export function isFiller(sentence: string | undefined): boolean {
  return Boolean(sentence && FILLER.test(sentence));
}

/** Whether a block of assistant text is the model narrating its own work. */
export function isNarration(text: string | undefined): boolean {
  if (!text) return false;
  const trimmed = text.trim();
  const limit = INTRODUCES_WORK.test(trimmed) ? MAX_LENGTH_WITH_COLON : MAX_LENGTH;
  if (!trimmed || trimmed.length > limit) return false;
  // Any sentence may announce, but the action verb must be in that same sentence.
  return trimmed
    .split(/(?<=[.!?])\s+/)
    .some((sentence) => ANNOUNCES.test(sentence) && ACTION.test(sentence));
}

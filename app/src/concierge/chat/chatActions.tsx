import type { JSX } from 'react';

type MessageAction = {
  title?: string;
  disabled?: boolean;
  icon?: () => JSX.Element;
  // `never` keeps this assignable to the library's action type for any message type.
  onClick?: (message: never) => void;
};

type ChatActionsProps = {
  actions: MessageAction[];
  message: unknown;
};

const DROPPED = new Set(['Regenerate', 'Copy', 'Copy to clipboard']);

/**
 * Assistant message actions without Copy and Regenerate (Arijit, 2026-11-03).
 * Other library actions render as the library does; returns null when none remain.
 */
export function ChatActions({ actions, message }: ChatActionsProps) {
  const visible = actions.filter((action) => !DROPPED.has(action.title ?? ''));
  if (!visible.length) return null;
  return (
    <>
      {visible.map((action, index) => (
        <button
          key={index}
          type="button"
          className="ais-ChatMessage-action"
          aria-label={action.title}
          title={action.title}
          disabled={action.disabled}
          onClick={() => action.onClick?.(message as never)}
        >
          {action.icon ? action.icon() : null}
        </button>
      ))}
    </>
  );
}

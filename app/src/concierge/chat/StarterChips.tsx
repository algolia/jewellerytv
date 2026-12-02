import { Sparkles } from 'lucide-react';

export type StarterChipsProps = {
  sendMessage?: (params: { text: string }) => void;
  status?: string;
};

/** Fixed UI labels (not agent output): two on-air, two product, one service question. */
export const STARTER_QUESTIONS = [
  'What was on air yesterday?',
  // Names a show: revisit if Jewel School ends.
  'What was on Jewel School this week?',
  'Do you have gold hoop earrings?',
  "What's good under $200?",
  // Answered from `help_content`, not the catalogue.
  'How do returns work?',
] as const;

/** The empty-panel state: a heading, a short intro, and starter questions that send on click. */
export function StarterChips({ sendMessage, status }: StarterChipsProps) {
  const busy = status === 'submitted' || status === 'streaming';
  return (
    <div className="jtv-chat-starters">
      <h2 className="jtv-chat-starters-title">What can we help you find?</h2>
      <p className="jtv-chat-starters-lead">
        <Sparkles className="jtv-chat-starters-mark" size={18} aria-hidden="true" />
        <span>
          Meet <strong>Ask JTV</strong>, your personal jewelry shopper. Tell us what you&rsquo;re
          looking for, or tap a suggestion below, and we&rsquo;ll help you find something
          you&rsquo;ll love.
        </span>
      </p>
      <ul className="jtv-chat-starters-list">
        {STARTER_QUESTIONS.map((label) => (
          <li key={label}>
            <button
              type="button"
              className="jtv-chat-starter"
              disabled={busy || !sendMessage}
              onClick={() => sendMessage?.({ text: label })}
            >
              {label}
            </button>
          </li>
        ))}
      </ul>
    </div>
  );
}

export default StarterChips;

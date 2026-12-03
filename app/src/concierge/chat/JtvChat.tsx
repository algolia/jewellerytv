import { forwardRef, useCallback, useMemo, useState } from 'react';
import type { ComponentProps, MouseEvent, PointerEvent as ReactPointerEvent } from 'react';
import { ChevronDown, ChevronUp, Plus, X } from 'lucide-react';
import { liteClient } from 'algoliasearch/lite';
import { Chat, ChatInlineLayout, InstantSearch } from 'react-instantsearch';
import type { ChatHandle } from 'react-instantsearch';
import { Chat as ChatInstance } from 'instantsearch.js/es/lib/chat';
import type { UIMessage } from 'instantsearch.js/es/lib/chat';
import { DefaultChatTransport } from 'instantsearch.js/es/lib/ai-lite';
import { ChatActions } from './chatActions';
import { ChatLoader } from './chatLoader';
import { linkIntent } from './linkTarget';
import type { PanelSize } from '../panelState';
import { ProductCard, type JtvHit } from './ProductCard';
import { StarterChips } from './StarterChips';
import { loaderTextFor } from './loaderText';
import './jtv-chat.css';

const INDEX_NAME = 'prod_catalog';

// One row so the textarea grows only when text wraps (the widget defaults to 2).
// Cast: the library's `promptProps` type drops textarea attributes it forwards at runtime.
const PROMPT_PROPS = { rows: 1 } as ComponentProps<typeof Chat>['promptProps'];

// The widget's transcript key. It has no public handle, so ending a session removes it by name.
const CHAT_CACHE_KEY = 'instantsearch-chat-initial-messages';

/** Reads the public Algolia credentials and agent ID; throws at mount if any is missing. */
function readConfig() {
  const appId = import.meta.env.VITE_ALGOLIA_APP_ID;
  const apiKey = import.meta.env.VITE_ALGOLIA_SEARCH_API_KEY;
  const agentId = import.meta.env.VITE_JTV_AGENT_ID;
  const missing = [
    appId ? '' : 'VITE_ALGOLIA_APP_ID',
    apiKey ? '' : 'VITE_ALGOLIA_SEARCH_API_KEY',
    agentId ? '' : 'VITE_JTV_AGENT_ID',
  ].filter(Boolean);
  if (missing.length) {
    throw new Error(
      `JtvChat is missing required environment variables: ${missing.join(', ')}. ` +
        'Set them in app/.env.local and restart the dev server.',
    );
  }
  return { appId, apiKey, agentId };
}

type HeaderProps = {
  onClose: () => void;
  onClear?: () => void;
  canClear?: boolean;
  /** Drags the panel: the shell's window controls, attached to the header. */
  onHeaderPointerDown?: (event: ReactPointerEvent<HTMLDivElement>) => void;
};

/**
 * Builds the panel header. It renders inside the widget so it receives the
 * widget's `onClear`, which "New search" needs.
 */
function createHeader(
  onPanelClose?: () => void,
  size: PanelSize = 'normal',
  onRestore?: () => void,
  onRestoreFromBar?: () => void,
  onMinimize?: () => void,
  onHeaderPointerDown?: (event: ReactPointerEvent<HTMLDivElement>) => void,
  onEndSession?: () => void,
) {
  const minimized = size === 'minimized';
  return function JtvChatHeader({ onClose, onClear, canClear }: HeaderProps) {
    return (
      <div
        className="jtv-concierge-header"
        onPointerDown={onHeaderPointerDown}
        // A click on the collapsed bar restores it; the chevron is the keyboard path.
        onClick={minimized ? onRestoreFromBar : undefined}
      >
        <h2 className="jtv-concierge-header-title">
          Ask JTV
          <img src="/assets/jtv-star-light.png" alt="" width={14} height={14} />
        </h2>
        {/* Hidden when collapsed: a disabled button there swallows taps meant for the bar. */}
        {minimized ? null : (
          <button
            type="button"
            className="jtv-concierge-new-search"
            disabled={!canClear}
            onClick={() => {
              onClear?.();
              onEndSession?.();
            }}
          >
            <Plus size={14} aria-hidden="true" />
            New search
          </button>
        )}
        <div className="jtv-concierge-header-actions">
          <button
            type="button"
            className="jtv-concierge-header-button"
            aria-label={minimized ? 'Restore the panel' : 'Minimize the panel to its title bar'}
            title={minimized ? 'Restore' : 'Minimize'}
            onClick={minimized ? onRestore : onMinimize}
          >
            {minimized ? (
              <ChevronUp size={18} aria-hidden="true" />
            ) : (
              <ChevronDown size={18} aria-hidden="true" />
            )}
          </button>
          <button
            type="button"
            className="jtv-concierge-header-button jtv-concierge-close"
            aria-label="Close the jewelry concierge"
            title="Close"
            // Hides the panel but keeps the conversation; only "New search" ends it.
            onClick={() => {
              onClose();
              onPanelClose?.();
            }}
          >
            <X size={18} aria-hidden="true" />
          </button>
        </div>
      </div>
    );
  };
}

export type JtvChatProps = {
  /** Ambient page facts attached to the user turn (Agent Studio grounding). */
  context?: Record<string, string> | (() => Record<string, string>);
  /** Lets the header's close control dismiss the panel shell around it. */
  onClose?: () => void;
  /** Whether the shell is the docked card or collapsed to its title bar. */
  size?: PanelSize;
  /** Opens a collapsed panel back up. */
  onRestore?: () => void;
  /** Same as `onRestore`, from a click on the bar; must ignore the release at the end of a drag. */
  onRestoreFromBar?: () => void;
  /** Collapses the panel to its title bar. */
  onMinimize?: () => void;
  /** Drags the panel from the header (shell window controls). */
  onHeaderPointerDown?: (event: ReactPointerEvent<HTMLDivElement>) => void;
  /** Client-side navigation for storefront links, so the conversation survives opening a product. */
  onNavigate?: (path: string) => void;
};

/**
 * The Concierge chat panel: Algolia's Chat widget wired to the Agent Studio
 * agent. The ref exposes the widget's `ChatHandle` (`setOpen`, `setInput`,
 * `sendMessage`).
 */
export const JtvChat = forwardRef<ChatHandle, JtvChatProps>(function JtvChat(
  {
    context,
    onClose,
    size,
    onRestore,
    onRestoreFromBar,
    onMinimize,
    onHeaderPointerDown,
    onNavigate,
  },
  ref,
) {
  const { appId, apiKey, agentId } = useMemo(readConfig, []);

  // Bumping the session creates a new chat instance, i.e. a new conversation.
  const [session, setSession] = useState(0);

  const chat = useMemo(
    () =>
      new ChatInstance<UIMessage>({
        transport: new DefaultChatTransport({
          api: `https://${appId}.algolia.net/agent-studio/1/agents/${agentId}/completions?compatibilityMode=ai-sdk-5&cache=true`,
          headers: {
            'x-algolia-application-id': appId,
            'x-algolia-api-key': apiKey,
          },
        }),
      }),
    // `session` is a cache key the instance never reads; bumping it is the reset.
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [appId, apiKey, agentId, session],
  );

  /** Ends the conversation: clears the stored transcript (or the new instance restores it), then bumps the session. */
  const endSession = useCallback(() => {
    try {
      window.sessionStorage.removeItem(CHAT_CACHE_KEY);
    } catch {
      // Storage can be denied; closing must not throw.
    }
    setSession((current) => current + 1);
  }, []);

  const searchClient = useMemo(() => liteClient(appId, apiKey), [appId, apiKey]);

  /**
   * Delegated link handler for rendered replies (the library's markdown has no
   * anchor hook). External links open in a new tab; storefront links use
   * `onNavigate` so the conversation is not lost to a page load.
   */
  const followLink = useCallback(
    (event: MouseEvent<HTMLDivElement>) => {
      const anchor = (event.target as HTMLElement | null)?.closest?.('a[href]');
      const intent = linkIntent(
        event,
        anchor instanceof HTMLAnchorElement ? anchor : null,
        window.location.host,
      );
      if (intent.kind === 'external') {
        event.preventDefault();
        window.open(intent.href, '_blank', 'noopener,noreferrer');
        return;
      }
      if (intent.kind === 'internal' && onNavigate) {
        event.preventDefault();
        onNavigate(intent.path);
      }
    },
    [onNavigate],
  );

  return (
    <InstantSearch indexName={INDEX_NAME} searchClient={searchClient} insights={false}>
      <div className="jtv-chat-panel" onClick={followLink}>
        <Chat<JtvHit>
          ref={ref}
          chat={chat}
          context={context}
          itemComponent={ProductCard}
          actionsComponent={ChatActions}
          // Inline text loader under the question (Arijit, 2026-11-05).
          loaderComponent={ChatLoader}
          loaderPosition="message-inline"
          // Reasoning stays hidden: it streams then auto-collapses, which reads as a glitch.
          showReasoning={false}
          promptProps={PROMPT_PROPS}
          layoutComponent={ChatInlineLayout}
          emptyComponent={StarterChips}
          // Returns a component type: list every dependency, or the header remounts.
          headerComponent={useMemo(
            () =>
              createHeader(
                onClose,
                size,
                onRestore,
                onRestoreFromBar,
                onMinimize,
                onHeaderPointerDown,
                endSession,
              ),
            [
              onClose,
              size,
              onRestore,
              onRestoreFromBar,
              onMinimize,
              onHeaderPointerDown,
              endSession,
            ],
          )}
          requiresSearch={false}
          translations={{
            prompt: {
              textareaPlaceholder: 'Ask JTV',
              disclaimer: 'AI can make mistakes. Review responses.',
            },
            messages: { loaderText: loaderTextFor },
          }}
        />
      </div>
    </InstantSearch>
  );
});

export default JtvChat;

import { useEffect, useRef } from 'react';
import type { MouseEvent as ReactMouseEvent } from 'react';
import { createRoot } from 'react-dom/client';
import { Concierge, type ConciergeHandle } from '../concierge/Concierge';
// Same widget stylesheet `src/main.tsx` loads for the demo app.
import 'instantsearch.css/components/chat.css';
import '../website/styles.css';

const MESSAGE_SOURCE = 'jtv-concierge';
const ASK_TEXT_LIMIT = 2000;
const PRODUCT_ID_PATTERN = /^[A-Za-z0-9_.-]{1,64}$/;

type HostMessage = { source?: string; type?: string; text?: string };

/**
 * The embed iframe app: the Concierge alone, driven by the host over postMessage.
 * The first host message pins the host origin; later messages must match it.
 * Host input is never executed as code.
 */
function Frame() {
  const handle = useRef<ConciergeHandle>(null);
  const hostOrigin = useRef<string | null>(null);

  const post = (message: Record<string, unknown>, targetOrigin: string) => {
    try {
      window.parent.postMessage({ source: MESSAGE_SOURCE, ...message }, targetOrigin);
    } catch {
      // A closed or unusable parent must never break the panel.
    }
  };

  useEffect(() => {
    const onMessage = (event: MessageEvent) => {
      if (event.source !== window.parent) return;
      const data = event.data as HostMessage | null;
      if (!data || data.source !== MESSAGE_SOURCE) return;
      if (hostOrigin.current === null) hostOrigin.current = event.origin;
      if (event.origin !== hostOrigin.current) return;
      if (data.type === 'ask') {
        const text = String(data.text ?? '').slice(0, ASK_TEXT_LIMIT);
        handle.current?.ask(text);
      } else if (data.type === 'open') {
        handle.current?.ask('');
      } else if (data.type === 'close') {
        handle.current?.close();
      }
      // Unknown message types are ignored.
    };
    window.addEventListener('message', onMessage);
    // The only '*' post: an inert readiness ping before the host origin is known.
    window.parent.postMessage({ source: MESSAGE_SOURCE, type: 'ready' }, '*');
    return () => window.removeEventListener('message', onMessage);
  }, []);

  const onProductClick = (event: ReactMouseEvent) => {
    if (event.defaultPrevented || event.button !== 0 || event.metaKey || event.ctrlKey) return;
    const anchor = (event.target as HTMLElement | null)?.closest('a');
    if (!anchor) return;
    const url = new URL(anchor.href, window.location.href);
    if (url.origin !== window.location.origin) return; /* external links open in-frame */
    event.preventDefault();
    if (!url.pathname.startsWith('/product/')) return; /* keep the panel, drop the rest */
    const productId = decodeURIComponent(url.pathname.split('/').pop() ?? '');
    if (!PRODUCT_ID_PATTERN.test(productId)) return;
    post({ type: 'product-click', productId }, hostOrigin.current ?? '*');
  };

  return (
    <div onClickCapture={onProductClick}>
      <Concierge
        ref={handle}
        context={() => ({ route: 'embed' })}
        onClose={() => post({ type: 'closed' }, hostOrigin.current ?? '*')}
        // Tell the host the measured height so it can shrink the iframe when collapsed.
        onSizeChange={(size) => {
          requestAnimationFrame(() => {
            const panel = document.querySelector('.jtv-concierge');
            post(
              {
                type: 'resize',
                minimized: size === 'minimized',
                height: Math.ceil(panel?.getBoundingClientRect().height ?? 0),
              },
              hostOrigin.current ?? '*',
            );
          });
        }}
        // Shares an origin with the storefront, so state is not persisted.
        persistState={false}
      />
    </div>
  );
}

createRoot(document.getElementById('root')!).render(<Frame />);

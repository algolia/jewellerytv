/*
 * Ask JTV embed loader. One script tag on the host page:
 *   <script src="https://<concierge-host>/concierge/loader.js"
 *           data-jtv-target="#siteSearchForm"
 *           data-jtv-pdp-template="https://www.jtv.com/product/{id}"
 *           defer></script>
 *
 * Adds an "Ask JTV" chip, lazily creates the panel iframe, and talks to it over
 * postMessage with explicit origins. Never throws into the host page.
 */

type LoaderConfig = {
  target: string | null;
  pdpTemplate: string;
  panelUrl: string;
  origin: string;
};

type PanelMessage = {
  source?: string;
  type?: string;
  productId?: string;
  text?: string;
  minimized?: boolean;
  height?: number;
};

const MESSAGE_SOURCE = 'jtv-concierge';
// Four-point sparkle, matching the panel's star mark.
const STAR_SVG =
  '<svg viewBox="0 0 24 24" aria-hidden="true" focusable="false"><path fill="currentColor" d="M12 0c.9 6.5 5.5 11.1 12 12-6.5.9-11.1 5.5-12 12-.9-6.5-5.5-11.1-12-12C6.5 11.1 11.1 6.5 12 0Z"/></svg>';
const PRODUCT_ID_PATTERN = /^[A-Za-z0-9_.-]{1,64}$/;

/** Reads the loader's `data-jtv-*` attributes from its own script tag. */
function readConfig(): LoaderConfig | null {
  try {
    const script =
      (document.currentScript as HTMLScriptElement | null) ??
      (document.querySelector('script[src*="loader.js"]') as HTMLScriptElement | null);
    if (!script) return null;
    return {
      target: script.dataset.jtvTarget ?? null,
      pdpTemplate: script.dataset.jtvPdpTemplate ?? '',
      panelUrl: script.dataset.jtvPanelUrl ?? '/frame.html',
      origin: new URL(script.src, location.href).origin,
    };
  } catch {
    return null;
  }
}

function injectStyle(): void {
  const style = document.createElement('style');
  style.textContent = [
    '.jtv-ask-chip{display:inline-flex;align-items:center;gap:6px;background:#0076a9;border:0;',
    'border-radius:30px;color:#fff;font:700 14px/1 Lato,Arial,sans-serif;min-height:32px;',
    'padding:0 12px 0 14px;margin:0 6px 0 4px;cursor:pointer;white-space:nowrap}',
    '.jtv-ask-chip:hover{background:#005b82}',
    '.jtv-ask-chip svg{width:14px;height:14px;flex-shrink:0}',
    '.jtv-ask-chip--floating{position:fixed;left:0;top:45%;z-index:2147483000;border-radius:0 18px 18px 0;',
    'min-height:38px;padding:0 14px 0 10px}',
    // The iframe is the floating card. Explicit height: an iframe's `height:auto` is 150px.
    '.jtv-embed-frame{position:fixed;top:24px;right:24px;z-index:2147483000;',
    'width:min(504px,calc(100% - 32px));height:min(804px,calc(100dvh - 48px));',
    'border:0;border-radius:12px;box-shadow:0 12px 40px rgba(9,9,11,.22);background:#fff}',
    // Full screen on phones.
    '@media(max-width:640px){.jtv-embed-frame{inset:0;width:100%;height:100dvh;border-radius:0}}',
  ].join('');
  document.head.appendChild(style);
}

/** Creates the "Ask JTV" button; on click it opens the panel with the host search input's text. */
function buildChip(onOpen: (text: string) => void, floating: boolean): HTMLButtonElement {
  const chip = document.createElement('button');
  chip.type = 'button';
  chip.className = floating ? 'jtv-ask-chip jtv-ask-chip--floating' : 'jtv-ask-chip';
  chip.textContent = 'Ask JTV';
  chip.insertAdjacentHTML('beforeend', STAR_SVG);
  chip.setAttribute('aria-label', 'Ask JTV, the jewelry concierge');
  chip.addEventListener('click', () => {
    const input = document.querySelector(
      '.jtv-ask-chip-anchor input[type="search"], .jtv-ask-chip-anchor input[type="text"]',
    );
    onOpen(input instanceof HTMLInputElement ? input.value : '');
  });
  return chip;
}

/** Installs the chip, the message bridge, and `window.JTVConcierge` ({ ask, open, close }). */
function setup(): void {
  const existing = (window as { JTVConcierge?: unknown }).JTVConcierge;
  if (existing) return; // duplicate script tags are a no-op
  const config = readConfig();
  if (!config) return;
  injectStyle();

  let frame: HTMLIFrameElement | null = null;
  let ready = false;
  const pending: PanelMessage[] = [];

  const ensureFrame = (): HTMLIFrameElement => {
    if (frame) return frame;
    frame = document.createElement('iframe');
    frame.className = 'jtv-embed-frame';
    frame.title = 'Ask JTV';
    frame.loading = 'lazy';
    frame.src = new URL(config.panelUrl, config.origin).href;
    frame.style.display = 'none';
    document.body.appendChild(frame);
    return frame;
  };

  const post = (message: PanelMessage): void => {
    const target = ensureFrame();
    if (!ready) {
      pending.push(message);
      return;
    }
    try {
      target.contentWindow?.postMessage({ source: MESSAGE_SOURCE, ...message }, config.origin);
    } catch {
      // The panel being gone must never break the host page.
    }
  };

  window.addEventListener('message', (event: MessageEvent) => {
    if (event.origin !== config.origin) return;
    if (!frame || event.source !== frame.contentWindow) return;
    const data = event.data as PanelMessage | null;
    if (!data || data.source !== MESSAGE_SOURCE) return;
    if (data.type === 'ready') {
      ready = true;
      while (pending.length) post(pending.shift() as PanelMessage);
      return;
    }
    if (data.type === 'resize') {
      // Collapsed: shrink the frame to the bar so the host page is usable; otherwise use the CSS height.
      if (!frame) return;
      const height = Number(data.height);
      if (data.minimized && Number.isFinite(height) && height > 0 && height < 400) {
        frame.style.height = `${Math.round(height)}px`;
        frame.style.bottom = 'auto';
      } else {
        frame.style.height = '';
        frame.style.bottom = '';
      }
      return;
    }
    if (data.type === 'product-click') {
      const productId = String(data.productId ?? '');
      if (!PRODUCT_ID_PATTERN.test(productId)) return;
      const url = config.pdpTemplate
        ? config.pdpTemplate.replace('{id}', encodeURIComponent(productId))
        : '';
      try {
        window.dispatchEvent(
          new CustomEvent('jtv:product-click', { detail: { productId, url: url || null } }),
        );
      } catch {
        // Analytics must never block navigation.
      }
      if (url) location.href = url; // navigation is the loader's job, not the panel's
    }
  });

  const open = (text: string) => {
    const target = ensureFrame();
    target.style.display = '';
    try {
      window.dispatchEvent(new CustomEvent('jtv:concierge:open'));
    } catch {
      // Ignore hosts with locked-down event handling.
    }
    post(text.trim() ? { type: 'ask', text: String(text).slice(0, 2000) } : { type: 'open' });
  };
  const close = () => post({ type: 'close' });

  let anchor: HTMLElement | null = null;
  if (config.target) {
    try {
      anchor = document.querySelector(config.target);
    } catch {
      anchor = null; // an invalid selector must not break the host page
    }
  }
  if (anchor) {
    anchor.classList.add('jtv-ask-chip-anchor');
    anchor.appendChild(buildChip(open, false));
  } else {
    document.body.appendChild(buildChip(open, true));
  }

  (window as { JTVConcierge?: object }).JTVConcierge = { ask: (text?: string) => open(text ?? ''), open: () => open(''), close };
}

try {
  setup();
} catch (error) {
  // Log, but never break the host page.
  console.warn('Ask JTV loader could not start', error);
}

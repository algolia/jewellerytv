import { loaderTextFor, type LoaderContext } from './loaderText';

type ChatLoaderProps = {
  context?: LoaderContext;
  translations?: { loaderText?: string };
  inline?: boolean;
};

/** Inline turn status under the shopper's question: pulsing dots plus the phase label. */
export function ChatLoader({ translations, context }: ChatLoaderProps) {
  const label = translations?.loaderText || loaderTextFor(context);
  return (
    <p className="jtv-chat-loader" role="status">
      <span className="jtv-chat-loader-dots" aria-hidden="true">
        <i />
        <i />
        <i />
      </span>
      {label}
    </p>
  );
}

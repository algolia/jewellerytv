import { DefaultChatTransport } from 'instantsearch.js/es/lib/ai-lite';
import type { UIMessage } from 'instantsearch.js/es/lib/chat';
import { isFiller, isNarration } from './narration';

/** A sentence and its trailing space, which is how the text is re-joined. */
const SENTENCE = /[^.!?]+[.!?]+\s*/;

type Chunk = { type?: string; id?: string; delta?: string } & Record<string, unknown>;

type Pending = {
  /** Held until the first surviving sentence, so a fully narrated block never opens. */
  start: Chunk | null;
  /** Text not yet ending on a sentence boundary. */
  buffer: string;
  /** Interjections waiting for a real sentence; dropped if none follows. */
  filler: string;
  opened: boolean;
};

/**
 * Removes narration from a chat chunk stream before it renders. Text is held
 * per block and judged one complete sentence at a time; non-text chunks pass
 * through untouched.
 */
export function filterNarration(stream: ReadableStream<Chunk>): ReadableStream<Chunk> {
  const pending = new Map<string, Pending>();

  /** Emits one sentence, opening the block first if needed. Narration is dropped. */
  function emit(
    id: string,
    held: Pending,
    sentence: string,
    controller: TransformStreamDefaultController<Chunk>,
  ) {
    if (!sentence.trim() || isNarration(sentence)) return;
    if (isFiller(sentence)) {
      held.filler += sentence;
      return;
    }
    if (!held.opened) {
      if (held.start) controller.enqueue(held.start);
      held.opened = true;
    }
    const text = held.filler + sentence;
    held.filler = '';
    controller.enqueue({ type: 'text-delta', id, delta: text });
  }

  /** Drains every complete sentence out of the buffer, leaving the tail. */
  function drain(id: string, held: Pending, controller: TransformStreamDefaultController<Chunk>) {
    for (;;) {
      const match = SENTENCE.exec(held.buffer);
      if (!match || match.index !== 0) break;
      held.buffer = held.buffer.slice(match[0].length);
      emit(id, held, match[0], controller);
    }
  }

  /** Ends a block: judges the unpunctuated tail, then emits `end` if the block opened. */
  function close(id: string, controller: TransformStreamDefaultController<Chunk>, end?: Chunk) {
    const held = pending.get(id);
    if (!held) return;
    pending.delete(id);
    drain(id, held, controller);
    if (held.buffer) emit(id, held, held.buffer, controller);
    if (held.opened && end) controller.enqueue(end);
  }

  return stream.pipeThrough(
    new TransformStream<Chunk, Chunk>({
      transform(chunk, controller) {
        const id = typeof chunk?.id === 'string' ? chunk.id : undefined;

        if (chunk?.type === 'text-start' && id) {
          pending.set(id, { start: chunk, buffer: '', filler: '', opened: false });
          return;
        }

        if (chunk?.type === 'text-delta' && id) {
          const held = pending.get(id);
          // A delta with no start: nothing to judge against, so pass it through.
          if (!held) {
            controller.enqueue(chunk);
            return;
          }
          held.buffer += chunk.delta ?? '';
          drain(id, held, controller);
          return;
        }

        if (chunk?.type === 'text-end' && id) {
          close(id, controller, chunk);
          return;
        }

        controller.enqueue(chunk);
      },
      // A stream ending mid-block must not swallow held text.
      flush(controller) {
        for (const id of [...pending.keys()]) close(id, controller);
      },
    }),
  );
}

/**
 * `DefaultChatTransport` with `filterNarration` applied to the response stream.
 * The casts bridge the library's wide chunk union; only `type`, `id` and `delta` are read.
 */
export class NarrationFilteringTransport<
  TMessage extends UIMessage,
> extends DefaultChatTransport<TMessage> {
  async sendMessages(
    ...args: Parameters<DefaultChatTransport<TMessage>['sendMessages']>
  ): ReturnType<DefaultChatTransport<TMessage>['sendMessages']> {
    const stream = await super.sendMessages(...args);
    return filterNarration(stream as unknown as ReadableStream<Chunk>) as unknown as Awaited<
      ReturnType<DefaultChatTransport<TMessage>['sendMessages']>
    >;
  }
}

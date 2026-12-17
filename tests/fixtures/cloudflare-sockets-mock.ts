import { vi } from 'vitest';

export interface MockSocketController {
  socket: Socket;
  writtenChunks: Uint8Array[];
  pushIncoming(chunk: Uint8Array): void;
  closeIncoming(): void;
  isClosed(): boolean;
}

export function createMockSocket(options?: {
  initialIncoming?: Uint8Array[];
  failOpened?: Error;
}): MockSocketController {
  const writtenChunks: Uint8Array[] = [];
  let closed = false;
  let streamController: ReadableStreamDefaultController<Uint8Array> | null = null;
  let resolveClosed!: () => void;
  const closedPromise = new Promise<void>((resolve) => {
    resolveClosed = resolve;
  });

  const readable = new ReadableStream<Uint8Array>({
    start(controller) {
      streamController = controller;
      if (options?.initialIncoming) {
        for (const chunk of options.initialIncoming) {
          controller.enqueue(chunk);
        }
      }
    },
  });

  const writable = new WritableStream<Uint8Array>({
    write(chunk) {
      writtenChunks.push(new Uint8Array(chunk));
    },
  });

  const opened = options?.failOpened
    ? Promise.reject(options.failOpened)
    : Promise.resolve({
        remoteAddress: '127.0.0.1:443',
        localAddress: '127.0.0.1:54321',
      });

  // Prevent unhandled rejection noise if caller doesn't immediately await opened
  opened.catch(() => {});

  const socket = {
    readable,
    writable,
    opened,
    closed: closedPromise,
    async close() {
      if (!closed) {
        closed = true;
        try {
          streamController?.close();
        } catch {
          // already closed
        }
        resolveClosed();
      }
    },
    startTls() {
      return socket;
    },
  } as unknown as Socket;

  return {
    socket,
    writtenChunks,
    pushIncoming(chunk: Uint8Array) {
      streamController?.enqueue(new Uint8Array(chunk));
    },
    closeIncoming() {
      try {
        streamController?.close();
      } catch {
        // already closed
      }
    },
    isClosed() {
      return closed;
    },
  };
}

export const connect = vi.fn((_address: { hostname: string; port: number }): Socket => {
  return createMockSocket().socket;
});

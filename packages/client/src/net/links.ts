import { SnapshotDecoder } from '@starbuds/shared';
import type { ClientMessage, ServerMessage } from '@starbuds/shared';

/** A connection to a Room, wherever it runs. */
export interface Link {
  send(message: ClientMessage): void;
  /** On behalf of the second player at this computer; null gives up their seat. Solo rooms only. */
  sendGuest?(message: ClientMessage | null): void;
  /** `leave` gives the seat up; otherwise it is kept for a reconnect. */
  close(leave: boolean): void;
}

export interface LinkEvents {
  open(): void;
  message(message: ServerMessage): void;
  guest?(message: ServerMessage): void;
  /** Bytes on the wire, for the stats overlay. */
  traffic(bytes: number): void;
  /** Never called after `close()`. */
  lost(): void;
}

export function openWorker(events: LinkEvents): Link {
  const worker = new Worker(new URL('./soloWorker.ts', import.meta.url), { type: 'module', name: 'starbuds-solo' });
  let closed = false;
  worker.onmessage = (e: MessageEvent<ServerMessage | { couch: ServerMessage }>) => {
    if (closed) return;
    if ('couch' in e.data) events.guest?.(e.data.couch);
    else events.message(e.data);
  };
  worker.onerror = (e) => {
    console.error('[solo]', e.message);
    if (!closed) events.lost();
  };
  // Messages posted before the worker has loaded are queued by the browser.
  queueMicrotask(() => {
    if (!closed) events.open();
  });
  return {
    send: (message) => worker.postMessage(message),
    sendGuest: (message) => worker.postMessage({ couch: message }),
    close: () => {
      closed = true;
      worker.terminate();
    }
  };
}

export function openSocket(url: string, events: LinkEvents): Link {
  const ws = new WebSocket(url);
  ws.binaryType = 'arraybuffer';
  const decoder = new SnapshotDecoder();
  let closed = false;
  const lost = (): void => {
    if (closed) return;
    closed = true;
    events.lost();
  };
  ws.onopen = () => {
    if (!closed) events.open();
  };
  ws.onmessage = (e: MessageEvent<string | ArrayBuffer>) => {
    if (closed) return;
    if (typeof e.data === 'string') {
      events.traffic(e.data.length);
      events.message(JSON.parse(e.data) as ServerMessage);
      return;
    }
    events.traffic(e.data.byteLength);
    try {
      const snapshot = decoder.decode(new Uint8Array(e.data));
      if (snapshot) events.message({ type: 'snapshot', snapshot });
    } catch (error) {
      if (!(error instanceof RangeError)) throw error;
      console.warn('[net] dropped a bad snapshot', error.message);
    }
  };
  ws.onclose = lost;
  ws.onerror = lost;
  return {
    send: (message) => {
      if (ws.readyState === WebSocket.OPEN) ws.send(JSON.stringify(message));
    },
    close: (leave) => {
      closed = true;
      if (leave) ws.close(1000, 'leave');
      else ws.close(4999, 'retry');
    }
  };
}

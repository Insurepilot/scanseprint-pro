import { EventEmitter } from 'events';
import { SSEEventPayload } from './types';

declare global {
  // eslint-disable-next-line no-var
  var __printpayEmitter: EventEmitter | undefined;
}

function getEmitter(): EventEmitter {
  if (!globalThis.__printpayEmitter) {
    const emitter = new EventEmitter();
    emitter.setMaxListeners(200);
    globalThis.__printpayEmitter = emitter;
  }
  return globalThis.__printpayEmitter;
}

export function broadcastEvent(event: Omit<SSEEventPayload, 'timestamp'>) {
  const payload: SSEEventPayload = {
    ...event,
    timestamp: new Date().toISOString(),
  };
  getEmitter().emit('sse', payload);
}

export function subscribeEvents(listener: (event: SSEEventPayload) => void) {
  const emitter = getEmitter();
  emitter.on('sse', listener);
  return () => {
    emitter.off('sse', listener);
  };
}

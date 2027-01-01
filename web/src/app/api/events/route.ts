import { subscribeEvents } from '@/lib/events';
import { verifyAgentToken } from '@/lib/store';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

export async function GET(req: Request) {
  const url = new URL(req.url);
  const agentToken = url.searchParams.get('agentToken');
  if (agentToken && !verifyAgentToken(agentToken)) {
    return new Response('Unauthorized', { status: 401 });
  }

  const encoder = new TextEncoder();
  let cleanup: (() => void) | null = null;

  const stream = new ReadableStream({
    start(controller) {
      const send = (payload: unknown) => {
        try {
          controller.enqueue(
            encoder.encode(`data: ${JSON.stringify(payload)}\n\n`)
          );
        } catch {
          // Stream closed
        }
      };

      send({ type: 'ping', timestamp: new Date().toISOString() });

      const unsub = subscribeEvents((evt) => send(evt));
      const heartbeat = setInterval(() => {
        send({ type: 'ping', timestamp: new Date().toISOString() });
      }, 20000);

      cleanup = () => {
        clearInterval(heartbeat);
        unsub();
      };

      req.signal.addEventListener('abort', () => {
        if (cleanup) cleanup();
        try {
          controller.close();
        } catch {
          // Already closed
        }
      });
    },
    cancel() {
      if (cleanup) cleanup();
    },
  });

  return new Response(stream, {
    headers: {
      'Content-Type': 'text/event-stream',
      'Cache-Control': 'no-cache, no-transform',
      Connection: 'keep-alive',
    },
  });
}

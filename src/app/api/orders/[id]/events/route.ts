import type { NextRequest } from 'next/server';
import { getRequestUser } from '@/lib/auth/session';
import { trackOrder } from '@/lib/commerce/orders';
import { getDb } from '@/lib/db';
import { CommerceError } from '@/lib/commerce/errors';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

const TERMINAL = new Set(['DELIVERED', 'CANCELLED']);

/**
 * Server-Sent Events stream for live order tracking. The simulator derives
 * status from time on each read, so polling the database here is enough.
 */
export async function GET(req: NextRequest, ctx: { params: Promise<{ id: string }> }) {
  const user = await getRequestUser(req);
  if (!user) return new Response('Unauthorized', { status: 401 });
  const { id } = await ctx.params;
  const db = await getDb();

  const encoder = new TextEncoder();
  let timer: ReturnType<typeof setInterval> | null = null;

  const stream = new ReadableStream<Uint8Array>({
    async start(controller) {
      let closed = false;
      const send = (event: string, data: unknown) => {
        if (closed) return;
        try {
          controller.enqueue(encoder.encode(`event: ${event}\ndata: ${JSON.stringify(data)}\n\n`));
        } catch {
          closed = true;
        }
      };
      const stop = () => {
        if (timer) clearInterval(timer);
        timer = null;
        req.signal.removeEventListener('abort', stop);
        if (!closed) {
          closed = true;
          try {
            controller.close();
          } catch {
            /* already closed */
          }
        }
      };
      req.signal.addEventListener('abort', stop);

      try {
        const first = await trackOrder(db, user, id);
        send('status', first);
        if (TERMINAL.has(first.status)) {
          send('done', { status: first.status });
          stop();
          return;
        }
      } catch (err) {
        const message = err instanceof CommerceError ? err.message : 'Could not load this order.';
        const code = err instanceof CommerceError ? err.code : 'INTERNAL_ERROR';
        send('failed', { code, message });
        stop();
        return;
      }

      if (closed) return;
      timer = setInterval(async () => {
        try {
          const view = await trackOrder(db, user, id);
          send('status', view);
          if (TERMINAL.has(view.status)) {
            send('done', { status: view.status });
            stop();
          }
        } catch {
          stop();
        }
      }, 3000);
    },
    cancel() {
      if (timer) clearInterval(timer);
      timer = null;
    },
  });

  return new Response(stream, {
    headers: {
      'Content-Type': 'text/event-stream; charset=utf-8',
      'Cache-Control': 'no-cache, no-transform',
      Connection: 'keep-alive',
      'X-Accel-Buffering': 'no',
    },
  });
}

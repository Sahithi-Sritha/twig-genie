'use client';

/* eslint-disable @typescript-eslint/no-explicit-any */
export type ToolInfo = {
  key: string;
  name: string;
  state?: string;
  input?: Record<string, any>;
  output?: Record<string, any>;
};

/** Reads both dynamic-tool parts and typed tool-<name> parts from AI SDK messages. */
export function toolPartInfo(part: unknown, key: string): ToolInfo | null {
  const p = part as Record<string, any>;
  if (!p || typeof p !== 'object') return null;
  if (p.type === 'dynamic-tool') {
    return { key, name: String(p.toolName ?? 'tool'), state: p.state, input: p.input, output: p.output };
  }
  if (typeof p.type === 'string' && p.type.startsWith('tool-')) {
    return { key, name: p.type.slice(5), state: p.state, input: p.input, output: p.output };
  }
  return null;
}

export function isTextPart(part: unknown): part is { type: 'text'; text: string } {
  const p = part as Record<string, any>;
  return Boolean(p) && p.type === 'text' && typeof p.text === 'string';
}

function summarize(t: ToolInfo): string {
  const out = t.output ?? {};
  const inp = t.input ?? {};
  if (out.ok === false) return String((out.error as any)?.code ?? 'blocked').replace(/_/g, ' ');
  switch (t.name) {
    case 'search_restaurants':
      return inp.query ? `“${inp.query}”` : inp.cuisine ? `“${inp.cuisine}”` : `${out.count ?? 0} found`;
    case 'get_menu':
      return String(out.restaurant?.name ?? inp.restaurant_id ?? '');
    case 'add_to_cart':
      if (out.removed) return `removed ${out.removed.name}`;
      if (out.added) return `${out.added.name}${Number(inp.qty) > 1 ? ` × ${inp.qty}` : ''}`;
      return '';
    case 'view_cart':
      return out.cart ? `${out.cart.item_count} item${out.cart.item_count === 1 ? '' : 's'}` : '';
    case 'preview_order':
      return out.stage === 'pending_high_value' ? `₹${out.total}, second yes needed` : `₹${out.total}`;
    case 'place_order':
      return out.order_id ? `order ${String(out.order_id).slice(0, 8)}` : '';
    case 'track_order':
    case 'cancel_order':
      return String(out.status ?? '').replace(/_/g, ' ').toLowerCase();
    default:
      return '';
  }
}

function isPending(t: ToolInfo): boolean {
  return !t.output || t.state === 'input-streaming' || t.state === 'input-available';
}

function isFailed(t: ToolInfo): boolean {
  return t.output?.ok === false;
}

export function ToolTrace({ tools }: { tools: ToolInfo[] }) {
  if (tools.length === 0) return null;
  const pending = tools.filter(isPending).length;
  const blocked = tools.filter(isFailed).length;

  return (
    <details className="group mb-2.5">
      <summary className="inline-flex cursor-pointer list-none items-center gap-2 rounded-full border border-line bg-paper px-3 py-1 font-mono text-[0.66rem] uppercase tracking-[0.1em] text-ink-soft transition-colors duration-150 hover:border-ink hover:text-ink [&::-webkit-details-marker]:hidden">
        <span>
          {pending > 0 ? 'Working' : 'Tool calls'} · {tools.length}
          {blocked > 0 ? ` · ${blocked} blocked` : ''}
        </span>
        <svg viewBox="0 0 12 12" className="h-2.5 w-2.5 transition-transform duration-200 group-open:rotate-180" aria-hidden="true" fill="none">
          <path d="M2.5 4.5L6 8l3.5-3.5" stroke="currentColor" strokeWidth="1.6" strokeLinecap="round" strokeLinejoin="round" />
        </svg>
      </summary>

      <div className="mt-2 flex flex-wrap gap-1.5">
        {tools.map((t) => {
          const detail = summarize(t);
          const failed = isFailed(t);
          const waiting = isPending(t);
          return (
            <span
              key={t.key}
              className={`inline-flex max-w-full items-center gap-1.5 rounded-lg border px-2 py-1 font-mono text-[0.7rem] ${
                failed ? 'border-tomato/40 bg-tomato-soft text-ink' : 'border-line-soft bg-paper text-ink-soft'
              }`}
            >
              <span aria-hidden="true" className={`h-1.5 w-1.5 shrink-0 rounded-full ${waiting ? 'animate-blink bg-turmeric' : failed ? 'bg-tomato' : 'bg-leaf'}`} />
              <span className={`font-medium ${failed ? 'text-ink' : 'text-ink'}`}>{t.name}</span>
              {detail && <span className="truncate text-ink-soft">{detail}</span>}
            </span>
          );
        })}
      </div>

      {tools.some((t) => t.output) && (
        <div className="mt-2 space-y-1.5">
          {tools
            .filter((t) => t.output)
            .map((t) => (
              <details key={`${t.key}-raw`} className="rounded-lg border border-line-soft bg-paper px-2.5 py-1.5">
                <summary className="cursor-pointer font-mono text-[0.66rem] text-ink-soft [&::-webkit-details-marker]:hidden">
                  {t.name} · input and result
                </summary>
                <pre className="mt-1.5 max-h-52 overflow-auto whitespace-pre-wrap break-words font-mono text-[0.66rem] leading-relaxed text-ink-soft">
                  {JSON.stringify({ input: t.input, output: t.output }, null, 2)}
                </pre>
              </details>
            ))}
        </div>
      )}
    </details>
  );
}

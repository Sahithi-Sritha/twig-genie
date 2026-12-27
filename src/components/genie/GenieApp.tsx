'use client';

import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import Link from 'next/link';
import { useRouter } from 'next/navigation';
import { useChat } from '@ai-sdk/react';
import { DefaultChatTransport, type UIMessage } from 'ai';
import { Wordmark } from '@/components/Logo';
import type { PublicUser } from '@/lib/auth/service';
import type { CartView } from '@/lib/commerce/cart';
import type { OrderView } from '@/lib/commerce/orders';
import { CartPanel } from './CartPanel';
import { ProfileDrawer } from './ProfileDrawer';
import { ToolTrace, isTextPart, toolPartInfo, type ToolInfo } from './ToolTrace';
import { getTimeOfDaySuggestions } from '@/lib/agent/suggestions';

interface SpeechRecognitionAlternativeLike {
  transcript: string;
}

interface SpeechRecognitionResultLike {
  readonly length: number;
  readonly isFinal: boolean;
  [index: number]: SpeechRecognitionAlternativeLike;
}

interface SpeechRecognitionEventLike {
  readonly resultIndex: number;
  readonly results: {
    readonly length: number;
    [index: number]: SpeechRecognitionResultLike;
  };
}

interface SpeechRecognitionLike {
  lang: string;
  interimResults: boolean;
  continuous: boolean;
  onresult: ((event: SpeechRecognitionEventLike) => void) | null;
  onerror: (() => void) | null;
  onend: (() => void) | null;
  start(): void;
  stop(): void;
  abort(): void;
}

type SpeechRecognitionCtor = new () => SpeechRecognitionLike;

function getSpeechRecognitionCtor(): SpeechRecognitionCtor | null {
  if (typeof window === 'undefined') return null;
  const w = window as unknown as {
    SpeechRecognition?: SpeechRecognitionCtor;
    webkitSpeechRecognition?: SpeechRecognitionCtor;
  };
  return w.SpeechRecognition ?? w.webkitSpeechRecognition ?? null;
}

function assistantText(message: UIMessage): string {
  return (message.parts ?? [])
    .filter(isTextPart)
    .map((p) => p.text)
    .join(' ')
    .replace(/\s+/g, ' ')
    .trim();
}

function userText(message: UIMessage): string {
  return (message.parts ?? [])
    .filter(isTextPart)
    .map((p) => p.text)
    .join(' ')
    .trim();
}

function AssistantBody({ message }: { message: UIMessage }) {
  const nodes: React.ReactNode[] = [];
  let tools: ToolInfo[] = [];
  const flush = (key: string) => {
    if (tools.length === 0) return;
    nodes.push(<ToolTrace key={`tools-${key}`} tools={tools} />);
    tools = [];
  };
  const parts = message.parts ?? [];
  parts.forEach((part, i) => {
    const info = toolPartInfo(part, `${message.id}-${i}`);
    if (info) {
      tools.push(info);
      return;
    }
    if (isTextPart(part) && part.text.trim()) {
      flush(String(i));
      nodes.push(
        <p key={`text-${i}`} className="whitespace-pre-line text-[0.96rem] leading-relaxed text-ink">
          {part.text}
        </p>,
      );
    }
  });
  flush('end');
  if (nodes.length === 0) return null;
  return <div className="space-y-2">{nodes}</div>;
}

export function GenieApp({ initialUser }: { initialUser: PublicUser }) {
  const router = useRouter();
  const [user, setUser] = useState(initialUser);
  const [cart, setCart] = useState<CartView | null>(null);
  const [warnings, setWarnings] = useState<string[]>([]);
  const [orders, setOrders] = useState<OrderView[]>([]);
  const [activeOrder, setActiveOrder] = useState<OrderView | null>(null);
  const [trackedOrderId, setTrackedOrderId] = useState<string | null>(null);
  const [drawerOpen, setDrawerOpen] = useState(false);
  const [input, setInput] = useState('');
  const [loggingOut, setLoggingOut] = useState(false);
  const [voiceSupported, setVoiceSupported] = useState(false);
  const [ttsSupported, setTtsSupported] = useState(false);
  const [listening, setListening] = useState(false);
  const [speakReplies, setSpeakReplies] = useState(false);
  const scrollRef = useRef<HTMLDivElement | null>(null);
  const inputRef = useRef<HTMLTextAreaElement | null>(null);
  const recognitionRef = useRef<SpeechRecognitionLike | null>(null);
  const lastSpokenIdRef = useRef<string | null>(null);
  const voiceBaseRef = useRef<string>('');

  const transport = useMemo(() => new DefaultChatTransport({ api: '/api/chat' }), []);
  const { messages, sendMessage, status, error, stop } = useChat({ transport });

  const busy = status === 'submitted' || status === 'streaming';

  const refresh = useCallback(async () => {
    try {
      const [cartRes, ordersRes] = await Promise.all([fetch('/api/cart', { cache: 'no-store' }), fetch('/api/orders', { cache: 'no-store' })]);
      const c = (await cartRes.json()) as { ok?: boolean; cart?: CartView; warnings?: string[] };
      const o = (await ordersRes.json()) as { ok?: boolean; orders?: OrderView[]; active?: OrderView | null };
      if (c.ok && c.cart) {
        setCart(c.cart);
        setWarnings(c.warnings ?? []);
      }
      if (o.ok) {
        setOrders(o.orders ?? []);
        setActiveOrder(o.active ?? null);
      }
    } catch {
      /* keep the last known state; the next turn will retry */
    }
  }, []);

  useEffect(() => {
    void refresh();
  }, [refresh]);

  // Refresh cart and orders when a turn finishes (success or error).
  useEffect(() => {
    if (status === 'ready' || status === 'error') void refresh();
  }, [status, refresh]);

  // Detect a successful place_order in the message stream and start tracking it.
  useEffect(() => {
    for (const message of messages) {
      if (message.role !== 'assistant') continue;
      message.parts.forEach((part, i) => {
        const info = toolPartInfo(part, `${message.id}-${i}`);
        if (info?.name === 'place_order' && info.output?.ok === true && typeof info.output.order_id === 'string') {
          const id = info.output.order_id as string;
          setTrackedOrderId((prev) => (prev === id ? prev : id));
        }
      });
    }
  }, [messages]);

  // Keep the newest message in view without scrolling the whole page.
  useEffect(() => {
    const el = scrollRef.current;
    if (!el) return;
    const reduce = window.matchMedia('(prefers-reduced-motion: reduce)').matches;
    el.scrollTo({ top: el.scrollHeight, behavior: reduce ? 'auto' : 'smooth' });
  }, [messages, status]);

  useEffect(() => {
    setVoiceSupported(getSpeechRecognitionCtor() !== null);
    setTtsSupported(typeof window !== 'undefined' && 'speechSynthesis' in window);
    return () => {
      recognitionRef.current?.abort();
      if (typeof window !== 'undefined' && 'speechSynthesis' in window) {
        window.speechSynthesis.cancel();
      }
    };
  }, []);

  // Speak each completed assistant reply when voice playback is turned on.
  useEffect(() => {
    if (!speakReplies || !ttsSupported || status !== 'ready') return;
    const latest = [...messages].reverse().find((m) => m.role === 'assistant');
    if (!latest || lastSpokenIdRef.current === latest.id) return;
    const text = assistantText(latest);
    if (!text) return;
    lastSpokenIdRef.current = latest.id;
    window.speechSynthesis.cancel();
    const utterance = new SpeechSynthesisUtterance(text);
    utterance.lang = 'en-IN';
    utterance.rate = 1.02;
    window.speechSynthesis.speak(utterance);
  }, [messages, speakReplies, status, ttsSupported]);

  function toggleListening() {
    const Ctor = getSpeechRecognitionCtor();
    if (!Ctor || busy) return;
    if (listening) {
      recognitionRef.current?.stop();
      setListening(false);
      return;
    }
    const recognition = new Ctor();
    recognition.lang = 'en-IN';
    recognition.interimResults = true;
    recognition.continuous = false;
    voiceBaseRef.current = input.trim();

    recognition.onresult = (event) => {
      let transcript = '';
      for (let i = 0; i < event.results.length; i++) {
        transcript += event.results[i][0]?.transcript ?? '';
      }
      const prefix = voiceBaseRef.current ? `${voiceBaseRef.current} ` : '';
      setInput(`${prefix}${transcript}`.trimStart());
    };
    recognition.onerror = () => {
      setListening(false);
    };
    recognition.onend = () => {
      setListening(false);
      recognitionRef.current = null;
      inputRef.current?.focus();
    };

    recognitionRef.current = recognition;
    setListening(true);
    try {
      recognition.start();
    } catch {
      setListening(false);
      recognitionRef.current = null;
    }
  }

  function toggleSpeakReplies() {
    setSpeakReplies((prev) => {
      const next = !prev;
      if (!next && typeof window !== 'undefined' && 'speechSynthesis' in window) {
        window.speechSynthesis.cancel();
      }
      return next;
    });
  }

  function submitText(text: string) {
    const trimmed = text.trim();
    if (!trimmed || busy) return;
    if (listening) {
      recognitionRef.current?.stop();
      setListening(false);
    }
    setInput('');
    void sendMessage({ text: trimmed });
    inputRef.current?.focus();
  }

  async function logout() {
    if (loggingOut) return;
    setLoggingOut(true);
    try {
      await fetch('/api/auth/logout', { method: 'POST' });
    } finally {
      router.replace('/');
      router.refresh();
    }
  }

  function onOrderUpdate(order: OrderView) {
    setOrders((prev) => {
      const idx = prev.findIndex((o) => o.order_id === order.order_id);
      if (idx === -1) return [order, ...prev];
      const next = [...prev];
      next[idx] = order;
      return next;
    });
    if (order.status !== 'CANCELLED' && order.status !== 'DELIVERED') setActiveOrder(order);
    else if (activeOrder?.order_id === order.order_id) setActiveOrder(null);
  }

  const liveOrderId = trackedOrderId ?? activeOrder?.order_id ?? null;
  const liveOrder = liveOrderId ? (orders.find((o) => o.order_id === liveOrderId) ?? (activeOrder?.order_id === liveOrderId ? activeOrder : null)) : null;

  const lastMessage = messages[messages.length - 1];
  const lastHasText = lastMessage?.role === 'assistant' && (lastMessage.parts ?? []).some((p) => isTextPart(p) && p.text.trim().length > 0);
  const showThinking = status === 'submitted' || (status === 'streaming' && !lastHasText);
  const firstName = user.name.split(' ')[0] || 'there';

  const timeSuggestion = useMemo(() => getTimeOfDaySuggestions(), []);
  const suggestions = timeSuggestion.suggestions;

  return (
    <div className="flex min-h-dvh flex-col">
      <header className="border-b border-line bg-paper">
        <div className="mx-auto flex w-full max-w-6xl items-center justify-between gap-4 px-4 py-3 sm:px-6">
          <Link href="/" aria-label="Twiggy Genie home">
            <Wordmark />
          </Link>
          <div className="flex items-center gap-1 sm:gap-2">
            <Link
              href="/restaurants"
              className="hidden rounded-full px-2.5 py-1.5 text-sm font-medium text-ink-soft transition-colors duration-150 hover:text-ink sm:inline-flex"
            >
              Restaurants
            </Link>
            <Link
              href="/cart"
              className="hidden rounded-full px-2.5 py-1.5 text-sm font-medium text-ink-soft transition-colors duration-150 hover:text-ink sm:inline-flex"
            >
              Cart
            </Link>
            <Link
              href="/orders"
              className="hidden rounded-full px-2.5 py-1.5 text-sm font-medium text-ink-soft transition-colors duration-150 hover:text-ink sm:inline-flex"
            >
              Orders
            </Link>
            <button
              type="button"
              onClick={() => setDrawerOpen(true)}
              className="group inline-flex items-center gap-2 rounded-full border border-line bg-paper-3 py-1 pl-1 pr-3 text-sm font-medium transition-colors duration-150 hover:border-ink active:scale-[0.98]"
              aria-label="Open profile and MCP settings"
            >
              <span className="grid h-7 w-7 place-items-center rounded-full bg-leaf-deep font-display text-sm font-semibold text-paper-3">
                {firstName.slice(0, 1).toUpperCase()}
              </span>
              <span className="hidden sm:inline">{firstName}</span>
              <svg viewBox="0 0 12 12" className="h-2.5 w-2.5 text-ink-soft" aria-hidden="true" fill="none">
                <path d="M2.5 4.5L6 8l3.5-3.5" stroke="currentColor" strokeWidth="1.6" strokeLinecap="round" strokeLinejoin="round" />
              </svg>
            </button>
            <button
              type="button"
              onClick={logout}
              disabled={loggingOut}
              className="rounded-full px-2.5 py-1.5 text-sm text-ink-soft transition-colors duration-150 hover:text-ink disabled:opacity-50"
            >
              {loggingOut ? 'Leaving…' : 'Log out'}
            </button>
          </div>
        </div>
      </header>

      <div className="mx-auto grid w-full max-w-6xl flex-1 gap-5 px-4 py-5 sm:px-6 lg:grid-cols-[minmax(0,1fr)_380px]">
        {/* ---------- Chat ---------- */}
        <section className="flex min-h-[68dvh] flex-col overflow-hidden rounded-3xl border border-line bg-paper-3 lg:h-[calc(100dvh-7.75rem)]" aria-label="Chat with Genie">
          <div ref={scrollRef} className="scroll-thin flex-1 space-y-5 overflow-y-auto px-4 py-5 sm:px-6" aria-live="polite">
            {messages.length === 0 && (
              <div className="mx-auto max-w-lg pt-4 sm:pt-10">
                <p className="font-mono text-[0.66rem] uppercase tracking-[0.14em] text-ink-soft">
                  {timeSuggestion.period} · {timeSuggestion.label} · {user.city} · {user.diet === 'nonveg' ? 'non-veg' : user.diet} · {user.allergens.length ? user.allergens.join(', ').replace(/_/g, ' ') : 'no allergens'}
                </p>
                <h1 className="mt-3 font-display text-3xl font-semibold leading-[1.05] sm:text-4xl">
                  Hi {firstName}. What are you craving?
                </h1>
                <p className="mt-3 max-w-[46ch] text-[0.95rem] leading-relaxed text-ink-soft">
                  Say a dish, a budget and anything to avoid. Genie searches open kitchens in {user.city}, checks every dish against your profile, then shows you the order before asking for a yes.
                </p>
                <div className="mt-6 flex flex-wrap gap-2">
                  {suggestions.map((s) => (
                    <button
                      key={s}
                      type="button"
                      onClick={() => submitText(s)}
                      disabled={busy}
                      className="rounded-full border border-line bg-paper px-3.5 py-2 text-left text-sm text-ink transition-colors duration-150 hover:border-leaf hover:bg-paper-2 active:scale-[0.98] disabled:opacity-50"
                    >
                      {s}
                    </button>
                  ))}
                </div>
                <p className="mt-5 text-xs leading-relaxed text-ink-soft">
                  Your address, diet, allergens and budget are in your profile. Edit them any time from the profile button.
                </p>
              </div>
            )}

            {messages.map((message) => {
              if (message.role === 'user') {
                const text = userText(message);
                if (!text) return null;
                return (
                  <div key={message.id} className="flex justify-end">
                    <div className="max-w-[86%] rounded-2xl rounded-br-md bg-leaf-deep px-4 py-2.5 text-[0.95rem] leading-relaxed text-paper-3 shadow-[0_10px_24px_-18px_rgba(19,36,28,0.7)]">
                      {text}
                    </div>
                  </div>
                );
              }
              return (
                <div key={message.id} className="flex justify-start">
                  <div className="w-full max-w-[94%] animate-rise rounded-2xl rounded-bl-md border border-line-soft bg-paper px-4 py-3 sm:px-5">
                    <AssistantBody message={message} />
                  </div>
                </div>
              );
            })}

            {showThinking && (
              <div className="flex justify-start">
                <div className="inline-flex items-center gap-2.5 rounded-2xl border border-line-soft bg-paper px-4 py-3 text-sm text-ink-soft">
                  <span className="live-dot" aria-hidden="true" />
                  {status === 'submitted' ? 'Genie is thinking…' : 'Reading menus and checking your profile…'}
                </div>
              </div>
            )}

            {error && (
              <div role="alert" className="rounded-2xl border border-tomato/40 bg-tomato-soft px-4 py-3 text-sm text-ink">
                Genie could not finish that turn. Check that the server is reachable, then send your message again.
              </div>
            )}
          </div>

          <form
            className="border-t border-line bg-paper-3 p-3 sm:p-4"
            onSubmit={(e) => {
              e.preventDefault();
              submitText(input);
            }}
          >
            <div className="flex items-end gap-2">
              <label htmlFor="genie-input" className="sr-only">
                Message Genie
              </label>
              <textarea
                id="genie-input"
                ref={inputRef}
                rows={1}
                value={input}
                onChange={(e) => setInput(e.target.value)}
                onKeyDown={(e) => {
                  if (e.key === 'Enter' && !e.shiftKey) {
                    e.preventDefault();
                    submitText(input);
                  }
                }}
                placeholder={listening ? 'Listening… speak your order' : 'Ask for a dish, a budget, what to avoid'}
                className="field max-h-36 min-h-[46px] flex-1 resize-none py-3"
                disabled={status === 'error' && busy}
              />
              {voiceSupported && (
                <button
                  type="button"
                  onClick={toggleListening}
                  disabled={busy}
                  aria-pressed={listening}
                  aria-label={listening ? 'Stop voice input' : 'Start voice input'}
                  title={listening ? 'Stop listening' : 'Speak your order (en-IN)'}
                  className={`grid h-[46px] w-[46px] shrink-0 place-items-center rounded-full border transition-colors duration-150 disabled:opacity-50 ${
                    listening
                      ? 'border-tomato bg-tomato text-paper-3'
                      : 'border-line bg-paper text-ink-soft hover:border-ink hover:text-ink'
                  }`}
                >
                  <svg viewBox="0 0 20 20" className="h-4 w-4" aria-hidden="true" fill="none">
                    <rect x="7" y="3" width="6" height="9" rx="3" stroke="currentColor" strokeWidth="1.7" />
                    <path d="M4.5 10.5a5.5 5.5 0 0 0 11 0M10 16v2" stroke="currentColor" strokeWidth="1.7" strokeLinecap="round" />
                  </svg>
                </button>
              )}
              {ttsSupported && (
                <button
                  type="button"
                  onClick={toggleSpeakReplies}
                  aria-pressed={speakReplies}
                  aria-label={speakReplies ? 'Mute spoken replies' : 'Read replies aloud'}
                  title={speakReplies ? 'Spoken replies on' : 'Read replies aloud'}
                  className={`grid h-[46px] w-[46px] shrink-0 place-items-center rounded-full border transition-colors duration-150 ${
                    speakReplies
                      ? 'border-leaf-deep bg-leaf-deep text-paper-3'
                      : 'border-line bg-paper text-ink-soft hover:border-ink hover:text-ink'
                  }`}
                >
                  <svg viewBox="0 0 20 20" className="h-4 w-4" aria-hidden="true" fill="none">
                    <path d="M3.5 8h3l4-3.5v11L7.5 12h-4V8Z" stroke="currentColor" strokeWidth="1.6" strokeLinejoin="round" />
                    {speakReplies ? (
                      <path d="M13.5 7.5a3.5 3.5 0 0 1 0 5M15.8 5.2a6.5 6.5 0 0 1 0 9.6" stroke="currentColor" strokeWidth="1.6" strokeLinecap="round" />
                    ) : (
                      <path d="M13.5 8l3.5 4m0-4-3.5 4" stroke="currentColor" strokeWidth="1.6" strokeLinecap="round" />
                    )}
                  </svg>
                </button>
              )}
              {busy ? (
                <button type="button" onClick={() => stop()} className="btn btn-ghost h-[46px] shrink-0 px-4 py-0 text-sm">
                  Stop
                </button>
              ) : (
                <button
                  type="submit"
                  disabled={!input.trim() || busy}
                  className="btn btn-tomato h-[46px] shrink-0 px-5 py-0 text-sm"
                  aria-label="Send message"
                >
                  Send
                  <svg viewBox="0 0 20 20" className="h-4 w-4" aria-hidden="true" fill="none">
                    <path d="M4 10h11m0 0l-4-4m4 4l-4 4" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round" />
                  </svg>
                </button>
              )}
            </div>
            <p className="mt-2 px-1 text-[0.7rem] text-ink-soft">
              Genie cannot add your allergens or break your diet. Orders are placed only after you see the preview and say yes.
            </p>
          </form>
        </section>

        {/* ---------- Cart and live order ---------- */}
        <aside className="scroll-thin space-y-4 pb-4 lg:h-[calc(100dvh-7.75rem)] lg:overflow-y-auto" aria-label="Cart and live order">
          <CartPanel
            user={user}
            cart={cart}
            warnings={warnings}
            liveOrderId={liveOrderId}
            liveOrder={liveOrder}
            onRefresh={refresh}
            onOpenProfile={() => setDrawerOpen(true)}
            onOrderUpdate={onOrderUpdate}
          />
        </aside>
      </div>

      <ProfileDrawer
        open={drawerOpen}
        user={user}
        onClose={() => setDrawerOpen(false)}
        onSaved={(updated) => {
          setUser(updated);
          void refresh();
        }}
      />
    </div>
  );
}

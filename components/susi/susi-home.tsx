"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import Link from "next/link";
import {
  ArrowRight,
  ArrowUp,
  BookOpen,
  Palette,
  PenLine,
  RotateCcw,
  Sparkles,
} from "lucide-react";
import { Logo } from "@/components/shared/logo";
import { ThemeToggle } from "@/components/shared/theme-toggle";
import { TaxDeadlines } from "@/components/susi/tax-deadlines";
import { WorldClock } from "@/components/susi/world-clock";
import { APP_NAME } from "@/config/brand";
import { cn } from "@/lib/utils";
import type {
  OutcomeCard,
  OutcomePrompt,
  OutcomeRow,
  SusiHome,
} from "@/lib/susi/types";

type Message =
  | { id: number; role: "user"; text: string }
  | { id: number; role: "card"; card: OutcomeCard }
  | { id: number; role: "error"; text: string };

type LastAsk = { prompt?: OutcomePrompt; text?: string };

function orgHeaders(): Record<string, string> {
  const id = typeof window !== "undefined" ? localStorage.getItem("activeOrgId") : null;
  return id ? { "x-organization-id": id } : {};
}

const toneText: Record<string, string> = {
  positive: "text-emerald-600 dark:text-emerald-400",
  negative: "text-red-600 dark:text-red-400",
  neutral: "text-foreground",
};

const tagTone: Record<string, string> = {
  positive: "border-emerald-500/25 bg-emerald-500/10 text-emerald-700 dark:text-emerald-300",
  negative: "border-red-500/25 bg-red-500/10 text-red-700 dark:text-red-300",
  neutral: "border-border bg-muted/60 text-muted-foreground",
};

function RowItem({ row }: { row: OutcomeRow }) {
  return (
    <div className="flex items-start justify-between gap-3 py-2.5">
      <div className="min-w-0">
        <p className="truncate text-sm font-medium">{row.primary}</p>
        {row.secondary && <p className="mt-0.5 text-xs text-muted-foreground">{row.secondary}</p>}
      </div>
      <div className="flex shrink-0 flex-col items-end gap-1">
        {row.value && <span className="text-sm font-medium tabular-nums">{row.value}</span>}
        <div className="flex items-center gap-2">
          {row.meta && <span className="text-[11px] text-muted-foreground">{row.meta}</span>}
          {row.tag && (
            <span
              className={cn(
                "rounded-full border px-2 py-0.5 text-[10px] font-medium",
                tagTone[row.tone ?? "neutral"]
              )}
            >
              {row.tag}
            </span>
          )}
        </div>
      </div>
    </div>
  );
}

function OutcomeCardView({
  card,
  busy,
  onPrompt,
}: {
  card: OutcomeCard;
  busy: boolean;
  onPrompt: (prompt: OutcomePrompt) => void;
}) {
  return (
    <article className="rounded-2xl border bg-card p-5 shadow-sm sm:p-6">
      <header>
        <p className="text-[11px] font-medium uppercase tracking-[0.14em] text-muted-foreground">
          {card.kicker}
        </p>
        <h2 className="mt-1.5 text-xl font-semibold tracking-tight">{card.title}</h2>
        <p className="mt-0.5 text-xs text-muted-foreground">{card.period}</p>
      </header>

      <p className="mt-3 text-[15px] leading-relaxed text-foreground/90">{card.summary}</p>

      {card.metrics.length > 0 && (
        <div className="mt-5 grid grid-cols-2 gap-3 sm:grid-cols-3">
          {card.metrics.map((m) => (
            <div key={m.label} className="rounded-xl border border-border/70 bg-background/50 p-3">
              <p className="text-[10px] font-medium uppercase tracking-[0.12em] text-muted-foreground">
                {m.label}
              </p>
              <p className={cn("mt-1.5 text-lg font-semibold tabular-nums leading-tight", toneText[m.tone ?? "neutral"])}>
                {m.value}
              </p>
              {m.hint && <p className="mt-1 text-[11px] leading-snug text-muted-foreground">{m.hint}</p>}
            </div>
          ))}
        </div>
      )}

      {card.breakdown && card.breakdown.items.length > 0 && (
        <section className="mt-5">
          <h3 className="text-[11px] font-medium uppercase tracking-[0.12em] text-muted-foreground">
            {card.breakdown.title}
          </h3>
          <div className="mt-2.5 space-y-2.5">
            {card.breakdown.items.map((item) => (
              <div key={item.label}>
                <div className="flex items-baseline justify-between gap-3 text-sm">
                  <span className="truncate">{item.label}</span>
                  <span className="shrink-0 tabular-nums font-medium">{item.value}</span>
                </div>
                {typeof item.share === "number" && (
                  <div className="mt-1.5 h-1.5 overflow-hidden rounded-full bg-muted">
                    <div
                      className="h-full rounded-full bg-primary/70"
                      style={{ width: `${Math.max(2, Math.min(100, item.share * 100))}%` }}
                    />
                  </div>
                )}
                {item.hint && <p className="mt-1 text-[11px] text-muted-foreground">{item.hint}</p>}
              </div>
            ))}
          </div>
        </section>
      )}

      {card.rows && card.rows.items.length > 0 && (
        <section className="mt-5">
          <h3 className="text-[11px] font-medium uppercase tracking-[0.12em] text-muted-foreground">
            {card.rows.title}
          </h3>
          <div className="mt-1 divide-y divide-border/70">
            {card.rows.items.map((row, i) => (
              <RowItem key={`${row.primary}-${i}`} row={row} />
            ))}
          </div>
        </section>
      )}

      {card.choices && card.choices.length > 0 && (
        <section className="mt-5 grid gap-2">
          {card.choices.map((choice) => (
            <button
              key={`${choice.label}-${choice.outcome}`}
              type="button"
              disabled={busy}
              onClick={() => onPrompt(choice)}
              className="group flex items-center justify-between gap-3 rounded-xl border bg-background/40 px-3.5 py-3 text-left transition-colors hover:border-foreground/20 hover:bg-muted/50 disabled:opacity-50"
            >
              <span className="min-w-0">
                <span className="block truncate text-sm font-medium">{choice.label}</span>
                {choice.hint && <span className="mt-0.5 block text-[11px] text-muted-foreground">{choice.hint}</span>}
              </span>
              <ArrowRight className="size-4 shrink-0 text-muted-foreground transition-transform group-hover:translate-x-0.5" />
            </button>
          ))}
        </section>
      )}

      {((card.prompts && card.prompts.length > 0) || (card.links && card.links.length > 0)) && (
        <footer className="mt-5 flex flex-wrap items-center gap-2">
          {card.prompts?.map((prompt) => (
            <button
              key={`${prompt.label}-${prompt.outcome}`}
              type="button"
              disabled={busy}
              onClick={() => onPrompt(prompt)}
              className="rounded-full border bg-background/40 px-3 py-1.5 text-xs text-foreground/80 transition-colors hover:border-foreground/20 hover:bg-muted/60 disabled:opacity-50"
            >
              {prompt.label}
            </button>
          ))}
          {card.links?.map((link) => (
            <Link
              key={link.href}
              href={link.href}
              className="rounded-full px-2 py-1.5 text-xs text-muted-foreground underline-offset-4 hover:text-foreground hover:underline"
            >
              {link.label}
            </Link>
          ))}
        </footer>
      )}

      {card.notes && card.notes.length > 0 && (
        <div className="mt-3 space-y-1">
          {card.notes.map((note, i) => (
            <p key={i} className="text-[11px] leading-snug text-muted-foreground/80">
              {note}
            </p>
          ))}
        </div>
      )}

      <p className="mt-4 border-t border-border/60 pt-2.5 text-[10px] uppercase tracking-[0.12em] text-muted-foreground/50">
        Read from {card.sources.join(" · ")}
      </p>
    </article>
  );
}

export function SusiHomeView() {
  const [home, setHome] = useState<SusiHome | null>(null);
  const [homeError, setHomeError] = useState(false);
  const [messages, setMessages] = useState<Message[]>([]);
  const [input, setInput] = useState("");
  const [busy, setBusy] = useState(false);
  const [lastAsk, setLastAsk] = useState<LastAsk | null>(null);
  const nextId = useRef(1);
  const scrollRef = useRef<HTMLDivElement | null>(null);
  const inputRef = useRef<HTMLInputElement | null>(null);

  const loadHome = useCallback(async () => {
    setHomeError(false);
    try {
      const res = await fetch("/api/v1/susi", { headers: orgHeaders() });
      if (!res.ok) throw new Error(`HTTP ${res.status}`);
      setHome((await res.json()) as SusiHome);
    } catch {
      setHomeError(true);
    }
  }, []);

  useEffect(() => {
    void loadHome();
  }, [loadHome]);

  useEffect(() => {
    const el = scrollRef.current;
    if (el) el.scrollTop = el.scrollHeight;
  }, [messages, busy]);

  const send = useCallback(
    async (ask: LastAsk) => {
      if (busy) return;
      setBusy(true);
      setLastAsk(ask);
      setMessages((prev) => [
        ...prev,
        {
          id: nextId.current++,
          role: "user",
          text: ask.prompt?.label ?? ask.text ?? "",
        },
      ]);
      try {
        const body = ask.prompt
          ? { outcome: ask.prompt.outcome, params: ask.prompt.params ?? {} }
          : { text: ask.text ?? "" };
        const res = await fetch("/api/v1/susi", {
          method: "POST",
          headers: { "Content-Type": "application/json", ...orgHeaders() },
          body: JSON.stringify(body),
        });
        if (!res.ok) throw new Error(`HTTP ${res.status}`);
        const card = (await res.json()) as OutcomeCard;
        setMessages((prev) => [...prev, { id: nextId.current++, role: "card", card }]);
      } catch {
        setMessages((prev) => [
          ...prev,
          {
            id: nextId.current++,
            role: "error",
            text: "SUSI couldn't pull that outcome just now. The books are still safe — try again.",
          },
        ]);
      } finally {
        setBusy(false);
        inputRef.current?.focus();
      }
    },
    [busy]
  );

  const submitText = (e: React.FormEvent) => {
    e.preventDefault();
    const text = input.trim();
    if (!text) return;
    setInput("");
    void send({ text });
  };

  const startFresh = () => {
    setMessages([]);
    setLastAsk(null);
    inputRef.current?.focus();
  };

  return (
    <div className="min-h-dvh bg-content-bg">
      <header className="sticky top-0 z-30 border-b border-border/60 bg-content-bg/90 backdrop-blur-md supports-[backdrop-filter]:bg-content-bg/80">
        <div className="mx-auto flex w-full max-w-5xl flex-col gap-1.5 px-3 py-2 sm:px-6">
          <div className="flex items-center justify-between gap-2">
            <div className="flex min-w-0 items-center gap-2.5">
              <Logo className="h-7 w-7 shrink-0" />
              <div className="min-w-0 leading-tight">
                <p className="text-sm font-semibold tracking-tight">{APP_NAME}</p>
                {home?.orgName && (
                  <p className="truncate text-[11px] text-muted-foreground">{home.orgName}</p>
                )}
              </div>
            </div>
            <div className="flex shrink-0 items-center gap-1.5 sm:gap-2">
              <ThemeToggle />
              <a
                href="https://signudoc-omega-two.vercel.app/"
                target="_blank"
                rel="noopener noreferrer"
                aria-label="Open DocuSign for online document signing"
                title="DocuSign — online document signing"
                className="inline-flex h-8 items-center justify-center gap-1.5 rounded-full border bg-card px-2.5 text-xs font-medium text-foreground/80 transition-colors hover:bg-muted/60 sm:px-3"
              >
                <PenLine className="size-3.5" />
                <span className="hidden sm:inline">docusign</span>
              </a>
              {home?.orgSlug === "azarraga-glass" && (
                <a
                  href="https://azarraga.merqato.digital/"
                  target="_blank"
                  rel="noopener noreferrer"
                  aria-label="Open Azarraga Studio"
                  title="Azarraga Studio"
                  className="inline-flex h-8 items-center justify-center gap-1.5 rounded-full border bg-card px-2.5 text-xs font-medium text-foreground/80 transition-colors hover:bg-muted/60 sm:px-3"
                >
                  <Palette className="size-3.5" />
                  <span className="hidden sm:inline">studio</span>
                </a>
              )}
              <Link
                href="/dashboard/classic"
                aria-label="Open books"
                title="Open books"
                className="inline-flex h-8 items-center justify-center gap-1.5 rounded-full border bg-card px-2.5 text-xs font-medium text-foreground/80 transition-colors hover:bg-muted/60 sm:px-3"
              >
                <BookOpen className="size-3.5" />
                <span className="hidden sm:inline">Open books</span>
              </Link>
            </div>
          </div>
          <div className="flex justify-center">
            <WorldClock className="lg:w-auto" />
          </div>
        </div>
      </header>

      <main className="mx-auto w-full max-w-3xl px-3 pb-12 sm:px-6">
        {homeError ? (
          <div className="flex flex-1 flex-col items-center justify-center gap-4 text-center">
            <p className="text-sm text-muted-foreground">SUSI couldn&apos;t read the books just now.</p>
            <button
              type="button"
              onClick={() => void loadHome()}
              className="inline-flex items-center gap-2 rounded-full border bg-card px-4 py-2 text-sm font-medium hover:bg-muted/60"
            >
              <RotateCcw className="size-4" />
              Try again
            </button>
          </div>
        ) : !home ? (
          <div className="flex flex-1 flex-col items-center justify-center gap-3">
            <Logo className="h-9 w-9 animate-pulse" />
            <p className="text-sm text-muted-foreground">Reading your books…</p>
          </div>
        ) : (
          <>
            <section
              className="flex flex-col pt-2"
              style={{ height: "calc(100dvh - 7rem)", minHeight: 420 }}
            >
              <div
                ref={scrollRef}
                className="min-h-0 flex-1 overflow-y-auto overscroll-contain scroll-smooth"
              >
              {messages.length === 0 ? (
                <div className="flex min-h-full flex-col items-center justify-center px-2 py-10 text-center">
                  <div className="mb-5 inline-flex items-center gap-1.5 rounded-full border bg-card px-3 py-1 text-[10px] font-medium uppercase tracking-[0.16em] text-muted-foreground">
                    <Sparkles className="size-3" />
                    Outcomes, not modules
                  </div>
                  <h1 className="text-3xl font-semibold tracking-tight sm:text-4xl">
                    {home.greeting}
                  </h1>
                  <p className="mt-3 max-w-xl text-sm leading-relaxed text-muted-foreground sm:text-[15px]">
                    {home.headline}
                  </p>
                  <div className="mt-7 flex flex-wrap justify-center gap-2">
                    {home.chips.map((chip) => (
                      <button
                        key={chip.outcome}
                        type="button"
                        title={chip.hint}
                        onClick={() => void send({ prompt: chip })}
                        className="rounded-full border bg-card px-4 py-2 text-sm font-medium text-foreground/85 shadow-sm transition-colors hover:border-foreground/25 hover:bg-muted/60"
                      >
                        {chip.label}
                      </button>
                    ))}
                  </div>
                  <p className="mt-6 max-w-md text-[11px] leading-relaxed text-muted-foreground/70">
                    Every answer is pulled from your posted books. Nothing is sent, paid or filed
                    without you.
                  </p>
                </div>
              ) : (
                <div className="space-y-4 py-6">
                  {messages.map((message) => {
                    if (message.role === "user") {
                      return (
                        <div key={message.id} className="flex justify-end">
                          <div className="max-w-[85%] rounded-2xl bg-foreground px-4 py-2.5 text-sm text-background">
                            {message.text}
                          </div>
                        </div>
                      );
                    }
                    if (message.role === "error") {
                      return (
                        <div
                          key={message.id}
                          className="rounded-2xl border border-red-500/25 bg-red-500/5 p-4 text-sm text-red-700 dark:text-red-300"
                        >
                          <p>{message.text}</p>
                          {lastAsk && (
                            <button
                              type="button"
                              onClick={() => void send(lastAsk)}
                              disabled={busy}
                              className="mt-2 inline-flex items-center gap-1.5 rounded-full border border-red-500/30 px-3 py-1.5 text-xs font-medium hover:bg-red-500/10 disabled:opacity-50"
                            >
                              <RotateCcw className="size-3.5" />
                              Try again
                            </button>
                          )}
                        </div>
                      );
                    }
                    return (
                      <OutcomeCardView
                        key={message.id}
                        card={message.card}
                        busy={busy}
                        onPrompt={(prompt) => void send({ prompt })}
                      />
                    );
                  })}
                  {busy && (
                    <div className="flex items-center gap-2 rounded-2xl border bg-card px-4 py-3 text-sm text-muted-foreground">
                      <span className="flex gap-1">
                        <span className="size-1.5 animate-bounce rounded-full bg-muted-foreground/50 [animation-delay:-0.2s]" />
                        <span className="size-1.5 animate-bounce rounded-full bg-muted-foreground/50 [animation-delay:-0.1s]" />
                        <span className="size-1.5 animate-bounce rounded-full bg-muted-foreground/50" />
                      </span>
                      Pulling it from the books…
                    </div>
                  )}
                </div>
              )}
            </div>

            <div className="shrink-0 pt-2">
              {messages.length > 0 && (
                <div className="mb-2 flex items-center justify-between gap-2">
                  <div className="flex flex-wrap gap-1.5">
                    {home.chips.slice(0, 3).map((chip) => (
                      <button
                        key={chip.outcome}
                        type="button"
                        disabled={busy}
                        onClick={() => void send({ prompt: chip })}
                        className="rounded-full border bg-card px-2.5 py-1 text-[11px] text-muted-foreground transition-colors hover:text-foreground disabled:opacity-50"
                      >
                        {chip.label}
                      </button>
                    ))}
                  </div>
                  <button
                    type="button"
                    onClick={startFresh}
                    className="shrink-0 text-[11px] text-muted-foreground underline-offset-4 hover:text-foreground hover:underline"
                  >
                    Start over
                  </button>
                </div>
              )}
              <form
                onSubmit={submitText}
                className="flex items-center gap-2 rounded-2xl border bg-card p-1.5 pl-3 shadow-sm focus-within:border-foreground/25"
              >
                <input
                  ref={inputRef}
                  value={input}
                  onChange={(e) => setInput(e.target.value)}
                  placeholder="Ask for an outcome — last night's close, this month vs last…"
                  className="h-10 min-w-0 flex-1 bg-transparent text-sm outline-none placeholder:text-muted-foreground/60"
                  aria-label="Ask SUSI for an outcome"
                />
                <button
                  type="submit"
                  disabled={busy || !input.trim()}
                  aria-label="Ask SUSI"
                  className="inline-flex size-9 shrink-0 items-center justify-center rounded-xl bg-foreground text-background transition-opacity hover:opacity-90 disabled:opacity-30"
                >
                  <ArrowUp className="size-4" />
                </button>
              </form>
              <p className="mt-2 text-center text-[10px] text-muted-foreground/60">
                SUSI reads your posted books. Nothing is sent or filed without you.
              </p>
            </div>
            </section>

            <TaxDeadlines />
          </>
        )}
      </main>
    </div>
  );
}

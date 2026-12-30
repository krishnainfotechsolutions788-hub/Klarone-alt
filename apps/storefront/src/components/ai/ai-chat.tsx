"use client";

import {
  useEffect,
  useId,
  useRef,
  useState,
  type FormEvent,
  type KeyboardEvent,
} from "react";
import Link from "next/link";
import {
  AlertCircle,
  ArrowRight,
  Check,
  ExternalLink,
  Info,
  Loader2,
  RotateCcw,
  Send,
  Sparkles,
  X,
} from "lucide-react";
import {
  AI_DISCLAIMER,
  AI_EXAMPLE_PROMPTS,
  AI_FOLLOW_UP_CHIPS,
  AI_PII_NOTE,
  type AiEntryPoint,
} from "@klarone/shared";
import { Button } from "@/components/ui/button";
import { cn } from "@/lib/utils";
import { AiRecommendationCardView } from "./ai-recommendation-card";
import { useAiChat, type AiChatMessageView, type AiNoticeView } from "./ai-chat-provider";

interface AiChatProps {
  variant: "page" | "panel";
  entryPoint?: AiEntryPoint;
  pageContext?: Record<string, unknown>;
  initialDraft?: string;
  onClose?: () => void;
}

const THINKING_STEPS = [
  "Understanding requirements",
  "Searching catalog",
  "Comparing options",
];

const PRIMARY_FOLLOW_UPS = ["Cheaper", "Lighter", "More battery", "Better GPU"];

function mergeFollowUpChips(followUps: string[]): string[] {
  if (followUps.length === 0) return [...AI_FOLLOW_UP_CHIPS];
  const merged = [...followUps];
  for (const chip of PRIMARY_FOLLOW_UPS) {
    if (merged.length >= 4) break;
    if (!merged.includes(chip)) merged.push(chip);
  }
  return merged;
}

function ThinkingSteps() {
  const [step, setStep] = useState(0);
  useEffect(() => {
    const timer = setInterval(() => {
      setStep((current) => (current < THINKING_STEPS.length - 1 ? current + 1 : current));
    }, 900);
    return () => clearInterval(timer);
  }, []);

  return (
    <div
      className="rounded-2xl rounded-tl-md border border-sage-200/80 bg-white px-4 py-3 shadow-sm"
      role="status"
    >
      <span className="sr-only">Understanding requirements, searching the catalog and comparing options…</span>
      <ol className="space-y-1.5" aria-hidden="true">
        {THINKING_STEPS.map((label, index) => {
          const state = index < step ? "done" : index === step ? "active" : "todo";
          return (
            <li
              key={label}
              className={cn(
                "flex items-center gap-2 text-sm transition-colors",
                state === "done" && "text-forest-700",
                state === "active" && "font-medium text-forest-950",
                state === "todo" && "text-forest-600/50"
              )}
            >
              {state === "done" ? (
                <span className="flex h-3.5 w-3.5 items-center justify-center rounded-full bg-lime-400 text-forest-950">
                  <Check className="h-2.5 w-2.5" strokeWidth={3} />
                </span>
              ) : state === "active" ? (
                <span className="h-3.5 w-3.5 animate-pulse rounded-full border-2 border-forest-700 bg-lime-400" />
              ) : (
                <span className="h-3.5 w-3.5 rounded-full border border-sage-200 bg-white" />
              )}
              {label}
            </li>
          );
        })}
      </ol>
    </div>
  );
}

function NoticeBanner({ notice }: { notice: AiNoticeView }) {
  const isAmber =
    notice.kind === "fallback" || notice.kind === "kill_switch" || notice.kind === "rate_limit";
  return (
    <div
      role="status"
      className={cn(
        "flex items-start gap-2 rounded-xl border px-3 py-2 text-xs leading-relaxed",
        isAmber
          ? "border-amber-300 bg-amber-50 text-amber-950"
          : "border-sage-200 bg-sage-100/80 text-forest-800"
      )}
    >
      {isAmber ? (
        <AlertCircle className="mt-0.5 h-3.5 w-3.5 shrink-0" aria-hidden="true" />
      ) : (
        <Info className="mt-0.5 h-3.5 w-3.5 shrink-0" aria-hidden="true" />
      )}
      <span>{notice.message}</span>
    </div>
  );
}

function UserBubble({ text }: { text: string }) {
  return (
    <div className="flex justify-end">
      <div className="max-w-[85%] rounded-2xl rounded-br-md bg-forest-950 px-4 py-2.5 text-sm leading-relaxed text-cream-50 shadow-sm">
        <p className="whitespace-pre-wrap break-words">{text}</p>
      </div>
    </div>
  );
}

export function AiChat({
  variant,
  entryPoint = "direct",
  pageContext,
  initialDraft,
  onClose,
}: AiChatProps) {
  const {
    draft,
    setDraft,
    messages,
    busy,
    requirements,
    announcement,
    send,
    retryLast,
    resetChat,
  } = useAiChat();

  const inputId = useId();
  const scrollRef = useRef<HTMLDivElement>(null);
  const initialDraftApplied = useRef(false);

  const lastMessage = messages.length > 0 ? messages[messages.length - 1] : null;
  const lastTextLength = lastMessage?.text.length ?? 0;
  const lastCardCount = lastMessage?.cards.length ?? 0;
  const lastNoticeCount = lastMessage?.notices.length ?? 0;

  // Prefill `/recommend?q=...` searches without auto-sending.
  useEffect(() => {
    if (variant !== "page" || !initialDraft || initialDraftApplied.current) return;
    initialDraftApplied.current = true;
    if (!draft.trim()) {
      setDraft(initialDraft.slice(0, 1000));
    }
  }, [variant, initialDraft, draft, setDraft]);

  // Keep the newest message / streamed text in view.
  useEffect(() => {
    const container = scrollRef.current;
    if (!container) return;
    container.scrollTop = container.scrollHeight;
  }, [messages.length, lastTextLength, lastCardCount, lastNoticeCount, busy]);

  async function submitMessage(text: string) {
    const clean = text.trim();
    if (!clean || busy) return;
    await send(clean, {
      entryPoint: variant === "page" ? entryPoint : undefined,
      pageContext,
    });
  }

  function handleSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    void submitMessage(draft);
  }

  function handleKeyDown(event: KeyboardEvent<HTMLTextAreaElement>) {
    if (event.key === "Enter" && !event.shiftKey && !event.nativeEvent.isComposing) {
      event.preventDefault();
      if (!busy && draft.trim()) {
        void submitMessage(draft);
      }
    }
  }

  const empty = messages.length === 0;

  return (
    <section
      className={cn(
        "flex flex-col overflow-hidden bg-white",
        variant === "page"
          ? "rounded-3xl border border-sage-200 shadow-[var(--shadow-card-hover)]"
          : "h-full min-h-0"
      )}
      aria-label="Klarone AI laptop recommender"
    >
      <div className="sr-only" aria-live="polite" aria-atomic="false">
        {announcement}
      </div>

      {/* Header */}
      <div className="flex items-center justify-between gap-3 border-b border-sage-200 bg-white px-4 py-3 sm:px-5">
        <div className="flex min-w-0 items-center gap-3">
          <div className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl bg-forest-950 text-lime-400 shadow-sm">
            <Sparkles className="h-5 w-5" aria-hidden="true" />
          </div>
          <div className="min-w-0">
            <p className="font-heading text-lg leading-tight text-forest-950">
              Klarone AI matchmaker
            </p>
            <p className="truncate text-[11px] text-forest-600">
              Plain-language picks from real in-stock laptops
            </p>
          </div>
        </div>
        <div className="flex shrink-0 items-center gap-1">
          {!empty && (
            <button
              type="button"
              onClick={resetChat}
              disabled={busy}
              aria-label="Start a new chat"
              title="Start a new chat"
              className="rounded-full p-2 text-forest-700 transition-colors hover:bg-sage-100 hover:text-forest-950 disabled:opacity-50"
            >
              <RotateCcw className="h-4 w-4" aria-hidden="true" />
            </button>
          )}
          {variant === "panel" && (
            <>
              <Link
                href="/recommend"
                onClick={onClose}
                aria-label="Open full page chat"
                title="Open full page"
                className="hidden rounded-full p-2 text-forest-700 transition-colors hover:bg-sage-100 hover:text-forest-950 sm:inline-flex"
              >
                <ExternalLink className="h-4 w-4" aria-hidden="true" />
              </Link>
              <button
                type="button"
                onClick={onClose}
                aria-label="Close AI chat"
                title="Close"
                className="rounded-full p-2 text-forest-700 transition-colors hover:bg-sage-100 hover:text-forest-950"
              >
                <X className="h-5 w-5" aria-hidden="true" />
              </button>
            </>
          )}
        </div>
      </div>

      {/* Requirement summary bar */}
      {requirements.length > 0 && (
        <div
          className="flex items-start gap-2 border-b border-sage-200 bg-sage-100/70 px-4 py-2.5 sm:px-5"
          aria-label="Your requirements so far"
        >
          <span className="mt-0.5 shrink-0 text-[11px] font-semibold uppercase tracking-wide text-forest-700">
            You said
          </span>
          <div className="flex flex-wrap gap-1.5">
            {requirements.map((requirement) => (
              <span
                key={requirement}
                className="rounded-full border border-forest-800/10 bg-white px-2.5 py-0.5 text-[11px] font-medium text-forest-900 shadow-sm"
              >
                {requirement}
              </span>
            ))}
          </div>
        </div>
      )}

      {/* Conversation */}
      <div
        ref={scrollRef}
        className={cn(
          "overflow-y-auto bg-cream-50/70 px-3 py-4 sm:px-5",
          variant === "page" ? "h-[60vh] min-h-[420px] max-h-[720px]" : "min-h-0 flex-1"
        )}
        aria-busy={busy}
      >
        {empty ? (
          <div className="flex h-full flex-col items-center justify-center px-2 py-4 text-center">
            <div className="mb-4 flex h-14 w-14 items-center justify-center rounded-2xl bg-forest-950 text-lime-400 shadow-[var(--shadow-card)]">
              <Sparkles className="h-7 w-7" aria-hidden="true" />
            </div>
            <h2 className="font-heading text-2xl leading-tight text-forest-950 sm:text-3xl">
              Find a laptop that fits how you&apos;ll use it.
            </h2>
            <p className="mt-2 max-w-md text-sm leading-relaxed text-forest-600">
              Tell us what you&apos;ll mostly use it for and your budget if you have one.
              We&apos;ll ask 1–2 plain-language questions, then show the best in-stock matches
              with honest reasons.
            </p>
            <div className="mt-5 grid w-full max-w-lg grid-cols-1 gap-2 sm:grid-cols-2">
              {AI_EXAMPLE_PROMPTS.map((prompt) => (
                <button
                  key={prompt}
                  type="button"
                  disabled={busy}
                  onClick={() => void submitMessage(prompt)}
                  className="group flex items-center justify-between gap-2 rounded-2xl border border-sage-200 bg-white px-4 py-3 text-left text-sm font-medium text-forest-950 shadow-sm transition-colors hover:border-lime-500 hover:bg-lime-300/20 disabled:opacity-60"
                >
                  <span>{prompt}</span>
                  <ArrowRight
                    className="h-4 w-4 shrink-0 text-forest-600 transition-transform group-hover:translate-x-0.5 group-hover:text-forest-950"
                    aria-hidden="true"
                  />
                </button>
              ))}
            </div>
            <p className="mt-5 max-w-sm text-[11px] leading-relaxed text-forest-600">
              {AI_DISCLAIMER}
            </p>
          </div>
        ) : (
          <div className="space-y-4">
            {messages.map((message, index) => {
              const isLast = index === messages.length - 1;
              return message.role === "user" ? (
                <UserBubble key={message.id} text={message.text} />
              ) : (
                <AssistantTurn
                  key={message.id}
                  message={message}
                  variant={variant}
                  isLast={isLast}
                  busy={busy}
                  onChipClick={(chip) => void submitMessage(chip)}
                  onRetry={() => void retryLast()}
                  onReset={resetChat}
                />
              );
            })}
          </div>
        )}
      </div>

      {/* Composer */}
      <div className="border-t border-sage-200 bg-white px-3 pb-3 pt-2.5 sm:px-5 sm:pb-4">
        <form onSubmit={handleSubmit} className="flex items-end gap-2">
          <label htmlFor={inputId} className="sr-only">
            Describe what you need in a laptop
          </label>
          <textarea
            id={inputId}
            value={draft}
            onChange={(event) => setDraft(event.target.value.slice(0, 1000))}
            onKeyDown={handleKeyDown}
            rows={1}
            maxLength={1000}
            disabled={busy}
            autoFocus={variant === "panel"}
            placeholder="e.g. College laptop under ₹40,000"
            className="max-h-32 min-h-[44px] flex-1 resize-none rounded-2xl border border-sage-200 bg-cream-50 px-4 py-3 text-sm leading-relaxed text-forest-950 placeholder:text-forest-600/60 focus:border-forest-700 focus:bg-white focus:outline-none disabled:opacity-60"
          />
          <Button
            type="submit"
            size="icon"
            disabled={busy || !draft.trim()}
            aria-label="Send message"
            className="h-11 w-11 shrink-0 rounded-2xl"
          >
            {busy ? (
              <Loader2 className="h-5 w-5 animate-spin" aria-hidden="true" />
            ) : (
              <Send className="h-4 w-4" aria-hidden="true" />
            )}
          </Button>
        </form>
        <p className="mt-2 text-[11px] leading-snug text-forest-600">{AI_DISCLAIMER}</p>
        <p className="mt-0.5 text-[11px] leading-snug text-forest-600/80">{AI_PII_NOTE}</p>
      </div>
    </section>
  );
}

interface AssistantTurnProps {
  message: AiChatMessageView;
  variant: "page" | "panel";
  isLast: boolean;
  busy: boolean;
  onChipClick: (chip: string) => void;
  onRetry: () => void;
  onReset: () => void;
}

function AssistantTurn({
  message,
  variant,
  isLast,
  busy,
  onChipClick,
  onRetry,
  onReset,
}: AssistantTurnProps) {
  const interactionDisabled = busy || !isLast;
  const showChips = isLast && !busy && message.chips.length > 0;
  const showFollowUps =
    isLast && !busy && message.cards.length > 0 && message.followUps.length > 0;
  const followUps = showFollowUps ? mergeFollowUpChips(message.followUps) : [];
  const isLimitError = /new chat|message limit|reached/i.test(message.error ?? "");

  return (
    <div className="flex gap-2.5">
      <div className="mt-0.5 flex h-8 w-8 shrink-0 items-center justify-center rounded-full bg-lime-400 text-forest-950 shadow-sm">
        <Sparkles className="h-4 w-4" aria-hidden="true" />
      </div>
      <div className="min-w-0 flex-1 space-y-3">
        {message.pending && !message.text && <ThinkingSteps />}

        {message.text && (
          <div className="rounded-2xl rounded-tl-md border border-sage-200/80 bg-white px-4 py-3 shadow-sm">
            <p className="whitespace-pre-wrap break-words text-sm leading-relaxed text-forest-950">
              {message.text}
              {message.pending && (
                <span
                  className="ml-0.5 inline-block h-4 w-1.5 animate-pulse rounded-full bg-forest-700 align-middle"
                  aria-hidden="true"
                />
              )}
            </p>
          </div>
        )}

        {message.assumptions.length > 0 && message.cards.length > 0 && (
          <p className="px-1 text-xs leading-relaxed text-forest-600">
            <span className="font-medium text-forest-700">Assumed: </span>
            {message.assumptions.join(" ")}
          </p>
        )}

        {message.notices.map((notice, index) => (
          <NoticeBanner key={`${notice.kind}-${index}`} notice={notice} />
        ))}

        {message.cards.length > 0 && (
          <div className="space-y-3">
            {message.cards.map((card) => (
              <AiRecommendationCardView
                key={card.product_id}
                card={card}
                messageId={message.id}
                turnId={message.turnId}
                layout={variant}
                feedback={message.feedback[card.product_id]}
              />
            ))}
          </div>
        )}

        {message.noMatch && message.chips.length === 0 && !message.pending && (
          <div className="flex flex-wrap gap-2">
            <Button asChild variant="outline" size="sm">
              <Link href="/laptops">Browse all laptops</Link>
            </Button>
            <Button asChild variant="ghost" size="sm">
              <Link href="/recommend">Start a new chat</Link>
            </Button>
          </div>
        )}

        {message.error && (
          <div
            className="rounded-2xl border border-destructive/30 bg-destructive/5 px-4 py-3 text-sm text-forest-950"
            role="alert"
          >
            <div className="flex items-start gap-2">
              <AlertCircle className="mt-0.5 h-4 w-4 shrink-0 text-destructive" aria-hidden="true" />
              <p>{message.error}</p>
            </div>
            <div className="mt-2.5 flex flex-wrap gap-2">
              {!isLimitError && (
                <Button type="button" variant="outline" size="sm" onClick={onRetry} disabled={busy}>
                  <RotateCcw className="h-3.5 w-3.5" aria-hidden="true" />
                  Try again
                </Button>
              )}
              <Button type="button" variant="ghost" size="sm" onClick={onReset} disabled={busy}>
                Start a new chat
              </Button>
            </div>
          </div>
        )}

        {showChips && (
          <div className="flex flex-wrap gap-1.5">
            {message.chips.map((chip) => {
              const isSkip = /^skip\b/i.test(chip);
              return (
                <button
                  key={chip}
                  type="button"
                  disabled={interactionDisabled}
                  onClick={() => onChipClick(chip)}
                  className={cn(
                    "rounded-full border px-3 py-1.5 text-xs font-medium transition-colors disabled:opacity-50",
                    isSkip || message.noMatch
                      ? "border-dashed border-forest-700/40 bg-white text-forest-800 hover:border-forest-700 hover:bg-sage-100"
                      : "border-sage-200 bg-white text-forest-900 shadow-sm hover:border-lime-500 hover:bg-lime-300/30"
                  )}
                >
                  {chip}
                </button>
              );
            })}
          </div>
        )}

        {showFollowUps && (
          <div className="flex flex-wrap items-center gap-1.5">
            <span className="text-[11px] font-medium text-forest-700">Refine:</span>
            {followUps.map((chip) => (
              <button
                key={chip}
                type="button"
                disabled={busy}
                onClick={() => onChipClick(chip)}
                className="rounded-full border border-forest-800/15 bg-white px-3 py-1 text-xs font-medium text-forest-900 shadow-sm transition-colors hover:border-forest-700 hover:bg-sage-100 disabled:opacity-50"
              >
                {chip}
              </button>
            ))}
          </div>
        )}

        {message.feedbackError && (
          <p className="px-1 text-xs text-destructive" role="alert">
            {message.feedbackError}
          </p>
        )}
      </div>
    </div>
  );
}

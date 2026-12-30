"use client";

import { useState } from "react";
import Image from "next/image";
import Link from "next/link";
import {
  Battery,
  Check,
  Info,
  Loader2,
  Monitor,
  ShoppingBag,
  Sparkles,
  ThumbsDown,
  ThumbsUp,
} from "lucide-react";
import {
  AI_FEEDBACK_REASON_CODES,
  AI_FEEDBACK_REASON_LABELS,
  discountPercent,
  formatInr,
  type AiRecommendationCard,
  type AiFeedbackReasonCode,
} from "@klarone/shared";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { useCart } from "@/components/cart-provider";
import { cn } from "@/lib/utils";
import { useAiChat, type AiFeedbackState } from "./ai-chat-provider";

interface AiRecommendationCardProps {
  card: AiRecommendationCard;
  messageId: string;
  turnId: string | null;
  layout: "page" | "panel";
  feedback?: AiFeedbackState;
}

function rankLabel(rank: number): string {
  if (rank === 1) return "Best match";
  return `#${rank} match`;
}

export function AiRecommendationCardView({
  card,
  messageId,
  turnId,
  layout,
  feedback,
}: AiRecommendationCardProps) {
  const { addItem, setDrawerOpen } = useCart();
  const {
    sessionId,
    recordAddToCart,
    recordPdpClick,
    submitFeedback,
    submitFeedbackReason,
  } = useAiChat();
  const [imageFailed, setImageFailed] = useState(false);
  const [addState, setAddState] = useState<"idle" | "adding" | "added" | "error">("idle");
  const [addError, setAddError] = useState<string | null>(null);
  const lastReason: AiFeedbackReasonCode | null =
    feedback && feedback.reasons.length > 0
      ? feedback.reasons[feedback.reasons.length - 1]
      : null;

  const showImage = Boolean(card.image_url) && !imageFailed;
  const discount =
    card.mrp_paise && card.mrp_paise > card.price_paise
      ? discountPercent(card.price_paise, card.mrp_paise)
      : 0;
  const productHref = `/products/${card.handle}`;
  const specBits = [
    `${card.specs.ram_gb} GB RAM`,
    `${card.specs.storage_gb} GB storage`,
    card.specs.gpu_type === "dedicated" && card.specs.gpu ? card.specs.gpu : null,
    `${card.specs.screen_in}″ screen`,
    `${card.specs.weight_kg} kg`,
  ].filter((bit): bit is string => Boolean(bit));
  const feedbackPending = Boolean(feedback?.pending);

  async function handleAddToCart() {
    if (addState === "adding" || addState === "added") return;
    setAddState("adding");
    setAddError(null);
    try {
      await addItem(card.variant_id, {
        quantity: 1,
        title: card.title,
        pricePaise: card.price_paise,
        openDrawer: false,
        aiSessionId: sessionId,
        aiTurnId: turnId,
        productId: card.product_id,
      });
      recordAddToCart(card, turnId);
      setAddState("added");
    } catch (error) {
      setAddState("error");
      setAddError(
        error instanceof Error
          ? error.message
          : "We couldn't add this item to your cart. Please try again."
      );
    }
  }

  function handlePdpClick() {
    recordPdpClick(card, turnId);
  }

  return (
    <article
      className={cn(
        "overflow-hidden rounded-2xl border border-sage-200 bg-white shadow-[var(--shadow-card)]",
        layout === "page" && "sm:flex"
      )}
      aria-label={`Recommendation ${card.rank}: ${card.title}`}
    >
      {/* Image + rank/grade badges */}
      <Link
        href={productHref}
        onClick={handlePdpClick}
        className={cn(
          "relative block overflow-hidden bg-sage-100",
          layout === "page"
            ? "aspect-[16/10] w-full sm:aspect-auto sm:min-h-[248px] sm:w-56 sm:shrink-0"
            : "aspect-[16/9] w-full"
        )}
        aria-label={`View ${card.title}`}
      >
        {showImage ? (
          <Image
            src={card.image_url}
            alt={card.title}
            fill
            sizes={layout === "page" ? "(max-width: 640px) 100vw, 224px" : "(max-width: 640px) 100vw, 520px"}
            className="object-cover transition-transform duration-500 hover:scale-[1.03]"
            onError={() => setImageFailed(true)}
          />
        ) : (
          <span className="flex h-full w-full items-center justify-center bg-gradient-to-br from-sage-100 via-sage-200 to-sage-300 text-forest-700">
            <Monitor className="h-10 w-10 opacity-50" aria-hidden="true" />
          </span>
        )}
        <span className="absolute left-3 top-3 flex items-center gap-1.5">
          <Badge
            className={cn(
              "shadow-sm",
              card.rank === 1
                ? "bg-lime-400 text-forest-950"
                : "bg-white/95 text-forest-950 backdrop-blur"
            )}
          >
            {card.rank === 1 && <Sparkles className="h-3 w-3" aria-hidden="true" />}
            {rankLabel(card.rank)}
          </Badge>
        </span>
        <span className="absolute right-3 top-3">
          <Badge variant={`grade${card.grade}` as "gradeA" | "gradeB" | "gradeC"} className="shadow-sm">
            Grade {card.grade}
          </Badge>
        </span>
      </Link>

      {/* Body */}
      <div className={cn("flex min-w-0 flex-1 flex-col gap-3 p-4", layout === "page" && "sm:p-5")}>
        <div>
          <p className="text-[11px] font-semibold uppercase tracking-wider text-forest-600">
            {card.brand}
            {card.model ? ` · ${card.model}` : ""}
          </p>
          <Link
            href={productHref}
            onClick={handlePdpClick}
            className="mt-0.5 block font-heading text-xl leading-snug text-forest-950 hover:text-forest-700"
          >
            {card.title}
          </Link>
          <div className="mt-2 flex flex-wrap gap-1.5">
            {specBits.map((bit) => (
              <span
                key={bit}
                className="rounded-full bg-sage-100 px-2 py-0.5 text-[11px] font-medium text-forest-800"
              >
                {bit}
              </span>
            ))}
          </div>
        </div>

        {/* Price + condition */}
        <div className="flex flex-wrap items-center justify-between gap-x-3 gap-y-2">
          <div className="flex items-baseline gap-2">
            <span className="font-heading text-2xl font-bold text-forest-950">
              {formatInr(card.price_paise)}
            </span>
            {card.mrp_paise && card.mrp_paise > card.price_paise && (
              <span className="text-sm text-forest-600 line-through">
                {formatInr(card.mrp_paise)}
              </span>
            )}
            {discount > 0 && (
              <Badge variant="lime" className="text-[11px]">
                {discount}% off
              </Badge>
            )}
          </div>
          <div className="flex flex-wrap items-center gap-x-2.5 gap-y-1 text-xs font-medium text-forest-700">
            <span className="inline-flex items-center gap-1">
              <Battery className="h-3.5 w-3.5 text-forest-600" aria-hidden="true" />
              {card.battery_health_pct}% battery
            </span>
            <span aria-hidden="true" className="text-forest-600/50">
              •
            </span>
            <span>{card.warranty_months}-month warranty</span>
          </div>
        </div>

        {/* Why it fits */}
        <div className="rounded-xl border border-lime-400/60 bg-lime-300/20 px-3 py-2.5">
          <p className="flex items-center gap-1.5 text-[11px] font-semibold uppercase tracking-wide text-forest-800">
            <Sparkles className="h-3.5 w-3.5 text-forest-700" aria-hidden="true" />
            Why it fits
          </p>
          <p className="mt-1 text-sm leading-relaxed text-forest-950">{card.why_it_fits}</p>
        </div>

        {/* Trade-offs */}
        <div className="rounded-xl border border-amber-200 bg-amber-50/80 px-3 py-2.5">
          <p className="flex items-center gap-1.5 text-[11px] font-semibold uppercase tracking-wide text-amber-900">
            <Info className="h-3.5 w-3.5" aria-hidden="true" />
            Keep in mind
          </p>
          <p className="mt-1 text-sm leading-relaxed text-amber-950/90">{card.trade_offs}</p>
        </div>

        {/* Actions */}
        <div className="flex flex-wrap gap-2">
          <Button asChild variant="outline" size="sm" className="flex-1">
            <Link href={productHref} onClick={handlePdpClick}>
              View details
            </Link>
          </Button>
          {addState === "added" ? (
            <>
              <Button type="button" variant="secondary" size="sm" className="flex-1" disabled>
                <Check className="h-4 w-4" aria-hidden="true" />
                Added to cart
              </Button>
              <Button
                type="button"
                variant="ghost"
                size="sm"
                onClick={() => setDrawerOpen(true)}
              >
                View cart
              </Button>
            </>
          ) : (
            <Button
              type="button"
              size="sm"
              className="flex-1"
              disabled={addState === "adding"}
              onClick={() => void handleAddToCart()}
            >
              {addState === "adding" ? (
                <Loader2 className="h-4 w-4 animate-spin" aria-hidden="true" />
              ) : (
                <ShoppingBag className="h-4 w-4" aria-hidden="true" />
              )}
              {addState === "adding" ? "Adding…" : addState === "error" ? "Try again" : "Add to cart"}
            </Button>
          )}
        </div>
        {addError && (
          <p role="alert" className="text-xs text-destructive">
            {addError}
          </p>
        )}

        {/* Feedback */}
        <div className="border-t border-sage-200/80 pt-3">
          <div className="flex flex-wrap items-center gap-2">
            <span className="text-xs font-medium text-forest-700">Was this a good fit?</span>
            <button
              type="button"
              onClick={() => void submitFeedback(messageId, card.product_id, "up")}
              disabled={feedbackPending}
              aria-label={`Good fit: ${card.title}`}
              aria-pressed={feedback?.rating === "up"}
              className={cn(
                "inline-flex h-7 w-7 items-center justify-center rounded-full border transition-colors disabled:opacity-50",
                feedback?.rating === "up"
                  ? "border-forest-700 bg-forest-950 text-cream-50"
                  : "border-sage-200 bg-white text-forest-700 hover:border-forest-600 hover:bg-sage-100"
              )}
            >
              {feedbackPending && feedback?.rating === "up" ? (
                <Loader2 className="h-3.5 w-3.5 animate-spin" aria-hidden="true" />
              ) : (
                <ThumbsUp className="h-3.5 w-3.5" aria-hidden="true" />
              )}
            </button>
            <button
              type="button"
              onClick={() => void submitFeedback(messageId, card.product_id, "down")}
              disabled={feedbackPending}
              aria-label={`Not a good fit: ${card.title}`}
              aria-pressed={feedback?.rating === "down"}
              className={cn(
                "inline-flex h-7 w-7 items-center justify-center rounded-full border transition-colors disabled:opacity-50",
                feedback?.rating === "down"
                  ? "border-forest-700 bg-forest-950 text-cream-50"
                  : "border-sage-200 bg-white text-forest-700 hover:border-forest-600 hover:bg-sage-100"
              )}
            >
              {feedbackPending && feedback?.rating === "down" ? (
                <Loader2 className="h-3.5 w-3.5 animate-spin" aria-hidden="true" />
              ) : (
                <ThumbsDown className="h-3.5 w-3.5" aria-hidden="true" />
              )}
            </button>
            {feedback?.submitted &&
              !feedback.showReasons &&
              (feedback.reasons?.length ?? 0) === 0 && (
                <span className="text-xs text-forest-600" role="status">
                  Thanks — this helps us improve.
                </span>
              )}
          </div>

          {feedback?.showReasons && (
            <div className="mt-2 space-y-1.5">
              <p className="text-xs text-forest-600">What was off? (optional)</p>
              <div className="flex flex-wrap gap-1.5">
                {AI_FEEDBACK_REASON_CODES.map((code: AiFeedbackReasonCode) => (
                  <button
                    key={code}
                    type="button"
                    disabled={feedbackPending}
                    onClick={() => void submitFeedbackReason(messageId, card.product_id, code)}
                    className="rounded-full border border-amber-300 bg-amber-50 px-2.5 py-1 text-[11px] font-medium text-amber-950 transition-colors hover:bg-amber-100 disabled:opacity-50"
                  >
                    {AI_FEEDBACK_REASON_LABELS[code]}
                  </button>
                ))}
              </div>
            </div>
          )}

          {lastReason && (
            <p className="mt-2 text-xs text-forest-600" role="status">
              Thanks — we noted “{AI_FEEDBACK_REASON_LABELS[lastReason]}”.
            </p>
          )}
        </div>
      </div>
    </article>
  );
}

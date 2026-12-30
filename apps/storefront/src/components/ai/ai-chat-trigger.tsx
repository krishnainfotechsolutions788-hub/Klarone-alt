"use client";

import type { ComponentProps, ReactNode } from "react";
import type { AiEntryPoint } from "@klarone/shared";
import { Button } from "@/components/ui/button";
import { useAiChat } from "./ai-chat-provider";

interface AiChatTriggerProps {
  entryPoint: AiEntryPoint;
  prefill?: string;
  pageContext?: Record<string, unknown>;
  children: ReactNode;
  className?: string;
  variant?: ComponentProps<typeof Button>["variant"];
  size?: ComponentProps<typeof Button>["size"];
  onClick?: () => void;
  "aria-label"?: string;
}

/**
 * Opens the AI recommender slide-over from any entry point (`nav`, `home`,
 * `pdp`, `search`) and remembers where the conversation started.
 */
export function AiChatTrigger({
  entryPoint,
  prefill,
  pageContext,
  children,
  className,
  variant = "default",
  size = "default",
  onClick,
  "aria-label": ariaLabel,
}: AiChatTriggerProps) {
  const { openChat } = useAiChat();
  return (
    <Button
      type="button"
      variant={variant}
      size={size}
      className={className}
      aria-label={ariaLabel}
      onClick={() => {
        onClick?.();
        openChat({ entryPoint, prefill, pageContext });
      }}
    >
      {children}
    </Button>
  );
}

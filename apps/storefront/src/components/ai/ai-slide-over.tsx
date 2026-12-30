"use client";

import {
  Sheet,
  SheetContent,
  SheetDescription,
  SheetTitle,
} from "@/components/ui/sheet";
import { AiChat } from "./ai-chat";
import { useAiChat } from "./ai-chat-provider";

/** Global AI chat slide-over; closes on overlay click or Escape (Radix Dialog). */
export function AiSlideOver() {
  const { opened, closeChat } = useAiChat();
  return (
    <Sheet
      open={opened}
      onOpenChange={(next) => {
        if (!next) closeChat();
      }}
    >
      <SheetContent
        showDefaultHeader={false}
        className="flex w-full max-w-lg flex-col gap-0 p-0 sm:max-w-xl"
      >
        <SheetTitle className="sr-only">Klarone AI laptop recommender</SheetTitle>
        <SheetDescription className="sr-only">
          Ask in plain language and get up to three in-stock refurbished laptop
          recommendations with honest reasons.
        </SheetDescription>
        <AiChat variant="panel" onClose={closeChat} />
      </SheetContent>
    </Sheet>
  );
}

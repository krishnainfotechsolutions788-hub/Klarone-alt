"use client";

import {
  createContext,
  useCallback,
  useContext,
  useMemo,
  useRef,
  useState,
  type ReactNode,
} from "react";
import type {
  AiEntryPoint,
  AiFeedbackReasonCode,
  AiNoMatchReason,
  AiRecommendationCard,
  AiStreamEvent,
} from "@klarone/shared";
import { trackClientEvent } from "@/lib/analytics-client";
import {
  getAnonUserId,
  sendAiOutcome,
  storeAiAttribution,
} from "@/lib/ai/client";

export interface AiNoticeView {
  kind: "fallback" | "kill_switch" | "no_match" | "out_of_scope" | "pii" | "rate_limit";
  message: string;
}

export interface AiFeedbackState {
  rating: "up" | "down";
  reasons: AiFeedbackReasonCode[];
  submitted: boolean;
  pending: boolean;
  showReasons: boolean;
}

export interface AiChatMessageView {
  id: string;
  role: "user" | "assistant";
  text: string;
  cards: AiRecommendationCard[];
  notices: AiNoticeView[];
  chips: string[];
  followUps: string[];
  assumptions: string[];
  requirements: string[];
  noMatch: AiNoMatchReason | null;
  fallbackLevel: number | null;
  questionId: string | null;
  pending: boolean;
  error: string | null;
  feedbackError: string | null;
  turnId: string | null;
  feedback: Record<string, AiFeedbackState>;
}

export interface OpenAiChatOptions {
  entryPoint?: AiEntryPoint;
  prefill?: string;
  pageContext?: Record<string, unknown>;
}

export interface SendAiMessageOptions {
  entryPoint?: AiEntryPoint;
  pageContext?: Record<string, unknown>;
}

interface AiChatContextValue {
  opened: boolean;
  entryPoint: AiEntryPoint;
  pageContext: Record<string, unknown> | undefined;
  draft: string;
  setDraft: (value: string) => void;
  messages: AiChatMessageView[];
  sessionId: string | null;
  busy: boolean;
  requirements: string[];
  assumptions: string[];
  announcement: string;
  openChat: (options?: OpenAiChatOptions) => void;
  closeChat: () => void;
  resetChat: () => void;
  send: (message: string, options?: SendAiMessageOptions) => Promise<void>;
  retryLast: () => Promise<void>;
  submitFeedback: (
    messageId: string,
    productId: string,
    rating: "up" | "down"
  ) => Promise<void>;
  submitFeedbackReason: (
    messageId: string,
    productId: string,
    reasonCode: AiFeedbackReasonCode
  ) => Promise<void>;
  recordPdpClick: (card: AiRecommendationCard, turnId: string | null) => void;
  recordAddToCart: (card: AiRecommendationCard, turnId: string | null) => void;
}

const AiChatContext = createContext<AiChatContextValue | null>(null);

function newId(prefix: string): string {
  const random =
    typeof crypto !== "undefined" && typeof crypto.randomUUID === "function"
      ? crypto.randomUUID().replace(/-/g, "").slice(0, 16)
      : `${Date.now().toString(36)}${Math.random().toString(36).slice(2, 10)}`;
  return `${prefix}_${random}`;
}

function makeUserMessage(id: string, text: string): AiChatMessageView {
  return {
    id,
    role: "user",
    text,
    cards: [],
    notices: [],
    chips: [],
    followUps: [],
    assumptions: [],
    requirements: [],
    noMatch: null,
    fallbackLevel: null,
    questionId: null,
    pending: false,
    error: null,
    feedbackError: null,
    turnId: null,
    feedback: {},
  };
}

function makeAssistantMessage(id: string): AiChatMessageView {
  return {
    id,
    role: "assistant",
    text: "",
    cards: [],
    notices: [],
    chips: [],
    followUps: [],
    assumptions: [],
    requirements: [],
    noMatch: null,
    fallbackLevel: null,
    questionId: null,
    pending: true,
    error: null,
    feedbackError: null,
    turnId: null,
    feedback: {},
  };
}

interface FailedTurn {
  text: string;
  options: SendAiMessageOptions;
  assistantId: string;
}

function parseErrorPayload(text: string): { code?: string; message?: string } {
  try {
    const parsed = JSON.parse(text) as {
      error?: { code?: string; message?: string };
    };
    return {
      code: parsed?.error?.code,
      message: parsed?.error?.message,
    };
  } catch {
    return {};
  }
}

export function AiChatProvider({ children }: { children: ReactNode }) {
  const [opened, setOpened] = useState(false);
  const [entryPoint, setEntryPoint] = useState<AiEntryPoint>("direct");
  const [pageContext, setPageContext] = useState<Record<string, unknown> | undefined>(
    undefined
  );
  const [draft, setDraft] = useState("");
  const [messages, setMessages] = useState<AiChatMessageView[]>([]);
  const [sessionId, setSessionId] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const [requirements, setRequirements] = useState<string[]>([]);
  const [assumptions, setAssumptions] = useState<string[]>([]);
  const [announcement, setAnnouncement] = useState("");

  const messagesRef = useRef<AiChatMessageView[]>([]);
  const sessionIdRef = useRef<string | null>(null);
  const entryPointRef = useRef<AiEntryPoint>("direct");
  const busyRef = useRef(false);
  const lastFailedRef = useRef<FailedTurn | null>(null);

  const commitMessages = useCallback(
    (updater: (prev: AiChatMessageView[]) => AiChatMessageView[]) => {
      const next = updater(messagesRef.current);
      messagesRef.current = next;
      setMessages(next);
    },
    []
  );

  const patchAssistant = useCallback(
    (assistantId: string, patch: Partial<AiChatMessageView>) => {
      commitMessages((prev) =>
        prev.map((message) =>
          message.id === assistantId ? { ...message, ...patch } : message
        )
      );
    },
    [commitMessages]
  );

  const openChat = useCallback((options: OpenAiChatOptions = {}) => {
    const entry = options.entryPoint ?? "nav";
    entryPointRef.current = entry;
    setEntryPoint(entry);
    setPageContext(options.pageContext);
    if (options.prefill !== undefined) setDraft(options.prefill);
    setOpened(true);
    trackClientEvent("ai_chat_open", { entry_point: entry });
  }, []);

  const closeChat = useCallback(() => setOpened(false), []);

  const resetChat = useCallback(() => {
    messagesRef.current = [];
    setMessages([]);
    sessionIdRef.current = null;
    setSessionId(null);
    setRequirements([]);
    setAssumptions([]);
    setAnnouncement("");
    setDraft("");
    lastFailedRef.current = null;
  }, []);

  const runStream = useCallback(
    async (
      messageText: string,
      options: SendAiMessageOptions,
      assistantId: string
    ) => {
      let localSessionId = sessionIdRef.current;
      let localTurnId = "";
      let latestText = "";
      let sawDone = false;
      let lastAnnounceAt = 0;
      let streamError: string | null = null;

      const announce = (force: boolean) => {
        const now = performance.now();
        if (force || now - lastAnnounceAt >= 650) {
          lastAnnounceAt = now;
          setAnnouncement(latestText);
        }
      };

      const handleEvent = (event: AiStreamEvent) => {
        switch (event.type) {
          case "session": {
            localSessionId = event.session_id;
            localTurnId = event.turn_id;
            if (sessionIdRef.current !== event.session_id) {
              sessionIdRef.current = event.session_id;
              setSessionId(event.session_id);
            }
            patchAssistant(assistantId, { turnId: event.turn_id });
            break;
          }
          case "text": {
            latestText += event.delta;
            commitMessages((prev) =>
              prev.map((message) =>
                message.id === assistantId
                  ? { ...message, text: message.text + event.delta }
                  : message
              )
            );
            announce(false);
            break;
          }
          case "recommendation": {
            const card = event.card;
            commitMessages((prev) =>
              prev.map((message) => {
                if (message.id !== assistantId) return message;
                if (message.cards.some((item) => item.product_id === card.product_id)) {
                  return message;
                }
                return { ...message, cards: [...message.cards, card] };
              })
            );
            trackClientEvent("ai_recommendation_shown", {
              product_id: card.product_id,
              rank: card.rank,
              price_paise: card.price_paise,
            });
            if (localSessionId) {
              sendAiOutcome({
                session_id: localSessionId,
                turn_id: localTurnId || null,
                product_id: card.product_id,
                event_type: "card_impression",
                metadata: { rank: card.rank },
              });
            }
            break;
          }
          case "notice": {
            commitMessages((prev) =>
              prev.map((message) => {
                if (message.id !== assistantId) return message;
                if (
                  message.notices.some(
                    (notice) => notice.kind === event.kind && notice.message === event.message
                  )
                ) {
                  return message;
                }
                return {
                  ...message,
                  notices: [...message.notices, { kind: event.kind, message: event.message }],
                };
              })
            );
            break;
          }
          case "error": {
            streamError = event.message;
            patchAssistant(assistantId, { error: event.message });
            break;
          }
          case "done": {
            sawDone = true;
            patchAssistant(assistantId, {
              pending: false,
              chips: event.chips ?? [],
              followUps: event.follow_up_chips ?? [],
              assumptions: event.assumptions ?? [],
              requirements: event.requirements ?? [],
              noMatch: event.no_match ?? null,
              fallbackLevel:
                typeof event.fallback_level === "number" ? event.fallback_level : null,
              questionId: event.question_id ?? null,
            });
            setRequirements(event.requirements ?? []);
            setAssumptions(event.assumptions ?? []);
            announce(true);
            break;
          }
          default:
            break;
        }
      };

      try {
        const response = await fetch("/api/ai/chat", {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({
            session_id: localSessionId ?? undefined,
            message: messageText,
            anon_user_id: getAnonUserId(),
            entry_point: options.entryPoint ?? entryPointRef.current,
            ...(options.pageContext ? { page_context: options.pageContext } : {}),
          }),
        });

        const contentType = response.headers.get("content-type") ?? "";
        if (!response.ok || !contentType.includes("text/event-stream") || !response.body) {
          const raw = await response.text().catch(() => "");
          const parsed = parseErrorPayload(raw);
          const errorMessage =
            parsed.message ??
            "AI recommendations are temporarily unavailable. Please try again.";
          patchAssistant(assistantId, {
            pending: false,
            error: errorMessage,
          });
          trackClientEvent("ai_chat_error", {
            code: parsed.code ?? `http_${response.status}`,
            status: response.status,
          });
          return;
        }

        const reader = response.body.getReader();
        const decoder = new TextDecoder();
        let buffer = "";
        while (true) {
          const { done, value } = await reader.read();
          if (done) break;
          buffer += decoder.decode(value, { stream: true });
          let delimiter = buffer.indexOf("\n\n");
          while (delimiter >= 0) {
            const block = buffer.slice(0, delimiter);
            buffer = buffer.slice(delimiter + 2);
            delimiter = buffer.indexOf("\n\n");
            const dataLines = block
              .split(/\r?\n/)
              .filter((line) => line.startsWith("data:"))
              .map((line) => line.slice(5).trimStart());
            if (dataLines.length === 0) continue;
            const payload = dataLines.join("\n");
            try {
              handleEvent(JSON.parse(payload) as AiStreamEvent);
            } catch {
              // ignore malformed event frames
            }
          }
        }

        if (sawDone && !streamError) {
          lastFailedRef.current = null;
        } else if (!sawDone && !streamError) {
          patchAssistant(assistantId, {
            pending: false,
            error: "The response ended before it finished. Please try again.",
          });
        } else {
          patchAssistant(assistantId, { pending: false });
        }
      } catch (error) {
        console.error("[ai] chat request failed", error);
        patchAssistant(assistantId, {
          pending: false,
          error: "We couldn't reach Klarone. Check your connection and try again.",
        });
      } finally {
        patchAssistant(assistantId, { pending: false });
        busyRef.current = false;
        setBusy(false);
      }
    },
    [commitMessages, patchAssistant]
  );

  const send = useCallback(
    async (message: string, options: SendAiMessageOptions = {}) => {
      const text = message.trim();
      if (!text || busyRef.current) return;
      busyRef.current = true;
      setBusy(true);
      setDraft("");
      const assistantId = newId("a");
      lastFailedRef.current = { text, options, assistantId };
      setAnnouncement("");
      commitMessages((prev) => [
        ...prev,
        makeUserMessage(newId("u"), text),
        makeAssistantMessage(assistantId),
      ]);
      trackClientEvent("ai_message_sent", {
        entry_point: options.entryPoint ?? entryPointRef.current,
        length: text.length,
      });
      await runStream(text, options, assistantId);
    },
    [commitMessages, runStream]
  );

  const retryLast = useCallback(async () => {
    const failed = lastFailedRef.current;
    if (!failed || busyRef.current) return;
    busyRef.current = true;
    setBusy(true);
    setAnnouncement("");
    commitMessages((prev) =>
      prev.map((message) =>
        message.id === failed.assistantId
          ? {
              ...makeAssistantMessage(failed.assistantId),
            }
          : message
      )
    );
    await runStream(failed.text, failed.options, failed.assistantId);
  }, [commitMessages, runStream]);

  const postFeedback = useCallback(
    async (
      messageId: string,
      productId: string,
      rating: "up" | "down",
      reasonCodes: AiFeedbackReasonCode[]
    ) => {
      const sid = sessionIdRef.current;
      if (!sid) return;
      const message = messagesRef.current.find((entry) => entry.id === messageId);
      const turnId = message?.turnId ?? null;
      try {
        const response = await fetch("/api/ai/feedback", {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({
            session_id: sid,
            turn_id: turnId,
            product_id: productId,
            rating,
            reason_codes: reasonCodes,
          }),
        });
        if (!response.ok) throw new Error(`feedback failed (${response.status})`);
        commitMessages((prev) =>
          prev.map((entry) => {
            if (entry.id !== messageId) return entry;
            const current = entry.feedback[productId];
            return {
              ...entry,
              feedbackError: null,
              feedback: {
                ...entry.feedback,
                [productId]: {
                  rating,
                  reasons: reasonCodes,
                  submitted: true,
                  pending: false,
                  showReasons: current?.showReasons ?? false,
                },
              },
            };
          })
        );
        trackClientEvent("ai_feedback", {
          product_id: productId,
          rating,
          reason_codes: reasonCodes.join(","),
        });
      } catch (error) {
        console.warn("[ai] feedback failed", error);
        commitMessages((prev) =>
          prev.map((entry) => {
            if (entry.id !== messageId) return entry;
            const current = entry.feedback[productId];
            if (!current) return entry;
            return {
              ...entry,
              feedbackError: "Couldn't save feedback right now.",
              feedback: {
                ...entry.feedback,
                [productId]: { ...current, pending: false },
              },
            };
          })
        );
      }
    },
    [commitMessages]
  );

  const submitFeedback = useCallback(
    async (messageId: string, productId: string, rating: "up" | "down") => {
      const message = messagesRef.current.find((entry) => entry.id === messageId);
      const existing = message?.feedback[productId];
      if (existing?.pending) return;
      commitMessages((prev) =>
        prev.map((entry) => {
          if (entry.id !== messageId) return entry;
          return {
            ...entry,
            feedback: {
              ...entry.feedback,
              [productId]: {
                rating,
                reasons: [],
                submitted: false,
                pending: true,
                showReasons: rating === "down",
              },
            },
          };
        })
      );
      await postFeedback(messageId, productId, rating, []);
    },
    [commitMessages, postFeedback]
  );

  const submitFeedbackReason = useCallback(
    async (messageId: string, productId: string, reasonCode: AiFeedbackReasonCode) => {
      const message = messagesRef.current.find((entry) => entry.id === messageId);
      const existing = message?.feedback[productId];
      if (!existing || existing.pending) return;
      commitMessages((prev) =>
        prev.map((entry) => {
          if (entry.id !== messageId) return entry;
          return {
            ...entry,
            feedback: {
              ...entry.feedback,
              [productId]: { ...existing, pending: true, showReasons: false },
            },
          };
        })
      );
      await postFeedback(messageId, productId, "down", [reasonCode]);
    },
    [commitMessages, postFeedback]
  );

  const recordPdpClick = useCallback(
    (card: AiRecommendationCard, turnId: string | null) => {
      const sid = sessionIdRef.current;
      if (sid) {
        storeAiAttribution({
          ai_session_id: sid,
          ai_turn_id: turnId,
          product_id: card.product_id,
          variant_id: card.variant_id,
        });
        sendAiOutcome({
          session_id: sid,
          turn_id: turnId,
          product_id: card.product_id,
          event_type: "pdp_click",
        });
      }
      trackClientEvent("ai_pdp_click", {
        product_id: card.product_id,
        rank: card.rank,
      });
    },
    []
  );

  const recordAddToCart = useCallback(
    (card: AiRecommendationCard, turnId: string | null) => {
      const sid = sessionIdRef.current;
      if (sid) {
        sendAiOutcome({
          session_id: sid,
          turn_id: turnId,
          product_id: card.product_id,
          event_type: "add_to_cart",
        });
      }
      trackClientEvent("ai_add_to_cart", {
        product_id: card.product_id,
        rank: card.rank,
        price_paise: card.price_paise,
      });
    },
    []
  );

  const value = useMemo<AiChatContextValue>(
    () => ({
      opened,
      entryPoint,
      pageContext,
      draft,
      setDraft,
      messages,
      sessionId,
      busy,
      requirements,
      assumptions,
      announcement,
      openChat,
      closeChat,
      resetChat,
      send,
      retryLast,
      submitFeedback,
      submitFeedbackReason,
      recordPdpClick,
      recordAddToCart,
    }),
    [
      opened,
      entryPoint,
      pageContext,
      draft,
      messages,
      sessionId,
      busy,
      requirements,
      assumptions,
      announcement,
      openChat,
      closeChat,
      resetChat,
      send,
      retryLast,
      submitFeedback,
      submitFeedbackReason,
      recordPdpClick,
      recordAddToCart,
    ]
  );

  return <AiChatContext.Provider value={value}>{children}</AiChatContext.Provider>;
}

export function useAiChat(): AiChatContextValue {
  const context = useContext(AiChatContext);
  if (!context) {
    throw new Error("useAiChat must be used within an AiChatProvider");
  }
  return context;
}

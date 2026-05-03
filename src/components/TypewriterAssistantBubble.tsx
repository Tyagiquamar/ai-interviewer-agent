"use client";

import { ChatBubble } from "@/components/ChatBubble";
import { useEffect, useRef, useState } from "react";

type Props = {
  messageId: string;
  content: string;
  animate: boolean;
  interviewerName?: string;
  onAnimationComplete?: () => void;
  onProgress?: () => void;
};

export function TypewriterAssistantBubble({
  messageId,
  content,
  animate,
  interviewerName,
  onAnimationComplete,
  onProgress,
}: Props) {
  const [shown, setShown] = useState(() => (animate ? "" : content));
  const completeRef = useRef(onAnimationComplete);
  const progressRef = useRef(onProgress);

  useEffect(() => {
    completeRef.current = onAnimationComplete;
    progressRef.current = onProgress;
  }, [onAnimationComplete, onProgress]);

  useEffect(() => {
    if (!animate) {
      void Promise.resolve().then(() => setShown(content));
      return;
    }

    void Promise.resolve().then(() => setShown(""));

    let cancelled = false;
    const full = content;
    if (!full.length) {
      void Promise.resolve().then(() => completeRef.current?.());
      return;
    }

    const tickMs = 28;
    const charsPerTick = Math.max(
      1,
      Math.min(2, Math.ceil(full.length / 180)),
    );

    let i = 0;
    let intervalId = 0;

    const startId = window.setTimeout(() => {
      intervalId = window.setInterval(() => {
        if (cancelled) return;
        i += charsPerTick;
        if (i >= full.length) {
          setShown(full);
          window.clearInterval(intervalId);
          completeRef.current?.();
        } else {
          setShown(full.slice(0, i));
          progressRef.current?.();
        }
      }, tickMs);
    }, 0);

    return () => {
      cancelled = true;
      window.clearTimeout(startId);
      window.clearInterval(intervalId);
    };
  }, [messageId, content, animate]);

  const stillTyping = animate && shown.length < content.length;

  return (
    <ChatBubble
      role="assistant"
      content={shown}
      showTypingCursor={stillTyping}
      interviewerName={interviewerName}
    />
  );
}

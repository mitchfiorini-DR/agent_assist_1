import { type PropsWithChildren, useEffect, useRef } from 'react';
import { ChatMessages } from './chat-messages';
import { ChatTextInput } from './chat-input';
import { ChatProgress } from './chat-progress';
import { useChatContext } from '@/components/block/chat/hooks/use-chat-context';
import { ScrollArea } from '@/components/ui/scroll-area';
import { type MessageResponse, type ChatStateEvent } from './types';
import { cn } from '@/lib/utils';

export type ChatProps = {
  initialMessages?: MessageResponse[];
} & PropsWithChildren;

const THRESHOLD = 100;

export function useChatScroll({
  chatId,
  events,
  enabled = true,
}: {
  chatId: string;
  events: ChatStateEvent[];
  enabled?: boolean;
}) {
  const scrollContainerRef = useRef<HTMLDivElement>(null);
  const shouldAutoscrollRef = useRef<boolean>(true);

  const onChatScroll = () => {
    if (!scrollContainerRef.current || !events.length) {
      return;
    }
    const { scrollTop, scrollHeight, clientHeight } = scrollContainerRef.current;
    const distanceFromBottom = scrollHeight - scrollTop - clientHeight;
    shouldAutoscrollRef.current = distanceFromBottom <= THRESHOLD;
  };

  useEffect(() => {
    const el = scrollContainerRef.current;
    if (!el || !enabled) {
      return;
    }
    const handleScroll = () => {
      const { scrollTop, scrollHeight, clientHeight } = el;
      const distanceFromBottom = scrollHeight - scrollTop - clientHeight;
      shouldAutoscrollRef.current = distanceFromBottom <= THRESHOLD;
    };
    el.addEventListener('scroll', handleScroll, { passive: true });
    return () => el.removeEventListener('scroll', handleScroll);
  }, [enabled, chatId, events.length]);

  useEffect(() => {
    const el = scrollContainerRef.current;
    if (!el || !enabled) {
      return;
    }
    const content = el.firstElementChild;
    if (!content) {
      return;
    }
    const observer = new ResizeObserver(() => {
      if (shouldAutoscrollRef.current) {
        el.scrollTop = el.scrollHeight;
      }
    });
    observer.observe(content);
    return () => observer.disconnect();
  }, [enabled, chatId]);

  useEffect(() => {
    if (!enabled) {
      return;
    }
    const el = scrollContainerRef.current;
    if (!el) {
      return;
    }
    const scrollToBottom = () => {
      el.scrollTop = el.scrollHeight;
    };
    scrollToBottom();
    requestAnimationFrame(scrollToBottom);
  }, [chatId, enabled]);

  useEffect(() => {
    if (!enabled) {
      return;
    }
    if (!scrollContainerRef.current || !shouldAutoscrollRef.current) {
      return;
    }
    const el = scrollContainerRef.current;
    const scrollToBottom = () => {
      el.scrollTop = el.scrollHeight;
    };
    scrollToBottom();
    requestAnimationFrame(scrollToBottom);
  }, [events, enabled]);

  return { scrollContainerRef, onChatScroll };
}

export function Chat({ initialMessages, children }: ChatProps) {
  const {
    chatId,
    sendTextMessage,
    userInput,
    setUserInput,
    combinedEvents,
    progress,
    deleteProgress,
    isLoadingHistory,
    setInitialMessages,
    isAgentRunning,
  } = useChatContext();
  useEffect(() => {
    if (initialMessages) {
      setInitialMessages(initialMessages);
    }
  }, []);

  const { scrollContainerRef, onChatScroll } = useChatScroll({
    chatId,
    events: combinedEvents,
    enabled: !children,
  });

  return (
    <div
      className={cn(
        'flex min-h-0 min-w-0 flex-col',
        children ? 'h-full flex-1' : 'size-full gap-4 p-2'
      )}
    >
      {children || (
        <>
          <ScrollArea
            className="mb-5 min-h-0 w-full flex-1"
            scrollViewportRef={scrollContainerRef}
            onWheel={onChatScroll}
          >
            <div className="w-full justify-self-center">
              <ChatMessages
                isLoading={isLoadingHistory}
                messages={combinedEvents}
                chatId={chatId}
              />
              <ChatProgress progress={progress || {}} deleteProgress={deleteProgress} />
            </div>
          </ScrollArea>

          <ChatTextInput
            userInput={userInput}
            setUserInput={setUserInput}
            onSubmit={sendTextMessage}
            runningAgent={isAgentRunning}
          />
        </>
      )}
    </div>
  );
}

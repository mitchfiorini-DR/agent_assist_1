'use client';
import React, { useEffect, useMemo, useRef } from 'react';
import { useParams } from 'react-router-dom';
import { v4 as uuid } from 'uuid';
import { Bot, Loader2, Sparkles } from 'lucide-react';
import { Skeleton } from '@/components/ui/skeleton';
import { Badge } from '@/components/ui/badge';
import {
  Chat,
  useChatScroll,
  useChatContext,
  ChatMessages,
  ChatProgress,
  ChatTextInput,
  ChatError,
  ChatMessageMemo,
  StepEvent,
  ThinkingEvent,
  ChatProvider,
  StartNewChat,
} from '@/components/block/chat';
import {
  isErrorStateEvent,
  isMessageStateEvent,
  isStepStateEvent,
  isThinkingEvent,
} from '@/components/block/chat/types';
import { type MessageResponse } from '@/api/chat/types';
import { ScrollArea } from '@/components/ui/scroll-area';
import { useMainLayout } from '@/components/block/chat/main-layout-context';
import { ChatSuggestions } from '@/components/atp/chat-suggestions';
import { Separator } from '@/components/ui/separator';
import { consumeChatPrompt } from '@/lib/atp-chat-prompt';

const initialMessages: MessageResponse[] = [
  {
    id: uuid(),
    role: 'assistant',
    content: {
      format: 2,
      parts: [
        {
          type: 'text',
          text: `Hello — I'm your **ATP analysis assistant**. Upload a CSV on the Dashboard, then ask me about fulfillment errors, transfer recommendations, or draft action emails.`,
        },
      ],
    },
    createdAt: new Date(),
    type: 'initial',
  },
];

export function ChatImplementation({ chatId }: { chatId: string }) {
  const {
    sendTextMessage,
    userInput,
    setUserInput,
    combinedEvents,
    progress,
    deleteProgress,
    isLoadingHistory,
    isAgentRunning,
  } = useChatContext();

  const pendingPromptSent = useRef(false);
  useEffect(() => {
    if (pendingPromptSent.current || isLoadingHistory || isAgentRunning) {
      return;
    }
    const prompt = consumeChatPrompt(chatId);
    if (!prompt) {
      return;
    }
    pendingPromptSent.current = true;
    void sendTextMessage(prompt);
  }, [chatId, isLoadingHistory, isAgentRunning, sendTextMessage]);

  const { scrollContainerRef, onChatScroll } = useChatScroll({
    chatId,
    events: combinedEvents,
  });

  const messageCount = useMemo(
    () => combinedEvents.filter(isMessageStateEvent).length,
    [combinedEvents]
  );
  const showSuggestions = !isLoadingHistory && messageCount <= 1;

  return (
    <Chat initialMessages={initialMessages}>
      <div className="flex h-full min-h-0 flex-1 flex-col">
        <header className="shrink-0 border-b bg-gradient-to-r from-muted/40 via-background to-muted/20 px-6 py-4">
          <div className="mx-auto flex w-full max-w-3xl items-start justify-between gap-4">
            <div className="space-y-1">
              <div className="flex items-center gap-2">
                <div className="bg-primary/10 text-primary flex size-8 items-center justify-center rounded-lg">
                  <Bot className="size-4" />
                </div>
                <h1 className="text-lg font-semibold tracking-tight">ATP Assistant</h1>
              </div>
              <p className="text-muted-foreground text-sm">
                Ask about flagged orders, resolution paths, and operations emails.
              </p>
            </div>
            {isAgentRunning ? (
              <Badge variant="secondary" className="gap-1.5">
                <Loader2 className="size-3 animate-spin" />
                Analyzing
              </Badge>
            ) : (
              <Badge variant="outline" className="gap-1.5">
                <Sparkles className="size-3" />
                Ready
              </Badge>
            )}
          </div>
        </header>

        <div className="relative min-h-0 flex-1 overflow-hidden">
          <ScrollArea
            className="h-full"
            scrollViewportRef={scrollContainerRef}
            onWheel={onChatScroll}
          >
            <div className="mx-auto flex w-full max-w-3xl flex-col gap-4 px-4 py-6 pb-8 md:px-6">
              <ChatMessages isLoading={isLoadingHistory} messages={combinedEvents} chatId={chatId}>
                {combinedEvents &&
                  combinedEvents.map(m => {
                    if (isErrorStateEvent(m)) {
                      return <ChatError key={m.value.id} {...m.value} />;
                    }
                    if (isMessageStateEvent(m)) {
                      return <ChatMessageMemo key={m.value.id} {...m.value} />;
                    }
                    if (isStepStateEvent(m)) {
                      return <StepEvent key={m.value.id} {...m.value} />;
                    }
                    if (isThinkingEvent(m)) {
                      return <ThinkingEvent key={m.type} />;
                    }
                  })}
              </ChatMessages>
              <ChatProgress progress={progress || {}} deleteProgress={deleteProgress} />
              {showSuggestions ? (
                <ChatSuggestions
                  disabled={isAgentRunning}
                  onSelect={prompt => void sendTextMessage(prompt)}
                />
              ) : null}
            </div>
          </ScrollArea>
        </div>

        <div className="bg-muted/20 shrink-0 border-t px-4 py-4 md:px-6">
          <div className="mx-auto w-full max-w-3xl space-y-2">
            <p className="text-muted-foreground text-xs">
              Press Enter to send · Shift+Enter for a new line
            </p>
            <div className="bg-background rounded-xl border p-2 shadow-sm">
              <ChatTextInput
                userInput={userInput}
                setUserInput={setUserInput}
                onSubmit={sendTextMessage}
                runningAgent={isAgentRunning}
              />
            </div>
          </div>
        </div>
      </div>
    </Chat>
  );
}

export const ChatPage: React.FC = () => {
  const { chatId } = useParams<{ chatId: string }>();
  const { hasChat, isNewChat, isLoadingChats, addChatHandler, refetchChats } = useMainLayout();

  if (!chatId) {
    return null;
  }

  if (isLoadingChats) {
    return (
      <div className="flex h-full flex-1 flex-col gap-4 p-6">
        <Skeleton className="h-14 w-full max-w-3xl" />
        <Separator />
        <Skeleton className="h-24 w-full max-w-3xl" />
        <Skeleton className="h-24 w-full max-w-3xl" />
        <Skeleton className="h-24 w-full max-w-3xl" />
      </div>
    );
  }

  if (!hasChat) {
    return <StartNewChat createChat={addChatHandler} />;
  }

  return (
    <div className="flex h-full min-h-0 flex-1 flex-col overflow-hidden">
      <ChatProvider
        chatId={chatId}
        runInBackground={true}
        isNewChat={isNewChat}
        refetchChats={refetchChats}
      >
        <ChatImplementation chatId={chatId} />
      </ChatProvider>
    </div>
  );
};

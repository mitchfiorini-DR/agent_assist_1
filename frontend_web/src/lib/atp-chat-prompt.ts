const STORAGE_KEY = 'atp-pending-chat-prompt';

export function queueChatPrompt(chatId: string, message: string) {
  sessionStorage.setItem(STORAGE_KEY, JSON.stringify({ chatId, message }));
}

export function consumeChatPrompt(chatId: string): string | null {
  const raw = sessionStorage.getItem(STORAGE_KEY);
  if (!raw) {
    return null;
  }
  try {
    const parsed = JSON.parse(raw) as { chatId: string; message: string };
    if (parsed.chatId !== chatId) {
      return null;
    }
    sessionStorage.removeItem(STORAGE_KEY);
    return parsed.message;
  } catch {
    return null;
  }
}

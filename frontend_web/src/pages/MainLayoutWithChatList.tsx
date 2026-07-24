import { useLayoutEffect } from 'react';
import { Link, Outlet, useNavigate, useParams, useMatch } from 'react-router-dom';
import { LayoutDashboard, MessageSquareText, Route, Settings, Table2 } from 'lucide-react';
import { ChatSidebar } from '@/components/block/chat/chat-sidebar';
import { useChatList } from '@/components/block/chat/hooks/use-chat-list';
import { MainLayoutProvider } from '@/components/block/chat/main-layout-context';
import { SidebarMenuButton, SidebarMenuItem } from '@/components/ui/sidebar';
import { PATHS } from '@/constants/path';
import { useTranslation } from '@/lib/i18n';

export function MainLayout() {
  const { chatId = '' } = useParams<{ chatId?: string }>();
  const navigate = useNavigate();

  const setChatIdHandler = (id: string) => {
    navigate(`/chat/${id}`);
  };

  const { t } = useTranslation();
  const isChatEmptyPage = useMatch('/chat');
  const isChatSelectedPage = useMatch('/chat/:chatId');
  const isChat = isChatEmptyPage || isChatSelectedPage;
  const matchSettings = useMatch(`${PATHS.SETTINGS.ROOT}/*`);
  const matchDashboard = useMatch(PATHS.DASHBOARD);
  const matchRecords = useMatch(PATHS.RECORDS);
  const matchResolution = useMatch(PATHS.RESOLUTION);

  const {
    hasChat,
    isNewChat,
    chats,
    isLoadingChats,
    addChatHandler,
    deleteChatHandler,
    isDeletingChat,
    refetchChats,
  } = useChatList({
    chatId,
    setChatId: setChatIdHandler,
    showStartChat: !chatId,
  });

  useLayoutEffect(() => {
    if (isLoadingChats || !chats || chats?.find(c => c.id === chatId)) {
      return;
    }
    if (!isChat) {
      return;
    }
    if (!chats.length) {
      addChatHandler();
    } else {
      setChatIdHandler(chats[0].id);
    }
  }, [chats, isLoadingChats, isChat, chatId]);

  return (
    <div className="flex h-svh w-full flex-row">
      <ChatSidebar
        isLoading={isLoadingChats}
        chatId={chatId}
        chats={chats}
        onChatCreate={addChatHandler}
        onChatSelect={setChatIdHandler}
        onChatDelete={deleteChatHandler}
        isDeletingChat={isDeletingChat}
        topMenuitem={
          <>
            <SidebarMenuItem key="open-dashboard">
              <SidebarMenuButton disabled={isLoadingChats} asChild isActive={!!matchDashboard}>
                <Link to={PATHS.DASHBOARD}>
                  <LayoutDashboard />
                  <span>Dashboard</span>
                </Link>
              </SidebarMenuButton>
            </SidebarMenuItem>
            <SidebarMenuItem key="open-records">
              <SidebarMenuButton disabled={isLoadingChats} asChild isActive={!!matchRecords}>
                <Link to={PATHS.RECORDS}>
                  <Table2 />
                  <span>ATP Records</span>
                </Link>
              </SidebarMenuButton>
            </SidebarMenuItem>
            <SidebarMenuItem key="open-chat">
              <SidebarMenuButton disabled={isLoadingChats} asChild isActive={!!isChat}>
                <Link to={PATHS.CHAT_EMPTY}>
                  <MessageSquareText />
                  <span>Chat</span>
                </Link>
              </SidebarMenuButton>
            </SidebarMenuItem>
            <SidebarMenuItem key="open-resolution">
              <SidebarMenuButton disabled={isLoadingChats} asChild isActive={!!matchResolution}>
                <Link to={PATHS.RESOLUTION}>
                  <Route />
                  <span>Resolution</span>
                </Link>
              </SidebarMenuButton>
            </SidebarMenuItem>
            <SidebarMenuItem key="open-settings">
              <SidebarMenuButton disabled={isLoadingChats} asChild isActive={!!matchSettings}>
                <Link to={PATHS.SETTINGS.ROOT}>
                  <Settings />
                  <span>{t('App Settings')}</span>
                </Link>
              </SidebarMenuButton>
            </SidebarMenuItem>
          </>
        }
      />
      <MainLayoutProvider
        value={{
          hasChat,
          isNewChat,
          isLoadingChats,
          addChatHandler,
          refetchChats,
        }}
      >
        <main className="flex min-h-0 min-w-0 flex-1 flex-col overflow-hidden">
          <Outlet />
        </main>
      </MainLayoutProvider>
    </div>
  );
}

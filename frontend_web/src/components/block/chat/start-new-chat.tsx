import { Button } from '@/components/ui/button';
import { Bot, MessageSquarePlus } from 'lucide-react';
import { useTranslation } from '@/lib/i18n';

export function StartNewChat({ createChat }: { createChat: () => void }) {
  const { t } = useTranslation();

  return (
    <section className="flex min-h-full flex-1 items-center justify-center bg-gradient-to-b from-muted/30 to-background px-6 py-12">
      <div className="flex w-full max-w-lg flex-col items-center gap-6 rounded-2xl border bg-card px-8 py-10 text-center shadow-sm">
        <div className="bg-primary/10 text-primary flex size-14 items-center justify-center rounded-2xl">
          <Bot className="size-7" />
        </div>
        <div className="space-y-2">
          <p className="text-xl font-semibold tracking-tight">{t('No chats selected')}</p>
          <p className="text-muted-foreground text-sm leading-relaxed">
            {t('Choose an existing conversation in the sidebar or start a new chat to begin.')}
          </p>
        </div>
        <Button size="lg" className="gap-2" onClick={createChat}>
          <MessageSquarePlus className="size-4" />
          {t('Start a new chat')}
        </Button>
      </div>
    </section>
  );
}

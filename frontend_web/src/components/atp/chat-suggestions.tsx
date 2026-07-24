import { ArrowRight, Mail, Search, TriangleAlert } from 'lucide-react';
import { Button } from '@/components/ui/button';
import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/card';

const SUGGESTIONS = [
  {
    icon: TriangleAlert,
    label: 'Summarize errors',
    prompt: 'Summarize all orders that cannot be completed and the top recommended actions.',
  },
  {
    icon: Search,
    label: 'Drill into an order',
    prompt: 'Show details for the highest-priority error order and explain the recommended transfer.',
  },
  {
    icon: Mail,
    label: 'Draft action email',
    prompt: 'Draft a concise action email for the operations team about the top fulfillment errors.',
  },
] as const;

export function ChatSuggestions({
  onSelect,
  disabled,
}: {
  onSelect: (prompt: string) => void;
  disabled?: boolean;
}) {
  return (
    <Card className="border-dashed bg-muted/20 shadow-none">
      <CardHeader className="pb-3">
        <CardTitle className="text-base font-medium">Suggested prompts</CardTitle>
      </CardHeader>
      <CardContent className="grid gap-2 sm:grid-cols-3">
        {SUGGESTIONS.map(({ icon: Icon, label, prompt }) => (
          <Button
            key={label}
            variant="outline"
            className="h-auto justify-start gap-3 px-4 py-3 text-left whitespace-normal"
            disabled={disabled}
            onClick={() => onSelect(prompt)}
          >
            <Icon className="text-primary mt-0.5 size-4 shrink-0" />
            <span className="flex min-w-0 flex-1 flex-col gap-1">
              <span className="font-medium">{label}</span>
              <span className="text-muted-foreground line-clamp-2 text-xs font-normal">
                {prompt}
              </span>
            </span>
            <ArrowRight className="size-4 shrink-0 opacity-50" />
          </Button>
        ))}
      </CardContent>
    </Card>
  );
}

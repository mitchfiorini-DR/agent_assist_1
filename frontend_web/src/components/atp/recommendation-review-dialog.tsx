import { useEffect, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { v4 as uuid } from 'uuid';
import { Loader2, Mail, MessageSquare } from 'lucide-react';
import { Alert, AlertDescription } from '@/components/ui/alert';
import { Button } from '@/components/ui/button';
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from '@/components/ui/dialog';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { Separator } from '@/components/ui/separator';
import { Textarea } from '@/components/ui/textarea';
import { SupplyStatusBadge } from '@/components/atp/severity';
import { useIssueRecordReview } from '@/api/atp/review-hooks';
import { useSendAtpEmail } from '@/api/atp/hooks';
import type { IssueRecordReviewKey, RecommendationReviewResponse } from '@/api/atp/types';
import { PATHS } from '@/constants/path';
import { queueChatPrompt } from '@/lib/atp-chat-prompt';

export function RecommendationReviewDialog({
  issue,
  open,
  onOpenChange,
}: {
  issue: IssueRecordReviewKey | null;
  open: boolean;
  onOpenChange: (open: boolean) => void;
}) {
  const navigate = useNavigate();
  const { data, isLoading, isError, error, refetch } = useIssueRecordReview(open ? issue : null);
  const sendEmailMutation = useSendAtpEmail();
  const [sendOpen, setSendOpen] = useState(false);
  const [recipient, setRecipient] = useState('');
  const [subject, setSubject] = useState('');
  const [body, setBody] = useState('');
  const [sendError, setSendError] = useState<string | null>(null);
  const [sendSuccess, setSendSuccess] = useState(false);

  useEffect(() => {
    if (!open) {
      setSendOpen(false);
      setRecipient('');
      setSubject('');
      setBody('');
      setSendError(null);
      setSendSuccess(false);
    }
  }, [open]);

  useEffect(() => {
    if (data?.email) {
      setSubject(data.email.subject);
      setBody(data.email.body);
    }
  }, [data?.email?.subject, data?.email?.body]);

  function openSendEmail() {
    if (!data) {
      return;
    }
    setSubject(data.email.subject);
    setBody(data.email.body);
    setSendError(null);
    setSendSuccess(false);
    setSendOpen(true);
  }

  function startChat() {
    if (!data) {
      return;
    }
    const chatId = uuid();
    queueChatPrompt(chatId, buildReviewChatPrompt(data));
    onOpenChange(false);
    navigate(PATHS.CHAT.replace(':chatId', chatId));
  }

  async function handleSendEmail() {
    setSendError(null);
    setSendSuccess(false);
    if (!recipient.trim() || !recipient.includes('@')) {
      setSendError('Enter a valid email address.');
      return;
    }
    try {
      await sendEmailMutation.mutateAsync({
        recipient: recipient.trim(),
        subject: subject.trim(),
        body,
      });
      setSendSuccess(true);
    } catch (err) {
      setSendError(err instanceof Error ? err.message : 'Failed to send email.');
    }
  }

  return (
    <>
      <Dialog open={open} onOpenChange={onOpenChange}>
        <DialogContent className="flex max-h-[min(90vh,800px)] max-w-2xl flex-col gap-0 overflow-hidden p-0">
          <DialogHeader className="shrink-0 border-b px-6 py-4">
            <DialogTitle>Recommendation Review</DialogTitle>
            <DialogDescription>
              {data
                ? `SO ${data.details.sales_order} · ${data.details.material}`
                : 'Review suggested actions and draft email from the active report.'}
            </DialogDescription>
          </DialogHeader>

          <div className="min-h-0 flex-1 overflow-y-auto overscroll-contain">
            <div className="space-y-5 px-6 py-4">
              {isLoading ? (
                <div className="text-muted-foreground flex items-center gap-2 py-8 text-sm">
                  <Loader2 className="size-4 animate-spin" />
                  Generating recommendation…
                </div>
              ) : null}

              {isError ? (
                <Alert variant="destructive">
                  <AlertDescription>
                    {error instanceof Error ? error.message : 'Unable to load recommendation review.'}
                  </AlertDescription>
                  <Button variant="outline" size="sm" className="mt-3" onClick={() => void refetch()}>
                    Retry
                  </Button>
                </Alert>
              ) : null}

              {data ? (
                <>
                  <section className="space-y-2">
                    <h3 className="text-sm font-semibold">Recommended action</h3>
                    <p className="text-sm leading-relaxed break-words text-pretty">{data.details.primary_action}</p>
                  </section>

                  <section className="space-y-2">
                    <h3 className="text-sm font-semibold">Order details</h3>
                    <div className="bg-muted/30 grid gap-2 rounded-lg border p-4 text-sm sm:grid-cols-2">
                      <DetailRow label="Sales Order" value={data.details.sales_order} mono />
                      <DetailRow label="Plant" value={data.details.plant_description} />
                      <DetailRow label="Material" value={data.details.material} mono />
                      <DetailRow label="Destination" value={data.details.destination} />
                      <DetailRow
                        label="Avail.Qty"
                        value={formatQty(data.details.avail_qty)}
                        highlight={
                          data.details.avail_qty !== null && data.details.avail_qty <= 0
                        }
                      />
                      <DetailRow label="Open Qty" value={formatQty(data.details.open_qty)} />
                      <DetailRow label="Delivery" value={data.details.delivery_date} />
                      <div className="flex items-center gap-2">
                        <span className="text-muted-foreground text-xs">Status</span>
                        {data.details.avail_qty !== null && data.details.open_qty !== null ? (
                          <SupplyStatusBadge
                            record={{
                              avail_qty: data.details.avail_qty,
                              open_qty: data.details.open_qty,
                            }}
                          />
                        ) : (
                          <span>—</span>
                        )}
                      </div>
                    </div>
                  </section>

                  {data.suggested_actions.length > 0 ? (
                    <section className="space-y-2">
                      <h3 className="text-sm font-semibold">Suggested actions</h3>
                      <ol className="list-decimal space-y-1.5 pl-5 text-sm leading-relaxed break-words text-pretty">
                        {data.suggested_actions.map((action, index) => (
                          <li key={index} className="break-words text-pretty">
                            {action}
                          </li>
                        ))}
                      </ol>
                    </section>
                  ) : null}

                  <Separator />

                  <section className="space-y-2">
                    <h3 className="text-sm font-semibold">Draft email</h3>
                    <p className="text-muted-foreground text-xs">
                      Assumes the recommended action above will be taken.
                    </p>
                    <div className="space-y-2 rounded-lg border p-4 text-sm">
                      <p>
                        <span className="text-muted-foreground">Subject: </span>
                        {data.email.subject}
                      </p>
                      <div className="bg-muted/40 mt-1 max-h-40 overflow-y-auto rounded-md p-3 font-sans text-sm leading-relaxed break-words whitespace-pre-line text-pretty">
                        {data.email.body}
                      </div>
                    </div>
                  </section>
                </>
              ) : null}
            </div>
          </div>

          {data ? (
            <DialogFooter className="shrink-0 border-t px-6 py-4 sm:justify-between">
              <Button variant="outline" onClick={() => onOpenChange(false)}>
                Close
              </Button>
              <div className="flex flex-wrap gap-2">
                <Button variant="secondary" onClick={startChat}>
                  <MessageSquare className="size-4" />
                  Start chat
                </Button>
                <Button onClick={openSendEmail}>
                  <Mail className="size-4" />
                  Send email
                </Button>
              </div>
            </DialogFooter>
          ) : null}
        </DialogContent>
      </Dialog>

      <Dialog open={sendOpen} onOpenChange={setSendOpen}>
        <DialogContent className="max-w-lg">
          <DialogHeader>
            <DialogTitle>Send email</DialogTitle>
            <DialogDescription>
              Enter a recipient and edit the message before sending.
            </DialogDescription>
          </DialogHeader>
          <div className="space-y-4">
            <div className="space-y-2">
              <Label htmlFor="atp-email-recipient">Recipient</Label>
              <Input
                id="atp-email-recipient"
                type="email"
                placeholder="name@company.com"
                value={recipient}
                onChange={event => setRecipient(event.target.value)}
              />
            </div>
            <div className="space-y-2">
              <Label htmlFor="atp-email-subject">Subject</Label>
              <Input
                id="atp-email-subject"
                value={subject}
                onChange={event => setSubject(event.target.value)}
              />
            </div>
            <div className="space-y-2">
              <Label htmlFor="atp-email-body">Message</Label>
              <Textarea
                id="atp-email-body"
                className="min-h-[200px]"
                value={body}
                onChange={event => setBody(event.target.value)}
              />
            </div>
            {sendError ? (
              <Alert variant="destructive">
                <AlertDescription>{sendError}</AlertDescription>
              </Alert>
            ) : null}
            {sendSuccess ? (
              <Alert>
                <AlertDescription>Email sent successfully.</AlertDescription>
              </Alert>
            ) : null}
          </div>
          <DialogFooter>
            <Button variant="outline" onClick={() => setSendOpen(false)}>
              Cancel
            </Button>
            <Button
              disabled={sendEmailMutation.isPending || sendSuccess}
              onClick={() => void handleSendEmail()}
            >
              {sendEmailMutation.isPending ? (
                <>
                  <Loader2 className="size-4 animate-spin" />
                  Sending…
                </>
              ) : (
                'Send'
              )}
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </>
  );
}

function buildReviewChatPrompt(data: RecommendationReviewResponse): string {
  const actions = data.suggested_actions.map((action, index) => `${index + 1}. ${action}`).join('\n');
  return (
    `I'm reviewing SO ${data.details.sales_order} (material ${data.details.material}, ` +
    `${data.details.plant_description}, ${data.details.destination}).\n\n` +
    `Recommended action: ${data.details.primary_action}\n\n` +
    (actions ? `Other options considered:\n${actions}\n\n` : '') +
    `Can you explain this recommendation and help me evaluate the best path forward?`
  );
}

function DetailRow({
  label,
  value,
  mono = false,
  highlight = false,
}: {
  label: string;
  value: string;
  mono?: boolean;
  highlight?: boolean;
}) {
  return (
    <div>
      <p className="text-muted-foreground text-xs">{label}</p>
      <p className={mono ? 'font-mono text-xs' : ''}>
        <span className={highlight ? 'text-destructive font-medium' : ''}>{value || '—'}</span>
      </p>
    </div>
  );
}

function formatQty(value: number | null) {
  if (value === null || value === undefined) {
    return '—';
  }
  return String(value);
}

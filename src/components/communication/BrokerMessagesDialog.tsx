import { useCallback, useEffect, useState } from 'react';
import { LockKeyhole, MessageSquare, RefreshCw, UserCheck } from 'lucide-react';
import {
  BrokerInformationCard,
  BrokerMessageList,
  BrokerReplyComposer,
  RealtimeConnectionIndicator,
  ReplyPreviewCard,
} from '@/src/components/communication/CommunicationCards';
import { AdviserCard } from '@/src/components/generative-ui/cards';
import { Button } from '@/src/components/ui/button';
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogHeader,
  DialogTitle,
} from '@/src/components/ui/dialog';
import {
  DEFAULT_BROKER_INFO,
  DEFAULT_UNASSIGNED_ADVISER,
  fetchAuthorizedMessages,
  prepareApplicantReplyRequest,
  sendPreparedReplyRequest,
  type ClientAdviserInfo,
  type ClientBrokerInfo,
  type ClientBrokerMessage,
  type ClientPreparedReply,
} from '@/src/lib/communication/client-communication';
import type { SupportedLocale } from '@/src/lib/i18n/dictionaries';
import {
  realtimeConnectionManager,
  type RealtimeConnectionStatus,
} from '@/src/lib/realtime/connection-manager';

interface BrokerMessagesDialogProps {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  authenticated: boolean;
  applicationId: string | null;
  language: SupportedLocale;
  onOpenSignIn: () => void;
  onAskAiToExplain: (text: string) => void;
}

const DIALOG_COPY: Record<
  SupportedLocale,
  {
    title: string;
    subtitle: string;
    signInPrompt: string;
    signInButton: string;
    noAppNotice: string;
    messagesHeading: string;
    adviserHeading: string;
    refresh: string;
    emptyMessages: string;
    replyDisabledGuest: string;
    replyDisabledNoApp: string;
  }
> = {
  en: {
    title: 'Broker messages & adviser',
    subtitle: 'Secure two-way communication with your authorized Senfin broker team.',
    signInPrompt: 'Sign in with Google to view private broker messages and adviser assignment.',
    signInButton: 'Sign in to continue',
    noAppNotice:
      'No submitted or active CDS application is linked yet. Broker assignment and messages appear after your application is created in the shared backend.',
    messagesHeading: 'Authorized messages',
    adviserHeading: 'Broker & investment adviser',
    refresh: 'Refresh',
    emptyMessages: 'No authorized broker messages yet.',
    replyDisabledGuest: 'Sign in to prepare and send replies.',
    replyDisabledNoApp: 'Create a CDS application first to message your broker team.',
  },
  si: {
    title: 'තැරැව්කරු පණිවිඩ සහ උපදේශක',
    subtitle: 'ඔබගේ බලයලත් Senfin තැරැව්කරු කණ්ඩායම සමඟ ආරක්ෂිත සන්නිවේදනය.',
    signInPrompt: 'පෞද්ගලික තැරැව්කරු පණිවිඩ සහ උපදේශක තොරතුරු බැලීමට Google හරහා පිවිසෙන්න.',
    signInButton: 'පිවිසෙන්න',
    noAppNotice:
      'සක්‍රිය CDS අයදුම්පතක් තවමත් සම්බන්ධ කර නැත. අයදුම්පත නිර්මාණය කළ පසු පණිවිඩ මෙහි දිස්වේ.',
    messagesHeading: 'බලයලත් පණිවිඩ',
    adviserHeading: 'තැරැව්කරු සහ ආයෝජන උපදේශක',
    refresh: 'නැවුම් කරන්න',
    emptyMessages: 'තවමත් බලයලත් තැරැව්කරු පණිවිඩ නොමැත.',
    replyDisabledGuest: 'පිළිතුරු යැවීමට පිවිසෙන්න.',
    replyDisabledNoApp: 'තැරැව්කරුට පණිවිඩ යැවීමට පළමුව CDS අයදුම්පතක් ආරම්භ කරන්න.',
  },
  ta: {
    title: 'தரகர் செய்திகள் மற்றும் ஆலோசகர்',
    subtitle: 'உங்கள் அங்கீகரிக்கப்பட்ட Senfin தரகர் குழுவுடன் பாதுகாப்பான தொடர்பு.',
    signInPrompt: 'தனிப்பட்ட தரகர் செய்திகள் மற்றும் ஆலோசகர் விவரங்களைக் காண Google மூலம் உள்நுழையவும்.',
    signInButton: 'உள்நுழைய',
    noAppNotice:
      'செயலில் உள்ள CDS விண்ணப்பம் இன்னும் இணைக்கப்படவில்லை. விண்ணப்பம் உருவாக்கப்பட்ட பின் செய்திகள் இங்கே தோன்றும்.',
    messagesHeading: 'அங்கீகரிக்கப்பட்ட செய்திகள்',
    adviserHeading: 'தரகர் மற்றும் முதலீட்டு ஆலோசகர்',
    refresh: 'புதுப்பி',
    emptyMessages: 'இன்னும் அங்கீகரிக்கப்பட்ட தரகர் செய்திகள் இல்லை.',
    replyDisabledGuest: 'பதில் அனுப்ப உள்நுழையவும்.',
    replyDisabledNoApp: 'தரகருக்கு செய்தி அனுப்ப முதலில் CDS விண்ணப்பத்தைத் தொடங்கவும்.',
  },
};

export function BrokerMessagesDialog({
  open,
  onOpenChange,
  authenticated,
  applicationId,
  language,
  onOpenSignIn,
  onAskAiToExplain,
}: BrokerMessagesDialogProps) {
  const copy = DIALOG_COPY[language];
  const [messages, setMessages] = useState<ClientBrokerMessage[]>([]);
  const [nextCursor, setNextCursor] = useState<string | null>(null);
  const [hasMore, setHasMore] = useState(false);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [brokerInfo, setBrokerInfo] = useState<ClientBrokerInfo>(DEFAULT_BROKER_INFO);
  const [adviserInfo, setAdviserInfo] = useState<ClientAdviserInfo>(DEFAULT_UNASSIGNED_ADVISER);
  const [realtimeStatus, setRealtimeStatus] = useState<RealtimeConnectionStatus>(() =>
    realtimeConnectionManager.getStatus(),
  );
  const [preparedReply, setPreparedReply] = useState<ClientPreparedReply | null>(null);
  const [draftText, setDraftText] = useState('');
  const [replyToMessageId, setReplyToMessageId] = useState<string | undefined>(undefined);
  const [sendMessageFeedback, setSendMessageFeedback] = useState<string | null>(null);

  const loadData = useCallback(async () => {
    if (!authenticated || !applicationId) return;
    setLoading(true);
    setError(null);
    try {
      const [msgResult, brokerRes, adviserRes] = await Promise.all([
        fetchAuthorizedMessages(applicationId),
        fetch(`/api/applications/${encodeURIComponent(applicationId)}/broker`, {
          credentials: 'include',
        }),
        fetch(`/api/applications/${encodeURIComponent(applicationId)}/adviser`, {
          credentials: 'include',
        }),
      ]);

      if (msgResult.ok) {
        setMessages(msgResult.messages);
        setNextCursor(msgResult.nextCursor);
        setHasMore(msgResult.hasMore);
      } else {
        setError(msgResult.error ?? 'Unable to load authorized messages.');
      }

      if (brokerRes.ok) {
        const bJson = (await brokerRes.json()) as { broker?: ClientBrokerInfo };
        if (bJson.broker) setBrokerInfo(bJson.broker);
      }

      if (adviserRes.ok) {
        const aJson = (await adviserRes.json()) as { adviser?: ClientAdviserInfo };
        if (aJson.adviser) setAdviserInfo(aJson.adviser);
      }
    } catch {
      setError('Unable to reach the server for broker communication.');
    } finally {
      setLoading(false);
    }
  }, [authenticated, applicationId]);

  useEffect(() => {
    if (!open) return;
    setRealtimeStatus(realtimeConnectionManager.getStatus());
    if (authenticated && applicationId) {
      void loadData();
    } else {
      setMessages([]);
      setNextCursor(null);
      setHasMore(false);
      setBrokerInfo(DEFAULT_BROKER_INFO);
      setAdviserInfo(DEFAULT_UNASSIGNED_ADVISER);
    }
  }, [open, authenticated, applicationId, loadData]);

  const handlePrepareReply = async (text: string) => {
    setDraftText(text);
    setSendMessageFeedback(null);
    setError(null);
    if (!authenticated || !applicationId) {
      setPreparedReply(null);
      return;
    }
    const result = await prepareApplicantReplyRequest(applicationId, text, replyToMessageId);
    if (!result.ok || !result.prepared) {
      setError(result.error ?? 'Unable to prepare reply.');
      return;
    }
    setPreparedReply(result.prepared);
  };

  const handleConfirmSend = async () => {
    if (!authenticated || !applicationId || !preparedReply) return;
    const reqId =
      typeof crypto !== 'undefined' && typeof crypto.randomUUID === 'function'
        ? crypto.randomUUID()
        : `req-${Date.now()}`;
    const result = await sendPreparedReplyRequest(applicationId, preparedReply, reqId);
    if (!result.ok || !result.message) {
      setError(result.error ?? 'Unable to send reply.');
      return;
    }
    setMessages((prev) => [result.message!, ...prev]);
    setPreparedReply(null);
    setDraftText('');
    setReplyToMessageId(undefined);
    setSendMessageFeedback('Reply recorded and queued for authorized broker review.');
  };

  const handleLoadMore = async () => {
    if (!applicationId || !nextCursor) return;
    const res = await fetchAuthorizedMessages(applicationId, nextCursor);
    if (res.ok) {
      setMessages((prev) => {
        const seen = new Set(prev.map((m) => m.id));
        return [...prev, ...res.messages.filter((m) => !seen.has(m.id))];
      });
      setNextCursor(res.nextCursor);
      setHasMore(res.hasMore);
    }
  };

  const roleLabelMap: Record<ClientBrokerMessage['senderRole'], string> = {
    applicant: 'You',
    broker_staff: 'Broker staff',
    investment_adviser: 'Investment adviser',
    compliance_officer: 'Compliance officer',
    system: 'System notice',
  };

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="max-h-[88dvh] w-[min(44rem,calc(100vw-1.5rem))] sm:max-w-2xl overflow-hidden p-0 flex flex-col">
        <DialogHeader className="border-b border-border px-5 py-4">
          <div className="flex flex-wrap items-center justify-between gap-2 pr-6">
            <DialogTitle className="flex items-center gap-2 text-base font-semibold">
              <MessageSquare className="h-4 w-4 text-primary" aria-hidden="true" />
              {copy.title}
            </DialogTitle>
            <RealtimeConnectionIndicator status={realtimeStatus} />
          </div>
          <DialogDescription className="text-xs text-muted-foreground">
            {copy.subtitle}
          </DialogDescription>
        </DialogHeader>

        <div className="senfin-scroll flex-1 overflow-y-auto px-5 py-4 space-y-5">
          {!authenticated ? (
            <div className="rounded-xl border border-border bg-surface-elevated p-5 text-center space-y-3">
              <LockKeyhole className="mx-auto h-6 w-6 text-primary" aria-hidden="true" />
              <p className="text-xs leading-relaxed text-muted-foreground">{copy.signInPrompt}</p>
              <Button
                type="button"
                size="sm"
                onClick={() => {
                  onOpenChange(false);
                  onOpenSignIn();
                }}
              >
                {copy.signInButton}
              </Button>
            </div>
          ) : !applicationId ? (
            <div className="rounded-xl border border-dashed border-border bg-surface/60 p-4 text-xs leading-relaxed text-muted-foreground">
              {copy.noAppNotice}
            </div>
          ) : null}

          <section className="space-y-2.5">
            <h3 className="text-xs font-semibold uppercase tracking-wide text-muted-foreground">
              {copy.adviserHeading}
            </h3>
            <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
              <BrokerInformationCard
                companyName={brokerInfo.companyName}
                branchName={brokerInfo.branchName}
                officialPhone={brokerInfo.officialPhone}
                officialEmail={brokerInfo.officialEmail}
                supportNote={brokerInfo.supportNote}
                configured={brokerInfo.configured}
              />
              {adviserInfo.assigned && adviserInfo.name ? (
                <AdviserCard
                  name={adviserInfo.name}
                  branch={adviserInfo.branch || 'Branch pending'}
                  brokerCompany={adviserInfo.brokerCompany || 'Senfin Securities'}
                  licenseRef={adviserInfo.licenseRef || undefined}
                  email={adviserInfo.email || undefined}
                  phone={adviserInfo.phone || undefined}
                />
              ) : (
                <div className="rounded-xl border border-dashed border-border bg-surface/60 p-4 flex items-start gap-3">
                  <span className="inline-flex h-10 w-10 shrink-0 items-center justify-center rounded-full bg-muted text-muted-foreground">
                    <UserCheck className="h-5 w-5" aria-hidden="true" />
                  </span>
                  <div className="min-w-0 text-xs space-y-1">
                    <p className="text-sm font-semibold text-foreground">No adviser assigned yet</p>
                    <p className="text-[11px] leading-relaxed text-muted-foreground">
                      {adviserInfo.unassignedReason}
                    </p>
                  </div>
                </div>
              )}
            </div>
          </section>

          <section className="space-y-2.5">
            <div className="flex items-center justify-between gap-2">
              <h3 className="text-xs font-semibold uppercase tracking-wide text-muted-foreground">
                {copy.messagesHeading}
              </h3>
              {authenticated && applicationId && (
                <Button
                  type="button"
                  size="sm"
                  variant="ghost"
                  onClick={() => void loadData()}
                  disabled={loading}
                  className="h-7 gap-1 px-2 text-xs"
                >
                  <RefreshCw className={loading ? 'h-3 w-3 animate-spin' : 'h-3 w-3'} aria-hidden="true" />
                  {copy.refresh}
                </Button>
              )}
            </div>

            {error && (
              <p role="alert" className="rounded-lg border border-destructive/30 bg-destructive/5 px-3 py-2 text-xs text-destructive">
                {error}
              </p>
            )}
            {sendMessageFeedback && (
              <p className="rounded-lg border border-primary/30 bg-accent/40 px-3 py-2 text-xs text-foreground">
                {sendMessageFeedback}
              </p>
            )}

            <BrokerMessageList
              messages={messages.map((m) => ({
                id: m.id,
                senderName: m.senderDisplayName,
                senderRole: m.senderRole,
                senderRoleLabel: m.senderTitle || roleLabelMap[m.senderRole],
                isHumanStaff: m.isHumanStaff,
                body: m.body,
                sentAtLabel: new Date(m.createdAtIso).toLocaleString(),
                read: Boolean(m.readByApplicantAtIso),
                deliveryState: m.deliveryState,
              }))}
              hasMore={hasMore}
              emptyLabel={copy.emptyMessages}
              onLoadMore={() => void handleLoadMore()}
              onAskAiToExplain={(text) => {
                onOpenChange(false);
                onAskAiToExplain(text);
              }}
              onReply={(id) => setReplyToMessageId(id)}
            />
          </section>

          <section className="space-y-2.5">
            {preparedReply ? (
              <ReplyPreviewCard
                recipientLabel={brokerInfo.companyName || 'Senfin broker team'}
                draftMessage={preparedReply.content}
                expiresAtLabel={new Date(preparedReply.expiresAtIso).toLocaleTimeString()}
                sendingEnabled={authenticated && Boolean(applicationId)}
                disabledReason={!authenticated ? copy.replyDisabledGuest : copy.replyDisabledNoApp}
                onEdit={() => setPreparedReply(null)}
                onConfirmSend={() => void handleConfirmSend()}
              />
            ) : (
              <BrokerReplyComposer
                recipientLabel={brokerInfo.companyName || 'Senfin broker team'}
                initialDraft={draftText}
                maxLength={2000}
                disabled={!authenticated || !applicationId}
                onPreparePreview={(text) => void handlePrepareReply(text)}
              />
            )}
            {(!authenticated || !applicationId) && (
              <p className="text-[11px] text-muted-foreground">
                {!authenticated ? copy.replyDisabledGuest : copy.replyDisabledNoApp}
              </p>
            )}
          </section>
        </div>
      </DialogContent>
    </Dialog>
  );
}

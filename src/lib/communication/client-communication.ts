export interface ClientBrokerMessage {
  id: string;
  applicationId: string;
  senderRole: 'applicant' | 'broker_staff' | 'investment_adviser' | 'compliance_officer' | 'system';
  senderDisplayName: string;
  senderTitle?: string;
  isHumanStaff: boolean;
  messageType:
    | 'general'
    | 'clarification'
    | 'status_update'
    | 'document_request'
    | 'correction_request'
    | 'assignment_notice'
    | 'decision_notice';
  body: string;
  createdAtIso: string;
  deliveryState: 'sending' | 'sent' | 'delivered' | 'read' | 'failed';
  isFormalWorkflowOrigin: boolean;
  countsAsKycEvidence: false;
  readByApplicantAtIso?: string | null;
}

export interface ClientPreparedReply {
  preparedReplyId: string;
  applicationId: string;
  content: string;
  replyToMessageId?: string;
  contentHash: string;
  expiresAtIso: string;
  requiresExplicitSend: true;
  autoSent: false;
}

export interface ClientBrokerInfo {
  configured: boolean;
  companyName: string | null;
  branchName: string | null;
  supportNote: string;
  officialPhone: string | null;
  officialEmail: string | null;
}

export interface ClientAdviserInfo {
  assigned: boolean;
  name: string | null;
  branch: string | null;
  brokerCompany: string | null;
  licenseRef: string | null;
  email: string | null;
  phone: string | null;
  unassignedReason?: string;
}

export interface ClientNotificationPreferences {
  inAppEnabled: true;
  emailEnabled: false;
  smsEnabled: false;
  browserPushEnabled: false;
  applicationUpdatesInApp: boolean;
  brokerMessagesInApp: boolean;
  correctionRequestsInApp: boolean;
  externalChannelsConfigured: {
    email: false;
    sms: false;
    browserPush: false;
  };
}

export const DEFAULT_CLIENT_NOTIFICATION_PREFERENCES: ClientNotificationPreferences = {
  inAppEnabled: true,
  emailEnabled: false,
  smsEnabled: false,
  browserPushEnabled: false,
  applicationUpdatesInApp: true,
  brokerMessagesInApp: true,
  correctionRequestsInApp: true,
  externalChannelsConfigured: {
    email: false,
    sms: false,
    browserPush: false,
  },
};

export const DEFAULT_UNASSIGNED_ADVISER: ClientAdviserInfo = {
  assigned: false,
  name: null,
  branch: null,
  brokerCompany: null,
  licenseRef: null,
  email: null,
  phone: null,
  unassignedReason:
    'No investment adviser has been assigned in the shared broker backend yet. Senfin assigns an adviser after application review begins.',
};

export const DEFAULT_BROKER_INFO: ClientBrokerInfo = {
  configured: false,
  companyName: null,
  branchName: null,
  officialPhone: null,
  officialEmail: null,
  supportNote:
    'Authorized broker contact details load from the shared Supabase backend once connected.',
};

export async function fetchAuthorizedMessages(
  applicationId: string,
  cursor?: string | null,
): Promise<{
  ok: boolean;
  messages: ClientBrokerMessage[];
  unreadCount: number;
  nextCursor: string | null;
  hasMore: boolean;
  error?: string;
}> {
  const qs = new URLSearchParams({ limit: '20' });
  if (cursor) qs.set('cursor', cursor);

  try {
    const res = await fetch(
      `/api/applications/${encodeURIComponent(applicationId)}/messages?${qs.toString()}`,
      { credentials: 'include' },
    );
    if (!res.ok) {
      const payload = (await res.json().catch(() => null)) as { error?: string } | null;
      return {
        ok: false,
        messages: [],
        unreadCount: 0,
        nextCursor: null,
        hasMore: false,
        error: payload?.error ?? `Unable to load messages (${res.status}).`,
      };
    }
    const data = (await res.json()) as {
      messages?: ClientBrokerMessage[];
      unreadSummary?: { unreadFromStaffCount?: number };
      nextCursor?: string | null;
      hasMore?: boolean;
    };
    return {
      ok: true,
      messages: Array.isArray(data.messages) ? data.messages : [],
      unreadCount: data.unreadSummary?.unreadFromStaffCount ?? 0,
      nextCursor: data.nextCursor ?? null,
      hasMore: Boolean(data.hasMore),
    };
  } catch {
    return {
      ok: false,
      messages: [],
      unreadCount: 0,
      nextCursor: null,
      hasMore: false,
      error: 'Network error while fetching broker messages.',
    };
  }
}

export async function prepareApplicantReplyRequest(
  applicationId: string,
  content: string,
  replyToMessageId?: string,
): Promise<{ ok: boolean; prepared?: ClientPreparedReply; error?: string }> {
  try {
    const res = await fetch(
      `/api/applications/${encodeURIComponent(applicationId)}/messages/prepare`,
      {
        method: 'POST',
        credentials: 'include',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          body: content,
          messageType: 'general',
          ...(replyToMessageId ? { replyToMessageId } : {}),
        }),
      },
    );
    if (!res.ok) {
      const payload = (await res.json().catch(() => null)) as { error?: string } | null;
      return { ok: false, error: payload?.error ?? 'Unable to prepare reply.' };
    }
    const data = (await res.json()) as { prepared?: ClientPreparedReply };
    if (!data.prepared) {
      return { ok: false, error: 'Prepared reply payload missing.' };
    }
    return { ok: true, prepared: data.prepared };
  } catch {
    return { ok: false, error: 'Network error while preparing reply.' };
  }
}

export async function sendPreparedReplyRequest(
  applicationId: string,
  prepared: ClientPreparedReply,
  clientRequestId: string,
): Promise<{ ok: boolean; message?: ClientBrokerMessage; error?: string }> {
  try {
    const res = await fetch(
      `/api/applications/${encodeURIComponent(applicationId)}/messages/send`,
      {
        method: 'POST',
        credentials: 'include',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          body: prepared.content,
          messageType: 'general',
          clientRequestId,
          preparedReplyId: prepared.preparedReplyId,
          expectedContentHash: prepared.contentHash,
          explicitUserSendAction: true,
          ...(prepared.replyToMessageId ? { replyToMessageId: prepared.replyToMessageId } : {}),
        }),
      },
    );
    if (!res.ok) {
      const payload = (await res.json().catch(() => null)) as { error?: string } | null;
      return { ok: false, error: payload?.error ?? 'Unable to send reply.' };
    }
    const data = (await res.json()) as { message?: ClientBrokerMessage };
    return { ok: true, message: data.message };
  } catch {
    return { ok: false, error: 'Network error while sending reply.' };
  }
}

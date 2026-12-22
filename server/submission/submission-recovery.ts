import { buildSubmissionReceiptFromRecord } from './submission-receipt-service';
import {
  getSubmissionForApplication,
  listOutboxEventsForApplication,
} from './submission-repository';
import type { SubmissionReceipt } from './types';

export interface SubmissionRecoveryState {
  status: 'committed' | 'not_submitted';
  receipt: SubmissionReceipt | null;
  handoverStatus: 'pending' | 'delivered' | 'failed_retrying' | 'dead_letter' | 'none';
  canSafelyRetrySubmit: boolean;
  recoveryGuidance: { en: string; si: string; ta: string };
}

/**
 * Authoritative recovery check when a client experiences a timeout, refresh,
 * or interrupted network response. Never creates a duplicate submission.
 */
export function resolveSubmissionRecoveryState(params: {
  applicationId: string;
  ownerUserId: string;
  applicantDisplayName: string;
}): SubmissionRecoveryState {
  const existing = getSubmissionForApplication(params.applicationId, params.ownerUserId);
  if (existing) {
    const outbox = listOutboxEventsForApplication(params.applicationId);
    const latestOutbox = outbox[outbox.length - 1];
    return {
      status: 'committed',
      receipt: buildSubmissionReceiptFromRecord({
        record: existing,
        applicantDisplayName: params.applicantDisplayName,
      }),
      handoverStatus: latestOutbox?.deliveryStatus ?? 'pending',
      canSafelyRetrySubmit: false,
      recoveryGuidance: {
        en: 'Your application was already committed safely. Your original submission receipt has been restored.',
        si: 'ඔබගේ අයදුම්පත දැනටමත් ආරක්ෂිතව ඉදිරිපත් කර ඇත. මුල් රිසිට්පත ප්‍රතිසාධනය කරන ලදී.',
        ta: 'உங்கள் விண்ணப்பம் ஏற்கனவே பாதுகாப்பாக சமர்ப்பிக்கப்பட்டுள்ளது. அசல் ரசீது மீட்டெடுக்கப்பட்டது.',
      },
    };
  }

  return {
    status: 'not_submitted',
    receipt: null,
    handoverStatus: 'none',
    canSafelyRetrySubmit: true,
    recoveryGuidance: {
      en: 'No committed submission was found for this application. You may safely review and submit again.',
      si: 'මෙම අයදුම්පත සඳහා ඉදිරිපත් කිරීමක් හමු නොවීය. ඔබට ආරක්ෂිතව නැවත ඉදිරිපත් කළ හැක.',
      ta: 'இந்த விண்ணப்பத்திற்கு சமர்ப்பிப்பு ஏதும் காணப்படவில்லை. நீங்கள் பாதுகாப்பாக மீண்டும் சமர்ப்பிக்கலாம்.',
    },
  };
}

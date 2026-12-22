import type { SubmissionReceipt, SubmissionRecord } from './types';

/**
 * Builds a SubmissionReceipt strictly from a committed SubmissionRecord.
 * Never exposes full NIC/bank numbers and never claims an external CDS account was opened.
 */
export function buildSubmissionReceiptFromRecord(params: {
  record: SubmissionRecord;
  applicantDisplayName: string;
}): SubmissionReceipt {
  const { record } = params;
  return {
    submissionId: record.submissionId,
    submissionReference: record.submissionReference,
    applicationId: record.applicationId,
    submittedAt: record.submittedAt,
    submissionStatus: record.submissionStatus,
    applicantDisplayName: params.applicantDisplayName || 'Applicant',
    brokerDisplayName: record.brokerSummary.brokerDisplayName,
    assignedAdviserName: record.brokerSummary.assignedAdviserName,
    reviewQueue: record.brokerSummary.reviewQueue,
    externalCdsStatus: 'not_submitted_external_api_unavailable',
    externalCdsAccountOpened: false,
    nextSteps: [
      {
        en: 'Authorized Senfin Securities staff will review your submitted application and supporting documents.',
        si: 'Senfin Securities බලයලත් කාර්ය මණ්ඩලය ඔබගේ අයදුම්පත සහ ලේඛන සමාලෝචනය කරනු ඇත.',
        ta: 'அங்கீகரிக்கப்பட்ட Senfin Securities பணியாளர்கள் உங்கள் விண்ணப்பத்தையும் ஆவணங்களையும் மதிப்பாய்வு செய்வார்கள்.',
      },
      {
        en: 'If additional details or replacement documents are needed, you will be notified through your verified contact channels.',
        si: 'අමතර විස්තර අවශ්‍ය වුවහොත් ඔබගේ තහවුරු කළ සම්බන්ධතා මාර්ග හරහා දැනුම් දෙනු ලැබේ.',
        ta: 'கூடுதல் விவரங்கள் தேவைப்பட்டால் உங்கள் சரிபார்க்கப்பட்ட தொடர்பு வழியாக அறிவிக்கப்படும்.',
      },
      {
        en: 'This receipt confirms internal handover to Senfin only — external CDS account opening is handled separately by authorized staff.',
        si: 'මෙම රිසිට්පත Senfin වෙත අභ්‍යන්තරව භාරදීම පමණක් තහවුරු කරයි — බාහිර CDS ගිණුම විවෘත කිරීම වෙනම සිදු වේ.',
        ta: 'இந்த ரசீது Senfin உடனான உள் ஒப்படைப்பை மட்டுமே உறுதி செய்கிறது — வெளிப்புற CDS கணக்கு திறப்பு தனியாக நடைபெறும்.',
      },
    ],
    permittedActions: ['view_application', 'track_status', 'download_acknowledgment', 'contact_support'],
    acknowledgmentNotice: {
      en: 'Internal submission acknowledgment — not an official CDS account opening certificate.',
      si: 'අභ්‍යන්තර ඉදිරිපත් කිරීමේ රිසිට්පත — නිල CDS ගිණුම් සහතිකයක් නොවේ.',
      ta: 'உள் சமர்ப்பிப்பு ஒப்புகை — அதிகாரப்பூர்வ CDS கணக்குச் சான்றிதழ் அல்ல.',
    },
  };
}

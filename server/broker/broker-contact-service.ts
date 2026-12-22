export interface AvailableContactAction {
  actionId: 'send_in_app_message' | 'prepare_reply' | 'view_broker_info' | 'view_adviser_info';
  available: boolean;
  label: { en: string; si: string; ta: string };
  reasonIfUnavailable?: string;
}

/**
 * Computes permitted applicant contact actions strictly from actual assignment
 * and session authentication state. Never invents direct email/phone contact actions.
 */
export function getAvailableBrokerContactActions(params: {
  isAuthenticated: boolean;
  hasApplication: boolean;
  hasAssignedAdviser: boolean;
  messagingEnabled: boolean;
}): AvailableContactAction[] {
  const canMessage = params.isAuthenticated && params.hasApplication && params.messagingEnabled;
  return [
    {
      actionId: 'view_broker_info',
      available: true,
      label: {
        en: 'View broker details',
        si: 'තැරැව්කරු විස්තර බලන්න',
        ta: 'தரகர் விவரங்களைப் பார்க்கவும்',
      },
    },
    {
      actionId: 'view_adviser_info',
      available: params.hasApplication,
      label: {
        en: params.hasAssignedAdviser ? 'View assigned adviser' : 'Check adviser assignment',
        si: params.hasAssignedAdviser ? 'පවරන ලද උපදේශක බලන්න' : 'උපදේශක තත්ත්වය පරීක්ෂා කරන්න',
        ta: params.hasAssignedAdviser ? 'நியமிக்கப்பட்ட ஆலோசகரைப் பார்' : 'ஆலோசகர் நிலையைச் சரிபார்',
      },
    },
    {
      actionId: 'send_in_app_message',
      available: canMessage,
      label: {
        en: params.hasAssignedAdviser ? 'Message adviser' : 'Message Senfin review team',
        si: params.hasAssignedAdviser ? 'උපදේශකට පණිවිඩයක්' : 'Senfin කණ්ඩායමට පණිවිඩයක්',
        ta: params.hasAssignedAdviser ? 'ஆலோசகருக்குச் செய்தி' : 'Senfin குழுவுக்குச் செய்தி',
      },
      reasonIfUnavailable: !params.isAuthenticated
        ? 'Sign in with Google to message Senfin staff.'
        : !params.hasApplication
          ? 'Start an application before sending broker messages.'
          : !params.messagingEnabled
            ? 'Direct broker messaging is pending live backend configuration.'
            : undefined,
    },
    {
      actionId: 'prepare_reply',
      available: canMessage,
      label: {
        en: 'Draft reply with assistant',
        si: 'සහායක සමඟ පිළිතුරක් සකසන්න',
        ta: 'உதவியாளருடன் பதிலைத் தயாரிக்கவும்',
      },
    },
  ];
}

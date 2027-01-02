export type SupportedLocale = 'en' | 'si' | 'ta';

export interface UiDictionary {
  appName: string;
  brandTagline: string;
  welcomeGuest: string;
  welcomeAuthPrefix: string;
  welcomeSubtitle: string;
  newChat: string;
  searchPlaceholder: string;
  searchEmptyTitle: string;
  searchEmptySubtitle: string;
  clearSearch: string;
  recentConversations: string;
  archivedConversations: string;
  showArchived: string;
  showActive: string;
  rename: string;
  archive: string;
  unarchive: string;
  delete: string;
  cancel: string;
  confirmDeleteTitle: string;
  confirmDeleteBody: string;
  settings: string;
  helpAndSupport: string;
  composerPlaceholder: string;
  composerHint: string;
  send: string;
  stop: string;
  copy: string;
  copied: string;
  regenerate: string;
  retry: string;
  scrollToBottom: string;
  lightMode: string;
  darkMode: string;
  systemMode: string;
  appearance: string;
  language: string;
  signIn: string;
  groups: {
    today: string;
    yesterday: string;
    previous7Days: string;
    older: string;
  };
  prompts: Array<{
    id: string;
    title: string;
    prompt: string;
  }>;
  previewNotice: string;
  phoneVerification: {
    title: string;
    subtitle: string;
    mobileLabel: string;
    mobilePlaceholder: string;
    sendCode: string;
    sending: string;
    otpPrompt: string;
    verifyCode: string;
    verifying: string;
    resend: string;
    resendIn: string;
    changeNumber: string;
    verifiedTitle: string;
    invalidCode: string;
    expiredCode: string;
    deliveryFailed: string;
    rateLimited: string;
    conflictHelp: string;
  };
  onboardingStages: {
    barTitle: string;
    pausedTitle: string;
    pause: string;
    resume: string;
    closeGuide: string;
    dbStageLabel: string;
    gateNotice: string;
    openQuestionnaire: string;
    openReadiness: string;
    openFinalReview: string;
    shortLabels: {
      identity_contact: string;
      document_collection: string;
      extraction_comparison: string;
      missing_info_validation: string;
      review_consent_submission: string;
    };
  };
  notifications: {
    title: string;
    unreadTab: string;
    allTab: string;
    preferencesTab: string;
    markAllRead: string;
    markRead: string;
    archive: string;
    openMessages: string;
    allCaughtUp: string;
    emptyTitle: string;
    emptyBody: string;
    inAppLockedLabel: string;
    externalDisabledNotice: string;
  };
}

export const UI_DICTIONARIES: Record<SupportedLocale, UiDictionary> = {
  en: {
    appName: 'senfin.',
    brandTagline: 'Your intelligent investment assistant',
    welcomeGuest: 'How can I help you today?',
    welcomeAuthPrefix: 'Hello',
    welcomeSubtitle: "Let's make your investment journey simpler.",
    newChat: 'New chat',
    searchPlaceholder: 'Search conversations',
    searchEmptyTitle: 'No matching conversations',
    searchEmptySubtitle: 'Try another keyword or clear your search.',
    clearSearch: 'Clear search',
    recentConversations: 'Conversations',
    archivedConversations: 'Archived',
    showArchived: 'Show archived',
    showActive: 'Show active',
    rename: 'Rename',
    archive: 'Archive',
    unarchive: 'Unarchive',
    delete: 'Delete',
    cancel: 'Cancel',
    confirmDeleteTitle: 'Delete conversation?',
    confirmDeleteBody: 'This removes the conversation from your current session view.',
    settings: 'Settings',
    helpAndSupport: 'Help & support',
    composerPlaceholder: 'Ask about CDS accounts...',
    composerHint: 'Enter to send · Shift+Enter for new line',
    send: 'Send message',
    stop: 'Stop generating',
    copy: 'Copy',
    copied: 'Copied',
    regenerate: 'Regenerate',
    retry: 'Retry',
    scrollToBottom: 'Scroll to bottom',
    lightMode: 'Light',
    darkMode: 'Dark',
    systemMode: 'System',
    appearance: 'Appearance',
    language: 'Language',
    signIn: 'Sign in',
    groups: {
      today: 'Today',
      yesterday: 'Yesterday',
      previous7Days: 'Previous 7 days',
      older: 'Older',
    },
    prompts: [
      {
        id: 'open-cds',
        title: 'Open a CDS account',
        prompt: "Let's open a CDS account in Sri Lanka.",
      },
      {
        id: 'learn',
        title: 'Learn about investing',
        prompt: 'Explain how investing on the Colombo Stock Exchange works for beginners.',
      },
      {
        id: 'docs',
        title: 'Required documents',
        prompt: 'What documents do I need for an individual CDS account?',
      },
      {
        id: 'senfin',
        title: 'About Senfin',
        prompt: 'Tell me about Senfin and how your team supports CDS onboarding.',
      },
    ],
    previewNotice:
      'Guest session · Sign in with Google to save conversations and resume your CDS application',
    phoneVerification: {
      title: 'Verify mobile number',
      subtitle: 'Link a Sri Lankan (+94) mobile number via SMS code to continue onboarding.',
      mobileLabel: 'Sri Lankan mobile number',
      mobilePlaceholder: '077 123 4567',
      sendCode: 'Send verification code',
      sending: 'Sending code...',
      otpPrompt: 'Enter the verification code sent to',
      verifyCode: 'Verify code',
      verifying: 'Verifying...',
      resend: 'Resend code',
      resendIn: 'Resend in',
      changeNumber: 'Change number',
      verifiedTitle: 'Mobile number verified',
      invalidCode: 'Incorrect code. Please check and try again.',
      expiredCode: 'Code expired. Request a new verification code.',
      deliveryFailed: 'Unable to send SMS right now. Please try again later.',
      rateLimited: 'Too many requests. Please wait before trying again.',
      conflictHelp: 'Contact Senfin support if this number belongs to an older account.',
    },
    onboardingStages: {
      barTitle: 'CDS Registration',
      pausedTitle: 'Registration paused',
      pause: 'Pause',
      resume: 'Resume',
      closeGuide: 'Close onboarding guide',
      dbStageLabel: 'DB stage',
      gateNotice: 'Final review, versioned consent, and submission workflow ready (Phase 15). Live submission stays gated pending Supabase audit, legal sign-off, and external CDS API availability.',
      openQuestionnaire: 'Questionnaire',
      openReadiness: 'Readiness',
      openFinalReview: 'Final review & submit',
      shortLabels: {
        identity_contact: 'Verify',
        document_collection: 'Documents',
        extraction_comparison: 'Analyze',
        missing_info_validation: 'Complete',
        review_consent_submission: 'Review',
      },
    },
    notifications: {
      title: 'Notifications',
      unreadTab: 'Unread',
      allTab: 'All',
      preferencesTab: 'Preferences',
      markAllRead: 'Mark all read',
      markRead: 'Mark read',
      archive: 'Archive',
      openMessages: 'Messages & adviser',
      allCaughtUp: 'All caught up',
      emptyTitle: 'No notifications',
      emptyBody: 'Security updates, status alerts, and Senfin broker messages will appear here.',
      inAppLockedLabel: 'In-app notifications stay enabled for security and application updates.',
      externalDisabledNotice: 'Disabled until an approved provider is configured.',
    },
  },
  si: {
    appName: 'senfin.',
    brandTagline: 'ඔබගේ බුද්ධිමත් ආයෝජන සහායකයා',
    welcomeGuest: 'අද ඔබට කෙසේ උදව් කළ හැකිද?',
    welcomeAuthPrefix: 'ආයුබෝවන්',
    welcomeSubtitle: 'ඔබගේ ආයෝජන ගමන පහසු කරමු.',
    newChat: 'නව කතාබහක්',
    searchPlaceholder: 'කතාබහ සොයන්න',
    searchEmptyTitle: 'ගැලපෙන කතාබහ නොමැත',
    searchEmptySubtitle: 'වෙනත් වචනයක් උත්සාහ කරන්න හෝ සෙවීම මකන්න.',
    clearSearch: 'සෙවීම මකන්න',
    recentConversations: 'කතාබහ',
    archivedConversations: 'සංරක්ෂිත',
    showArchived: 'සංරක්ෂිත පෙන්වන්න',
    showActive: 'සක්‍රිය පෙන්වන්න',
    rename: 'නම වෙනස් කරන්න',
    archive: 'සංරක්ෂණය',
    unarchive: 'නැවත ගන්න',
    delete: 'මකන්න',
    cancel: 'අවලංගු කරන්න',
    confirmDeleteTitle: 'කතාබහ මකන්නද?',
    confirmDeleteBody: 'මෙම කතාබහ ඔබගේ වත්මන් ලැයිස්තුවෙන් ඉවත් කරනු ඇත.',
    settings: 'සැකසුම්',
    helpAndSupport: 'උදව් සහ සහාය',
    composerPlaceholder: 'CDS ගිණුම් ගැන අසන්න...',
    composerHint: 'යැවීමට Enter · නව පේළියට Shift+Enter',
    send: 'පණිවිඩය යවන්න',
    stop: 'නවත්වන්න',
    copy: 'පිටපත් කරන්න',
    copied: 'පිටපත් විය',
    regenerate: 'නැවත ජනනය කරන්න',
    retry: 'නැවත උත්සාහ කරන්න',
    scrollToBottom: 'පහළට යන්න',
    lightMode: 'ආලෝක',
    darkMode: 'අඳුරු',
    systemMode: 'පද්ධති',
    appearance: 'පෙනුම',
    language: 'භාෂාව',
    signIn: 'පිවිසෙන්න',
    groups: {
      today: 'අද',
      yesterday: 'ඊයේ',
      previous7Days: 'පසුගිය දින 7',
      older: 'පැරණි',
    },
    prompts: [
      {
        id: 'open-cds',
        title: 'CDS ගිණුමක් විවෘත කරන්න',
        prompt: "Let's open a CDS account in Sri Lanka.",
      },
      {
        id: 'learn',
        title: 'ආයෝජනය ගැන ඉගෙන ගන්න',
        prompt: 'Explain how investing on the Colombo Stock Exchange works for beginners.',
      },
      {
        id: 'docs',
        title: 'අවශ්‍ය ලේඛන',
        prompt: 'What documents do I need for an individual CDS account?',
      },
      {
        id: 'senfin',
        title: 'Senfin ගැන',
        prompt: 'Tell me about Senfin and how your team supports CDS onboarding.',
      },
    ],
    previewNotice: 'ආගන්තුක සැසිය · කතාබහ සුරැකීමට සහ CDS අයදුම්පත දිගටම කරගෙන යාමට Google හරහා පිවිසෙන්න',
    phoneVerification: {
      title: 'ජංගම දුරකථන අංකය තහවුරු කරන්න',
      subtitle: 'ලියාපදිංචිය දිගටම කරගෙන යාමට ශ්‍රී ලංකා (+94) ජංගම අංකයක් SMS කේතයකින් තහවුරු කරන්න.',
      mobileLabel: 'ශ්‍රී ලංකා ජංගම දුරකථන අංකය',
      mobilePlaceholder: '077 123 4567',
      sendCode: 'තහවුරු කිරීමේ කේතය යවන්න',
      sending: 'කේතය යවමින්...',
      otpPrompt: 'එවන ලද තහවුරු කිරීමේ කේතය ඇතුළත් කරන්න:',
      verifyCode: 'කේතය තහවුරු කරන්න',
      verifying: 'තහවුරු කරමින්...',
      resend: 'නැවත කේතය යවන්න',
      resendIn: 'නැවත යැවිය හැකි කාලය:',
      changeNumber: 'අංකය වෙනස් කරන්න',
      verifiedTitle: 'දුරකථන අංකය තහවුරු විය',
      invalidCode: 'වැරදි කේතයකි. නැවත පරීක්ෂා කර උත්සාහ කරන්න.',
      expiredCode: 'කේතය කල් ඉකුත් විය. නව කේතයක් ඉල්ලන්න.',
      deliveryFailed: 'SMS යැවීමට නොහැකි විය. පසුව නැවත උත්සාහ කරන්න.',
      rateLimited: 'ඉල්ලීම් වැඩි විය. කරුණාකර මදක් රැඳී සිටින්න.',
      conflictHelp: 'මෙම අංකය පැරණි ගිණුමකට අයත් නම් Senfin සහාය අමතන්න.',
    },
    onboardingStages: {
      barTitle: 'CDS ලියාපදිංචිය',
      pausedTitle: 'ලියාපදිංචිය විරාම ගන්වා ඇත',
      pause: 'විරාමය',
      resume: 'දිගටම කරන්න',
      closeGuide: 'ලියාපදිංචි මාර්ගෝපදේශය වසන්න',
      dbStageLabel: 'දත්ත ගබඩා අදියර',
      gateNotice: 'අවසන් සමාලෝචනය, කැමැත්ත සහ ඉදිරිපත් කිරීමේ ක්‍රියාවලිය සූදානම් (අදියර 15). සජීවී ඉදිරිපත් කිරීම ආරක්ෂක හා නීතිමය අනුමැතිය අපේක්ෂිතයි.',
      openQuestionnaire: 'ප්‍රශ්නාවලිය',
      openReadiness: 'සූදානම',
      openFinalReview: 'අවසන් සමාලෝචනය',
      shortLabels: {
        identity_contact: 'තහවුරු කරන්න',
        document_collection: 'ලේඛන',
        extraction_comparison: 'විශ්ලේෂණය',
        missing_info_validation: 'සම්පූර්ණ කරන්න',
        review_consent_submission: 'සමාලෝචනය',
      },
    },
    notifications: {
      title: 'දැනුම්දීම්',
      unreadTab: 'නොකියවූ',
      allTab: 'සියල්ල',
      preferencesTab: 'මනාප',
      markAllRead: 'සියල්ල කියවූ ලෙස',
      markRead: 'කියවූ ලෙස',
      archive: 'සංරක්ෂණය',
      openMessages: 'පණිවිඩ සහ උපදේශක',
      allCaughtUp: 'සියල්ල යාවත්කාලීනයි',
      emptyTitle: 'දැනුම්දීම් නොමැත',
      emptyBody: 'ආරක්ෂක යාවත්කාලීන සහ Senfin තැරැව්කරු පණිවිඩ මෙහි දිස්වේ.',
      inAppLockedLabel: 'ආරක්ෂක සහ අයදුම්පත් යාවත්කාලීන සඳහා යෙදුම තුළ දැනුම්දීම් සක්‍රියව පවතී.',
      externalDisabledNotice: 'අනුමත සේවා සපයන්නෙකු සැකසෙන තුරු අක්‍රියයි.',
    },
  },
  ta: {
    appName: 'senfin.',
    brandTagline: 'உங்கள் நுண்ணறிவு முதலீட்டு உதவியாளர்',
    welcomeGuest: 'இன்று நான் உங்களுக்கு எப்படி உதவ முடியும்?',
    welcomeAuthPrefix: 'வணக்கம்',
    welcomeSubtitle: 'உங்கள் முதலீட்டுப் பயணத்தை எளிமையாக்குவோம்.',
    newChat: 'புதிய உரையாடல்',
    searchPlaceholder: 'உரையாடல்களைத் தேடுங்கள்',
    searchEmptyTitle: 'பொருந்தும் உரையாடல்கள் இல்லை',
    searchEmptySubtitle: 'வேறு சொல்லை முயற்சிக்கவும் அல்லது தேடலை நீக்கவும்.',
    clearSearch: 'தேடலை நீக்கு',
    recentConversations: 'உரையாடல்கள்',
    archivedConversations: 'காப்பகம்',
    showArchived: 'காப்பகத்தைக் காட்டு',
    showActive: 'நடப்பைக் காட்டு',
    rename: 'பெயர் மாற்று',
    archive: 'காப்பகப்படுத்து',
    unarchive: 'மீட்டெடு',
    delete: 'நீக்கு',
    cancel: 'ரத்து செய்',
    confirmDeleteTitle: 'உரையாடலை நீக்கவா?',
    confirmDeleteBody: 'இந்த உரையாடல் உங்கள் தற்போதைய பட்டியலில் இருந்து நீக்கப்படும்.',
    settings: 'அமைப்புகள்',
    helpAndSupport: 'உதவி மற்றும் ஆதரவு',
    composerPlaceholder: 'CDS கணக்கு பற்றி கேளுங்கள்...',
    composerHint: 'அனுப்ப Enter · புதிய வரிக்கு Shift+Enter',
    send: 'செய்தி அனுப்பு',
    stop: 'நிறுத்து',
    copy: 'நகலெடு',
    copied: 'நகலெடுக்கப்பட்டது',
    regenerate: 'மீண்டும் உருவாக்கு',
    retry: 'மீண்டும் முயற்சி',
    scrollToBottom: 'கீழே செல்லவும்',
    lightMode: 'ஒளி',
    darkMode: 'இருள்',
    systemMode: 'அமைப்பு',
    appearance: 'தோற்றம்',
    language: 'மொழி',
    signIn: 'உள்நுழைய',
    groups: {
      today: 'இன்று',
      yesterday: 'நேற்று',
      previous7Days: 'கடந்த 7 நாட்கள்',
      older: 'பழையவை',
    },
    prompts: [
      {
        id: 'open-cds',
        title: 'CDS கணக்கைத் திறக்கவும்',
        prompt: "Let's open a CDS account in Sri Lanka.",
      },
      {
        id: 'learn',
        title: 'முதலீடு பற்றி அறியவும்',
        prompt: 'Explain how investing on the Colombo Stock Exchange works for beginners.',
      },
      {
        id: 'docs',
        title: 'தேவையான ஆவணங்கள்',
        prompt: 'What documents do I need for an individual CDS account?',
      },
      {
        id: 'senfin',
        title: 'Senfin பற்றி',
        prompt: 'Tell me about Senfin and how your team supports CDS onboarding.',
      },
    ],
    previewNotice: 'விருந்தினர் அமர்வு · உரையாடல்களைச் சேமித்து CDS விண்ணப்பத்தைத் தொடர Google மூலம் உள்நுழையவும்',
    phoneVerification: {
      title: 'கைபேசி எண்ணைச் சரிபார்க்கவும்',
      subtitle: 'பதிவைத் தொடர இலங்கை (+94) கைபேசி எண்ணை SMS குறியீடு மூலம் சரிபார்க்கவும்.',
      mobileLabel: 'இலங்கை கைபேசி எண்',
      mobilePlaceholder: '077 123 4567',
      sendCode: 'சரிபார்ப்பு குறியீட்டை அனுப்பு',
      sending: 'குறியீடு அனுப்பப்படுகிறது...',
      otpPrompt: 'அனுப்பப்பட்ட சரிபார்ப்பு குறியீட்டை உள்ளிடவும்:',
      verifyCode: 'குறியீட்டைச் சரிபார்',
      verifying: 'சரிபார்க்கப்படுகிறது...',
      resend: 'மீண்டும் குறியீட்டை அனுப்பு',
      resendIn: 'மீண்டும் அனுப்ப:',
      changeNumber: 'எண்ணை மாற்று',
      verifiedTitle: 'கைபேசி எண் சரிபார்க்கப்பட்டது',
      invalidCode: 'தவறான குறியீடு. சரிபார்த்து மீண்டும் முயற்சிக்கவும்.',
      expiredCode: 'குறியீடு காலாவதியானது. புதிய குறியீட்டைக் கோரவும்.',
      deliveryFailed: 'SMS அனுப்ப முடியவில்லை. பின்னர் மீண்டும் முயற்சிக்கவும்.',
      rateLimited: 'அதிக முயற்சிகள். தயவுசெய்து சிறிது நேரம் காத்திருக்கவும்.',
      conflictHelp: 'இந்த எண் பழைய கணக்கில் இருந்தால் Senfin ஆதரவைத் தொடர்பு கொள்ளவும்.',
    },
    onboardingStages: {
      barTitle: 'CDS பதிவு',
      pausedTitle: 'பதிவு இடைநிறுத்தப்பட்டது',
      pause: 'இடைநிறுத்து',
      resume: 'தொடரவும்',
      closeGuide: 'பதிவு வழிகாட்டியை மூடு',
      dbStageLabel: 'தரவுத்தள நிலை',
      gateNotice: 'இறுதி மதிப்பாய்வு, சம்மதம் மற்றும் சமர்ப்பிப்பு தயார் (நிலை 15). நேரடி சமர்ப்பிப்பு பாதுகாப்பு மற்றும் சட்ட ஒப்புதலுக்குக் காத்திருக்கிறது.',
      openQuestionnaire: 'கேள்வித்தாள்',
      openReadiness: 'தயார்நிலை',
      openFinalReview: 'இறுதி மதிப்பாய்வு',
      shortLabels: {
        identity_contact: 'சரிபார்',
        document_collection: 'ஆவணங்கள்',
        extraction_comparison: 'பகுப்பாய்வு',
        missing_info_validation: 'நிரப்பு',
        review_consent_submission: 'மதிப்பாய்வு',
      },
    },
    notifications: {
      title: 'அறிவிப்புகள்',
      unreadTab: 'படிக்காதவை',
      allTab: 'அனைத்தும்',
      preferencesTab: 'விருப்பங்கள்',
      markAllRead: 'அனைத்தையும் படி',
      markRead: 'படித்ததாக குறி',
      archive: 'காப்பகப்படுத்து',
      openMessages: 'செய்திகள் மற்றும் ஆலோசகர்',
      allCaughtUp: 'அனைத்தும் புதுப்பிக்கப்பட்டது',
      emptyTitle: 'அறிவிப்புகள் இல்லை',
      emptyBody: 'பாதுகாப்பு புதுப்பிப்புகள் மற்றும் Senfin தரகர் செய்திகள் இங்கே தோன்றும்.',
      inAppLockedLabel: 'பாதுகாப்பு மற்றும் விண்ணப்ப புதுப்பிப்புகளுக்கு பயன்பாட்டு அறிவிப்புகள் இயக்கப்பட்டிருக்கும்.',
      externalDisabledNotice: 'அங்கீகரிக்கப்பட்ட சேவை வழங்குநர் அமைக்கப்படும் வரை முடக்கப்பட்டுள்ளது.',
    },
  },
};

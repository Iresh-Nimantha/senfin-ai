import { computeAgreementContentHash } from './consent-versioning';
import { type ConsentDefinition, type LocalizedText } from './types';

function makeDefinition(
  input: Omit<ConsentDefinition, 'contentHash'>,
): ConsentDefinition {
  return {
    ...input,
    contentHash: computeAgreementContentHash({
      consentKey: input.consentKey,
      textVersion: input.textVersion,
      effectiveDate: input.effectiveDate,
      approvedText: input.approvedText,
    }),
  };
}

/**
 * Versioned legal agreement registry for Phase 15.
 *
 * IMPORTANT: Official legally binding Senfin Securities and CSE CDS legal wording
 * is pending formal legal sign-off. Those entries are explicitly flagged
 * `approvalStatus: 'pending_approval'` so production submission gates fail closed
 * until approved legal copy is imported. No legal wording is fabricated.
 */
export const CONSENT_REGISTRY: readonly ConsentDefinition[] = [
  makeDefinition({
    consentKey: 'information_accuracy_declaration',
    category: 'information_accuracy',
    title: {
      en: 'Declaration of Accuracy',
      si: 'තොරතුරු නිවැරදි බවට ප්‍රකාශය',
      ta: 'தகவல் துல்லிய அறிவிப்பு',
    },
    approvedText: {
      en: 'Technical declaration preview: I confirm that the information and supporting documents I reviewed in this application are complete and accurate to the best of my knowledge. Official Senfin legal wording awaits final compliance approval.',
      si: 'තාක්ෂණික පෙරදසුන: මෙම අයදුම්පතේ මා සමාලෝචනය කළ තොරතුරු සහ ලේඛන නිවැරදි හා සම්පූර්ණ බව මම තහවුරු කරමි. නිල නීතිමය වචන සමාලෝචනයට යටත්ව පවතී.',
      ta: 'தொழில்நுட்ப முன்னோட்டம்: இந்த விண்ணப்பத்தில் நான் மதிப்பாய்வு செய்த தகவல்களும் ஆவணங்களும் சரியானவை மற்றும் முழுமையானவை என்பதை உறுதிப்படுத்துகிறேன். அதிகாரப்பூர்வ சட்ட வாசகம் இறுதி ஒப்புதலுக்குக் காத்திருக்கிறது.',
    },
    textVersion: '2026.15.1-preview',
    supportedLanguages: ['en', 'si', 'ta'],
    effectiveDate: '2026-12-01',
    sourceReference: 'senfin-legal-pending-signoff',
    approvalStatus: 'pending_approval',
    applicabilityConditions: [],
    mandatoryState: 'mandatory',
    acceptanceMethod: 'explicit_checkbox_click',
    documentReference: null,
    boundToApplicationSnapshot: true,
  }),
  makeDefinition({
    consentKey: 'privacy_data_processing_notice',
    category: 'data_processing',
    title: {
      en: 'Privacy & Data Processing Notice',
      si: 'පෞද්ගලිකත්වය සහ දත්ත සැකසුම් දැන්වීම',
      ta: 'தனியுரிமை மற்றும் தரவு செயலாக்க அறிவிப்பு',
    },
    approvedText: {
      en: 'Technical notice preview: Your identity, contact, banking, and supporting documents are used strictly for CDS onboarding review by authorized Senfin staff. Official PDPA-aligned privacy notice wording awaits legal sign-off.',
      si: 'තාක්ෂණික දැන්වීම් පෙරදසුන: ඔබේ ලේඛන සහ තොරතුරු Senfin බලයලත් කාර්ය මණ්ඩලය විසින් CDS ලියාපදිංචි සමාලෝචනය සඳහා පමණක් භාවිත කෙරේ. නිල දැන්වීම නීති අනුමැතිය අපේක්ෂිතයි.',
      ta: 'தொழில்நுட்ப அறிவிப்பு முன்னோட்டம்: உங்கள் ஆவணங்கள் மற்றும் தகவல்கள் அங்கீகரிக்கப்பட்ட Senfin பணியாளர்களால் CDS மதிப்பாய்வுக்கு மட்டுமே பயன்படுத்தப்படும். அதிகாரப்பூர்வ அறிவிப்பு சட்ட ஒப்புதலுக்குக் காத்திருக்கிறது.',
    },
    textVersion: '2026.15.1-preview',
    supportedLanguages: ['en', 'si', 'ta'],
    effectiveDate: '2026-12-01',
    sourceReference: 'senfin-privacy-notice-pending-signoff',
    approvalStatus: 'pending_approval',
    applicabilityConditions: [],
    mandatoryState: 'mandatory',
    acceptanceMethod: 'explicit_checkbox_click',
    documentReference: null,
    boundToApplicationSnapshot: false,
  }),
  makeDefinition({
    consentKey: 'cds_application_declaration',
    category: 'cds_agreement',
    title: {
      en: 'CDS Application Handover Declaration',
      si: 'CDS අයදුම්පත් භාරදීමේ ප්‍රකාශය',
      ta: 'CDS விண்ணப்ப ஒப்படைப்பு அறிவிப்பு',
    },
    approvedText: {
      en: 'Technical declaration preview: I understand that submitting sends this application into the Senfin broker review queue. Submission does not guarantee approval or confirm that an external CDS account has been opened. Official CSE CDS agreement text awaits import.',
      si: 'තාක්ෂණික පෙරදසුන: ඉදිරිපත් කිරීමෙන් අයදුම්පත Senfin තැරැව්කරු සමාලෝචන පෝලිමට යොමු කෙරේ. මෙය බාහිර CDS ගිණුමක් විවෘත වූ බවට තහවුරු කිරීමක් නොවේ. නිල CDS ගිවිසුම ආයාත කිරීම අපේක්ෂිතයි.',
      ta: 'தொழில்நுட்ப முன்னோட்டம்: சமர்ப்பித்தல் உங்கள் விண்ணப்பத்தை Senfin தரகர் மதிப்பாய்வு வரிசைக்கு அனுப்புகிறது. இது வெளிப்புற CDS கணக்கு திறக்கப்பட்டது என்பதற்கான உறுதி அல்ல. அதிகாரப்பூர்வ CDS ஒப்பந்தம் நிலுவையில் உள்ளது.',
    },
    textVersion: '2026.15.1-preview',
    supportedLanguages: ['en', 'si', 'ta'],
    effectiveDate: '2026-12-01',
    sourceReference: 'cse-cds-agreement-pending-import',
    approvalStatus: 'pending_approval',
    applicabilityConditions: [],
    mandatoryState: 'mandatory',
    acceptanceMethod: 'explicit_checkbox_click',
    documentReference: null,
    boundToApplicationSnapshot: true,
  }),
  makeDefinition({
    consentKey: 'broker_service_acknowledgment',
    category: 'broker_agreement',
    title: {
      en: 'Broker Review & Follow-Up Acknowledgment',
      si: 'තැරැව්කරු සමාලෝචන දැනුම්දීම',
      ta: 'தரகர் மதிப்பாய்வு மற்றும் தொடர்பு ஒப்புகை',
    },
    approvedText: {
      en: 'Technical notice preview: Authorized Senfin compliance or brokerage staff may contact you via your verified contact channels if additional information is needed during review. Official broker agreement terms await sign-off.',
      si: 'තාක්ෂණික පෙරදසුන: සමාලෝචනය අතරතුර අමතර තොරතුරු අවශ්‍ය වුවහොත් Senfin කාර්ය මණ්ඩලය ඔබගේ තහවුරු කළ සම්බන්ධතා මාර්ග හරහා සම්බන්ධ වනු ඇත. නිල ගිවිසුම් කොන්දේසි අපේක්ෂිතයි.',
      ta: 'தொழில்நுட்ப முன்னோட்டம்: மதிப்பாய்வின் போது கூடுதல் தகவல் தேவைப்பட்டால் அங்கீகரிக்கப்பட்ட Senfin பணியாளர்கள் உங்கள் சரிபார்க்கப்பட்ட தொடர்பு வழியாகத் தொடர்புகொள்வார்கள். அதிகாரப்பூர்வ விதிமுறைகள் நிலுவையில் உள்ளன.',
    },
    textVersion: '2026.15.1-preview',
    supportedLanguages: ['en', 'si', 'ta'],
    effectiveDate: '2026-12-01',
    sourceReference: 'senfin-broker-terms-pending-signoff',
    approvalStatus: 'pending_approval',
    applicabilityConditions: [],
    mandatoryState: 'mandatory',
    acceptanceMethod: 'explicit_checkbox_click',
    documentReference: null,
    boundToApplicationSnapshot: true,
  }),
  makeDefinition({
    consentKey: 'optional_market_updates',
    category: 'marketing_optional',
    title: {
      en: 'Optional Market Research & Educational Updates',
      si: 'විකල්ප වෙළඳපොළ පර්යේෂණ සහ අධ්‍යාපනික යාවත්කාලීන',
      ta: 'விருப்ப சந்தை ஆராய்ச்சி மற்றும் கல்வி அறிவிப்புகள்',
    },
    approvedText: {
      en: 'Optional: I would like to receive educational market updates from Senfin. Declining this option does not affect my CDS registration application.',
      si: 'විකල්පයි: Senfin වෙතින් අධ්‍යාපනික වෙළඳපොළ යාවත්කාලීන ලබා ගැනීමට මම කැමැත්තෙමි. මෙය ප්‍රතික්ෂේප කිරීම ඔබේ ලියාපදිංචියට බලපාන්නේ නැත.',
      ta: 'விருப்பத்தேர்வு: Senfin இலிருந்து கல்வி சந்தை அறிவிப்புகளைப் பெற விரும்புகிறேன். இதை மறுப்பது உங்கள் CDS விண்ணப்பத்தைப் பாதிக்காது.',
    },
    textVersion: '2026.15.1-preview',
    supportedLanguages: ['en', 'si', 'ta'],
    effectiveDate: '2026-12-01',
    sourceReference: 'senfin-marketing-opt-in-policy',
    approvalStatus: 'approved',
    applicabilityConditions: [],
    mandatoryState: 'optional',
    acceptanceMethod: 'explicit_checkbox_click',
    documentReference: null,
    boundToApplicationSnapshot: false,
  }),
];

export function getConsentDefinitionByKey(
  consentKey: string,
  registry: readonly ConsentDefinition[] = CONSENT_REGISTRY,
): ConsentDefinition | null {
  return registry.find((d) => d.consentKey === consentKey) ?? null;
}

export const CONSENT_LEGAL_APPROVAL_NOTE: LocalizedText = {
  en: 'Mandatory legal agreement text is currently flagged pending_approval awaiting formal Senfin and CSE CDS compliance sign-off.',
  si: 'අනිවාර්ය නීතිමය ගිවිසුම් පාඨ Senfin සහ CSE CDS අනුකූලතා අනුමැතිය අපේක්ෂිතව පවතී.',
  ta: 'கட்டாய சட்ட ஒப்பந்த வாசகங்கள் Senfin மற்றும் CSE CDS இணக்க ஒப்புதலுக்குக் காத்திருக்கின்றன.',
};

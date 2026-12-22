import { CONSENT_REGISTRY } from './consent-registry';
import { isContentHashMismatch, isVersionMismatch } from './consent-versioning';
import type {
  ConsentAcceptanceRecord,
  ConsentDefinition,
  EvaluatedConsentRequirement,
} from './types';

function matchesConditions(
  def: ConsentDefinition,
  fieldValues: Record<string, string | boolean | null | undefined>,
): boolean {
  if (def.applicabilityConditions.length === 0) return true;
  return def.applicabilityConditions.every((cond) => {
    const val = fieldValues[cond.fieldKey];
    return typeof val === 'string' && val.toLowerCase() === cond.equals.toLowerCase();
  });
}

/**
 * Deterministically evaluates consent applicability, version validity,
 * approval status, and snapshot binding.
 *
 * Safeguards:
 * - Never bundles optional marketing consent into mandatory registration requirements.
 * - Never treats unknown, unapproved, or invalidated consent as satisfied for production.
 * - In preview/sandbox mode (`allowPendingLegalInPreview: true`), explicitly records
 *   `isLegalTextApproved: false` while allowing structural workflow verification.
 */
export function evaluateConsentRequirements(params: {
  fieldValues: Record<string, string | boolean | null | undefined>;
  records: readonly ConsentAcceptanceRecord[];
  currentApplicationSnapshotHash: string | null;
  liveProductionMode?: boolean;
  registry?: readonly ConsentDefinition[];
}): EvaluatedConsentRequirement[] {
  const registry = params.registry ?? CONSENT_REGISTRY;
  const liveMode = Boolean(params.liveProductionMode);

  return registry.map((def) => {
    const applicable = matchesConditions(def, params.fieldValues);
    if (!applicable) {
      return {
        definition: def,
        effectiveMandatoryState: 'not_applicable',
        isApplicable: false,
        isLegalTextApproved: def.approvalStatus === 'approved',
        blocksProductionSubmission: false,
        reasonCode: 'NOT_APPLICABLE',
        message: {
          en: 'This agreement does not apply to your current application.',
          si: 'මෙම ගිවිසුම ඔබේ වත්මන් අයදුම්පතට අදාළ නොවේ.',
          ta: 'இந்த ஒப்பந்தம் உங்கள் தற்போதைய விண்ணப்பத்திற்குப் பொருந்தாது.',
        },
        currentRecord: null,
        isSatisfied: true,
        requiresReacceptance: false,
      };
    }

    const latest =
      params.records
        .filter((r) => r.consentKey === def.consentKey)
        .sort((a, b) => b.acceptedAt.localeCompare(a.acceptedAt))[0] ?? null;

    const isLegalApproved = def.approvalStatus === 'approved';
    const isMandatory = def.mandatoryState === 'mandatory' || def.mandatoryState === 'conditional';

    if (isMandatory && !isLegalApproved && liveMode) {
      return {
        definition: def,
        effectiveMandatoryState: def.mandatoryState,
        isApplicable: true,
        isLegalTextApproved: false,
        blocksProductionSubmission: true,
        reasonCode: 'LEGAL_TEXT_PENDING_APPROVAL',
        message: {
          en: 'Official approved legal text is unavailable; production submission is blocked until compliance approval.',
          si: 'නිල අනුමත නීතිමය පාඨය නොමැත; අනුකූලතා අනුමැතිය ලැබෙන තුරු ඉදිරිපත් කිරීම අවහිර කර ඇත.',
          ta: 'அதிகாரப்பூர்வ சட்ட வாசகம் இல்லை; இணக்க ஒப்புதல் கிடைக்கும் வரை சமர்ப்பிப்பு தடுக்கப்பட்டுள்ளது.',
        },
        currentRecord: latest,
        isSatisfied: false,
        requiresReacceptance: true,
      };
    }

    if (!latest) {
      return {
        definition: def,
        effectiveMandatoryState: def.mandatoryState,
        isApplicable: true,
        isLegalTextApproved: isLegalApproved,
        blocksProductionSubmission: isMandatory && !isLegalApproved,
        reasonCode: isMandatory ? 'CONSENT_REQUIRED' : 'OPTIONAL_NOT_SELECTED',
        message: isMandatory
          ? {
              en: 'Explicit acceptance is required before submission.',
              si: 'ඉදිරිපත් කිරීමට පෙර පැහැදිලි කැමැත්ත අවශ්‍ය වේ.',
              ta: 'சமர்ப்பிக்கும் முன் வெளிப்படையான சம்மதம் தேவை.',
            }
          : {
              en: 'Optional agreement — you may accept or leave unselected.',
              si: 'විකල්ප ගිවිසුමකි — ඔබට තෝරා ගැනීමට හෝ මඟ හැරීමට හැක.',
              ta: 'விருப்ப ஒப்பந்தம் — ஏற்கலாம் அல்லது தவிர்க்கலாம்.',
            },
        currentRecord: null,
        isSatisfied: !isMandatory,
        requiresReacceptance: false,
      };
    }

    const versionChanged = isVersionMismatch(latest.textVersion, def.textVersion);
    const hashChanged = isContentHashMismatch(latest.contentHash, def.contentHash);
    const snapshotChanged =
      def.boundToApplicationSnapshot &&
      params.currentApplicationSnapshotHash !== null &&
      latest.applicationSnapshotHash !== null &&
      latest.applicationSnapshotHash !== params.currentApplicationSnapshotHash;
    const invalidated = latest.status !== 'active' || versionChanged || hashChanged || snapshotChanged;

    if (invalidated) {
      return {
        definition: def,
        effectiveMandatoryState: def.mandatoryState,
        isApplicable: true,
        isLegalTextApproved: isLegalApproved,
        blocksProductionSubmission: isMandatory && !isLegalApproved,
        reasonCode: versionChanged || hashChanged
          ? 'CONSENT_VERSION_UPDATED'
          : snapshotChanged
            ? 'CONSENT_SNAPSHOT_INVALIDATED'
            : 'CONSENT_INVALIDATED',
        message: {
          en: versionChanged || hashChanged
            ? 'Agreement wording updated; renewed explicit acceptance is required.'
            : 'Application content changed after acceptance; please review and confirm again.',
          si: 'අයදුම්පත් තොරතුරු හෝ ගිවිසුම වෙනස් වී ඇත; නැවත පැහැදිලි කැමැත්ත අවශ්‍යයි.',
          ta: 'விண்ணப்ப விவரங்கள் அல்லது ஒப்பந்தம் மாறியுள்ளது; மீண்டும் சம்மதம் தேவை.',
        },
        currentRecord: latest,
        isSatisfied: !isMandatory,
        requiresReacceptance: isMandatory,
      };
    }

    const satisfied = isMandatory ? latest.accepted === true : true;
    return {
      definition: def,
      effectiveMandatoryState: def.mandatoryState,
      isApplicable: true,
      isLegalTextApproved: isLegalApproved,
      blocksProductionSubmission: isMandatory && !isLegalApproved,
      reasonCode: latest.accepted ? 'CONSENT_ACCEPTED' : 'CONSENT_DECLINED',
      message: latest.accepted
        ? {
            en: isLegalApproved
              ? 'Accepted and cryptographically bound.'
              : 'Accepted in preview mode (official legal text pending approval).',
            si: isLegalApproved
              ? 'පිළිගෙන ස්නැප්ෂොට් සමඟ සම්බන්ධ කර ඇත.'
              : 'පෙරදසුන් මාදිලියේ පිළිගන්නා ලදී.',
            ta: isLegalApproved
              ? 'ஏற்கப்பட்டு பாதுகாப்புடன் இணைக்கப்பட்டது.'
              : 'முன்னோட்ட முறையில் ஏற்கப்பட்டது.',
          }
        : {
            en: isMandatory ? 'Mandatory agreement cannot be declined.' : 'Optional agreement declined.',
            si: isMandatory ? 'අනිවාර්ය ගිවිසුම ප්‍රතික්ෂේප කළ නොහැක.' : 'විකල්ප ගිවිසුම ප්‍රතික්ෂේප කරන ලදී.',
            ta: isMandatory ? 'கட்டாய ஒப்பந்தத்தை மறுக்க முடியாது.' : 'விருப்ப ஒப்பந்தம் மறுக்கப்பட்டது.',
          },
      currentRecord: latest,
      isSatisfied: satisfied,
      requiresReacceptance: !satisfied,
    };
  });
}

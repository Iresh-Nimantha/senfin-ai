import type { SupportedLocale } from '@/src/lib/i18n/dictionaries';
import type { FieldCategory } from '@/src/lib/onboarding/field-registry';

export type ClientLocalizedCopy = Record<SupportedLocale, string>;

export type ClientConditionExpression =
  | { op: 'always' }
  | { op: 'never' }
  | { op: 'equals'; fieldKey: string; value: string | number | boolean }
  | { op: 'not_equals'; fieldKey: string; value: string | number | boolean }
  | { op: 'in'; fieldKey: string; values: Array<string | number | boolean> }
  | { op: 'not_in'; fieldKey: string; values: Array<string | number | boolean> }
  | { op: 'exists'; fieldKey: string }
  | { op: 'missing'; fieldKey: string }
  | { op: 'greater_than'; fieldKey: string; value: number }
  | { op: 'less_than'; fieldKey: string; value: number }
  | { op: 'all'; conditions: ClientConditionExpression[] }
  | { op: 'any'; conditions: ClientConditionExpression[] }
  | { op: 'pending_rule_approval'; ruleRef: string };

export type ClientAnswerValue = string | boolean | string[] | null;

export type ClientInputType =
  | 'text'
  | 'textarea'
  | 'email'
  | 'phone'
  | 'numeric'
  | 'currency'
  | 'date'
  | 'select'
  | 'searchable_select'
  | 'radio'
  | 'checkbox'
  | 'multi_select'
  | 'address'
  | 'bank_selector'
  | 'branch_selector'
  | 'document_upload'
  | 'evidence_review'
  | 'conflict_resolution'
  | 'confirmation';

export interface ClientQuestionOption {
  value: string;
  label: ClientLocalizedCopy;
  approvalStatus: 'approved_baseline' | 'reference_registry' | 'pending_approval';
}

export interface ClientQuestionValidationRules {
  required: boolean;
  minLength?: number;
  maxLength?: number;
  pattern?: string;
  patternMessage?: ClientLocalizedCopy;
  preserveLeadingZeros?: boolean;
  mustBeExplicitChoice?: boolean;
  pendingOfficialRule?: boolean;
  parentFieldKey?: string;
}

export interface ClientQuestionSourceReference {
  origin: string;
  label: ClientLocalizedCopy;
  isConfirmed: boolean;
  isUncertain?: boolean;
}

export interface ClientQuestionnaireQuestion {
  questionId: string;
  fieldKey: string;
  categoryKey: FieldCategory;
  groupKey: string;
  label: ClientLocalizedCopy;
  description: ClientLocalizedCopy;
  helpText: ClientLocalizedCopy;
  placeholder?: ClientLocalizedCopy;
  inputType: ClientInputType;
  dataType: 'string' | 'identifier_string' | 'boolean' | 'number' | 'date' | 'string_array' | 'address_object';
  requiredState: 'required' | 'conditional_required' | 'optional' | 'not_applicable' | 'pending_rule_approval';
  applicabilityState: 'required' | 'optional' | 'not_applicable' | 'unknown' | 'requires_review';
  selectionReason: string;
  suggestedValue: ClientAnswerValue;
  maskedSuggestedValue: string | null;
  currentValue: ClientAnswerValue;
  sourceReference: ClientQuestionSourceReference | null;
  validationRules: ClientQuestionValidationRules;
  allowedOptions: ClientQuestionOption[];
  optionSource: string;
  visibilityConditions: ClientConditionExpression;
  dependencyFields: string[];
  confirmationRequired: boolean;
  isComplianceQuestion: boolean;
  questionVersion: string;
  legalTextLocked: boolean;
  editableState: 'editable' | 'readonly_verified' | 'locked' | 'requires_otp_flow';
  displayOrder: number;
  hasConflict: boolean;
  approvalNotice?: ClientLocalizedCopy;
}

export interface ClientQuestionnaireGroup {
  groupKey: string;
  categoryKey: FieldCategory;
  title: ClientLocalizedCopy;
  description: ClientLocalizedCopy;
  questionIds: string[];
  isComplexDeclaration: boolean;
}

export interface ClientQuestionnaireCompletion {
  totalApplicableQuestions: number;
  requiredTotal: number;
  requiredCompleted: number;
  requiredMissing: number;
  suggestedAwaitingConfirmation: number;
  invalidCount: number;
  blockingConflictCount: number;
  unresolvedConditionalCount: number;
  percentage: number;
  isComplete: boolean;
}

export interface ClientQuestionnaireDefinition {
  questionnaireId: string;
  applicationId: string;
  categoryKey: FieldCategory | 'all_active';
  title: ClientLocalizedCopy;
  description: ClientLocalizedCopy;
  language: SupportedLocale;
  rulesVersion: string;
  fieldRegistryVersion: string;
  questionnaireVersion: string;
  referenceDataVersion: string;
  applicationRevision: number;
  isStale: boolean;
  stalenessReasons: string[];
  questions: ClientQuestionnaireQuestion[];
  groups: ClientQuestionnaireGroup[];
  completionRequirements: ClientQuestionnaireCompletion;
  isPreviewMode?: boolean;
}

/**
 * Pure, allowlisted client-side condition evaluator mirroring server semantics.
 * Never executes arbitrary JavaScript or SQL.
 */
export function evaluateClientCondition(
  condition: ClientConditionExpression,
  values: Readonly<Record<string, ClientAnswerValue | undefined>>,
): 'true' | 'false' | 'unknown' | 'requires_review' {
  switch (condition.op) {
    case 'always':
      return 'true';
    case 'never':
      return 'false';
    case 'pending_rule_approval':
      return 'requires_review';
    case 'exists': {
      const v = values[condition.fieldKey];
      if (v === undefined || v === null || v === '') return 'false';
      if (Array.isArray(v)) return v.length > 0 ? 'true' : 'false';
      return 'true';
    }
    case 'missing': {
      const v = values[condition.fieldKey];
      if (v === undefined || v === null || v === '') return 'true';
      if (Array.isArray(v)) return v.length === 0 ? 'true' : 'false';
      return 'false';
    }
    case 'equals': {
      const v = values[condition.fieldKey];
      if (v === undefined || v === null || v === '') return 'unknown';
      return v === condition.value ? 'true' : 'false';
    }
    case 'not_equals': {
      const v = values[condition.fieldKey];
      if (v === undefined || v === null || v === '') return 'unknown';
      return v !== condition.value ? 'true' : 'false';
    }
    case 'in': {
      const v = values[condition.fieldKey];
      if (v === undefined || v === null || v === '') return 'unknown';
      return condition.values.includes(v as string | number | boolean) ? 'true' : 'false';
    }
    case 'not_in': {
      const v = values[condition.fieldKey];
      if (v === undefined || v === null || v === '') return 'unknown';
      return !condition.values.includes(v as string | number | boolean) ? 'true' : 'false';
    }
    case 'greater_than': {
      const v = values[condition.fieldKey];
      if (typeof v !== 'number' && (typeof v !== 'string' || v.trim() === '')) return 'unknown';
      const n = Number(v);
      return Number.isFinite(n) ? (n > condition.value ? 'true' : 'false') : 'unknown';
    }
    case 'less_than': {
      const v = values[condition.fieldKey];
      if (typeof v !== 'number' && (typeof v !== 'string' || v.trim() === '')) return 'unknown';
      const n = Number(v);
      return Number.isFinite(n) ? (n < condition.value ? 'true' : 'false') : 'unknown';
    }
    case 'all': {
      let hasUnknown = false;
      let hasReview = false;
      for (const child of condition.conditions) {
        const res = evaluateClientCondition(child, values);
        if (res === 'false') return 'false';
        if (res === 'requires_review') hasReview = true;
        if (res === 'unknown') hasUnknown = true;
      }
      if (hasReview) return 'requires_review';
      return hasUnknown ? 'unknown' : 'true';
    }
    case 'any': {
      let hasUnknown = false;
      let hasReview = false;
      for (const child of condition.conditions) {
        const res = evaluateClientCondition(child, values);
        if (res === 'true') return 'true';
        if (res === 'requires_review') hasReview = true;
        if (res === 'unknown') hasUnknown = true;
      }
      if (hasReview) return 'requires_review';
      return hasUnknown ? 'unknown' : 'false';
    }
  }
}

/**
 * Returns dependent field keys to clear immediately when a parent field changes.
 * Mirrors server dependency-resolver.ts so client UI never holds stale bank branches.
 */
export function getClientInvalidatedFieldsOnChange(
  fieldKey: string,
  newValue: ClientAnswerValue,
): string[] {
  if (fieldKey === 'bank_name') {
    return ['bank_branch'];
  }
  if (fieldKey === 'correspondence_same_as_residential' && (newValue === 'same' || newValue === true)) {
    return ['correspondence_address_line1', 'correspondence_city', 'correspondence_postal_code'];
  }
  if (fieldKey === 'pep_declaration' && newValue === 'no') {
    return ['pep_details'];
  }
  if (fieldKey === 'tax_residency_outside_sl' && newValue === 'no') {
    return ['foreign_tax_jurisdiction'];
  }
  return [];
}

/**
 * Client-side field validation mirroring server rules for immediate inline feedback.
 * Authoritative validation always runs on the server before persistence.
 */
export function validateClientQuestionValue(
  question: ClientQuestionnaireQuestion,
  rawValue: ClientAnswerValue | undefined,
  language: SupportedLocale,
  isRequiredNow: boolean,
): string | null {
  if (question.editableState === 'readonly_verified' || question.editableState === 'requires_otp_flow') {
    return null;
  }

  if (question.validationRules.pendingOfficialRule) {
    return null;
  }

  if (question.dataType === 'boolean') {
    if (isRequiredNow && rawValue !== true) {
      return language === 'si'
        ? 'ඉදිරියට යාමට පෙර පැහැදිලිව තහවුරු කරන්න.'
        : language === 'ta'
          ? 'தொடர்வதற்கு முன் வெளிப்படையாக உறுதிப்படுத்தவும்.'
          : 'Explicit confirmation is required before continuing.';
    }
    return null;
  }

  const value = typeof rawValue === 'string' ? rawValue.trim() : '';

  if (!value) {
    if (isRequiredNow) {
      return language === 'si'
        ? `${question.label.si} අවශ්‍යයි.`
        : language === 'ta'
          ? `${question.label.ta} அவசியம்.`
          : `${question.label.en} is required.`;
    }
    return null;
  }

  if (question.validationRules.minLength && value.length < question.validationRules.minLength) {
    return language === 'si'
      ? `අවම වශයෙන් අක්ෂර ${question.validationRules.minLength}ක් ඇතුළත් කරන්න.`
      : language === 'ta'
        ? `குறைந்தது ${question.validationRules.minLength} எழுத்துக்களை உள்ளிடவும்.`
        : `Please enter at least ${question.validationRules.minLength} characters.`;
  }

  if (question.validationRules.maxLength && value.length > question.validationRules.maxLength) {
    return language === 'si'
      ? `උපරිම අක්ෂර ${question.validationRules.maxLength}කට වඩා ඇතුළත් නොකරන්න.`
      : language === 'ta'
        ? `${question.validationRules.maxLength} எழுத்துக்களுக்கு மேல் உள்ளிட வேண்டாம்.`
        : `Please enter no more than ${question.validationRules.maxLength} characters.`;
  }

  if (question.validationRules.pattern) {
    const cleaned =
      question.fieldKey === 'nic_number'
        ? value.replace(/\s+/g, '').toUpperCase()
        : question.fieldKey === 'dividend_bank_account'
          ? value.replace(/[\s-]/g, '')
          : value;
    const regex = new RegExp(question.validationRules.pattern);
    if (!regex.test(cleaned)) {
      return (
        question.validationRules.patternMessage?.[language] ??
        'The format appears invalid. Please review it.'
      );
    }
  }

  if (question.dataType === 'date') {
    const isoMatch = /^(\d{4})-(\d{2})-(\d{2})$/.exec(value);
    if (!isoMatch) {
      return language === 'si'
        ? 'දිනය YYYY-MM-DD ආකෘතියෙන් ඇතුළත් කරන්න.'
        : language === 'ta'
          ? 'தேதியை YYYY-MM-DD வடிவத்தில் உள்ளிடவும்.'
          : 'Please enter a valid date (YYYY-MM-DD).';
    }
    const dt = new Date(`${value}T00:00:00Z`);
    if (Number.isNaN(dt.getTime()) || dt.toISOString().slice(0, 10) !== value) {
      return language === 'si'
        ? 'වලංගු දිනයක් ඇතුළත් කරන්න.'
        : language === 'ta'
          ? 'செல்லுபடியாகும் தேதியை உள்ளிடவும்.'
          : 'The date appears invalid. Please review it.';
    }
    if (value > new Date().toISOString().slice(0, 10)) {
      return language === 'si'
        ? 'උපන් දිනය අනාගත දිනයක් විය නොහැක.'
        : language === 'ta'
          ? 'பிறந்த தேதி எதிர்காலத் தேதியாக இருக்க முடியாது.'
          : 'Date cannot be in the future.';
    }
  }

  if (question.allowedOptions.length > 0) {
    const allowed = new Set(question.allowedOptions.map((o) => o.value));
    if (!allowed.has(value)) {
      return 'Please select one of the approved options.';
    }
  }

  return null;
}

export function computeLiveProgress(
  questions: readonly ClientQuestionnaireQuestion[],
  values: Readonly<Record<string, ClientAnswerValue | undefined>>,
  confirmedKeys: ReadonlySet<string>,
): ClientQuestionnaireCompletion {
  let requiredTotal = 0;
  let requiredCompleted = 0;
  let requiredMissing = 0;
  let suggestedAwaitingConfirmation = 0;
  let invalidCount = 0;
  let unresolvedConditionalCount = 0;
  let totalApplicableQuestions = 0;

  for (const q of questions) {
    if (q.validationRules.pendingOfficialRule) continue;
    const outcome = evaluateClientCondition(q.visibilityConditions, values);
    if (outcome === 'false') continue;
    if (outcome === 'unknown') {
      unresolvedConditionalCount += 1;
      continue;
    }
    if (outcome === 'requires_review') continue;

    totalApplicableQuestions += 1;
    const isRequired =
      q.requiredState === 'required' || q.requiredState === 'conditional_required';
    const val = values[q.fieldKey];
    const hasValue =
      q.dataType === 'boolean'
        ? val === true
        : typeof val === 'string' && val.trim().length > 0;

    if (isRequired) {
      requiredTotal += 1;
      const err = validateClientQuestionValue(q, val, 'en', true);
      if (err && hasValue) {
        invalidCount += 1;
      } else if (!hasValue) {
        if (q.suggestedValue !== null && q.suggestedValue !== '' && !confirmedKeys.has(q.fieldKey)) {
          suggestedAwaitingConfirmation += 1;
        }
        requiredMissing += 1;
      } else if (q.confirmationRequired && !confirmedKeys.has(q.fieldKey)) {
        suggestedAwaitingConfirmation += 1;
      } else {
        requiredCompleted += 1;
      }
    }
  }

  const percentage =
    requiredTotal === 0 ? 100 : Math.round((requiredCompleted / requiredTotal) * 100);

  return {
    totalApplicableQuestions,
    requiredTotal,
    requiredCompleted,
    requiredMissing,
    suggestedAwaitingConfirmation,
    invalidCount,
    blockingConflictCount: 0,
    unresolvedConditionalCount,
    percentage,
    isComplete:
      requiredMissing === 0 &&
      invalidCount === 0 &&
      suggestedAwaitingConfirmation === 0 &&
      unresolvedConditionalCount === 0,
  };
}

/**
 * Deterministic preview-mode conversational answer parser for guest testing.
 * Mirrors the server's ambiguity rejection rules (never auto-confirms compliance/consent).
 */
export function parsePreviewConversationalReply(text: string): {
  status: 'proposed' | 'ambiguous' | 'unsupported';
  reason?: string;
  candidates: Array<{ fieldKey: string; value: string; label: string }>;
} {
  const trimmed = text.trim();
  const lower = trimmed.toLowerCase();
  if (!trimmed) {
    return { status: 'unsupported', reason: 'Enter a message first.', candidates: [] };
  }

  const ambiguousPhrases = new Set([
    'yes',
    'no',
    'ok',
    'okay',
    'sure',
    'same',
    'the same one',
    'i work privately',
    'private',
    'same address',
    'ඔව්',
    'නැත',
    'ஆம்',
    'இல்லை',
  ]);
  if (ambiguousPhrases.has(lower)) {
    return {
      status: 'ambiguous',
      reason:
        'This reply is ambiguous without naming the specific question. Compliance and consent choices must always be selected explicitly in the form.',
      candidates: [],
    };
  }

  const candidates: Array<{ fieldKey: string; value: string; label: string }> = [];

  if (/\bself[- ]?employed\b|freelanc|own business/i.test(trimmed)) {
    candidates.push({ fieldKey: 'employment_status', value: 'self_employed', label: 'Employment status' });
  } else if (/\bemployed\b|salaried|work(?:ing)? (?:at|for)\b/i.test(trimmed)) {
    candidates.push({ fieldKey: 'employment_status', value: 'employed', label: 'Employment status' });
  } else if (/\bstudent\b/i.test(trimmed)) {
    candidates.push({ fieldKey: 'employment_status', value: 'student', label: 'Employment status' });
  } else if (/\bretired\b/i.test(trimmed)) {
    candidates.push({ fieldKey: 'employment_status', value: 'retired', label: 'Employment status' });
  }

  const liveMatch = /\blive in ([A-Za-z][A-Za-z\s]{1,35}?)(?:,|\.| and |$)/i.exec(trimmed);
  if (liveMatch) {
    candidates.push({
      fieldKey: 'residential_city',
      value: liveMatch[1].trim(),
      label: 'Town / city',
    });
  }

  const workAtMatch = /\bwork (?:at|for) ([A-Za-z0-9][A-Za-z0-9\s&.,-]{1,50}?)(?: as |\.|,|$)/i.exec(trimmed);
  if (workAtMatch) {
    candidates.push({
      fieldKey: 'employer_name',
      value: workAtMatch[1].trim(),
      label: 'Employer name',
    });
  }

  const roleMatch = /\bas (?:a|an) ([A-Za-z][A-Za-z\s-]{2,40}?)(?:\.|,|$)/i.exec(trimmed);
  if (roleMatch) {
    candidates.push({
      fieldKey: 'occupation',
      value: roleMatch[1].trim(),
      label: 'Occupation / role',
    });
  }

  const bankMatch = /\b(?:bank is|use|bank:)\s*([A-Za-z][A-Za-z\s]{2,45}?)(?:,| branch|\.|$)/i.exec(trimmed);
  if (bankMatch) {
    candidates.push({
      fieldKey: 'bank_name',
      value: bankMatch[1].trim(),
      label: 'Settlement / dividend bank',
    });
  }

  if (/\b(?:same|identical)\s+(?:correspondence|mailing)\s+address\b/i.test(trimmed)) {
    candidates.push({
      fieldKey: 'correspondence_same_as_residential',
      value: 'same',
      label: 'Correspondence address same as residential',
    });
  } else if (/\bdifferent\s+(?:correspondence|mailing)\s+address\b/i.test(trimmed)) {
    candidates.push({
      fieldKey: 'correspondence_same_as_residential',
      value: 'different',
      label: 'Correspondence address same as residential',
    });
  }

  if (candidates.length === 0) {
    return {
      status: 'unsupported',
      reason:
        'No safe structured field updates were matched. Try e.g. "I live in Kandy, work at Example Holdings as an Engineer". Compliance/consent answers are never extracted from chat.',
      candidates: [],
    };
  }

  return { status: 'proposed', candidates };
}

/**
 * Clearly labeled synthetic preview questionnaire for unauthenticated guest exploration.
 * Matches exact server Phase 13 field keys, multilingual labels, and honest pending-rule notices.
 * Zero real applicant data and zero fabricated bank codes, income bands, or legal wording.
 */
export function buildSyntheticPreviewQuestionnaire(
  language: SupportedLocale,
): ClientQuestionnaireDefinition {
  const questions: ClientQuestionnaireQuestion[] = [
    {
      questionId: 'q-full-legal-name',
      fieldKey: 'full_legal_name',
      categoryKey: 'personal',
      groupKey: 'identity_core',
      label: {
        en: 'Full legal name (as per NIC / Passport)',
        si: 'සම්පූර්ණ නීත්‍යානුකූල නම (NIC / ගමන් බලපත්‍රය අනුව)',
        ta: 'முழு சட்டபூர்வ பெயர் (NIC / கடவுச்சீட்டின் படி)',
      },
      description: {
        en: 'Must match your official identity document. Google profile names never overwrite this.',
        si: 'ඔබගේ නිල අනන්‍යතා ලේඛනයට ගැලපිය යුතුය. Google ගිණුම් නම මෙය වෙනස් නොකරයි.',
        ta: 'உங்கள் அதிகாரப்பூர்வ அடையாள ஆவணத்துடன் பொருந்த வேண்டும்.',
      },
      helpText: {
        en: 'Synthetic preview suggestion shown for walkthrough — confirm before continuing.',
        si: 'පෙරදසුන සඳහා යෝජිත නම — ඉදිරියට යාමට පෙර තහවුරු කරන්න.',
        ta: 'முன்னோட்டப் பரிந்துரை — தொடர்வதற்கு முன் உறுதிப்படுத்தவும்.',
      },
      inputType: 'text',
      dataType: 'string',
      requiredState: 'required',
      applicabilityState: 'required',
      selectionReason: 'suggested_awaiting_confirmation',
      suggestedValue: 'Kasun Perera (Preview)',
      maskedSuggestedValue: 'Kasun Perera (Preview)',
      currentValue: null,
      sourceReference: {
        origin: 'extracted_nic',
        label: {
          en: 'Suggested from sample NIC preview (unconfirmed)',
          si: 'නියැදි NIC පෙරදසුනෙන් යෝජිතයි (තහවුරු කර නොමැත)',
          ta: 'மாதிரி NIC முன்னோட்டத்திலிருந்து பரிந்துரைக்கப்பட்டது',
        },
        isConfirmed: false,
      },
      validationRules: { required: true, minLength: 2, maxLength: 160 },
      allowedOptions: [],
      optionSource: 'none',
      visibilityConditions: { op: 'always' },
      dependencyFields: [],
      confirmationRequired: true,
      isComplianceQuestion: false,
      questionVersion: '2026.13.1',
      legalTextLocked: false,
      editableState: 'editable',
      displayOrder: 10,
      hasConflict: false,
    },
    {
      questionId: 'q-nic-number',
      fieldKey: 'nic_number',
      categoryKey: 'personal',
      groupKey: 'identity_core',
      label: {
        en: 'NIC number',
        si: 'ජාතික හැඳුනුම්පත් අංකය (NIC)',
        ta: 'தேசிய அடையாள அட்டை எண் (NIC)',
      },
      description: {
        en: 'Old 9-digit + V/X or new 12-digit Sri Lankan NIC. Leading zeros are preserved strictly as text.',
        si: 'පැරණි අංක 9+V/X හෝ නව අංක 12 NIC අංකය. මුල් බිංදු ආරක්ෂා වේ.',
        ta: 'பழைய 9 இலக்க + V/X அல்லது புதிய 12 இலக்க NIC எண். முன்புற பூஜ்யங்கள் பாதுகாக்கப்படும்.',
      },
      helpText: {
        en: 'Example format: 12 digits or 9 digits followed by V/X.',
        si: 'උදාහරණ: අංක 12ක් හෝ අංක 9ක් + V/X.',
        ta: 'வடிவம்: 12 இலக்கங்கள் அல்லது 9 இலக்கங்கள் + V/X.',
      },
      placeholder: {
        en: 'e.g. 091234567V or 199512345678',
        si: 'උදා: 091234567V හෝ 199512345678',
        ta: 'எ.கா: 091234567V அல்லது 199512345678',
      },
      inputType: 'text',
      dataType: 'identifier_string',
      requiredState: 'required',
      applicabilityState: 'required',
      selectionReason: 'missing_required',
      suggestedValue: null,
      maskedSuggestedValue: null,
      currentValue: null,
      sourceReference: null,
      validationRules: {
        required: true,
        minLength: 10,
        maxLength: 12,
        pattern: '^(?:[0-9]{9}[vVxX]|[0-9]{12})$',
        patternMessage: {
          en: 'Enter a valid Sri Lankan NIC (9 digits followed by V/X, or 12 digits).',
          si: 'වලංගු ශ්‍රී ලංකා NIC අංකයක් ඇතුළත් කරන්න.',
          ta: 'செல்லுபடியாகும் இலங்கை NIC எண்ணை உள்ளிடவும்.',
        },
        preserveLeadingZeros: true,
      },
      allowedOptions: [],
      optionSource: 'none',
      visibilityConditions: { op: 'always' },
      dependencyFields: [],
      confirmationRequired: true,
      isComplianceQuestion: false,
      questionVersion: '2026.13.1',
      legalTextLocked: false,
      editableState: 'editable',
      displayOrder: 20,
      hasConflict: false,
    },
    {
      questionId: 'q-date-of-birth',
      fieldKey: 'date_of_birth',
      categoryKey: 'personal',
      groupKey: 'identity_core',
      label: {
        en: 'Date of birth',
        si: 'උපන් දිනය',
        ta: 'பிறந்த தேதி',
      },
      description: {
        en: 'Always confirm against your official identity document.',
        si: 'ඔබගේ නිල අනන්‍යතා ලේඛනය අනුව උපන් දිනය තහවුරු කරන්න.',
        ta: 'உங்கள் அதிகாரப்பூர்வ அடையாள ஆவணத்தின் படி உறுதிப்படுத்தவும்.',
      },
      helpText: { en: 'Use YYYY-MM-DD format.', si: 'YYYY-MM-DD ආකෘතිය භාවිතා කරන්න.', ta: 'YYYY-MM-DD வடிவம்.' },
      inputType: 'date',
      dataType: 'date',
      requiredState: 'required',
      applicabilityState: 'required',
      selectionReason: 'missing_required',
      suggestedValue: null,
      maskedSuggestedValue: null,
      currentValue: null,
      sourceReference: null,
      validationRules: { required: true },
      allowedOptions: [],
      optionSource: 'none',
      visibilityConditions: { op: 'always' },
      dependencyFields: ['nic_number'],
      confirmationRequired: true,
      isComplianceQuestion: false,
      questionVersion: '2026.13.1',
      legalTextLocked: false,
      editableState: 'editable',
      displayOrder: 30,
      hasConflict: false,
    },
    {
      questionId: 'q-email-address',
      fieldKey: 'email_address',
      categoryKey: 'contact',
      groupKey: 'contact_core',
      label: {
        en: 'Account / contact email address',
        si: 'ගිණුමේ / සම්බන්ධතා විද්‍යුත් තැපැල් ලිපිනය',
        ta: 'தொடர்பு மின்னஞ்சல் முகவரி',
      },
      description: {
        en: 'Used for CDS notices and onboarding updates.',
        si: 'CDS දැනුම්දීම් සහ යාවත්කාලීන කිරීම් සඳහා භාවිතා වේ.',
        ta: 'CDS அறிவிப்புகளுக்குப் பயன்படுத்தப்படும்.',
      },
      helpText: { en: 'Enter a valid email address.', si: 'වලංගු විද්‍යුත් තැපෑලක් ඇතුළත් කරන්න.', ta: 'செல்லுபடியாகும் மின்னஞ்சலை உள்ளிடவும்.' },
      inputType: 'email',
      dataType: 'string',
      requiredState: 'required',
      applicabilityState: 'required',
      selectionReason: 'missing_required',
      suggestedValue: null,
      maskedSuggestedValue: null,
      currentValue: null,
      sourceReference: null,
      validationRules: {
        required: true,
        maxLength: 160,
        pattern: '^[^\\s@]+@[^\\s@]+\\.[^\\s@]+$',
        patternMessage: {
          en: 'Enter a valid email address.',
          si: 'වලංගු විද්‍යුත් තැපැල් ලිපිනයක් ඇතුළත් කරන්න.',
          ta: 'செல்லுபடியாகும் மின்னஞ்சல் முகவரியை உள்ளிடவும்.',
        },
      },
      allowedOptions: [],
      optionSource: 'none',
      visibilityConditions: { op: 'always' },
      dependencyFields: [],
      confirmationRequired: true,
      isComplianceQuestion: false,
      questionVersion: '2026.13.1',
      legalTextLocked: false,
      editableState: 'editable',
      displayOrder: 40,
      hasConflict: false,
    },
    {
      questionId: 'q-verified-phone',
      fieldKey: 'verified_phone_number',
      categoryKey: 'contact',
      groupKey: 'contact_core',
      label: {
        en: 'Verified Sri Lankan mobile number',
        si: 'තහවුරු කළ ශ්‍රී ලංකා ජංගම දුරකථන අංකය',
        ta: 'சரிபார்க்கப்பட்ட இலங்கை கைபேசி எண்',
      },
      description: {
        en: 'Verified phone changes always require a new SMS OTP flow in Profile settings.',
        si: 'තහවුරු කළ අංකයක් වෙනස් කිරීමට සැමවිටම නව SMS OTP සත්‍යාපනයක් අවශ්‍ය වේ.',
        ta: 'சரிபார்க்கப்பட்ட எண்ணை மாற்ற புதிய SMS OTP சரிபார்ப்பு தேவை.',
      },
      helpText: { en: 'Read-only inside the questionnaire.', si: 'ප්‍රශ්නාවලිය තුළ වෙනස් කළ නොහැක.', ta: 'கேள்வித்தாளில் மாற்ற முடியாது.' },
      inputType: 'phone',
      dataType: 'string',
      requiredState: 'required',
      applicabilityState: 'required',
      selectionReason: 'already_confirmed',
      suggestedValue: null,
      maskedSuggestedValue: '+94 7• ••• 4567',
      currentValue: '+94 7• ••• 4567 (requires sign-in)',
      sourceReference: {
        origin: 'verified_account',
        label: {
          en: 'OTP-gated field (preview placeholder)',
          si: 'OTP-ආරක්ෂිත ක්ෂේත්‍රය (පෙරදසුන)',
          ta: 'OTP-பாதுகாக்கப்பட்ட புலம் (முன்னோட்டம்)',
        },
        isConfirmed: true,
      },
      validationRules: { required: true },
      allowedOptions: [],
      optionSource: 'none',
      visibilityConditions: { op: 'always' },
      dependencyFields: [],
      confirmationRequired: false,
      isComplianceQuestion: false,
      questionVersion: '2026.13.1',
      legalTextLocked: false,
      editableState: 'requires_otp_flow',
      displayOrder: 50,
      hasConflict: false,
    },
    {
      questionId: 'q-residential-address',
      fieldKey: 'residential_address_line1',
      categoryKey: 'residential_address',
      groupKey: 'address_residential',
      label: {
        en: 'Residential street address',
        si: 'පදිංචි ලිපිනය',
        ta: 'வசிப்பிட முகவரி',
      },
      description: {
        en: 'Your current residential address as shown on NIC or address proof.',
        si: 'ඔබගේ NIC හෝ ලිපින සනාථ කිරීමේ ලේඛනයේ ඇති පදිංචි ලිපිනය.',
        ta: 'உங்கள் NIC அல்லது முகவரி சான்றில் உள்ள வசிப்பிட முகவரி.',
      },
      helpText: { en: 'Include house number and street.', si: 'නිවසේ අංකය සහ මාර්ගය.', ta: 'வீட்டு எண் மற்றும் தெரு.' },
      inputType: 'textarea',
      dataType: 'string',
      requiredState: 'required',
      applicabilityState: 'required',
      selectionReason: 'missing_required',
      suggestedValue: null,
      maskedSuggestedValue: null,
      currentValue: null,
      sourceReference: null,
      validationRules: { required: true, minLength: 5, maxLength: 240 },
      allowedOptions: [],
      optionSource: 'none',
      visibilityConditions: { op: 'always' },
      dependencyFields: [],
      confirmationRequired: true,
      isComplianceQuestion: false,
      questionVersion: '2026.13.1',
      legalTextLocked: false,
      editableState: 'editable',
      displayOrder: 60,
      hasConflict: false,
    },
    {
      questionId: 'q-residential-city',
      fieldKey: 'residential_city',
      categoryKey: 'residential_address',
      groupKey: 'address_residential',
      label: {
        en: 'Town / city',
        si: 'නගරය',
        ta: 'நகரம்',
      },
      description: { en: 'City or town for your residential address.', si: 'ඔබගේ පදිංචි නගරය.', ta: 'உங்கள் வசிப்பிட நகரம்.' },
      helpText: { en: 'Example: Colombo 07, Kandy, Galle.', si: 'උදා: කොළඹ 07, මහනුවර, ගාල්ල.', ta: 'எ.கா: கொழும்பு 07, கண்டி.' },
      inputType: 'text',
      dataType: 'string',
      requiredState: 'required',
      applicabilityState: 'required',
      selectionReason: 'missing_required',
      suggestedValue: null,
      maskedSuggestedValue: null,
      currentValue: null,
      sourceReference: null,
      validationRules: { required: true, minLength: 2, maxLength: 80 },
      allowedOptions: [],
      optionSource: 'none',
      visibilityConditions: { op: 'always' },
      dependencyFields: [],
      confirmationRequired: true,
      isComplianceQuestion: false,
      questionVersion: '2026.13.1',
      legalTextLocked: false,
      editableState: 'editable',
      displayOrder: 70,
      hasConflict: false,
    },
    {
      questionId: 'q-residential-postal',
      fieldKey: 'residential_postal_code',
      categoryKey: 'residential_address',
      groupKey: 'address_residential',
      label: {
        en: 'Postal code',
        si: 'තැපැල් කේතය',
        ta: 'அஞ்சல் குறியீடு',
      },
      description: {
        en: 'Optional 5-digit Sri Lankan postal code (leading zeros preserved).',
        si: 'විකල්ප අංක 5ක තැපැල් කේතය (මුල් බිංදු ආරක්ෂා වේ).',
        ta: 'விருப்பமான 5 இலக்க அஞ்சல் குறியீடு.',
      },
      helpText: { en: 'Example: 00700', si: 'උදා: 00700', ta: 'எ.கா: 00700' },
      inputType: 'text',
      dataType: 'identifier_string',
      requiredState: 'optional',
      applicabilityState: 'optional',
      selectionReason: 'optional_unanswered',
      suggestedValue: null,
      maskedSuggestedValue: null,
      currentValue: null,
      sourceReference: null,
      validationRules: {
        required: false,
        pattern: '^[0-9]{5}$',
        patternMessage: {
          en: 'Postal code must be 5 digits.',
          si: 'තැපැල් කේතය ඉලක්කම් 5ක් විය යුතුය.',
          ta: 'அஞ்சல் குறியீடு 5 இலக்கங்களாக இருக்க வேண்டும்.',
        },
        preserveLeadingZeros: true,
      },
      allowedOptions: [],
      optionSource: 'none',
      visibilityConditions: { op: 'always' },
      dependencyFields: [],
      confirmationRequired: false,
      isComplianceQuestion: false,
      questionVersion: '2026.13.1',
      legalTextLocked: false,
      editableState: 'editable',
      displayOrder: 80,
      hasConflict: false,
    },
    {
      questionId: 'q-correspondence-same',
      fieldKey: 'correspondence_same_as_residential',
      categoryKey: 'correspondence_address',
      groupKey: 'address_correspondence',
      label: {
        en: 'Is your correspondence address the same as your residential address?',
        si: 'ඔබගේ ලිපි හුවමාරු ලිපිනය පදිංචි ලිපිනයට සමානද?',
        ta: 'உங்கள் தொடர்பு முகவரி வசிப்பிட முகவரிக்கு சமமானதா?',
      },
      description: {
        en: 'Choosing "No, different" reveals additional correspondence fields automatically.',
        si: 'වෙනස් ලිපිනයක් තෝරාගත් විට අමතර ක්ෂේත්‍ර ස්වයංක්‍රීයව දිස්වේ.',
        ta: 'வேறுபட்டதைத் தேர்ந்தெடுத்தால் கூடுதல் புலங்கள் தோன்றும்.',
      },
      helpText: { en: 'Address differences are valid.', si: 'ලිපින වෙනස්කම් වලංගු වේ.', ta: 'முகவரி வேறுபாடுகள் செல்லுபடியாகும்.' },
      inputType: 'radio',
      dataType: 'string',
      requiredState: 'required',
      applicabilityState: 'required',
      selectionReason: 'missing_required',
      suggestedValue: null,
      maskedSuggestedValue: null,
      currentValue: null,
      sourceReference: null,
      validationRules: { required: true, mustBeExplicitChoice: true },
      allowedOptions: [
        {
          value: 'same',
          label: {
            en: 'Yes, same as residential address',
            si: 'ඔව්, පදිංචි ලිපිනයට සමානයි',
            ta: 'ஆம், வசிப்பிட முகவரிக்கு சமம்',
          },
          approvalStatus: 'approved_baseline',
        },
        {
          value: 'different',
          label: {
            en: 'No, use a different correspondence address',
            si: 'නැත, වෙනත් ලිපි හුවමාරු ලිපිනයක් භාවිතා කරන්න',
            ta: 'இல்லை, வேறு தொடர்பு முகவரியைப் பயன்படுத்தவும்',
          },
          approvalStatus: 'approved_baseline',
        },
      ],
      optionSource: 'static_approved_baseline',
      visibilityConditions: { op: 'always' },
      dependencyFields: ['residential_address_line1'],
      confirmationRequired: true,
      isComplianceQuestion: false,
      questionVersion: '2026.13.1',
      legalTextLocked: false,
      editableState: 'editable',
      displayOrder: 90,
      hasConflict: false,
    },
    {
      questionId: 'q-correspondence-address-line1',
      fieldKey: 'correspondence_address_line1',
      categoryKey: 'correspondence_address',
      groupKey: 'address_correspondence',
      label: {
        en: 'Correspondence street address',
        si: 'ලිපි හුවමාරු ලිපිනය',
        ta: 'தொடர்பு தெரு முகவரி',
      },
      description: {
        en: 'Shown only when your correspondence address differs from residential.',
        si: 'වෙනස් ලිපිනයක් තෝරාගත් විට පමණක් පෙන්වනු ලැබේ.',
        ta: 'வேறு முகவரி தேர்ந்தெடுக்கப்படும்போது மட்டுமே காட்டப்படும்.',
      },
      helpText: { en: 'Include building number and street.', si: 'ගොඩනැගිලි අංකය සහ මාර්ගය.', ta: 'கட்டிட எண் மற்றும் தெரு.' },
      inputType: 'textarea',
      dataType: 'string',
      requiredState: 'conditional_required',
      applicabilityState: 'unknown',
      selectionReason: 'conditional_follow_up',
      suggestedValue: null,
      maskedSuggestedValue: null,
      currentValue: null,
      sourceReference: null,
      validationRules: { required: true, minLength: 5, maxLength: 240 },
      allowedOptions: [],
      optionSource: 'none',
      visibilityConditions: {
        op: 'equals',
        fieldKey: 'correspondence_same_as_residential',
        value: 'different',
      },
      dependencyFields: ['correspondence_same_as_residential'],
      confirmationRequired: true,
      isComplianceQuestion: false,
      questionVersion: '2026.13.1',
      legalTextLocked: false,
      editableState: 'editable',
      displayOrder: 100,
      hasConflict: false,
    },
    {
      questionId: 'q-correspondence-city',
      fieldKey: 'correspondence_city',
      categoryKey: 'correspondence_address',
      groupKey: 'address_correspondence',
      label: {
        en: 'Correspondence town / city',
        si: 'ලිපි හුවමාරු නගරය',
        ta: 'தொடர்பு நகரம்',
      },
      description: {
        en: 'Town or city for your correspondence address.',
        si: 'ලිපි හුවමාරු ලිපිනයේ නගරය.',
        ta: 'தொடர்பு முகவரியின் நகரம்.',
      },
      helpText: { en: 'Required when correspondence address is different.', si: 'වෙනස් ලිපිනයක් සඳහා අවශ්‍යයි.', ta: 'வேறு முகவரிக்கு அவசியம்.' },
      inputType: 'text',
      dataType: 'string',
      requiredState: 'conditional_required',
      applicabilityState: 'unknown',
      selectionReason: 'conditional_follow_up',
      suggestedValue: null,
      maskedSuggestedValue: null,
      currentValue: null,
      sourceReference: null,
      validationRules: { required: true, minLength: 2, maxLength: 80 },
      allowedOptions: [],
      optionSource: 'none',
      visibilityConditions: {
        op: 'equals',
        fieldKey: 'correspondence_same_as_residential',
        value: 'different',
      },
      dependencyFields: ['correspondence_same_as_residential'],
      confirmationRequired: true,
      isComplianceQuestion: false,
      questionVersion: '2026.13.1',
      legalTextLocked: false,
      editableState: 'editable',
      displayOrder: 110,
      hasConflict: false,
    },
    {
      questionId: 'q-bank-name',
      fieldKey: 'bank_name',
      categoryKey: 'bank',
      groupKey: 'banking_core',
      label: {
        en: 'Settlement / dividend bank',
        si: 'ගෙවීම් / ලාභාංශ බැංකුව',
        ta: 'தீர்வு / பங்கீட்டு வங்கி',
      },
      description: {
        en: 'Changing the bank clears any previously entered branch to prevent mismatches.',
        si: 'බැංකුව වෙනස් කිරීමෙන් පෙර ඇතුළත් කළ ශාඛාව ඉවත් වේ.',
        ta: 'வங்கியை மாற்றினால் முன்பு உள்ளிட்ட கிளை அழிக்கப்படும்.',
      },
      helpText: { en: 'Official CBSL bank codes are not fabricated.', si: 'නිල කේත ස්වයංක්‍රීයව නිර්මාණය නොවේ.', ta: 'அதிகாரப்பூர்வ குறியீடுகள் உருவாக்கப்படுவதில்லை.' },
      inputType: 'bank_selector',
      dataType: 'string',
      requiredState: 'required',
      applicabilityState: 'required',
      selectionReason: 'missing_required',
      suggestedValue: null,
      maskedSuggestedValue: null,
      currentValue: null,
      sourceReference: null,
      validationRules: { required: true, minLength: 2, maxLength: 140 },
      allowedOptions: [],
      optionSource: 'bank_reference_registry',
      visibilityConditions: { op: 'always' },
      dependencyFields: [],
      confirmationRequired: true,
      isComplianceQuestion: false,
      questionVersion: '2026.13.1',
      legalTextLocked: false,
      editableState: 'editable',
      displayOrder: 120,
      hasConflict: false,
      approvalNotice: {
        en: 'Official bank/branch reference seed is pending approval. Entered names are kept verbatim for review.',
        si: 'නිල බැංකු යොමු ලැයිස්තුව අනුමැතිය බලාපොරොත්තුවෙන් පවතී.',
        ta: 'அதிகாரப்பூர்வ வங்கி/கிளை பட்டியல் ஒப்புதலுக்கு நிலுவையில் உள்ளது.',
      },
    },
    {
      questionId: 'q-bank-branch',
      fieldKey: 'bank_branch',
      categoryKey: 'bank',
      groupKey: 'banking_core',
      label: {
        en: 'Bank branch',
        si: 'බැංකු ශාඛාව',
        ta: 'வங்கிக் கிளை',
      },
      description: {
        en: 'Automatically clears whenever the selected bank changes.',
        si: 'තෝරාගත් බැංකුව වෙනස් වන විට ස්වයංක්‍රීයව හිස් වේ.',
        ta: 'வங்கி மாற்றப்படும்போது தானாகவே அழிக்கப்படும்.',
      },
      helpText: { en: 'Enter the branch shown on your passbook or statement.', si: 'පාස්පොතේ ඇති ශාඛාව.', ta: 'பாஸ்புக்கில் உள்ள கிளை.' },
      inputType: 'branch_selector',
      dataType: 'string',
      requiredState: 'required',
      applicabilityState: 'unknown',
      selectionReason: 'conditional_follow_up',
      suggestedValue: null,
      maskedSuggestedValue: null,
      currentValue: null,
      sourceReference: null,
      validationRules: { required: true, minLength: 2, maxLength: 140, parentFieldKey: 'bank_name' },
      allowedOptions: [],
      optionSource: 'branch_reference_registry',
      visibilityConditions: { op: 'exists', fieldKey: 'bank_name' },
      dependencyFields: ['bank_name'],
      confirmationRequired: true,
      isComplianceQuestion: false,
      questionVersion: '2026.13.1',
      legalTextLocked: false,
      editableState: 'editable',
      displayOrder: 130,
      hasConflict: false,
    },
    {
      questionId: 'q-bank-account-number',
      fieldKey: 'dividend_bank_account',
      categoryKey: 'bank',
      groupKey: 'banking_core',
      label: {
        en: 'Account number',
        si: 'ගිණුම් අංකය',
        ta: 'கணக்கு எண்',
      },
      description: {
        en: 'Stored strictly as digits with leading zeros preserved (e.g. 00123456).',
        si: 'මුල් බිංදු ආරක්ෂා වන සේ ඉලක්කම් පමණක් ඇතුළත් කරන්න.',
        ta: 'முன்புற பூஜ்யங்கள் பாதுகாக்கப்படும் வகையில் இலக்கங்களை மட்டும் உள்ளிடவும்.',
      },
      helpText: { en: 'Never auto-filled from AI guesses.', si: 'AI අනුමාන මත ස්වයංක්‍රීයව නොපිරේ.', ta: 'AI யூகங்களால் தானாக நிரப்பப்படாது.' },
      placeholder: { en: 'e.g. 0012345678', si: 'උදා: 0012345678', ta: 'எ.கா: 0012345678' },
      inputType: 'text',
      dataType: 'identifier_string',
      requiredState: 'required',
      applicabilityState: 'required',
      selectionReason: 'missing_required',
      suggestedValue: null,
      maskedSuggestedValue: null,
      currentValue: null,
      sourceReference: null,
      validationRules: {
        required: true,
        minLength: 6,
        maxLength: 24,
        pattern: '^[0-9]{6,24}$',
        patternMessage: {
          en: 'Enter 6 to 24 digits without spaces or dashes (leading zeros are preserved).',
          si: 'හිස්තැන් නොමැතිව ඉලක්කම් 6 සිට 24 දක්වා ඇතුළත් කරන්න.',
          ta: 'இடைவெளியின்றி 6 முதல் 24 இலக்கங்களை உள்ளிடவும்.',
        },
        preserveLeadingZeros: true,
      },
      allowedOptions: [],
      optionSource: 'none',
      visibilityConditions: { op: 'always' },
      dependencyFields: [],
      confirmationRequired: true,
      isComplianceQuestion: false,
      questionVersion: '2026.13.1',
      legalTextLocked: false,
      editableState: 'editable',
      displayOrder: 140,
      hasConflict: false,
    },
    {
      questionId: 'q-employment-status',
      fieldKey: 'employment_status',
      categoryKey: 'employment',
      groupKey: 'employment_core',
      label: {
        en: 'Employment status',
        si: 'රැකියා තත්ත්වය',
        ta: 'வேலைவாய்ப்பு நிலை',
      },
      description: {
        en: 'Follow-up fields adapt based on your selection.',
        si: 'ඔබගේ තේරීම අනුව පසු විපරම් ක්ෂේත්‍ර වෙනස් වේ.',
        ta: 'உங்கள் தேர்வின் அடிப்படையில் கூடுதல் புலங்கள் தோன்றும்.',
      },
      helpText: { en: 'Never guessed from age or bank records.', si: 'වයස හෝ ලේඛන මත අනුමාන නොකෙරේ.', ta: 'வயது அல்லது ஆவணங்களிலிருந்து யூகிக்கப்படாது.' },
      inputType: 'select',
      dataType: 'string',
      requiredState: 'required',
      applicabilityState: 'required',
      selectionReason: 'missing_required',
      suggestedValue: null,
      maskedSuggestedValue: null,
      currentValue: null,
      sourceReference: null,
      validationRules: { required: true, mustBeExplicitChoice: true },
      allowedOptions: [
        { value: 'employed', label: { en: 'Employed', si: 'රැකියාවක නියුතු', ta: 'பணியமர்த்தப்பட்டவர்' }, approvalStatus: 'approved_baseline' },
        { value: 'self_employed', label: { en: 'Self-employed', si: 'ස්වයං රැකියා', ta: 'சுயதொழில்' }, approvalStatus: 'approved_baseline' },
        { value: 'student', label: { en: 'Student', si: 'ශිෂ්‍ය', ta: 'மாணவர்' }, approvalStatus: 'approved_baseline' },
        { value: 'retired', label: { en: 'Retired', si: 'විශ්‍රාමික', ta: 'ஓய்வுபெற்றவர்' }, approvalStatus: 'approved_baseline' },
        { value: 'unemployed', label: { en: 'Unemployed', si: 'රැකියා විරහිත', ta: 'வேலையற்றவர்' }, approvalStatus: 'approved_baseline' },
        { value: 'other', label: { en: 'Other', si: 'වෙනත්', ta: 'மற்றவை' }, approvalStatus: 'approved_baseline' },
      ],
      optionSource: 'static_approved_baseline',
      visibilityConditions: { op: 'always' },
      dependencyFields: [],
      confirmationRequired: true,
      isComplianceQuestion: false,
      questionVersion: '2026.13.1',
      legalTextLocked: false,
      editableState: 'editable',
      displayOrder: 150,
      hasConflict: false,
    },
    {
      questionId: 'q-employer-name',
      fieldKey: 'employer_name',
      categoryKey: 'employment',
      groupKey: 'employment_core',
      label: {
        en: 'Employer name',
        si: 'සේවායෝජකයාගේ නම',
        ta: 'நிறுவனத்தின் பெயர்',
      },
      description: {
        en: 'Shown when employment status is Employed.',
        si: 'රැකියාවක නියුතු විට පමණක් පෙන්වනු ලැබේ.',
        ta: 'பணியமர்த்தப்பட்டவர் எனத் தேர்ந்தெடுத்தால் காட்டப்படும்.',
      },
      helpText: { en: 'Enter your current organization.', si: 'වත්මන් ආයතනයේ නම.', ta: 'தற்போதைய நிறுவனம்.' },
      inputType: 'text',
      dataType: 'string',
      requiredState: 'conditional_required',
      applicabilityState: 'unknown',
      selectionReason: 'conditional_follow_up',
      suggestedValue: null,
      maskedSuggestedValue: null,
      currentValue: null,
      sourceReference: null,
      validationRules: { required: true, minLength: 2, maxLength: 140 },
      allowedOptions: [],
      optionSource: 'none',
      visibilityConditions: { op: 'equals', fieldKey: 'employment_status', value: 'employed' },
      dependencyFields: ['employment_status'],
      confirmationRequired: false,
      isComplianceQuestion: false,
      questionVersion: '2026.13.1',
      legalTextLocked: false,
      editableState: 'editable',
      displayOrder: 160,
      hasConflict: false,
    },
    {
      questionId: 'q-business-name',
      fieldKey: 'business_name',
      categoryKey: 'employment',
      groupKey: 'employment_core',
      label: {
        en: 'Business / practice name',
        si: 'ව්‍යාපාරයේ නම',
        ta: 'வணிகத்தின் பெயர்',
      },
      description: {
        en: 'Shown when employment status is Self-employed.',
        si: 'ස්වයං රැකියා තෝරාගත් විට පෙන්වනු ලැබේ.',
        ta: 'சுயதொழில் எனத் தேர்ந்தெடுத்தால் காட்டப்படும்.',
      },
      helpText: { en: 'Enter your business or practice name.', si: 'ව්‍යාපාර නාමය.', ta: 'வணிகப் பெயர்.' },
      inputType: 'text',
      dataType: 'string',
      requiredState: 'conditional_required',
      applicabilityState: 'unknown',
      selectionReason: 'conditional_follow_up',
      suggestedValue: null,
      maskedSuggestedValue: null,
      currentValue: null,
      sourceReference: null,
      validationRules: { required: true, minLength: 2, maxLength: 140 },
      allowedOptions: [],
      optionSource: 'none',
      visibilityConditions: { op: 'equals', fieldKey: 'employment_status', value: 'self_employed' },
      dependencyFields: ['employment_status'],
      confirmationRequired: false,
      isComplianceQuestion: false,
      questionVersion: '2026.13.1',
      legalTextLocked: false,
      editableState: 'editable',
      displayOrder: 170,
      hasConflict: false,
    },
    {
      questionId: 'q-occupation',
      fieldKey: 'occupation',
      categoryKey: 'employment',
      groupKey: 'employment_core',
      label: {
        en: 'Occupation / role',
        si: 'වෘත්තිය / තනතුර',
        ta: 'தொழில் / பதவி',
      },
      description: {
        en: 'Shown for employed or self-employed applicants.',
        si: 'රැකියාවක නියුතු හෝ ස්වයං රැකියා අයදුම්කරුවන් සඳහා.',
        ta: 'பணியமர்த்தப்பட்ட அல்லது சுயதொழில் விண்ணப்பதாரர்களுக்கு.',
      },
      helpText: { en: 'Enter your job title or line of work.', si: 'තනතුර හෝ වෘත්තිය.', ta: 'பதவி அல்லது தொழில்.' },
      inputType: 'text',
      dataType: 'string',
      requiredState: 'conditional_required',
      applicabilityState: 'unknown',
      selectionReason: 'conditional_follow_up',
      suggestedValue: null,
      maskedSuggestedValue: null,
      currentValue: null,
      sourceReference: null,
      validationRules: { required: true, minLength: 2, maxLength: 120 },
      allowedOptions: [],
      optionSource: 'none',
      visibilityConditions: {
        op: 'in',
        fieldKey: 'employment_status',
        values: ['employed', 'self_employed'],
      },
      dependencyFields: ['employment_status'],
      confirmationRequired: false,
      isComplianceQuestion: false,
      questionVersion: '2026.13.1',
      legalTextLocked: false,
      editableState: 'editable',
      displayOrder: 180,
      hasConflict: false,
    },
    {
      questionId: 'q-source-of-funds',
      fieldKey: 'source_of_funds',
      categoryKey: 'financial',
      groupKey: 'financial_core',
      label: {
        en: 'Primary source of funds',
        si: 'මූලික මුදල් මූලාශ්‍රය',
        ta: 'முதன்மை நிதி ஆதாரம்',
      },
      description: {
        en: 'Never inferred from bank balances. Official broker option codes pending confirmation.',
        si: 'බැංකු ශේෂය මත අනුමාන නොකෙරේ. නිල ලැයිස්තුව තහවුරු කිරීමට නියමිතයි.',
        ta: 'வங்கி இருப்பிலிருந்து யூகிக்கப்படாது.',
      },
      helpText: { en: 'Describe your primary source of funds.', si: 'මුදල් මූලාශ්‍රය සඳහන් කරන්න.', ta: 'நிதி ஆதாரத்தைக் குறிப்பிடவும்.' },
      inputType: 'text',
      dataType: 'string',
      requiredState: 'required',
      applicabilityState: 'required',
      selectionReason: 'missing_required',
      suggestedValue: null,
      maskedSuggestedValue: null,
      currentValue: null,
      sourceReference: null,
      validationRules: { required: true, minLength: 2, maxLength: 160, mustBeExplicitChoice: true },
      allowedOptions: [],
      optionSource: 'pending_official_list',
      visibilityConditions: { op: 'always' },
      dependencyFields: [],
      confirmationRequired: true,
      isComplianceQuestion: false,
      questionVersion: '2026.13.1',
      legalTextLocked: false,
      editableState: 'editable',
      displayOrder: 190,
      hasConflict: false,
      approvalNotice: {
        en: 'Official broker income bands and source-of-funds codes are pending approval. Unofficial bands are omitted.',
        si: 'නිල ආදායම් පරාස සහ මුදල් මූලාශ්‍ර කේත අනුමැතිය බලාපොරොත්තුවෙන් පවතී.',
        ta: 'அதிகாரப்பூர்வ வருமான வரம்புகள் மற்றும் நிதி ஆதார குறியீடுகள் நிலுவையில் உள்ளன.',
      },
    },
    {
      questionId: 'q-tin-number',
      fieldKey: 'tin_number',
      categoryKey: 'tax_tin',
      groupKey: 'tax_core',
      label: {
        en: 'Tax Identification Number (TIN)',
        si: 'බදු හඳුනාගැනීමේ අංකය (TIN)',
        ta: 'வரி அடையாள எண் (TIN)',
      },
      description: {
        en: 'Never inferred from NIC. Mandatory applicability and exact format await official confirmation.',
        si: 'NIC අංකයෙන් අනුමාන නොකෙරේ. අනිවාර්යතාව නිල තහවුරු කිරීම බලාපොරොත්තුවෙන්.',
        ta: 'NIC இலிருந்து யூகிக்கப்படாது. கட்டாயத் தன்மை நிலுவையில் உள்ளது.',
      },
      helpText: { en: 'Optional during preview; leading zeros preserved.', si: 'පෙරදසුනේදී විකල්පයි.', ta: 'முன்னோட்டத்தில் விருப்பமானது.' },
      inputType: 'text',
      dataType: 'identifier_string',
      requiredState: 'pending_rule_approval',
      applicabilityState: 'requires_review',
      selectionReason: 'staff_review_required',
      suggestedValue: null,
      maskedSuggestedValue: null,
      currentValue: null,
      sourceReference: null,
      validationRules: { required: false, maxLength: 32, preserveLeadingZeros: true, pendingOfficialRule: true },
      allowedOptions: [],
      optionSource: 'none',
      visibilityConditions: { op: 'always' },
      dependencyFields: [],
      confirmationRequired: true,
      isComplianceQuestion: false,
      questionVersion: '2026.13.1',
      legalTextLocked: false,
      editableState: 'editable',
      displayOrder: 200,
      hasConflict: false,
      approvalNotice: {
        en: 'Pending official rule confirmation: TIN mandatory applicability and exact format validation are not fabricated.',
        si: 'නිල රීතිය තහවුරු කර නොමැත: TIN අනිවාර්යතාව ස්වයංක්‍රීයව නිර්මාණය නොකරයි.',
        ta: 'அதிகாரப்பூர்வ விதி உறுதிப்படுத்தல் நிலுவையில் உள்ளது.',
      },
    },
    {
      questionId: 'q-tax-residency-outside',
      fieldKey: 'tax_residency_outside_sl',
      categoryKey: 'tax_tin',
      groupKey: 'tax_core',
      label: {
        en: 'Are you a tax resident in any country outside Sri Lanka?',
        si: 'ඔබ ශ්‍රී ලංකාවෙන් පිටත වෙනත් රටක බදු පදිංචිකරුවෙක්ද?',
        ta: 'இலங்கைக்கு வெளியே எந்தவொரு நாட்டிலும் நீங்கள் வரி குடியிருப்பாளரா?',
      },
      description: {
        en: 'Never pre-selected. Select Yes or No explicitly.',
        si: 'කිසිවක් පෙර-තෝරා නොමැත. ඔව් හෝ නැත පැහැදිලිව තෝරන්න.',
        ta: 'எதுவும் முன்கூட்டியே தேர்ந்தெடுக்கப்படாது.',
      },
      helpText: { en: 'Determines follow-up CRS/FATCA residency questions.', si: 'CRS/FATCA ප්‍රශ්න තීරණය කරයි.', ta: 'CRS/FATCA கேள்விகளைத் தீர்மானிக்கிறது.' },
      inputType: 'radio',
      dataType: 'string',
      requiredState: 'required',
      applicabilityState: 'required',
      selectionReason: 'missing_required',
      suggestedValue: null,
      maskedSuggestedValue: null,
      currentValue: null,
      sourceReference: null,
      validationRules: { required: true, mustBeExplicitChoice: true },
      allowedOptions: [
        { value: 'yes', label: { en: 'Yes', si: 'ඔව්', ta: 'ஆம்' }, approvalStatus: 'approved_baseline' },
        { value: 'no', label: { en: 'No', si: 'නැත', ta: 'இல்லை' }, approvalStatus: 'approved_baseline' },
      ],
      optionSource: 'static_approved_baseline',
      visibilityConditions: { op: 'always' },
      dependencyFields: [],
      confirmationRequired: true,
      isComplianceQuestion: true,
      questionVersion: '2026.13.1-pending-legal-signoff',
      legalTextLocked: true,
      editableState: 'editable',
      displayOrder: 210,
      hasConflict: false,
    },
    {
      questionId: 'q-foreign-tax-jurisdiction',
      fieldKey: 'foreign_tax_jurisdiction',
      categoryKey: 'tax_tin',
      groupKey: 'tax_core',
      label: {
        en: 'Foreign tax jurisdiction(s)',
        si: 'විදේශීය බදු අධිකරණ බල ප්‍රදේශ(ය)',
        ta: 'வெளிநாட்டு வரி அதிகார வரம்பு(கள்)',
      },
      description: {
        en: 'Required when you select Yes for tax residency outside Sri Lanka.',
        si: 'ශ්‍රී ලංකාවෙන් පිටත බදු පදිංචියක් තෝරාගත් විට අවශ්‍ය වේ.',
        ta: 'இலங்கைக்கு வெளியே வரி குடியிருப்பு எனத் தேர்ந்தெடுத்தால் தேவை.',
      },
      helpText: { en: 'List country/jurisdiction name(s).', si: 'රට/රටවල් සඳහන් කරන්න.', ta: 'நாடுகளைக் குறிப்பிடவும்.' },
      inputType: 'text',
      dataType: 'string',
      requiredState: 'conditional_required',
      applicabilityState: 'unknown',
      selectionReason: 'conditional_follow_up',
      suggestedValue: null,
      maskedSuggestedValue: null,
      currentValue: null,
      sourceReference: null,
      validationRules: { required: true, minLength: 2, maxLength: 200 },
      allowedOptions: [],
      optionSource: 'none',
      visibilityConditions: { op: 'equals', fieldKey: 'tax_residency_outside_sl', value: 'yes' },
      dependencyFields: ['tax_residency_outside_sl'],
      confirmationRequired: true,
      isComplianceQuestion: true,
      questionVersion: '2026.13.1-pending-legal-signoff',
      legalTextLocked: true,
      editableState: 'editable',
      displayOrder: 220,
      hasConflict: false,
    },
    {
      questionId: 'q-pep-declaration',
      fieldKey: 'pep_declaration',
      categoryKey: 'compliance',
      groupKey: 'compliance_pep',
      label: {
        en: 'Politically Exposed Person (PEP) declaration',
        si: 'දේශපාලනිකව නිරාවරණය වූ පුද්ගල (PEP) ප්‍රකාශය',
        ta: 'அரசியல் ரீதியாக வெளிப்படுத்தப்பட்ட நபர் (PEP) அறிவிப்பு',
      },
      description: {
        en: 'Draft declaration awaiting final legal sign-off. Select Yes or No explicitly — never pre-selected.',
        si: 'අවසන් නීති අනුමැතිය බලාපොරොත්තු වන කෙටුම්පත. පැහැදිලිව තෝරන්න.',
        ta: 'இறுதி சட்ட ஒப்புதலுக்காகக் காத்திருக்கும் வரைவு. வெளிப்படையாகத் தேர்ந்தெடுக்கவும்.',
      },
      helpText: {
        en: 'Isolated separately so legally significant text remains unambiguous.',
        si: 'නීතිමය අර්ථය පැහැදිලිව තැබීමට වෙනම ඉදිරිපත් කරයි.',
        ta: 'சட்டப்பூர்வ வாசகம் தெளிவாக இருக்கத் தனியாக வழங்கப்படுகிறது.',
      },
      inputType: 'radio',
      dataType: 'string',
      requiredState: 'required',
      applicabilityState: 'required',
      selectionReason: 'missing_required',
      suggestedValue: null,
      maskedSuggestedValue: null,
      currentValue: null,
      sourceReference: null,
      validationRules: { required: true, mustBeExplicitChoice: true },
      allowedOptions: [
        { value: 'yes', label: { en: 'Yes', si: 'ඔව්', ta: 'ஆம்' }, approvalStatus: 'approved_baseline' },
        { value: 'no', label: { en: 'No', si: 'නැත', ta: 'இல்லை' }, approvalStatus: 'approved_baseline' },
      ],
      optionSource: 'static_approved_baseline',
      visibilityConditions: { op: 'always' },
      dependencyFields: [],
      confirmationRequired: true,
      isComplianceQuestion: true,
      questionVersion: '2026.13.1-pending-legal-signoff',
      legalTextLocked: true,
      editableState: 'editable',
      displayOrder: 230,
      hasConflict: false,
      approvalNotice: {
        en: 'Pending legal sign-off: final approved PEP/FATCA/CRS wording must replace draft text before production submission.',
        si: 'නීති අනුමැතිය බලාපොරොත්තුවෙන් පවතී.',
        ta: 'சட்ட ஒப்புதலுக்காக நிலுவையில் உள்ளது.',
      },
    },
    {
      questionId: 'q-pep-details',
      fieldKey: 'pep_details',
      categoryKey: 'compliance',
      groupKey: 'compliance_pep',
      label: {
        en: 'PEP role or relationship details',
        si: 'PEP තනතුර හෝ සබඳතා විස්තර',
        ta: 'PEP பதவி அல்லது உறவு விவரங்கள்',
      },
      description: {
        en: 'Shown only when you select Yes to the PEP declaration.',
        si: 'PEP ප්‍රකාශයට ඔව් තෝරාගත් විට පමණක් පෙන්වයි.',
        ta: 'PEP அறிவிப்புக்கு ஆம் எனத் தேர்ந்தெடுத்தால் மட்டுமே காட்டப்படும்.',
      },
      helpText: { en: 'Provide brief details for compliance review.', si: 'කෙටි විස්තර සපයන්න.', ta: 'சுருக்கமான விவரங்களை வழங்கவும்.' },
      inputType: 'textarea',
      dataType: 'string',
      requiredState: 'conditional_required',
      applicabilityState: 'unknown',
      selectionReason: 'conditional_follow_up',
      suggestedValue: null,
      maskedSuggestedValue: null,
      currentValue: null,
      sourceReference: null,
      validationRules: { required: true, minLength: 3, maxLength: 300 },
      allowedOptions: [],
      optionSource: 'none',
      visibilityConditions: { op: 'equals', fieldKey: 'pep_declaration', value: 'yes' },
      dependencyFields: ['pep_declaration'],
      confirmationRequired: true,
      isComplianceQuestion: true,
      questionVersion: '2026.13.1-pending-legal-signoff',
      legalTextLocked: true,
      editableState: 'editable',
      displayOrder: 240,
      hasConflict: false,
    },
    {
      questionId: 'q-cds-terms-consent',
      fieldKey: 'cds_terms_consent',
      categoryKey: 'consent',
      groupKey: 'consent_terms',
      label: {
        en: 'I confirm the accuracy of the details provided and request preparation for Senfin staff review.',
        si: 'මා සැපයූ තොරතුරු නිවැරදි බව තහවුරු කරන අතර Senfin කාර්ය මණ්ඩල සමාලෝචනය සඳහා සූදානම් කිරීම ඉල්ලමි.',
        ta: 'நான் வழங்கிய விவரங்கள் துல்லியமானவை என்பதை உறுதிப்படுத்தி Senfin பணியாளர் ஆய்விற்கு தயாரிக்கக் கோருகிறேன்.',
      },
      description: {
        en: 'Never pre-checked. Final regulatory submission stays disabled until Phase 15 approval.',
        si: 'කිසිවිටෙක පෙර-තෝරා නොමැත. අවසන් ඉදිරිපත් කිරීම අදියර 15 තෙක් අක්‍රියයි.',
        ta: 'எப்போதும் முன்கூட்டியே தேர்வு செய்யப்படாது.',
      },
      helpText: { en: 'Requires an explicit click.', si: 'පැහැදිලි තේරීමක් අවශ්‍යයි.', ta: 'வெளிப்படையான தேர்வு தேவை.' },
      inputType: 'confirmation',
      dataType: 'boolean',
      requiredState: 'required',
      applicabilityState: 'required',
      selectionReason: 'missing_required',
      suggestedValue: null,
      maskedSuggestedValue: null,
      currentValue: null,
      sourceReference: null,
      validationRules: { required: true, mustBeExplicitChoice: true },
      allowedOptions: [],
      optionSource: 'none',
      visibilityConditions: { op: 'always' },
      dependencyFields: [],
      confirmationRequired: true,
      isComplianceQuestion: true,
      questionVersion: '2026.13.1-pending-legal-signoff',
      legalTextLocked: true,
      editableState: 'editable',
      displayOrder: 250,
      hasConflict: false,
    },
  ];

  const groups: ClientQuestionnaireGroup[] = [
    {
      groupKey: 'identity_core',
      categoryKey: 'personal',
      title: { en: 'Personal identity', si: 'පුද්ගලික අනන්‍යතාවය', ta: 'தனிப்பட்ட அடையாளம்' },
      description: {
        en: 'Verify identity details against your NIC or Passport.',
        si: 'ඔබගේ NIC හෝ ගමන් බලපත්‍රය අනුව අනන්‍යතා විස්තර තහවුරු කරන්න.',
        ta: 'உங்கள் NIC அல்லது கடவுச்சீட்டின் படி அடையாள விவரங்களைச் சரிபார்க்கவும்.',
      },
      questionIds: ['q-full-legal-name', 'q-nic-number', 'q-date-of-birth'],
      isComplexDeclaration: false,
    },
    {
      groupKey: 'contact_core',
      categoryKey: 'contact',
      title: { en: 'Contact details', si: 'සම්බන්ධතා විස්තර', ta: 'தொடர்பு விவரங்கள்' },
      description: {
        en: 'Verified phone numbers are OTP-protected.',
        si: 'තහවුරු කළ දුරකථන අංකය OTP-ආරක්ෂිතයි.',
        ta: 'சரிபார்க்கப்பட்ட எண் OTP-பாதுகாக்கப்பட்டது.',
      },
      questionIds: ['q-email-address', 'q-verified-phone'],
      isComplexDeclaration: false,
    },
    {
      groupKey: 'address_residential',
      categoryKey: 'residential_address',
      title: { en: 'Residential address', si: 'පදිංචි ලිපිනය', ta: 'வசிப்பிட முகவரி' },
      description: {
        en: 'Enter your current residential address.',
        si: 'ඔබගේ වත්මන් පදිංචි ලිපිනය ඇතුළත් කරන්න.',
        ta: 'உங்கள் தற்போதைய வசிப்பிட முகவரியை உள்ளிடவும்.',
      },
      questionIds: ['q-residential-address', 'q-residential-city', 'q-residential-postal'],
      isComplexDeclaration: false,
    },
    {
      groupKey: 'address_correspondence',
      categoryKey: 'correspondence_address',
      title: { en: 'Correspondence address', si: 'ලිපි හුවමාරු ලිපිනය', ta: 'தொடர்பு முகவரி' },
      description: {
        en: 'Extra fields appear only if different from residential.',
        si: 'පදිංචි ලිපිනයට වෙනස් නම් පමණක් අමතර ක්ෂේත්‍ර දිස්වේ.',
        ta: 'வேறுபட்டால் மட்டுமே கூடுதல் புலங்கள் தோன்றும்.',
      },
      questionIds: ['q-correspondence-same', 'q-correspondence-address-line1', 'q-correspondence-city'],
      isComplexDeclaration: false,
    },
    {
      groupKey: 'banking_core',
      categoryKey: 'bank',
      title: { en: 'Banking information', si: 'බැංකු තොරතුරු', ta: 'வங்கி விவரங்கள்' },
      description: {
        en: 'Changing bank clears any previously selected branch.',
        si: 'බැංකුව වෙනස් කළ විට ශාඛාව ඉවත් වේ.',
        ta: 'வங்கியை மாற்றினால் கிளை அழிக்கப்படும்.',
      },
      questionIds: ['q-bank-name', 'q-bank-branch', 'q-bank-account-number'],
      isComplexDeclaration: false,
    },
    {
      groupKey: 'employment_core',
      categoryKey: 'employment',
      title: { en: 'Employment details', si: 'රැකියා විස්තර', ta: 'வேலைவாய்ப்பு விவரங்கள்' },
      description: {
        en: 'Follow-up questions adapt automatically based on your employment status.',
        si: 'රැකියා තත්ත්වය අනුව ප්‍රශ්න වෙනස් වේ.',
        ta: 'வேலைவாய்ப்பு நிலையின் அடிப்படையில் கேள்விகள் மாறும்.',
      },
      questionIds: ['q-employment-status', 'q-employer-name', 'q-business-name', 'q-occupation'],
      isComplexDeclaration: false,
    },
    {
      groupKey: 'financial_core',
      categoryKey: 'financial',
      title: { en: 'Financial information', si: 'මූල්‍ය තොරතුරු', ta: 'நிதி விவரங்கள்' },
      description: {
        en: 'Official broker income bands pending approval.',
        si: 'නිල ආදායම් පරාස අනුමැතිය බලාපොරොත්තුවෙන්.',
        ta: 'அதிகாரப்பூர்வ வருமான வரம்புகள் நிலுவையில் உள்ளன.',
      },
      questionIds: ['q-source-of-funds'],
      isComplexDeclaration: false,
    },
    {
      groupKey: 'tax_core',
      categoryKey: 'tax_tin',
      title: { en: 'Tax & residency', si: 'බදු සහ පදිංචිය', ta: 'வரி மற்றும் குடியிருப்பு' },
      description: {
        en: 'TIN applicability awaits official confirmation.',
        si: 'TIN අනිවාර්යතාව නිල තහවුරු කිරීම බලාපොරොත්තුවෙන්.',
        ta: 'TIN கட்டாயத் தன்மை நிலுவையில் உள்ளது.',
      },
      questionIds: ['q-tin-number', 'q-tax-residency-outside', 'q-foreign-tax-jurisdiction'],
      isComplexDeclaration: false,
    },
    {
      groupKey: 'compliance_pep',
      categoryKey: 'compliance',
      title: { en: 'PEP compliance declaration', si: 'PEP අනුකූලතා ප්‍රකාශය', ta: 'PEP இணக்க அறிவிப்பு' },
      description: {
        en: 'Isolated separately so legally significant wording stays unambiguous.',
        si: 'නීතිමය ප්‍රකාශය වෙනම ඉදිරිපත් කරයි.',
        ta: 'சட்டப்பூர்வ அறிவிப்பு தனியாக வழங்கப்படுகிறது.',
      },
      questionIds: ['q-pep-declaration', 'q-pep-details'],
      isComplexDeclaration: true,
    },
    {
      groupKey: 'consent_terms',
      categoryKey: 'consent',
      title: { en: 'Applicant declaration & consent', si: 'අයදුම්කරුගේ ප්‍රකාශය සහ කැමැත්ත', ta: 'விண்ணப்பதாரர் அறிவிப்பு மற்றும் சம்மதம்' },
      description: {
        en: 'Requires an explicit action. Never pre-selected.',
        si: 'පැහැදිලි තේරීමක් අවශ්‍යයි.',
        ta: 'வெளிப்படையான தேர்வு தேவை.',
      },
      questionIds: ['q-cds-terms-consent'],
      isComplexDeclaration: true,
    },
  ];

  const completion = computeLiveProgress(questions, {}, new Set());

  return {
    questionnaireId: 'preview-q-2026-13',
    applicationId: 'preview-application',
    categoryKey: 'all_active',
    title: {
      en: 'Adaptive CDS Questionnaire',
      si: 'අනුවර්තී CDS ප්‍රශ්නාවලිය',
      ta: 'தகவமைப்பு CDS கேள்வித்தாள்',
    },
    description: {
      en: 'Interactive form driven by conditional rules, provenance, and explicit confirmations.',
      si: 'කොන්දේසි සහිත රීති සහ පැහැදිලි තහවුරු කිරීම් මත ක්‍රියාත්මක වන පෝරමය.',
      ta: 'நிபந்தனை விதிகள் மற்றும் வெளிப்படையான உறுதிப்படுத்தல்களுடன் கூடிய படிவம்.',
    },
    language,
    rulesVersion: '2026.13.1',
    fieldRegistryVersion: '2026.13.1-fields',
    questionnaireVersion: '1.0.0',
    referenceDataVersion: 'pending_approved_seed',
    applicationRevision: 1,
    isStale: false,
    stalenessReasons: [],
    questions,
    groups,
    completionRequirements: completion,
    isPreviewMode: true,
  };
}

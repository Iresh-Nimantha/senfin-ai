import { englishAnswer } from '../../src/lib/onboarding/intake';
import { listApprovedBanks } from '../reconciliation/bank-reference-service';
import { listBranchesForBank } from '../reconciliation/branch-reference-service';
import { validateIsoOrRawDate } from '../reconciliation/date-validator';
import { shouldPreserveLeadingZeros } from './field-component-resolver';
import { findQuestionTemplateByFieldKey } from './question-catalog';
import type {
  AnswerValue,
  FieldAnswerValidationIssue,
  FieldAnswerValidationResult,
  LocalizedCopy,
} from './types';

function copy(en: string, si: string, ta: string): LocalizedCopy {
  return { en, si, ta };
}

/**
 * Authoritative server-side field validation.
 * Client validation never overrides this check.
 */
export function validateQuestionnaireAnswer(params: {
  fieldKey: string;
  rawValue: AnswerValue;
  allValues: Readonly<Record<string, AnswerValue | undefined>>;
  isApplicableRequired: boolean;
  phoneVerified?: boolean;
  verifiedPhoneNumber?: string | null;
}): FieldAnswerValidationResult {
  const template = findQuestionTemplateByFieldKey(params.fieldKey);
  const issues: FieldAnswerValidationIssue[] = [];
  const warnings: LocalizedCopy[] = [];

  if (!template) {
    issues.push({
      fieldKey: params.fieldKey,
      code: 'FIELD_NOT_ALLOWED',
      message: copy(
        'This field is not part of the approved registration questionnaire.',
        'මෙම ක්ෂේත්‍රය අනුමත ලියාපදිංචි ප්‍රශ්නාවලියේ කොටසක් නොවේ.',
        'இந்தப் புலம் அங்கீகரிக்கப்பட்ட பதிவு கேள்வித்தாளின் பகுதியாக இல்லை.',
      ),
    });
    return { valid: false, normalizedValue: null, issues, warnings };
  }

  // Verified phone changes must go through OTP flow
  if (template.editableState === 'requires_otp_flow') {
    const incoming = typeof params.rawValue === 'string' ? params.rawValue.trim() : '';
    const existing = (params.verifiedPhoneNumber ?? '').trim();
    if (incoming && existing && incoming !== existing) {
      issues.push({
        fieldKey: template.fieldKey,
        code: 'PHONE_OTP_REQUIRED',
        message: copy(
          'Changing your verified mobile number requires completing SMS OTP verification in Profile settings.',
          'තහවුරු කළ ජංගම අංකය වෙනස් කිරීමට පැතිකඩ සැකසුම්වල SMS OTP සත්‍යාපනය සම්පූර්ණ කළ යුතුය.',
          'சரிபார்க்கப்பட்ட கைபேசி எண்ணை மாற்ற சுயவிவர அமைப்புகளில் SMS OTP சரிபார்ப்பை முடிக்க வேண்டும்.',
        ),
      });
      return { valid: false, normalizedValue: params.rawValue, issues, warnings };
    }
    return { valid: true, normalizedValue: params.verifiedPhoneNumber ?? params.rawValue, issues, warnings };
  }

  if (template.editableState === 'locked' || template.editableState === 'readonly_verified') {
    issues.push({
      fieldKey: template.fieldKey,
      code: 'READONLY_FIELD',
      message: copy(
        'This field cannot be edited directly.',
        'මෙම ක්ෂේත්‍රය සෘජුවම සංස්කරණය කළ නොහැක.',
        'இந்தப் புலத்தை நேரடியாகத் திருத்த முடியாது.',
      ),
    });
    return { valid: false, normalizedValue: params.rawValue, issues, warnings };
  }

  // Preserve leading zeros for NIC, TIN, bank account, postal codes strictly as strings
  let normalizedValue: AnswerValue = params.rawValue;
  if (typeof normalizedValue === 'string') {
    normalizedValue = normalizedValue.trim();
    if (params.fieldKey === 'nic_number') {
      normalizedValue = normalizedValue.replace(/\s+/g, '').toUpperCase();
    } else if (shouldPreserveLeadingZeros(params.fieldKey) && params.fieldKey === 'dividend_bank_account') {
      normalizedValue = normalizedValue.replace(/[\s-]/g, '');
    }
  }

  const isEmpty =
    normalizedValue === null ||
    normalizedValue === '' ||
    (Array.isArray(normalizedValue) && normalizedValue.length === 0);

  if(!isEmpty && (Array.isArray(normalizedValue)?normalizedValue:[normalizedValue]).some(v=>typeof v==='string'&&!englishAnswer(v))){
    const text='Enter application details in English.';
    issues.push({fieldKey:template.fieldKey,code:'INVALID_FORMAT',message:copy(text,text,text)});
    return {valid:false,normalizedValue,issues,warnings};
  }
  if (template.validationRules.pendingOfficialRule) {
    warnings.push(
      copy(
        'Official validation rule is pending approval; value preserved for review.',
        'නිල සත්‍යාපන රීතිය අනුමැතිය බලාපොරොත්තුවෙන් පවතී; අගය සමාලෝචනය සඳහා සුරැකේ.',
        'அதிகாரப்பூர்வ சரிபார்ப்பு விதி நிலுவையில் உள்ளது; மதிப்பு ஆய்விற்காக சேமிக்கப்படுகிறது.',
      ),
    );
    if (isEmpty) {
      return { valid: true, normalizedValue: null, issues, warnings };
    }
  }

  // Consent checkbox must be explicit true when required
  if (template.dataType === 'boolean') {
    if (typeof normalizedValue !== 'boolean') {
      issues.push({
        fieldKey: template.fieldKey,
        code: 'EXPLICIT_CHOICE_REQUIRED',
        message: copy(
          'Please make an explicit selection before continuing.',
          'ඉදිරියට යාමට පෙර පැහැදිලි තේරීමක් කරන්න.',
          'தொடர்வதற்கு முன் வெளிப்படையான தேர்வைச் செய்யவும்.',
        ),
      });
      return { valid: false, normalizedValue, issues, warnings };
    }
    if (params.isApplicableRequired && template.fieldKey === 'cds_terms_consent' && normalizedValue !== true) {
      issues.push({
        fieldKey: template.fieldKey,
        code: 'EXPLICIT_CHOICE_REQUIRED',
        message: copy(
          'Explicit confirmation is required before preparing for review.',
          'සමාලෝචනය සඳහා සූදානම් කිරීමට පැහැදිලි තහවුරු කිරීමක් අවශ්‍යයි.',
          'ஆய்விற்கு தயாரிக்க வெளிப்படையான உறுதிப்படுத்தல் தேவை.',
        ),
      });
      return { valid: false, normalizedValue, issues, warnings };
    }
    return { valid: true, normalizedValue, issues, warnings };
  }

  // Required check
  if (isEmpty) {
    if (params.isApplicableRequired && !template.validationRules.pendingOfficialRule) {
      issues.push({
        fieldKey: template.fieldKey,
        code: 'REQUIRED',
        message: copy(
          'This information is required before continuing.',
          'ඉදිරියට යාමට පෙර මෙම තොරතුරු අවශ්‍ය වේ.',
          'தொடர்வதற்கு முன் இந்தத் தகவல் தேவை.',
        ),
      });
      return { valid: false, normalizedValue: null, issues, warnings };
    }
    return { valid: true, normalizedValue: null, issues, warnings };
  }

  // String validations
  if (typeof normalizedValue === 'string') {
    if (
      template.validationRules.minLength !== undefined &&
      normalizedValue.length < template.validationRules.minLength
    ) {
      issues.push({
        fieldKey: template.fieldKey,
        code: 'TOO_SHORT',
        message: copy(
          `Please enter at least ${template.validationRules.minLength} characters.`,
          `අවම වශයෙන් අක්ෂර ${template.validationRules.minLength}ක් ඇතුළත් කරන්න.`,
          `குறைந்தது ${template.validationRules.minLength} எழுத்துக்களை உள்ளிடவும்.`,
        ),
      });
    }
    if (
      template.validationRules.maxLength !== undefined &&
      normalizedValue.length > template.validationRules.maxLength
    ) {
      issues.push({
        fieldKey: template.fieldKey,
        code: 'TOO_LONG',
        message: copy(
          `Please enter no more than ${template.validationRules.maxLength} characters.`,
          `උපරිම අක්ෂර ${template.validationRules.maxLength}කට වඩා ඇතුළත් නොකරන්න.`,
          `${template.validationRules.maxLength} எழுத்துக்களுக்கு மேல் உள்ளிட வேண்டாம்.`,
        ),
      });
    }
    if (template.validationRules.pattern) {
      const re = new RegExp(template.validationRules.pattern);
      if (!re.test(normalizedValue)) {
        issues.push({
          fieldKey: template.fieldKey,
          code: 'INVALID_FORMAT',
          message:
            template.validationRules.patternMessage ??
            copy(
              'The format appears invalid. Please review it.',
              'ආකෘතිය වලංගු නොවන බව පෙනේ. කරුණාකර පරීක්ෂා කරන්න.',
              'வடிவம் தவறானதாகத் தெரிகிறது. சரிபார்க்கவும்.',
            ),
        });
      }
    }

    // Date validity
    if (template.dataType === 'date') {
      const dateCheck = validateIsoOrRawDate(normalizedValue);
      if (!dateCheck.valid || !dateCheck.normalizedIso) {
        issues.push({
          fieldKey: template.fieldKey,
          code: 'INVALID_DATE',
          message: copy(
            'The date appears invalid. Please review it (use YYYY-MM-DD).',
            'දිනය වලංගු නොවන බව පෙනේ. YYYY-MM-DD ආකෘතිය භාවිතා කරන්න.',
            'தேதி தவறானது. YYYY-MM-DD வடிவத்தைப் பயன்படுத்தவும்.',
          ),
        });
      } else {
        normalizedValue = dateCheck.normalizedIso;
      }
    }

    // Allowed option membership
    if (template.allowedOptions.length > 0) {
      const allowed = new Set(template.allowedOptions.map((o) => o.value));
      if (!allowed.has(normalizedValue)) {
        issues.push({
          fieldKey: template.fieldKey,
          code: 'INVALID_OPTION',
          message: copy(
            'Please choose one of the approved options.',
            'කරුණාකර අනුමත විකල්ප වලින් එකක් තෝරන්න.',
            'அங்கீகரிக்கப்பட்ட விருப்பங்களில் ஒன்றைத் தேர்ந்தெடுக்கவும்.',
          ),
        });
      }
    }

    // Bank & branch reference membership (only enforced once official approved seed is loaded)
    if (template.validationRules.referenceSource === 'banks') {
      const banksRes = listApprovedBanks();
      if (banksRes.approvalStatus === 'approved_loaded') {
        const matched = banksRes.banks.some(
          (b) => b.bankId === normalizedValue || b.officialName === normalizedValue || b.bankCode === normalizedValue,
        );
        if (!matched) {
          issues.push({
            fieldKey: template.fieldKey,
            code: 'INVALID_REFERENCE',
            message: copy(
              'Please select a bank from the approved directory.',
              'අනුමත ලැයිස්තුවෙන් බැංකුවක් තෝරන්න.',
              'அங்கீகரிக்கப்பட்ட பட்டியலிலிருந்து வங்கியைத் தேர்ந்தெடுக்கவும்.',
            ),
          });
        }
      }
    }

    if (template.validationRules.referenceSource === 'branches') {
      const selectedBank =
        typeof params.allValues.bank_name === 'string' ? params.allValues.bank_name.trim() : '';
      if (!selectedBank) {
        issues.push({
          fieldKey: template.fieldKey,
          code: 'BRANCH_BANK_MISMATCH',
          message: copy(
            'Please select a bank before choosing a branch.',
            'ශාඛාවක් තේරීමට පෙර බැංකුවක් තෝරන්න.',
            'கிளையைத் தேர்ந்தெடுக்கும் முன் வங்கியைத் தேர்ந்தெடுக்கவும்.',
          ),
        });
      } else {
        const branchesRes = listBranchesForBank(selectedBank);
        if (branchesRes.approvalStatus === 'approved_loaded') {
          const matched = branchesRes.branches.some(
            (br) =>
              br.branchId === normalizedValue ||
              br.officialName === normalizedValue ||
              br.branchCode === normalizedValue,
          );
          if (!matched) {
            issues.push({
              fieldKey: template.fieldKey,
              code: 'BRANCH_BANK_MISMATCH',
              message: copy(
                'Please select a branch belonging to the selected bank.',
                'තෝරාගත් බැංකුවට අයත් ශාඛාවක් තෝරන්න.',
                'தேர்ந்தெடுத்த வங்கிக்குச் சொந்தமான கிளையைத் தேர்ந்தெடுக்கவும்.',
              ),
            });
          }
        }
      }
    }
  } else {
    issues.push({
      fieldKey: template.fieldKey,
      code: 'INVALID_TYPE',
      message: copy(
        'Invalid value type provided for this field.',
        'මෙම ක්ෂේත්‍රය සඳහා වැරදි දත්ත වර්ගයක් ඇතුළත් කර ඇත.',
        'இந்தப் புலத்திற்கு தவறான தரவு வகை வழங்கப்பட்டுள்ளது.',
      ),
    });
  }

  return {
    valid: issues.length === 0,
    normalizedValue,
    issues,
    warnings,
  };
}

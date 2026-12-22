import {
  validateComplianceLegalTextStatus,
  validateComplianceNoDefaultPolicy,
  validateExplicitComplianceAnswer,
} from './compliance-validator';
import {
  validateCategoryConfirmationIntegrity,
  validateNoAutoConsent,
} from './confirmation-validator';
import {
  validateCrossDocAddressAlignment,
  validateCrossDocBankHolderAlignment,
  validateCrossDocNameAlignment,
  validateExtractionProcessingState,
  validateNicFrontBackPairing,
} from './cross-document-validator';
import {
  validateCorrespondenceAddressCross,
  validateEmploymentDetailsCross,
  validateForeignTaxJurisdiction,
  validateNicDobConsistency,
  validatePepDetailsCross,
} from './cross-field-validator';
import {
  validateDocumentQualityState,
  validateRequiredDocumentPresence,
} from './document-requirement-validator';
import {
  validateBankBranchMembership,
  validateBankReferenceCheck,
  validateEmailFormat,
  validateIdentifierString,
  validateIsoDateField,
  validateNicFormat,
  validatePhoneOtpVerified,
  validateRequiredConfirmedField,
  type ValidatorOutcome,
} from './field-validator';
import { validateTinNoNicInference, validateTinPendingOfficialRule } from './tax-validator';
import type { ValidationContext, ValidationRuleDefinition } from './types';

/**
 * Strictly allowlisted deterministic rule dispatcher.
 * Never executes arbitrary JavaScript, eval, dynamic expressions, or raw SQL.
 * If validation service is unavailable or a method fails unexpectedly, returns 'unavailable'
 * rather than falsely reporting 'passed'.
 */
export function executeAllowlistedRule(
  rule: ValidationRuleDefinition,
  ctx: ValidationContext,
): ValidatorOutcome {
  if (!ctx.validationServiceAvailable) {
    return {
      status: 'unavailable',
      rootCauseKey: `unavailable:${rule.ruleId}`,
      fieldKeys: rule.targetFieldKeys,
      technicalReasonCode: 'VALIDATION_SERVICE_UNAVAILABLE',
      message: {
        en: 'Validation service is temporarily unavailable; this check cannot be marked passed.',
        si: 'වලංගු කිරීමේ සේවාව තාවකාලිකව නොමැත; මෙය සමත් ලෙස සටහන් කළ නොහැක.',
        ta: 'சரிபார்ப்புச் சேவை தற்காலிகமாக இல்லை; இது தேர்ச்சியாகக் குறிக்கப்படாது.',
      },
    };
  }

  try {
    switch (rule.executorMethod) {
      case 'field_required_confirmed':
        return validateRequiredConfirmedField(ctx, rule.targetFieldKeys);
      case 'field_nic_format':
        return validateNicFormat(ctx);
      case 'field_identifier_string':
        return validateIdentifierString(ctx, rule.targetFieldKeys);
      case 'field_email_format':
        return validateEmailFormat(ctx);
      case 'field_phone_verified_otp':
        return validatePhoneOtpVerified(ctx);
      case 'field_date_iso':
        return validateIsoDateField(ctx, rule.targetFieldKeys);
      case 'field_bank_reference_check':
        return validateBankReferenceCheck(ctx);
      case 'field_bank_branch_membership':
        return validateBankBranchMembership(ctx);
      case 'field_explicit_compliance_answer':
        return validateExplicitComplianceAnswer(ctx, rule.targetFieldKeys);
      case 'cross_field_correspondence_address':
        return validateCorrespondenceAddressCross(ctx);
      case 'cross_field_employment_details':
        return validateEmploymentDetailsCross(ctx);
      case 'cross_field_nic_dob_consistency':
        return validateNicDobConsistency(ctx);
      case 'cross_field_pep_details':
        return validatePepDetailsCross(ctx);
      case 'cross_field_foreign_tax_jurisdiction':
        return validateForeignTaxJurisdiction(ctx);
      case 'cross_document_nic_front_back':
        return validateNicFrontBackPairing(ctx);
      case 'cross_document_name_alignment':
        return validateCrossDocNameAlignment(ctx);
      case 'cross_document_address_alignment':
        return validateCrossDocAddressAlignment(ctx);
      case 'cross_document_bank_holder_alignment':
        return validateCrossDocBankHolderAlignment(ctx);
      case 'cross_document_processing_state':
        return validateExtractionProcessingState(ctx);
      case 'document_required_presence':
        return validateRequiredDocumentPresence(ctx, rule.requiredDocumentTypes);
      case 'document_quality_state':
        return validateDocumentQualityState(ctx);
      case 'tax_tin_no_nic_inference':
        return validateTinNoNicInference(ctx);
      case 'tax_tin_pending_official_rule':
        return validateTinPendingOfficialRule();
      case 'compliance_no_default_policy':
        return validateComplianceNoDefaultPolicy(ctx);
      case 'compliance_legal_text_status':
        return validateComplianceLegalTextStatus();
      case 'confirmation_category_integrity':
        return validateCategoryConfirmationIntegrity(ctx);
      case 'confirmation_no_auto_consent':
        return validateNoAutoConsent(ctx);
    }
  } catch {
    return {
      status: 'unavailable',
      rootCauseKey: `executor_error:${rule.ruleId}`,
      fieldKeys: rule.targetFieldKeys,
      technicalReasonCode: 'RULE_EXECUTION_ERROR',
      message: {
        en: 'Unable to complete this validation check safely. Please retry.',
        si: 'මෙම වලංගු කිරීම ආරක්ෂිතව සම්පූර්ණ කළ නොහැකි විය. නැවත උත්සාහ කරන්න.',
        ta: 'இந்த சரிபார்ப்பை பாதுகாப்பாக முடிக்க முடியவில்லை. மீண்டும் முயற்சிக்கவும்.',
      },
    };
  }
}

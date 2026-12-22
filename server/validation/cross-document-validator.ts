import type { ValidatorOutcome } from './field-validator';
import type { ValidationContext } from './types';

export function validateExtractionProcessingState(ctx: ValidationContext): ValidatorOutcome {
  const activeDocs = ctx.documents.filter((d) => !d.isReplaced);
  const processingDocs = activeDocs.filter(
    (d) => d.status === 'queued' || d.status === 'processing',
  );
  if (ctx.extractionJobsPendingCount > 0 || processingDocs.length > 0) {
    return {
      status: 'pending',
      rootCauseKey: 'processing:extraction_jobs',
      documentIds: processingDocs.map((d) => d.documentId),
      technicalReasonCode: 'DOCUMENT_EXTRACTION_IN_PROGRESS',
      message: {
        en: 'One or more documents are still being processed. Readiness will update automatically once complete.',
        si: 'ලේඛන එකක් හෝ වැඩි ගණනක් තවමත් සැකසෙමින් පවතී.',
        ta: 'ஒன்று அல்லது அதற்கு மேற்பட்ட ஆவணங்கள் இன்னும் செயலாக்கப்படுகின்றன.',
      },
    };
  }
  const failedDocs = activeDocs.filter((d) => d.status === 'failed');
  if (ctx.extractionJobsFailedCount > 0 || failedDocs.length > 0) {
    return {
      status: 'warning',
      rootCauseKey: 'processing:extraction_failed',
      documentIds: failedDocs.map((d) => d.documentId),
      technicalReasonCode: 'DOCUMENT_EXTRACTION_FAILED',
      message: {
        en: 'A document extraction job failed; you can retry extraction or enter details manually.',
        si: 'ලේඛන විශ්ලේෂණ කාර්යයක් අසාර්ථක විය; නැවත උත්සාහ කරන්න හෝ අතින් ඇතුළත් කරන්න.',
        ta: 'ஆவணப் பிரித்தெடுப்பு தோல்வியடைந்தது; மீண்டும் முயற்சிக்கவும் அல்லது கைமுறையாக உள்ளிடவும்.',
      },
    };
  }
  return {
    status: 'passed',
    technicalReasonCode: 'EXTRACTION_JOBS_SETTLED',
    message: {
      en: 'No background extraction jobs pending.',
      si: 'පොරොත්තු ලේඛන සැකසුම් නොමැත.',
      ta: 'நிலுவையில் உள்ள ஆவணச் செயலாக்கம் இல்லை.',
    },
  };
}

export function validateNicFrontBackPairing(ctx: ValidationContext): ValidatorOutcome {
  const activeTypes = new Set(ctx.documents.filter((d) => !d.isReplaced).map((d) => d.documentType));
  if (!activeTypes.has('nic_front')) {
    return {
      status: 'not_applicable',
      technicalReasonCode: 'NIC_FRONT_NOT_UPLOADED',
      message: {
        en: 'NIC back pairing check runs after NIC front is uploaded.',
        si: 'ජා.හැ. ඉදිරිපස උඩුගත කළ පසු මෙය පරීක්ෂා කෙරේ.',
        ta: 'அடையாள அட்டை முன்புறம் பதிவேற்றிய பின் சரிபார்க்கப்படும்.',
      },
    };
  }
  if (!activeTypes.has('nic_back')) {
    return {
      status: 'warning',
      rootCauseKey: 'missing_doc:nic_back',
      technicalReasonCode: 'NIC_BACK_RECOMMENDED',
      message: {
        en: 'NIC front is present without the back side. Uploading the back helps address cross-checking.',
        si: 'ජා.හැ. පසුපස පැත්ත උඩුගත කිරීම ලිපින සැසඳීමට උපකාරී වේ.',
        ta: 'முகவரி சரிபார்ப்புக்கு அடையாள அட்டையின் பின்புறத்தைப் பதிவேற்றவும்.',
      },
    };
  }
  return {
    status: 'passed',
    technicalReasonCode: 'NIC_PAIR_COMPLETE',
    message: {
      en: 'Both NIC front and back are present.',
      si: 'ජා.හැ. ඉදිරිපස සහ පසුපස දෙකම ඇත.',
      ta: 'அடையாள அட்டையின் முன் மற்றும் பின்புறம் இரண்டும் உள்ளன.',
    },
  };
}

export function validateCrossDocNameAlignment(ctx: ValidationContext): ValidatorOutcome {
  const nameField = ctx.fields['full_legal_name'];
  if (nameField?.hasConflict) {
    return {
      status: 'warning',
      rootCauseKey: 'conflict:full_legal_name',
      fieldKeys: ['full_legal_name'],
      technicalReasonCode: 'CROSS_DOC_NAME_CONFLICT',
      message: {
        en: 'Uploaded documents reported different spellings for your legal name. Please confirm the exact spelling.',
        si: 'උඩුගත කළ ලේඛනවල ඔබගේ නම වෙනස් ආකාරවලින් පෙන්වයි. නිවැරදි අක්ෂර වින්‍යාසය තහවුරු කරන්න.',
        ta: 'பதிவேற்றிய ஆவணங்களில் பெயர் வேறுபாடு உள்ளது. சரியான எழுத்துக்கூட்டை உறுதிப்படுத்தவும்.',
      },
    };
  }
  return {
    status: 'passed',
    fieldKeys: ['full_legal_name'],
    technicalReasonCode: 'CROSS_DOC_NAME_OK',
    message: {
      en: 'No unresolved cross-document name conflict.',
      si: 'නොවිසඳුණු නම් ගැටුම් නොමැත.',
      ta: 'தீர்க்கப்படாத பெயர் முரண்பாடு இல்லை.',
    },
  };
}

export function validateCrossDocAddressAlignment(ctx: ValidationContext): ValidatorOutcome {
  const addrField = ctx.fields['residential_address_line1'];
  if (addrField?.hasConflict) {
    return {
      status: 'warning',
      rootCauseKey: 'conflict:residential_address_line1',
      fieldKeys: ['residential_address_line1'],
      technicalReasonCode: 'CROSS_DOC_ADDRESS_CONFLICT',
      message: {
        en: 'Address details differ across documents. Confirm the current address or upload a newer proof of address.',
        si: 'ලේඛන අතර ලිපින තොරතුරු වෙනස් වේ. වත්මන් ලිපිනය තහවුරු කරන්න.',
        ta: 'ஆவணங்களுக்கு இடையே முகவரி வேறுபடுகிறது. தற்போதைய முகவரியை உறுதிப்படுத்தவும்.',
      },
    };
  }
  return {
    status: 'passed',
    fieldKeys: ['residential_address_line1'],
    technicalReasonCode: 'CROSS_DOC_ADDRESS_OK',
    message: {
      en: 'No unresolved cross-document address conflict.',
      si: 'නොවිසඳුණු ලිපින ගැටුම් නොමැත.',
      ta: 'தீர்க்கப்படாத முகவரி முரண்பாடு இல்லை.',
    },
  };
}

export function validateCrossDocBankHolderAlignment(ctx: ValidationContext): ValidatorOutcome {
  const holder = ctx.fields['bank_account_holder_name'];
  const legal = ctx.fields['full_legal_name'];
  if (holder?.hasConflict || holder?.requiresStaffReview) {
    return {
      status: 'requires_review',
      rootCauseKey: 'staff_review:bank_account_holder',
      fieldKeys: ['bank_account_holder_name', 'full_legal_name'],
      technicalReasonCode: 'BANK_HOLDER_MISMATCH_REVIEW',
      message: {
        en: 'Bank account holder name differs from legal name and requires compliance staff review.',
        si: 'බැංකු ගිණුම් හිමියාගේ නම නීත්‍යානුකූල නමට වඩා වෙනස් බැවින් සමාලෝචනය අවශ්‍යයි.',
        ta: 'வங்கி கணக்கு வைத்திருப்பவர் பெயர் சட்டப் பெயரிலிருந்து வேறுபடுகிறது; மதிப்பாய்வு தேவை.',
      },
    };
  }
  const hVal = typeof holder?.value === 'string' ? holder.value.trim().toLowerCase() : '';
  const lVal = typeof legal?.value === 'string' ? legal.value.trim().toLowerCase() : '';
  if (hVal && lVal && hVal !== lVal && !hVal.includes(lVal.split(' ').slice(-1)[0] ?? '')) {
    return {
      status: 'requires_review',
      rootCauseKey: 'staff_review:bank_account_holder',
      fieldKeys: ['bank_account_holder_name', 'full_legal_name'],
      technicalReasonCode: 'BANK_HOLDER_SURNAME_MISMATCH',
      message: {
        en: 'Bank account holder name could not be automatically matched to your legal name; flagged for staff review.',
        si: 'ගිණුම් හිමියාගේ නම ස්වයංක්‍රීයව ගැලපිය නොහැකි වූ බැවින් කාර්ය මණ්ඩල සමාලෝචනයට යොමු කෙරේ.',
        ta: 'கணக்கு வைத்திருப்பவர் பெயர் தானாகப் பொருந்தவில்லை; பணியாளர் மதிப்பாய்வுக்கு அனுப்பப்பட்டுள்ளது.',
      },
    };
  }
  return {
    status: 'passed',
    fieldKeys: ['bank_account_holder_name', 'full_legal_name'],
    technicalReasonCode: 'BANK_HOLDER_ALIGNMENT_OK',
    message: {
      en: 'No bank holder mismatch detected.',
      si: 'බැංකු ගිණුම් හිමියාගේ නමේ ගැටුමක් නොමැත.',
      ta: 'வங்கி கணக்கு வைத்திருப்பவர் பெயரில் முரண்பாடு இல்லை.',
    },
  };
}

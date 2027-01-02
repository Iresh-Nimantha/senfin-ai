import type { SupportedLocale } from '@/src/lib/i18n/dictionaries';

export type PreviewSeverity =
  | 'blocking'
  | 'warning'
  | 'pending'
  | 'requires_staff_review'
  | 'informational';

export type PreviewCategoryKey =
  | 'personal'
  | 'contact'
  | 'residential_address'
  | 'bank'
  | 'employment'
  | 'compliance'
  | 'tax_tin';

export interface PreviewCategoryData {
  categoryKey: PreviewCategoryKey;
  title: Record<SupportedLocale, string>;
  fields: Array<{
    fieldKey: string;
    label: Record<SupportedLocale, string>;
    value: string;
    required?: boolean;
    sensitive?: boolean;
    inputType?: 'text' | 'select' | 'date';
    options?: Array<{ value: string; label: string }>;
  }>;
}

export interface PreviewValidationIssue {
  id: string;
  categoryKey: PreviewCategoryKey;
  fieldKey: string;
  severity: PreviewSeverity;
  code: string;
  message: Record<SupportedLocale, string>;
}

export interface PreviewConfirmationState {
  snapshotHash: string;
  confirmedAt: string;
  status: 'confirmed' | 'invalidated';
  invalidationReason?: string;
}

export interface PreviewCategoryEvaluation {
  categoryKey: PreviewCategoryKey;
  title: Record<SupportedLocale, string>;
  issues: PreviewValidationIssue[];
  blockingCount: number;
  warningCount: number;
  pendingCount: number;
  staffReviewCount: number;
  eligibleForConfirmation: boolean;
  snapshotHash: string;
  confirmation: PreviewConfirmationState | null;
}

export interface PreviewReadinessResult {
  readinessState:
    | 'incomplete'
    | 'blocked'
    | 'requires_review'
    | 'ready_for_final_review';
  categories: PreviewCategoryEvaluation[];
  dedupedIssues: PreviewValidationIssue[];
  blockingCount: number;
  warningCount: number;
  pendingCount: number;
  staffReviewCount: number;
  confirmedCount: number;
  totalCategories: number;
  rulesVersion: string;
}

export const PREVIEW_RULES_VERSION = '2026.14.1-rules';

export function createInitialPreviewCategories(): PreviewCategoryData[] {
  return [
    {
      categoryKey: 'personal',
      title: {
        en: 'Personal identity',
        si: 'පුද්ගලික අනන්‍යතාවය',
        ta: 'தனிப்பட்ட அடையாளம்',
      },
      fields: [
        {
          fieldKey: 'full_legal_name',
          label: { en: 'Full legal name', si: 'සම්පූර්ණ නම', ta: 'முழுப் பெயர்' },
          value: 'Kasun Perera',
          required: true,
        },
        {
          fieldKey: 'nic_number',
          label: { en: 'NIC number', si: 'ජා.හැ. අංකය', ta: 'அடையாள அட்டை எண்' },
          value: '199412345678',
          required: true,
          sensitive: true,
        },
      ],
    },
    {
      categoryKey: 'contact',
      title: {
        en: 'Contact information',
        si: 'සම්බන්ධතා තොරතුරු',
        ta: 'தொடர்பு விவரங்கள்',
      },
      fields: [
        {
          fieldKey: 'email_address',
          label: { en: 'Email address', si: 'විද්‍යුත් තැපෑල', ta: 'மின்னஞ்சல்' },
          value: 'preview@senfin.example',
          required: true,
        },
      ],
    },
    {
      categoryKey: 'bank',
      title: {
        en: 'Banking information',
        si: 'බැංකු තොරතුරු',
        ta: 'வங்கி விவரங்கள்',
      },
      fields: [
        {
          fieldKey: 'dividend_bank_account',
          label: {
            en: 'Dividend bank account (digits)',
            si: 'ලාභාංශ ගිණුම් අංකය',
            ta: 'ஈவுத்தொகை கணக்கு எண்',
          },
          value: '00123456',
          required: true,
          sensitive: true,
        },
      ],
    },
    {
      categoryKey: 'tax_tin',
      title: {
        en: 'Tax & TIN information',
        si: 'බදු සහ TIN තොරතුරු',
        ta: 'வரி மற்றும் TIN விவரங்கள்',
      },
      fields: [
        {
          fieldKey: 'tin_number',
          label: {
            en: 'TIN number (never inferred from NIC)',
            si: 'TIN අංකය',
            ta: 'TIN எண்',
          },
          value: '',
          required: false,
          sensitive: true,
        },
      ],
    },
    {
      categoryKey: 'compliance',
      title: {
        en: 'Compliance declarations',
        si: 'අනුකූලතා ප්‍රකාශන',
        ta: 'இணக்க அறிவிப்புகள்',
      },
      fields: [
        {
          fieldKey: 'pep_declaration',
          label: {
            en: 'Politically Exposed Person (PEP)?',
            si: 'දේශපාලනිකව නිරාවරණය වූ පුද්ගලයෙක්ද?',
            ta: 'அரசியல் ரீதியாக வெளிப்படுத்தப்பட்ட நபரா?',
          },
          value: '',
          required: true,
          inputType: 'select',
          options: [
            { value: '', label: 'Select explicitly...' },
            { value: 'no', label: 'No' },
            { value: 'yes', label: 'Yes (requires compliance review)' },
          ],
        },
      ],
    },
  ];
}

export async function computeCanonicalCategoryHash(
  category: PreviewCategoryData,
): Promise<string> {
  const payload = JSON.stringify({
    schemaVersion: '1.0.0',
    rulesVersion: PREVIEW_RULES_VERSION,
    categoryKey: category.categoryKey,
    fields: [...category.fields]
      .sort((a, b) => a.fieldKey.localeCompare(b.fieldKey))
      .map((f) => ({ k: f.fieldKey, v: f.value })),
  });
  if (typeof crypto !== 'undefined' && crypto.subtle) {
    const data = new TextEncoder().encode(payload);
    const digest = await crypto.subtle.digest('SHA-256', data);
    return Array.from(new Uint8Array(digest))
      .map((b) => b.toString(16).padStart(2, '0'))
      .join('');
  }
  // Deterministic fallback hash only if Web Crypto is unavailable
  let h = 2166136261;
  for (let i = 0; i < payload.length; i += 1) {
    h ^= payload.charCodeAt(i);
    h = Math.imul(h, 16777619);
  }
  return (h >>> 0).toString(16).padStart(64, '0');
}

export function evaluatePreviewReadiness(
  categories: PreviewCategoryData[],
  hashesByCategory: Record<string, string>,
  confirmations: Record<string, PreviewConfirmationState | null>,
): PreviewReadinessResult {
  const evals: PreviewCategoryEvaluation[] = [];
  const allIssues: PreviewValidationIssue[] = [];

  for (const cat of categories) {
    const issues: PreviewValidationIssue[] = [];

    for (const field of cat.fields) {
      const trimmed = field.value.trim();

      if (field.required && !trimmed) {
        issues.push({
          id: `${cat.categoryKey}:${field.fieldKey}:missing`,
          categoryKey: cat.categoryKey,
          fieldKey: field.fieldKey,
          severity: 'blocking',
          code: 'REQUIRED_MISSING',
          message: {
            en: `${field.label.en} is required before confirmation.`,
            si: `තහවුරු කිරීමට පෙර ${field.label.si} අවශ්‍යයි.`,
            ta: `உறுதிப்படுத்துவதற்கு முன் ${field.label.ta} அவசியம்.`,
          },
        });
        continue;
      }

      if (field.fieldKey === 'nic_number' && trimmed) {
        if (!/^[0-9]{12}$/.test(trimmed) && !/^[0-9]{9}[VXvx]$/.test(trimmed)) {
          issues.push({
            id: `${cat.categoryKey}:nic:format`,
            categoryKey: cat.categoryKey,
            fieldKey: field.fieldKey,
            severity: 'blocking',
            code: 'NIC_INVALID_FORMAT',
            message: {
              en: 'NIC must be 12 digits or 9 digits followed by V/X.',
              si: 'ජා.හැ. අංකය ඉලක්කම් 12ක් හෝ V/X සමඟ ඉලක්කම් 9ක් විය යුතුය.',
              ta: 'அடையாள அட்டை எண் 12 இலக்கங்கள் அல்லது V/X கொண்ட 9 இலக்கங்களாக இருக்க வேண்டும்.',
            },
          });
        }
      }

      if (field.fieldKey === 'email_address' && trimmed && !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(trimmed)) {
        issues.push({
          id: `${cat.categoryKey}:email:format`,
          categoryKey: cat.categoryKey,
          fieldKey: field.fieldKey,
          severity: 'blocking',
          code: 'EMAIL_INVALID',
          message: {
            en: 'Enter a valid email address.',
            si: 'වලංගු විද්‍යුත් තැපැල් ලිපිනයක් ඇතුළත් කරන්න.',
            ta: 'செல்லுபடியாகும் மின்னஞ்சல் முகவரியை உள்ளிடவும்.',
          },
        });
      }

      if (field.fieldKey === 'dividend_bank_account' && trimmed) {
        if (!/^[0-9]{4,30}$/.test(trimmed)) {
          issues.push({
            id: `${cat.categoryKey}:bank_acc:digits`,
            categoryKey: cat.categoryKey,
            fieldKey: field.fieldKey,
            severity: 'blocking',
            code: 'ACCOUNT_INVALID_DIGITS',
            message: {
              en: 'Bank account number must contain exact digits only (preserving leading zeros).',
              si: 'බැංකු ගිණුම් අංකයේ ඉලක්කම් පමණක් තිබිය යුතුය.',
              ta: 'வங்கி கணக்கு எண்ணில் இலக்கங்கள் மட்டுமே இருக்க வேண்டும்.',
            },
          });
        }
      }

      if (field.fieldKey === 'pep_declaration' && trimmed.toLowerCase() === 'yes') {
        issues.push({
          id: `${cat.categoryKey}:pep:review`,
          categoryKey: cat.categoryKey,
          fieldKey: field.fieldKey,
          severity: 'requires_staff_review',
          code: 'PEP_COMPLIANCE_REVIEW',
          message: {
            en: 'Positive PEP declaration requires manual Senfin compliance review.',
            si: 'PEP ප්‍රකාශනය සඳහා Senfin අනුකූලතා සමාලෝචනය අවශ්‍යයි.',
            ta: 'PEP அறிவிப்புக்கு Senfin இணக்க மதிப்பாய்வு தேவை.',
          },
        });
      }
    }

    if (cat.categoryKey === 'tax_tin') {
      issues.push({
        id: 'tax_tin:pending_official_rule',
        categoryKey: 'tax_tin',
        fieldKey: 'tin_number',
        severity: 'pending',
        code: 'TIN_RULE_PENDING',
        message: {
          en: 'Official IRD TIN applicability and regex rules await confirmation (non-blocking).',
          si: 'නිල TIN නීති තහවුරු කිරීම අපේක්ෂිතයි (අවහිර නොකරයි).',
          ta: 'அதிகாரப்பூர்வ TIN விதிகள் ஒப்புதலுக்குக் காத்திருக்கின்றன (தடுக்காது).',
        },
      });
    }

    if (cat.categoryKey === 'bank') {
      issues.push({
        id: 'bank:pending_seed',
        categoryKey: 'bank',
        fieldKey: 'dividend_bank_account',
        severity: 'pending',
        code: 'BANK_DIRECTORY_PENDING',
        message: {
          en: 'Official Sri Lankan bank/branch directory seed is pending approved import.',
          si: 'නිල බැංකු නාමාවලිය අනුමැතිය අපේක්ෂිතයි.',
          ta: 'அதிகாரப்பூர்வ வங்கிப் பட்டியல் ஒப்புதலுக்குக் காத்திருக்கிறது.',
        },
      });
    }

    const hash = hashesByCategory[cat.categoryKey] ?? '';
    const existingConf = confirmations[cat.categoryKey] ?? null;
    const effectiveConf: PreviewConfirmationState | null = existingConf
      ? existingConf.snapshotHash === hash && existingConf.status === 'confirmed'
        ? existingConf
        : {
            ...existingConf,
            status: 'invalidated',
            invalidationReason:
              existingConf.invalidationReason ?? 'Category data changed after confirmation',
          }
      : null;

    const blockingCount = issues.filter((i) => i.severity === 'blocking').length;
    const warningCount = issues.filter((i) => i.severity === 'warning').length;
    const pendingCount = issues.filter((i) => i.severity === 'pending').length;
    const staffReviewCount = issues.filter((i) => i.severity === 'requires_staff_review').length;

    evals.push({
      categoryKey: cat.categoryKey,
      title: cat.title,
      issues,
      blockingCount,
      warningCount,
      pendingCount,
      staffReviewCount,
      eligibleForConfirmation: blockingCount === 0,
      snapshotHash: hash,
      confirmation: effectiveConf,
    });
    allIssues.push(...issues);
  }

  const blockingCount = allIssues.filter((i) => i.severity === 'blocking').length;
  const warningCount = allIssues.filter((i) => i.severity === 'warning').length;
  const pendingCount = allIssues.filter((i) => i.severity === 'pending').length;
  const staffReviewCount = allIssues.filter((i) => i.severity === 'requires_staff_review').length;
  const confirmedCount = evals.filter((c) => c.confirmation?.status === 'confirmed').length;

  let readinessState: PreviewReadinessResult['readinessState'] = 'incomplete';
  if (staffReviewCount > 0) {
    readinessState = 'requires_review';
  } else if (blockingCount > 0) {
    readinessState = 'blocked';
  } else if (confirmedCount === evals.length) {
    readinessState = 'ready_for_final_review';
  }

  return {
    readinessState,
    categories: evals,
    dedupedIssues: allIssues,
    blockingCount,
    warningCount,
    pendingCount,
    staffReviewCount,
    confirmedCount,
    totalCategories: evals.length,
    rulesVersion: PREVIEW_RULES_VERSION,
  };
}

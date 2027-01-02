import { inspectDraft } from './intake';
import type { Draft } from '../documents/scan';

export const reviewGroups = [
  { id: 'personal', label: 'Personal and contact details', groups: ['personal', 'contact', 'account'] },
  { id: 'address', label: 'Address', groups: ['residential_address', 'correspondence_address'] },
  { id: 'bank', label: 'Bank details', groups: ['bank'] },
  { id: 'work', label: 'Work and investment', groups: ['employment', 'investment', 'financial'] },
  { id: 'additional', label: 'Additional details', groups: ['tax_tin', 'compliance', 'broker'] },
];

export function needsSeparateAnswer(field: {
  key: string;
  template?: { isComplianceQuestion: boolean };
}) {
  return (
    field.template?.isComplianceQuestion === true ||
    ['fatca_crs_obligations','fatca_us_person', 'pep_family_associate', 'pep_close_associate', 'pep_relationship'].includes(
      field.key,
    )
  );
}

export function preparation(draft: Draft) {
  const state = inspectDraft(draft);
  const review = state.list.filter((field) => field.key !== 'selected_broker' && draft[field.key]?.value && !draft[field.key]?.rejected);
  const questions = state.tasks.filter(
    (field) =>
      ['Missing', 'Review'].includes(field.status) && (field.required || needsSeparateAnswer(field)),
  );
  const attention = state.tasks.find((field) => ['Invalid', 'Conflict'].includes(field.status));
  return {
    ...state,
    review,
    answersComplete:
      state.total > 0 &&
      state.confirmed === state.total &&
      !state.gaps.conflicts.length &&
      !state.gaps.invalid.length &&
      (!state.nic.ok || state.nic.dobCrossCheck !== 'mismatch'),
    questions,
    next: attention ?? questions.find((field) => field.status === 'Missing') ?? questions[0],
    missingEvidence: state.evidence.filter(
      (item) => !item.read && ['nic_front', 'nic_back', 'bank_proof'].includes(item.type),
    ),
    groups: reviewGroups.map((group) => ({
      ...group,
      rows: review.filter((field) => group.groups.includes(field.group)),
      openRequirements: state.list.filter(
        (field) => group.groups.includes(field.group) && field.required && field.status !== 'Confirmed',
      ).length,
    })),
  };
}

export function confirmationBatch(draft: Draft, keys: string[]): Draft {
  const result: Draft = {};
  const state = preparation(draft);
  // Resolve shared identity or evidence discrepancies individually.
  if (state.notices.length) return result;
  const requiresIndividualReview = [
    'NIC encoding',
    'Name breakdown',
    'Residential address',
    'Approved directory',
  ];
  for (const f of state.review) {
    if (!keys.includes(f.key) || f.status !== 'Review' || needsSeparateAnswer(f)) continue;
    if (f.key === 'source_of_funds' || f.key === 'investment_objective') continue;
    const value = draft[f.key];
    if (requiresIndividualReview.includes(value.source)) continue;
    if (value.confidence !== undefined && value.confidence < 75) continue;
    result[f.key] = { ...value, confirmed: true, confirmedAt: new Date().toISOString() };
  }
  return result;
}

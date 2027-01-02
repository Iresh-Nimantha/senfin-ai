import {localArea} from './geography';
import type { Draft } from '../documents/scan';
import { candidate, englishAnswer } from './intake';
import type { applicationForm } from './application';

type Row = ReturnType<typeof applicationForm>['rows'][number];
export const omitSource = 'Omitted by applicant';

export function optionalAnswer(row: Row, draft: Draft, email?: string | null) {
  if (row.needed || row.value || row.key === 'selected_broker') return;
  if (draft[row.key]?.rejected) return { kind: 'omitted' as const, text: 'Excluded from this application' };

  function read(key: string) {
    const field = draft[key];
    return field?.value && !field.conflict && !field.rejected && !field.supersededEvidence &&
      englishAnswer(field.value) ? field.value.trim() : '';
  }
  const address = read('residential_address_line1');
  const area = localArea(read('residential_city'),read('residential_postal_code'),read('district'));
  const objective = read('investment_objective');
  const source: Record<string, [string, string]> = {
    residential_postal_code: ['residential_city', area?.postalCode ?? ''],
    district: ['residential_city', area?.district ?? ''],
    province: ['residential_city', area?.province ?? ''],
    designation: ['occupation', read('employment_status') === 'employed' ? read('occupation') : ''],
    occupation: ['nic_printed_occupation', read('nic_printed_occupation')],
    investment_purpose: ['investment_objective', objective],
    investment_horizon: ['investment_objective', objective.match(/\b(?:short|medium|long)[ -]term\b/i)?.[0] ?? ''],
    street: ['residential_address_line1', address.match(/^(?:no\.?\s*)?\d+[A-Za-z0-9/-]*[ ,]+([^,]+?\b(?:road|rd|street|st|lane|ln|mawatha|avenue|ave|drive|place))\.?(?:,|$)/i)?.[1] ?? ''],
    country: ['residential_address_line1', /\bSri Lanka\.?$/i.test(address) ? 'Sri Lanka' : ''],
    e_statement_email: ['verified_email', email ?? ''],
    communication_method: ['verified_email', email ? 'Email' : ''],
    company_correspondence_address: ['registered_address', read('registered_address')],
  };
  const [parent, value] = source[row.key] ?? ['', ''];
  if (value && englishAnswer(value) && !row.template?.isComplianceQuestion &&
      (!row.choices.length || row.choices.some(choice => choice.value === value))) {
    return {kind: 'suggestion' as const, text: value, parent,
      answer: candidate(value, 'Suggested from ' + parent)};
  }
  return {kind: 'omit' as const, text: row.choices.length
    ? 'Choose an answer or confirm omission' : 'Leave out unless applicable'};
}

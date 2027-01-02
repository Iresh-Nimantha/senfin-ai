import type { Draft } from './scan';

export function documentSlot(type: string) {
  return ['bank_passbook', 'bank_statement', 'bank_confirmation', 'bank_confirmation_letter'].includes(type)
    ? 'bank_proof' : type;
}

export function evidenceSources(draft: Draft, type: string) {
  const slot = documentSlot(type);
  return [...new Set(Object.values(draft)
    .flatMap(field => [field.source, field.previousSource, field.alternativeSource, ...field.corroboration?.map(ref=>ref.source) ?? []])
    .filter((source): source is string => !!source && documentSlot(source.split(' · ')[0]) === slot))];
}

export interface DocumentSlotRecord {
  id: string;
  documentType: string;
  isActive: boolean;
  lifecycleState?: string;
  originalFilename?: string;
  requiresConfirmation?: boolean;
}

export function activeDocument(records: DocumentSlotRecord[], type: string) {
  return records.find(row => row.isActive && documentSlot(row.documentType) === documentSlot(type));
}

export function validReplacement(records: DocumentSlotRecord[], type: string, replaces?: string | null) {
  const current = activeDocument(records, type);
  return current ? current.id === replaces : !replaces;
}

type ScanItem = {documentType: string; state: string; preliminary: {ok: boolean} | null};

export function scanReadiness(draft: Draft, queue: ScanItem[], uploaded: DocumentSlotRecord[], live = false) {
  const category = draft.applicant_category?.value;
  const foreign = category === 'foreign_individual' || (!category && draft.residency?.value === 'Non-resident');
  const required = foreign ? ['passport_bio', 'address_proof']
    : category === 'local_company' ? ['company_registration']
    : category === 'margin_account' ? [] : ['nic_front', 'nic_back'];
  required.push('bank_proof');
  if (live && !foreign && category !== 'local_company' && category !== 'margin_account') required.push('selfie');
  if (!foreign && draft.matches_nic_address?.value === 'No') required.push('address_proof');
  if (draft.tin_available?.value === 'Yes') required.push('tin_evidence');

  const readyFile = (item: ScanItem) => item.preliminary?.ok &&
    (item.state === 'ready_for_extraction' || item.state === 'blocked_gate');
  const missing = required.filter(slot => {
    const selected = queue.find(row => documentSlot(row.documentType) === slot);
    if (selected) return !readyFile(selected);
    const saved = activeDocument(uploaded, slot);
    if (saved) return !!saved.requiresConfirmation || ['needs_confirmation','needs_replacement'].includes(saved.lifecycleState ?? '');
    if (live) return true;
    return !Object.values(draft).some(field => field.page && field.value && !field.rejected &&
      !field.supersededEvidence && documentSlot(field.source.split(' · ')[0]) === slot);
  });
  const blocked = queue.some(item => !readyFile(item));
  return { required, missing, blocked, ready: !!queue.length && !missing.length && !blocked };
}

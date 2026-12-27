import { fields, inspectDraft } from '../../src/lib/onboarding/intake';
import { extractionKeys } from '../../src/lib/documents/universal';
import type { Draft } from '../../src/lib/documents/scan';

// The model supplies quotations. The server owns all provenance and review decisions.
export function registrationEvidence(suggestions:Draft, documentId:string|null) {
  const visible = new Map(inspectDraft(suggestions).list.map(f => [f.key,f]));
  return Object.entries(suggestions).flatMap(([key,item]) => {
    const field = fields.find(f=>f.key === key);
    if (!field || !extractionKeys.has(key) || !item.page || !item.value || item.confirmed) return [];
    const row = visible.get(key);
    return [{
      fieldKey:key, extractedValue:item.original, normalizedValue:item.value,
      sourceDocumentId:documentId, sourcePage:item.page,
      evidenceRef:[documentId ?? 'local',item.page,key].join('/'),
      extractionMethod:'grounded_text', confirmationRequired:true,
      validationStatus:!row ? 'conditional' : row.invalid ? 'needs_review' : 'format_checked',
      conflictStatus:item.conflict ? 'conflict' : 'no_page_conflict',
      informationClass:field.template?.sensitivityClassification ?? field.group,
    }];
  });
}

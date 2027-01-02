import type { Candidate, Draft } from './scan';

export interface EvidenceRef {source:string; page:number; documentId?:string}
function same(a:EvidenceRef,b:EvidenceRef) {
  return a.page === b.page && a.documentId === b.documentId && a.source === b.source;
}

// Keep references only, never repeat page text or identifiers in additional records.
export function corroborate(primary:Candidate, incoming:Candidate):Candidate {
  const refs = [...primary.corroboration ?? []];
  const additional = incoming.page ? [{source:incoming.source,page:incoming.page,documentId:incoming.documentId}] : [];
  for (const ref of [...additional, ...incoming.corroboration ?? []]) {
    if (primary.page && same({...primary,page:primary.page},ref)) continue;
    if (refs.length < 40 && !refs.some(old=>same(old,ref))) refs.push(ref);
  }
  const result = refs.length ? {...primary,corroboration:refs} : primary;
  if (result.conflict || !incoming.conflict) return result;
  return {...result, conflict:incoming.conflict, alternativeSource:incoming.alternativeSource,
    alternativePage:incoming.alternativePage, alternativeDocumentId:incoming.alternativeDocumentId,
    alternativeOriginal:incoming.alternativeOriginal, alternativeConfidence:incoming.alternativeConfidence};
}

export function fusePage(target:Draft, key:string, incoming:Candidate) {
  const current = target[key];
  if (!current) target[key] = incoming;
  else if (current.value.toLowerCase() === incoming.value.toLowerCase())
    target[key] = corroborate(current,incoming);
  else if (!current.conflict) target[key] = {...current, conflict:incoming.value,
    alternativeSource:incoming.source,alternativePage:incoming.page,alternativeOriginal:incoming.original,
    alternativeDocumentId:incoming.documentId,alternativeConfidence:incoming.confidence};
}

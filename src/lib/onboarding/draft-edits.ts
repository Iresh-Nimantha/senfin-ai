import { birthCorrection } from './dates';
import { candidate, inspectDraft, mergeDraft } from './intake';
import type { Draft } from '../documents/scan';

const editable: Record<string, string> = {
  name: 'full_legal_name',
  'full name': 'full_legal_name',
  'legal name': 'full_legal_name',
  town: 'residential_city',
  'bank name': 'bank_name',
  address: 'residential_address_line1',
  occupation: 'occupation',
  employer: 'employer_name',
  'employer name': 'employer_name',
  'bank branch': 'bank_branch',
  'investment objective': 'investment_objective',
  'residential address': 'residential_address_line1',
  'current address': 'residential_address_line1',
};

export interface DraftChange {
  key: string;
  label: string;
  before: Draft[string] | undefined;
  value: string;
}

export function prepareDraftChange(text: string, draft: Draft): DraftChange | null {
  const dob = birthCorrection(text);
  if (dob && dob <= new Date().toISOString().slice(0, 10) && dob >= '1900-01-01') {
    return { key: 'date_of_birth', label: 'Date of birth', value: dob, before: draft.date_of_birth };
  }
  if (/^(?:please )?use my nic address for correspondence[.!]?$/i.test(text.trim())) {
    const address = draft.residential_address_line1;
    if (
      !address?.value ||
      !address.confirmed ||
      address.conflict ||
      !/^nic_(front|back) /.test(address.source) ||
      address.value !== address.original
    )
      return null;
    const key = 'correspondence_same_as_residential';
    return {
      key,
      label: 'Use the confirmed residential address from your NIC for correspondence',
      value: 'same',
      before: draft[key],
    };
  }
  const match = /^(?:please )?(?:change|update|correct|edit) my ([a-z ]{3,32}?) to (.+)$/iu.exec(
    text.trim(),
  );
  if (!match) return null;
  const name = match[1].toLowerCase();
  if (!Object.hasOwn(editable, name)) return null;
  const key = editable[name];
  const value = match[2].trim().replace(/[.!]$/, '');
  if (
    !value ||
    value.length > 160 ||
    /[\r\n<>]|\b(?:ignore (?:all |the )?instructions|system prompt)\b/i.test(value)
  )
    return null;
  if (key === 'full_legal_name' && !/^[A-Za-z][A-Za-z.'’ -]*$/.test(value)) return null;
  const target = inspectDraft(draft).list.find((field) => field.key === key);
  if (!target || target.status === 'Conflict') return null;
  const revised = inspectDraft(mergeDraft(draft, { [key]: candidate(value) }, true)).list.find(
    (field) => field.key === key,
  );
  return revised && !revised.invalid && value !== draft[key]?.value
    ? { key, value, label: target.label, before: draft[key] }
    : null;
}

export function applyDraftChange(draft: Draft, change: DraftChange): Draft | null {
  const current = draft[change.key];
  if (JSON.stringify(current) !== JSON.stringify(change.before)) return null;
  const replacement = {
    ...candidate(change.value, 'Confirmed chat correction'),
    original: current?.original ?? change.value,
    previousValue: current?.value,
    previousSource: current?.source,
    confirmed: true,
    confirmedAt: new Date().toISOString(),
  };
  return mergeDraft(draft, { [change.key]: replacement }, true);
}

export function reconcileReplacement(
  previous: Draft,
  incoming: Draft,
  replacedSources: string[],
): Draft {
  const reviewed = { ...previous };
  for (const [key, current] of Object.entries(previous)) {
    if (current.alternativeSource && replacedSources.includes(current.alternativeSource)) {
      reviewed[key] = {
        ...current,
        conflict: undefined,
        alternativeSource: undefined,
        alternativePage: undefined,
        alternativeOriginal: undefined,
        alternativeConfidence: undefined,
      };
    }
    if (
      !replacedSources.includes(current.source) &&
      (!current.previousSource || !replacedSources.includes(current.previousSource))
    )
      continue;
    const next = incoming[key];
    reviewed[key] = {
      ...reviewed[key],
      confirmed: false,
      confirmedAt: undefined,
      supersededEvidence: !next,
    };
    if (next?.value === current.value) {
      reviewed[key] = {
        ...reviewed[key],
        ...next,
        original: current.original,
        previousSource: current.source,
        supersededEvidence: false,
      };
    } else if (next) {
      reviewed[key] = { ...reviewed[key], supersededEvidence: true };
    }
  }
  const merged = mergeDraft(reviewed, incoming);
  for (const [key, value] of Object.entries(previous)) {
    const parent =
      value.source === 'NIC encoding'
        ? 'nic_number'
        : value.source === 'Name breakdown'
          ? 'full_legal_name'
          : value.source === 'Residential address'
            ? 'residential_address_line1'
            : '';
    if (
      parent &&
      replacedSources.includes(previous[parent]?.source) &&
      merged[parent]?.supersededEvidence
    ) {
      merged[key] = { ...value, confirmed: false, confirmedAt: undefined, supersededEvidence: true };
    }
  }
  return merged;
}

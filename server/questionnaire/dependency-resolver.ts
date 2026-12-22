import type { FieldCategory } from '../../src/lib/onboarding/field-registry';
import type { QuestionDependencyEdge } from './types';

/**
 * Authoritative field dependency edges for Sri Lankan CDS onboarding.
 * Drives recalculation, cascading invalidation, and stale confirmation tracking.
 */
export const QUESTION_DEPENDENCY_EDGES: readonly QuestionDependencyEdge[] = [
  // Identity derivation dependencies
  {
    sourceFieldKey: 'full_legal_name',
    targetFieldKey: 'name_with_initials',
    kind: 'default_suggestion',
    reason: 'Changing legal name invalidates suggested name with initials.',
  },
  {
    sourceFieldKey: 'full_legal_name',
    targetFieldKey: 'surname',
    kind: 'default_suggestion',
    reason: 'Changing legal name invalidates suggested surname.',
  },
  {
    sourceFieldKey: 'nic_number',
    targetFieldKey: 'date_of_birth',
    kind: 'default_suggestion',
    reason: 'Changing NIC number recalculates derived date of birth.',
  },
  // Residential -> Correspondence address dependencies
  {
    sourceFieldKey: 'correspondence_same_as_residential',
    targetFieldKey: 'correspondence_address_line1',
    kind: 'visibility',
    reason: 'Correspondence address fields appear only when different from residential address.',
  },
  {
    sourceFieldKey: 'correspondence_same_as_residential',
    targetFieldKey: 'correspondence_city',
    kind: 'visibility',
    reason: 'Correspondence city appears only when different from residential address.',
  },
  {
    sourceFieldKey: 'correspondence_same_as_residential',
    targetFieldKey: 'correspondence_postal_code',
    kind: 'visibility',
    reason: 'Correspondence postal code appears only when different from residential address.',
  },
  {
    sourceFieldKey: 'residential_address_line1',
    targetFieldKey: 'correspondence_address_line1',
    kind: 'default_suggestion',
    reason: 'Updating residential address refreshes the same-address correspondence suggestion.',
  },
  // Bank -> Branch selection & invalidation
  {
    sourceFieldKey: 'bank_name',
    targetFieldKey: 'bank_branch',
    kind: 'options_filter',
    reason: 'Branch options are strictly scoped to the selected bank.',
  },
  {
    sourceFieldKey: 'bank_name',
    targetFieldKey: 'bank_branch',
    kind: 'invalidation',
    reason: 'Changing the selected bank invalidates any previously selected branch from another bank.',
  },
  // Employment status conditional follow-ups
  {
    sourceFieldKey: 'employment_status',
    targetFieldKey: 'employer_name',
    kind: 'visibility',
    reason: 'Employer name applies when employed.',
  },
  {
    sourceFieldKey: 'employment_status',
    targetFieldKey: 'occupation',
    kind: 'visibility',
    reason: 'Occupation applies when employed or self-employed.',
  },
  {
    sourceFieldKey: 'employment_status',
    targetFieldKey: 'business_name',
    kind: 'visibility',
    reason: 'Business name applies when self-employed.',
  },
  // Tax & compliance conditional follow-ups
  {
    sourceFieldKey: 'tax_residency_outside_sl',
    targetFieldKey: 'foreign_tax_jurisdiction',
    kind: 'visibility',
    reason: 'Foreign tax jurisdiction is required if applicant declares non-Sri-Lankan tax residency.',
  },
  {
    sourceFieldKey: 'pep_declaration',
    targetFieldKey: 'pep_details',
    kind: 'visibility',
    reason: 'Additional PEP details are required only when applicant explicitly declares Yes.',
  },
];

export interface DependencyGraphAnalysis {
  cycles: string[];
  hasCycles: boolean;
  adjacency: Map<string, string[]>;
}

/**
 * Detects circular dependencies across the directed field graph using DFS coloring.
 */
export function analyzeDependencyGraph(
  edges: readonly QuestionDependencyEdge[] = QUESTION_DEPENDENCY_EDGES,
): DependencyGraphAnalysis {
  const adjacency = new Map<string, string[]>();
  const nodes = new Set<string>();

  for (const edge of edges) {
    nodes.add(edge.sourceFieldKey);
    nodes.add(edge.targetFieldKey);
    const list = adjacency.get(edge.sourceFieldKey) ?? [];
    if (!list.includes(edge.targetFieldKey)) {
      list.push(edge.targetFieldKey);
      adjacency.set(edge.sourceFieldKey, list);
    }
  }

  // 0 = unvisited, 1 = visiting, 2 = visited
  const color = new Map<string, 0 | 1 | 2>();
  const stack: string[] = [];
  const cycles: string[] = [];

  const dfs = (node: string) => {
    color.set(node, 1);
    stack.push(node);
    const neighbors = adjacency.get(node) ?? [];
    for (const next of neighbors) {
      const state = color.get(next) ?? 0;
      if (state === 1) {
        const idx = stack.indexOf(next);
        cycles.push([...stack.slice(idx), next].join(' -> '));
      } else if (state === 0) {
        dfs(next);
      }
    }
    stack.pop();
    color.set(node, 2);
  };

  for (const node of nodes) {
    if ((color.get(node) ?? 0) === 0) {
      dfs(node);
    }
  }

  return {
    cycles,
    hasCycles: cycles.length > 0,
    adjacency,
  };
}

/**
 * Returns all downstream field keys transitively affected by updating `changedFieldKey`.
 */
export function getDownstreamAffectedFields(
  changedFieldKey: string,
  edges: readonly QuestionDependencyEdge[] = QUESTION_DEPENDENCY_EDGES,
): string[] {
  const affected = new Set<string>();
  const queue = [changedFieldKey];
  while (queue.length > 0) {
    const current = queue.shift()!;
    for (const edge of edges) {
      if (edge.sourceFieldKey === current && !affected.has(edge.targetFieldKey)) {
        affected.add(edge.targetFieldKey);
        queue.push(edge.targetFieldKey);
      }
    }
  }
  return [...affected];
}

/**
 * Returns fields whose previously saved value MUST be cleared/invalidated (not silently kept active)
 * when `changedFieldKey` changes.
 */
export function getInvalidatedFieldsOnChange(
  changedFieldKey: string,
  newValue: unknown,
  edges: readonly QuestionDependencyEdge[] = QUESTION_DEPENDENCY_EDGES,
): string[] {
  const invalidated = new Set<string>();
  if (changedFieldKey === 'bank_name') {
    invalidated.add('bank_branch');
  }
  if (
    changedFieldKey === 'correspondence_same_as_residential' &&
    (newValue === true || newValue === 'same')
  ) {
    invalidated.add('correspondence_address_line1');
    invalidated.add('correspondence_city');
    invalidated.add('correspondence_postal_code');
  }
  for (const edge of edges) {
    if (edge.sourceFieldKey === changedFieldKey && edge.kind === 'invalidation') {
      invalidated.add(edge.targetFieldKey);
    }
  }
  return [...invalidated];
}

const FIELD_CATEGORY_MAP: Readonly<Record<string, FieldCategory>> = {
  full_legal_name: 'personal',
  name_with_initials: 'personal',
  surname: 'personal',
  nic_number: 'personal',
  date_of_birth: 'personal',
  email_address: 'contact',
  verified_phone_number: 'contact',
  residential_address_line1: 'residential_address',
  residential_city: 'residential_address',
  residential_postal_code: 'residential_address',
  correspondence_same_as_residential: 'correspondence_address',
  correspondence_address_line1: 'correspondence_address',
  correspondence_city: 'correspondence_address',
  correspondence_postal_code: 'correspondence_address',
  bank_name: 'bank',
  bank_branch: 'bank',
  account_holder_name: 'bank',
  dividend_bank_account: 'bank',
  bank_account_type: 'bank',
  employment_status: 'employment',
  employer_name: 'employment',
  occupation: 'employment',
  business_name: 'employment',
  source_of_funds: 'financial',
  income_range: 'financial',
  investment_objectives: 'financial',
  tin_number: 'tax_tin',
  tax_residency_outside_sl: 'tax_tin',
  foreign_tax_jurisdiction: 'tax_tin',
  pep_declaration: 'compliance',
  pep_details: 'compliance',
  fatca_declaration: 'compliance',
  cds_terms_consent: 'consent',
};

export function getAffectedCategoriesForFields(fieldKeys: readonly string[]): FieldCategory[] {
  const categories = new Set<FieldCategory>();
  for (const key of fieldKeys) {
    const cat = FIELD_CATEGORY_MAP[key];
    if (cat) categories.add(cat);
  }
  return [...categories];
}

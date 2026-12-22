import type { FieldCategory } from '../../src/lib/onboarding/field-registry';
import { VALIDATION_RULE_REGISTRY } from './validation-rule-registry';

export interface DependencyGraphReport {
  fieldToRuleIds: Record<string, string[]>;
  documentToRuleIds: Record<string, string[]>;
  categoryToRuleIds: Record<string, string[]>;
  ruleCycles: string[];
}

/**
 * Builds deterministic reverse indexes linking fields, documents, and categories to rules,
 * plus cycle detection over rule-to-rule dependencies.
 */
export function buildValidationDependencyGraph(): DependencyGraphReport {
  const fieldToRuleIds: Record<string, string[]> = {};
  const documentToRuleIds: Record<string, string[]> = {};
  const categoryToRuleIds: Record<string, string[]> = {};
  const adjacency = new Map<string, string[]>();

  for (const rule of VALIDATION_RULE_REGISTRY) {
    adjacency.set(rule.ruleId, rule.dependsOnRuleIds);

    const catList = (categoryToRuleIds[rule.categoryKey] ??= []);
    catList.push(rule.ruleId);

    for (const f of new Set([...rule.targetFieldKeys, ...rule.dependsOnFieldKeys])) {
      const list = (fieldToRuleIds[f] ??= []);
      if (!list.includes(rule.ruleId)) list.push(rule.ruleId);
    }

    for (const docType of rule.requiredDocumentTypes) {
      const list = (documentToRuleIds[docType] ??= []);
      if (!list.includes(rule.ruleId)) list.push(rule.ruleId);
    }
  }

  // Detect cycles via DFS
  const visiting = new Set<string>();
  const visited = new Set<string>();
  const cycles: string[] = [];

  function dfs(node: string, stack: string[]): void {
    if (visiting.has(node)) {
      const idx = stack.indexOf(node);
      cycles.push([...stack.slice(idx), node].join(' -> '));
      return;
    }
    if (visited.has(node)) return;
    visiting.add(node);
    stack.push(node);
    for (const next of adjacency.get(node) ?? []) {
      dfs(next, stack);
    }
    stack.pop();
    visiting.delete(node);
    visited.add(node);
  }

  for (const ruleId of adjacency.keys()) {
    dfs(ruleId, []);
  }

  return { fieldToRuleIds, documentToRuleIds, categoryToRuleIds, ruleCycles: cycles };
}

export function resolveImpactedRuleIds(params: {
  changedFieldKeys?: readonly string[];
  changedDocumentTypes?: readonly string[];
  categoryKey?: FieldCategory | null;
}): string[] {
  const graph = buildValidationDependencyGraph();
  const impacted = new Set<string>();

  for (const fieldKey of params.changedFieldKeys ?? []) {
    for (const rid of graph.fieldToRuleIds[fieldKey] ?? []) impacted.add(rid);
  }
  for (const docType of params.changedDocumentTypes ?? []) {
    for (const rid of graph.documentToRuleIds[docType] ?? []) impacted.add(rid);
  }
  if (params.categoryKey) {
    for (const rid of graph.categoryToRuleIds[params.categoryKey] ?? []) impacted.add(rid);
  }

  // Always include confirmation integrity when fields/categories change
  if (impacted.size > 0) {
    impacted.add('VAL_CONFIRM_INTEGRITY');
  }

  // Propagate downstream rule dependents
  let changed = true;
  while (changed) {
    changed = false;
    for (const rule of VALIDATION_RULE_REGISTRY) {
      if (impacted.has(rule.ruleId)) continue;
      if (rule.dependsOnRuleIds.some((dep) => impacted.has(dep))) {
        impacted.add(rule.ruleId);
        changed = true;
      }
    }
  }

  return [...impacted];
}

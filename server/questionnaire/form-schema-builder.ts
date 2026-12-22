import { QUESTIONNAIRE_GROUP_META } from './question-catalog';
import type { QuestionnaireGroup, QuestionnaireQuestion } from './types';

/**
 * Groups active questions into compact 3–6 field sections where practical,
 * while isolating complex compliance/consent declarations individually so
 * legally binding wording is never split or buried.
 */
export function buildQuestionnaireGroups(
  questions: readonly QuestionnaireQuestion[],
  maxGroupSize = 6,
): QuestionnaireGroup[] {
  const buckets = new Map<string, QuestionnaireQuestion[]>();
  const orderedKeys: string[] = [];

  for (const q of questions) {
    if (q.applicabilityState === 'not_applicable') continue;
    const key = q.groupKey;
    if (!buckets.has(key)) {
      buckets.set(key, []);
      orderedKeys.push(key);
    }
    buckets.get(key)!.push(q);
  }

  const groups: QuestionnaireGroup[] = [];

  for (const key of orderedKeys) {
    const items = buckets.get(key)!;
    const meta = QUESTIONNAIRE_GROUP_META[key] ?? {
      title: items[0].label,
      description: items[0].description,
      isComplexDeclaration: items[0].isComplianceQuestion,
    };

    if (meta.isComplexDeclaration || items.length <= maxGroupSize) {
      groups.push({
        groupKey: key,
        categoryKey: items[0].categoryKey,
        title: meta.title,
        description: meta.description,
        questionIds: items.map((i) => i.questionId),
        isComplexDeclaration: meta.isComplexDeclaration,
      });
      continue;
    }

    // Split larger non-compliance groups into manageable chunks
    for (let i = 0; i < items.length; i += maxGroupSize) {
      const slice = items.slice(i, i + maxGroupSize);
      const partIdx = Math.floor(i / maxGroupSize) + 1;
      groups.push({
        groupKey: `${key}_part_${partIdx}`,
        categoryKey: slice[0].categoryKey,
        title: meta.title,
        description: meta.description,
        questionIds: slice.map((s) => s.questionId),
        isComplexDeclaration: false,
      });
    }
  }

  return groups;
}

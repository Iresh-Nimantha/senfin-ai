import type { ConflictHistoryEntry } from './types';

export type { ConflictHistoryEntry };

export interface ConflictRecordAndValue {
  conflictId: string;
  fieldKey: string;
  resolvedValue: string | null;
}

import { isActiveCorrectionStatus, isItemApplicantSatisfied } from './correction-lifecycle';
import {
  listCorrectionRequestsForApp,
  saveCorrectionRequest,
} from './correction-repository';
import type {
  CorrectionItemRecord,
  CorrectionLifecycleState,
  CorrectionRequestRecord,
  CorrectionWorkingRevisionRecord,
} from './types';

export function listCorrectionItemsForApp(
  applicationId: string,
  ownerUserId: string,
  onlyActive = true,
): CorrectionItemRecord[] {
  const reqs = listCorrectionRequestsForApp(applicationId, ownerUserId);
  const filtered = onlyActive
    ? reqs.filter((r) => isActiveCorrectionStatus(r.requestStatus))
    : reqs;
  return filtered.flatMap((r) => r.correctionItems);
}

/**
 * Resolves the prioritized correction task order deterministically:
 * blocking -> replacement docs -> conflicts/field updates -> missing info -> clarifications -> reconfirmations.
 */
export function prioritizeCorrectionItems(items: readonly CorrectionItemRecord[]): CorrectionItemRecord[] {
  const weight: Record<CorrectionItemRecord['itemType'], number> = {
    document_replacement: 1,
    field_update: 2,
    tax_information_update: 3,
    compliance_follow_up: 3,
    missing_information: 4,
    additional_document: 5,
    clarification: 6,
    confirmation_required: 7,
  };
  return [...items].sort((a, b) => {
    const aDone = isItemApplicantSatisfied(a) ? 1 : 0;
    const bDone = isItemApplicantSatisfied(b) ? 1 : 0;
    if (aDone !== bDone) return aDone - bDone;
    return (weight[a.itemType] ?? 9) - (weight[b.itemType] ?? 9);
  });
}

export function updateCorrectionItemStatus(params: {
  applicationId: string;
  ownerUserId: string;
  correctionItemId: string;
  nextStatus: CorrectionLifecycleState;
  nowIso?: string;
}): CorrectionItemRecord | null {
  const reqs = listCorrectionRequestsForApp(params.applicationId, params.ownerUserId);
  const now = params.nowIso ?? new Date().toISOString();

  for (const req of reqs) {
    const idx = req.correctionItems.findIndex((i) => i.correctionItemId === params.correctionItemId);
    if (idx < 0) continue;
    const updatedItem: CorrectionItemRecord = {
      ...req.correctionItems[idx],
      itemStatus: params.nextStatus,
      updatedAt: now,
    };
    const nextItems = [...req.correctionItems];
    nextItems[idx] = updatedItem;

    // Derive parent request status cleanly without auto-resolving staff acceptance
    let nextReqStatus: CorrectionLifecycleState = req.requestStatus;
    const activeItems = nextItems.filter((i) => i.itemStatus !== 'cancelled');
    if (activeItems.some((i) => i.itemStatus === 'processing')) {
      nextReqStatus = 'processing';
    } else if (activeItems.some((i) => i.itemStatus === 'requires_review')) {
      nextReqStatus = 'requires_review';
    } else if (activeItems.length > 0 && activeItems.every((i) => isItemApplicantSatisfied(i))) {
      nextReqStatus = 'ready_for_resubmission';
    } else if (activeItems.some((i) => i.itemStatus === 'in_progress')) {
      nextReqStatus = 'in_progress';
    }

    const updatedReq: CorrectionRequestRecord = {
      ...req,
      correctionItems: nextItems,
      requestStatus: nextReqStatus,
      updatedAt: now,
    };
    saveCorrectionRequest(updatedReq);
    return updatedItem;
  }
  return null;
}

export function evaluateItemApplicantCompletion(params: {
  item: CorrectionItemRecord;
  workingRevision: CorrectionWorkingRevisionRecord | null;
  originalFieldValues: Record<string, string | boolean | null | undefined>;
}): boolean {
  const rev = params.workingRevision;
  if (!rev) return false;

  switch (params.item.itemType) {
    case 'field_update':
    case 'missing_information':
    case 'tax_information_update':
    case 'compliance_follow_up': {
      const fieldsHandled = params.item.affectedFieldKeys.every((fk) => {
        const proposed = rev.proposedFieldValues[fk];
        return proposed !== undefined && proposed !== null && String(proposed).trim().length > 0;
      });
      const catReconfirmed = Boolean(rev.reconfirmedCategories[params.item.categoryKey]);
      return fieldsHandled && catReconfirmed;
    }
    case 'document_replacement': {
      return params.item.affectedDocumentTypes.every((dt) => {
        const versions = rev.replacementDocuments[dt] ?? [];
        return versions.some((v) => v.isActive && v.processingStatus === 'completed');
      });
    }
    case 'additional_document': {
      return params.item.affectedDocumentTypes.every((dt) => {
        const versions = rev.replacementDocuments[dt] ?? [];
        return versions.some((v) => v.isActive && v.processingStatus !== 'failed');
      });
    }
    case 'clarification': {
      return rev.clarifications.some((c) => c.correctionItemId === params.item.correctionItemId);
    }
    case 'confirmation_required': {
      return Boolean(rev.reconfirmedCategories[params.item.categoryKey]);
    }
  }
}

# Message Authorization Policy — Phase 16

## Applicant Rules (`server/communication/message-authorization.ts`)
- **Read (`authorizeApplicantMessageRead`)**: Requires authenticated user matching `applicationOwnerUserId` and matching `targetApplicationId` / `messageApplicationId`.
- **Send (`authorizeApplicantMessageSend`)**: Blocks sender impersonation (`claimedSenderKind !== 'applicant'`), blocks arbitrary staff recipient targeting (`claimedRecipientStaffId`), and blocks formal correction/decision message types.
- **Explicit Send Gate**: `sendApplicantBrokerMessage` requires `explicitUserSendAction: true` (`EXPLICIT_SEND_REQUIRED`).

## Staff Rules (`authorizeStaffMessageSend`)
Reconciles Admin Dashboard RBAC primitives:
- Active staff account (`isActiveStaff`)
- Assurance level (`authenticatedSessionAal === 'aal2'` when required)
- Messaging permission (`hasSendPermission`)
- Broker company scope (`brokerCompanyId === applicationBrokerCompanyId`)
- Branch scope (`brokerBranchId === applicationBrokerBranchId` when scoped)
- Assignment scope (`assignedAdviserId === staffUserId` when required)

## Read Receipt Locking (`authorizeMessageReadReceipt`)
- Applicants cannot mutate staff read receipts on their own outbound messages (`APPLICANT_READ_RECEIPT_LOCKED`).
- Staff receipt tracking applies only to inbound applicant messages.

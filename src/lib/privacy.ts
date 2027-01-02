export const scopes = {
  detail: 'A draft detail',
  draft: 'Unsubmitted preparation draft',
  memory: 'AI memory',
  personalization: 'Saved personalization',
  history: 'Personal chat history',
  document: 'Uploaded document',
  eligible: 'All eligible information',
  account: 'Account',
};
export type Scope = keyof typeof scopes;
export function privacyIntent(text: string): Scope | undefined {
  if (/^show (?:me )?what you know about me/i.test(text)) return 'detail';
  if (!/^(?:(?:please|can you|i want to) )*(delete|clear|forget|erase|remove|purge)\b/i.test(text))
    return;
  if (/\b(?:my |the )?(?:senfin )?account[.!?]*$/i.test(text) && !/bank|dividend|cds/i.test(text)) return 'account';
  if (/all (?:my |eligible |personal )*(?:data|info|information)|everything/i.test(text))
    return 'eligible';
  if (/memory|memories/i.test(text)) return 'memory';
  if (/personali[sz]ation|preferences/i.test(text)) return 'personalization';
  if (/conversation|history|chat/i.test(text)) return 'history';
  if (/document|upload|file/i.test(text)) return 'document';
  if (/draft|application|cds form/i.test(text)) return 'draft';
  return 'detail';
}
export const phraseFor = (scope: Scope) =>
  scope === 'account' ? 'CONFIRM DELETE MY ACCOUNT' : 'CONFIRM DELETE MY INFO';

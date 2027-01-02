import directory from './lankapay-directory.json';

export const bankDirectorySource = directory.source;
export const bankDirectoryLabel = 'LankaPay directory · ' + directory.version;

function normalize(value: string) {
  return value.normalize('NFKC').toLowerCase().replace(/[^\p{L}\p{N}]+/gu, ' ').trim();
}

function bankKey(value: string) {
  return normalize(value).replace(/\s+(?:plc|ltd|limited)$/i, '');
}

const bankAliases: Record<string, string> = {
  boc: '7010',
  hnb: '7083',
  combank: '7056',
};

export function lookupBankRouting(bankName: string, branchName = '') {
  const key = bankKey(bankName);
  if (!key) return null;
  const banks = directory.banks.filter(([code, name]) =>
    code === key || code === bankAliases[key] || bankKey(name) === key);
  if (banks.length !== 1) return null;
  const [bankCode, officialBank] = banks[0];
  const branchKey = normalize(branchName).replace(/\s+branch$/, '');
  const matches = directory.branches.filter(([bank, code, name]) =>
    bank === bankCode && branchKey &&
    (code === branchKey || normalize(name).replace(/\s+branch$/, '') === branchKey));
  const branch = new Set(matches.map(row => row[1])).size === 1 ? matches[0] : undefined;
  return { bankCode, bankName: officialBank, branchCode: branch?.[1], branchName: branch?.[2] };
}

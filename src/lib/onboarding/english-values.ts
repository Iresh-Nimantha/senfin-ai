// Phonetic spelling suggestions for proper names. Applicants must check the
// spelling against their documents before confirming it.
const vowels: Record<string, string> = {
  'අ':'a', 'ආ':'a', 'ඇ':'ae', 'ඈ':'ae', 'ඉ':'i', 'ඊ':'i', 'උ':'u', 'ඌ':'u', 'ඍ':'ri',
  'එ':'e', 'ඒ':'e', 'ඓ':'ai', 'ඔ':'o', 'ඕ':'o', 'ඖ':'au',
  'அ':'a', 'ஆ':'a', 'இ':'i', 'ஈ':'i', 'உ':'u', 'ஊ':'u', 'எ':'e', 'ஏ':'e', 'ஐ':'ai', 'ஒ':'o', 'ஓ':'o', 'ஔ':'au',
};
const consonants: Record<string, string> = {
  'ක':'k', 'ඛ':'kh', 'ග':'g', 'ඝ':'gh', 'ඞ':'ng', 'ච':'ch', 'ඡ':'ch', 'ජ':'j', 'ඣ':'jh', 'ඤ':'gn',
  'ට':'t', 'ඨ':'th', 'ඩ':'d', 'ඪ':'dh', 'ණ':'n', 'ත':'th', 'ථ':'th', 'ද':'d', 'ධ':'dh', 'න':'n',
  'ප':'p', 'ඵ':'ph', 'බ':'b', 'භ':'bh', 'ම':'m', 'ය':'y', 'ර':'r', 'ල':'l', 'ව':'v', 'ශ':'sh', 'ෂ':'sh', 'ස':'s', 'හ':'h', 'ළ':'l', 'ෆ':'f',
  'க':'k', 'ங':'ng', 'ச':'s', 'ஞ':'gn', 'ட':'t', 'ண':'n', 'த':'th', 'ந':'n', 'ப':'p', 'ம':'m',
  'ய':'y', 'ர':'r', 'ல':'l', 'வ':'v', 'ழ':'zh', 'ள':'l', 'ற':'r', 'ன':'n', 'ஜ':'j', 'ஷ':'sh', 'ஸ':'s', 'ஹ':'h',
};
const signs: Record<string, string> = {
  'ා':'a', 'ැ':'ae', 'ෑ':'ae', 'ි':'i', 'ී':'i', 'ු':'u', '෕':'u', 'ූ':'u', 'ෘ':'ri',
  'ෙ':'e', 'ේ':'e', 'ෛ':'ai', 'ො':'o', 'ෝ':'o', 'ෞ':'au', '්':'',
  'ா':'a', 'ி':'i', 'ீ':'i', 'ு':'u', 'ூ':'u', 'ெ':'e', 'ே':'e', 'ை':'ai', 'ொ':'o', 'ோ':'o', 'ௌ':'au', '்':'',
};

export function hasSriLankanScript(value: string) {
  return /[\u0D80-\u0DFF\u0B80-\u0BFF]/u.test(value);
}

export function suggestRomanSpelling(value: string): string | undefined {
  if (!hasSriLankanScript(value)) return;
  const chars = Array.from(value.normalize('NFC'));
  let result = '';
  for (let i = 0; i < chars.length; i++) {
    const ch = chars[i];
    if (consonants[ch] !== undefined) {
      result += consonants[ch];
      if (Object.hasOwn(signs, chars[i + 1] ?? '')) result += signs[chars[++i]];
      else result += 'a';
    } else if (vowels[ch] !== undefined) result += vowels[ch];
    else if (ch === 'ං' || ch === 'ஂ') result += 'm';
    else if (ch === '\u200d' || ch === '\u200c') continue;
    else if (/^[\x20-\x7e]$/.test(ch)) result += ch;
    else return;
  }
  return result.trim().replace(/(^|\s)([a-z])/g, (_, space: string, letter: string) => space + letter.toUpperCase());
}

export function isProperNameField(key: string) {
  return /^(?:full_legal_name|name_with_initials|surname|first_name|middle_names|initials|names_denoted_by_initials|residential_city|correspondence_city|employer_location|employer_name|business_name|account_holder_name|company_name|bank_name|bank_branch)$/.test(key);
}

export const aiEnglishTextFields = new Set([
  'occupation', 'designation', 'employer_address', 'residential_address_line1',
  'correspondence_address_line1', 'source_of_funds', 'investment_objective',
  'investment_strategy', 'business_products_services', 'connected_business_activities',
]);

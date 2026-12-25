// These labels identify printed values. Keep marketing copy and transaction rows out of the draft.
const transactionHeading =
  /^\s*(?:transactions?(?:\s+history|\s+details|\s+date)?\b|date\s+(?:value\s+date\s+)?(?:description|particulars)\b|opening\s+balance\b|running\s+balance\b|\d{4}[-/]\d{2}[-/]\d{2}\s+(?=[^:\n]))/imu;

export function bankHeader(text: string, page = 1) {
  const header = text.split(transactionHeading, 1)[0];
  // Continuation pages may start directly with transaction rows.
  return page === 1 ? header : header.split(/\r?\n/).filter(line =>
    /^\s*[\p{L}\p{M} /.#_()-]{2,64}\s*[:=]/u.test(line)
  ).join('\n');
}

export interface ObservedValue {
  key: string;
  original: string;
  value: string;
}

export function recognizedLabels(type: string, header: string): ObservedValue[] {
  const observed: ObservedValue[] = [];
  function capture(key: string, label: RegExp, transform: (s: string) => string = (s) => s) {
    const original = label.exec(header)?.[1]?.trim();
    if (!original || original.length > 160) return;
    const value = transform(original);
    if (value) observed.push({ key, original, value });
  }
  function date(value: string) {
    const parts = value.split(/[-./]/);
    if (parts[2]?.length === 4) parts.reverse();
    if (parts.length !== 3 || parts[0].length !== 4) return '';
    const iso = parts.map((part) => part.padStart(2, '0')).join('-');
    return Number.isFinite(Date.parse(iso)) && new Date(iso).toISOString().slice(0, 10) === iso
      ? iso
      : '';
  }
  if (type === 'company_registration') {
    capture('company_name', /^[ 	]*(?:name of (?:the )?company|company name)[ 	]*:[ 	]*([^\r\n]+)/im);
    capture('company_registration_number', /^[ 	]*(?:company )?registration (?:no\.?|number)[ 	]*:[ 	]*([A-Z0-9 -]+)/im);
    capture('incorporation_date', /^[ 	]*(?:date of incorporation|incorporation date)[ 	]*:[ 	]*([0-9./-]+)/im, date);
    capture('incorporation_place', /^[ 	]*(?:place of incorporation|incorporation place)[ 	]*:[ 	]*([^\r\n]+)/im);
  }
  if (type === 'passport_bio') {
    capture('surname', /^[ 	]*surname[ 	]*:[ 	]*([A-Z][A-Z .'-]+)/im);
    capture('names_denoted_by_initials', /^[ 	]*given names?[ 	]*:[ 	]*([A-Z][A-Z .'-]+)/im);
    capture('nationality', /^[ 	]*nationality[ 	]*:[ 	]*([A-Z][A-Z .'-]+)/im);
    capture('gender', /^[ 	]*(?:sex|gender)[ 	]*:[ 	]*(male|female|m|f)\b/im, value => /^m/i.test(value)?'male':'female');
  }
  if (type === 'nic_front' || type === 'nic_back') {
    capture(
      'legal_name_en',
      /\b[Nn]ame[ \t]*:?[ \t]*(?:\r?\n[ \t]*){0,2}[|:; \t]*([A-Z][A-Z.'’ -]{2,159})[ \t|]*$/m,
    );
    capture('legal_name_en', /^\s*(?:full (?:legal )?name in english|english name)\s*:\s*([^\r\n]+)/imu);
    capture('legal_name_si', /^\s*(?:name in sinhala|sinhala name)\s*:\s*([^\r\n]+)/imu);
    capture('legal_name_ta', /^\s*(?:name in tamil|tamil name)\s*:\s*([^\r\n]+)/imu);
    capture('place_of_birth', /^\s*(?:place of birth|උපන් ස්ථානය|பிறந்த இடம்)\s*:\s*([^\r\n]+)/imu);
    capture('nic_printed_sex', /\b(?:sex|gender)[ \t]*:[^\r\n]*?\b(male|female)[ \t]*$/imu, (value) =>
      value.toLowerCase(),
    );
    capture('nic_printed_occupation', /^\s*(?:occupation|රැකියාව|தொழில்)\s*:\s*([^\r\n]+)/imu);
    capture('nic_issue_date', /^\s*(?:date of issue|issue date)\s*:\s*([0-9./-]+)\s*$/imu, date);
    const address = /^[ \t]*(?:residential |permanent )?address[ \t]*:?[ \t]*(.*)$/im.exec(header);
    if (address) {
      const lines = [address[1], ...header.slice(address.index + address[0].length).trimStart().split(/\r?\n/).slice(0,3)];
      const parts: string[] = [];
      for (const row of lines) {
        const part = row.trim();
        if (!part && !parts.length) continue;
        if (!/^[A-Za-z0-9][A-Za-z0-9 .,'’/()-]{1,89}$/.test(part) ||
            /^(?:date|issued?|place of birth|signature|occupation|sex|gender|name|identity|nic|department|registrar|commissioner|nationality|valid|blood group)\b/i.test(part)) break;
        parts.push(part);
      }
      const value = parts.map(p => p.replace(/,$/, '')).join(', ');
      if (value.length <= 160 && /[A-Za-z]/.test(value) && (parts.length > 1 || /\d/.test(value))) {
        observed.push({ key: 'residential_address_line1', original: parts.join('\n'), value });
        const city = value.replace(/[, ]+\d{5}$/, '').split(',').at(-1)!.trim().replace(/\.$/, '');
        if (value.includes(',') && /^[A-Za-z][A-Za-z .'-]+$/.test(city) && !/\b(?:road|lane|street|rd|mawatha)$/i.test(city))
          observed.push({key: 'residential_city', original: city, value: city});
      }
    }
    if (type === 'nic_back' && !observed.some(f => f.key === 'residential_address_line1')) {
      const block = /\baddress[ \t]*:?[ \t]*([\s\S]{1,300})/i.exec(header)?.[1]
        ?.split(/\b(?:date of issue|place of birth|signature)\b/i, 1)[0];
      const line = block
        ?.split(/\r?\n/)
        .map((row) => row.trim())
        .find(
          (row) => /^[A-Z0-9][A-Z0-9 .,'’/-]+,\s*[A-Z][A-Z .'-]+\.?$/i.test(row) && /[A-Z]/i.test(row),
        );
      if (line) {
        observed.push({ key: 'residential_address_line1', original: line, value: line });
        const town = line.split(',').at(-1)!.trim().replace(/\.$/, '');
        observed.push({ key: 'residential_city', original: town, value: town });
      }
    }
  }
  if (['bank_proof', 'bank_statement', 'bank_passbook', 'bank_confirmation'].includes(type)) {
    capture('account_holder_name', /^[ \t]*(?:account holder(?:['’]s)?(?: name)?|name of account holder|account title|a\/c name)[ \t]*:[ \t]*([A-Za-z][A-Za-z .’'-]{2,120})[ \t]*$/im);
    capture('account_type', /^[ \t]*(?:account type|account category)[ \t]*:[ \t]*([^\r\n]+)/im);
    if (!observed.some(field => field.key === 'account_type')) {
      capture('account_type', /^[ \t]*(savings|current|checking)[ \t]+account(?:[ \t]+(?:statement|history))?[ \t]*$/im,
        value => /^savings$/i.test(value) ? 'Savings' : 'Current');
    }
    // The Bank of Ceylon account history prints a title and recipient above the account rows.
    // Scope the recipient fallback to this statement layout.
    if (/^\s*statement of account\s*$/im.test(header) && /^\s*bank of ceylon\s*$/im.test(header)) {
      capture('bank_name', /^[ \t]*(bank of ceylon)[ \t]*$/im, () => 'Bank of Ceylon');
      const recipientBlock = header.split(/^\s*account\s*(?:no\.?|number)\b/im, 1)[0];
      const recipient =
        /^[ \t]*(?:Mr|Mrs|Miss|Ms|Dr|Rev)\.?[ \t]+([\p{L}][\p{L} .'’\-]{2,120})[ \t]*$/imu
          .exec(recipientBlock)?.[1]
          ?.trim();
      if (recipient && !observed.some(field => field.key === 'account_holder_name'))
        observed.push({ key: 'account_holder_name', original: recipient, value: recipient });
    }
    capture(
      'bank_branch',
      /^[ \t]*branch code[ \t]*\/[ \t]*(?:name)?[ \t]*:[ \t]*([\p{L}][\p{L} .'-]{1,100})$/imu,
    );
    capture('branch_code', /^[ \t]*branch code[ \t]*:[ \t]*(\d{2,8})[ \t]*$/im);
    capture('bank_code', /^[ \t]*bank code[ \t]*:[ \t]*(\d{2,8})[ \t]*$/im);
    capture('account_currency', /^\s*(?:account )?currency\s*[:\-]\s*([a-z]{3})\b/imu, (value) =>
      value.toUpperCase(),
    );
    const addressBlock = /^[ \t]*(?:(?:mailing|correspondence|postal|customer|account holder)[ \t]+)?address[ \t]*:[ \t]*([^\r\n]*)(?:\r?\n([\s\S]*))?/im.exec(header);
    if (addressBlock) {
      const continuation = (addressBlock[2] ?? '').split(/\r?\n/).slice(0, 3);
      const lines = [addressBlock[1].trim()];
      for (const raw of continuation) {
        const line = raw.trim();
        if (!line || /[:]|^(?:account|a\/c|branch|currency|date|balance|transactions?|statement)\b/i.test(line)) break;
        if (line.length > 90 || !/^[\p{L}\p{M}\p{N} .,'’/()\-]+$/u.test(line)) break;
        lines.push(line);
      }
      const original = lines.filter(Boolean).join('\n');
      const value = lines.filter(Boolean).map(line => line.replace(/,\s*$/, '')).join(', ');
      if (value.length <= 160 && /[\p{L}]/u.test(value)) {
        observed.push({ key: 'bank_mailing_address', original, value });
      }
    }
    capture(
      'additional_account_holder',
      /^\s*(?:joint|second|additional) account holder(?: name)?\s*:\s*([^\r\n]+)/imu,
    );
    capture(
      'account_ownership',
      /^\s*(?:ownership|account ownership)\s*:\s*(joint|individual|single)\b/imu,
    );
    capture(
      'bank_swift',
      /^\s*(?:swift(?:\/bic)?|bic)(?: code)?\s*:\s*([a-z]{6}[a-z0-9]{2}(?:[a-z0-9]{3})?)\b/imu,
      (value) => value.toUpperCase(),
    );
    capture('statement_start_date', /^\s*statement start date\s*:\s*([0-9./-]+)\s*$/imu, date);
    capture('statement_end_date', /^\s*statement end date\s*:\s*([0-9./-]+)\s*$/imu, date);
  }
  return observed;
}

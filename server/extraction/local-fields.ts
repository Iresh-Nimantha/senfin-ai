import { resolveFieldSpecsForDocument, type StructuredTextExtractionOutput } from './schemas/document-schemas';

const MONTH_NAME_RE = '(?:jan(?:uary)?|feb(?:ruary)?|mar(?:ch)?|apr(?:il)?|may|jun(?:e)?|jul(?:y)?|aug(?:ust)?|sep(?:t(?:ember)?)?|oct(?:ober)?|nov(?:ember)?|dec(?:ember)?)';
const DATE_VALUE_RE = `(\\d{4}[\\/\\-.]\\d{1,2}[\\/\\-.]\\d{1,2}|\\d{1,2}[\\/\\-.]\\d{1,2}[\\/\\-.]\\d{2,4}|\\d{1,2}(?:st|nd|rd|th)?[\\s\\-\\/]+${MONTH_NAME_RE}[\\s\\-\\/,]+\\d{2,4}|${MONTH_NAME_RE}[\\s\\-\\/]+\\d{1,2}(?:st|nd|rd|th)?,?\\s+\\d{4}|\\d{4}[\\s\\-\\/]+${MONTH_NAME_RE}[\\s\\-\\/]+\\d{1,2})`;

const SRI_LANKAN_BANKS: Array<{ pattern: RegExp; canonical: string }> = [
  { pattern: /\bcommercial\s+bank(?:\s+of\s+ceylon(?:\s+plc)?)?\b|\bCOMB\b/i, canonical: 'Commercial Bank of Ceylon' },
  { pattern: /(?<!commercial\s+)\bbank\s+of\s+ceylon\b|\bBOC\b/i, canonical: 'Bank of Ceylon' },
  { pattern: /\bsampath\s+bank(?:\s+plc)?\b/i, canonical: 'Sampath Bank' },
  { pattern: /\bhatton\s+national\s+bank(?:\s+plc)?\b|\bHNB\b/i, canonical: 'Hatton National Bank' },
  { pattern: /\bpeople['’]?s?\s+bank\b/i, canonical: "People's Bank" },
  { pattern: /\bnational\s+savings\s+bank\b|\bNSB\b/i, canonical: 'National Savings Bank' },
  { pattern: /\bnational\s+development\s+bank(?:\s+plc)?\b|\bNDB(?:\s+bank)?\b/i, canonical: 'National Development Bank' },
  { pattern: /\bseylan\s+bank(?:\s+plc)?\b/i, canonical: 'Seylan Bank' },
  { pattern: /\bdfcc\s+bank(?:\s+plc)?\b/i, canonical: 'DFCC Bank' },
  { pattern: /\bnations\s+trust\s+bank(?:\s+plc)?\b|\bNTB\b/i, canonical: 'Nations Trust Bank' },
  { pattern: /\bpan\s+asia\s+bank(?:ing\s+corporation)?(?:\s+plc)?\b|\bPABC\b/i, canonical: 'Pan Asia Bank' },
  { pattern: /\bunion\s+bank(?:\s+of\s+colombo(?:\s+plc)?)?\b/i, canonical: 'Union Bank of Colombo' },
  { pattern: /\bcargills\s+bank(?:\s+plc)?\b/i, canonical: 'Cargills Bank' },
  { pattern: /\bamana\s+bank(?:\s+plc)?\b/i, canonical: 'Amana Bank' },
  { pattern: /\bstandard\s+chartered(?:\s+bank)?\b/i, canonical: 'Standard Chartered Bank' },
  { pattern: /\bhongkong\s+and\s+shanghai\s+banking\b|\bHSBC\b/i, canonical: 'HSBC' },
  { pattern: /\bhabib\s+bank\b/i, canonical: 'Habib Bank' },
  { pattern: /\bmcb\s+bank\b/i, canonical: 'MCB Bank' },
  { pattern: /\bindian\s+bank\b/i, canonical: 'Indian Bank' },
  { pattern: /\bcitibank\b/i, canonical: 'Citibank' },
  { pattern: /\bsanasa\s+development\s+bank\b|\bSDB\s+bank\b/i, canonical: 'SDB Bank' },
];

const UTILITY_ISSUERS: Array<{ pattern: RegExp; canonical: string }> = [
  { pattern: /\bceylon\s+electricity\s+board\b|\bCEB\b/i, canonical: 'Ceylon Electricity Board' },
  { pattern: /\blanka\s+electricity\s+company\b|\bLECO\b/i, canonical: 'Lanka Electricity Company' },
  { pattern: /\bnational\s+water\s+supply(?:\s*(?:&|and)\s*drainage\s+board)?\b|\bNWSDB\b/i, canonical: 'National Water Supply & Drainage Board' },
  { pattern: /\bsri\s+lanka\s+telecom\b|\bSLT[\s\-]?Mobitel\b|\bSLT\b/i, canonical: 'Sri Lanka Telecom' },
  { pattern: /\bdialog\s+axiata\b|\bdialog\s+(?:broadband|television|bill|statement)\b/i, canonical: 'Dialog Axiata' },
  { pattern: /\bmobitel\b/i, canonical: 'Mobitel' },
  { pattern: /\bhutch(?:ison)?\b/i, canonical: 'Hutch' },
  { pattern: /\bairtel\b/i, canonical: 'Airtel' },
  { pattern: /\binland\s+revenue\s+department\b|\bIRD\b/i, canonical: 'Inland Revenue Department' },
  { pattern: /\bmunicipal\s+council\b|\burban\s+council\b|\bpradeshiya\s+sabha\b/i, canonical: 'Local Council' },
];

function findLineValue(lines: string[], labelRegex: RegExp): { value: string; line: string } | null {
  for (const line of lines) {
    const match = line.match(labelRegex);
    if (match && match[1]) {
      const val = match[1].trim().replace(/^[:\-\s|]+|[|\s]+$/g, '').trim();
      if (val.length > 0 && val.length <= 200) {
        return { value: val, line };
      }
    }
  }
  return null;
}

function extractMultilineAddress(
  allLines: Array<{ pageNumber: number; line: string }>,
  labelRegex: RegExp,
  rejectLine?: RegExp,
): { value: string; line: string; pageNumber: number } | null {
  const stopRegex = /^(?:date|issued?|issue\s+date|place\s+of\s+birth|signature|occupation|sex|gender|name|full\s+name|identity|nic|national\s+id|department|registrar|commissioner|nationality|valid|blood\s+group|account|a\/c|branch|bank|currency|balance|statement|transactions?|billing|due\s+date|total|amount|tariff|tin|phone|tel|mobile|email|fax|web|http|mr|mrs|ms)\b/i;

  for (let i = 0; i < allLines.length; i++) {
    const row = allLines[i];
    if (rejectLine && rejectLine.test(row.line)) continue;
    const match = row.line.match(labelRegex);
    if (!match) continue;
    const first = (match[1] ?? '').trim().replace(/^[:\-\s]+/, '').trim();
    const parts: string[] = [];
    if (first && first.length <= 120) parts.push(first);
    for (let j = i + 1; j < Math.min(allLines.length, i + 4); j++) {
      const next = allLines[j];
      if (next.pageNumber !== row.pageNumber) break;
      const cleaned = next.line.trim();
      if (!cleaned || cleaned.length > 95) break;
      if (stopRegex.test(cleaned)) break;
      if (/^[A-Za-z\s/().-]+:\s*\S+/.test(cleaned)) break;
      if (!/[\p{L}\p{N}]/u.test(cleaned)) break;
      parts.push(cleaned);
    }
    const joined = parts.map((p) => p.replace(/,\s*$/, '')).filter(Boolean).join(', ');
    if (joined.length >= 5 && joined.length <= 240 && /[\p{L}]/u.test(joined)) {
      return { value: joined, line: parts.join('\n'), pageNumber: row.pageNumber };
    }
  }
  return null;
}

function parseMrzDate(yymmdd: string, isExpiry = false): string | null {
  if (!/^\d{6}$/.test(yymmdd)) return null;
  const yy = Number(yymmdd.slice(0, 2));
  const mm = Number(yymmdd.slice(2, 4));
  const dd = Number(yymmdd.slice(4, 6));
  const nowYy = new Date().getUTCFullYear() % 100;
  const year = isExpiry
    ? (yy <= nowYy + 25 ? 2000 + yy : 1900 + yy)
    : (yy > nowYy ? 1900 + yy : 2000 + yy);
  if (mm < 1 || mm > 12 || dd < 1 || dd > 31) return null;
  return `${year}-${String(mm).padStart(2, '0')}-${String(dd).padStart(2, '0')}`;
}

function parsePassportMrz(lines: string[]): Record<string, { value: string; line: string }> {
  const result: Record<string, { value: string; line: string }> = {};
  const cleaned = lines.map((l) => l.replace(/\s+/g, '').toUpperCase());
  for (let i = 0; i < cleaned.length - 1; i++) {
    const l1 = cleaned[i];
    const l2 = cleaned[i + 1];
    if (/^P<[A-Z]{3}[A-Z0-9<]{20,}/.test(l1) && /^[A-Z0-9<]{9}[0-9<][A-Z]{3}\d{6}[0-9<][MFX<]\d{6}/.test(l2)) {
      const namesPart = l1.slice(5);
      const [rawSurname, rawGiven = ''] = namesPart.split('<<');
      const surname = rawSurname.replace(/<+/g, ' ').trim();
      const given = rawGiven.replace(/<+/g, ' ').trim();
      if (surname) result.surname = { value: surname, line: lines[i] };
      if (given) result.givenNames = { value: given, line: lines[i] };
      if (surname && given) result.fullLegalName = { value: `${given} ${surname}`, line: lines[i] };
      const passportNo = l2.slice(0, 9).replace(/</g, '').trim();
      if (passportNo.length >= 6) result.passportNumber = { value: passportNo, line: lines[i + 1] };
      const nationality = l2.slice(10, 13).replace(/</g, '');
      if (nationality === 'LKA') result.nationality = { value: 'Sri Lankan', line: lines[i + 1] };
      else if (/^[A-Z]{3}$/.test(nationality)) result.nationality = { value: nationality, line: lines[i + 1] };
      const dob = parseMrzDate(l2.slice(13, 19), false);
      if (dob) result.dateOfBirth = { value: dob, line: lines[i + 1] };
      const sex = l2[20];
      if (sex === 'M') result.gender = { value: 'male', line: lines[i + 1] };
      else if (sex === 'F') result.gender = { value: 'female', line: lines[i + 1] };
      const exp = parseMrzDate(l2.slice(21, 27), true);
      if (exp) result.expiryDate = { value: exp, line: lines[i + 1] };
      break;
    }
  }
  return result;
}

function detectBankName(lines: string[]): { value: string; line: string } | null {
  const labeled =
    findLineValue(lines, /^bank(?:\s*name)?\s*[:\-]\s*(.+)/i) ??
    findLineValue(lines, /^([\p{L}][\p{L} .&'’()-]{0,95}\sbank(?:\s+plc)?)\s*[-–—:]\s*(?:(?:sample|bank|account|monthly|savings|current)\s+)*statement(?:\s+of\s+account)?$/iu);
  if (labeled) return labeled;
  for (const line of lines.slice(0, 25)) {
    for (const bank of SRI_LANKAN_BANKS) {
      if (bank.pattern.test(line)) {
        return { value: bank.canonical, line };
      }
    }
  }
  return null;
}

function detectIssuer(lines: string[]): { value: string; line: string } | null {
  const labeled = findLineValue(lines, /(?:issuer|provider|issued\s*by|authority)\s*[:\-]\s*(.+)/i);
  if (labeled) return labeled;
  for (const line of lines.slice(0, 20)) {
    for (const issuer of UTILITY_ISSUERS) {
      if (issuer.pattern.test(line)) {
        return { value: issuer.canonical, line };
      }
    }
  }
  return null;
}

function extractTownAndPostal(address: string | null, lineStrings: string[]): { town: string | null; postal: string | null; postalLine: string | null } {
  const postalFromLine = findLineValue(lineStrings, /(?:postal\s*code|zip(?:\s*code)?|post\s*code)\s*[:\-]\s*(\d{5})\b/i);
  const postalFromAddr = address?.match(/\b(\d{5})\b/)?.[1] ?? null;
  let town: string | null = null;
  if (address && address.includes(',')) {
    const candidate = address
      .replace(/[, ]+\d{5}\s*$/, '')
      .replace(/,\s*sri\s+lanka\s*$/i, '')
      .split(',')
      .at(-1)
      ?.trim()
      .replace(/\.$/, '') ?? '';
    if (
      candidate.length >= 3 &&
      /^[A-Za-z][A-Za-z .'-]+$/.test(candidate) &&
      !/\b(?:road|rd|lane|ln|street|st|mawatha|avenue|ave|place|pl|drive|dr|garden|floor|no)\b/i.test(candidate)
    ) {
      town = candidate;
    }
  }
  return {
    town,
    postal: postalFromLine?.value ?? postalFromAddr,
    postalLine: postalFromLine?.line ?? address,
  };
}

/**
 * Deterministic label/pattern extractor used both locally and as a reliable fallback
 * when external AI extraction is disabled or unavailable.
 * Extracts ONLY explicitly matched text without fabricating any value.
 */
export function runDeterministicTextExtraction(params: {
  documentType: string;
  pages: Array<{ pageNumber: number; text: string }>;
}): StructuredTextExtractionOutput {
  const specs = resolveFieldSpecsForDocument(params.documentType);
  const fields: StructuredTextExtractionOutput['fields'] = [];
  const missingFields: string[] = [];
  const warnings: string[] = [];

  const allLines: Array<{ pageNumber: number; line: string }> = [];
  for (const p of params.pages) {
    for (const rawLine of p.text.split(/\r?\n/)) {
      const cleaned = rawLine.trim();
      if (cleaned) {
        allLines.push({ pageNumber: p.pageNumber, line: cleaned });
      }
    }
  }

  const lineStrings = allLines.map((l) => l.line);
  const fullText = lineStrings.join('\n');

  const findPage = (snippet: string | null): number | null => {
    if (!snippet) return null;
    const firstPart = snippet.split('\n')[0];
    const hit = allLines.find((l) => l.line.includes(firstPart));
    return hit?.pageNumber ?? 1;
  };

  const mrzData =
    params.documentType === 'passport_bio' || /^P<[A-Z]{3}/m.test(fullText)
      ? parsePassportMrz(lineStrings)
      : {};

  const isBankDoc = /^(?:bank_|dividend_)/.test(params.documentType);
  let capturedAddress: string | null = null;

  for (const spec of specs) {
    let matched: { value: string; line: string; pageNumber?: number } | null = null;

    if (spec.fieldKey === 'nicNumber') {
      const explicit = fullText.match(
        /(?:^|\n)(?:nic|national\s+identity\s+card|identity\s+no|id\s+no)(?:\s*(?:no\.?|number))?\s*[:\-]?\s*(\d{9}\s*[VXvx]|\d{12})\b/iu,
      );
      const ambiguous = [...fullText.matchAll(/\b(\d{9}\s*[VXvx]|\d{12})\b/g)];
      const distinct = new Set(ambiguous.map((hit) => hit[1].replace(/\s/g, '').toUpperCase()));
      const direct = explicit ?? (distinct.size === 1 ? ambiguous[0] : undefined);
      if (direct?.[1]) {
        const val = direct[1].replace(/\s+/g, '').toUpperCase();
        const line = lineStrings.find((l) => l.includes(direct[1])) ?? direct[1];
        matched = { value: val, line };
      } else if (distinct.size > 1) {
        warnings.push('Multiple NIC-like numbers found in document; please confirm the applicant NIC.');
      }
    } else if (
      spec.fieldKey === 'fullLegalName' ||
      spec.fieldKey === 'accountHolderName' ||
      spec.fieldKey === 'accountHolderOrResidentName' ||
      spec.fieldKey === 'taxpayerName'
    ) {
      matched =
        (mrzData.fullLegalName && spec.fieldKey === 'fullLegalName' ? mrzData.fullLegalName : null) ??
        findLineValue(
          lineStrings,
          /^(?:full\s*(?:legal\s*)?name|legal\s*name|name\s+in\s+english|english\s+name|account\s*holder(?:['’]s)?(?:\s*name)?|name\s+of\s+account\s+holder|account\s+title|holder\s*name|taxpayer\s*name|name\s+of\s+taxpayer|customer\s*name|resident\s*name|subscriber\s*name|employee\s*name|name)\s*[:\-]\s*(.+)/i,
        ) ??
        findLineValue(lineStrings, /(?:නම|සම්පූර්ණ\s*නම|பெயர்|முழு\s*பெயர்)\s*[:\-]\s*(.+)/u);
      if (!matched && isBankDoc && /bank\s+of\s+ceylon/i.test(fullText)) {
        const recipient = findLineValue(lineStrings.slice(0, 18), /^(?:Mr|Mrs|Miss|Ms|Dr|Rev)\.?\s+([\p{L}][\p{L} .'’\-]{2,120})$/iu);
        if (recipient) matched = recipient;
      }
    } else if (spec.fieldKey === 'surname') {
      matched =
        mrzData.surname ??
        findLineValue(lineStrings, /^(?:surname|family\s*name|last\s*name)\s*[:\-]\s*([A-Za-z][A-Za-z .'’\-]+)/i);
    } else if (spec.fieldKey === 'givenNames') {
      matched =
        mrzData.givenNames ??
        findLineValue(lineStrings, /^(?:given\s*names?|other\s*names?|first\s*names?)\s*[:\-]\s*([A-Za-z][A-Za-z .'’\-]+)/i);
    } else if (spec.fieldKey === 'nationality') {
      matched =
        mrzData.nationality ??
        findLineValue(lineStrings, /^(?:nationality|citizenship)\s*[:\-]\s*([A-Za-z][A-Za-z .'-]{2,40})/i);
    } else if (spec.fieldKey === 'gender') {
      matched =
        mrzData.gender ??
        findLineValue(lineStrings, /(?:sex|gender|ස්ත්‍රී\/පුරුෂ\s*භාවය|பால்)\s*[:\-]\s*(male|female|m|f)\b/iu);
      if (matched) {
        matched = {
          ...matched,
          value: /^m/i.test(matched.value) ? 'male' : /^f/i.test(matched.value) ? 'female' : matched.value,
        };
      }
    } else if (spec.fieldKey === 'placeOfBirth') {
      matched = findLineValue(
        lineStrings,
        /(?:place\s*of\s*birth|birth\s*place|උපන්\s*ස්ථානය|பிறந்த\s*இடம்)\s*[:\-]\s*(.+)/iu,
      );
    } else if (spec.fieldKey === 'occupation') {
      matched = findLineValue(
        lineStrings,
        /(?:occupation|profession|designation|රැකියාව|தொழில்)\s*[:\-]\s*(.+)/iu,
      );
    } else if (spec.fieldKey === 'dateOfBirth') {
      matched =
        mrzData.dateOfBirth ??
        findLineValue(
          lineStrings,
          new RegExp(`(?:date\\s*of\\s*birth|dob|birth\\s*date|උපන්\\s*දිනය|பிறந்த\\s*தேதி)\\s*[:\\-]?\\s*${DATE_VALUE_RE}`, 'iu'),
        );
    } else if (spec.fieldKey === 'documentDate' || spec.fieldKey === 'issueDate' || spec.fieldKey === 'expiryDate' || spec.fieldKey === 'statementStartDate' || spec.fieldKey === 'statementEndDate' || spec.fieldKey === 'incorporationDate') {
      const label =
        spec.fieldKey === 'issueDate'
          ? new RegExp(`(?:date\\s*of\\s*issue|issue\\s*date|issued\\s*on|issued)\\s*[:\\-]?\\s*${DATE_VALUE_RE}`, 'i')
          : spec.fieldKey === 'expiryDate'
            ? new RegExp(`(?:date\\s*of\\s*expiry|expiry(?:\\s*date)?|expires|valid\\s*(?:until|thru|through))\\s*[:\\-]?\\s*${DATE_VALUE_RE}`, 'i')
            : spec.fieldKey === 'statementStartDate'
              ? new RegExp(`(?:statement\\s*start\\s*date|from\\s*date|period\\s*from)\\s*[:\\-]?\\s*${DATE_VALUE_RE}`, 'i')
              : spec.fieldKey === 'statementEndDate'
                ? new RegExp(`(?:statement\\s*end\\s*date|to\\s*date|period\\s*to)\\s*[:\\-]?\\s*${DATE_VALUE_RE}`, 'i')
                : spec.fieldKey === 'incorporationDate'
                  ? new RegExp(`(?:date\\s*of\\s*incorporation|incorporation\\s*date)\\s*[:\\-]?\\s*${DATE_VALUE_RE}`, 'i')
                  : new RegExp(`(?:statement\\s*date|bill(?:ing)?\\s*date|document\\s*date|invoice\\s*date|notice\\s*date|date)\\s*[:\\-]\\s*${DATE_VALUE_RE}`, 'i');
      matched = (spec.fieldKey === 'expiryDate' ? mrzData.expiryDate : null) ?? findLineValue(lineStrings, label);
    } else if (spec.fieldKey === 'residentialAddress') {
      const addr = extractMultilineAddress(
        allLines,
        /^(?:residential\s*address|permanent\s*(?:residential\s*)?address|home\s*address|registered\s*(?:office\s*)?address|service\s*address|billing\s*address|address|ලිපිනය|முகவரி)\s*[:\-]\s*(.*)$/iu,
        /\b(?:bank|branch|office|employer)\s+address\b/i,
      );
      if (addr) {
        matched = addr;
        capturedAddress = addr.value;
      }
    } else if (spec.fieldKey === 'bankMailingAddress') {
      const addr = extractMultilineAddress(
        allLines,
        /^(?:(?:mailing|correspondence|postal|customer|account\s*holder)\s+)?address\s*[:\-]\s*(.*)$/i,
        /\b(?:bank|branch|head\s*office)\s+address\b/i,
      );
      if (addr) {
        matched = addr;
        capturedAddress = addr.value;
      }
    } else if (spec.fieldKey === 'taxRegisteredAddress') {
      const addr = extractMultilineAddress(
        allLines,
        /^(?:registered\s*address|tax\s*(?:registered\s*)?address|address)\s*[:\-]\s*(.*)$/i,
      );
      if (addr) {
        matched = addr;
        capturedAddress = addr.value;
      }
    } else if (spec.fieldKey === 'bankName') {
      matched = detectBankName(lineStrings);
    } else if (spec.fieldKey === 'branchName') {
      matched = findLineValue(
        lineStrings,
        /(?:branch(?:\s*code\s*\/\s*name|\s*name)?|home\s*branch)\s*[:\-]\s*([\p{L}\p{N}][^\r\n]{1,100})/iu,
      );
    } else if (spec.fieldKey === 'bankCode') {
      matched = findLineValue(lineStrings, /\bbank\s*code\s*[:\-]\s*(\d{2,8})\b/i);
    } else if (spec.fieldKey === 'branchCode') {
      matched = findLineValue(lineStrings, /\b(?:branch|sort)\s*code\s*[:\-]\s*(\d{2,8})\b/i);
    } else if (spec.fieldKey === 'swiftCode') {
      matched = findLineValue(lineStrings, /\b(?:swift(?:\/bic)?|bic)(?:\s*code)?\s*[:\-]\s*([A-Z]{6}[A-Z0-9]{2}(?:[A-Z0-9]{3})?)\b/i);
    } else if (spec.fieldKey === 'accountCurrency') {
      matched = findLineValue(lineStrings, /\b(?:account\s*)?currency\s*[:\-]\s*([A-Z]{3})\b/i);
    } else if (spec.fieldKey === 'accountNumber') {
      const re = isBankDoc
        ? /(?:account\s*(?:no\.?|number|#)|a\/c\s*(?:no\.?|number)?|acc(?:t)?\.?\s*(?:no\.?|number))\s*[:\-.]?\s*([0-9][0-9\-\s]{5,24})/i
        : /(?:account\s*(?:no\.?|number|#)|customer\s*(?:no\.?|id)|ref(?:erence)?\s*(?:no\.?))\s*[:\-.]?\s*([A-Z0-9][A-Z0-9\-\s]{4,24})/i;
      matched = findLineValue(lineStrings, re);
    } else if (spec.fieldKey === 'accountType') {
      matched =
        findLineValue(lineStrings, /(?:account\s*type|account\s*category|product\s*type)\s*[:\-]\s*(.+)/i) ??
        findLineValue(lineStrings, /\b(savings|current|checking|fixed\s+deposit)\s+account\b/i);
    } else if (spec.fieldKey === 'town') {
      const labeled = findLineValue(lineStrings, /\b(?:town|city|district)\s*[:\-]\s*([A-Za-z][A-Za-z .'-]{2,50})/i);
      if (labeled) {
        matched = labeled;
      } else {
        const derived = extractTownAndPostal(capturedAddress, lineStrings);
        if (derived.town) matched = { value: derived.town, line: capturedAddress ?? derived.town };
      }
    } else if (spec.fieldKey === 'postalCode') {
      const derived = extractTownAndPostal(capturedAddress, lineStrings);
      if (derived.postal) matched = { value: derived.postal, line: derived.postalLine ?? derived.postal };
    } else if (spec.fieldKey === 'issuer') {
      matched = detectIssuer(lineStrings);
    } else if (spec.fieldKey === 'tinNumber') {
      matched = findLineValue(
        lineStrings,
        /(?:tin|tax(?:payer)?\s*id(?:entification)?\s*(?:no\.?|number)?|බදු\s*හඳුනාගැනීමේ\s*අංකය|வரி\s*அடையாள\s*எண்)\s*[:\-]?\s*([0-9A-Z\-]{6,20})/iu,
      );
    } else if (spec.fieldKey === 'passportNumber') {
      matched =
        mrzData.passportNumber ??
        findLineValue(lineStrings, /(?:passport\s*(?:no\.?|number)?)\s*[:\-]?\s*([A-Z]{1,2}\d{6,8}|[A-Z0-9]{6,12})/i);
    } else if (spec.fieldKey === 'companyName') {
      matched = findLineValue(lineStrings, /^(?:name\s+of\s+(?:the\s+)?company|company\s+name|business\s+name)\s*[:\-]\s*(.+)/i);
    } else if (spec.fieldKey === 'companyRegistrationNumber') {
      matched = findLineValue(lineStrings, /^(?:company\s*)?(?:registration|reg\.?|pv)\s*(?:no\.?|number)\s*[:\-]\s*([A-Z0-9 \-]{4,24})/i);
    } else if (spec.fieldKey === 'incorporationPlace') {
      matched = findLineValue(lineStrings, /^(?:place\s+of\s+incorporation|incorporation\s+place)\s*[:\-]\s*(.+)/i);
    } else if (spec.fieldKey === 'documentSide') {
      if (/\b(?:nic_front|front\s*side|date\s*of\s*birth)\b/i.test(fullText)) {
        matched = { value: 'front', line: 'Detected from visible front-side heading/label' };
      } else if (/\b(?:nic_back|back\s*side|residential\s*address|date\s*of\s*issue)\b/i.test(fullText)) {
        matched = { value: 'back', line: 'Detected from visible back-side heading/label' };
      }
    }

    if (matched) {
      fields.push({
        fieldKey: spec.fieldKey,
        value: matched.value,
        sourcePage: matched.pageNumber ?? findPage(matched.line),
        supportingText: matched.line.slice(0, 280),
        unreadable: false,
        uncertaintyReasons: [],
        modelReportedConfidence: null,
      });
    } else {
      missingFields.push(spec.fieldKey);
      fields.push({
        fieldKey: spec.fieldKey,
        value: null,
        sourcePage: null,
        supportingText: null,
        unreadable: false,
        uncertaintyReasons: [],
        modelReportedConfidence: null,
      });
    }
  }

  return {
    documentType: params.documentType,
    fields,
    unreadableFields: [],
    missingFields,
    warnings,
  };
}


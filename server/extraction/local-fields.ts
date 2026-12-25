import { resolveFieldSpecsForDocument, type StructuredTextExtractionOutput } from './schemas/document-schemas';

function findLineValue(lines: string[], labelRegex: RegExp): { value: string; line: string } | null {
  for (const line of lines) {
    const match = line.match(labelRegex);
    if (match && match[1]) {
      const val = match[1].trim().replace(/^[:\-\s]+/, '').trim();
      if (val.length > 0 && val.length <= 160) {
        return { value: val, line };
      }
    }
  }
  return null;
}

/**
 * Deterministic label/pattern extractor used strictly as an offline/local fallback when
 * external AI extraction is not approved or Groq credentials are unavailable.
 * Extracts ONLY explicitly matched text without inventing any value.
 */
export function runDeterministicTextExtraction(params: {
  documentType: string;
  pages: Array<{ pageNumber: number; text: string }>;
}): StructuredTextExtractionOutput {
  const specs = resolveFieldSpecsForDocument(params.documentType);
  const fields: StructuredTextExtractionOutput['fields'] = [];
  const missingFields: string[] = [];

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
    const hit = allLines.find((l) => l.line.includes(snippet));
    return hit?.pageNumber ?? 1;
  };

  for (const spec of specs) {
    let matched: { value: string; line: string } | null = null;

    if (spec.fieldKey === 'nicNumber') {
      const explicit = fullText.match(/(?:^|\n)(?:nic|national identity card|identity no)(?:\s*(?:no\.?|number))?\s*[:\-]\s*(\d{9}\s*[VXvx]|\d{12})\b/iu);
      const ambiguous = [...fullText.matchAll(/\b(\d{9}\s*[VXvx]|\d{12})\b/g)];
      const distinct = new Set(ambiguous.map(hit=>hit[1].replace(/\s/g,'').toUpperCase()));
      const direct = explicit ?? (distinct.size===1?ambiguous[0]:undefined);
      if (direct?.[1]) {
        const val = direct[1].replace(/\s+/g, '').toUpperCase();
        const line = lineStrings.find((l) => l.includes(direct[1])) ?? direct[1];
        matched = { value: val, line };
      }
    } else if (spec.fieldKey === 'fullLegalName' || spec.fieldKey === 'accountHolderName' || spec.fieldKey === 'accountHolderOrResidentName' || spec.fieldKey === 'taxpayerName') {
      matched =
        findLineValue(lineStrings, /^(?:full\s*(?:legal\s*)?name|name|account\s*holder(?:\s*name)?|holder\s*name|taxpayer\s*name|resident\s*name)\s*[:\-]\s*(.+)/i) ??
        findLineValue(lineStrings, /(?:නම|பெயர்)\s*[:\-]\s*(.+)/u);
    } else if (spec.fieldKey === 'dateOfBirth') {
      matched = findLineValue(
        lineStrings,
        /(?:date\s*of\s*birth|dob|birth\s*date|උපන්\s*දිනය|பிறந்த\s*தேதி)\s*[:\-]\s*(\d{4}[\/\-.]\d{1,2}[\/\-.]\d{1,2}|\d{1,2}[\/\-.]\d{1,2}[\/\-.]\d{2,4})/iu,
      );
    } else if (spec.fieldKey === 'documentDate' || spec.fieldKey === 'issueDate' || spec.fieldKey === 'expiryDate') {
      const label =
        spec.fieldKey === 'issueDate'
          ? /(?:date\s*of\s*issue|issued?|issue\s*date)\s*[:\-]\s*(\d{4}[\/\-.]\d{1,2}[\/\-.]\d{1,2}|\d{1,2}[\/\-.]\d{1,2}[\/\-.]\d{2,4})/i
          : spec.fieldKey === 'expiryDate'
            ? /(?:expiry(?:\s+date)?|date\s+of\s+expiry|expires|valid\s*until)\s*[:\-]\s*(\d{4}[\/\-.]\d{1,2}[\/\-.]\d{1,2}|\d{1,2}[\/\-.]\d{1,2}[\/\-.]\d{2,4})/i
            : /(?:statement\s*date|document\s*date|date)\s*[:\-]\s*(\d{4}[\/\-.]\d{1,2}[\/\-.]\d{1,2}|\d{1,2}[\/\-.]\d{1,2}[\/\-.]\d{2,4})/i;
      matched = findLineValue(lineStrings, label);
    } else if (spec.fieldKey === 'residentialAddress') {
      matched = findLineValue(lineStrings, /(?:address|residential\s*address|ලිපිනය|முகவரி)\s*[:\-]\s*(.+)/iu);
    } else if (spec.fieldKey === 'bankName') {
      matched = findLineValue(lineStrings, /^bank(?:\s*name)?\s*[:\-]\s*(.+)/i)
        ?? findLineValue(lineStrings, /^([\p{L}][\p{L} .&'’()-]{0,95}\sbank(?:\s+plc)?)\s*[-–—:]\s*(?:(?:sample|bank|account|monthly|savings|current)\s+)*statement(?:\s+of\s+account)?$/iu);
    } else if (spec.fieldKey === 'branchName') {
      matched = findLineValue(lineStrings, /(?:branch\s*name|branch)\s*[:\-]\s*(.+)/i);
    } else if (spec.fieldKey === 'accountNumber') {
      matched = findLineValue(lineStrings, /(?:account\s*(?:no|number|#)|a\/c\s*(?:no)?)\s*[:\-.]?\s*([0-9][0-9\-\s]{5,24})/i);
    } else if (spec.fieldKey === 'accountType') {
      matched = findLineValue(lineStrings, /(?:account\s*type)\s*[:\-]\s*(.+)/i);
    } else if (spec.fieldKey === 'town') {
      matched = findLineValue(lineStrings, /(?:town|city)\s*[:\-]\s*(.+)/i);
    } else if (spec.fieldKey === 'postalCode') {
      matched = findLineValue(lineStrings, /(?:postal\s*code|zip)\s*[:\-]\s*(\d{5})/i);
    } else if (spec.fieldKey === 'issuer') {
      matched = findLineValue(lineStrings, /(?:issuer|provider|issued\s*by)\s*[:\-]\s*(.+)/i);
    } else if (spec.fieldKey === 'tinNumber') {
      matched = findLineValue(lineStrings, /(?:tin|tax\s*id(?:entification)?\s*(?:no|number)?)\s*[:\-]\s*([0-9A-Z\-]{6,20})/i);
    } else if (spec.fieldKey === 'passportNumber') {
      matched = findLineValue(lineStrings, /(?:passport\s*(?:no|number)?)\s*[:\-]\s*([A-Z0-9]{6,12})/i);
    } else if (spec.fieldKey === 'documentSide') {
      if (/\b(?:nic_front|front\s*side|date\s*of\s*birth)\b/i.test(fullText)) {
        matched = { value: 'front', line: 'Inferred from visible front-side heading/label' };
      } else if (/\b(?:nic_back|back\s*side|residential\s*address|date\s*of\s*issue)\b/i.test(fullText)) {
        matched = { value: 'back', line: 'Inferred from visible back-side heading/label' };
      }
    }

    if (matched) {
      fields.push({
        fieldKey: spec.fieldKey,
        value: matched.value,
        sourcePage: findPage(matched.line),
        supportingText: matched.line.slice(0, 240),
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
    warnings: [],
  };
}


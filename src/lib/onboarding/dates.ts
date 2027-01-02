// Never let the browser infer the locale of an applicant's numeric dates.
export function applicationDate(input: string): string | null {
  const parts = /^(\d{1,2}|\d{4})([./-])(\d{1,2})\2(\d{4}|\d{1,2})$/.exec(input.trim());
  if (!parts) return null;
  const [, first, , month, last] = parts;
  const [year, day] = first.length === 4 ? [first, last] : [last, first];
  if (year.length !== 4 || day.length > 2) return null;
  const iso = [year, month.padStart(2, '0'), day.padStart(2, '0')].join('-');
  const date = new Date(iso + 'T00:00:00Z');
  return Number.isFinite(date.getTime()) && date.toISOString().slice(0, 10) === iso ? iso : null;
}

export function displayDate(value: string) {
  const iso = applicationDate(value);
  return iso ? new Intl.DateTimeFormat('en-GB', {
    day: 'numeric', month: 'long', year: 'numeric', timeZone: 'UTC',
  }).format(new Date(iso)) : value;
}

export const birthQuestion = /\b(?:birth\s*day|birth\s*date|date of birth|dob|bday|born)\b/i;
export function birthCorrection(text: string) {
  const match = /^(?:please\s+)?(?:(?:change|update|correct|edit|set)\s+)?(?:(?:my\s+)?(?:birth\s*day|birth\s*date|date of birth|dob|bday)\s*(?:(?:is|to|as|:|=)\s*)?|i was born on\s+)([\d./-]+?)[.!]?$/i.exec(text.trim());
  return match && applicationDate(match[1]);
}

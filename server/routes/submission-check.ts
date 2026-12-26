import { applicationForm } from '../../src/lib/onboarding/application';
import type { Draft } from '../../src/lib/documents/scan';

export function checkSubmission(draft: Draft, verifiedEmail: string | null, verifiedPhone: string | null) {
  const form = applicationForm(draft);
  const details = { ...form.details };
  const issues = [...form.blockers, ...form.pending.map(row => row.label + ' — ' +
    (row.issue || (row.status === 'Missing' ? 'Answer required' : 'Review and confirm')))];
  const email = verifiedEmail?.trim();
  if (email && /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) details.email_address = email;
  else issues.push('Verify your account email before submitting.');

  if (!details.communication_method) issues.push('Choose and confirm your communication method.');
  if (!details.mobile_number) {
    if (verifiedPhone && /^\+947\d{8}$/.test(verifiedPhone)) details.verified_phone_number = verifiedPhone;
    else issues.push('Enter and confirm your Sri Lankan mobile number in Contact.');
  }
  if (details.correspondence_same_as_residential === 'same') {
    for (const part of ['address_line1','address_line2','address_line3','city','postal_code']) {
      const value = details['residential_' + part];
      if (value) details['correspondence_' + part] = value;
    }
    if (details.district) details.correspondence_district = details.district;
    if (details.country) details.correspondence_country = details.country;
  }
  if (!details.correspondence_address_line1 || !details.correspondence_city)
    issues.push('Check your correspondence address and city.');
  if (details.is_pep === 'yes') issues.push('Contact Senfin for a separate PEP review.');
  if (details.fatca_crs_obligations === 'yes' && !details.tax_residence)
    issues.push('Confirm your country of tax residence.');
  if (!details.occupation) issues.push('Confirm your occupation or employment status.');
  return { form, details, issues: [...new Set(issues)] };
}

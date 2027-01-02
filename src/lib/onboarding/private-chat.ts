/** Conservative warning for obvious credentials and KYC values. This is not a general PII detector. */
export function privateChatValue(text: string) {
  return /(?:\b(?:otp|passcode|password|verification code|pin)\s*(?:is|[:=])?\s*\d{4,8}\b|^\s*\d{4,8}\s*$|\b\d{9}[xv]\b|(?:\d[ -]?){9,}|(?:my\s+)?(?:nic|tin|passport|account (?:number|no)|phone number|address|date of birth)\s*(?:is\b|[:=])\s*\S|eyJ[\w-]{10,}\.[\w-]+\.[\w-]+)/i.test(
    text,
  );
}

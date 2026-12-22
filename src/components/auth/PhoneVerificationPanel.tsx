import { useEffect, useRef, useState } from 'react';
import { AlertCircle, CheckCircle2, Loader2, Phone, RefreshCw } from 'lucide-react';
import { Button } from '@/src/components/ui/button';
import { Input } from '@/src/components/ui/input';
import type { UiDictionary } from '@/src/lib/i18n/dictionaries';
import { normalizePhoneNumber } from '@/src/lib/phone/normalization';
import type { PhoneVerificationState } from '@/src/lib/phone/state-machine';

interface PhoneVerificationPanelProps {
  t: UiDictionary;
  isChangeFlow?: boolean;
  otpLength?: number;
  initialMaskedPhone?: string | null;
  onVerified?: () => void;
  onSessionExpired?: () => void;
}

export function PhoneVerificationPanel({
  t,
  isChangeFlow = false,
  otpLength = 6,
  initialMaskedPhone = null,
  onVerified,
  onSessionExpired,
}: PhoneVerificationPanelProps) {
  const copy = t.phoneVerification;
  const [state, setState] = useState<PhoneVerificationState>(
    initialMaskedPhone && !isChangeFlow ? 'verified' : 'unverified',
  );
  const [phoneInput, setPhoneInput] = useState('');
  const [maskedTarget, setMaskedTarget] = useState<string | null>(initialMaskedPhone);
  const [digits, setDigits] = useState<string[]>(() => Array.from({ length: otpLength }, () => ''));
  const [cooldown, setCooldown] = useState(0);
  const [feedbackMessage, setFeedbackMessage] = useState<string | null>(null);
  const digitRefs = useRef<Array<HTMLInputElement | null>>([]);

  useEffect(() => {
    if (cooldown <= 0) {
      return;
    }
    const timer = window.setInterval(() => {
      setCooldown((prev) => Math.max(0, prev - 1));
    }, 1000);
    return () => window.clearInterval(timer);
  }, [cooldown]);

  const isOtpStep =
    state === 'code_sent' ||
    state === 'verifying' ||
    state === 'invalid_code' ||
    state === 'expired_code' ||
    (state === 'rate_limited' && Boolean(maskedTarget));

  const otpValue = digits.join('');

  const handleSendCode = async (endpoint: '/api/auth/phone/send' | '/api/auth/phone/resend' | '/api/auth/phone/change') => {
    const normalized = normalizePhoneNumber(phoneInput);
    if (!normalized.ok) {
      setFeedbackMessage(normalized.message);
      setState('unverified');
      return;
    }

    setFeedbackMessage(null);
    setState('requesting_code');

    try {
      const response = await fetch(endpoint, {
        method: 'POST',
        credentials: 'include',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ phoneNumber: normalized.e164 }),
      });

      const payload = (await response.json().catch(() => null)) as {
        ok?: boolean;
        state?: PhoneVerificationState;
        maskedPhone?: string;
        resendCooldownSeconds?: number;
        message?: string;
        error?: string;
      } | null;

      if (response.status === 401) {
        setState('session_expired');
        setFeedbackMessage(payload?.error || 'Session expired. Please sign in again.');
        onSessionExpired?.();
        return;
      }

      if (!response.ok || !payload?.ok) {
        setState(payload?.state ?? 'delivery_failed');
        setFeedbackMessage(payload?.message || payload?.error || copy.deliveryFailed);
        if (typeof payload?.resendCooldownSeconds === 'number') {
          setCooldown(payload.resendCooldownSeconds);
        }
        return;
      }

      setMaskedTarget(payload.maskedPhone ?? normalized.masked);
      if (payload.state === 'verified') {
        setState('verified');
        setDigits(Array(otpLength).fill(''));
        onVerified?.();
        return;
      }
      setPhoneInput(normalized.e164.slice(3));
      setCooldown(payload.resendCooldownSeconds ?? 60);
      setDigits(Array.from({ length: otpLength }, () => ''));
      setState('code_sent');
      window.setTimeout(() => digitRefs.current[0]?.focus(), 50);
    } catch {
      setState('delivery_failed');
      setFeedbackMessage(copy.deliveryFailed);
    }
  };

  const handleVerifyCode = async () => {
    if (state === 'expired_code' || state === 'verifying' || otpValue.length !== otpLength) {
      return;
    }
    setFeedbackMessage(null);
    setState('verifying');

    try {
      const response = await fetch('/api/auth/phone/verify', {
        method: 'POST',
        credentials: 'include',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          phoneNumber: phoneInput.trim() || undefined,
          otp: otpValue,
        }),
      });

      const payload = (await response.json().catch(() => null)) as {
        ok?: boolean;
        state?: PhoneVerificationState;
        maskedPhone?: string;
        message?: string;
        error?: string;
      } | null;

      if (response.status === 401) {
        setState('session_expired');
        setFeedbackMessage(payload?.error || 'Session expired. Please sign in again.');
        onSessionExpired?.();
        return;
      }

      if (!response.ok || !payload?.ok) {
        setDigits(Array(otpLength).fill(''));
        setState(payload?.state ?? 'invalid_code');
        setFeedbackMessage(payload?.message || payload?.error || copy.invalidCode);
        return;
      }

      setMaskedTarget(payload.maskedPhone ?? maskedTarget);
      // Clear OTP values immediately from component memory after verification
      setDigits(Array.from({ length: otpLength }, () => ''));
      setState('verified');
      onVerified?.();
    } catch {
      setState('verification_failed');
      setFeedbackMessage(copy.deliveryFailed);
    }
  };

  const handleDigitChange = (index: number, raw: string) => {
    const clean = raw.replace(/\D/g, '');
    if (!clean) {
      setDigits((prev) => prev.map((d, i) => (i === index ? '' : d)));
      return;
    }

    // Handle paste / SMS autofill of multiple digits
    if (clean.length > 1) {
      const spread = clean.slice(0, otpLength).split('');
      setDigits((prev) => prev.map((_, i) => spread[i] ?? ''));
      const nextIdx = Math.min(otpLength - 1, spread.length);
      digitRefs.current[nextIdx]?.focus();
      return;
    }

    setDigits((prev) => prev.map((d, i) => (i === index ? clean : d)));
    if (index < otpLength - 1) {
      digitRefs.current[index + 1]?.focus();
    }
  };

  const handleDigitKeyDown = (index: number, key: string) => {
    if (key === 'Backspace' && !digits[index] && index > 0) {
      digitRefs.current[index - 1]?.focus();
    }
    if (key === 'Enter' && otpValue.length === otpLength) {
      void handleVerifyCode();
    }
  };

  if (state === 'verified') {
    return (
      <div className="rounded-xl border border-border bg-accent/50 p-3.5 text-xs space-y-2">
        <div className="flex items-center gap-2 text-foreground font-semibold">
          <CheckCircle2 className="h-4 w-4 text-primary shrink-0" aria-hidden="true" />
          <span>{copy.verifiedTitle}</span>
        </div>
        {maskedTarget && (
          <p className="text-muted-foreground tabular-nums">{maskedTarget}</p>
        )}
        <button
          type="button"
          onClick={() => {
            setState('unverified');
            setFeedbackMessage(null);
            setPhoneInput('');
          }}
          className="text-xs font-medium text-primary underline underline-offset-2 cursor-pointer"
        >
          {copy.changeNumber}
        </button>
      </div>
    );
  }

  return (
    <div className="rounded-xl border border-border bg-surface p-3.5 space-y-3">
      <div className="flex items-start gap-2">
        <Phone className="mt-0.5 h-4 w-4 shrink-0 text-primary" aria-hidden="true" />
        <div className="min-w-0">
          <h4 className="text-xs font-semibold text-foreground">{copy.title}</h4>
          <p className="mt-0.5 text-[11px] leading-relaxed text-muted-foreground">
            {isOtpStep && maskedTarget ? `${copy.otpPrompt} ${maskedTarget}` : copy.subtitle}
          </p>
        </div>
      </div>

      {!isOtpStep ? (
        <div className="space-y-2">
          <label htmlFor="pv-mobile-input" className="block text-[11px] font-medium text-foreground">
            {copy.mobileLabel}
          </label>
          <div className="flex flex-col gap-2 sm:flex-row">
            <div className="flex items-center gap-2 flex-1">
              <span className="inline-flex h-10 shrink-0 items-center rounded-lg border border-input bg-background px-2.5 text-xs font-medium text-muted-foreground tabular-nums">
                +94
              </span>
              <Input
                id="pv-mobile-input"
                type="tel"
                inputMode="tel"
                autoComplete="tel"
                disabled={state === 'requesting_code'}
                value={phoneInput}
                onChange={(e) => setPhoneInput(e.target.value)}
                placeholder={copy.mobilePlaceholder}
                className="tabular-nums"
              />
            </div>
            <Button
              type="button"
              size="sm"
              disabled={state === 'requesting_code' || !phoneInput.trim()}
              onClick={() =>
                void handleSendCode(isChangeFlow ? '/api/auth/phone/change' : '/api/auth/phone/send')
              }
              className="min-h-[40px]"
            >
              {state === 'requesting_code' ? (
                <>
                  <Loader2 className="h-3.5 w-3.5 animate-spin" aria-hidden="true" />
                  {copy.sending}
                </>
              ) : (
                copy.sendCode
              )}
            </Button>
          </div>
        </div>
      ) : (
        <div className="space-y-3">
          <div
            className="flex flex-wrap items-center justify-start gap-2"
            role="group"
            aria-label="Verification code digits"
          >
            {digits.map((digit, idx) => (
              <Input
                key={idx}
                ref={(el) => {
                  digitRefs.current[idx] = el;
                }}
                type="text"
                inputMode="numeric"
                autoComplete={idx === 0 ? 'one-time-code' : 'off'}
                maxLength={otpLength}
                aria-label={`Digit ${idx + 1} of ${otpLength}`}
                value={digit}
                onChange={(e) => handleDigitChange(idx, e.target.value)}
                onKeyDown={(e) => handleDigitKeyDown(idx, e.key)}
                className="h-11 w-10 p-0 text-center text-base font-semibold tabular-nums"
              />
            ))}
          </div>

          <div className="flex flex-wrap items-center gap-2">
            <Button
              type="button"
              size="sm"
              disabled={state === 'verifying' || state === 'expired_code' || otpValue.length !== otpLength}
              onClick={() => void handleVerifyCode()}
              className="min-h-[40px]"
            >
              {state === 'verifying' ? (
                <>
                  <Loader2 className="h-3.5 w-3.5 animate-spin" aria-hidden="true" />
                  {copy.verifying}
                </>
              ) : (
                copy.verifyCode
              )}
            </Button>

            <Button
              type="button"
              size="sm"
              variant="outline"
              disabled={cooldown > 0 || state === 'verifying'}
              onClick={() => void handleSendCode('/api/auth/phone/resend')}
              className="min-h-[40px] gap-1.5"
            >
              <RefreshCw className="h-3.5 w-3.5" aria-hidden="true" />
              {cooldown > 0 ? `${copy.resendIn} ${cooldown}s` : copy.resend}
            </Button>

            <button
              type="button"
              onClick={() => {
                setState('unverified');
                setDigits(Array.from({ length: otpLength }, () => ''));
                setFeedbackMessage(null);
              }}
              className="text-xs font-medium text-muted-foreground underline underline-offset-2 hover:text-foreground cursor-pointer"
            >
              {copy.changeNumber}
            </button>
          </div>
        </div>
      )}

      {feedbackMessage && (
        <div
          role="alert"
          className="flex items-start gap-2 rounded-lg border border-destructive/30 bg-destructive/10 px-2.5 py-2 text-[11px] leading-snug text-destructive"
        >
          <AlertCircle className="mt-0.5 h-3.5 w-3.5 shrink-0" aria-hidden="true" />
          <div>
            <p>{feedbackMessage}</p>
            {state === 'number_conflict' && (
              <p className="mt-0.5 text-muted-foreground">{copy.conflictHelp}</p>
            )}
          </div>
        </div>
      )}
    </div>
  );
}

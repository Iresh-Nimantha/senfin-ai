import { motion } from 'motion/react';
import { ArrowUpRight, FileText, ChartNoAxesCombined, ClipboardList, Landmark } from 'lucide-react';
import { SenfinMark } from '@/src/components/brand/SenfinMark';
import type { ContextualSuggestion } from '@/src/lib/auth/types';
import type { SupportedLocale, UiDictionary } from '@/src/lib/i18n/dictionaries';
import { cn } from '@/src/lib/utils';

interface WelcomeScreenProps {
  t: UiDictionary;
  language?: SupportedLocale;
  onLanguageChange?: (language: SupportedLocale) => void;
  authenticated?: boolean;
  authenticatedDisplayName?: string | null;
  contextualSuggestions?: ContextualSuggestion[] | null;
  onResume?: () => void;
  hasSavedDraft?: boolean;
  onSelectPrompt: (prompt: string) => void;
}

const LOCALE_OPTIONS: Array<{ code: SupportedLocale; label: string }> = [
  { code: 'en', label: 'English' },
  { code: 'si', label: 'සිංහල' },
  { code: 'ta', label: 'தமிழ்' },
];

export function WelcomeScreen({
  t,
  language = 'en',
  onLanguageChange,
  authenticated = false,
  authenticatedDisplayName,
  contextualSuggestions,
  onSelectPrompt, onResume, hasSavedDraft,
}: WelcomeScreenProps) {
  const isAuthenticated = authenticated || Boolean(authenticatedDisplayName);
  const headingText = authenticatedDisplayName
    ? `${t.welcomeAuthPrefix}, ${authenticatedDisplayName}.`
    : isAuthenticated
      ? `${t.welcomeAuthPrefix}.`
      : t.welcomeGuest;

  const promptsToShow = hasSavedDraft ? [
    { id: "review", title: "Review answers", prompt: "Open my application" },
    { id: "missing", title: "What’s missing?", prompt: "Show missing details" },
    { id: "bank", title: "Bank details", prompt: "Review my bank details" },
    { id: "address", title: "Check addresses", prompt: "Review my address" },
  ] :
    contextualSuggestions && contextualSuggestions.length > 0 && isAuthenticated
      ? contextualSuggestions.slice(0, 4)
      : t.prompts;

  return (
    <motion.div
      initial={{ opacity: 0, y: 8 }}
      animate={{ opacity: 1, y: 0 }}
      transition={{ duration: 0.2, ease: [0.16, 1, 0.3, 1] }}
      className="senfin-home mx-auto flex w-full max-w-[780px] flex-1 flex-col items-center justify-center px-4 py-12 sm:px-6"
    >
      <div className="flex flex-col items-center">
        <SenfinMark className="h-14 w-14 rounded-2xl" />
        <p className="mt-3 text-lg font-semibold tracking-tight text-foreground">
          senfin<span className="text-primary">.</span>
        </p>
        <p className="mt-0.5 text-xs text-muted-foreground">
          {t.brandTagline}
        </p>
      </div>

      <h2
        className="mt-7 text-center text-[28px] font-semibold tracking-tight text-foreground sm:text-[36px] leading-[1.15]"
        style={{ textWrap: 'balance' }}
      >
        {headingText}
      </h2>

      <p className="mt-2.5 max-w-md text-center text-[15px] leading-relaxed text-muted-foreground">
        {hasSavedDraft ? 'Continue from your saved details.' : t.welcomeSubtitle}
      </p>

      <div
        className="mt-8 grid w-full max-w-lg grid-cols-1 gap-2.5 sm:grid-cols-2"
        role="group"
        aria-label="Suggested actions"
      >
        {promptsToShow.map((item) => (
          <button
            key={item.id}
            type="button"
            onClick={() => onSelectPrompt(item.prompt)}
            className="group flex min-h-[52px] items-center justify-between gap-3 rounded-xl border border-border bg-surface/60 px-4 py-3 text-left text-[13.5px] font-medium text-foreground transition-colors duration-150 hover:border-primary/40 hover:bg-accent/50 focus-visible:outline-2 focus-visible:outline-ring cursor-pointer"
          >
            <span className="flex items-center gap-3 leading-snug">{[FileText,ChartNoAxesCombined,ClipboardList,Landmark].map((Icon,i)=>i===promptsToShow.indexOf(item)?<Icon key={i} className="size-5 shrink-0 text-primary" aria-hidden/>:null)}{item.title}</span>
            <ArrowUpRight
              className="h-4 w-4 shrink-0 text-muted-foreground transition-colors group-hover:text-primary"
              aria-hidden="true"
            />
          </button>
        ))}
      </div>

      {onResume && <button type="button" onClick={onResume}
        className="mt-4 min-h-11 rounded-xl bg-primary px-5 py-2 text-sm font-semibold text-primary-foreground focus-visible:ring-2">
        {hasSavedDraft ? {en:'Continue your application',si:'ඔබේ අයදුම්පත දිගටම පුරවන්න',ta:'உங்கள் விண்ணப்பத்தைத் தொடரவும்'}[language] : {en:'Start my CDS application',si:'මගේ CDS අයදුම්පත ආරම්භ කරන්න',ta:'எனது CDS விண்ணப்பத்தைத் தொடங்கவும்'}[language]}
      </button>}
      {onLanguageChange && (
        <div
          className="mt-7 flex items-center gap-2 text-xs text-muted-foreground"
          role="group"
          aria-label={t.language}
        >
          {LOCALE_OPTIONS.map((opt, idx) => (
            <span key={opt.code} className="inline-flex items-center gap-2">
              {idx > 0 && (
                <span aria-hidden="true" className="text-border">
                  ·
                </span>
              )}
              <button
                type="button"
                onClick={() => onLanguageChange(opt.code)}
                aria-pressed={language === opt.code}
                className={cn(
                  'whitespace-nowrap transition-colors focus-visible:outline-2 focus-visible:outline-ring rounded px-1 py-0.5 cursor-pointer',
                  language === opt.code
                    ? 'font-semibold text-primary underline underline-offset-4'
                    : 'hover:text-foreground',
                )}
              >
                {opt.label}
              </button>
            </span>
          ))}
        </div>
      )}
    </motion.div>
  );
}

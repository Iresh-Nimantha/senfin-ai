import { useEffect, useState } from 'react';
import { useForm } from 'react-hook-form';
import { zodResolver } from '@hookform/resolvers/zod';
import { z } from 'zod';
import {
  AlertCircle,
  Check,
  LogOut,
  Monitor,
  Moon,
  RefreshCw,
  ShieldCheck,
  Sun,
} from 'lucide-react';
import { GoogleIcon } from '@/src/components/brand/GoogleIcon';
import { PhoneVerificationPanel } from '@/src/components/auth/PhoneVerificationPanel';
import { GenerativeUiRenderer } from '@/src/components/generative-ui/registry';
import { MemoryPrivacyPanel } from '@/src/components/settings/MemoryPrivacyPanel';
import { Avatar, AvatarFallback } from '@/src/components/ui/avatar';
import { Button } from '@/src/components/ui/button';
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogHeader,
  DialogTitle,
} from '@/src/components/ui/dialog';
import { Input } from '@/src/components/ui/input';
import type { ThemePreference } from '@/src/hooks/useTheme';
import {
  computeInitials,
  type ApplicantProfile,
  type AuthLifecycleState,
  type ProfileSyncStatus,
} from '@/src/lib/auth/types';
import { SYNTHETIC_UI_GALLERY_FIXTURES } from '@/src/lib/generative-ui/fixtures';
import type { SupportedLocale, UiDictionary } from '@/src/lib/i18n/dictionaries';
import { maskPhoneNumber } from '@/src/lib/phone/normalization';
import { cn } from '@/src/lib/utils';

export type SettingsTab = 'profile' | 'appearance' | 'privacy' | 'gallery';

const profileFormSchema = z.object({
  displayName: z.string().trim().min(1, 'Display name is required.').max(120),
});

type ProfileFormValues = z.infer<typeof profileFormSchema>;

interface SettingsDialogProps {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  initialTab?: SettingsTab;
  authState?: AuthLifecycleState;
  authenticated: boolean;
  profile: ApplicantProfile | null;
  profileSyncStatus?: ProfileSyncStatus | null;
  profileSyncNotice?: string | null;
  isRetryingSync?: boolean;
  onRetryProfileSync?: () => void;
  themePreference: ThemePreference;
  onThemePreferenceChange: (pref: ThemePreference) => void;
  language: SupportedLocale;
  onLanguageChange: (lang: SupportedLocale) => void;
  onSaveProfile: (patch: {
    displayName?: string;
    preferredLanguage?: SupportedLocale;
    appearancePreference?: ThemePreference;
  }) => Promise<ApplicantProfile>;
  onOpenSignIn: () => void;
  onLogout: () => void;
  onRefreshAuthState?: () => Promise<unknown>;
  onClearDraft: () => void;
  onOpenSystemReadiness: () => void;
  t: UiDictionary;
}

export function SettingsDialog({
  open,
  onOpenChange,
  initialTab = 'profile',
  authState,
  authenticated,
  profile,
  profileSyncStatus,
  profileSyncNotice,
  isRetryingSync = false,
  onRetryProfileSync,
  themePreference,
  onThemePreferenceChange,
  language,
  onLanguageChange,
  onSaveProfile,
  onOpenSignIn,
  onLogout,
  onRefreshAuthState,
  onClearDraft,
  onOpenSystemReadiness,
  t,
}: SettingsDialogProps) {
  const effectiveAuthState: AuthLifecycleState =
    authState ?? (authenticated ? 'authenticated' : 'guest');
  const isInitializing = effectiveAuthState === 'initializing';
  const showProfileSyncWarning = authenticated && profileSyncStatus === 'fallback';
  const isDev = Boolean(import.meta.env?.DEV);
  const [tab, setTab] = useState<SettingsTab>(initialTab);
  const [draftCleared, setDraftCleared] = useState(false);

  useEffect(() => {
    if (open) {
      setTab(initialTab === 'gallery' && !isDev ? 'profile' : initialTab);
    }
  }, [open, initialTab, isDev]);
  const [profileSaveMsg, setProfileSaveMsg] = useState<string | null>(null);
  const [profileSaveErr, setProfileSaveErr] = useState<string | null>(null);
  const [avatarFailed, setAvatarFailed] = useState(false);
  const [showPhonePanel, setShowPhonePanel] = useState(false);

  const {
    register,
    handleSubmit,
    reset,
    formState: { errors, isSubmitting },
  } = useForm<ProfileFormValues>({
    resolver: zodResolver(profileFormSchema),
    defaultValues: { displayName: profile?.displayName ?? '' },
  });

  useEffect(() => {
    reset({ displayName: profile?.displayName ?? '' });
    setAvatarFailed(false);
  }, [profile?.displayName, profile?.avatarUrl, reset]);

  const handleDisplayNameSave = async (values: ProfileFormValues) => {
    setProfileSaveMsg(null);
    setProfileSaveErr(null);
    try {
      await onSaveProfile({ displayName: values.displayName });
      setProfileSaveMsg('Display name updated.');
    } catch (error) {
      setProfileSaveErr(error instanceof Error ? error.message : 'Unable to save display name.');
    }
  };

  const tabs: Array<{ id: SettingsTab; label: string }> = [
    { id: 'profile', label: 'Profile' },
    { id: 'appearance', label: t.appearance },
    { id: 'privacy', label: 'Memory & privacy' },
    ...(isDev ? [{ id: 'gallery' as const, label: 'UI gallery (21)' }] : []),
  ];

  const initials =
    authenticated && profile ? computeInitials(profile.displayName, profile.email) : 'G';
  const showAvatarImg = Boolean(authenticated && profile?.avatarUrl && !avatarFailed);

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="flex max-h-[85vh] w-[calc(100%-1.5rem)] max-w-2xl flex-col overflow-hidden p-0">
        <div className="border-b border-border px-5 pt-5 pb-3">
          <DialogHeader>
            <DialogTitle>{t.settings}</DialogTitle>
            <DialogDescription>
              Manage your account preferences, display language, theme, and privacy controls.
            </DialogDescription>
          </DialogHeader>

          <div
            className="senfin-scroll mt-4 flex gap-1 overflow-x-auto pb-0.5"
            role="tablist"
            aria-label="Settings sections"
          >
            {tabs.map((item) => (
              <button
                key={item.id}
                type="button"
                role="tab"
                aria-selected={tab === item.id}
                onClick={() => setTab(item.id)}
                className={cn(
                  'min-h-[36px] shrink-0 rounded-lg px-3 text-xs font-medium transition-colors whitespace-nowrap cursor-pointer',
                  tab === item.id
                    ? 'bg-accent text-accent-foreground'
                    : 'text-muted-foreground hover:bg-muted hover:text-foreground',
                )}
              >
                {item.label}
              </button>
            ))}
          </div>
        </div>

        <div className="senfin-scroll flex-1 overflow-y-auto p-5">
          {tab === 'profile' && (
            <div className="space-y-4">
              <div className="flex flex-wrap items-center justify-between gap-3">
                <div className="flex items-center gap-3">
                  <Avatar className="h-12 w-12 overflow-hidden">
                    {showAvatarImg && profile?.avatarUrl ? (
                      <img
                        src={profile.avatarUrl}
                        alt={profile.displayName || 'Account avatar'}
                        referrerPolicy="no-referrer"
                        onError={() => setAvatarFailed(true)}
                        className="h-full w-full object-cover"
                      />
                    ) : (
                      <AvatarFallback>{initials}</AvatarFallback>
                    )}
                  </Avatar>
                  <div>
                    <p className="text-sm font-semibold text-foreground">
                      {isInitializing
                        ? 'Checking session…'
                        : authenticated && profile
                          ? profile.displayName || 'Authenticated applicant'
                          : 'Guest session'}
                    </p>
                    <p className="text-xs text-muted-foreground">
                      {isInitializing
                        ? 'Restoring your Senfin account.'
                        : authenticated && profile
                          ? profile.email || 'Email unavailable'
                          : 'Not signed in'}
                    </p>
                  </div>
                </div>

                {authenticated ? (
                  <Button size="sm" variant="outline" onClick={onLogout}>
                    <LogOut className="h-4 w-4" aria-hidden="true" />
                    Log out
                  </Button>
                ) : !isInitializing ? (
                  <Button
                    size="sm"
                    variant="outline"
                    onClick={() => {
                      onOpenChange(false);
                      onOpenSignIn();
                    }}
                    className="gap-2 bg-background"
                  >
                    <GoogleIcon className="h-4 w-4" />
                    Continue with Google
                  </Button>
                ) : null}
              </div>

              {showProfileSyncWarning && (
                <div
                  role="status"
                  className="flex flex-col gap-2 rounded-xl border border-border bg-warning-surface px-3.5 py-2.5 text-xs text-warning-foreground sm:flex-row sm:items-center sm:justify-between"
                >
                  <p className="flex items-start gap-2 leading-snug">
                    <AlertCircle className="mt-0.5 h-4 w-4 shrink-0" aria-hidden="true" />
                    <span>
                      {profileSyncNotice ||
                        'Signed in with Google, but profile details could not be synced right now.'}
                    </span>
                  </p>
                  {onRetryProfileSync && (
                    <Button
                      size="sm"
                      variant="outline"
                      onClick={onRetryProfileSync}
                      disabled={isRetryingSync}
                      className="shrink-0"
                    >
                      <RefreshCw
                        className={cn('h-3.5 w-3.5', isRetryingSync && 'animate-spin')}
                        aria-hidden="true"
                      />
                      {isRetryingSync ? 'Retrying…' : 'Retry sync'}
                    </Button>
                  )}
                </div>
              )}

              {authenticated && (
                <form
                  onSubmit={handleSubmit(handleDisplayNameSave)}
                  className="rounded-xl border border-border bg-surface p-3.5 space-y-2.5"
                >
                  <label
                    htmlFor="profile-display-name"
                    className="block text-xs font-medium text-foreground"
                  >
                    Display name
                  </label>
                  <div className="flex flex-col gap-2 sm:flex-row">
                    <Input
                      id="profile-display-name"
                      aria-invalid={Boolean(errors.displayName)}
                      {...register('displayName')}
                    />
                    <Button type="submit" size="sm" disabled={isSubmitting}>
                      Save
                    </Button>
                  </div>
                  <p className="text-[11px] text-muted-foreground">
                    Changing your display name never modifies your confirmed legal KYC name.
                  </p>
                  {errors.displayName && (
                    <p role="alert" className="text-[11px] text-destructive">
                      {errors.displayName.message}
                    </p>
                  )}
                  {profileSaveErr && (
                    <p role="alert" className="text-[11px] text-destructive">
                      {profileSaveErr}
                    </p>
                  )}
                  {profileSaveMsg && (
                    <p className="inline-flex items-center gap-1 text-[11px] font-medium text-primary">
                      <Check className="h-3.5 w-3.5" aria-hidden="true" />
                      {profileSaveMsg}
                    </p>
                  )}
                </form>
              )}

              <div className="divide-y divide-border rounded-xl border border-border text-xs">
                {[
                  {
                    label: 'Authenticated email',
                    value: authenticated
                      ? profile?.email
                        ? `${profile.email} (${profile.emailVerified ? 'Verified' : 'Not verified'})`
                        : 'Not provided'
                      : isInitializing
                        ? 'Checking…'
                        : 'Not signed in',
                  },
                  {
                    label: 'Confirmed legal name',
                    value: authenticated
                      ? profile?.legalName || 'Not yet confirmed via KYC'
                      : 'Requires sign-in & KYC',
                  },
                  {
                    label: 'Phone verification status',
                    value: authenticated
                      ? profile?.phoneVerified
                        ? `Verified${profile.phoneNumber ? ` (${maskPhoneNumber(profile.phoneNumber)})` : ''}`
                        : 'Not verified'
                      : 'Not verified',
                  },
                  {
                    label: 'Identity verification status',
                    value:
                      authenticated && profile?.legalName
                        ? 'Confirmed'
                        : 'Not yet verified',
                  },
                  {
                    label: 'Application status',
                    value: authenticated
                      ? profile?.applicationStatus
                        ? profile.applicationStatus.replace(/_/g, ' ')
                        : 'No active application'
                      : 'Not signed in',
                  },
                ].map((row) => (
                  <div
                    key={row.label}
                    className="flex flex-col gap-0.5 px-3.5 py-2.5 sm:flex-row sm:items-center sm:justify-between"
                  >
                    <span className="font-medium text-foreground">{row.label}</span>
                    <span className="text-muted-foreground">{row.value}</span>
                  </div>
                ))}
              </div>

              {authenticated && (
                <div className="space-y-2.5">
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <span className="text-xs font-medium text-foreground">
                      {profile?.phoneVerified
                        ? t.phoneVerification.verifiedTitle
                        : t.phoneVerification.title}
                    </span>
                    <Button
                      size="sm"
                      variant={showPhonePanel ? 'outline' : 'default'}
                      onClick={() => setShowPhonePanel((prev) => !prev)}
                    >
                      {showPhonePanel
                        ? 'Close verification'
                        : profile?.phoneVerified
                          ? t.phoneVerification.changeNumber
                          : t.phoneVerification.title}
                    </Button>
                  </div>
                  {showPhonePanel && (
                    <PhoneVerificationPanel
                      t={t}
                      isChangeFlow={Boolean(profile?.phoneVerified)}
                      initialMaskedPhone={
                        profile?.phoneVerified ? maskPhoneNumber(profile.phoneNumber) : null
                      }
                      onVerified={() => {
                        void onRefreshAuthState?.();
                      }}
                      onSessionExpired={() => {
                        void onRefreshAuthState?.();
                      }}
                    />
                  )}
                </div>
              )}

              {isDev && (
                <div className="flex justify-end">
                  <Button
                    size="sm"
                    variant="outline"
                    onClick={() => {
                      onOpenChange(false);
                      onOpenSystemReadiness();
                    }}
                  >
                    <ShieldCheck className="h-4 w-4 text-primary" aria-hidden="true" />
                    Security & readiness
                  </Button>
                </div>
              )}
            </div>
          )}

          {tab === 'appearance' && (
            <div className="space-y-5">
              <div>
                <p className="text-xs font-semibold text-foreground">{t.appearance}</p>
                <div className="mt-2 grid grid-cols-3 gap-2">
                  {(
                    [
                      { id: 'light', label: t.lightMode, icon: Sun },
                      { id: 'dark', label: t.darkMode, icon: Moon },
                      { id: 'system', label: t.systemMode, icon: Monitor },
                    ] as const
                  ).map((item) => {
                    const Icon = item.icon;
                    return (
                      <button
                        key={item.id}
                        type="button"
                        aria-pressed={themePreference === item.id}
                        onClick={() => {
                          onThemePreferenceChange(item.id);
                          if (authenticated) {
                            void onSaveProfile({ appearancePreference: item.id });
                          }
                        }}
                        className={cn(
                          'flex min-h-[44px] items-center justify-center gap-2 rounded-xl border px-3 text-xs font-medium transition-colors cursor-pointer',
                          themePreference === item.id
                            ? 'border-primary bg-accent text-accent-foreground'
                            : 'border-border bg-background text-foreground hover:bg-muted',
                        )}
                      >
                        <Icon className="h-4 w-4 shrink-0" aria-hidden="true" />
                        {item.label}
                      </button>
                    );
                  })}
                </div>
              </div>

              <div>
                <p className="text-xs font-semibold text-foreground">{t.language}</p>
                <div className="mt-2 grid grid-cols-3 gap-2">
                  {(
                    [
                      { code: 'en', label: 'English' },
                      { code: 'si', label: 'සිංහල' },
                      { code: 'ta', label: 'தமிழ்' },
                    ] as const
                  ).map((item) => (
                    <button
                      key={item.code}
                      type="button"
                      aria-pressed={language === item.code}
                      onClick={() => {
                        onLanguageChange(item.code);
                        if (authenticated) {
                          void onSaveProfile({ preferredLanguage: item.code });
                        }
                      }}
                      className={cn(
                        'min-h-[44px] rounded-xl border px-3 text-xs font-medium transition-colors cursor-pointer',
                        language === item.code
                          ? 'border-primary bg-accent text-accent-foreground'
                          : 'border-border bg-background text-foreground hover:bg-muted',
                      )}
                    >
                      {item.label}
                    </button>
                  ))}
                </div>
              </div>
            </div>
          )}

          {tab === 'privacy' && (
            <MemoryPrivacyPanel
              authenticated={authenticated}
              onOpenSignIn={() => {
                onOpenChange(false);
                onOpenSignIn();
              }}
              onClearDraft={() => {
                onClearDraft();
                setDraftCleared(true);
              }}
              draftCleared={draftCleared}
            />
          )}

          {isDev && tab === 'gallery' && (
            <div className="space-y-4">
              <p className="rounded-lg border border-border bg-warning-surface px-3 py-2 text-xs text-warning-foreground">
                Isolated synthetic fixtures for visual and accessibility verification of all 21 allowlisted generative UI components.
              </p>
              {SYNTHETIC_UI_GALLERY_FIXTURES.map((item) => (
                <div key={item.label} className="space-y-1.5">
                  <p className="text-xs font-medium text-muted-foreground">{item.label}</p>
                  <GenerativeUiRenderer block={item.block} />
                </div>
              ))}
            </div>
          )}
        </div>
      </DialogContent>
    </Dialog>
  );
}

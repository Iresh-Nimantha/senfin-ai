import { useEffect, useState } from 'react';
import {
  AlertCircle,
  Globe,
  LogOut,
  Moon,
  RefreshCw,
  Settings,
  ShieldCheck,
  Sun,
} from 'lucide-react';
import { GoogleIcon } from '@/src/components/brand/GoogleIcon';
import { Avatar, AvatarFallback } from '@/src/components/ui/avatar';
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuGroup,
  DropdownMenuItem,
  DropdownMenuLabel,
  DropdownMenuSeparator,
  DropdownMenuTrigger,
} from '@/src/components/ui/dropdown-menu';
import type { ResolvedTheme } from '@/src/hooks/useTheme';
import {
  computeInitials,
  type ApplicantProfile,
  type AuthLifecycleState,
  type ProfileSyncStatus,
} from '@/src/lib/auth/types';

export type SupportedLanguage = 'en' | 'si' | 'ta';

interface ProfileMenuProps {
  authState?: AuthLifecycleState;
  authenticated: boolean;
  profile: ApplicantProfile | null;
  profileSyncStatus?: ProfileSyncStatus | null;
  profileSyncNotice?: string | null;
  isRetryingSync?: boolean;
  onRetryProfileSync?: () => void;
  theme: ResolvedTheme;
  onToggleTheme: () => void;
  language: SupportedLanguage;
  onLanguageChange: (language: SupportedLanguage) => void;
  onOpenSignIn: () => void;
  onOpenSettings: () => void;
  onOpenPrivacy?: () => void;
  onOpenSystemReadiness: () => void;
  onLogout: () => void;
}

const LANGUAGE_LABELS: Record<SupportedLanguage, string> = {
  en: 'English',
  si: 'සිංහල',
  ta: 'தமிழ்',
};

export function ProfileMenu({
  authState,
  authenticated,
  profile,
  profileSyncStatus,
  profileSyncNotice,
  isRetryingSync = false,
  onRetryProfileSync,
  theme,
  onToggleTheme,
  language,
  onLanguageChange,
  onOpenSignIn,
  onOpenSettings,
  onOpenPrivacy,
  onOpenSystemReadiness: _onOpenSystemReadiness,
  onLogout,
}: ProfileMenuProps) {
  const [avatarBroken, setAvatarBroken] = useState(false);

  useEffect(() => {
    setAvatarBroken(false);
  }, [profile?.avatarUrl]);

  const effectiveAuthState: AuthLifecycleState =
    authState ?? (authenticated ? 'authenticated' : 'guest');
  const isInitializing = effectiveAuthState === 'initializing';
  const isAuthenticated = effectiveAuthState === 'authenticated' && Boolean(profile);
  const isRecoverableError = effectiveAuthState === 'recoverable_error';
  const showProfileSyncWarning = isAuthenticated && profileSyncStatus === 'fallback';

  const initials =
    isAuthenticated && profile
      ? computeInitials(profile.displayName, profile.email)
      : isRecoverableError
        ? '!'
        : 'G';
  const showAvatarImg = Boolean(isAuthenticated && profile?.avatarUrl && !avatarBroken);

  const ariaLabel = isInitializing
    ? 'Checking account session'
    : isAuthenticated
      ? 'Open account menu'
      : isRecoverableError
        ? 'Open session recovery menu'
        : 'Open guest menu';

  return (
    <DropdownMenu>
      <DropdownMenuTrigger asChild>
        <button
          type="button"
          aria-label={ariaLabel}
          className="inline-flex h-11 w-11 shrink-0 items-center justify-center rounded-full focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-ring cursor-pointer"
        >
          <Avatar className="h-8 w-8 overflow-hidden">
            {isInitializing ? (
              <span
                aria-hidden="true"
                className="block h-full w-full rounded-full bg-muted animate-pulse"
              />
            ) : showAvatarImg && profile?.avatarUrl ? (
              <img
                key={profile.avatarUrl}
                src={profile.avatarUrl}
                alt={profile.displayName || 'Account avatar'}
                referrerPolicy="no-referrer"
                onError={() => setAvatarBroken(true)}
                className="h-full w-full object-cover"
              />
            ) : (
              <AvatarFallback>{initials}</AvatarFallback>
            )}
          </Avatar>
        </button>
      </DropdownMenuTrigger>
      <DropdownMenuContent align="end" className="w-72 max-w-[calc(100vw-1rem)] max-h-[80dvh] overflow-y-auto">
        <div className="px-2.5 py-2">
          {isInitializing ? (
            <>
              <p className="text-sm font-semibold text-foreground">Checking session…</p>
              <p className="mt-0.5 text-xs text-muted-foreground">
                Restoring your Senfin account.
              </p>
            </>
          ) : isAuthenticated && profile ? (
            <>
              <p className="truncate text-sm font-semibold text-foreground">
                {profile.displayName || 'Authenticated applicant'}
              </p>
              {profile.email && (
                <p className="mt-0.5 flex items-center gap-1 text-xs text-muted-foreground">
                  <span className="min-w-0 truncate">{profile.email}</span>
                  <span
                    className={
                      profile.emailVerified
                        ? 'shrink-0 text-[10px] font-medium text-primary whitespace-nowrap'
                        : 'shrink-0 text-[10px] font-medium text-muted-foreground whitespace-nowrap'
                    }
                  >
                    · {profile.emailVerified ? 'Verified' : 'Not verified'}
                  </span>
                </p>
              )}
              <p className="mt-1 text-[11px] leading-snug text-muted-foreground">
                {profile.phoneVerified ? 'Phone verified' + (profile.phoneNumber ? ' · ending ' + profile.phoneNumber.slice(-4) : '') : 'Phone not verified'}
                {profile.applicationStatus ? ` · ${profile.applicationStatus.replace(/_/g, ' ')}` : ''}
              </p>
              {showProfileSyncWarning && (
                <div className="mt-2 rounded-lg border border-border bg-warning-surface px-2 py-1.5 text-[11px] text-warning-foreground">
                  <p className="flex items-start gap-1.5 leading-snug">
                    <AlertCircle className="mt-0.5 h-3.5 w-3.5 shrink-0" aria-hidden="true" />
                    <span>
                      {profileSyncNotice || 'Profile details could not be synced right now.'}
                    </span>
                  </p>
                  {onRetryProfileSync && (
                    <button
                      type="button"
                      onClick={onRetryProfileSync}
                      disabled={isRetryingSync}
                      className="mt-1.5 inline-flex items-center gap-1 font-medium underline underline-offset-2 disabled:opacity-60 cursor-pointer"
                    >
                      <RefreshCw
                        className={isRetryingSync ? 'h-3 w-3 animate-spin' : 'h-3 w-3'}
                        aria-hidden="true"
                      />
                      {isRetryingSync ? 'Retrying…' : 'Retry profile sync'}
                    </button>
                  )}
                </div>
              )}
            </>
          ) : isRecoverableError ? (
            <>
              <p className="text-sm font-semibold text-foreground">Session check unavailable</p>
              <p className="mt-0.5 text-xs text-muted-foreground">
                {profileSyncNotice || 'We could not verify your session right now.'}
              </p>
              {onRetryProfileSync && (
                <button
                  type="button"
                  onClick={onRetryProfileSync}
                  disabled={isRetryingSync}
                  className="mt-1.5 inline-flex items-center gap-1 text-xs font-medium text-primary underline underline-offset-2 disabled:opacity-60 cursor-pointer"
                >
                  <RefreshCw
                    className={isRetryingSync ? 'h-3 w-3 animate-spin' : 'h-3 w-3'}
                    aria-hidden="true"
                  />
                  {isRetryingSync ? 'Retrying…' : 'Retry session check'}
                </button>
              )}
            </>
          ) : (
            <>
              <p className="text-sm font-semibold text-foreground">Guest session</p>
              <p className="mt-0.5 text-xs text-muted-foreground">
                Sign in with Google to save conversations and apply.
              </p>
            </>
          )}
        </div>

        <DropdownMenuSeparator />

        {!isInitializing && !isAuthenticated && (
          <>
            <DropdownMenuItem onSelect={onOpenSignIn}>
              <GoogleIcon className="h-4 w-4" />
              <span className="font-medium">Continue with Google</span>
            </DropdownMenuItem>
            <DropdownMenuSeparator />
          </>
        )}

        <DropdownMenuGroup>
          <DropdownMenuLabel className="flex items-center gap-1.5">
            <Globe className="h-3.5 w-3.5" aria-hidden="true" />
            Display language
          </DropdownMenuLabel>
          {(Object.keys(LANGUAGE_LABELS) as SupportedLanguage[]).map((code) => (
            <DropdownMenuItem
              key={code}
              onSelect={() => onLanguageChange(code)}
              className={
                language === code ? 'bg-accent/70 font-medium text-accent-foreground' : ''
              }
            >
              <span className="flex-1">{LANGUAGE_LABELS[code]}</span>
              {language === code && (
                <span className="text-[11px] text-primary">Selected</span>
              )}
            </DropdownMenuItem>
          ))}
        </DropdownMenuGroup>

        <DropdownMenuSeparator />

        <DropdownMenuItem onSelect={onToggleTheme}>
          {theme === 'dark' ? (
            <>
              <Sun className="h-4 w-4 text-muted-foreground" aria-hidden="true" />
              <span>Switch to light mode</span>
            </>
          ) : (
            <>
              <Moon className="h-4 w-4 text-muted-foreground" aria-hidden="true" />
              <span>Switch to dark mode</span>
            </>
          )}
        </DropdownMenuItem>

        <DropdownMenuItem onSelect={onOpenSettings}>
          <Settings className="h-4 w-4 text-muted-foreground" aria-hidden="true" />
          <span>Profile settings</span>
        </DropdownMenuItem>

        {onOpenPrivacy && (
          <DropdownMenuItem onSelect={onOpenPrivacy}>
            <ShieldCheck className="h-4 w-4 text-muted-foreground" aria-hidden="true" />
            <span>Privacy settings</span>
          </DropdownMenuItem>
        )}

        {isAuthenticated && (
          <>
            <DropdownMenuSeparator />
            <DropdownMenuItem onSelect={onLogout} className="text-destructive focus:text-destructive">
              <LogOut className="h-4 w-4" aria-hidden="true" />
              <span>Log out</span>
            </DropdownMenuItem>
          </>
        )}
      </DropdownMenuContent>
    </DropdownMenu>
  );
}

import { ArrowUpRight, Menu, MessageSquarePlus, PanelLeft } from 'lucide-react';
import { NotificationBell } from '@/src/components/notifications/NotificationBell';
import {
  ProfileMenu,
  type SupportedLanguage,
} from '@/src/components/profile/ProfileMenu';
import { Button } from '@/src/components/ui/button';
import type { ResolvedTheme } from '@/src/hooks/useTheme';
import type {
  ApplicantProfile,
  AuthLifecycleState,
  GuestSessionInfo,
  ProfileSyncStatus,
} from '@/src/lib/auth/types';
import type { AppNotification } from '@/src/lib/notifications/types';
import type { ClientNotificationPreferences } from '@/src/lib/communication/client-communication';
import type { UiDictionary } from '@/src/lib/i18n/dictionaries';

interface TopBarProps {
  conversationTitle: string | null;
  contextualStatus: string | null;
  desktopSidebarOpen: boolean;
  onToggleDesktopSidebar: () => void;
  onOpenMobileDrawer: () => void;
  onNewChat: () => void;
  authState?: AuthLifecycleState;
  authenticated: boolean;
  profile: ApplicantProfile | null;
  profileSyncStatus?: ProfileSyncStatus | null;
  profileSyncNotice?: string | null;
  isRetryingSync?: boolean;
  onRetryProfileSync?: () => void;
  guest: GuestSessionInfo;
  notifications: AppNotification[];
  notificationPreferences?: ClientNotificationPreferences;
  onUpdateNotificationPreferences?: (patch: Partial<Pick<
    ClientNotificationPreferences,
    'applicationUpdatesInApp' | 'brokerMessagesInApp' | 'correctionRequestsInApp'
  >>) => void;
  onMarkAllNotificationsRead: () => void;
  onMarkNotificationRead: (id: string) => void;
  onArchiveNotification?: (id: string) => void;
  onOpenMessages?: () => void;
  theme: ResolvedTheme;
  onToggleTheme: () => void;
  language: SupportedLanguage;
  onLanguageChange: (language: SupportedLanguage) => void;
  onOpenSignIn: () => void;
  onOpenSettings: () => void;
  onOpenPrivacy?: () => void;
  onOpenSystemReadiness: () => void;
  onOpenQuestionnaire?: () => void;
  onOpenReadiness?: () => void;
  onOpenCorrections?: () => void;
  onLogout: () => void;
  t: UiDictionary;
}

/**
 * Minimal Phase 19 TopBar — keeps the chat interface calm and free of workflow chrome.
 * Registration, validation, and corrections are managed conversationally inside chat.
 */
export function TopBar({
  conversationTitle,
  contextualStatus,
  desktopSidebarOpen,
  onToggleDesktopSidebar,
  onOpenMobileDrawer,
  onNewChat,
  authState,
  authenticated,
  profile,
  profileSyncStatus,
  profileSyncNotice,
  isRetryingSync,
  onRetryProfileSync,
  guest,
  notifications,
  notificationPreferences,
  onUpdateNotificationPreferences,
  onMarkAllNotificationsRead,
  onMarkNotificationRead,
  onArchiveNotification,
  onOpenMessages,
  theme,
  onToggleTheme,
  language,
  onLanguageChange,
  onOpenSignIn,
  onOpenSettings,
  onOpenPrivacy,
  onOpenSystemReadiness,
  onLogout,
  t,
}: TopBarProps) {
  const effectiveAuthState: AuthLifecycleState =
    authState ?? (authenticated ? 'authenticated' : 'guest');
  const isInitializing = effectiveAuthState === 'initializing';
  const isAuthenticated = effectiveAuthState === 'authenticated';
  const isGuest = effectiveAuthState === 'guest';
  const hasUnreadNotifications = notifications.some((item) => !item.read && !item.archived);
  const showNotificationBell = isAuthenticated || hasUnreadNotifications;

  return (
    <header className="sticky top-0 z-20 flex h-14 shrink-0 items-center justify-between gap-4 border-b border-border/70 bg-background/95 px-3 backdrop-blur-sm sm:h-[58px] sm:px-5">
      <div className="flex min-w-0 items-center gap-2">
        <Button
          variant="ghost"
          size="iconSm"
          onClick={onOpenMobileDrawer}
          aria-label="Open navigation menu"
          className="h-10 w-10 lg:hidden"
        >
          <Menu className="h-[18px] w-[18px]" aria-hidden="true" />
        </Button>

        <Button
          variant="ghost"
          size="iconSm"
          onClick={onToggleDesktopSidebar}
          aria-label={desktopSidebarOpen ? 'Collapse sidebar' : 'Expand sidebar'}
          aria-expanded={desktopSidebarOpen}
          className="hidden lg:inline-flex"
        >
          <PanelLeft className="h-[18px] w-[18px]" aria-hidden="true" />
        </Button>

        <h1 className="truncate text-[15px] font-semibold tracking-tight text-foreground whitespace-nowrap">
          {conversationTitle || 'senfin.'}
        </h1>

        {contextualStatus && (
          <span className="hidden text-xs text-muted-foreground sm:inline whitespace-nowrap shrink-0">
            <span aria-hidden="true">· </span>
            {contextualStatus}
          </span>
        )}
      </div>

      <div className="flex items-center gap-2 shrink-0">
        {!desktopSidebarOpen && (
          <Button
            variant="ghost"
            size="iconSm"
            onClick={onNewChat}
            aria-label={t.newChat}
            className="hidden lg:inline-flex"
          >
            <MessageSquarePlus className="h-[18px] w-[18px]" aria-hidden="true" />
          </Button>
        )}

        {isGuest && guest.acceptedCount > 0 && (
          <span className="hidden text-xs text-muted-foreground sm:inline whitespace-nowrap tabular-nums">
            {guest.remainingMessages}/{guest.limit} left
          </span>
        )}

        {isAuthenticated && onOpenMessages && <button className="min-h-11 rounded-xl px-3 text-sm font-medium hover:bg-muted" onClick={onOpenMessages}>{{en:'Messages',si:'පණිවිඩ',ta:'செய்திகள்'}[language]}</button>}
        {showNotificationBell && (
          <NotificationBell
            notifications={notifications}
            preferences={notificationPreferences}
            onUpdatePreferences={onUpdateNotificationPreferences}
            onMarkAllRead={onMarkAllNotificationsRead}
            onMarkRead={onMarkNotificationRead}
            onArchive={onArchiveNotification}
            onOpenMessages={onOpenMessages}
            labels={t.notifications}
          />
        )}

        {!isInitializing && !isAuthenticated && (
          <Button
            variant="default"
            size="sm"
            onClick={onOpenSignIn}
            className="hidden h-8 gap-1.5 rounded-lg px-3 text-xs whitespace-nowrap sm:inline-flex"
          >
            {t.signIn}
            <ArrowUpRight className="h-4 w-4" aria-hidden="true" />
          </Button>
        )}

        <ProfileMenu
          authState={effectiveAuthState}
          authenticated={isAuthenticated}
          profile={profile}
          profileSyncStatus={profileSyncStatus}
          profileSyncNotice={profileSyncNotice}
          isRetryingSync={isRetryingSync}
          onRetryProfileSync={onRetryProfileSync}
          theme={theme}
          onToggleTheme={onToggleTheme}
          language={language}
          onLanguageChange={onLanguageChange}
          onOpenSignIn={onOpenSignIn}
          onOpenSettings={onOpenSettings}
          onOpenPrivacy={onOpenPrivacy}
          onOpenSystemReadiness={onOpenSystemReadiness}
          onLogout={onLogout}
        />
      </div>
    </header>
  );
}

import { createContext, useContext, type ReactNode } from 'react';
import {
  useAuthSession,
  type AuthSessionValue,
  type UseAuthSessionOptions,
} from '@/src/hooks/useAuthSession';

const AuthContext = createContext<AuthSessionValue | null>(null);

interface AuthProviderProps extends UseAuthSessionOptions {
  children: ReactNode;
}

/**
 * Single authoritative authentication provider for the Senfin application.
 * Guarantees one shared session lifecycle across TopBar, ProfileMenu,
 * SettingsDialog, WelcomeScreen, and chat workflows.
 */
export function AuthProvider({
  children,
  onSignedOut,
  onAuthenticated,
  onAuthErrorFromRedirect,
}: AuthProviderProps) {
  const auth = useAuthSession({
    onSignedOut,
    onAuthenticated,
    onAuthErrorFromRedirect,
  });

  return <AuthContext.Provider value={auth}>{children}</AuthContext.Provider>;
}

export function useAuth(): AuthSessionValue {
  const value = useContext(AuthContext);
  if (!value) {
    throw new Error('useAuth must be used inside an AuthProvider.');
  }
  return value;
}

import { AlertCircle, ExternalLink, Loader2 } from 'lucide-react';
import { GoogleIcon } from '@/src/components/brand/GoogleIcon';
import { Button } from '@/src/components/ui/button';
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogHeader,
  DialogTitle,
} from '@/src/components/ui/dialog';
import type { GuestSessionInfo } from '@/src/lib/auth/types';

interface AuthDialogProps {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  supabaseAuthConfigured: boolean;
  oauthCallbackUrl: string;
  standaloneAppUrl?: string;
  isInIframe?: boolean;
  isStartingOAuth: boolean;
  authError: string | null;
  guest: GuestSessionInfo;
  onContinueWithGoogle: () => void;
  onClearError: () => void;
}

export function AuthDialog({
  open,
  onOpenChange,
  supabaseAuthConfigured,
  oauthCallbackUrl,
  standaloneAppUrl,
  isInIframe = false,
  isStartingOAuth,
  authError,
  guest,
  onContinueWithGoogle,
  onClearError,
}: AuthDialogProps) {
  const showIframeFallback = Boolean(isInIframe && standaloneAppUrl);
  const ctaLabel = authError ? 'Retry sign in' : 'Continue with Google';

  return (
    <Dialog
      open={open}
      onOpenChange={(next) => {
        if (!next) {
          onClearError();
        }
        onOpenChange(next);
      }}
    >
      <DialogContent className="max-w-md">
        <DialogHeader>
          <DialogTitle>Sign in to Senfin CDS Assistant</DialogTitle>
          <DialogDescription>
            Use your Google account to save conversations, restore your progress, and manage
            profile preferences.
          </DialogDescription>
        </DialogHeader>

        <div className="mt-2 space-y-4">
          {guest.limitReached && (
            <div className="rounded-xl border border-border bg-warning-surface p-3 text-xs leading-relaxed text-warning-foreground">
              You have used all {guest.limit} guest messages for this session. Sign in with Google
              to continue chatting and keep your conversation.
            </div>
          )}

          {authError && (
            <div
              role="alert"
              className="flex items-start gap-2 rounded-xl border border-destructive/30 bg-destructive/10 p-3 text-xs leading-relaxed text-destructive"
            >
              <AlertCircle className="mt-0.5 h-4 w-4 shrink-0" aria-hidden="true" />
              <span>{authError}</span>
            </div>
          )}

          {!supabaseAuthConfigured && (
            <div className="rounded-xl border border-border bg-surface p-3 text-xs leading-relaxed text-muted-foreground">
              <p className="font-semibold text-foreground">Sign-in not configured yet</p>
              <p className="mt-1">
                Configure your Supabase publishable key and enable Google sign-in in Supabase Auth
                to activate authentication.
              </p>
            </div>
          )}

          {showIframeFallback ? (
            <div className="space-y-3">
              <div className="rounded-xl border border-border bg-surface p-3 text-xs leading-relaxed text-muted-foreground">
                This preview is embedded inside a restricted frame, so Google sign-in cannot run
                directly here. Open Senfin in a standalone browser tab to sign in securely.
              </div>
              <a
                href={standaloneAppUrl}
                target="_blank"
                rel="noopener noreferrer"
                className="inline-flex h-11 w-full items-center justify-center gap-2 rounded-xl bg-primary px-4 text-sm font-medium text-primary-foreground transition-colors hover:bg-primary/90 focus-visible:outline-2 focus-visible:outline-ring"
              >
                <ExternalLink className="h-4 w-4" aria-hidden="true" />
                Open in Browser to Sign In
              </a>
            </div>
          ) : (
            <Button
              variant="outline"
              onClick={onContinueWithGoogle}
              disabled={isStartingOAuth || !supabaseAuthConfigured}
              className="h-11 w-full gap-2.5 rounded-xl border-border bg-background text-foreground shadow-xs hover:bg-muted/70"
            >
              {isStartingOAuth ? (
                <>
                  <Loader2 className="h-4 w-4 animate-spin" aria-hidden="true" />
                  Redirecting to Google...
                </>
              ) : (
                <>
                  <GoogleIcon className="h-[18px] w-[18px]" />
                  {ctaLabel}
                </>
              )}
            </Button>
          )}

          {!supabaseAuthConfigured && (
            <p className="text-center text-[11px] leading-relaxed text-muted-foreground">
              OAuth callback:{' '}
              <code className="inline-block max-w-full overflow-x-auto whitespace-nowrap rounded bg-muted px-1.5 py-0.5 align-middle text-[10px]">
                {oauthCallbackUrl}
              </code>
            </p>
          )}
          <p className="text-center text-[11px] leading-relaxed text-muted-foreground">
            Mobile OTP is only requested later when starting a CDS registration.
          </p>
        </div>
      </DialogContent>
    </Dialog>
  );
}

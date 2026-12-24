import { birthQuestion } from './lib/onboarding/dates';
import { privacyIntent } from './lib/privacy';
import { prepareDraftChange } from './lib/onboarding/draft-edits';
import { reviewIntent, savedDetailsSection } from './lib/onboarding/conversation';
import {privateChatValue} from './lib/onboarding/private-chat';
import { CustomerInbox, useCustomerInbox } from './components/CustomerInbox';
import { IntakeProvider,useIntake } from './contexts/Intake';
import { IntakePanel } from './components/IntakePanel';
import { understand } from './lib/onboarding/intake';
import { ChatTask } from '@/src/components/chat/ChatTask';
import { Suspense, lazy, useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { ArrowDown } from 'lucide-react';
import { AuthDialog } from '@/src/components/auth/AuthDialog';
import { MessageComposer } from '@/src/components/chat/MessageComposer';
import { MessageList } from '@/src/components/chat/MessageList';
import { Sidebar } from '@/src/components/chat/Sidebar';
import { TopBar } from '@/src/components/chat/TopBar';
import { WelcomeScreen } from '@/src/components/chat/WelcomeScreen';
import {
  type AuthoritativeWorkflowBarData,
} from '@/src/components/onboarding/OnboardingStageBar';
import type { SettingsTab } from '@/src/components/settings/SettingsDialog';
import { TooltipProvider } from '@/src/components/ui/tooltip';

const DocumentCollectionDialog = lazy(() =>
  import('@/src/components/documents/DocumentCollectionDialog').then((m) => ({
    default: m.DocumentCollectionDialog,
  })),
);
const QuestionnaireDialog = lazy(() =>
  import('@/src/components/questionnaire/QuestionnaireDialog').then((m) => ({
    default: m.QuestionnaireDialog,
  })),
);
const ReadinessDialog = lazy(() =>
  import('@/src/components/validation/ReadinessDialog').then((m) => ({
    default: m.ReadinessDialog,
  })),
);
const FinalReviewDialog = lazy(() =>
  import('@/src/components/submission/FinalReviewDialog').then((m) => ({
    default: m.FinalReviewDialog,
  })),
);
const CorrectionsDialog = lazy(() =>
  import('@/src/components/corrections/CorrectionsDialog').then((m) => ({
    default: m.CorrectionsDialog,
  })),
);
const SettingsDialog = lazy(() =>
  import('@/src/components/settings/SettingsDialog').then((m) => ({
    default: m.SettingsDialog,
  })),
);
const HelpDialog = lazy(() =>
  import('@/src/components/support/HelpDialog').then((m) => ({
    default: m.HelpDialog,
  })),
);
const SystemReadinessDialog = lazy(() =>
  import('@/src/components/system/SystemReadinessDialog').then((m) => ({
    default: m.SystemReadinessDialog,
  })),
);
import { AuthProvider, useAuth } from '@/src/contexts/AuthContext';
import { useTheme } from '@/src/hooks/useTheme';
import type { GuestSessionInfo } from '@/src/lib/auth/types';
import type {
  ChatMessage,
  ConversationThread,
  PendingTaskView,
  SourceCitationView,
  SuggestedFollowUpView,
  ToolActivityView,
} from '@/src/lib/chat/types';
import { UI_DICTIONARIES, type SupportedLocale } from '@/src/lib/i18n/dictionaries';
import {
  type AppNotification,
} from '@/src/lib/notifications/types';
import {
  DEFAULT_CLIENT_NOTIFICATION_PREFERENCES,
  type ClientNotificationPreferences,
} from '@/src/lib/communication/client-communication';
import { realtimeConnectionManager } from '@/src/lib/realtime/connection-manager';
import {
  activateOnboardingState,
  createIdleOnboardingState,
  pauseOnboardingState,
  setOnboardingUiStage,
  type OnboardingSessionState,
} from '@/src/lib/onboarding/stage-mapping';
import { sanitizeSearchInput } from '@/src/lib/security/sanitize';
import type { UiOnboardingStageId } from '@/src/lib/validation/schemas';

const DRAFT_STORAGE_KEY = 'senfin_composer_draft';

const queryClient = new QueryClient({
  defaultOptions: {
    queries: {
      retry: 1,
      refetchOnWindowFocus: false,
    },
  },
});

function createClientId(prefix: string): string {
  if (typeof crypto !== 'undefined' && typeof crypto.randomUUID === 'function') {
    return `${prefix}-${crypto.randomUUID()}`;
  }
  return `${prefix}-${Date.now()}-${Math.random().toString(36).slice(2, 8)}`;
}

function buildThreadTitle(firstPrompt: string): string {
  const cleaned = firstPrompt.trim().replace(/\s+/g, ' ');
  if (cleaned.length <= 42) {
    return cleaned;
  }
  return `${cleaned.slice(0, 39)}...`;
}

function SenfinAssistantWorkspace() {
  const { theme, preference, setPreference, toggleTheme } = useTheme();
  const [language, setLanguage] = useState<SupportedLocale>('en');
  const t = UI_DICTIONARIES[language];

  useEffect(() => {
    document.documentElement.lang = language;
  }, [language]);

  const [desktopSidebarOpen, setDesktopSidebarOpen] = useState(true);
  const [mobileDrawerOpen, setMobileDrawerOpen] = useState(false);

  const [conversations, setConversations] = useState<ConversationThread[]>([]);
  const [activeConversationId, setActiveConversationId] = useState<string | null>(null);
  const [searchQuery, setSearchQuery] = useState('');
  const [showArchived, setShowArchived] = useState(false);
  const [composerValue, setComposerValue] = useState<string>('');
  const [isGenerating, setIsGenerating] = useState(false);
  const [isLoadingHistory, setIsLoadingHistory] = useState(false);
  const [isLoadingConversation, setIsLoadingConversation] = useState(false);
  const [showScrollBottom, setShowScrollBottom] = useState(false);

  const [notifications, setNotifications] = useState<AppNotification[]>([]);
  const [notificationPreferences, setNotificationPreferences] =
    useState<ClientNotificationPreferences>(DEFAULT_CLIENT_NOTIFICATION_PREFERENCES);
  const [onboardingState, setOnboardingState] = useState<OnboardingSessionState>(
    createIdleOnboardingState,
  );
  const [workflowBarData, setWorkflowBarData] =
    useState<(AuthoritativeWorkflowBarData & { applicationId: string | null }) | null>(null);

  const [systemReadinessOpen, setSystemReadinessOpen] = useState(false);
  const [attachmentDialogOpen, setAttachmentDialogOpen] = useState(false);
  const [questionnaireOpen, setQuestionnaireOpen] = useState(false);
  const [readinessOpen, setReadinessOpen] = useState(false);
  const [finalReviewOpen, setFinalReviewOpen] = useState(false);
  const [messagesDialogOpen, setMessagesDialogOpen] = useState(false);
  const [correctionsOpen, setCorrectionsOpen] = useState(false);
  const [documentUploadsEnabled, setDocumentUploadsEnabled] = useState(false);
  const [settingsOpen, setSettingsOpen] = useState(false);
  const [settingsInitialTab, setSettingsInitialTab] = useState<SettingsTab>('profile');
  const [helpOpen, setHelpOpen] = useState(false);
  const [authDialogOpen, setAuthDialogOpen] = useState(false);

  useEffect(() => {
    fetch('/api/documents/capabilities')
      .then((res) => (res.ok ? res.json() : null))
      .then((data: { documentUploadsEnabled?: boolean } | null) => {
        if (data && typeof data.documentUploadsEnabled === 'boolean') {
          setDocumentUploadsEnabled(data.documentUploadsEnabled);
        }
      })
      .catch(() => {
        setDocumentUploadsEnabled(false);
      });
  }, []);

  const mainScrollRef = useRef<HTMLElement | null>(null);
  const abortControllerRef = useRef<AbortController | null>(null);
  const lastSubmittedRef = useRef<{ conversationId: string; prompt: string } | null>(null);
  const activeSelectionEpochRef = useRef(0);
  const hydratedMessagesIdsRef = useRef<Set<string>>(new Set());

  const handleSignedOutReset = useCallback(() => {
    // Tear down Realtime channels and wipe private client UI state without deleting server records
    realtimeConnectionManager.resetAll();
    setConversations([]);
    setActiveConversationId(null);
    hydratedMessagesIdsRef.current.clear();
    setIsLoadingHistory(false);
    setIsLoadingConversation(false);
    setOnboardingState(createIdleOnboardingState());
    setWorkflowBarData(null);
    setNotifications([]);
    setNotificationPreferences(DEFAULT_CLIENT_NOTIFICATION_PREFERENCES);
    setMessagesDialogOpen(false);
    setComposerValue('');
    try {
      window.localStorage.removeItem(DRAFT_STORAGE_KEY);
    } catch {
      // Ignore storage restrictions
    }
  }, []);

  const auth = useAuth();
  const intake=useIntake();
  const applicationId = workflowBarData?.applicationId ?? null;
  const inbox = useCustomerInbox(applicationId, messagesDialogOpen);
  async function startApplication() {
    const response = await fetch('/api/applications', {
      method: 'POST', headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ confirmInitialization: true, idempotencyKey: crypto.randomUUID(), preferredLanguage: language }),
    });
    const result = await response.json();
    if (!response.ok || !result.application?.id || !result.workflow?.progress)
      throw new Error(result.error || 'Unable to open the broker application.');
    setWorkflowBarData({
      applicationId: result.application.id, rulesVersion: result.workflow.rulesVersion,
      percentage: result.workflow.progress.percentage, stages: result.workflow.progress.stages,
    });
    setOnboardingState(prev => activateOnboardingState(prev));
    void auth.refreshAuthState();
  }
  useEffect(()=>{
    if (!intake.epoch) return;
    abortControllerRef.current?.abort();
    lastSubmittedRef.current=null;
    hydratedMessagesIdsRef.current.clear();
    setConversations([]);
    setActiveConversationId(null);
    setComposerValue('');
  },[intake.epoch]);
  const [privacyNotice,setPrivacyNotice]=useState(false);
  const lastHydratedUserIdRef = useRef<string | null>(null);
  const lastAuthErrorRef = useRef<string | null>(null);

  useEffect(() => {
    if (auth.authError && auth.authError !== lastAuthErrorRef.current) {
      lastAuthErrorRef.current = auth.authError;
      setAuthDialogOpen(true);
    } else if (!auth.authError) {
      lastAuthErrorRef.current = null;
    }
  }, [auth.authError]);

  useEffect(() => {
    const profile = auth.profile;
    if (!auth.authenticated || !profile) {
      if (auth.authState === 'guest' && lastHydratedUserIdRef.current !== null) {
        lastHydratedUserIdRef.current = null;
        hydratedMessagesIdsRef.current.clear();
        handleSignedOutReset();
      }
      return;
    }
    if (lastHydratedUserIdRef.current === profile.userId) {
      return;
    }
    if (lastHydratedUserIdRef.current !== null) handleSignedOutReset();
    const targetUserId = profile.userId;
    lastHydratedUserIdRef.current = targetUserId;
    hydratedMessagesIdsRef.current.clear();
    setLanguage(profile.preferredLanguage);
    if (profile.appearancePreference) {
      setPreference(profile.appearancePreference);
    }
    setAuthDialogOpen(false);
    setIsLoadingHistory(true);
    void (async () => {
      try {
        const [convResp, notifResp, appResp] = await Promise.all([
          fetch('/api/conversations?archived=all&limit=50', {
            credentials: 'include',
            cache: 'no-store',
          }),
          fetch('/api/notifications?limit=30', {
            credentials: 'include',
            cache: 'no-store',
          }).catch(() => null),
          fetch('/api/applications/current', {
            credentials: 'include',
            cache: 'no-store',
          }).catch(() => null),
        ]);

        // Guard against account switch or logout while requests were in flight
        if (lastHydratedUserIdRef.current !== targetUserId) {
          return;
        }

        if (convResp.ok) {
          const data = (await convResp.json()) as {
            status?: string;
            conversations?: Array<{
              id: string;
              title: string;
              category: ConversationThread['category'];
              isArchived: boolean;
              lastMessageAtIso: string;
            }>;
          };
          if (data.status === 'ok' && Array.isArray(data.conversations)) {
            const history: ConversationThread[] = data.conversations.map((c) => ({
                id: c.id,
                title: c.title,
                updatedAtLabel: new Date(c.lastMessageAtIso).toLocaleDateString(),
                updatedAtIso: c.lastMessageAtIso,
                category: c.category,
                isPreviewSample: false,
                archived: c.isArchived,
                pendingTask: null,
                messages: [],
              }));
            setConversations(current => {
              const local = current.filter(thread => hydratedMessagesIdsRef.current.has(thread.id) && thread.messages.length > 0);
              return [...local, ...history.filter(thread => !local.some(item => item.id === thread.id))];
            });
          }
        }

        if (notifResp?.ok) {
          const notifData = (await notifResp.json()) as {
            notifications?: Array<{
              notificationId: string;
              notificationType?: string;
              titleKey?: string;
              messageKey?: string;
              priority?: AppNotification['priority'];
              createdAt?: string;
              readAt?: string | null;
              archivedAt?: string | null;
            }>;
          };
          if (Array.isArray(notifData.notifications)) {
            setNotifications(
              notifData.notifications.map((n) => ({
                id: n.notificationId,
                kind:
                  n.notificationType?.includes('message')
                    ? 'staff'
                    : n.notificationType?.includes('status')
                      ? 'status'
                      : 'onboarding',
                title: n.titleKey || 'Application update',
                body: n.messageKey || '',
                timestampLabel: n.createdAt
                  ? new Date(n.createdAt).toLocaleDateString()
                  : '',
                read: Boolean(n.readAt),
                archived: Boolean(n.archivedAt),
                priority: n.priority,
                isPreviewSample: false,
              })),
            );
          }
        }

        if (appResp?.ok) {
          const appData = (await appResp.json()) as {
            application?: { id?: string; status?: string } | null;
            workflow?: {
              rulesVersion: string;
              stageId?: UiOnboardingStageId;
              progress?: {
                percentage: number;
                stages: AuthoritativeWorkflowBarData['stages'];
              };
            };
          };
          if (appData.workflow?.progress) {
            setWorkflowBarData({
              applicationId: appData.application?.id ?? null,
              rulesVersion: appData.workflow.rulesVersion,
              percentage: appData.workflow.progress.percentage,
              stages: appData.workflow.progress.stages,
            });
            if (appData.workflow.stageId) {
              setOnboardingState((prev) =>
                setOnboardingUiStage(prev, appData.workflow!.stageId!),
              );
            }
          }
        }
      } catch {
        if (lastHydratedUserIdRef.current === targetUserId) {
          console.warn('Could not refresh conversation history.');
        }
      } finally {
        if (lastHydratedUserIdRef.current === targetUserId) {
          setIsLoadingHistory(false);
        }
      }
    })();
  }, [auth.authState, auth.authenticated, auth.profile, handleSignedOutReset, setPreference]);

  const stopActiveStreaming = useCallback(() => {
    if (abortControllerRef.current) {
      abortControllerRef.current.abort();
      abortControllerRef.current = null;
    }
    setIsGenerating(false);
    setConversations((prev) =>
      prev.map((thread) => ({
        ...thread,
        messages: thread.messages.map((msg) =>
          msg.isStreaming ? { ...msg, isStreaming: false } : msg,
        ),
      })),
    );
  }, []);

  useEffect(() => {
    return () => {
      stopActiveStreaming();
    };
  }, [stopActiveStreaming]);

  const handleSelectConversation = useCallback(
    async (id: string) => {
      stopActiveStreaming();
      setActiveConversationId(id);
      const isUuid = /^[0-9a-f-]{36}$/i.test(id);
      if (!auth.authenticated || !isUuid || hydratedMessagesIdsRef.current.has(id)) {
        return;
      }
      const existing = conversations.find((c) => c.id === id);
      if (existing && existing.messages.length > 0) {
        hydratedMessagesIdsRef.current.add(id);
        return;
      }

      const epoch = ++activeSelectionEpochRef.current;
      setIsLoadingConversation(true);
      try {
        const resp = await fetch(
          `/api/conversations/${encodeURIComponent(id)}/messages?limit=100`,
          {
            credentials: 'include',
            cache: 'no-store',
          },
        );
        if (activeSelectionEpochRef.current !== epoch) {
          return;
        }
        if (resp.ok) {
          const data = (await resp.json()) as {
            status?: string;
            messages?: Array<{
              id: string;
              role: 'user' | 'assistant' | 'system';
              content: string;
              taskIntent?: string;
              createdAtIso: string;
            }>;
          };
          if (data.status === 'ok' && Array.isArray(data.messages)) {
            hydratedMessagesIdsRef.current.add(id);
            const mapped: ChatMessage[] = data.messages
              .filter((m) => m.role === 'user' || m.role === 'assistant')
              .map((m) => ({
                id: m.id,
                role: m.role === 'user' ? 'user' : 'assistant',
                content: m.content,
                taskIntent: m.taskIntent,
                createdAtIso: m.createdAtIso,
                origin: m.role === 'user' ? 'local_user' : 'groq_live',
              }));
            setConversations((prev) =>
              prev.map((thread) =>
                thread.id === id ? { ...thread, messages: mapped } : thread,
              ),
            );
          }
        }
      } catch {
        // Keep current view without fabricating messages
      } finally {
        if (activeSelectionEpochRef.current === epoch) {
          setIsLoadingConversation(false);
        }
      }
    },
    [auth.authenticated, conversations, stopActiveStreaming],
  );

  const handleLogout = useCallback(() => {
    lastHydratedUserIdRef.current = null;
    handleSignedOutReset();
    void auth.logout();
  }, [auth, handleSignedOutReset]);

  useEffect(() => {
    document.documentElement.lang = language;
  }, [language]);

  useEffect(() => {
    try {
      window.localStorage.removeItem(DRAFT_STORAGE_KEY);
    } catch { /* No local storage */ }
  }, []);

  const activeConversation = useMemo(
    () => conversations.find((thread) => thread.id === activeConversationId) ?? null,
    [conversations, activeConversationId],
  );

  const filteredConversations = useMemo(() => {
    const clean = sanitizeSearchInput(searchQuery).toLowerCase();
    return conversations.filter((thread) => {
      const archivedMatch = showArchived ? Boolean(thread.archived) : !thread.archived;
      if (!archivedMatch) {
        return false;
      }
      if (!clean) {
        return true;
      }
      if (thread.title.toLowerCase().includes(clean)) {
        return true;
      }
      return thread.messages.some((msg) => msg.content.toLowerCase().includes(clean));
    });
  }, [conversations, searchQuery, showArchived]);

  const sendPrompt = useCallback(
    async (rawPrompt: string, targetConversationId?: string) => {
      const prompt = rawPrompt.trim();
      if (!prompt || isGenerating) {
        return;
      }

      if (auth.authenticated && /\b(?:submit|send) (?:my |the )?(?:cds )?application\b/i.test(prompt)) {
        intake.offer({});
        intake.offerChange(null);
        intake.show('Application');
        setComposerValue('');
        return;
      }
      if (auth.authenticated && /^(?:show |open |check )?(?:my )?(?:broker |staff |senfin )?(?:messages|notifications|inbox)[.?!]?$/i.test(prompt)) {
        setMessagesDialogOpen(true);
        setComposerValue('');
        return;
      }
      if (auth.authenticated && intake.ready && /^(?:please )?(?:delete|clear|remove|forget) my /i.test(prompt)) {
        const removal = prepareDraftChange(prompt, intake.draft);
        if (removal?.remove) {
          intake.offer({});
          intake.offerChange(removal);
          setComposerValue('');
          return;
        }
      }
      const scope = privacyIntent(prompt);
      if (scope || /^confirm delete my/i.test(prompt)) {
        setComposerValue('');
        if (!auth.authenticated) setAuthDialogOpen(true);
        else {
          if(scope==='draft'){
            intake.offer({});intake.offerChange(null);intake.manage('draft');intake.show('ClearDraft');
            return;
          }
          if (/^show/i.test(prompt)) intake.show('Review');
          intake.manage(scope ?? 'detail');
          setSettingsInitialTab('privacy');
          setSettingsOpen(true);
        }
        return;
      }
      if (auth.authenticated && auth.profile?.emailVerified && intake.ready) {
        if(/^(?:please |can you )?(?:fill(?: in| out)?|complete|prepare|generate|show|open|review) (?:my |the )?(?:cds )?(?:application|form)(?: for me)?[.!?]*$/i.test(prompt)){
          intake.offer({}); intake.offerChange(null); intake.show('Application');setComposerValue('');return;
        }
        if(intake.change && /^confirm[.!]?$/i.test(prompt)){
          if(intake.confirmChange()){intake.show('Review');setComposerValue('')}
          return;
        }
        const lookup = /^(?:show|read|what is|what's|do you remember|tell me) (?:me )?my (?:current )?(?:occupation|role|job title|employer|designation|employment status|nationality|name|full name|legal name|city|town|source of funds|investment objective)[?!.]?$/i.test(prompt);
        if (lookup) {
          intake.offer({});
          intake.offerChange(null);
          intake.show(/occupation|employer|job title|designation|role|employment status/i.test(prompt) ? 'employment' : 'Review');
          setComposerValue('');
          return;
        }
        const change = prepareDraftChange(prompt, intake.draft);
        if (change) {
          intake.offerChange(change);
          setComposerValue('');
          return;
        }
        if (/^(?:please )?use my nic address for correspondence/i.test(prompt)) {
          intake.show('correspondence_address');
          setComposerValue('');
          return;
        }
        if (/^(?:please )?(?:change|update|correct|edit) my .+? to\b/i.test(prompt)) {
          setPrivacyNotice(true);
          intake.show(reviewIntent(prompt) || 'Review');
          return;
        }
      }
      if (birthQuestion.test(prompt) && (/\d[./-]\d/.test(prompt) || /\b(?:my|i|me)\b/i.test(prompt))) {
        if (!auth.authenticated) setAuthDialogOpen(true);
        else {
          intake.offer({});
          intake.offerChange(null);
          intake.show('BirthDate');
        }
        if (!/\d/.test(prompt)) setComposerValue('');
        return;
      }
      const section = savedDetailsSection(prompt);
      if (section) {
        if (!auth.authenticated) setAuthDialogOpen(true);
        else {
          setAttachmentDialogOpen(false);
          intake.offer({});
          intake.offerChange(null);
          intake.show(section);
        }
        setComposerValue('');
        return;
      }
      if (privateChatValue(prompt)) {
        setPrivacyNotice(true);
        return;
      }
      if (auth.authenticated && auth.profile?.emailVerified) {
        if ((workflowBarData?.applicationId || Object.values(intake.draft).some(f=>f.value && !f.rejected)) &&
            /^(?:(?:please|help me|i want to|let me) )?(?:continue|resume|start|open|register|apply)(?: (?:for |my |a |the |new )*(?:cds )?(?:account|registration|application)(?: registration)?)?[.!?]*$/i.test(prompt)) {
          intake.show('Application');
          setComposerValue('');
          return;
        }
        if (/^(?:open|start|apply for) (?:a |my )?(?:cds account|cds application|registration)[.!]?$/i.test(prompt)) {
          intake.show(Object.values(intake.draft).some(field=>field.value && !field.rejected) || workflowBarData?.applicationId ? 'Application' : 'Prepare');
          setComposerValue('');
          return;
        }
        const found = understand(prompt, intake.draft);
        if (Object.keys(found).length) {
          intake.offer(found);
          return;
        }
        const mode = reviewIntent(prompt);
        if (mode) {
          setAttachmentDialogOpen(false);
          intake.show(mode === 'Readiness' ? 'Application' : mode);
          setComposerValue('');
          return;
        }
      }
      const nowIso = new Date().toISOString();
      let conversationId = targetConversationId ?? activeConversationId;
      const userMessageId = createClientId('msg-user');
      const assistantMessageId = createClientId('msg-assistant');

      const userMessage: ChatMessage = {
        id: userMessageId,
        role: 'user',
        content: prompt,
        createdAtIso: nowIso,
        origin: 'local_user',
      };

      const placeholderAssistant: ChatMessage = {
        id: assistantMessageId,
        role: 'assistant',
        content: '',
        createdAtIso: nowIso,
        origin: 'groq_live',
        isStreaming: true,
        toolActivities: [],
        uiParts: [],
        sources: [],
        suggestions: [],
      };

      let historyForRequest: Array<{ role: 'user' | 'assistant'; content: string }> = [];
      let pendingTaskForRequest: PendingTaskView | null = null;

      if (!conversationId) {
        let nextConversationId = createClientId('conv');
        if (auth.authenticated) {
          try {
            const createResp = await fetch('/api/conversations', {
              method: 'POST',
              credentials: 'include',
              headers: { 'Content-Type': 'application/json' },
              body: JSON.stringify({
                title: buildThreadTitle(prompt),
                category: 'general',
              }),
            });
            if (createResp.ok) {
              const created = (await createResp.json()) as {
                status?: string;
                conversation?: { id?: string } | null;
              };
              if (created.status === 'ok' && created.conversation?.id) {
                nextConversationId = created.conversation.id;
                hydratedMessagesIdsRef.current.add(nextConversationId);
              }
            }
          } catch {
            // Gracefully fall back to current-session ID if DB migration is pending
          }
        }
        conversationId = nextConversationId;
        const newThread: ConversationThread = {
          id: conversationId,
          title: buildThreadTitle(prompt),
          updatedAtLabel: 'Just now',
          updatedAtIso: nowIso,
          category: 'general',
          isPreviewSample: false,
          archived: false,
          pendingTask: null,
          messages: [userMessage, placeholderAssistant],
        };
        setConversations((prev) => [newThread, ...prev]);
        setActiveConversationId(conversationId);
        setShowArchived(false);
      } else {
        const existingThread = conversations.find((th) => th.id === conversationId);
        pendingTaskForRequest = existingThread?.pendingTask ?? null;
        historyForRequest = (existingThread?.messages ?? [])
          .filter((msg) => !msg.errorMessage && (msg.role === 'user' || msg.role === 'assistant'))
          .slice(-12)
          .map((msg) => ({
            role: msg.role as 'user' | 'assistant',
            content: msg.content,
          }));

        setConversations((prev) =>
          prev.map((thread) =>
            thread.id === conversationId
              ? {
                  ...thread,
                  updatedAtLabel: 'Just now',
                  updatedAtIso: nowIso,
                  messages: [...thread.messages, userMessage, placeholderAssistant],
                }
              : thread,
          ),
        );
      }

      lastSubmittedRef.current = { conversationId, prompt };
      setComposerValue('');
      setIsGenerating(true);

      const controller = new AbortController();
      abortControllerRef.current = controller;

      const patchAssistant = (updater: (msg: ChatMessage) => ChatMessage) => {
        setConversations((prev) =>
          prev.map((thread) =>
            thread.id === conversationId
              ? {
                  ...thread,
                  messages: thread.messages.map((msg) =>
                    msg.id === assistantMessageId ? updater(msg) : msg,
                  ),
                }
              : thread,
          ),
        );
      };

      try {
        const response = await fetch('/api/chat', {
          method: 'POST',
          credentials: 'include',
          headers: {
            'Content-Type': 'application/json',
            Accept: 'text/event-stream',
          },
          signal: controller.signal,
          body: JSON.stringify({
            conversationId,
            clientMessageId: userMessageId,
            message: prompt,
            preferredLanguage: language,
            onboardingActive: onboardingState.status === 'active',
            currentUiStage:
              onboardingState.status === 'idle' ? null : onboardingState.currentUiStage,
            pendingTask: pendingTaskForRequest,
            history: historyForRequest,
          }),
        });

        if (!response.ok) {
          const payload = (await response.json().catch(() => null)) as {
            error?: string;
            code?: string;
            guest?: GuestSessionInfo | null;
          } | null;
          if (payload?.guest) {
            auth.updateGuestStatusLocally(payload.guest);
          }
          if (response.status === 429 && payload?.code === 'GUEST_LIMIT_REACHED') {
            setAuthDialogOpen(true);
          }
          throw new Error(payload?.error || `Request failed with status ${response.status}.`);
        }

        const reader = response.body?.getReader();
        if (!reader) {
          throw new Error('Streaming response body unavailable.');
        }

        const decoder = new TextDecoder();
        let buffer = '';

        const handleSseChunk = (eventType: string, rawData: string) => {
          const data = JSON.parse(rawData) as Record<string, unknown>;
          if (eventType === 'meta') {
            patchAssistant((msg) => ({
              ...msg,
              taskIntent: typeof data.intentV2 === 'string' ? data.intentV2 : undefined,
              origin: (data.origin as ChatMessage['origin']) ?? msg.origin,
              intent: (data.intent as ChatMessage['intent']) ?? msg.intent,
            }));
          } else if (eventType === 'model') {
            patchAssistant(msg=>({...msg, thinking:data.active===true}));
          } else if (eventType === 'tool_start') {
            const act = data.activity as ToolActivityView;
            patchAssistant((msg) => ({
              ...msg,
              toolActivities: [...(msg.toolActivities ?? []), act],
            }));
          } else if (eventType === 'tool_end') {
            const act = data.activity as ToolActivityView;
            patchAssistant((msg) => ({
              ...msg,
              toolActivities: (msg.toolActivities ?? []).map((item) =>
                item.callId === act.callId ? act : item,
              ),
            }));
          } else if (eventType === 'token') {
            const delta = typeof data.delta === 'string' ? data.delta : '';
            if (delta) {
              patchAssistant((msg) => ({ ...msg, content: msg.content + delta }));
            }
          } else if (eventType === 'ui_part') {
            const block = data.block;
            patchAssistant((msg) => ({
              ...msg,
              uiParts: [...(msg.uiParts ?? []), block],
            }));
          } else if (eventType === 'sources') {
            const sources = (data.sources as SourceCitationView[]) ?? [];
            patchAssistant((msg) => ({ ...msg, sources }));
          } else if (eventType === 'suggestions') {
            const suggestions = (data.suggestions as SuggestedFollowUpView[]) ?? [];
            patchAssistant((msg) => ({ ...msg, suggestions }));
          } else if (eventType === 'done') {
            const guest = data.guest as GuestSessionInfo | null | undefined;
            if (guest) {
              auth.updateGuestStatusLocally(guest);
            }
            const resp = data.response as {
              reply?: string;
              intentV2?: string;
              persistenceStatus?: string;
              origin?: ChatMessage['origin'];
              intent?: ChatMessage['intent'];
              shouldActivateOnboarding?: boolean;
              shouldResumeOnboarding?: boolean;
              shouldPauseOnboarding?: boolean;
              pendingTask?: PendingTaskView | null;
            };
            if (resp.shouldActivateOnboarding) {
              setOnboardingState((prev) => activateOnboardingState(prev));
              setConversations((prev) =>
                prev.map((th) => (th.id === conversationId ? { ...th, category: 'onboarding' } : th)),
              );
              if (auth.authenticated) {
                void (async () => {
                  try {
                    const wfResp = await fetch('/api/applications/current', {
                      credentials: 'include',
                    });
                    if (!wfResp.ok) return;
                    const wfJson = (await wfResp.json()) as {
                      application?: { id: string } | null;
                      workflow?: {
                        rulesVersion: string;
                        stageId?: UiOnboardingStageId;
                        progress?: {
                          percentage: number;
                          stages: AuthoritativeWorkflowBarData['stages'];
                        };
                      };
                    };
                    if (wfJson.workflow?.progress) {
                      setWorkflowBarData({
                        applicationId: wfJson.application?.id ?? null,
                        rulesVersion: wfJson.workflow.rulesVersion,
                        percentage: wfJson.workflow.progress.percentage,
                        stages: wfJson.workflow.progress.stages,
                      });
                      if (wfJson.workflow.stageId) {
                        setOnboardingState((prev) =>
                          setOnboardingUiStage(prev, wfJson.workflow!.stageId!),
                        );
                      }
                    }
                  } catch {
                    // Fail safely without blocking chat
                  }
                })();
              }
            } else if (resp.shouldResumeOnboarding) {
              setOnboardingState((prev) => activateOnboardingState(prev));
            } else if (resp.shouldPauseOnboarding) {
              setOnboardingState((prev) => pauseOnboardingState(prev));
            }
            setConversations((prev) =>
              prev.map((th) =>
                th.id === conversationId
                  ? { ...th, pendingTask: resp.pendingTask ?? null }
                  : th,
              ),
            );
            patchAssistant((msg) => ({
              ...msg,
              content: msg.content || resp.reply || '',
              origin: resp.origin ?? msg.origin,
              intent: resp.intent ?? msg.intent,
              taskIntent: resp.intentV2 ?? msg.taskIntent,
              saveFailed: auth.authenticated && resp.persistenceStatus !== 'persisted',
              isStreaming: false,
            }));
          } else if (eventType === 'error') {
            const guest = data.guest as GuestSessionInfo | null | undefined;
            if (guest) {
              auth.updateGuestStatusLocally(guest);
            }
            throw new Error(typeof data.error === 'string' ? data.error : 'Stream interrupted.');
          }
        };

        while (true) {
          const { done, value } = await reader.read();
          if (done) {
            break;
          }
          buffer += decoder.decode(value, { stream: true });
          const frames = buffer.split('\n\n');
          buffer = frames.pop() ?? '';
          for (const frame of frames) {
            const lines = frame.split('\n');
            let evType = 'message';
            let dataStr = '';
            for (const line of lines) {
              if (line.startsWith('event:')) {
                evType = line.slice(6).trim();
              } else if (line.startsWith('data:')) {
                dataStr += line.slice(5).trim();
              }
            }
            if (dataStr) {
              handleSseChunk(evType, dataStr);
            }
          }
        }

        abortControllerRef.current = null;
        patchAssistant((msg) => ({ ...msg, isStreaming: false }));
        setIsGenerating(false);
      } catch (error) {
        abortControllerRef.current = null;
        if (error instanceof Error && error.name === 'AbortError') {
          setIsGenerating(false);
          return;
        }
        const message =
          error instanceof Error ? error.message : 'Unable to reach the server. Please try again.';

        patchAssistant((msg) => ({
          ...msg,
          isStreaming: false,
          errorMessage: msg.content ? undefined : message,
        }));
        setIsGenerating(false);
      }
    },
    [
      activeConversationId,
      auth,
      intake,
      conversations,
      isGenerating,
      language,
      onboardingState.currentUiStage,
      onboardingState.status,
    ],
  );

  const handleRetryLastError = useCallback(() => {
    const last = lastSubmittedRef.current;
    if (!last || isGenerating) {
      return;
    }
    setConversations((prev) =>
      prev.map((thread) =>
        thread.id === last.conversationId
          ? {
              ...thread,
              messages: thread.messages.filter((msg) => !msg.errorMessage),
            }
          : thread,
      ),
    );
    void sendPrompt(last.prompt, last.conversationId);
  }, [isGenerating, sendPrompt]);

  const handleRegenerateMessage = useCallback(
    (assistantMessageId: string) => {
      if (!activeConversation || isGenerating) {
        return;
      }
      const idx = activeConversation.messages.findIndex((m) => m.id === assistantMessageId);
      if (idx <= 0) {
        return;
      }
      const previousUser = [...activeConversation.messages.slice(0, idx)]
        .reverse()
        .find((m) => m.role === 'user');
      if (!previousUser) {
        return;
      }
      void sendPrompt(previousUser.content, activeConversation.id);
    },
    [activeConversation, isGenerating, sendPrompt],
  );

  const handleFeedback = useCallback((messageId: string, value: 'up' | 'down') => {
    setConversations((prev) =>
      prev.map((thread) => ({
        ...thread,
        messages: thread.messages.map((msg) =>
          msg.id === messageId
            ? { ...msg, feedback: msg.feedback === value ? null : value }
            : msg,
        ),
      })),
    );
  }, []);

  const handleRenameConversation = useCallback(
    (id: string, title: string) => {
      setConversations((prev) =>
        prev.map((thread) => (thread.id === id ? { ...thread, title } : thread)),
      );
      if (auth.authenticated && /^[0-9a-f-]{36}$/i.test(id)) {
        void fetch(`/api/conversations/${encodeURIComponent(id)}`, {
          method: 'PATCH',
          credentials: 'include',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ title }),
        }).catch(() => undefined);
      }
    },
    [auth.authenticated],
  );

  const handleToggleArchiveConversation = useCallback(
    (id: string) => {
      const target = conversations.find((th) => th.id === id);
      const nextArchived = target ? !target.archived : true;
      setConversations((prev) =>
        prev.map((thread) =>
          thread.id === id ? { ...thread, archived: nextArchived } : thread,
        ),
      );
      if (id === activeConversationId) {
        setActiveConversationId(null);
      }
      if (auth.authenticated && /^[0-9a-f-]{36}$/i.test(id)) {
        void fetch(`/api/conversations/${encodeURIComponent(id)}`, {
          method: 'PATCH',
          credentials: 'include',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ isArchived: nextArchived }),
        }).catch(() => undefined);
      }
    },
    [activeConversationId, auth.authenticated, conversations],
  );

  const closeIntake = intake.show;
  const clearProposal = intake.offer;
  const clearChange = intake.offerChange;
  const handleNewChat = useCallback(() => {
    stopActiveStreaming();
    setActiveConversationId(null);
    closeIntake('');
    clearProposal({});
    clearChange(null);
  }, [stopActiveStreaming, closeIntake, clearProposal, clearChange]);

  const handleDeleteConversation = useCallback(
    (id: string) => {
      if (id === activeConversationId) {
        stopActiveStreaming();
        setActiveConversationId(null);
      }
      setConversations((prev) => prev.filter((thread) => thread.id !== id));
      if (auth.authenticated && /^[0-9a-f-]{36}$/i.test(id)) {
        void fetch(`/api/conversations/${encodeURIComponent(id)}`, {
          method: 'DELETE',
          credentials: 'include',
        }).catch(() => undefined);
      }
    },
    [activeConversationId, auth.authenticated, stopActiveStreaming],
  );

  const handleMainScroll = useCallback(() => {
    const el = mainScrollRef.current;
    if (!el) {
      return;
    }
    const distanceFromBottom = el.scrollHeight - el.scrollTop - el.clientHeight;
    setShowScrollBottom(distanceFromBottom > 160);
  }, []);

  const scrollToBottom = useCallback(() => {
    mainScrollRef.current?.scrollTo({
      top: mainScrollRef.current.scrollHeight,
      behavior: matchMedia('(prefers-reduced-motion: reduce)').matches ? 'auto' : 'smooth',
    });
  }, []);

  const contextualStatus =
    onboardingState.status === 'active'
      ? 'Registration in progress'
      : onboardingState.status === 'paused'
        ? 'Paused'
        : null;

  return (
    <div className="flex h-dvh w-full overflow-hidden bg-background text-foreground">
      <a
        href="#main-content"
        className="sr-only focus:not-sr-only focus:fixed focus:top-3 focus:left-3 focus:z-[60] focus:rounded-lg focus:bg-primary focus:px-3 focus:py-2 focus:text-xs focus:font-semibold focus:text-primary-foreground focus:shadow-lg"
      >
        Skip to main content
      </a>
      <Sidebar
        desktopOpen={desktopSidebarOpen}
        mobileOpen={mobileDrawerOpen}
        onMobileOpenChange={setMobileDrawerOpen}
        conversations={filteredConversations}
        activeConversationId={activeConversationId}
        searchQuery={searchQuery}
        showArchived={showArchived}
        isLoadingHistory={isLoadingHistory}
        t={t}
        onSearchChange={setSearchQuery}
        onToggleShowArchived={() => setShowArchived((prev) => !prev)}
        onNewChat={handleNewChat}
        onSelectConversation={(id) => {
          void handleSelectConversation(id);
        }}
        onRenameConversation={handleRenameConversation}
        onToggleArchiveConversation={handleToggleArchiveConversation}
        onDeleteConversation={handleDeleteConversation}
        onOpenSettings={() => {
          setSettingsInitialTab('profile');
          setSettingsOpen(true);
        }}
        onOpenHelp={() => setHelpOpen(true)}
      />

      <div className="relative flex min-w-0 flex-1 flex-col overflow-hidden bg-background">
        <TopBar
          conversationTitle={activeConversation?.title ?? null}
          contextualStatus={contextualStatus}
          desktopSidebarOpen={desktopSidebarOpen}
          onToggleDesktopSidebar={() => setDesktopSidebarOpen((prev) => !prev)}
          onOpenMobileDrawer={() => setMobileDrawerOpen(true)}
          onNewChat={handleNewChat}
          authState={auth.authState}
          authenticated={auth.authenticated}
          profile={auth.profile}
          profileSyncStatus={auth.profileSyncStatus}
          profileSyncNotice={auth.profileSyncNotice}
          isRetryingSync={auth.isRetryingSync}
          onRetryProfileSync={() => void auth.retryProfileSync()}
          guest={auth.guest}
          notifications={applicationId ? inbox.notifications : notifications}
          notificationPreferences={notificationPreferences}
          onUpdateNotificationPreferences={(patch) =>
            setNotificationPreferences((prev) => ({ ...prev, ...patch }))
          }
          onMarkAllNotificationsRead={() => applicationId ? inbox.notifications.filter(item => !item.read).forEach(item => void inbox.mark(item.id)) :
            setNotifications((prev) => prev.map((item) => ({ ...item, read: true })))
          }
          onMarkNotificationRead={(id) => applicationId ? void inbox.mark(id) :
            setNotifications((prev) =>
              prev.map((item) => (item.id === id ? { ...item, read: true } : item)),
            )
          }
          onArchiveNotification={(id) => applicationId ? void inbox.mark(id,true) :
            setNotifications((prev) =>
              prev.map((item) => (item.id === id ? { ...item, archived: true } : item)),
            )
          }
          onOpenMessages={() => setMessagesDialogOpen(true)}
          theme={theme}
          onToggleTheme={toggleTheme}
          language={language}
          onLanguageChange={(nextLang) => {
            setLanguage(nextLang);
            if (auth.authenticated) {
              void auth.updateProfile({ preferredLanguage: nextLang });
            }
          }}
          onOpenSignIn={() => setAuthDialogOpen(true)}
          onOpenSettings={() => {
            setSettingsInitialTab('profile');
            setSettingsOpen(true);
          }}
          onOpenPrivacy={() => {
            setSettingsInitialTab('privacy');
            setSettingsOpen(true);
          }}
          onOpenSystemReadiness={() => setSystemReadinessOpen(true)}
          onOpenCorrections={() => setCorrectionsOpen(true)}
          onLogout={handleLogout}
          t={t}
        />


        <main
          id="main-content"
          tabIndex={-1}
          ref={mainScrollRef}
          onScroll={handleMainScroll}
          className="senfin-scroll flex min-h-0 flex-1 flex-col overflow-y-auto overflow-x-hidden focus:outline-none"
        >
          {activeConversation ? (
            <MessageList
              messages={activeConversation.messages}
              renderTask={intent => <ChatTask intent={intent} t={t} hasDraft={Boolean(workflowBarData?.applicationId)}
                renderPanel={kind => (
                  <Suspense fallback={<p>Loading…</p>}>
                    {kind === 'documents' ? (
                      <button className="rounded-xl bg-primary px-4 py-2 text-primary-foreground" onClick={()=>setAttachmentDialogOpen(true)}>Add documents</button>
                    ) : (
                      <QuestionnaireDialog inline open onOpenChange={setQuestionnaireOpen}
                        language="en" authenticated={auth.authenticated}
                        emailVerified={Boolean(auth.profile?.emailVerified)} applicationId={workflowBarData?.applicationId ?? null}
                        onOpenSignIn={() => setAuthDialogOpen(true)} />
                    )}
                  </Suspense>
                )}
                onAction={action => {
                  switch (action) {
                    case 'sign_in': return setAuthDialogOpen(true);
                    case 'document_upload':
                    case 'document_status':
                    case 'document_requirements':
                    case 'extraction_status': return setAttachmentDialogOpen(true);
                    case 'application_submission': return intake.show('Application');
                    case 'application_review':
                    case 'application_status': return intake.show('Application');
                    case 'staff_messages':
                    case 'notifications': return setMessagesDialogOpen(true);
                    case 'correction_requests': return setMessagesDialogOpen(true);
                    case 'human_support': return setHelpOpen(true);
                    case 'authentication_help':
                    case 'profile_management':
                    case 'memory_management':
                      setSettingsInitialTab(action === 'memory_management' ? 'privacy' : 'profile');
                      return setSettingsOpen(true);
                    default: return intake.show('Review');
                  }
                }}
                onStart={startApplication}
              />}
              isLoadingConversation={isLoadingConversation}
              t={t}
              onRetryLastError={handleRetryLastError}
              onRegenerateMessage={handleRegenerateMessage}
              onFeedback={handleFeedback}
              onAskAiToExplain={(text) =>
                void sendPrompt(`Please explain this staff message simply: "${text}"`)
              }
              onSelectSuggestion={(prompt) => void sendPrompt(prompt)}
              onOpenQuestionnaire={() => intake.show('Application')}
              onOpenMessages={() => setMessagesDialogOpen(true)}
            />
          ) : (
            <WelcomeScreen
              t={t}
              language={language}
              onLanguageChange={(nextLang) => {
                setLanguage(nextLang);
                if (auth.authenticated) {
                  void auth.updateProfile({ preferredLanguage: nextLang });
                }
              }}
              authenticated={auth.authenticated}
              authenticatedDisplayName={auth.authenticated ? auth.profile?.displayName : null}
              onResume={auth.profile?.emailVerified ? () => intake.show(workflowBarData?.applicationId ? 'Application' : Object.values(intake.draft).some(field=>field.value)?'Review':'Prepare') : undefined}
              hasSavedDraft={!!workflowBarData?.applicationId || Object.values(intake.draft).some(field=>field.value)}
              contextualSuggestions={auth.context?.suggestions ?? null}
              onSelectPrompt={(prompt) => void sendPrompt(prompt)}
            />
          )}
          <IntakePanel applicationId={applicationId} live={documentUploadsEnabled}
            brokerStatus={inbox.status} onSubmitted={inbox.reload} onMessages={() => setMessagesDialogOpen(true)}
            startApplication={startApplication} language={language} onAccepted={() => setComposerValue('')} documents={() => setAttachmentDialogOpen(true)}
          />
        </main>

        {showScrollBottom && (
          <button
            type="button"
            onClick={scrollToBottom}
            aria-label={t.scrollToBottom}
            className="absolute right-4 bottom-24 z-10 inline-flex h-9 w-9 items-center justify-center rounded-full border border-border bg-surface-elevated text-foreground shadow-sm transition-colors hover:bg-muted focus-visible:outline-2 focus-visible:outline-ring sm:right-8 cursor-pointer"
          >
            <ArrowDown className="h-4 w-4" aria-hidden="true" />
          </button>
        )}

        {privacyNotice&&<p className="mx-auto max-w-lg px-3 text-sm" role="alert">Message held. Use the private CDS draft for identifiers, or the verification form for codes. <button className="underline" onClick={()=>{setComposerValue('');setPrivacyNotice(false);}}>Clear</button></p>}
        <MessageComposer
          value={composerValue}
          onChange={v=>{setPrivacyNotice(false);intake.offer({});if(!'confirm'.startsWith(v.trim().toLowerCase()))intake.offerChange(null);setComposerValue(v);}}
          onSubmit={() => void sendPrompt(composerValue)}
          onStop={stopActiveStreaming}
          onAttachmentBlocked={() => setAttachmentDialogOpen(true)}
          isGenerating={isGenerating}
          t={t}
        />
      </div>

      <AuthDialog
        open={authDialogOpen}
        onOpenChange={setAuthDialogOpen}
        supabaseAuthConfigured={auth.supabaseAuthConfigured}
        standaloneAppUrl={auth.standaloneAppUrl}
        isInIframe={auth.isInIframe}
        isStartingOAuth={auth.isStartingOAuth}
        authError={auth.authError}
        sessionFailed={auth.status === "error"}
        onRetrySession={() => void auth.refreshAuthState()}
        guest={auth.guest}
        onContinueWithGoogle={() => void auth.startGoogleSignIn()}
        onClearError={auth.clearAuthError}
      />

      <Suspense fallback={null}>
        {systemReadinessOpen && (
          <SystemReadinessDialog
            open={systemReadinessOpen}
            onOpenChange={setSystemReadinessOpen}
          />
        )}

        {auth.authenticated && auth.profile?.emailVerified || attachmentDialogOpen ? (
          <DocumentCollectionDialog
            key={intake.epoch + ':' + applicationId}
            startApplication={startApplication}
            open={attachmentDialogOpen}
            onOpenChange={setAttachmentDialogOpen}
            authenticated={auth.authenticated}
            emailVerified={Boolean(auth.profile?.emailVerified)}
            applicationId={workflowBarData?.applicationId ?? null}
            uploadsEnabled={documentUploadsEnabled}
            onOpenProfile={() => {
              setAttachmentDialogOpen(false);
              setSettingsInitialTab('profile');
              setSettingsOpen(true);
            }}
            language={language}
            onOpenSignIn={() => {
              setAttachmentDialogOpen(false);
              setAuthDialogOpen(true);
            }}
            onOpenReadiness={() => {
              setAttachmentDialogOpen(false);
              setSystemReadinessOpen(true);
            }}
          />
        ) : null}

        {questionnaireOpen && (
          <QuestionnaireDialog
            open={questionnaireOpen}
            onOpenChange={setQuestionnaireOpen}
            language="en"
            authenticated={auth.authenticated}
            emailVerified={Boolean(auth.profile?.emailVerified)}
            applicationId={workflowBarData?.applicationId ?? null}
            onOpenSignIn={() => {
              setQuestionnaireOpen(false);
              setAuthDialogOpen(true);
            }}
          />
        )}

        {readinessOpen && (
          <ReadinessDialog
            open={readinessOpen}
            onOpenChange={setReadinessOpen}
            language={language}
            onLanguageChange={(nextLang) => {
              setLanguage(nextLang);
              if (auth.authenticated) {
                void auth.updateProfile({ preferredLanguage: nextLang });
              }
            }}
            authenticated={auth.authenticated}
            applicationId={workflowBarData?.applicationId ?? null}
            onOpenQuestionnaire={() => {
              setReadinessOpen(false);
              setQuestionnaireOpen(true);
            }}
            onOpenFinalReview={() => {
              setReadinessOpen(false);
              setFinalReviewOpen(true);
            }}
          />
        )}

        {finalReviewOpen && (
          <FinalReviewDialog
            open={finalReviewOpen}
            onOpenChange={setFinalReviewOpen}
            language={language}
            onLanguageChange={(nextLang) => {
              setLanguage(nextLang);
              if (auth.authenticated) {
                void auth.updateProfile({ preferredLanguage: nextLang });
              }
            }}
            authenticated={auth.authenticated}
          />
        )}

        {messagesDialogOpen && (
          <CustomerInbox key={applicationId} application={applicationId} inbox={inbox}
            close={() => setMessagesDialogOpen(false)} />
        )}

        {correctionsOpen && (
          <CorrectionsDialog
            open={correctionsOpen}
            onOpenChange={setCorrectionsOpen}
            language={language}
            onLanguageChange={(nextLang) => {
              setLanguage(nextLang);
              if (auth.authenticated) {
                void auth.updateProfile({ preferredLanguage: nextLang });
              }
            }}
            authenticated={auth.authenticated}
            onOpenSignIn={() => {
              setCorrectionsOpen(false);
              setAuthDialogOpen(true);
            }}
          />
        )}

        {settingsOpen && (
          <SettingsDialog
            open={settingsOpen}
            onOpenChange={setSettingsOpen}
            initialTab={settingsInitialTab}
            authState={auth.authState}
            authenticated={auth.authenticated}
            profile={auth.profile}
            profileSyncStatus={auth.profileSyncStatus}
            profileSyncNotice={auth.profileSyncNotice}
            isRetryingSync={auth.isRetryingSync}
            onRetryProfileSync={() => void auth.retryProfileSync()}
            themePreference={preference}
            onThemePreferenceChange={setPreference}
            language={language}
            onLanguageChange={setLanguage}
            onSaveProfile={auth.updateProfile}
            onOpenSignIn={() => setAuthDialogOpen(true)}
            onLogout={handleLogout}
            onRefreshAuthState={auth.refreshAuthState}
            onClearDraft={() => setComposerValue('')}
            onOpenSystemReadiness={() => setSystemReadinessOpen(true)}
            t={t}
          />
        )}

        {helpOpen && (
          <HelpDialog
            open={helpOpen}
            onOpenChange={setHelpOpen}
            onOpenReadiness={() => setSystemReadinessOpen(true)}
          />
        )}
      </Suspense>
    </div>
  );
}

export default function App() {
  return (
    <QueryClientProvider client={queryClient}>
      <TooltipProvider delayDuration={250}>
        <AuthProvider>
          <IntakeProvider><SenfinAssistantWorkspace /></IntakeProvider>
        </AuthProvider>
      </TooltipProvider>
    </QueryClientProvider>
  );
}

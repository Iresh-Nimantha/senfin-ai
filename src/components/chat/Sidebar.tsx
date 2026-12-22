import { useState } from 'react';
import * as DialogPrimitive from '@radix-ui/react-dialog';
import { AnimatePresence, motion } from 'motion/react';
import {
  Archive,
  ArchiveRestore,
  Check,
  HelpCircle,
  MessageSquarePlus,
  MoreHorizontal,
  Pencil,
  Search,
  Settings,
  Trash2,
  X,
} from 'lucide-react';
import { SenfinMark } from '@/src/components/brand/SenfinMark';
import { Button } from '@/src/components/ui/button';
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogHeader,
  DialogTitle,
} from '@/src/components/ui/dialog';
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuTrigger,
} from '@/src/components/ui/dropdown-menu';
import { Input } from '@/src/components/ui/input';
import { Skeleton } from '@/src/components/ui/skeleton';
import { groupConversationsByDate } from '@/src/lib/chat/grouping';
import type { ConversationThread } from '@/src/lib/chat/types';
import type { UiDictionary } from '@/src/lib/i18n/dictionaries';
import { cn } from '@/src/lib/utils';

interface SidebarContentProps {
  conversations: ConversationThread[];
  activeConversationId: string | null;
  searchQuery: string;
  showArchived: boolean;
  isLoadingHistory: boolean;
  t: UiDictionary;
  onSearchChange: (value: string) => void;
  onToggleShowArchived: () => void;
  onNewChat: () => void;
  onSelectConversation: (id: string) => void;
  onRenameConversation: (id: string, title: string) => void;
  onToggleArchiveConversation: (id: string) => void;
  onRequestDeleteConversation: (thread: ConversationThread) => void;
  onOpenSettings: () => void;
  onOpenHelp: () => void;
  onCloseMobile?: () => void;
}

function SidebarBody({
  conversations,
  activeConversationId,
  searchQuery,
  showArchived,
  isLoadingHistory,
  t,
  onSearchChange,
  onToggleShowArchived,
  onNewChat,
  onSelectConversation,
  onRenameConversation,
  onToggleArchiveConversation,
  onRequestDeleteConversation,
  onOpenSettings,
  onOpenHelp,
  onCloseMobile,
}: SidebarContentProps) {
  const [renamingId, setRenamingId] = useState<string | null>(null);
  const [renameDraft, setRenameDraft] = useState('');

  const grouped = groupConversationsByDate(conversations);

  const commitRename = () => {
    if (renamingId && renameDraft.trim()) {
      onRenameConversation(renamingId, renameDraft.trim());
    }
    setRenamingId(null);
    setRenameDraft('');
  };

  return (
    <div className="flex h-full min-h-0 flex-col bg-surface text-foreground">
      <div className="flex items-center justify-between gap-2 px-3 pt-3 pb-2">
        <div className="flex min-w-0 items-center gap-2.5">
          <SenfinMark className="h-7 w-7 rounded-md" />
          <span className="truncate text-sm font-semibold tracking-tight text-foreground">
            Senfin AI
          </span>
        </div>
        {onCloseMobile && (
          <button
            type="button"
            onClick={onCloseMobile}
            aria-label="Close navigation menu"
            className="inline-flex h-10 w-10 items-center justify-center rounded-lg text-muted-foreground transition-colors hover:bg-muted hover:text-foreground focus-visible:outline-2 focus-visible:outline-ring lg:hidden cursor-pointer"
          >
            <X className="h-4 w-4" aria-hidden="true" />
          </button>
        )}
      </div>

      <div className="px-3 pb-2">
        <Button
          onClick={() => {
            onNewChat();
            onCloseMobile?.();
          }}
          variant="outline"
          className="h-10 w-full justify-start gap-2 rounded-xl bg-background text-xs font-medium hover:bg-accent hover:text-accent-foreground"
        >
          <MessageSquarePlus className="h-4 w-4 text-primary" aria-hidden="true" />
          {t.newChat}
        </Button>
      </div>

      <div className="px-3 pb-2.5">
        <div className="relative">
          <Search
            className="pointer-events-none absolute top-1/2 left-2.5 h-3.5 w-3.5 -translate-y-1/2 text-muted-foreground"
            aria-hidden="true"
          />
          <Input
            type="search"
            value={searchQuery}
            onChange={(event) => onSearchChange(event.target.value)}
            placeholder={t.searchPlaceholder}
            aria-label={t.searchPlaceholder}
            className="h-9 rounded-xl bg-background pr-8 pl-8 text-xs"
          />
          {searchQuery && (
            <button
              type="button"
              onClick={() => onSearchChange('')}
              aria-label={t.clearSearch}
              className="absolute top-1/2 right-1.5 inline-flex h-6 w-6 -translate-y-1/2 items-center justify-center rounded text-muted-foreground hover:bg-muted hover:text-foreground focus-visible:outline-2 focus-visible:outline-ring cursor-pointer"
            >
              <X className="h-3.5 w-3.5" aria-hidden="true" />
            </button>
          )}
        </div>
      </div>

      <div className="senfin-scroll min-h-0 flex-1 overflow-y-auto px-2 pb-3 space-y-3">
        <div className="flex items-center justify-between px-2">
          <span className="text-[11px] font-medium text-muted-foreground">
            {showArchived ? t.archivedConversations : t.recentConversations}
          </span>
          <button
            type="button"
            onClick={onToggleShowArchived}
            className="text-[11px] font-medium text-primary hover:underline underline-offset-2 cursor-pointer"
          >
            {showArchived ? t.showActive : t.showArchived}
          </button>
        </div>

        {isLoadingHistory ? (
          <div className="space-y-2 px-2 py-1" aria-label="Loading conversations">
            <Skeleton className="h-9 w-full rounded-lg" />
            <Skeleton className="h-9 w-5/6 rounded-lg" />
            <Skeleton className="h-9 w-full rounded-lg" />
          </div>
        ) : grouped.length === 0 ? (
          <div className="rounded-xl border border-dashed border-border px-3 py-5 text-center">
            <p className="text-xs font-medium text-foreground">
              {searchQuery ? t.searchEmptyTitle : showArchived ? 'No archived chats' : 'No conversations yet'}
            </p>
            <p className="mt-1 text-[11px] leading-relaxed text-muted-foreground">
              {searchQuery
                ? t.searchEmptySubtitle
                : showArchived
                  ? 'Archived conversations will appear here.'
                  : 'Start a chat and your saved history will appear here.'}
            </p>
            {searchQuery && (
              <button
                type="button"
                onClick={() => onSearchChange('')}
                className="mt-2.5 text-xs font-medium text-primary underline underline-offset-2 cursor-pointer"
              >
                {t.clearSearch}
              </button>
            )}
          </div>
        ) : (
          grouped.map(({ bucket, items }) => (
            <div key={bucket} className="space-y-0.5">
              <p className="px-2 pt-1 pb-0.5 text-[11px] font-medium text-muted-foreground/80">
                {t.groups[bucket]}
              </p>
              <ul className="space-y-0.5">
                {items.map((thread) => {
                  const isActive = thread.id === activeConversationId;
                  const isRenaming = renamingId === thread.id;
                  return (
                    <li key={thread.id} className="group relative flex items-center">
                      {isRenaming ? (
                        <form
                          onSubmit={(e) => {
                            e.preventDefault();
                            commitRename();
                          }}
                          className="flex w-full items-center gap-1 px-1 py-1"
                        >
                          <Input
                            value={renameDraft}
                            onChange={(e) => setRenameDraft(e.target.value)}
                            aria-label="Rename conversation title"
                            autoFocus
                            className="h-8 flex-1 text-xs"
                            onKeyDown={(e) => {
                              if (e.key === 'Escape') {
                                setRenamingId(null);
                              }
                            }}
                          />
                          <button
                            type="submit"
                            aria-label="Save new title"
                            className="inline-flex h-8 w-8 shrink-0 items-center justify-center rounded-md bg-primary text-primary-foreground cursor-pointer"
                          >
                            <Check className="h-3.5 w-3.5" aria-hidden="true" />
                          </button>
                        </form>
                      ) : (
                        <>
                          <button
                            type="button"
                            onClick={() => {
                              onSelectConversation(thread.id);
                              onCloseMobile?.();
                            }}
                            aria-current={isActive ? 'page' : undefined}
                            className={cn(
                              'flex w-full min-w-0 flex-col rounded-lg px-2.5 py-2 pr-9 text-left transition-colors focus-visible:outline-2 focus-visible:outline-ring cursor-pointer',
                              isActive
                                ? 'bg-accent text-accent-foreground'
                                : 'text-foreground hover:bg-muted',
                            )}
                          >
                            <span className="truncate text-[13px] font-medium leading-snug">
                              {thread.title}
                            </span>
                            <span
                              className={cn(
                                'mt-0.5 truncate text-[11px]',
                                isActive ? 'text-accent-foreground/75' : 'text-muted-foreground',
                              )}
                            >
                              {thread.updatedAtLabel}
                            </span>
                          </button>

                          <DropdownMenu>
                            <DropdownMenuTrigger asChild>
                              <button
                                type="button"
                                aria-label={`Options for ${thread.title}`}
                                className="absolute right-1 inline-flex h-8 w-8 items-center justify-center rounded-md text-muted-foreground opacity-80 transition-opacity hover:bg-background hover:text-foreground focus-visible:opacity-100 focus-visible:outline-2 focus-visible:outline-ring lg:h-7 lg:w-7 lg:opacity-0 lg:group-hover:opacity-100 data-[state=open]:opacity-100 cursor-pointer"
                              >
                                <MoreHorizontal className="h-3.5 w-3.5" aria-hidden="true" />
                              </button>
                            </DropdownMenuTrigger>
                            <DropdownMenuContent align="end" className="w-40">
                              <DropdownMenuItem
                                onSelect={() => {
                                  setRenamingId(thread.id);
                                  setRenameDraft(thread.title);
                                }}
                              >
                                <Pencil className="h-3.5 w-3.5" aria-hidden="true" />
                                {t.rename}
                              </DropdownMenuItem>
                              <DropdownMenuItem
                                onSelect={() => onToggleArchiveConversation(thread.id)}
                              >
                                {thread.archived ? (
                                  <>
                                    <ArchiveRestore className="h-3.5 w-3.5" aria-hidden="true" />
                                    {t.unarchive}
                                  </>
                                ) : (
                                  <>
                                    <Archive className="h-3.5 w-3.5" aria-hidden="true" />
                                    {t.archive}
                                  </>
                                )}
                              </DropdownMenuItem>
                              <DropdownMenuItem
                                onSelect={() => onRequestDeleteConversation(thread)}
                                className="text-destructive focus:text-destructive"
                              >
                                <Trash2 className="h-3.5 w-3.5" aria-hidden="true" />
                                {t.delete}
                              </DropdownMenuItem>
                            </DropdownMenuContent>
                          </DropdownMenu>
                        </>
                      )}
                    </li>
                  );
                })}
              </ul>
            </div>
          ))
        )}
      </div>

      <div className="border-t border-border p-2.5 space-y-0.5">
        <button
          type="button"
          onClick={() => {
            onOpenSettings();
            onCloseMobile?.();
          }}
          className="flex min-h-[40px] w-full items-center gap-2.5 rounded-lg px-2.5 py-2 text-xs font-medium text-foreground transition-colors hover:bg-muted focus-visible:outline-2 focus-visible:outline-ring cursor-pointer"
        >
          <Settings className="h-4 w-4 text-muted-foreground shrink-0" aria-hidden="true" />
          <span className="truncate">{t.settings}</span>
        </button>

        <button
          type="button"
          onClick={() => {
            onOpenHelp();
            onCloseMobile?.();
          }}
          className="flex min-h-[40px] w-full items-center gap-2.5 rounded-lg px-2.5 py-2 text-xs font-medium text-muted-foreground transition-colors hover:bg-muted hover:text-foreground focus-visible:outline-2 focus-visible:outline-ring cursor-pointer"
        >
          <HelpCircle className="h-4 w-4 shrink-0" aria-hidden="true" />
          <span className="truncate">{t.helpAndSupport}</span>
        </button>
      </div>
    </div>
  );
}

interface SidebarProps
  extends Omit<SidebarContentProps, 'onCloseMobile' | 'onRequestDeleteConversation'> {
  desktopOpen: boolean;
  mobileOpen: boolean;
  onMobileOpenChange: (open: boolean) => void;
  onDeleteConversation: (id: string) => void;
}

const SIDEBAR_TRANSITION = {
  duration: 0.28,
  ease: [0.22, 1, 0.36, 1] as const,
};

export function Sidebar({
  desktopOpen,
  mobileOpen,
  onMobileOpenChange,
  onDeleteConversation,
  t,
  ...rest
}: SidebarProps) {
  const [pendingDelete, setPendingDelete] = useState<ConversationThread | null>(null);

  return (
    <>
      <motion.aside
        aria-label="Conversation sidebar"
        initial={false}
        animate={{
          width: desktopOpen ? 260 : 0,
          borderRightWidth: desktopOpen ? 1 : 0,
        }}
        transition={SIDEBAR_TRANSITION}
        className="hidden h-full shrink-0 border-r border-border bg-surface lg:block overflow-hidden"
        style={{ willChange: 'width' }}
        aria-hidden={!desktopOpen}
      >
        <motion.div
          initial={false}
          animate={{
            x: desktopOpen ? 0 : -18,
            opacity: desktopOpen ? 1 : 0,
          }}
          transition={SIDEBAR_TRANSITION}
          className="h-full w-[260px]"
          style={{ pointerEvents: desktopOpen ? 'auto' : 'none' }}
        >
          <SidebarBody
            {...rest}
            t={t}
            onRequestDeleteConversation={setPendingDelete}
          />
        </motion.div>
      </motion.aside>

      <DialogPrimitive.Root open={mobileOpen} onOpenChange={onMobileOpenChange}>
        <AnimatePresence>
          {mobileOpen && (
            <DialogPrimitive.Portal forceMount>
              <DialogPrimitive.Overlay asChild forceMount>
                <motion.div
                  initial={{ opacity: 0 }}
                  animate={{ opacity: 1 }}
                  exit={{ opacity: 0 }}
                  transition={{ duration: 0.22, ease: [0.22, 1, 0.36, 1] }}
                  className="fixed inset-0 z-40 bg-black/40 backdrop-blur-[2px] lg:hidden"
                />
              </DialogPrimitive.Overlay>
              <DialogPrimitive.Content
                asChild
                forceMount
                aria-label="Conversation navigation"
              >
                <motion.div
                  initial={{ x: '-100%' }}
                  animate={{ x: 0 }}
                  exit={{ x: '-100%' }}
                  transition={SIDEBAR_TRANSITION}
                  className="fixed inset-y-0 left-0 z-50 w-[min(300px,86vw)] border-r border-border bg-surface shadow-2xl focus:outline-none lg:hidden"
                  style={{ willChange: 'transform' }}
                >
                  <DialogPrimitive.Title className="sr-only">
                    Senfin Assistant Navigation
                  </DialogPrimitive.Title>
                  <DialogPrimitive.Description className="sr-only">
                    Browse conversation history, manage chats, or open settings.
                  </DialogPrimitive.Description>
                  <SidebarBody
                    {...rest}
                    t={t}
                    onRequestDeleteConversation={setPendingDelete}
                    onCloseMobile={() => onMobileOpenChange(false)}
                  />
                </motion.div>
              </DialogPrimitive.Content>
            </DialogPrimitive.Portal>
          )}
        </AnimatePresence>
      </DialogPrimitive.Root>

      {/* Delete confirmation dialog */}
      <Dialog
        open={Boolean(pendingDelete)}
        onOpenChange={(open) => {
          if (!open) setPendingDelete(null);
        }}
      >
        <DialogContent className="max-w-sm">
          <DialogHeader>
            <DialogTitle>{t.confirmDeleteTitle}</DialogTitle>
            <DialogDescription>
              {t.confirmDeleteBody}{' '}
              {pendingDelete && (
                <strong className="text-foreground">“{pendingDelete.title}”</strong>
              )}
            </DialogDescription>
          </DialogHeader>
          <div className="mt-4 flex justify-end gap-2">
            <Button variant="outline" size="sm" onClick={() => setPendingDelete(null)}>
              {t.cancel}
            </Button>
            <Button
              variant="destructive"
              size="sm"
              onClick={() => {
                if (pendingDelete) {
                  onDeleteConversation(pendingDelete.id);
                }
                setPendingDelete(null);
              }}
            >
              {t.delete}
            </Button>
          </div>
        </DialogContent>
      </Dialog>
    </>
  );
}

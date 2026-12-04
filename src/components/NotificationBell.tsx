import React, { useEffect, useMemo, useRef, useState } from 'react';
import { User } from 'firebase/auth';
import {
  AlertCircle,
  AlertTriangle,
  Bell,
  Check,
  CheckCheck,
  Info,
  Loader2,
  Megaphone,
  Send,
  Trash2,
  Users,
  User as UserIcon,
  X,
} from 'lucide-react';
import { isSystemAdminEmail } from '../constants/admin';
import {
  TeacherDirectoryEntry,
  appendAuditLog,
  listTeacherDirectory,
} from '../services/adminPortal';
import {
  AdminAnnouncement,
  AnnouncementPriority,
  AnnouncementTargetScope,
  createAnnouncement,
  deleteAnnouncement,
  markAllAnnouncementsRead,
  markAnnouncementRead,
  subscribeAnnouncementsForUser,
  subscribeNotificationReads,
} from '../services/notifications';
import { UserProfileData } from '../services/userProfile';

interface NotificationBellProps {
  user: User;
  userProfile: UserProfileData | null;
  isAdmin: boolean;
}

function formatKhmerRelativeTime(ms: number): string {
  const diffSec = Math.max(0, Math.floor((Date.now() - ms) / 1000));
  if (diffSec < 60) return 'ថ្មីៗនេះ';
  const diffMin = Math.floor(diffSec / 60);
  if (diffMin < 60) return `${diffMin} នាទីមុន`;
  const diffHour = Math.floor(diffMin / 60);
  if (diffHour < 24) return `${diffHour} ម៉ោងមុន`;
  const diffDay = Math.floor(diffHour / 24);
  if (diffDay < 30) return `${diffDay} ថ្ងៃមុន`;
  return new Date(ms).toLocaleDateString('km-KH');
}

const MESSAGE_PREVIEW_GRAPHEMES = 75;

function splitGraphemes(text: string): string[] {
  try {
    const SegmenterCtor = (
      Intl as unknown as {
        Segmenter?: new (
          locale: string,
          opts: { granularity: 'grapheme' }
        ) => { segment: (input: string) => Iterable<{ segment: string }> };
      }
    ).Segmenter;
    if (SegmenterCtor) {
      const segmenter = new SegmenterCtor('km', { granularity: 'grapheme' });
      return Array.from(segmenter.segment(text), (s) => s.segment);
    }
  } catch {
    // Fallback to code points below
  }
  return Array.from(text);
}

function getNotificationMessagePreview(rawMessage: string): {
  previewText: string;
  canExpand: boolean;
} {
  const trimmed = rawMessage.trim();
  const hasMultipleLines = /\r?\n/.test(trimmed);
  const singleLine = trimmed.replace(/\s*\r?\n\s*/g, ' ').trim();
  const graphemes = splitGraphemes(singleLine);

  if (graphemes.length <= MESSAGE_PREVIEW_GRAPHEMES && !hasMultipleLines) {
    return {
      previewText: trimmed,
      canExpand: false,
    };
  }

  if (graphemes.length <= MESSAGE_PREVIEW_GRAPHEMES && hasMultipleLines) {
    return {
      previewText: singleLine,
      canExpand: true,
    };
  }

  return {
    previewText: graphemes.slice(0, MESSAGE_PREVIEW_GRAPHEMES).join('').trimEnd(),
    canExpand: true,
  };
}

function getPriorityMeta(priority: AnnouncementPriority): {
  label: string;
  Icon: React.ComponentType<{ className?: string }>;
  toneClass: string;
  iconBgClass: string;
} {
  if (priority === 'urgent') {
    return {
      label: 'បន្ទាន់',
      Icon: AlertTriangle,
      toneClass: 'text-rose-700 dark:text-rose-300',
      iconBgClass:
        'bg-rose-50 dark:bg-rose-950/60 text-rose-600 dark:text-rose-400 border-rose-200/80 dark:border-rose-800/60',
    };
  }
  if (priority === 'important') {
    return {
      label: 'សំខាន់',
      Icon: Megaphone,
      toneClass: 'text-amber-700 dark:text-amber-300',
      iconBgClass:
        'bg-amber-50 dark:bg-amber-950/60 text-amber-600 dark:text-amber-400 border-amber-200/80 dark:border-amber-800/60',
    };
  }
  return {
    label: 'ព័ត៌មាន',
    Icon: Info,
    toneClass: 'text-blue-700 dark:text-blue-300',
    iconBgClass:
      'bg-blue-50 dark:bg-blue-950/60 text-blue-600 dark:text-blue-400 border-blue-200/80 dark:border-blue-800/60',
  };
}

export const NotificationBell: React.FC<NotificationBellProps> = ({
  user,
  userProfile,
  isAdmin,
}) => {
  const [isOpen, setIsOpen] = useState(false);
  const [announcements, setAnnouncements] = useState<AdminAnnouncement[]>([]);
  const [readIds, setReadIds] = useState<Set<string>>(() => new Set());
  const [isLoading, setIsLoading] = useState(true);
  const [subError, setSubError] = useState<string | null>(null);

  // Admin composer modal state
  const [composerOpen, setComposerOpen] = useState(false);
  const [targetScope, setTargetScope] =
    useState<AnnouncementTargetScope>('all');
  const [targetUid, setTargetUid] = useState('');
  const [priority, setPriority] = useState<AnnouncementPriority>('info');
  const [titleInput, setTitleInput] = useState('');
  const [messageInput, setMessageInput] = useState('');
  const [isSending, setIsSending] = useState(false);
  const [composerError, setComposerError] = useState<string | null>(null);

  // Teacher directory for targeted notifications (System Admins only)
  const [teacherOptions, setTeacherOptions] = useState<TeacherDirectoryEntry[]>(
    []
  );
  const [loadingTeachers, setLoadingTeachers] = useState(false);

  // Inline delete confirm state, expanded messages & busy action state
  const [confirmDeleteId, setConfirmDeleteId] = useState<string | null>(null);
  const [expandedIds, setExpandedIds] = useState<Set<string>>(() => new Set());
  const [deletingId, setDeletingId] = useState<string | null>(null);
  const [markingAll, setMarkingAll] = useState(false);

  const containerRef = useRef<HTMLDivElement>(null);
  const isSystemAdmin = isSystemAdminEmail(user.email);

  const senderDisplayName =
    userProfile?.displayName ||
    user.displayName ||
    user.email?.split('@')[0] ||
    'Admin';

  useEffect(() => {
    if (!user.uid || !user.emailVerified) {
      setAnnouncements([]);
      setReadIds(new Set());
      setIsLoading(false);
      return;
    }

    setIsLoading(true);
    setSubError(null);

    const unsubAnnouncements = subscribeAnnouncementsForUser({
      uid: user.uid,
      isSystemAdmin,
      onData: (items) => {
        setAnnouncements(items);
        setIsLoading(false);
        setSubError(null);
      },
      onError: () => {
        setIsLoading(false);
        setSubError('មិនអាចផ្ទុកសារជូនដំណឹងបានទេ។');
      },
    });

    const unsubReads = subscribeNotificationReads(user.uid, (nextReads) => {
      setReadIds(nextReads);
    });

    return () => {
      unsubAnnouncements();
      unsubReads();
    };
  }, [user.uid, user.emailVerified, isSystemAdmin]);

  // Close popover when clicking outside or pressing Escape
  useEffect(() => {
    if (!isOpen) return;

    const handlePointerDown = (e: MouseEvent) => {
      if (
        containerRef.current &&
        !containerRef.current.contains(e.target as Node)
      ) {
        setIsOpen(false);
        setConfirmDeleteId(null);
        setExpandedIds(new Set());
      }
    };

    const handleKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        setIsOpen(false);
        setConfirmDeleteId(null);
        setExpandedIds(new Set());
      }
    };

    document.addEventListener('mousedown', handlePointerDown);
    document.addEventListener('keydown', handleKeyDown);
    return () => {
      document.removeEventListener('mousedown', handlePointerDown);
      document.removeEventListener('keydown', handleKeyDown);
    };
  }, [isOpen]);

  const unreadIds = useMemo(
    () =>
      announcements
        .filter((item) => !readIds.has(item.id))
        .map((item) => item.id),
    [announcements, readIds]
  );

  const unreadCount = unreadIds.length;

  const openComposer = async () => {
    setComposerError(null);
    setTargetScope('all');
    setTargetUid('');
    setPriority('info');
    setTitleInput('');
    setMessageInput('');
    setIsOpen(false);
    setComposerOpen(true);

    if (isSystemAdmin && teacherOptions.length === 0) {
      setLoadingTeachers(true);
      try {
        const list = await listTeacherDirectory();
        const filtered = list.filter(
          (t) => t.uid !== user.uid && t.status !== 'disabled'
        );
        setTeacherOptions(filtered);
        if (filtered[0]) {
          setTargetUid(filtered[0].uid);
        }
      } catch {
        // Non-blocking fallback: broadcast to all remains available
      } finally {
        setLoadingTeachers(false);
      }
    }
  };

  const handleMarkSingleRead = async (item: AdminAnnouncement) => {
    if (readIds.has(item.id)) return;
    setReadIds((prev) => {
      const next = new Set(prev);
      next.add(item.id);
      return next;
    });
    try {
      await markAnnouncementRead(user.uid, item.id);
    } catch {
      // Cached locally even if offline
    }
  };

  const toggleExpandMessage = (id: string) => {
    setExpandedIds((prev) => {
      const next = new Set(prev);
      if (next.has(id)) {
        next.delete(id);
      } else {
        next.add(id);
      }
      return next;
    });
  };

  const handleMarkAllRead = async () => {
    if (unreadIds.length === 0 || markingAll) return;
    setMarkingAll(true);
    setReadIds((prev) => {
      const next = new Set(prev);
      for (const id of unreadIds) next.add(id);
      return next;
    });
    try {
      await markAllAnnouncementsRead(user.uid, unreadIds);
    } catch {
      // Cached locally
    } finally {
      setMarkingAll(false);
    }
  };

  const handleDeleteAnnouncement = async (item: AdminAnnouncement) => {
    if (!isAdmin || deletingId) return;
    setDeletingId(item.id);
    try {
      await deleteAnnouncement(item.id);
      setConfirmDeleteId(null);
      await appendAuditLog({
        actorUid: user.uid,
        actorName: senderDisplayName,
        actorEmail: user.email || '',
        action: 'delete_announcement',
        targetLabel: item.title,
        details: `លុបសារជូនដំណឹង៖ ${item.title}`,
      });
    } catch {
      setSubError('មិនអាចលុបសារជូនដំណឹងបានទេ។');
    } finally {
      setDeletingId(null);
    }
  };

  const handleSubmitAnnouncement = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!isAdmin || isSending) return;
    setComposerError(null);
    setIsSending(true);
    try {
      const selectedTeacher =
        targetScope === 'user'
          ? teacherOptions.find((t) => t.uid === targetUid)
          : undefined;

      const created = await createAnnouncement({
        title: titleInput,
        message: messageInput,
        priority,
        targetScope,
        targetUid: targetScope === 'user' ? targetUid : '',
        targetName:
          targetScope === 'user'
            ? selectedTeacher?.displayName || 'គ្រូបង្រៀន'
            : 'អ្នកប្រើប្រាស់ទាំងអស់',
        senderUid: user.uid,
        senderName: senderDisplayName,
      });

      // Mark Admin's own published notice as read for themselves
      void markAnnouncementRead(user.uid, created.id).catch(() => {});
      setReadIds((prev) => {
        const next = new Set(prev);
        next.add(created.id);
        return next;
      });

      await appendAuditLog({
        actorUid: user.uid,
        actorName: senderDisplayName,
        actorEmail: user.email || '',
        action: 'send_announcement',
        targetLabel:
          targetScope === 'user'
            ? selectedTeacher?.displayName || 'គ្រូបង្រៀន'
            : 'អ្នកប្រើប្រាស់ទាំងអស់',
        details: `ផ្ញើសារជូនដំណឹង៖ ${created.title}`,
      });

      setComposerOpen(false);
      setIsOpen(true);
    } catch (err: unknown) {
      setComposerError(
        err instanceof Error
          ? err.message
          : 'មិនអាចផ្ញើសារជូនដំណឹងបានទេ។ សូមព្យាយាមម្តងទៀត។'
      );
    } finally {
      setIsSending(false);
    }
  };

  return (
    <>
      <div ref={containerRef} className="relative shrink-0">
        <button
          type="button"
          onClick={() => {
            setConfirmDeleteId(null);
            if (isOpen) setExpandedIds(new Set());
            setIsOpen((prev) => !prev);
          }}
          aria-label={
            unreadCount > 0
              ? `សារជូនដំណឹង (${unreadCount} មិនទាន់អាន)`
              : 'សារជូនដំណឹង'
          }
          title="សារជូនដំណឹង"
          aria-expanded={isOpen}
          aria-haspopup="dialog"
          className="relative w-10 h-10 rounded-full border border-slate-200/90 dark:border-slate-700 bg-white dark:bg-slate-800 hover:bg-slate-50 dark:hover:bg-slate-700/80 text-slate-700 dark:text-slate-200 active:scale-95 transition-all shadow-xs flex items-center justify-center shrink-0 cursor-pointer"
        >
          <Bell className="w-4.5 h-4.5" />
          {unreadCount > 0 && (
            <span
              aria-hidden="true"
              className="absolute -top-1 -right-1 min-w-[18px] h-[18px] px-1 rounded-full bg-rose-600 text-white text-[10px] font-bold font-mono-num leading-none flex items-center justify-center ring-2 ring-white dark:ring-slate-900"
            >
              {unreadCount > 99 ? '99+' : unreadCount}
            </span>
          )}
        </button>

        {isOpen && (
          <div
            role="dialog"
            aria-label="បញ្ជីសារជូនដំណឹង"
            className="fixed inset-x-3 top-16 sm:absolute sm:inset-x-auto sm:right-0 sm:top-full sm:mt-2 sm:w-[410px] z-50 rounded-2xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-700 shadow-2xl overflow-hidden flex flex-col"
          >
            {/* Header */}
            <div className="px-4 py-3 border-b border-slate-100 dark:border-slate-800 flex items-center justify-between gap-2 bg-slate-50/70 dark:bg-slate-800/40">
              <div className="min-w-0">
                <div className="text-sm font-bold text-slate-900 dark:text-white flex items-center gap-2">
                  <span>សារជូនដំណឹង</span>
                  {unreadCount > 0 && (
                    <span className="text-xs font-semibold font-mono-num text-rose-600 dark:text-rose-400">
                      ({unreadCount} ថ្មី)
                    </span>
                  )}
                </div>
              </div>

              <div className="flex items-center gap-1.5 shrink-0">
                {unreadCount > 0 && (
                  <button
                    type="button"
                    disabled={markingAll}
                    onClick={() => void handleMarkAllRead()}
                    className="min-h-[32px] px-2.5 rounded-lg text-[11px] font-semibold text-blue-700 dark:text-blue-300 hover:bg-blue-50 dark:hover:bg-blue-950/50 flex items-center gap-1 whitespace-nowrap cursor-pointer disabled:opacity-60"
                  >
                    <CheckCheck className="w-3.5 h-3.5" />
                    <span>អានទាំងអស់</span>
                  </button>
                )}

                {isAdmin && (
                  <button
                    type="button"
                    onClick={() => void openComposer()}
                    className="min-h-[32px] px-2.5 rounded-lg btn-primary text-[11px] font-semibold flex items-center gap-1 whitespace-nowrap cursor-pointer"
                  >
                    <Send className="w-3.5 h-3.5" />
                    <span>ផ្ញើសារ</span>
                  </button>
                )}

                <button
                  type="button"
                  onClick={() => {
                    setIsOpen(false);
                    setExpandedIds(new Set());
                  }}
                  aria-label="បិទផ្ទាំងសារជូនដំណឹង"
                  className="w-8 h-8 rounded-lg flex items-center justify-center text-slate-400 hover:bg-slate-100 dark:hover:bg-slate-800 cursor-pointer"
                >
                  <X className="w-4 h-4" />
                </button>
              </div>
            </div>

            {/* Body */}
            <div className="max-h-[65vh] overflow-y-auto divide-y divide-slate-100 dark:divide-slate-800">
              {subError && (
                <div className="p-3 bg-rose-50 dark:bg-rose-950/40 text-xs text-rose-700 dark:text-rose-300 flex items-center gap-2">
                  <AlertCircle className="w-4 h-4 shrink-0" />
                  <span>{subError}</span>
                </div>
              )}

              {isLoading ? (
                <div className="py-10 px-4 flex flex-col items-center justify-center gap-2 text-xs text-slate-500 dark:text-slate-400">
                  <Loader2 className="w-5 h-5 animate-spin text-blue-600 dark:text-blue-400" />
                  <span>កំពុងផ្ទុកសារជូនដំណឹង...</span>
                </div>
              ) : announcements.length === 0 ? (
                <div className="py-10 px-5 text-center space-y-3">
                  <div className="w-11 h-11 rounded-full bg-slate-100 dark:bg-slate-800 text-slate-400 dark:text-slate-500 flex items-center justify-center mx-auto">
                    <Bell className="w-5 h-5" />
                  </div>
                  <p className="text-xs text-slate-500 dark:text-slate-400">
                    មិនទាន់មានសារជូនដំណឹងពី Admin នៅឡើយទេ។
                  </p>
                  {isAdmin && (
                    <button
                      type="button"
                      onClick={() => void openComposer()}
                      className="min-h-[36px] px-3.5 rounded-xl btn-primary text-xs font-semibold inline-flex items-center gap-1.5 cursor-pointer"
                    >
                      <Send className="w-3.5 h-3.5" />
                      <span>ផ្ញើសារជូនដំណឹងដំបូង</span>
                    </button>
                  )}
                </div>
              ) : (
                announcements.map((item) => {
                  const isUnread = !readIds.has(item.id);
                  const meta = getPriorityMeta(item.priority);
                  const PriorityIcon = meta.Icon;
                  const isConfirmingDelete = confirmDeleteId === item.id;
                  const isExpanded = expandedIds.has(item.id);
                  const { previewText, canExpand } =
                    getNotificationMessagePreview(item.message);

                  return (
                    <div
                      key={item.id}
                      onClick={() => void handleMarkSingleRead(item)}
                      className={`px-4 py-3.5 transition-colors cursor-pointer ${
                        isUnread
                          ? 'bg-blue-50/55 dark:bg-blue-950/25 hover:bg-blue-50/90 dark:hover:bg-blue-950/40'
                          : 'bg-white dark:bg-slate-900 hover:bg-slate-50/80 dark:hover:bg-slate-800/40'
                      }`}
                    >
                      <div className="flex items-start gap-3">
                        <div
                          className={`w-8 h-8 rounded-xl border flex items-center justify-center shrink-0 mt-0.5 ${meta.iconBgClass}`}
                        >
                          <PriorityIcon className="w-4 h-4" />
                        </div>

                        <div className="min-w-0 flex-1 space-y-1">
                          <div className="flex items-center justify-between gap-2">
                            <div className="flex items-center gap-1.5 text-[11px] font-semibold min-w-0">
                              <span className={meta.toneClass}>{meta.label}</span>
                              {item.targetScope === 'user' ? (
                                <>
                                  <span
                                    aria-hidden="true"
                                    className="text-slate-300 dark:text-slate-600"
                                  >
                                    ·
                                  </span>
                                  <span className="text-slate-500 dark:text-slate-400 truncate">
                                    {isAdmin
                                      ? `ជូន ${item.targetName || 'គ្រូ'}`
                                      : 'ជូនផ្ទាល់ខ្លួន'}
                                  </span>
                                </>
                              ) : isAdmin ? (
                                <>
                                  <span
                                    aria-hidden="true"
                                    className="text-slate-300 dark:text-slate-600"
                                  >
                                    ·
                                  </span>
                                  <span className="text-slate-500 dark:text-slate-400">
                                    គ្រូទាំងអស់
                                  </span>
                                </>
                              ) : null}
                            </div>

                            <div
                              className="flex items-center gap-1 shrink-0"
                              onClick={(e) => e.stopPropagation()}
                            >
                              {isUnread && (
                                <button
                                  type="button"
                                  title="សម្គាល់ថាបានអាន"
                                  onClick={() => void handleMarkSingleRead(item)}
                                  className="w-7 h-7 rounded-lg text-blue-600 dark:text-blue-400 hover:bg-blue-100/80 dark:hover:bg-blue-900/50 flex items-center justify-center cursor-pointer"
                                >
                                  <Check className="w-3.5 h-3.5" />
                                </button>
                              )}

                              {isAdmin &&
                                (isConfirmingDelete ? (
                                  <div className="flex items-center gap-1">
                                    <button
                                      type="button"
                                      disabled={deletingId === item.id}
                                      onClick={() =>
                                        void handleDeleteAnnouncement(item)
                                      }
                                      className="px-2 py-1 rounded-md bg-rose-600 hover:bg-rose-700 text-white text-[10px] font-semibold cursor-pointer disabled:opacity-60"
                                    >
                                      {deletingId === item.id ? 'កំពុងលុប' : 'លុប'}
                                    </button>
                                    <button
                                      type="button"
                                      onClick={() => setConfirmDeleteId(null)}
                                      className="px-1.5 py-1 rounded-md text-[10px] text-slate-500 hover:bg-slate-100 dark:hover:bg-slate-800 cursor-pointer"
                                    >
                                      ទេ
                                    </button>
                                  </div>
                                ) : (
                                  <button
                                    type="button"
                                    title="លុបសារជូនដំណឹង"
                                    onClick={() => setConfirmDeleteId(item.id)}
                                    className="w-7 h-7 rounded-lg text-slate-400 hover:text-rose-600 hover:bg-rose-50 dark:hover:bg-rose-950/40 flex items-center justify-center cursor-pointer"
                                  >
                                    <Trash2 className="w-3.5 h-3.5" />
                                  </button>
                                ))}
                            </div>
                          </div>

                          <h4
                            className={`text-[13px] leading-snug text-slate-900 dark:text-white ${
                              isUnread ? 'font-bold' : 'font-semibold'
                            }`}
                          >
                            {item.title}
                          </h4>

                          <p className="text-xs text-slate-600 dark:text-slate-300 leading-relaxed whitespace-pre-line break-words">
                            {isExpanded || !canExpand ? (
                              <>
                                {item.message}
                                {canExpand && (
                                  <>
                                    {' '}
                                    <button
                                      type="button"
                                      onClick={(e) => {
                                        e.stopPropagation();
                                        toggleExpandMessage(item.id);
                                      }}
                                      className="text-slate-500 dark:text-slate-400 font-semibold hover:underline inline cursor-pointer"
                                    >
                                      បង្រួម
                                    </button>
                                  </>
                                )}
                              </>
                            ) : (
                              <>
                                {previewText}
                                {'... '}
                                <button
                                  type="button"
                                  onClick={(e) => {
                                    e.stopPropagation();
                                    void handleMarkSingleRead(item);
                                    toggleExpandMessage(item.id);
                                  }}
                                  className="text-blue-600 dark:text-blue-400 font-semibold hover:underline inline cursor-pointer"
                                >
                                  អានទាំងអស់
                                </button>
                              </>
                            )}
                          </p>

                          <div className="pt-0.5 flex items-center gap-1.5 text-[11px] font-mono-num text-slate-400 dark:text-slate-500">
                            <span className="truncate">ពី {item.senderName}</span>
                            <span aria-hidden="true">·</span>
                            <span className="shrink-0">
                              {formatKhmerRelativeTime(item.createdAtMs)}
                            </span>
                          </div>
                        </div>
                      </div>
                    </div>
                  );
                })
              )}
            </div>
          </div>
        )}
      </div>

      {/* ADMIN COMPOSER MODAL */}
      {isAdmin && composerOpen && (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center bg-slate-900/55 backdrop-blur-xs p-4"
          role="dialog"
          aria-modal="true"
          aria-label="ផ្ញើសារជូនដំណឹងដល់អ្នកប្រើប្រាស់"
        >
          <form
            onSubmit={(e) => void handleSubmitAnnouncement(e)}
            className="w-full max-w-lg rounded-2xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-700 shadow-2xl p-5 space-y-4 max-h-[90vh] overflow-y-auto"
          >
            <div className="flex items-center justify-between gap-2">
              <div className="flex items-center gap-2.5">
                <div className="w-9 h-9 rounded-xl bg-blue-50 dark:bg-blue-950/70 border border-blue-200/80 dark:border-blue-800/70 text-blue-600 dark:text-blue-400 flex items-center justify-center shrink-0">
                  <Megaphone className="w-4.5 h-4.5" />
                </div>
                <div>
                  <h3 className="text-base font-bold text-slate-900 dark:text-white">
                    ផ្ញើសារជូនដំណឹងដល់អ្នកប្រើប្រាស់
                  </h3>
                  <p className="text-[11px] text-slate-500 dark:text-slate-400">
                    សារនឹងបង្ហាញភ្លាមៗនៅលើរូបកណ្ដឹងរបស់អ្នកប្រើប្រាស់
                  </p>
                </div>
              </div>
              <button
                type="button"
                onClick={() => setComposerOpen(false)}
                aria-label="បិទ"
                className="w-8 h-8 rounded-lg flex items-center justify-center text-slate-400 hover:bg-slate-100 dark:hover:bg-slate-800 cursor-pointer"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            {composerError && (
              <div
                role="alert"
                className="rounded-xl border border-rose-200 dark:border-rose-800/70 bg-rose-50 dark:bg-rose-950/40 px-3 py-2 text-xs text-rose-800 dark:text-rose-200 flex items-center gap-2"
              >
                <AlertCircle className="w-4 h-4 shrink-0" />
                <span>{composerError}</span>
              </div>
            )}

            {/* Target Scope */}
            <div className="space-y-1.5">
              <span className="text-xs font-semibold text-slate-700 dark:text-slate-300">
                អ្នកទទួលសារជូនដំណឹង
              </span>
              <div
                className={`grid gap-2 ${
                  isSystemAdmin ? 'grid-cols-2' : 'grid-cols-1'
                }`}
              >
                <button
                  type="button"
                  onClick={() => setTargetScope('all')}
                  className={`min-h-[40px] px-3 rounded-xl border text-xs font-semibold flex items-center justify-center gap-1.5 cursor-pointer transition-colors ${
                    targetScope === 'all'
                      ? 'bg-blue-50 dark:bg-blue-950/60 border-blue-300 dark:border-blue-700 text-blue-700 dark:text-blue-300'
                      : 'border-slate-200 dark:border-slate-700 text-slate-600 dark:text-slate-300 hover:bg-slate-50 dark:hover:bg-slate-800'
                  }`}
                >
                  <Users className="w-3.5 h-3.5" />
                  <span>អ្នកប្រើប្រាស់ទាំងអស់</span>
                </button>

                {isSystemAdmin && (
                  <button
                    type="button"
                    onClick={() => setTargetScope('user')}
                    className={`min-h-[40px] px-3 rounded-xl border text-xs font-semibold flex items-center justify-center gap-1.5 cursor-pointer transition-colors ${
                      targetScope === 'user'
                        ? 'bg-blue-50 dark:bg-blue-950/60 border-blue-300 dark:border-blue-700 text-blue-700 dark:text-blue-300'
                        : 'border-slate-200 dark:border-slate-700 text-slate-600 dark:text-slate-300 hover:bg-slate-50 dark:hover:bg-slate-800'
                    }`}
                  >
                    <UserIcon className="w-3.5 h-3.5" />
                    <span>ជ្រើសរើសគ្រូជាក់លាក់</span>
                  </button>
                )}
              </div>
            </div>

            {isSystemAdmin && targetScope === 'user' && (
              <label className="block space-y-1">
                <span className="text-xs font-semibold text-slate-700 dark:text-slate-300">
                  ជ្រើសរើសគ្រូបង្រៀន
                </span>
                {loadingTeachers ? (
                  <div className="min-h-[42px] px-3 rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-800 text-xs text-slate-500 flex items-center gap-2">
                    <Loader2 className="w-3.5 h-3.5 animate-spin" />
                    <span>កំពុងផ្ទុកបញ្ជីគ្រូ...</span>
                  </div>
                ) : teacherOptions.length === 0 ? (
                  <div className="min-h-[42px] px-3 rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-800 text-xs text-slate-500 flex items-center">
                    មិនទាន់មានគណនីគ្រូផ្សេងទៀតនៅឡើយទេ។
                  </div>
                ) : (
                  <select
                    value={targetUid}
                    onChange={(e) => setTargetUid(e.target.value)}
                    required
                    className="w-full min-h-[42px] px-3 rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-800 text-sm text-slate-900 dark:text-slate-100 focus:outline-none focus:ring-2 focus:ring-blue-600"
                  >
                    {teacherOptions.map((t) => (
                      <option key={t.uid} value={t.uid}>
                        {t.displayName || t.email}
                        {t.schoolName ? ` — ${t.schoolName}` : ''}
                      </option>
                    ))}
                  </select>
                )}
              </label>
            )}

            {/* Priority */}
            <div className="space-y-1.5">
              <span className="text-xs font-semibold text-slate-700 dark:text-slate-300">
                កម្រិតអាទិភាព
              </span>
              <div className="grid grid-cols-3 gap-2">
                {(
                  [
                    { key: 'info', label: 'ព័ត៌មាន', Icon: Info },
                    { key: 'important', label: 'សំខាន់', Icon: Megaphone },
                    { key: 'urgent', label: 'បន្ទាន់', Icon: AlertTriangle },
                  ] as const
                ).map(({ key, label, Icon }) => (
                  <button
                    key={key}
                    type="button"
                    onClick={() => setPriority(key)}
                    className={`min-h-[38px] px-2.5 rounded-xl border text-xs font-semibold flex items-center justify-center gap-1.5 cursor-pointer transition-colors ${
                      priority === key
                        ? key === 'urgent'
                          ? 'bg-rose-50 dark:bg-rose-950/60 border-rose-300 dark:border-rose-700 text-rose-700 dark:text-rose-300'
                          : key === 'important'
                          ? 'bg-amber-50 dark:bg-amber-950/60 border-amber-300 dark:border-amber-700 text-amber-700 dark:text-amber-300'
                          : 'bg-blue-50 dark:bg-blue-950/60 border-blue-300 dark:border-blue-700 text-blue-700 dark:text-blue-300'
                        : 'border-slate-200 dark:border-slate-700 text-slate-600 dark:text-slate-300 hover:bg-slate-50 dark:hover:bg-slate-800'
                    }`}
                  >
                    <Icon className="w-3.5 h-3.5" />
                    <span>{label}</span>
                  </button>
                ))}
              </div>
            </div>

            {/* Title */}
            <label className="block space-y-1">
              <span className="text-xs font-semibold text-slate-700 dark:text-slate-300">
                ចំណងជើងសារជូនដំណឹង
              </span>
              <input
                type="text"
                value={titleInput}
                onChange={(e) => setTitleInput(e.target.value.slice(0, 120))}
                maxLength={120}
                required
                placeholder="ឧ. ការជូនដំណឹងអំពីកាលបរិច្ឆេទបញ្ចូលពិន្ទុប្រចាំខែ"
                className="w-full min-h-[42px] px-3.5 rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-800 text-sm text-slate-900 dark:text-slate-100 focus:outline-none focus:ring-2 focus:ring-blue-600"
              />
            </label>

            {/* Message */}
            <label className="block space-y-1">
              <div className="flex items-center justify-between">
                <span className="text-xs font-semibold text-slate-700 dark:text-slate-300">
                  ខ្លឹមសារសារជូនដំណឹង
                </span>
                <span className="text-[11px] font-mono-num text-slate-400">
                  {messageInput.length}/1000
                </span>
              </div>
              <textarea
                rows={4}
                value={messageInput}
                onChange={(e) => setMessageInput(e.target.value.slice(0, 1000))}
                maxLength={1000}
                required
                placeholder="សរសេរព័ត៌មានលម្អិតសម្រាប់ផ្ញើជូនលោកគ្រូ/អ្នកគ្រូ..."
                className="w-full p-3.5 rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-800 text-sm text-slate-900 dark:text-slate-100 focus:outline-none focus:ring-2 focus:ring-blue-600"
              />
            </label>

            <div className="flex items-center justify-end gap-2 pt-1">
              <button
                type="button"
                onClick={() => setComposerOpen(false)}
                className="min-h-[40px] px-4 rounded-xl border border-slate-200 dark:border-slate-700 text-xs font-semibold text-slate-700 dark:text-slate-200 cursor-pointer"
              >
                បោះបង់
              </button>
              <button
                type="submit"
                disabled={
                  isSending ||
                  (targetScope === 'user' && isSystemAdmin && !targetUid)
                }
                className="min-h-[40px] px-4 rounded-xl btn-primary text-xs font-semibold flex items-center gap-1.5 cursor-pointer disabled:opacity-60"
              >
                {isSending ? (
                  <Loader2 className="w-3.5 h-3.5 animate-spin" />
                ) : (
                  <Send className="w-3.5 h-3.5" />
                )}
                <span>ផ្ញើសារជូនដំណឹង</span>
              </button>
            </div>
          </form>
        </div>
      )}
    </>
  );
};

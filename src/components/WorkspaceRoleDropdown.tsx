import React, { useEffect, useRef, useState } from 'react';
import {
  Building2,
  Check,
  ChevronDown,
  GraduationCap,
  ShieldCheck,
} from 'lucide-react';

export type WorkspaceRoleMode = 'teacher' | 'principal' | 'admin';

interface WorkspaceRoleDropdownProps {
  workspaceMode: WorkspaceRoleMode;
  canOpenAdminPanel?: boolean;
  onSelectMode: (mode: WorkspaceRoleMode) => void;
}

const ROLE_LABELS: Record<WorkspaceRoleMode, string> = {
  teacher: 'គ្រូបន្ទុក',
  principal: 'នាយក',
  admin: 'Admin',
};

export const WorkspaceRoleDropdown: React.FC<WorkspaceRoleDropdownProps> = ({
  workspaceMode,
  canOpenAdminPanel = false,
  onSelectMode,
}) => {
  const [open, setOpen] = useState(false);
  const containerRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    if (!open) return;
    const handleOutsideClick = (e: MouseEvent) => {
      if (
        containerRef.current &&
        !containerRef.current.contains(e.target as Node)
      ) {
        setOpen(false);
      }
    };
    const handleEscape = (e: KeyboardEvent) => {
      if (e.key === 'Escape') setOpen(false);
    };
    document.addEventListener('mousedown', handleOutsideClick);
    document.addEventListener('keydown', handleEscape);
    return () => {
      document.removeEventListener('mousedown', handleOutsideClick);
      document.removeEventListener('keydown', handleEscape);
    };
  }, [open]);

  const options: Array<{
    mode: WorkspaceRoleMode;
    label: string;
    Icon: typeof GraduationCap;
    iconClass: string;
    activeClass: string;
  }> = [
    {
      mode: 'teacher',
      label: 'គ្រូបន្ទុក',
      Icon: GraduationCap,
      iconClass: 'text-blue-600 dark:text-blue-400',
      activeClass:
        'bg-blue-50/90 dark:bg-blue-950/55 text-blue-800 dark:text-blue-200 font-bold',
    },
    {
      mode: 'principal',
      label: 'នាយក',
      Icon: Building2,
      iconClass: 'text-amber-600 dark:text-amber-400',
      activeClass:
        'bg-amber-50/90 dark:bg-amber-950/55 text-amber-900 dark:text-amber-200 font-bold',
    },
    ...(canOpenAdminPanel
      ? [
          {
            mode: 'admin' as const,
            label: 'Admin',
            Icon: ShieldCheck,
            iconClass: 'text-amber-600 dark:text-amber-400',
            activeClass:
              'bg-amber-50/90 dark:bg-amber-950/55 text-amber-900 dark:text-amber-200 font-bold',
          },
        ]
      : []),
  ];

  return (
    <div ref={containerRef} className="relative shrink-0">
      <button
        type="button"
        onClick={() => setOpen((prev) => !prev)}
        aria-expanded={open}
        aria-haspopup="menu"
        aria-label={`ប្តូរតួនាទី៖ ${ROLE_LABELS[workspaceMode]}`}
        className="h-9 sm:h-10 px-2.5 sm:px-3 rounded-full border border-amber-200/90 dark:border-amber-800/70 bg-amber-50/85 dark:bg-amber-950/45 hover:bg-amber-100/80 dark:hover:bg-amber-900/50 text-amber-800 dark:text-amber-200 text-xs font-bold inline-flex items-center gap-1 whitespace-nowrap shadow-xs transition-all active:scale-[0.98] cursor-pointer"
      >
        <span>{ROLE_LABELS[workspaceMode]}</span>
        <ChevronDown
          className={`w-3.5 h-3.5 opacity-80 transition-transform ${
            open ? 'rotate-180' : ''
          }`}
        />
      </button>

      {open && (
        <div
          role="menu"
          className="absolute right-0 mt-2 w-44 rounded-2xl bg-white dark:bg-slate-900 border border-slate-200/90 dark:border-slate-700 shadow-xl p-1.5 z-50 space-y-1"
        >
          {options.map(({ mode, label, Icon, iconClass, activeClass }) => {
            const isSelected = workspaceMode === mode;
            return (
              <button
                key={mode}
                type="button"
                role="menuitem"
                onClick={() => {
                  setOpen(false);
                  if (mode !== workspaceMode) {
                    onSelectMode(mode);
                  }
                }}
                className={`w-full min-h-[38px] px-3 rounded-xl text-xs flex items-center justify-between gap-2 transition-colors cursor-pointer ${
                  isSelected
                    ? activeClass
                    : 'text-slate-700 dark:text-slate-200 font-semibold hover:bg-slate-100/80 dark:hover:bg-slate-800'
                }`}
              >
                <span className="flex items-center gap-2 min-w-0">
                  <Icon className={`w-4 h-4 shrink-0 ${iconClass}`} />
                  <span className="truncate">{label}</span>
                </span>
                {isSelected && (
                  <Check className="w-3.5 h-3.5 shrink-0 opacity-85" />
                )}
              </button>
            );
          })}
        </div>
      )}
    </div>
  );
};

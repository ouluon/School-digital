import React, { useEffect, useRef, useState } from 'react';
import { Download, Loader2, MoreVertical, Upload } from 'lucide-react';

interface ExcelActionsMenuProps {
  onDownloadExcel: () => void | Promise<void>;
  onImportExcel: (file: File) => void | Promise<void>;
  isDownloading?: boolean;
  isImporting?: boolean;
  variant?: 'default' | 'primary';
  buttonClassName?: string;
  align?: 'left' | 'right';
}

export const ExcelActionsMenu: React.FC<ExcelActionsMenuProps> = ({
  onDownloadExcel,
  onImportExcel,
  isDownloading = false,
  isImporting = false,
  variant = 'default',
  buttonClassName,
  align = 'right',
}) => {
  const [open, setOpen] = useState(false);
  const containerRef = useRef<HTMLDivElement | null>(null);
  const fileInputRef = useRef<HTMLInputElement | null>(null);
  const isBusy = isDownloading || isImporting;

  useEffect(() => {
    if (!open) return;

    const handlePointerDown = (e: MouseEvent | TouchEvent) => {
      const target = e.target as Node | null;
      if (containerRef.current && target && !containerRef.current.contains(target)) {
        setOpen(false);
      }
    };

    const handleKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        setOpen(false);
      }
    };

    document.addEventListener('mousedown', handlePointerDown);
    document.addEventListener('touchstart', handlePointerDown);
    document.addEventListener('keydown', handleKeyDown);
    return () => {
      document.removeEventListener('mousedown', handlePointerDown);
      document.removeEventListener('touchstart', handlePointerDown);
      document.removeEventListener('keydown', handleKeyDown);
    };
  }, [open]);

  const handleDownloadClick = () => {
    if (isBusy) return;
    setOpen(false);
    void onDownloadExcel();
  };

  const handleImportClick = () => {
    if (isBusy) return;
    setOpen(false);
    fileInputRef.current?.click();
  };

  const handleFileChange = (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    e.target.value = '';
    if (!file) return;
    void onImportExcel(file);
  };

  const defaultClass =
    variant === 'primary'
      ? 'w-9 h-9 sm:w-10 sm:h-10 rounded-xl btn-primary flex items-center justify-center shrink-0 disabled:opacity-60 cursor-pointer'
      : 'w-10 h-10 rounded-xl border border-slate-200/90 dark:border-slate-700 bg-white dark:bg-slate-900 hover:bg-slate-50 dark:hover:bg-slate-800 text-slate-700 dark:text-slate-200 shadow-xs flex items-center justify-center shrink-0 disabled:opacity-60 transition-colors cursor-pointer';

  return (
    <div ref={containerRef} className="relative inline-flex shrink-0">
      <input
        ref={fileInputRef}
        type="file"
        accept=".xlsx,.xls,application/vnd.openxmlformats-officedocument.spreadsheetml.sheet,application/vnd.ms-excel"
        onChange={handleFileChange}
        className="hidden"
        aria-hidden="true"
      />
      <button
        type="button"
        onClick={() => setOpen((prev) => !prev)}
        disabled={isBusy}
        aria-haspopup="menu"
        aria-expanded={open}
        aria-label="ជម្រើសឯកសារ Excel"
        title="ជម្រើសឯកសារ Excel"
        className={buttonClassName || defaultClass}
      >
        {isBusy ? (
          <Loader2 className="w-4 h-4 animate-spin shrink-0" />
        ) : (
          <MoreVertical className="w-4.5 h-4.5 shrink-0" />
        )}
      </button>

      {open && (
        <div
          role="menu"
          aria-label="ជម្រើសឯកសារ Excel"
          className={`absolute top-full mt-2 z-50 w-56 rounded-2xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 shadow-xl py-1.5 ${
            align === 'left' ? 'left-0' : 'right-0'
          }`}
        >
          <button
            type="button"
            role="menuitem"
            onClick={handleDownloadClick}
            className="w-full px-3.5 py-2.5 text-left text-xs font-semibold text-slate-800 dark:text-slate-100 hover:bg-blue-50 dark:hover:bg-blue-950/50 hover:text-blue-700 dark:hover:text-blue-300 flex items-center gap-2.5 transition-colors cursor-pointer"
          >
            <Download className="w-4 h-4 text-blue-600 dark:text-blue-400 shrink-0" />
            <span>ទាញយក File Excel</span>
          </button>

          <button
            type="button"
            role="menuitem"
            onClick={handleImportClick}
            className="w-full px-3.5 py-2.5 text-left text-xs font-semibold text-slate-800 dark:text-slate-100 hover:bg-emerald-50 dark:hover:bg-emerald-950/50 hover:text-emerald-700 dark:hover:text-emerald-300 flex items-center gap-2.5 transition-colors cursor-pointer"
          >
            <Upload className="w-4 h-4 text-emerald-600 dark:text-emerald-400 shrink-0" />
            <span>បញ្ចូលពី File Excel</span>
          </button>
        </div>
      )}
    </div>
  );
};

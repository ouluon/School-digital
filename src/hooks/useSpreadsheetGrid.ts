import React, { useCallback, useEffect, useRef, useState } from 'react';

const KHMER_DIGIT_MAP: Record<string, string> = {
  '០': '0',
  '១': '1',
  '២': '2',
  '៣': '3',
  '៤': '4',
  '៥': '5',
  '៦': '6',
  '៧': '7',
  '៨': '8',
  '៩': '9',
};

export function toAsciiNumberText(raw: string): string {
  return raw
    .replace(/[០-៩]/g, (ch) => KHMER_DIGIT_MAP[ch] ?? ch)
    .replace(/,/g, '.')
    .replace(/[\u200B-\u200D\uFEFF]/g, '')
    .trim();
}

export function parseScoreCellValue(raw: string, maxScore: number): number | undefined {
  const cleaned = toAsciiNumberText(raw);
  if (!cleaned || cleaned === '-' || cleaned === '—') return undefined;
  const num = Number(cleaned);
  if (!Number.isFinite(num)) return undefined;
  return Math.max(0, Math.min(maxScore, num));
}

export function parseKnowledgeCellValue(raw: string): { valid: boolean; value: number | undefined } {
  const cleaned = toAsciiNumberText(raw).replace(/%/g, '').trim().toLowerCase();
  if (!cleaned || cleaned === '0' || cleaned === '-' || cleaned === '—' || cleaned === 'no') {
    return { valid: true, value: undefined };
  }
  if (cleaned === '80' || cleaned === '1' || cleaned === 'true' || cleaned === 'yes' || cleaned === 'y' || cleaned === '✓') {
    return { valid: true, value: 80 };
  }
  const num = Number(cleaned);
  if (Number.isFinite(num)) {
    return { valid: true, value: num > 0 ? 80 : undefined };
  }
  return { valid: false, value: undefined };
}

export function parseDomainGradeCellValue(raw: string): { valid: boolean; value: string } {
  const cleaned = raw.trim().toUpperCase();
  if (!cleaned || cleaned === '-' || cleaned === '—') return { valid: true, value: '' };
  if (/^[A-F]$/.test(cleaned)) return { valid: true, value: cleaned };
  return { valid: false, value: '' };
}

/**
 * Parses clipboard TSV text (from Excel, Google Sheets, or this grid),
 * handling CRLF/LF newlines and quoted cells cleanly.
 */
export function parseClipboardTsv(text: string): string[][] {
  const rows: string[][] = [];
  let row: string[] = [];
  let cell = '';
  let inQuotes = false;

  for (let i = 0; i < text.length; i++) {
    const ch = text[i];
    const next = text[i + 1];

    if (inQuotes) {
      if (ch === '"' && next === '"') {
        cell += '"';
        i++;
      } else if (ch === '"') {
        inQuotes = false;
      } else {
        cell += ch;
      }
      continue;
    }

    if (ch === '"' && cell.length === 0) {
      inQuotes = true;
    } else if (ch === '\t') {
      row.push(cell);
      cell = '';
    } else if (ch === '\r' && next === '\n') {
      row.push(cell);
      rows.push(row);
      row = [];
      cell = '';
      i++;
    } else if (ch === '\n' || ch === '\r') {
      row.push(cell);
      rows.push(row);
      row = [];
      cell = '';
    } else {
      cell += ch;
    }
  }

  row.push(cell);
  rows.push(row);

  // Strip a single trailing completely empty row caused by final newline
  if (rows.length > 1) {
    const last = rows[rows.length - 1];
    if (last.length === 1 && last[0] === '') {
      rows.pop();
    }
  }
  return rows;
}

function escapeTsvCell(val: string): string {
  if (/[\t\n\r"]/.test(val)) {
    return `"${val.replace(/"/g, '""')}"`;
  }
  return val;
}

export interface GridCoord {
  r: number;
  c: number;
}

export interface GridRange {
  minR: number;
  maxR: number;
  minC: number;
  maxC: number;
}

export type SheetCellKind = 'readonly' | 'number' | 'knowledge' | 'domain' | 'text';

interface UseSpreadsheetGridOptions {
  rowCount: number;
  colCount: number;
  getCellKind: (r: number, c: number) => SheetCellKind;
  getCellDisplayValue: (r: number, c: number) => string;
  getCellEditValue: (r: number, c: number) => string;
  setCellValue: (r: number, c: number, raw: string) => void;
  clearCellValue: (r: number, c: number) => void;
  onToggleKnowledgeCell?: (r: number, c: number) => void;
}

export function useSpreadsheetGrid({
  rowCount,
  colCount,
  getCellKind,
  getCellDisplayValue,
  getCellEditValue,
  setCellValue,
  clearCellValue,
  onToggleKnowledgeCell,
}: UseSpreadsheetGridOptions) {
  const gridRef = useRef<HTMLDivElement | null>(null);
  const inputRef = useRef<HTMLInputElement | null>(null);
  const skipBlurCommitRef = useRef(false);
  const [anchor, setAnchor] = useState<GridCoord | null>(null);
  const [focus, setFocus] = useState<GridCoord | null>(null);
  const [editingCell, setEditingCell] = useState<GridCoord | null>(null);
  const [draftValue, setDraftValue] = useState<string>('');
  const [isDragging, setIsDragging] = useState(false);
  const [statusMessage, setStatusMessage] = useState<string | null>(null);
  const statusTimerRef = useRef<number | null>(null);

  const showStatus = useCallback((msg: string) => {
    setStatusMessage(msg);
    if (statusTimerRef.current) {
      window.clearTimeout(statusTimerRef.current);
    }
    statusTimerRef.current = window.setTimeout(() => {
      setStatusMessage(null);
      statusTimerRef.current = null;
    }, 2200);
  }, []);

  useEffect(() => {
    return () => {
      if (statusTimerRef.current) {
        window.clearTimeout(statusTimerRef.current);
      }
    };
  }, []);

  // Clamp selection if row/col counts shrink (e.g. hiding a column)
  useEffect(() => {
    if (rowCount === 0 || colCount === 0) {
      setAnchor(null);
      setFocus(null);
      setEditingCell(null);
      return;
    }
    setAnchor((prev) =>
      prev ? { r: Math.min(prev.r, rowCount - 1), c: Math.min(prev.c, colCount - 1) } : null
    );
    setFocus((prev) =>
      prev ? { r: Math.min(prev.r, rowCount - 1), c: Math.min(prev.c, colCount - 1) } : null
    );
    setEditingCell((prev) =>
      prev && (prev.r >= rowCount || prev.c >= colCount) ? null : prev
    );
  }, [rowCount, colCount]);

  useEffect(() => {
    if (!isDragging) return;
    const handleUp = () => setIsDragging(false);
    window.addEventListener('mouseup', handleUp);
    return () => window.removeEventListener('mouseup', handleUp);
  }, [isDragging]);

  useEffect(() => {
    if (editingCell) {
      window.requestAnimationFrame(() => {
        inputRef.current?.focus();
      });
    }
  }, [editingCell]);

  const getRange = useCallback((): GridRange | null => {
    if (!anchor || !focus) return null;
    return {
      minR: Math.min(anchor.r, focus.r),
      maxR: Math.max(anchor.r, focus.r),
      minC: Math.min(anchor.c, focus.c),
      maxC: Math.max(anchor.c, focus.c),
    };
  }, [anchor, focus]);

  const isSelected = useCallback(
    (r: number, c: number): boolean => {
      const range = getRange();
      if (!range) return false;
      return r >= range.minR && r <= range.maxR && c >= range.minC && c <= range.maxC;
    },
    [getRange]
  );

  const isActive = useCallback(
    (r: number, c: number): boolean => Boolean(focus && focus.r === r && focus.c === c),
    [focus]
  );

  const isEditing = useCallback(
    (r: number, c: number): boolean =>
      Boolean(editingCell && editingCell.r === r && editingCell.c === c),
    [editingCell]
  );

  const focusGrid = useCallback(() => {
    gridRef.current?.focus({ preventScroll: true });
  }, []);

  const commitEdit = useCallback(
    (moveDelta?: { dr: number; dc: number }, fromBlur = false) => {
      if (fromBlur && skipBlurCommitRef.current) {
        skipBlurCommitRef.current = false;
        return;
      }
      if (editingCell) {
        if (!fromBlur) {
          skipBlurCommitRef.current = true;
        }
        setCellValue(editingCell.r, editingCell.c, draftValue);
        const curR = editingCell.r;
        const curC = editingCell.c;
        setEditingCell(null);
        if (moveDelta && rowCount > 0 && colCount > 0) {
          const nextR = Math.max(0, Math.min(rowCount - 1, curR + moveDelta.dr));
          const nextC = Math.max(0, Math.min(colCount - 1, curC + moveDelta.dc));
          setAnchor({ r: nextR, c: nextC });
          setFocus({ r: nextR, c: nextC });
        }
        window.requestAnimationFrame(() => {
          skipBlurCommitRef.current = false;
          focusGrid();
        });
      }
    },
    [editingCell, draftValue, setCellValue, rowCount, colCount, focusGrid]
  );

  const cancelEdit = useCallback(() => {
    skipBlurCommitRef.current = true;
    setEditingCell(null);
    window.requestAnimationFrame(() => {
      skipBlurCommitRef.current = false;
      focusGrid();
    });
  }, [focusGrid]);

  const startEditing = useCallback(
    (r: number, c: number, replaceWith?: string) => {
      const kind = getCellKind(r, c);
      if (kind === 'readonly') return;
      skipBlurCommitRef.current = false;
      setAnchor({ r, c });
      setFocus({ r, c });
      const initial = replaceWith !== undefined ? replaceWith : getCellEditValue(r, c);
      setDraftValue(initial);
      setEditingCell({ r, c });
    },
    [getCellKind, getCellEditValue]
  );

  const handleCellMouseDown = useCallback(
    (r: number, c: number, e: React.MouseEvent) => {
      // Ignore right click so context menu can copy/paste
      if (e.button !== 0) return;

      // If user clicks directly inside the currently editing input, keep native cursor placement
      if (editingCell && editingCell.r === r && editingCell.c === c) {
        return;
      }

      e.preventDefault();

      if (editingCell) {
        setCellValue(editingCell.r, editingCell.c, draftValue);
        setEditingCell(null);
      }

      if (e.shiftKey && anchor) {
        setFocus({ r, c });
      } else {
        setAnchor({ r, c });
        setFocus({ r, c });
      }
      setIsDragging(true);
      focusGrid();
    },
    [editingCell, draftValue, setCellValue, anchor, focusGrid]
  );

  const handleCellMouseEnter = useCallback(
    (r: number, c: number) => {
      if (!isDragging) return;
      setFocus({ r, c });
    },
    [isDragging]
  );

  const handleCellDoubleClick = useCallback(
    (r: number, c: number) => {
      const kind = getCellKind(r, c);
      if (kind === 'readonly') return;
      if (kind === 'knowledge' && onToggleKnowledgeCell) {
        onToggleKnowledgeCell(r, c);
        focusGrid();
        return;
      }
      startEditing(r, c);
    },
    [getCellKind, onToggleKnowledgeCell, startEditing, focusGrid]
  );

  const buildSelectedTsv = useCallback((): { tsv: string; rows: number; cols: number } | null => {
    const range = getRange();
    if (!range) return null;
    const lines: string[] = [];
    for (let r = range.minR; r <= range.maxR; r++) {
      const cols: string[] = [];
      for (let c = range.minC; c <= range.maxC; c++) {
        cols.push(escapeTsvCell(getCellDisplayValue(r, c)));
      }
      lines.push(cols.join('\t'));
    }
    return {
      tsv: lines.join('\n'),
      rows: range.maxR - range.minR + 1,
      cols: range.maxC - range.minC + 1,
    };
  }, [getRange, getCellDisplayValue]);

  const applyPastedText = useCallback(
    (rawText: string, origin?: GridCoord) => {
      const range = getRange();
      const start = origin ?? (range ? { r: range.minR, c: range.minC } : focus);
      if (!start || rowCount === 0 || colCount === 0) return 0;

      const matrix = parseClipboardTsv(rawText);
      if (matrix.length === 0) return 0;

      let written = 0;

      // Excel-style fill: 1×1 clipboard value pasted onto a multi-cell range fills every editable cell
      const isSingleValue = matrix.length === 1 && matrix[0].length === 1;
      if (isSingleValue && range && (range.maxR > range.minR || range.maxC > range.minC)) {
        const val = matrix[0][0];
        for (let r = range.minR; r <= range.maxR; r++) {
          for (let c = range.minC; c <= range.maxC; c++) {
            if (getCellKind(r, c) !== 'readonly') {
              setCellValue(r, c, val);
              written++;
            }
          }
        }
        if (written > 0) showStatus(`បានបិទភ្ជាប់ ${written} ក្រឡា`);
        return written;
      }

      let maxAppliedR = start.r;
      let maxAppliedC = start.c;

      for (let dr = 0; dr < matrix.length; dr++) {
        const targetR = start.r + dr;
        if (targetR >= rowCount) break;
        const rowData = matrix[dr];
        for (let dc = 0; dc < rowData.length; dc++) {
          const targetC = start.c + dc;
          if (targetC >= colCount) break;
          maxAppliedR = Math.max(maxAppliedR, targetR);
          maxAppliedC = Math.max(maxAppliedC, targetC);
          if (getCellKind(targetR, targetC) !== 'readonly') {
            setCellValue(targetR, targetC, rowData[dc]);
            written++;
          }
        }
      }

      setAnchor({ r: start.r, c: start.c });
      setFocus({ r: maxAppliedR, c: maxAppliedC });
      if (written > 0) {
        showStatus(`បានបិទភ្ជាប់ ${written} ក្រឡា`);
      }
      return written;
    },
    [getRange, focus, rowCount, colCount, getCellKind, setCellValue, showStatus]
  );

  const clearSelection = useCallback(() => {
    const range = getRange();
    if (!range) return;
    let cleared = 0;
    for (let r = range.minR; r <= range.maxR; r++) {
      for (let c = range.minC; c <= range.maxC; c++) {
        if (getCellKind(r, c) !== 'readonly') {
          clearCellValue(r, c);
          cleared++;
        }
      }
    }
    if (cleared > 0) showStatus(`បានសម្អាត ${cleared} ក្រឡា`);
  }, [getRange, getCellKind, clearCellValue, showStatus]);

  const handleCopy = useCallback(
    (e: React.ClipboardEvent<HTMLDivElement>) => {
      if (editingCell) return;
      const result = buildSelectedTsv();
      if (!result) return;
      e.preventDefault();
      e.clipboardData.setData('text/plain', result.tsv);
      showStatus(
        result.rows === 1 && result.cols === 1
          ? 'បានចម្លង 1 ក្រឡា'
          : `បានចម្លង ${result.rows}×${result.cols} ក្រឡា`
      );
    },
    [editingCell, buildSelectedTsv, showStatus]
  );

  const handleCut = useCallback(
    (e: React.ClipboardEvent<HTMLDivElement>) => {
      if (editingCell) return;
      const result = buildSelectedTsv();
      if (!result) return;
      e.preventDefault();
      e.clipboardData.setData('text/plain', result.tsv);
      clearSelection();
      showStatus(`បានកាត់ ${result.rows}×${result.cols} ក្រឡា`);
    },
    [editingCell, buildSelectedTsv, clearSelection, showStatus]
  );

  const handlePaste = useCallback(
    (e: React.ClipboardEvent<HTMLDivElement>) => {
      const text = e.clipboardData.getData('text/plain');
      if (!text) return;

      // When editing a single cell, let normal single-value text paste happen inside <input>
      if (editingCell && !/[\t\r\n]/.test(text)) {
        return;
      }

      e.preventDefault();
      const origin = editingCell ?? undefined;
      if (editingCell) {
        setEditingCell(null);
      }
      applyPastedText(text, origin);
      window.requestAnimationFrame(() => focusGrid());
    },
    [editingCell, applyPastedText, focusGrid]
  );

  const copySelectionViaButton = useCallback(async () => {
    const result = buildSelectedTsv();
    if (!result) {
      showStatus('សូមជ្រើសក្រឡាជាមុនសិន');
      return;
    }
    try {
      await navigator.clipboard.writeText(result.tsv);
      showStatus(
        result.rows === 1 && result.cols === 1
          ? 'បានចម្លង 1 ក្រឡា'
          : `បានចម្លង ${result.rows}×${result.cols} ក្រឡា`
      );
    } catch {
      showStatus('សូមចុច Ctrl+C ដើម្បីចម្លង');
    }
    focusGrid();
  }, [buildSelectedTsv, showStatus, focusGrid]);

  const pasteSelectionViaButton = useCallback(async () => {
    if (!focus) {
      showStatus('សូមជ្រើសក្រឡាជាមុនសិន');
      return;
    }
    try {
      const text = await navigator.clipboard.readText();
      if (!text) {
        showStatus('មិនមានទិន្នន័យក្នុង Clipboard');
        return;
      }
      applyPastedText(text);
    } catch {
      showStatus('សូមចុច Ctrl+V ដើម្បីបិទភ្ជាប់');
    }
    focusGrid();
  }, [focus, applyPastedText, showStatus, focusGrid]);

  const handleGridKeyDown = useCallback(
    (e: React.KeyboardEvent<HTMLDivElement>) => {
      if (editingCell) return;
      if (!focus || rowCount === 0 || colCount === 0) return;

      const moveFocus = (dr: number, dc: number, extend: boolean) => {
        const nextR = Math.max(0, Math.min(rowCount - 1, focus.r + dr));
        const nextC = Math.max(0, Math.min(colCount - 1, focus.c + dc));
        if (extend) {
          setFocus({ r: nextR, c: nextC });
        } else {
          setAnchor({ r: nextR, c: nextC });
          setFocus({ r: nextR, c: nextC });
        }
      };

      if (e.key === 'ArrowUp') {
        e.preventDefault();
        moveFocus(-1, 0, e.shiftKey);
        return;
      }
      if (e.key === 'ArrowDown') {
        e.preventDefault();
        moveFocus(1, 0, e.shiftKey);
        return;
      }
      if (e.key === 'ArrowLeft') {
        e.preventDefault();
        moveFocus(0, -1, e.shiftKey);
        return;
      }
      if (e.key === 'ArrowRight') {
        e.preventDefault();
        moveFocus(0, 1, e.shiftKey);
        return;
      }
      if (e.key === 'Tab') {
        e.preventDefault();
        moveFocus(0, e.shiftKey ? -1 : 1, false);
        return;
      }
      if (e.key === 'Enter') {
        e.preventDefault();
        if (getCellKind(focus.r, focus.c) !== 'readonly') {
          startEditing(focus.r, focus.c);
        } else {
          moveFocus(e.shiftKey ? -1 : 1, 0, false);
        }
        return;
      }
      if (e.key === 'F2') {
        e.preventDefault();
        startEditing(focus.r, focus.c);
        return;
      }
      if (e.key === ' ') {
        const kind = getCellKind(focus.r, focus.c);
        if (kind === 'knowledge' && onToggleKnowledgeCell) {
          e.preventDefault();
          onToggleKnowledgeCell(focus.r, focus.c);
          return;
        }
      }
      if (e.key === 'Delete' || e.key === 'Backspace') {
        e.preventDefault();
        clearSelection();
        return;
      }
      if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 'a') {
        e.preventDefault();
        setAnchor({ r: 0, c: 0 });
        setFocus({ r: rowCount - 1, c: colCount - 1 });
        return;
      }

      // Start editing directly on printable key press (Excel / Google Sheets style)
      if (!e.ctrlKey && !e.metaKey && !e.altKey && e.key.length === 1) {
        const kind = getCellKind(focus.r, focus.c);
        if (kind === 'readonly') return;
        e.preventDefault();
        startEditing(focus.r, focus.c, e.key);
      }
    },
    [
      editingCell,
      focus,
      rowCount,
      colCount,
      getCellKind,
      startEditing,
      clearSelection,
      onToggleKnowledgeCell,
    ]
  );

  const handleInputKeyDown = useCallback(
    (e: React.KeyboardEvent<HTMLInputElement>) => {
      e.stopPropagation();
      if (e.key === 'Enter') {
        e.preventDefault();
        commitEdit({ dr: e.shiftKey ? -1 : 1, dc: 0 });
      } else if (e.key === 'Tab') {
        e.preventDefault();
        commitEdit({ dr: 0, dc: e.shiftKey ? -1 : 1 });
      } else if (e.key === 'Escape') {
        e.preventDefault();
        cancelEdit();
      }
    },
    [commitEdit, cancelEdit]
  );

  const range = getRange();
  const selectionSummary = range
    ? {
        rows: range.maxR - range.minR + 1,
        cols: range.maxC - range.minC + 1,
        total: (range.maxR - range.minR + 1) * (range.maxC - range.minC + 1),
      }
    : null;

  return {
    gridRef,
    inputRef,
    anchor,
    focus,
    editingCell,
    draftValue,
    setDraftValue,
    isDragging,
    statusMessage,
    selectionSummary,
    getRange,
    isSelected,
    isActive,
    isEditing,
    handleCellMouseDown,
    handleCellMouseEnter,
    handleCellDoubleClick,
    handleGridKeyDown,
    handleInputKeyDown,
    handleCopy,
    handleCut,
    handlePaste,
    commitEdit,
    cancelEdit,
    copySelectionViaButton,
    pasteSelectionViaButton,
  };
}

import React, { useMemo, useRef, useEffect, Fragment, useCallback, useState } from 'react';
import clsx from 'clsx';
import { diffWords, diffChars } from 'diff';
import { Button } from './ui/button';
import { ScrollArea } from './ui/scroll-area';
import { AlertCircle, FileDown } from 'lucide-react';

export type DiffTag = 'equal' | 'replace' | 'insert' | 'delete';

export interface DiffBlock {
  id: string;
  tag: DiffTag;
  a: {
    start: number;
    end: number;
    lines: string[];
  };
  b: {
    start: number;
    end: number;
    lines: string[];
  };
  preview?: {
    a?: string;
    b?: string;
  };
}

export interface DiffPayload {
  doc_a: {
    line_count: number;
  };
  doc_b: {
    line_count: number;
  };
  blocks: DiffBlock[];
}

export interface DocumentComparisonReportDetail {
  section_or_clause: string;
  document_A_content: string;
  document_B_content: string;
  change_type: string;
  analysis_and_risk: string;
  diff_block_id?: string;
}

export interface DocumentComparisonReport {
  overall_summary: string;
  comparison_details: DocumentComparisonReportDetail[];
}

export interface DocumentComparisonResult {
  success: boolean;
  report?: DocumentComparisonReport | null;
  diff?: DiffPayload | null;
  word_download_path?: string | null;
  wordDownloadUrl?: string | null;
  warnings?: string[];
  doc_metadata: {
    doc_a: {
      basename: string;
      full_path?: string | null;
    };
    doc_b: {
      basename: string;
      full_path?: string | null;
    };
  };
  error?: string;
}

interface DiffRow {
  blockId: string;
  tag: DiffTag;
  aLineNumber?: number;
  bLineNumber?: number;
  aText: string;
  bText: string;
  wordDiff?: Array<{ value: string; added?: boolean; removed?: boolean }>;
  rowIndex: number;
  isBlockHead: boolean;
}

const deleteHighlightClass = 'diff-text-removed';

const insertHighlightClass = 'diff-text-added';

const LINE_NUMBER_COLUMN_WIDTH = '4rem';

const DOC_COLUMN_WIDTH = 'calc((100% - 8rem) / 2)';

const GRID_TEMPLATE_COLUMNS = '4rem minmax(0, 1fr) 4rem minmax(0, 1fr)';

type Side = 'a' | 'b';

const isBlankLine = (text: string): boolean => {
  if (!text) {
    return true;
  }
  const normalized = text.replace(/\u00A0/g, '');
  return normalized.trim().length === 0;
};

interface DocumentComparisonViewProps {
  result: DocumentComparisonResult;
  activeBlockId?: string | null;
  onSelectBlock?: (blockId: string | null) => void;
}

const containsCjk = (text: string): boolean => /[\u3400-\u9FFF\uF900-\uFAFF]/u.test(text);

const buildDiffRows = (blocks: DiffBlock[]): DiffRow[] => {
  const rows: DiffRow[] = [];
  blocks.forEach((block) => {
    const len = Math.max(block.a.lines.length, block.b.lines.length, 1);
    for (let idx = 0; idx < len; idx += 1) {
      const aHasLine = idx < block.a.lines.length;
      const bHasLine = idx < block.b.lines.length;
      const aText = aHasLine ? block.a.lines[idx] : '';
      const bText = bHasLine ? block.b.lines[idx] : '';

      if (isBlankLine(aText) && isBlankLine(bText)) {
        continue;
      }

      const row: DiffRow = {
        blockId: block.id,
        tag: block.tag,
        aLineNumber: aHasLine ? block.a.start + idx + 1 : undefined,
        bLineNumber: bHasLine ? block.b.start + idx + 1 : undefined,
        aText,
        bText,
        rowIndex: idx,
        isBlockHead: idx === 0,
      };

      if (block.tag === 'replace' && aText && bText) {
        const hasCjk = containsCjk(aText) || containsCjk(bText);
        let segments = hasCjk ? diffChars(aText, bText) : diffWords(aText, bText);

        if (!hasCjk) {
          const hasNeutralSegment = segments.some((segment) => !segment.added && !segment.removed);
          if (!hasNeutralSegment) {
            segments = diffChars(aText, bText);
          }
        }

        row.wordDiff = segments;
      }

      rows.push(row);
    }
  });
  return rows;
};

const renderWordDiff = (row: DiffRow, side: Side) => {
  const text = side === 'a' ? row.aText : row.bText;
  if (!row.wordDiff) {
    const highlightDeleted = side === 'a' && (row.tag === 'delete' || row.tag === 'replace') && !!text;
    const highlightInserted = side === 'b' && (row.tag === 'insert' || row.tag === 'replace') && !!text;
    if (highlightDeleted || highlightInserted) {
      const highlightClass = side === 'a' ? deleteHighlightClass : insertHighlightClass;
      return <span className={highlightClass}>{text}</span>;
    }
    return text || '\u00A0';
  }

  return (
    <Fragment>
      {row.wordDiff.map((segment, idx) => {
        const key = `${row.blockId}-${row.rowIndex}-${side}-${idx}`;
        if ((side === 'a' && segment.added) || (side === 'b' && segment.removed)) {
          return null;
        }
        const display = segment.value || '\u00A0';
        const shouldHighlight = side === 'a' ? segment.removed : segment.added;
        const highlightClass = side === 'a' ? deleteHighlightClass : insertHighlightClass;
        return (
          <span
            key={key}
            className={clsx('whitespace-pre-wrap break-words', shouldHighlight && highlightClass)}
          >
            {display}
          </span>
        );
      })}
    </Fragment>
  );
};

export const DocumentComparisonView: React.FC<DocumentComparisonViewProps> = ({
  result,
  activeBlockId,
  onSelectBlock,
}) => {
  const scrollRef = useRef<HTMLDivElement | null>(null);
  const blockAnchors = useRef<Record<string, HTMLDivElement | null>>({});
  const [showUnchanged, setShowUnchanged] = useState(false);

  const setBlockAnchor = useCallback((blockId: string, node: HTMLDivElement | null) => {
    if (!node) {
      delete blockAnchors.current[blockId];
      return;
    }
    blockAnchors.current[blockId] = node;
  }, []);

  const diffBlocks = result.diff?.blocks ?? [];
  const hasDiffBlocks = diffBlocks.some((block) => block.tag !== 'equal');

  const rows = useMemo(() => buildDiffRows(diffBlocks), [diffBlocks]);

  const filteredRows = useMemo(() => {
    if (showUnchanged) {
      return rows;
    }
    return rows.filter((row) => row.tag !== 'equal');
  }, [rows, showUnchanged]);

  useEffect(() => {
    if (!activeBlockId) return;
    const anchor = blockAnchors.current[activeBlockId];
    if (anchor) {
      anchor.scrollIntoView({ behavior: 'smooth', block: 'center' });
      anchor.classList.add('ring', 'ring-2', 'ring-blue-400');
      const timer = window.setTimeout(() => {
        anchor.classList.remove('ring', 'ring-2', 'ring-blue-400');
      }, 1600);
      return () => window.clearTimeout(timer);
    }
  }, [activeBlockId, filteredRows]);

  const handleBlockSelect = (blockId: string | null) => {
    onSelectBlock?.(blockId);
  };

  return (
    <div className="grid gap-6 xl:grid-cols-[2fr_minmax(0,1fr)]">
      <div className="rounded-3xl border border-slate-200 bg-white shadow-sm">
        <div className="flex flex-wrap items-center justify-between gap-3 border-b border-slate-100 px-6 py-4">
          <div>
            <p className="text-sm font-medium text-slate-500">文档对比视图</p>
            <div className="mt-1 flex flex-wrap items-center gap-3 text-sm text-slate-600">
              <span className="font-semibold text-slate-800">文档A：</span>
              <span>{result.doc_metadata?.doc_a?.basename || '未命名'}</span>
              <span className="text-slate-300">|</span>
              <span className="font-semibold text-slate-800">文档B：</span>
              <span>{result.doc_metadata?.doc_b?.basename || '未命名'}</span>
            </div>
          </div>
          {result.wordDownloadUrl && (
            <Button asChild variant="outline" size="sm" className="gap-2">
              <a href={result.wordDownloadUrl} target="_blank" rel="noopener noreferrer">
                <FileDown className="h-4 w-4" /> 下载对比 Word
              </a>
            </Button>
          )}
        </div>

        {result.warnings?.length ? (
          <div className="border-b border-amber-200 bg-amber-50 px-6 py-3 text-sm text-amber-900">
            <div className="flex items-start gap-2">
              <AlertCircle className="mt-0.5 h-4 w-4" />
              <div className="space-y-1">
                {result.warnings.map((warn, idx) => (
                  <p key={idx}>{warn}</p>
                ))}
              </div>
            </div>
          </div>
        ) : null}

        <div className="flex flex-wrap items-center justify-between gap-3 border-b border-slate-100 bg-slate-50/80 px-6 py-3 text-xs text-slate-500">
          <div className="flex flex-wrap items-center gap-2">
            <span className="inline-flex items-center gap-1"><span className="h-2 w-2 rounded-full bg-slate-300"></span>未变化</span>
            <span className="inline-flex items-center gap-1"><span className="h-2 w-2 rounded-full bg-amber-400"></span>修改</span>
            <span className="inline-flex items-center gap-1"><span className="h-2 w-2 rounded-full bg-emerald-400"></span>新增</span>
            <span className="inline-flex items-center gap-1"><span className="h-2 w-2 rounded-full bg-rose-400"></span>删除</span>
          </div>
          <div className="flex flex-wrap items-center gap-3 text-xs">
            <span className="text-slate-400">差异块：{hasDiffBlocks ? diffBlocks.filter((block) => block.tag !== 'equal').length : 0}</span>
            <Button
              type="button"
              size="xs"
              variant="outline"
              className="h-7 border-slate-200 text-slate-600"
              onClick={() => setShowUnchanged((prev) => !prev)}
            >
              {showUnchanged ? '仅显示差异' : '显示全部内容'}
            </Button>
          </div>
        </div>

        <ScrollArea className="h-[600px]">
          <div ref={scrollRef} className="min-w-[960px] text-sm">
            <div
              className="grid border-b border-slate-200 bg-slate-50/90 text-xs uppercase tracking-wide text-slate-500 shadow-sm sticky top-0 z-10"
              style={{ gridTemplateColumns: GRID_TEMPLATE_COLUMNS }}
            >
              <div className="border-r border-slate-200 px-3 py-2 font-semibold" style={{ width: LINE_NUMBER_COLUMN_WIDTH }}>
                行号
              </div>
              <div className="border-r border-slate-200 px-4 py-2 text-left font-semibold min-w-0" style={{ width: DOC_COLUMN_WIDTH }}>
                文档A
              </div>
              <div className="border-r border-slate-200 px-3 py-2 font-semibold" style={{ width: LINE_NUMBER_COLUMN_WIDTH }}>
                行号
              </div>
              <div className="px-4 py-2 text-left font-semibold min-w-0" style={{ width: DOC_COLUMN_WIDTH }}>
                文档B
              </div>
            </div>
            {filteredRows.length === 0 ? (
              <div className="flex h-[320px] items-center justify-center border-b border-slate-100 bg-white text-center text-sm text-slate-500">
                <div className="flex flex-col items-center gap-3">
                  <span>{hasDiffBlocks ? '当前仅显示差异，但未定位到可视化差异。' : '暂未检测到差异块。'}</span>
                  {hasDiffBlocks ? (
                    <Button type="button" size="sm" variant="ghost" onClick={() => setShowUnchanged(true)}>
                      查看完整对比文本
                    </Button>
                  ) : (
                    <span>请检查上传的文档或重新执行对比分析。</span>
                  )}
                </div>
              </div>
            ) : (
              filteredRows.map((row, idx) => {
                const isActive = activeBlockId === row.blockId;
                return (
                  <div
                    key={`${row.blockId}-${idx}`}
                    ref={(el) => {
                      if (row.isBlockHead) {
                        setBlockAnchor(row.blockId, el);
                      }
                    }}
                    data-block-id={row.blockId}
                    className={clsx(
                      'grid border-b border-slate-100 transition-colors hover:bg-blue-50/20',
                      isActive && 'bg-blue-50/30'
                    )}
                    style={{ gridTemplateColumns: GRID_TEMPLATE_COLUMNS }}
                    onClick={() => handleBlockSelect(row.blockId)}
                  >
                    <div
                      className={clsx(
                        'border-r border-slate-100 px-3 py-2 text-right align-top font-mono text-xs text-slate-400 select-none',
                        isActive && 'text-blue-500 font-semibold'
                      )}
                      style={{ width: LINE_NUMBER_COLUMN_WIDTH }}
                    >
                      {row.aLineNumber ?? ''}
                    </div>
                    <div className="border-r border-slate-100 px-4 py-2 font-mono leading-6 whitespace-pre-wrap break-words min-w-0">
                      {row.aText ? renderWordDiff(row, 'a') : '\u00A0'}
                    </div>
                    <div
                      className={clsx(
                        'border-r border-slate-100 px-3 py-2 text-right align-top font-mono text-xs text-slate-400 select-none',
                        isActive && 'text-blue-500 font-semibold'
                      )}
                      style={{ width: LINE_NUMBER_COLUMN_WIDTH }}
                    >
                      {row.bLineNumber ?? ''}
                    </div>
                    <div className="px-4 py-2 font-mono leading-6 whitespace-pre-wrap break-words min-w-0">
                      {row.bText ? renderWordDiff(row, 'b') : '\u00A0'}
                    </div>
                  </div>
                );
              })
            )}
          </div>
        </ScrollArea>
      </div>

      <aside className="space-y-4">
        {result.report?.overall_summary ? (
          <div className="rounded-3xl border border-slate-200 bg-white p-6 shadow-sm">
            <h3 className="text-base font-semibold text-slate-900">AI 差异综述</h3>
            <p className="mt-3 whitespace-pre-wrap text-sm leading-6 text-slate-700">
              {result.report.overall_summary}
            </p>
          </div>
        ) : null}

        {result.report?.comparison_details?.length ? (
          <div className="rounded-3xl border border-slate-200 bg-white p-6 shadow-sm">
            <div className="flex items-center justify-between">
              <h3 className="text-base font-semibold text-slate-900">差异明细</h3>
              <span className="text-xs text-slate-400">共 {result.report.comparison_details.length} 项</span>
            </div>
            <div className="mt-4 space-y-4">
              {result.report.comparison_details.map((detail, idx) => {
                const blockId = detail.diff_block_id;
                const isSelected = activeBlockId && blockId === activeBlockId;
                return (
                  <div
                    key={`${idx}-${detail.section_or_clause}`}
                    className={clsx(
                      'rounded-2xl border border-slate-200 bg-slate-50/80 p-4 transition-all hover:border-blue-300 hover:bg-blue-50/60',
                      isSelected && 'border-blue-400 bg-blue-50/80 shadow-inner'
                    )}
                  >
                    <div className="flex flex-wrap items-start justify-between gap-2">
                      <div>
                        <p className="text-sm font-semibold text-slate-900">{detail.section_or_clause}</p>
                        <p className="text-xs text-slate-500">类型：{detail.change_type}</p>
                      </div>
                      {blockId ? (
                        <Button
                          size="xs"
                          variant="outline"
                          className="h-7 gap-1 text-xs"
                          onClick={() => handleBlockSelect(blockId)}
                        >
                          查看差异
                        </Button>
                      ) : null}
                    </div>
                    <div className="mt-3 space-y-2 text-xs text-slate-600">
                      <div>
                        <p className="font-medium text-slate-500">文档A</p>
                        <p className="whitespace-pre-wrap break-words text-slate-700">{detail.document_A_content || '无对应条款'}</p>
                      </div>
                      <div>
                        <p className="font-medium text-slate-500">文档B</p>
                        <p className="whitespace-pre-wrap break-words text-slate-700">{detail.document_B_content || '无对应条款'}</p>
                      </div>
                    </div>
                    {detail.analysis_and_risk ? (
                      <div className="mt-3 rounded-xl border border-slate-200 bg-white/80 p-3 text-xs leading-5 text-slate-700">
                        {detail.analysis_and_risk}
                      </div>
                    ) : null}
                  </div>
                );
              })}
            </div>
          </div>
        ) : null}
      </aside>
    </div>
  );
};

export default DocumentComparisonView;

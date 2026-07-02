import React from 'react';
import { Card } from './ui/card';
import { ScrollArea } from './ui/scroll-area';
import { Badge } from './ui/badge';
import { Button } from './ui/button';
import { Textarea } from './ui/textarea';
import { Label } from './ui/label';
import { Checkbox } from './ui/checkbox';
import { Progress } from './ui/progress';
import { cn } from './ui/utils';
import {
  AlertCircle,
  AlertTriangle,
  ChevronDown,
  CheckCircle,
  Eye,
  Info,
  StickyNote,
  ShieldCheck,
  XCircle,
  SquareCheck,
} from 'lucide-react';

import './ContractReviewDisplay.css';

import type {
  ContractOutlinePayload,
  ContractSectionOutline,
  RiskAnalysisRecord,
  RiskAnalysisSuggestion,
  RiskDecision,
  RiskFeedbackItemState,
} from './ChatInterface';

type NormalizedRiskLevel = 'high' | 'medium' | 'low' | 'info';

type ResizeListeners = {
  mouseMove?: (event: MouseEvent) => void;
  mouseUp?: (event: MouseEvent) => void;
  touchMove?: (event: TouchEvent) => void;
  touchEnd?: (event: TouchEvent) => void;
};

const riskLevelMetaMap: Record<NormalizedRiskLevel, {
  label: string;
  badgeClass: string;
  borderClass: string;
  accentClass: string;
  icon: React.ElementType;
  iconWrapperClass: string;
  statusTextClass: string;
  cardBgClass: string;
  suggestionBgClass: string;
  tonalBadgeClass: string;
}> = {
  high: {
    label: '高风险',
    badgeClass: 'bg-rose-100 text-rose-700 border border-rose-200',
    borderClass: 'border-rose-200',
    accentClass: 'bg-rose-400/80',
    icon: AlertCircle,
    iconWrapperClass: 'bg-rose-50 text-rose-600 border border-rose-200',
    statusTextClass: 'text-rose-700',
    cardBgClass: 'bg-rose-50/70 border-rose-200',
    suggestionBgClass: 'bg-rose-100/60',
    tonalBadgeClass: 'bg-rose-500 text-white',
  },
  medium: {
    label: '中风险',
    badgeClass: 'bg-amber-100 text-amber-700 border border-amber-200',
    borderClass: 'border-amber-200',
    accentClass: 'bg-amber-400/70',
    icon: AlertTriangle,
    iconWrapperClass: 'bg-amber-50 text-amber-600 border border-amber-200',
    statusTextClass: 'text-amber-700',
    cardBgClass: 'bg-amber-50/60 border-amber-200',
    suggestionBgClass: 'bg-amber-100/50',
    tonalBadgeClass: 'bg-amber-500 text-white',
  },
  low: {
    label: '低风险',
    badgeClass: 'bg-emerald-100 text-emerald-700 border border-emerald-200',
    borderClass: 'border-emerald-200',
    accentClass: 'bg-emerald-400/70',
    icon: ShieldCheck,
    iconWrapperClass: 'bg-emerald-50 text-emerald-600 border border-emerald-200',
    statusTextClass: 'text-emerald-700',
    cardBgClass: 'bg-emerald-50/60 border-emerald-200',
    suggestionBgClass: 'bg-emerald-100/40',
    tonalBadgeClass: 'bg-emerald-500 text-white',
  },
  info: {
    label: '提示',
    badgeClass: 'bg-slate-100 text-slate-600 border border-slate-200',
    borderClass: 'border-slate-200',
    accentClass: 'bg-slate-300/70',
    icon: Info,
    iconWrapperClass: 'bg-slate-50 text-slate-600 border border-slate-200',
    statusTextClass: 'text-slate-600',
    cardBgClass: 'bg-slate-50 border-slate-200',
    suggestionBgClass: 'bg-white',
    tonalBadgeClass: 'bg-slate-600 text-white',
  },
};

const decisionStatusMeta: Record<RiskDecision, { text: string; badgeClass: string }> = {
  pending: { text: '待处理', badgeClass: 'bg-amber-100 text-amber-700 border border-amber-200' },
  accepted: { text: '已采纳', badgeClass: 'bg-emerald-100 text-emerald-700 border border-emerald-200' },
  ignored: { text: '已忽略', badgeClass: 'bg-slate-100 text-slate-500 border border-slate-200' },
};

type SanitizedSuggestion = RiskAnalysisSuggestion & {
  sanitizedRevision: string;
  sanitizedReason: string;
};

const normalizeRiskLevel = (level?: string | null): NormalizedRiskLevel => {
  if (!level) return 'info';
  const lower = level.toLowerCase();
  if (lower.includes('高') || lower.includes('critical') || lower.includes('high')) return 'high';
  if (lower.includes('中') || lower.includes('moderate') || lower.includes('medium')) return 'medium';
  if (lower.includes('低') || lower.includes('low')) return 'low';
  return 'info';
};

const stripReferenceFragments = (input?: string | null): string => {
  if (!input) return '';
  const normalized = input.replace(/\r\n/g, '\n');
  const referenceIndex = normalized.indexOf('--- 相关资料片段');
  const truncated = referenceIndex >= 0 ? normalized.slice(0, referenceIndex) : normalized;
  return truncated.replace(/\n{3,}/g, '\n\n').trim();
};

const removeOutlineHeadings = (input: string, outlineTitles: Set<string>): string => {
  if (!input) return '';
  const lines = input.split('\n');
  const filtered = lines.filter((line) => {
    const trimmed = line.trim();
    if (!trimmed) return true;
    return !outlineTitles.has(trimmed);
  });
  return filtered.join('\n').replace(/\n{3,}/g, '\n\n').trim();
};

const removePlainMarkdownLinks = (input?: string | null): string => {
  if (!input) return '';
  return input.replace(/https?:\/\/\S+/g, '').replace(/\[([^\]]+)\]\([^)]*\)/g, '$1').trim();
};

const stripLeadingTitleFromContent = (
  title?: string | null,
  content?: string | null
): string => {
  if (!content) return '';
  if (!title) return content;

  const normalizedTitle = title.trim();
  if (!normalizedTitle) return content;

  const normalize = (value: string) => value.replace(/[\s:：]/g, '');
  const lines = content.split('\n');
  const firstNonEmptyIndex = lines.findIndex((line) => line.trim().length > 0);

  if (firstNonEmptyIndex === -1) {
    return '';
  }

  const firstMeaningfulLine = lines[firstNonEmptyIndex];
  if (normalize(firstMeaningfulLine) !== normalize(normalizedTitle)) {
    return content;
  }

  const remainingLines = [
    ...lines.slice(0, firstNonEmptyIndex),
    ...lines.slice(firstNonEmptyIndex + 1),
  ];

  while (remainingLines.length > 0 && remainingLines[0].trim() === '') {
    remainingLines.shift();
  }

  return remainingLines.join('\n');
};

const renderTextParagraphs = (text: string, keyPrefix: string) => {
  return text
    .split(/\n+/)
    .map((paragraph, idx) => paragraph.trim())
    .filter(Boolean)
    .map((paragraph, idx) => (
      <p key={`${keyPrefix}-${idx}`} className="text-sm leading-6 text-gray-700 whitespace-pre-wrap">
        {paragraph}
      </p>
    ));
};

const buildContextExcerpt = (sections: ContractSectionOutline[]): { label: string; content: string }[] => {
  return sections.slice(0, 2).map((section) => {
    const content = (section.content || '').trim();
    const truncated = content.length > 280 ? `${content.slice(0, 280)}…` : content;
    const label = section.title?.trim() || `第 ${Number(section.index ?? 0) + 1} 条`;
    return {
      label,
      content: truncated,
    };
  });
};

interface ContractReviewDisplayProps {
  contractOutline: ContractOutlinePayload;
  contractSectionRefs: React.MutableRefObject<Map<string, HTMLDivElement>>;
  contractScrollViewportRef: React.MutableRefObject<HTMLDivElement | null>;
  highlightedSectionHashes: string[];
  sortedRiskAnalyses: RiskAnalysisRecord[];
  riskDecisions: Record<string, RiskDecision>;
  expandedRiskCards: Record<string, boolean>;
  expandedFinalSuggestions: Record<string, boolean>;
  activeRiskId: string | null;
  activeClauseId: string | null;
  activeRiskAnalysis?: RiskAnalysisRecord;
  activeRiskNote: string;
  isSavingNotes: boolean;
  notesMessage: string | null;
  isAwaitingDecisions: boolean;
  decisionError: string | null;
  isSubmittingDecisions: boolean;
  confirmedRiskItems: RiskFeedbackItemState[];
  onFocusContractSections: (analysis: RiskAnalysisRecord) => void;
  onToggleRiskCard: (riskId: string) => void;
  onToggleFinalSuggestion: (key: string) => void;
  onUpdateRiskDecision: (riskId: string, decision: RiskDecision) => void;
  onClearHighlights: () => void;
  onSaveNotes: () => void;
  onSubmitDecisions: () => void;
  onRiskNoteChange: (riskId: string, value: string) => void;
}

export const ContractReviewDisplay: React.FC<ContractReviewDisplayProps> = ({
  contractOutline,
  contractSectionRefs,
  contractScrollViewportRef,
  highlightedSectionHashes,
  sortedRiskAnalyses,
  riskDecisions,
  expandedRiskCards,
  expandedFinalSuggestions,
  activeRiskId,
  activeClauseId,
  activeRiskAnalysis,
  activeRiskNote,
  isSavingNotes,
  notesMessage,
  isAwaitingDecisions,
  decisionError,
  isSubmittingDecisions,
  confirmedRiskItems,
  onFocusContractSections,
  onToggleRiskCard,
  onToggleFinalSuggestion,
  onUpdateRiskDecision,
  onClearHighlights,
  onSaveNotes,
  onSubmitDecisions,
  onRiskNoteChange,
}) => {
  const [isNotesPanelOpen, setIsNotesPanelOpen] = React.useState(false);
  const [riskLevelFilter, setRiskLevelFilter] = React.useState<NormalizedRiskLevel | 'all'>('all');
  const [isNavigationExpanded, setIsNavigationExpanded] = React.useState(false);
  const [selectedRiskIds, setSelectedRiskIds] = React.useState<Set<string>>(new Set());
  const [showBulkActions, setShowBulkActions] = React.useState(false);
  const containerRef = React.useRef<HTMLDivElement | null>(null);
  const resizeListenersRef = React.useRef<ResizeListeners | null>(null);
  // 以 CSS 变量维护左侧面板的宽度占比，不触发 React 重新渲染
  const leftPaneWidthRef = React.useRef<number>(55);
  const resizeHandleRef = React.useRef<HTMLDivElement | null>(null);
  const notesPanelId = React.useId();
  const notesPanelTextareaId = React.useId();

  const outlineTitleSet = React.useMemo(() => {
    const titles = (contractOutline.sections || [])
      .map((section) => (section.title || '').trim())
      .filter(Boolean);
    return new Set(titles);
  }, [contractOutline]);

  // 计算各风险等级的数量
  const riskLevelCounts = React.useMemo(() => {
    const counts = { all: sortedRiskAnalyses.length, high: 0, medium: 0, low: 0, info: 0 };
    sortedRiskAnalyses.forEach((analysis) => {
      const suggestion = analysis.suggestions?.[0];
      const normalizedLevel = normalizeRiskLevel(suggestion?.risk_level || analysis.suggestions?.[0]?.risk_level);
      counts[normalizedLevel]++;
    });
    return counts;
  }, [sortedRiskAnalyses]);

  const riskFilterActiveStyles: Record<'high' | 'medium' | 'low', React.CSSProperties> = {
    high: { backgroundColor: '#dc2626', color: '#fff', borderColor: '#dc2626' },
    medium: { backgroundColor: '#d97706', color: '#fff', borderColor: '#d97706' },
    low: { backgroundColor: '#059669', color: '#fff', borderColor: '#059669' },
  };

  // 根据筛选器过滤风险分析
  const filteredRiskAnalyses = React.useMemo(() => {
    if (riskLevelFilter === 'all') return sortedRiskAnalyses;
    return sortedRiskAnalyses.filter((analysis) => {
      const suggestion = analysis.suggestions?.[0];
      const normalizedLevel = normalizeRiskLevel(suggestion?.risk_level || analysis.suggestions?.[0]?.risk_level);
      return normalizedLevel === riskLevelFilter;
    });
  }, [sortedRiskAnalyses, riskLevelFilter]);

  // 按风险等级分组
  const groupedRiskAnalyses = React.useMemo(() => {
    const groups: Record<NormalizedRiskLevel, RiskAnalysisRecord[]> = {
      high: [],
      medium: [],
      low: [],
      info: [],
    };
    sortedRiskAnalyses.forEach((analysis) => {
      const suggestion = analysis.suggestions?.[0];
      const normalizedLevel = normalizeRiskLevel(suggestion?.risk_level || analysis.suggestions?.[0]?.risk_level);
      groups[normalizedLevel].push(analysis);
    });
    return groups;
  }, [sortedRiskAnalyses]);

  const allDecisionsResolved = sortedRiskAnalyses.length > 0 && sortedRiskAnalyses.every((item) => {
    const decision = riskDecisions[item.risk_id];
    return decision && decision !== 'pending';
  });

  // 进度计算
  const processedCount = React.useMemo(() => {
    return sortedRiskAnalyses.filter((analysis) => {
      const decision = riskDecisions[analysis.risk_id];
      return decision && decision !== 'pending';
    }).length;
  }, [sortedRiskAnalyses, riskDecisions]);

  const progressPercentage = React.useMemo(() => {
    if (sortedRiskAnalyses.length === 0) return 0;
    return Math.min(100, (processedCount / sortedRiskAnalyses.length) * 100);
  }, [processedCount, sortedRiskAnalyses.length]);

  // 批量操作相关函数
  const handleToggleRiskSelection = React.useCallback((riskId: string) => {
    setSelectedRiskIds((prev) => {
      const newSet = new Set(prev);
      if (newSet.has(riskId)) {
        newSet.delete(riskId);
      } else {
        newSet.add(riskId);
      }
      return newSet;
    });
  }, []);

  const handleSelectAll = React.useCallback(() => {
    if (selectedRiskIds.size === filteredRiskAnalyses.length) {
      setSelectedRiskIds(new Set());
    } else {
      setSelectedRiskIds(new Set(filteredRiskAnalyses.map((a) => a.risk_id)));
    }
  }, [selectedRiskIds.size, filteredRiskAnalyses]);

  const handleBulkAccept = React.useCallback(() => {
    selectedRiskIds.forEach((riskId) => {
      onUpdateRiskDecision(riskId, 'accepted');
    });
    setSelectedRiskIds(new Set());
  }, [selectedRiskIds, onUpdateRiskDecision]);

  const handleBulkIgnore = React.useCallback(() => {
    selectedRiskIds.forEach((riskId) => {
      onUpdateRiskDecision(riskId, 'ignored');
    });
    setSelectedRiskIds(new Set());
  }, [selectedRiskIds, onUpdateRiskDecision]);

  const handleToggleNotesPanel = React.useCallback(() => {
    setIsNotesPanelOpen((prev) => !prev);
  }, []);

  const clampPaneWidth = React.useCallback((value: number) => Math.min(70, Math.max(30, value)), []);

  const setPaneWidth = React.useCallback((value: number) => {
    const clamped = clampPaneWidth(value);
    leftPaneWidthRef.current = clamped;
    const container = containerRef.current;
    if (container) {
      container.style.setProperty('--left-pane-width', `${clamped}%`);
    }
    const handle = resizeHandleRef.current;
    if (handle) {
      handle.setAttribute('aria-valuenow', String(Math.round(clamped)));
    }
  }, [clampPaneWidth]);

  const cleanupResizeListeners = React.useCallback(() => {
    const listeners = resizeListenersRef.current;
    if (!listeners) return;
    if (listeners.mouseMove) {
      document.removeEventListener('mousemove', listeners.mouseMove);
    }
    if (listeners.mouseUp) {
      document.removeEventListener('mouseup', listeners.mouseUp);
    }
    if (listeners.touchMove) {
      document.removeEventListener('touchmove', listeners.touchMove);
    }
    if (listeners.touchEnd) {
      document.removeEventListener('touchend', listeners.touchEnd);
      document.removeEventListener('touchcancel', listeners.touchEnd);
    }
    resizeListenersRef.current = null;
  }, []);

  const updatePaneWidth = React.useCallback((clientX: number) => {
    const container = containerRef.current;
    if (!container) return;
    const rect = container.getBoundingClientRect();
    if (rect.width <= 0) return;
    const rawPercentage = ((clientX - rect.left) / rect.width) * 100;
    if (!Number.isFinite(rawPercentage)) return;
    setPaneWidth(rawPercentage);
  }, [setPaneWidth]);

  const handleMouseDown = React.useCallback((event: React.MouseEvent<HTMLDivElement>) => {
    event.preventDefault();
    cleanupResizeListeners();
    document.body.style.removeProperty('user-select');
    document.body.style.cursor = '';
    document.body.style.userSelect = 'none';
    document.body.style.cursor = 'col-resize';
    updatePaneWidth(event.clientX);

    const handleMouseMove = (moveEvent: MouseEvent) => {
      updatePaneWidth(moveEvent.clientX);
    };

    const handleMouseUp = () => {
      cleanupResizeListeners();
      document.body.style.removeProperty('user-select');
      document.body.style.cursor = '';
    };

    resizeListenersRef.current = {
      mouseMove: handleMouseMove,
      mouseUp: handleMouseUp,
    };

    document.addEventListener('mousemove', handleMouseMove);
    document.addEventListener('mouseup', handleMouseUp);
  }, [cleanupResizeListeners, updatePaneWidth]);

  const handleTouchStart = React.useCallback((event: React.TouchEvent<HTMLDivElement>) => {
    if (event.touches.length !== 1) return;
    event.preventDefault();
    cleanupResizeListeners();
    document.body.style.removeProperty('user-select');
    document.body.style.cursor = '';
    document.body.style.userSelect = 'none';
    document.body.style.cursor = 'col-resize';
    const touch = event.touches[0];
    updatePaneWidth(touch.clientX);

    const handleTouchMove = (moveEvent: TouchEvent) => {
      if (moveEvent.touches.length !== 1) return;
      updatePaneWidth(moveEvent.touches[0].clientX);
    };

    const handleTouchEnd = () => {
      cleanupResizeListeners();
      document.body.style.removeProperty('user-select');
      document.body.style.cursor = '';
    };

    resizeListenersRef.current = {
      touchMove: handleTouchMove,
      touchEnd: handleTouchEnd,
    };

    document.addEventListener('touchmove', handleTouchMove);
    document.addEventListener('touchend', handleTouchEnd);
    document.addEventListener('touchcancel', handleTouchEnd);
  }, [cleanupResizeListeners, updatePaneWidth]);

  const handleResizeKeyDown = React.useCallback((event: React.KeyboardEvent<HTMLDivElement>) => {
    if (event.key === 'ArrowLeft') {
      event.preventDefault();
      setPaneWidth(leftPaneWidthRef.current - 2);
    } else if (event.key === 'ArrowRight') {
      event.preventDefault();
      setPaneWidth(leftPaneWidthRef.current + 2);
    }
  }, [setPaneWidth]);

  React.useEffect(() => {
    setPaneWidth(leftPaneWidthRef.current);
    return () => {
      cleanupResizeListeners();
      document.body.style.removeProperty('user-select');
      document.body.style.cursor = '';
    };
  }, [cleanupResizeListeners, setPaneWidth]);

  return (
    <div
      ref={containerRef}
      className={cn(
        "contract-review-container relative flex h-full w-full items-stretch overflow-visible"
      )}
    >
      <div
        className={cn(
          "contract-review-left flex min-h-0 h-full w-full flex-col"
        )}
        style={{ flexBasis: 'var(--left-pane-width, 55%)', flexGrow: 0, flexShrink: 0 }}
      >
        <Card className="flex h-full min-h-0 min-h-[520px] flex-col overflow-hidden border-r-2 border-gray-200 bg-gray-100">
          <div className="flex items-center justify-between border-b border-gray-200 bg-gray-100 px-6 md:px-7 py-3.5">
            <div>
              <h3 className="text-sm font-semibold text-gray-800">合同原文</h3>
              <p className="text-xs text-gray-500">共 {contractOutline.sections.length} 个段落，点击右侧风险卡片可定位至对应条款</p>
            </div>
          </div>
          <div
            ref={contractScrollViewportRef}
            className="contract-clause-viewport flex-1 overflow-y-auto px-6 md:px-7 lg:px-8 py-6 space-y-5 bg-gray-100"
          >
            {contractOutline.sections.map((section) => {
              const clauseId = section.content_hash || `${section.index}`;
              const isHighlighted = highlightedSectionHashes.includes(clauseId);
              const isActiveClause = activeClauseId === clauseId;
              const orderLabel = section.index + 1;
              const clauseContent = stripLeadingTitleFromContent(section.title, section.content);

              return (
                <div
                  key={clauseId}
                  id={`clause-${clauseId}`}
                  ref={(el) => {
                    const refMap = contractSectionRefs.current;
                    if (el) {
                      refMap.set(clauseId, el);
                    } else {
                      refMap.delete(clauseId);
                    }
                  }}
                  className={`contract-clause group rounded-xl border p-5 transition-all duration-200 ${
                    isHighlighted || isActiveClause
                      ? 'border-amber-400 bg-amber-50 shadow-[0_0_0_1px_rgba(251,191,36,0.45)] highlight'
                      : 'border-gray-200 bg-gray-50 hover:border-gray-300 hover:shadow-sm'
                  }`}
                >
                  <div className="flex items-start gap-4">
                    <div
                    className={`mt-0.5 flex h-9 w-9 flex-none items-center justify-center rounded-full border text-sm font-semibold shadow-sm ${
                        isHighlighted || isActiveClause
                          ? 'bg-amber-100 border-amber-300 text-amber-700'
                          : 'bg-gray-100 border-gray-200 text-gray-600'
                      }`}
                    >
                      {orderLabel}
                    </div>
                    <div className="min-w-0 flex-1 space-y-2.5">
                      <div className="flex items-center justify-between gap-2">
                        <p className="text-base font-semibold text-gray-800 truncate">
                          {section.title || `第 ${orderLabel} 条`}
                        </p>
                      </div>
                      <p className="text-[15px] leading-7 text-gray-700 whitespace-pre-wrap">
                        {clauseContent || ''}
                      </p>
                    </div>
                  </div>
                </div>
              );
            })}
          </div>
        </Card>
      </div>

      <div
        ref={resizeHandleRef}
        className="group flex h-full items-center justify-center px-3 cursor-col-resize select-none focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-blue-400"
        role="separator"
        aria-orientation="vertical"
        aria-label="调整左右面板宽度"
        aria-valuemin={30}
        aria-valuemax={70}
        aria-valuenow={Math.round(leftPaneWidthRef.current)}
        tabIndex={0}
        onMouseDown={handleMouseDown}
        onTouchStart={handleTouchStart}
        onKeyDown={handleResizeKeyDown}
      >
        <div className="h-12 w-1 rounded-full bg-gray-300 transition-colors group-hover:bg-gray-400 group-focus-within:bg-gray-400" />
      </div>

      <div
        className={cn(
          "contract-review-right flex min-h-0 h-full w-full flex-col pr-6 md:pr-8 lg:pr-10"
        )}
        style={{ flexBasis: 'calc(100% - var(--left-pane-width, 55%))', flexGrow: 1, flexShrink: 1 }}
      >
        <Card className={cn(
          "flex h-full min-h-0 min-h-[520px] flex-col overflow-hidden bg-white"
        )}>
          <div className="border-b border-gray-200 bg-white px-6 md:px-8 lg:px-10 py-3.5">
            <div className="flex items-center justify-between mb-3">
              <div>
                <h3 className="text-sm font-semibold text-gray-800">风险点与审核意见</h3>
                <p className="text-xs text-gray-500">逐条流式推送的审核结论</p>
              </div>
              <Badge variant="outline">{filteredRiskAnalyses.length} / {sortedRiskAnalyses.length} 条</Badge>
            </div>

            {sortedRiskAnalyses.length > 0 && progressPercentage < 100 && (
              <div className="mb-3 rounded-lg border border-gray-200 bg-gray-50 px-3 py-2.5">
                <div className="flex items-center justify-between text-xs mb-2">
                  <span className="font-medium text-gray-700">审核进度</span>
                  <span className="font-semibold text-gray-900">
                    {processedCount} / {sortedRiskAnalyses.length} 已处理
                    <span className="ml-1 text-gray-500">({progressPercentage.toFixed(0)}%)</span>
                  </span>
                </div>
                <Progress value={progressPercentage} className="h-2" />
              </div>
            )}

            <div className="flex flex-wrap items-center gap-2 mt-3">
              <Button
                size="sm"
                variant={riskLevelFilter === 'all' ? 'default' : 'outline'}
                onClick={() => setRiskLevelFilter('all')}
                className="text-xs"
              >
                全部 {riskLevelCounts.all > 0 && `(${riskLevelCounts.all})`}
              </Button>
              <Button
                size="sm"
                variant={riskLevelFilter === 'high' ? 'default' : 'outline'}
                onClick={() => setRiskLevelFilter('high')}
                className={cn(
                  'text-xs transition-colors border',
                  riskLevelFilter === 'high'
                    ? 'hover:bg-rose-700 focus-visible:ring-rose-500/30'
                    : 'border-rose-200 text-rose-700 hover:bg-rose-50'
                )}
                style={riskLevelFilter === 'high' ? riskFilterActiveStyles.high : undefined}
              >
                <AlertCircle className="h-3 w-3 mr-1" />
                高风险 {riskLevelCounts.high > 0 && `(${riskLevelCounts.high})`}
              </Button>
              <Button
                size="sm"
                variant={riskLevelFilter === 'medium' ? 'default' : 'outline'}
                onClick={() => setRiskLevelFilter('medium')}
                className={cn(
                  'text-xs transition-colors border',
                  riskLevelFilter === 'medium'
                    ? 'hover:bg-amber-700 focus-visible:ring-amber-500/30'
                    : 'border-amber-200 text-amber-700 hover:bg-amber-50'
                )}
                style={riskLevelFilter === 'medium' ? riskFilterActiveStyles.medium : undefined}
              >
                <AlertTriangle className="h-3 w-3 mr-1" />
                中风险 {riskLevelCounts.medium > 0 && `(${riskLevelCounts.medium})`}
              </Button>
              <Button
                size="sm"
                variant={riskLevelFilter === 'low' ? 'default' : 'outline'}
                onClick={() => setRiskLevelFilter('low')}
                className={cn(
                  'text-xs transition-colors border',
                  riskLevelFilter === 'low'
                    ? 'hover:bg-emerald-700 focus-visible:ring-emerald-500/30'
                    : 'border-emerald-200 text-emerald-700 hover:bg-emerald-50'
                )}
                style={riskLevelFilter === 'low' ? riskFilterActiveStyles.low : undefined}
              >
                <ShieldCheck className="h-3 w-3 mr-1" />
                低风险 {riskLevelCounts.low > 0 && `(${riskLevelCounts.low})`}
              </Button>

              <div className="ml-auto flex items-center gap-2">
                <Button
                  size="sm"
                  variant={showBulkActions ? 'default' : 'outline'}
                  onClick={() => {
                    setShowBulkActions(!showBulkActions);
                    if (showBulkActions) {
                      setSelectedRiskIds(new Set());
                    }
                  }}
                  className="text-xs"
                >
                  <SquareCheck className="h-3.5 w-3.5 mr-1" />
                  批量操作
                </Button>
                <Button
                  size="sm"
                  variant="ghost"
                  onClick={() => setIsNavigationExpanded(!isNavigationExpanded)}
                  className="text-xs text-gray-600 hover:text-gray-900"
                >
                  {isNavigationExpanded ? '隐藏' : '显示'}导航
                  <ChevronDown className={`ml-1 h-3.5 w-3.5 transition-transform ${isNavigationExpanded ? 'rotate-180' : ''}`} />
                </Button>
              </div>
            </div>

            {showBulkActions && (
              <div className="mt-3 rounded-lg border border-blue-200 bg-blue-50 px-3 py-2.5 flex items-center gap-3">
                <Checkbox
                  checked={selectedRiskIds.size === filteredRiskAnalyses.length && filteredRiskAnalyses.length > 0}
                  onCheckedChange={handleSelectAll}
                  id="select-all"
                />
                <Label htmlFor="select-all" className="text-xs font-medium text-gray-700 cursor-pointer">
                  全选 {filteredRiskAnalyses.length > 0 && `(${filteredRiskAnalyses.length})`}
                </Label>
                <div className="ml-auto flex items-center gap-2">
                  <span className="text-xs text-gray-600">已选 {selectedRiskIds.size} 项</span>
                  <Button
                    size="sm"
                    variant="default"
                    onClick={handleBulkAccept}
                    disabled={selectedRiskIds.size === 0}
                    className="h-7 text-xs"
                  >
                    批量采纳 ({selectedRiskIds.size})
                  </Button>
                  <Button
                    size="sm"
                    variant="outline"
                    onClick={handleBulkIgnore}
                    disabled={selectedRiskIds.size === 0}
                    className="h-7 text-xs"
                  >
                    批量忽略
                  </Button>
                </div>
              </div>
            )}

            {isNavigationExpanded && sortedRiskAnalyses.length > 0 && (
              <div className="mt-3 rounded-lg border border-gray-200 bg-gray-50 p-3 max-h-48 overflow-y-auto">
                <div className="space-y-3">
                  {(['high', 'medium', 'low'] as NormalizedRiskLevel[]).map((level) => {
                    const items = groupedRiskAnalyses[level];
                    if (items.length === 0) return null;
                    const meta = riskLevelMetaMap[level];
                    const LevelIcon = meta.icon;

                    return (
                      <div key={level} className="space-y-1.5">
                        <div className={`flex items-center gap-1.5 text-xs font-semibold ${meta.statusTextClass}`}>
                          <LevelIcon className="h-3.5 w-3.5" />
                          {meta.label} ({items.length})
                        </div>
                        <div className="space-y-1">
                          {items.map((analysis) => (
                            <button
                              key={analysis.risk_id}
                              onClick={() => {
                                onFocusContractSections(analysis);
                                const element = document.getElementById(`risk-${analysis.analysis_id}`);
                                element?.scrollIntoView({ behavior: 'smooth', block: 'center' });
                              }}
                              className={`w-full text-left px-2 py-1.5 rounded text-xs hover:bg-white transition-colors ${
                                activeRiskId === analysis.risk_id ? 'bg-blue-100 text-blue-900' : 'text-gray-700'
                              }`}
                            >
                              {analysis.risk_title || '未命名风险点'}
                            </button>
                          ))}
                        </div>
                      </div>
                    );
                  })}
                </div>
              </div>
            )}
          </div>

          <div className="flex min-h-0 flex-1 flex-col">
            <ScrollArea className="risk-card-scroll flex-1 h-full">
              <div className="space-y-5 px-6 md:px-8 lg:px-10 py-6">
                {filteredRiskAnalyses.length === 0 && sortedRiskAnalyses.length === 0 ? (
                  <div className="rounded-xl border border-dashed border-gray-200 bg-gray-50 p-4 text-center text-sm text-gray-500">
                    正在等待深入分析结果…
                  </div>
                ) : filteredRiskAnalyses.length === 0 ? (
                  <div className="rounded-xl border border-dashed border-gray-200 bg-gray-50 p-4 text-center text-sm text-gray-500">
                    当前筛选条件下没有风险点
                  </div>
                ) : (
                  filteredRiskAnalyses.map((analysis) => {
                    const decision = riskDecisions[analysis.risk_id] ?? 'pending';
                    const formattedSuggestions: SanitizedSuggestion[] = (analysis.suggestions || []).map((item) => ({
                      ...item,
                      sanitizedRevision: removeOutlineHeadings(removePlainMarkdownLinks(stripReferenceFragments(item.suggested_revision || '')), outlineTitleSet),
                      sanitizedReason: removeOutlineHeadings(removePlainMarkdownLinks(stripReferenceFragments(item.reason_for_suggestion || '')), outlineTitleSet),
                    }));
                    const suggestion = formattedSuggestions[0];
                    const normalizedLevel = normalizeRiskLevel(suggestion?.risk_level || analysis.suggestions?.[0]?.risk_level);
                    const meta = riskLevelMetaMap[normalizedLevel];
                    const LevelIcon = meta.icon;
                    const clauseIds = (analysis.context_sections || [])
                      .map((section) => section.content_hash || `${section.index}`)
                      .filter((id): id is string => Boolean(id));
                    const primaryClauseId = clauseIds[0];
                    const isExpanded = expandedRiskCards[analysis.risk_id] ?? false;
                    const rawProblemAnalysis = analysis.analysis_summary
                      || suggestion?.issue_description
                      || suggestion?.sanitizedReason
                      || '';
                    const problemAnalysis = removeOutlineHeadings(stripReferenceFragments(rawProblemAnalysis), outlineTitleSet)
                      || '暂无问题分析，请人工复核';
                    const hasSuggestionDetails = formattedSuggestions.some((item) => (
                      item.sanitizedRevision || item.sanitizedReason
                    ));
                    const decisionStatus = decisionStatusMeta[decision] ?? decisionStatusMeta.pending;
                    const contextExcerpts = buildContextExcerpt(analysis.context_sections || []);
                    const allProblemParagraphs = renderTextParagraphs(problemAnalysis, `${analysis.analysis_id}-problem`);
                    const problemParagraphs = isExpanded ? allProblemParagraphs : allProblemParagraphs.slice(0, 2);
                    const isActive = activeRiskId === analysis.risk_id;
                    const baseCardClass = `relative overflow-hidden rounded-2xl border p-6 transition-all duration-300 cursor-pointer ${meta.cardBgClass}`;
                    const cardClass = isActive
                      ? `${baseCardClass} border-blue-400 shadow-[0_8px_24px_rgba(59,130,246,0.2)]`
                      : `${baseCardClass} hover:border-gray-300 hover:shadow-md hover:-translate-y-0.5`;

                    return (
                      <div
                        key={analysis.analysis_id}
                        id={`risk-${analysis.analysis_id}`}
                        data-clause-id={primaryClauseId ? `clause-${primaryClauseId}` : undefined}
                        onClick={() => onFocusContractSections(analysis)}
                        className={cardClass}
                      >
                        <div className="flex flex-col gap-4">
                          <div className="flex flex-wrap items-start justify-between gap-3">
                            <div className="flex flex-1 items-start gap-3">
                              {showBulkActions && (
                                <div className="pt-1" onClick={(e) => e.stopPropagation()}>
                                  <Checkbox
                                    checked={selectedRiskIds.has(analysis.risk_id)}
                                    onCheckedChange={() => handleToggleRiskSelection(analysis.risk_id)}
                                    id={`risk-checkbox-${analysis.risk_id}`}
                                  />
                                </div>
                              )}
                              <div className="flex flex-1 flex-col gap-3">
                                <div className="flex flex-wrap items-center gap-2">
                                  <span className={`inline-flex items-center gap-1 rounded-full px-2.5 py-1 text-[11px] font-medium ${meta.tonalBadgeClass}`}>
                                    <LevelIcon className="h-3 w-3" />
                                    {meta.label}
                                  </span>
                                  <span className={`inline-flex items-center rounded-full px-2.5 py-1 text-[11px] font-medium ${decisionStatus.badgeClass}`}>
                                    {decisionStatus.text}
                                  </span>
                                </div>
                                <h3 className="text-xl font-semibold text-gray-900 tracking-tight leading-tight">
                                  {analysis.risk_title || '未命名风险点'}
                                </h3>
                              </div>
                            </div>
                            <Button
                              variant="ghost"
                              size="sm"
                              className="mt-1 flex items-center gap-1 text-xs text-slate-500 hover:text-blue-600"
                              onClick={(event) => {
                                event.stopPropagation();
                                onToggleRiskCard(analysis.risk_id);
                                if (!isExpanded) {
                                  onFocusContractSections(analysis);
                                }
                              }}
                            >
                              {isExpanded ? '收起详情' : '展开详情'}
                              <ChevronDown className={`h-3.5 w-3.5 transition-transform ${isExpanded ? 'rotate-180' : ''}`} />
                            </Button>
                          </div>
                          <div className={`space-y-1.5 text-sm leading-6 ${meta.statusTextClass}`}>
                            {problemParagraphs.length > 0 ? problemParagraphs : (
                              <p className="text-sm leading-6">
                                暂无问题分析，请人工复核。
                              </p>
                            )}
                          </div>

                          {isExpanded && contextExcerpts.length > 0 && (
                            <div className="space-y-2 rounded-xl border border-dashed border-slate-300 bg-white/70 px-3 py-3">
                              <div className="flex items-center gap-2 text-xs font-semibold text-slate-500">
                                <Eye className="h-3.5 w-3.5" /> 原文片段
                              </div>
                              {contextExcerpts.map((excerpt, idx) => (
                                <div key={`${analysis.analysis_id}-excerpt-${idx}`} className="space-y-1">
                                  <div className="text-xs font-medium text-slate-600">{excerpt.label}</div>
                                  <p className="text-sm leading-6 text-slate-700 whitespace-pre-wrap">{excerpt.content}</p>
                                </div>
                              ))}
                            </div>
                          )}

                          {isExpanded && hasSuggestionDetails && (
                            <div className={`space-y-3 rounded-xl border border-white/40 px-4 py-3 ${meta.suggestionBgClass}`}>
                              <div className="text-sm font-semibold text-gray-900">修改建议</div>
                              {formattedSuggestions.map((item, idx) => {
                                const hasRevision = Boolean(item.sanitizedRevision);
                                const hasReason = Boolean(item.sanitizedReason);
                                if (!hasRevision && !hasReason) return null;
                                return (
                                  <div key={`${analysis.analysis_id}-suggestion-${idx}`} className="space-y-3 rounded-lg bg-white/80 p-3 shadow-[inset_0_1px_0_rgba(255,255,255,0.6)]">
                                    {hasRevision && (
                                      <div className="space-y-1">
                                        <div className="text-xs font-semibold text-slate-600">建议内容</div>
                                        {renderTextParagraphs(item.sanitizedRevision, `${analysis.analysis_id}-rev-${idx}`)}
                                      </div>
                                    )}
                                    {hasReason && (
                                      <div className="space-y-1">
                                        <div className="text-xs font-semibold text-slate-600">修改理由</div>
                                        {renderTextParagraphs(item.sanitizedReason, `${analysis.analysis_id}-reason-${idx}`)}
                                      </div>
                                    )}
                                  </div>
                                );
                              })}
                            </div>
                          )}

                          {analysis.recommendation && (
                            <div className="rounded-xl border border-blue-200 bg-blue-50 px-4 py-3">
                              <div className="text-xs font-semibold text-blue-700">风险提示</div>
                              {renderTextParagraphs(analysis.recommendation, `${analysis.analysis_id}-recommend`)}
                            </div>
                          )}

                          <div className="flex flex-wrap gap-3">
                            <Button
                              size="sm"
                              variant="ghost"
                              className={`flex-1 min-w-[120px] transition-all ${
                                decision === 'accepted'
                                  ? '!bg-blue-600 hover:!bg-blue-700 !text-white shadow-md border border-blue-600'
                                  : 'border border-gray-300 !bg-white hover:!bg-gray-50 !text-gray-700'
                              }`}
                              onClick={(event) => {
                                event.stopPropagation();
                                onUpdateRiskDecision(analysis.risk_id, 'accepted');
                                onFocusContractSections(analysis);
                              }}
                            >
                              <CheckCircle
                                className={cn(
                                  'mr-1 h-4 w-4',
                                  decision === 'accepted' ? 'text-white' : 'text-slate-500',
                                )}
                              />
                              {decision === 'accepted' ? '已采纳' : '采纳'}
                            </Button>
                            <Button
                              size="sm"
                              variant="ghost"
                              className={`flex-1 min-w-[120px] transition-all ${
                                decision === 'ignored'
                                  ? '!bg-blue-600 hover:!bg-blue-700 !text-white shadow-md border border-blue-600'
                                  : 'border border-gray-300 !bg-white hover:!bg-gray-50 !text-gray-700'
                              }`}
                              onClick={(event) => {
                                event.stopPropagation();
                                onUpdateRiskDecision(analysis.risk_id, 'ignored');
                                onClearHighlights();
                              }}
                            >
                              <XCircle
                                className={cn(
                                  'mr-1 h-4 w-4',
                                  decision === 'ignored' ? 'text-white' : 'text-slate-500',
                                )}
                              />
                              {decision === 'ignored' ? '已忽略' : '忽略'}
                            </Button>
                          </div>
                        </div>
                      </div>
                    );
                  })
                )}
              </div>
            </ScrollArea>

            <div className="space-y-2 border-t border-gray-200 bg-white px-4 py-3">
              {isAwaitingDecisions && (
                <div className="rounded-md border border-blue-200 bg-blue-50 px-3 py-2 text-xs text-blue-700">
                  所有风险点已分析，请确认每条卡片的处理结果后提交。
                </div>
              )}

              {decisionError && (
                <div className="text-xs text-red-600">{decisionError}</div>
              )}

              {isAwaitingDecisions && (
                <Button
                  size="sm"
                  className="w-full"
                  onClick={onSubmitDecisions}
                  disabled={isSubmittingDecisions || !allDecisionsResolved}
                >
                  {isSubmittingDecisions ? '提交中…' : '提交风险决策'}
                </Button>
              )}
            </div>
          </div>
        </Card>

        {confirmedRiskItems.length > 0 && (
          <div className="mt-4 text-xs text-gray-500">
            已确认的风险点：{confirmedRiskItems.map((item) => item.title || item.id).join('、')}
          </div>
        )}
      </div>

      <button
        type="button"
        className={cn(
          "contract-review-notes-toggle",
          isNotesPanelOpen && "contract-review-notes-toggle-hidden"
        )}
        onClick={handleToggleNotesPanel}
        aria-expanded={isNotesPanelOpen}
        aria-controls={notesPanelId}
        aria-label={isNotesPanelOpen ? '收起批注面板' : '展开批注面板'}
      >
        <StickyNote aria-hidden="true" />
        <span>批注</span>
      </button>

      <div
        id={notesPanelId}
        className={cn(
          "contract-review-notes-panel",
          isNotesPanelOpen && "contract-review-notes-panel-open"
        )}
        role="region"
        aria-label="批注与修改"
      >
        <div className="flex h-full flex-col">
          <div className="flex items-center justify-between border-b border-gray-100 px-5 py-4">
            <div>
              <div className="text-lg font-semibold text-gray-900">批注与修改</div>
              <p className="mt-1 text-xs text-gray-500">记录团队内部意见，保存后会随风险决策一起提交。</p>
            </div>
            <Button
              variant="ghost"
              size="sm"
              onClick={handleToggleNotesPanel}
              className="h-7 text-xs text-gray-600 hover:text-gray-900"
            >
              关闭
            </Button>
          </div>

          <div className="flex-1 overflow-y-auto px-5 pb-5 pt-4">
            {activeRiskAnalysis ? (
              <div className="space-y-4">
                <div className="overflow-hidden rounded-xl border border-blue-100 bg-blue-50/80 shadow-[0_6px_14px_rgba(37,99,235,0.08)]">
                  <div className="px-4 py-3">
                  <div className="text-xs font-semibold text-blue-700">当前风险点</div>
                  <div className="mt-1 text-sm font-medium leading-6 text-blue-900">
                    {activeRiskAnalysis.risk_title}
                  </div>
                  </div>
                </div>
                <div className="rounded-xl border border-sky-200 bg-sky-50/70 px-4 py-3 shadow-[inset_0_1px_0_rgba(255,255,255,0.4)] space-y-2">
                  <Label htmlFor={notesPanelTextareaId} className="text-xs font-semibold text-gray-600">
                    内部批注
                  </Label>
                  <Textarea
                    id={notesPanelTextareaId}
                    value={activeRiskNote}
                    onChange={(event) => {
                      if (activeRiskId) {
                        onRiskNoteChange(activeRiskId, event.target.value);
                      }
                    }}
                    placeholder="记录拟定的修改、沟通要点或后续动作，便于团队协作。"
                    rows={8}
                    style={{ minHeight: 260 }}
                    className="rounded-xl border border-sky-300 bg-white/80 text-[15px] leading-6 shadow-[inset_0_1px_0_rgba(15,23,42,0.04)] focus:border-sky-400 focus:ring-2 focus:ring-sky-200"
                  />
                  <p className="text-[11px] text-gray-400">
                    保存后，此批注会同步至审核文档的批注部分，并用于后续风险决策提交。
                  </p>
                </div>
              </div>
            ) : (
              <div className="flex h-full items-center justify-center px-4 text-center text-xs text-gray-500">
                请选择右侧风险卡片查看详情，并撰写对应的内部批注。
              </div>
            )}
          </div>

          <div className="flex items-center justify-between border-t border-gray-100 px-5 py-3 text-xs">
            <Button
              variant="outline"
              size="sm"
              onClick={onSaveNotes}
              disabled={!activeRiskAnalysis || isSavingNotes}
            >
              {isSavingNotes ? '保存中…' : '保存批注'}
            </Button>
            {notesMessage && <span className="text-green-600">{notesMessage}</span>}
          </div>
        </div>
      </div>
    </div>
  );
};

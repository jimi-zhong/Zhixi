import React, { useMemo } from 'react';
import clsx from 'clsx';
import type { LucideIcon } from 'lucide-react';
import {
  AlertTriangle,
  ClipboardList,
  Clock3,
  FileText,
  FileWarning,
  Gauge,
  ShieldAlert,
} from 'lucide-react';
import type { ContractReviewMeta } from '../ChatInterface';

type RiskLevelKey = 'high' | 'medium' | 'low' | 'info';
type MetricCardKey = 'total' | 'highRisk' | 'escalation' | 'missingClauses';

interface SummaryContextInfo {
  contractName?: string | null;
  reviewModeLabel?: string | null;
  rawReviewMode?: string | null;
  updatedAt?: string | Date | null;
}

interface SummaryMetricsProps {
  contractReviewMeta: ContractReviewMeta;
  markdown: string;
  context?: SummaryContextInfo;
}

const RISK_LEVEL_COLORS: Record<RiskLevelKey, string> = {
  high: '#EF4444',
  medium: '#F59E0B',
  low: '#10B981',
  info: '#64748B',
};

const RISK_LEVEL_LABELS: Record<RiskLevelKey, string> = {
  high: '高风险',
  medium: '中风险',
  low: '低风险',
  info: '提示',
};

const CATEGORY_COLORS = [
  '#4F46E5',
  '#0EA5E9',
  '#22C55E',
  '#F97316',
  '#EC4899',
  '#8B5CF6',
  '#F59E0B',
  '#14B8A6',
  '#64748B',
];

const PLACEHOLDER_CATEGORY_LABELS = new Set([
  '请审核',
  '请专家审核',
  '请专家看看',
  '请专家看下',
  '请看一下',
  '请看下',
  '请帮我看看',
  '请审阅',
  '请再审核',
  '请确认',
]);

const RING_RADIUS = 54;
const RING_WIDTH = 14;
const VIEWBOX_SIZE = 140;
const BASE_RING_COLOR = '#E2E8F0';

const sanitizeLabel = (value: unknown): string => {
  if (typeof value === 'string') {
    return value.replace(/\s+/g, ' ').trim();
  }
  if (value === null || value === undefined) {
    return '';
  }
  return String(value).trim();
};

const stripMarkdownFormatting = (value: string): string => value
  .replace(/```[\s\S]*?```/g, ' ')
  .replace(/`[^`]*`/g, ' ')
  .replace(/\*\*/g, '')
  .replace(/[#>*_\[\]]/g, ' ')
  .replace(/\r?\n+/g, ' ')
  .replace(/\s+/g, ' ')
  .trim();

const normalizeForMatching = (value: string): string => stripMarkdownFormatting(value)
  .replace(/[，。,.:：；;、“”‘’'"·\-（）()【】《》———]/g, '')
  .replace(/\s+/g, '')
  .toLowerCase();

interface MarkdownCategoryEntry {
  key: string;
  label: string;
  value: number;
}

interface ExtractedRiskData {
  totalCount: number;
  riskLevelCounts: Record<string, number>;
  categoryMap: Map<string, { label: string; riskIds: string[] }>;
}

const extractRiskDataFromMarkdown = (markdown: string): ExtractedRiskData => {
  const result: ExtractedRiskData = {
    totalCount: 0,
    riskLevelCounts: { high: 0, medium: 0, low: 0, info: 0 },
    categoryMap: new Map(),
  };

  if (!markdown) {
    return result;
  }

  // 匹配所有风险点：#### N. 针对条款的审核意见
  const riskBlockRegex = /####\s+(\d+)\.\s+针对条款的审核意见\s*\n([\s\S]*?)(?=(?:\n####\s+\d+\.|\n###\s+最终建议|$))/g;
  let match: RegExpExecArray | null;

  while ((match = riskBlockRegex.exec(markdown))) {
    const riskNumber = match[1];
    const blockContent = match[2] || '';

    result.totalCount += 1;

    // 提取风险等级
    const riskLevelMatch = blockContent.match(/\*\*风险等级：?\*\*\s*\n?\s*([^\n]+)/);
    if (riskLevelMatch) {
      const riskLevelText = riskLevelMatch[1].trim().toLowerCase();
      if (riskLevelText.includes('高') || riskLevelText.includes('high') || riskLevelText.includes('critical')) {
        result.riskLevelCounts.high += 1;
      } else if (riskLevelText.includes('中') || riskLevelText.includes('medium') || riskLevelText.includes('moderate')) {
        result.riskLevelCounts.medium += 1;
      } else if (riskLevelText.includes('低') || riskLevelText.includes('low')) {
        result.riskLevelCounts.low += 1;
      } else {
        result.riskLevelCounts.info += 1;
      }
    } else {
      result.riskLevelCounts.info += 1;
    }

    // 提取风险类别：从"问题分析"中提取关键词作为类别
    const issueMatch = blockContent.match(/\*\*问题分析：?\*\*\s*\n?\s*([^\n*]+)/);
    if (issueMatch) {
      const issueText = issueMatch[1].trim();
      // 提取前30个字符作为类别标识
      let categoryKey = issueText.substring(0, 50).trim();
      // 移除结尾的标点符号
      categoryKey = categoryKey.replace(/[。，、；：！？,.;:!?]+$/, '');

      // 尝试识别通用的风险类别关键词
      let categoryLabel = '其他风险';
      if (issueText.match(/主体|身份|信用代码|签约方/)) {
        categoryLabel = '合同主体信息';
      } else if (issueText.match(/价款|费用|付款|价格|总价/)) {
        categoryLabel = '合同价款';
      } else if (issueText.match(/履行|交付|地点|方式/)) {
        categoryLabel = '合同履行';
      } else if (issueText.match(/质量|验收|标准|交付内容/)) {
        categoryLabel = '质量与验收';
      } else if (issueText.match(/违约|责任|赔偿|解除|终止/)) {
        categoryLabel = '违约责任';
      } else if (issueText.match(/附件|附录|技术|规格/)) {
        categoryLabel = '附件与技术规范';
      } else if (issueText.match(/期限|有效期|延期|续约/)) {
        categoryLabel = '合同期限';
      } else if (issueText.match(/保密|数据|信息安全/)) {
        categoryLabel = '保密与数据安全';
      } else {
        // 使用问题描述的前20个字符作为类别
        categoryLabel = categoryKey.length > 20 ? categoryKey.substring(0, 20) + '...' : categoryKey;
      }

      const existing = result.categoryMap.get(categoryLabel);
      if (existing) {
        existing.riskIds.push(riskNumber);
      } else {
        result.categoryMap.set(categoryLabel, { label: categoryLabel, riskIds: [riskNumber] });
      }
    }
  }

  return result;
};

const extractCategoryEntriesFromMarkdown = (markdown: string): MarkdownCategoryEntry[] => {
  const riskData = extractRiskDataFromMarkdown(markdown);
  const entries: MarkdownCategoryEntry[] = [];

  riskData.categoryMap.forEach((categoryData, categoryLabel) => {
    entries.push({
      key: categoryLabel,
      label: categoryLabel,
      value: categoryData.riskIds.length,
    });
  });

  return entries.sort((a, b) => b.value - a.value);
};

interface MetricCardStyle {
  icon: LucideIcon;
  accentClass: string;
  badgeClass: string;
  iconClass: string;
  valueColor: string;
}

const CARD_STYLE_CONFIG: Record<MetricCardKey, MetricCardStyle> = {
  total: {
    icon: ClipboardList,
    accentClass: 'border-blue-200 bg-blue-50/80 hover:bg-blue-50',
    badgeClass: 'bg-white/80 text-blue-700 shadow-sm',
    iconClass: 'bg-white/90 text-blue-600',
    valueColor: 'text-blue-700',
  },
  highRisk: {
    icon: AlertTriangle,
    accentClass: 'border-rose-200 bg-rose-50/80 hover:bg-rose-50',
    badgeClass: 'bg-white/80 text-rose-700 shadow-sm',
    iconClass: 'bg-white/90 text-rose-600',
    valueColor: 'text-rose-700',
  },
  escalation: {
    icon: ShieldAlert,
    accentClass: 'border-amber-200 bg-gradient-to-br from-amber-50 via-amber-100 to-orange-100',
    badgeClass: 'bg-white/70 text-amber-700 shadow-sm',
    iconClass: 'bg-white/80 text-amber-600',
    valueColor: 'text-amber-700',
  },
  missingClauses: {
    icon: FileWarning,
    accentClass: 'border-emerald-200 bg-gradient-to-br from-emerald-50 via-emerald-100 to-teal-100',
    badgeClass: 'bg-white/70 text-emerald-700 shadow-sm',
    iconClass: 'bg-white/80 text-emerald-600',
    valueColor: 'text-emerald-700',
  },
};

const SummaryMetrics: React.FC<SummaryMetricsProps> = ({ contractReviewMeta, markdown, context }) => {
  const contractLabel = (context?.contractName || contractReviewMeta?.filename || contractReviewMeta?.contract_title || '').trim();
  const fallbackContractLabel = contractLabel || '合同审核总结';
  const reviewModeLabel = (context?.reviewModeLabel || contractReviewMeta?.review_mode)?.trim() || undefined;

  const formattedUpdatedAt = useMemo(() => {
    if (!context?.updatedAt) return '';
    const raw = context.updatedAt instanceof Date ? context.updatedAt : new Date(context.updatedAt);
    if (Number.isNaN(raw.getTime())) return '';
    return new Intl.DateTimeFormat('zh-CN', {
      year: 'numeric',
      month: '2-digit',
      day: '2-digit',
      hour: '2-digit',
      minute: '2-digit',
    }).format(raw);
  }, [context?.updatedAt]);

  const metrics = useMemo(() => {
    // 优先从markdown中提取完整的风险数据
    const markdownRiskData = extractRiskDataFromMarkdown(markdown);

    // 如果markdown中有数据，优先使用
    if (markdownRiskData.totalCount > 0) {
      return {
        total: markdownRiskData.totalCount,
        highRisk: markdownRiskData.riskLevelCounts.high,
        escalation: contractReviewMeta?.escalation?.topics?.length ?? (contractReviewMeta as any)?.escalation_topics?.length ?? 0,
        missingClauses: contractReviewMeta?.missing_clauses?.length ?? 0,
        riskLevelCounts: markdownRiskData.riskLevelCounts as Record<RiskLevelKey, number>,
      };
    }

    // 兜底逻辑：使用contractReviewMeta中的数据
    const suggestions = contractReviewMeta?.suggestions ?? [];
    const topFindings = contractReviewMeta?.top_findings ?? [];
    const topics = contractReviewMeta?.topics ?? [];
    const escalationTopics = contractReviewMeta?.escalation?.topics ?? (contractReviewMeta as any)?.escalation_topics ?? [];
    const missingClauses = contractReviewMeta?.missing_clauses ?? [];

    const riskLevelCounts: Record<RiskLevelKey, number> = {
      high: 0,
      medium: 0,
      low: 0,
      info: 0,
    };

    let hasAuthoritativeCounts = false;

    const normalizedKey = (key: string): RiskLevelKey => {
      const lower = key.trim().toLowerCase();
      if (lower.includes('critical') || lower.includes('high') || lower.includes('严重') || lower.includes('高')) {
        return 'high';
      }
      if (lower.includes('medium') || lower.includes('moderate') || lower.includes('中')) {
        return 'medium';
      }
      if (lower.includes('low') || lower.includes('ok') || lower.includes('一般') || lower.includes('低')) {
        return 'low';
      }
      return 'info';
    };

    const addCounts = (source: Record<string, any> | null | undefined, authoritative = false): number => {
      if (!source || typeof source !== 'object') return 0;
      let added = 0;
      Object.entries(source).forEach(([rawKey, rawValue]) => {
        if (typeof rawValue !== 'number' || !Number.isFinite(rawValue)) return;
        const key = normalizedKey(rawKey);
        riskLevelCounts[key] += rawValue;
        added += rawValue;
      });
      if (authoritative && added > 0) {
        hasAuthoritativeCounts = true;
      }
      return added;
    };

    const authoritativeSources = [
      (contractReviewMeta as any)?.risk_counts,
      (contractReviewMeta as any)?.risk_level_counts,
      (contractReviewMeta as any)?.metrics?.risk_counts,
      (contractReviewMeta as any)?.metrics?.risk_level_counts,
    ];

    authoritativeSources.some((source) => addCounts(source, true) > 0);

    const mapConfidenceToLevel = (value: number | undefined | null): RiskLevelKey => {
      if (value === null || value === undefined) return 'medium';
      if (value >= 0.67) return 'low';
      if (value >= 0.34) return 'medium';
      return 'high';
    };

    const mapLabelToLevel = (label?: string | null): RiskLevelKey => {
      if (!label) return 'info';
      const normalized = label.toLowerCase();
      if (normalized.includes('高') || normalized.includes('critical') || normalized.includes('high')) return 'high';
      if (normalized.includes('中') || normalized.includes('moderate') || normalized.includes('medium')) return 'medium';
      if (normalized.includes('低') || normalized.includes('low')) return 'low';
      if (normalized.includes('缺失')) return 'high';
      if (normalized.includes('提示')) return 'info';
      return 'info';
    };

    const incrementLevel = (level: RiskLevelKey) => {
      riskLevelCounts[level] = (riskLevelCounts[level] ?? 0) + 1;
    };

    if (!hasAuthoritativeCounts) {
      topFindings.forEach((finding) => incrementLevel(mapConfidenceToLevel(finding.confidence)));
      topics.forEach((topic) => incrementLevel(mapConfidenceToLevel(topic.confidence)));
      suggestions.forEach((item: any) => incrementLevel(mapLabelToLevel(item?.risk_level)));
    }

    const totalComputed = Object.values(riskLevelCounts).reduce((sum, value) => sum + value, 0);
    const totalSuggestions = suggestions.length
      || topFindings.length
      || topics.length
      || totalComputed;

    return {
      total: totalSuggestions,
      highRisk: riskLevelCounts.high,
      escalation: escalationTopics.length || 0,
      missingClauses: missingClauses.length || 0,
      riskLevelCounts,
    };
  }, [contractReviewMeta, markdown]);

  const riskTotal = useMemo(
    () => Object.values(metrics.riskLevelCounts).reduce((sum, value) => sum + value, 0),
    [metrics.riskLevelCounts],
  );

  const pieData = useMemo(() => {
    const entries = (['high', 'medium', 'low'] as RiskLevelKey[])
      .map((level) => ({
        level,
        value: metrics.riskLevelCounts[level],
      }))
      .filter((item) => item.value > 0);
    return entries.length > 0
      ? entries
      : [{ level: 'info' as RiskLevelKey, value: 1, isEmpty: true }];
  }, [metrics.riskLevelCounts]);

  const donutSegments = useMemo(() => {
    const computedTotal = pieData.reduce((sum, item) => sum + item.value, 0);
    const total = computedTotal > 0 ? computedTotal : 1;
    const circumference = 2 * Math.PI * RING_RADIUS;
    let cumulative = 0;
    return pieData.map((item) => {
      const portion = item.value / total;
      const dashArray = `${portion * circumference} ${circumference}`;
      const dashOffset = -cumulative * circumference;
      cumulative += portion;
      const percentage = riskTotal > 0 ? Math.round((item.value / riskTotal) * 100) : 0;
      return {
        ...item,
        dashArray,
        dashOffset,
        stroke: item.isEmpty ? '#CBD5F5' : RISK_LEVEL_COLORS[item.level],
        label: RISK_LEVEL_LABELS[item.level],
        percentage,
      };
    });
  }, [pieData, riskTotal]);

  const legendItems = useMemo(
    () => (['high', 'medium', 'low'] as RiskLevelKey[]).map((level) => {
      const value = metrics.riskLevelCounts[level] ?? 0;
      const percentage = riskTotal > 0 ? (value / riskTotal) * 100 : 0;
      return {
        level,
        label: RISK_LEVEL_LABELS[level],
        value,
        color: RISK_LEVEL_COLORS[level],
        percentage,
      };
    }),
    [metrics.riskLevelCounts, riskTotal],
  );

  const primarySegment = useMemo(() => {
    if (riskTotal <= 0) return null;
    const sorted = legendItems
      .filter((item) => item.value > 0)
      .sort((a, b) => b.value - a.value);
    return sorted[0] ?? null;
  }, [legendItems, riskTotal]);

  const centerLabel = primarySegment ? primarySegment.label : '暂无分布';
  const centerValueLabel = primarySegment
    ? `${primarySegment.value} 条 · ${Math.round(primarySegment.percentage)}%`
    : '等待分析结果';
  const centerColor = primarySegment ? primarySegment.color : '#475569';

  const categoryEntries = useMemo(() => {
    // 优先从markdown中提取分类数据
    const markdownCategories = extractCategoryEntriesFromMarkdown(markdown);
    if (markdownCategories.length > 0) {
      return markdownCategories;
    }

    // 兜底逻辑：使用backend数据
    const map = new Map<string, { key: string; label: string; value: number }>();
    const increment = (key: string, label: string, amount: number) => {
      if (!label) {
        label = '未分类风险';
      }
      let resolvedLabel = sanitizeLabel(label) || '未分类风险';
      let normalizedKey = key || resolvedLabel;
      if (PLACEHOLDER_CATEGORY_LABELS.has(resolvedLabel)) {
        normalizedKey = 'placeholder';
        resolvedLabel = '未分类风险';
      }
      const existing = map.get(normalizedKey);
      if (existing) {
        existing.value += amount;
      } else if (amount > 0) {
        map.set(normalizedKey, { key: normalizedKey, label: resolvedLabel, value: amount });
      }
    };

    const metaCategoryCounts = (contractReviewMeta as any)?.risk_category_counts
      || (contractReviewMeta as any)?.metrics?.risk_category_counts;
    if (metaCategoryCounts && typeof metaCategoryCounts === 'object') {
      Object.entries(metaCategoryCounts).forEach(([rawLabel, rawValue]) => {
        const label = sanitizeLabel(rawLabel) || '未分类风险';
        const numeric = typeof rawValue === 'number' ? rawValue : Number(rawValue);
        if (Number.isFinite(numeric) && numeric > 0) {
          increment(label, label, numeric);
        }
      });
    }

    if (map.size === 0) {
      const topicsList = contractReviewMeta?.topics ?? [];
      const topicTitleMap = new Map<string, string>();
      topicsList.forEach((topic) => {
        if (!topic) return;
        const title = sanitizeLabel(topic.title) || topic.topic_id || '';
        if (topic.topic_id) {
          topicTitleMap.set(topic.topic_id, title || topic.topic_id);
        }
      });

      const suggestionItems = contractReviewMeta?.suggestions ?? [];
      suggestionItems.forEach((item: any, index: number) => {
        if (!item) return;
        const topicId = sanitizeLabel(item.topic_id) || `suggestion-${index}`;
        const title = topicTitleMap.get(item.topic_id) || sanitizeLabel(item.title) || `风险项 ${index + 1}`;
        increment(topicId, title, 1);
      });

      if (map.size === 0 && topicTitleMap.size > 0) {
        let idx = 0;
        topicTitleMap.forEach((title, topicId) => {
          idx += 1;
          increment(topicId || `topic-${idx}`, title || `主题 ${idx}`, 1);
        });
      }
    }

    if (map.size === 0 && metrics.total > 0) {
      increment('uncategorized', '未分类风险', metrics.total);
    }

    const entries = Array.from(map.values()).filter((entry) => entry.value > 0);
    entries.sort((a, b) => b.value - a.value);
    return entries;
  }, [contractReviewMeta, markdown, metrics.total]);

  const categoryTotal = useMemo(
    () => categoryEntries.reduce((sum, entry) => sum + entry.value, 0),
    [categoryEntries],
  );

  const categoryAugmentedEntries = useMemo(
    () => categoryEntries.map((entry, index) => ({
      ...entry,
      color: CATEGORY_COLORS[index % CATEGORY_COLORS.length],
    })),
    [categoryEntries],
  );

  const categorySegments = useMemo(() => {
    if (categoryAugmentedEntries.length === 0) {
      const circumference = 2 * Math.PI * RING_RADIUS;
      return [{
        key: 'empty',
        label: '暂无数据',
        value: 1,
        color: '#CBD5F5',
        dashArray: `${circumference} ${circumference}`,
        dashOffset: 0,
        percentage: 100,
        isEmpty: true,
      }];
    }

    const totalForSegments = categoryTotal > 0
      ? categoryTotal
      : categoryAugmentedEntries.reduce((sum, entry) => sum + entry.value, 0) || 1;
    const circumference = 2 * Math.PI * RING_RADIUS;
    let cumulative = 0;
    return categoryAugmentedEntries.map((entry) => {
      const portion = entry.value / totalForSegments;
      const dashArray = `${portion * circumference} ${circumference}`;
      const dashOffset = -cumulative * circumference;
      cumulative += portion;
      const percentage = categoryTotal > 0 ? Math.round((entry.value / categoryTotal) * 100) : 0;
      return {
        ...entry,
        dashArray,
        dashOffset,
        percentage,
        isEmpty: false,
      };
    });
  }, [categoryAugmentedEntries, categoryTotal]);

  const categoryLegendItems = useMemo(
    () => categoryAugmentedEntries.map((entry) => {
      const percentage = categoryTotal > 0 ? (entry.value / categoryTotal) * 100 : 0;
      return {
        key: entry.key,
        label: entry.label,
        value: entry.value,
        color: entry.color,
        percentage,
      };
    }),
    [categoryAugmentedEntries, categoryTotal],
  );

  const categoryPrimarySegment = useMemo(() => {
    if (categoryTotal <= 0) return null;
    const sorted = categoryLegendItems
      .filter((item) => item.value > 0)
      .sort((a, b) => b.value - a.value);
    return sorted[0] ?? null;
  }, [categoryLegendItems, categoryTotal]);

  const categoryCenterLabel = categoryPrimarySegment ? categoryPrimarySegment.label : '暂无类别';
  const categoryCenterValueLabel = categoryPrimarySegment
    ? `${categoryPrimarySegment.value} 条 · ${Math.round(categoryPrimarySegment.percentage)}%`
    : '等待分析结果';
  const categoryCenterColor = categoryPrimarySegment ? categoryPrimarySegment.color : '#475569';

  const cards = useMemo(
    () => ([
      { key: 'total' as MetricCardKey, label: '风险建议总数', value: metrics.total, description: '生成的修改建议与风险提示条目' },
      { key: 'highRisk' as MetricCardKey, label: '高风险条目', value: metrics.highRisk, description: '需要优先谈判处理的高风险数量' },
    ]),
    [metrics],
  );

  return (
    <div className="space-y-4">
      <div className="rounded-2xl bg-gradient-to-r from-slate-900 via-indigo-900 to-slate-800 px-6 py-5 text-white shadow-[0_12px_40px_rgba(15,23,42,0.25)]">
        <div className="flex flex-wrap items-center justify-between gap-4">
          <div className="flex items-center gap-3">
            <span className="flex h-11 w-11 items-center justify-center rounded-2xl bg-white/15 backdrop-blur">
              <FileText className="h-5 w-5" />
            </span>
            <div className="flex flex-col">
              <span className="text-xs font-medium uppercase tracking-wide text-blue-100">当前合同</span>
              <span className="text-base font-semibold leading-tight text-white">
                {fallbackContractLabel}
              </span>
            </div>
          </div>
          <div className="flex flex-wrap items-center gap-3 text-xs font-medium text-blue-100">
            {reviewModeLabel && (
              <span className="inline-flex items-center gap-1 rounded-full bg-white/10 px-3 py-1">
                <Gauge className="h-3.5 w-3.5" />
                {reviewModeLabel}
              </span>
            )}
            {formattedUpdatedAt && (
              <span className="inline-flex items-center gap-1 rounded-full bg-white/10 px-3 py-1">
                <Clock3 className="h-3.5 w-3.5" />
                更新于 {formattedUpdatedAt}
              </span>
            )}
          </div>
        </div>
      </div>

      <div className="grid grid-cols-1 gap-5 sm:grid-cols-2">
        {cards.map((card) => {
          const style = CARD_STYLE_CONFIG[card.key];
          const Icon = style.icon;
          const numericValue = Number(card.value) || 0;
          const isEmpty = numericValue === 0;
          const displayValue = isEmpty ? '暂无' : numericValue;
          return (
            <div
              key={card.key}
              className={clsx(
                'relative overflow-hidden rounded-2xl border px-6 py-6 shadow-sm transition-all duration-300 cursor-pointer',
                style.accentClass,
                isEmpty ? 'opacity-90' : 'hover:-translate-y-1 hover:shadow-xl hover:scale-[1.02]',
              )}
            >
              <div className="flex items-start justify-between">
                <span
                  className={clsx(
                    'inline-flex items-center rounded-full px-3 py-1.5 text-sm font-medium tracking-wide',
                    style.badgeClass,
                    isEmpty && 'bg-gray-100 text-gray-400 shadow-none',
                  )}
                >
                  {card.label}
                </span>
                <span
                  className={clsx(
                    'flex h-12 w-12 items-center justify-center rounded-xl border border-white/60 text-sm shadow-inner',
                    style.iconClass,
                  )}
                >
                  <Icon className="h-6 w-6" />
                </span>
              </div>
              <div
                className={clsx(
                  'mt-4 text-4xl sm:text-5xl font-bold tracking-tight',
                  isEmpty ? 'text-gray-400' : style.valueColor,
                )}
              >
                {displayValue}
              </div>
              <p
                className={clsx(
                  'mt-3 text-sm leading-5',
                  isEmpty ? 'text-gray-400' : 'text-slate-600',
                )}
              >
                {card.description}
              </p>
            </div>
          );
        })}
      </div>

      <div className="grid gap-6 lg:grid-cols-2">
        <div className="flex w-full min-h-[360px] flex-col rounded-2xl border border-gray-200 bg-white px-5 py-5 shadow-sm">
          <div className="w-full">
            <h4 className="text-sm font-semibold text-gray-800">风险等级分布</h4>
          </div>
          <div className="mt-4 flex flex-col items-center gap-4">
            <div className="relative flex h-44 w-44 items-center justify-center">
              <svg viewBox={`0 0 ${VIEWBOX_SIZE} ${VIEWBOX_SIZE}`} className="h-full w-full">
                <circle
                  cx={VIEWBOX_SIZE / 2}
                  cy={VIEWBOX_SIZE / 2}
                  r={RING_RADIUS}
                  fill="transparent"
                  stroke={BASE_RING_COLOR}
                  strokeWidth={RING_WIDTH}
                />
                {donutSegments.map((segment) => (
                  <circle
                    key={segment.level}
                    cx={VIEWBOX_SIZE / 2}
                    cy={VIEWBOX_SIZE / 2}
                    r={RING_RADIUS}
                    fill="transparent"
                    stroke={segment.stroke}
                    strokeWidth={RING_WIDTH}
                    strokeDasharray={segment.dashArray}
                    strokeDashoffset={segment.dashOffset}
                    strokeLinecap="round"
                    transform={`rotate(-90 ${VIEWBOX_SIZE / 2} ${VIEWBOX_SIZE / 2})`}
                    opacity={segment.level === 'info' && segment.isEmpty ? 0.4 : 1}
                  >
                    <title>{`${segment.label}：${segment.level === 'info' && segment.isEmpty ? '暂无数据' : `${segment.value} 条（${segment.percentage}%）`}`}</title>
                  </circle>
                ))}
              </svg>
              <div className="absolute flex h-24 w-24 flex-col items-center justify-center rounded-full border border-gray-100 bg-white text-center shadow-[inset_0_1px_0_rgba(255,255,255,0.6)]">
                <span className="text-[11px] font-medium text-gray-500">主导风险</span>
                <span className="mt-1 text-sm font-semibold" style={{ color: centerColor }}>
                  {centerLabel}
                </span>
                <span className="mt-1 text-[11px] text-gray-500">{centerValueLabel}</span>
              </div>
            </div>
            <div className="w-full space-y-2">
              {legendItems.map((item) => {
                const isZero = item.value === 0;
                const percentageLabel = riskTotal > 0 ? `${Math.round(item.percentage)}%` : '--';
                return (
                  <div key={item.label} className="flex items-center justify-between text-xs rounded-lg px-2 py-1.5 transition-all duration-200 hover:bg-gray-50 cursor-pointer">
                    <div className="flex items-center gap-2">
                      <span
                        className="inline-flex h-2.5 w-2.5 rounded-full"
                        style={{ backgroundColor: item.color, opacity: isZero ? 0.35 : 1 }}
                      />
                      <span className={clsx('font-medium', isZero ? 'text-gray-400' : 'text-gray-600')}>
                        {item.label}
                      </span>
                    </div>
                    <div className="flex items-center gap-3">
                      <span className={clsx('font-semibold', isZero ? 'text-gray-400' : 'text-gray-900')}>
                        {item.value}
                      </span>
                      <span className={clsx('text-[11px]', isZero ? 'text-gray-400' : 'text-gray-500')}>
                        {percentageLabel}
                      </span>
                    </div>
                  </div>
                );
              })}
            </div>
          </div>
          <div className="mt-auto w-full border-t border-dashed border-gray-200 pt-3 text-xs text-gray-500">
            总计 {metrics.total || 0} 条建议
          </div>
        </div>

        <div className="flex w-full min-h-[360px] flex-col rounded-2xl border border-gray-200 bg-white px-5 py-5 shadow-sm">
          <div className="w-full">
            <h4 className="text-sm font-semibold text-gray-800">风险类别分布</h4>
          </div>
          <div className="mt-4 flex flex-col items-center gap-4">
            <div className="relative flex h-44 w-44 items-center justify-center">
              <svg viewBox={`0 0 ${VIEWBOX_SIZE} ${VIEWBOX_SIZE}`} className="h-full w-full">
                <circle
                  cx={VIEWBOX_SIZE / 2}
                  cy={VIEWBOX_SIZE / 2}
                  r={RING_RADIUS}
                  fill="transparent"
                  stroke={BASE_RING_COLOR}
                  strokeWidth={RING_WIDTH}
                />
                {categorySegments.map((segment) => (
                  <circle
                    key={segment.key}
                    cx={VIEWBOX_SIZE / 2}
                    cy={VIEWBOX_SIZE / 2}
                    r={RING_RADIUS}
                    fill="transparent"
                    stroke={segment.color}
                    strokeWidth={RING_WIDTH}
                    strokeDasharray={segment.dashArray}
                    strokeDashoffset={segment.dashOffset}
                    strokeLinecap="round"
                    transform={`rotate(-90 ${VIEWBOX_SIZE / 2} ${VIEWBOX_SIZE / 2})`}
                    opacity={segment.isEmpty ? 0.35 : 1}
                  >
                    <title>{segment.isEmpty ? '暂无分类数据' : `${segment.label}：${segment.value} 条（${segment.percentage}%）`}</title>
                  </circle>
                ))}
              </svg>
              <div className="absolute flex h-24 w-24 flex-col items-center justify-center rounded-full border border-gray-100 bg-white text-center shadow-[inset_0_1px_0_rgba(255,255,255,0.6)]">
                <span className="text-[11px] font-medium text-gray-500">重点类别</span>
                <span className="mt-1 text-sm font-semibold" style={{ color: categoryCenterColor }}>
                  {categoryCenterLabel}
                </span>
                <span className="mt-1 text-[11px] text-gray-500">{categoryCenterValueLabel}</span>
              </div>
            </div>
            <div className="w-full space-y-2">
              {categoryLegendItems.length > 0 ? categoryLegendItems.map((item) => {
                const percentageLabel = categoryTotal > 0 ? `${Math.round(item.percentage)}%` : '--';
                return (
                  <div key={item.key} className="flex items-center justify-between text-xs rounded-lg px-2 py-1.5 transition-all duration-200 hover:bg-gray-50 cursor-pointer">
                    <div className="flex items-center gap-2">
                      <span
                        className="inline-flex h-2.5 w-2.5 rounded-full"
                        style={{ backgroundColor: item.color }}
                      />
                      <span className="font-medium text-gray-600">
                        {item.label}
                      </span>
                    </div>
                    <div className="flex items-center gap-3">
                      <span className="font-semibold text-gray-900">
                        {item.value}
                      </span>
                      <span className="text-[11px] text-gray-500">
                        {percentageLabel}
                      </span>
                    </div>
                  </div>
                );
              }) : (
                <div className="rounded-lg border border-dashed border-gray-200 px-3 py-2 text-center text-xs text-gray-400">
                  暂无分类数据
                </div>
              )}
            </div>
          </div>
          <div className="mt-auto w-full border-t border-dashed border-gray-200 pt-3 text-xs text-gray-500">
            已归类 {categoryTotal || 0} 条风险
          </div>
        </div>
      </div>
    </div>
  );
};

export default SummaryMetrics;

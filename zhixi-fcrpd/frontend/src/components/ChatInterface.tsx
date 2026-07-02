// src/components/ChatInterface.tsx (已修改为流式版本)

import React, { useState, useEffect, useRef, useMemo } from 'react'; // 增加了 useRef
import { flushSync } from 'react-dom';
import { useNavigate } from 'react-router-dom';
import { apiClient, UploadResponse, ConversationDetail } from '../lib/api'; // 导入 UploadResponse 类型
import { useContractReviewStore } from '../stores/contractReviewStore';
import { useDeepResearchStore } from '../stores/deepResearchStore';
import { Button } from './ui/button';
import { cn } from './ui/utils';
import { Textarea } from './ui/textarea';
import { Input } from './ui/input';
import { Checkbox } from './ui/checkbox';
import { ScrollArea } from './ui/scroll-area';
import { Card } from './ui/card';
import { Avatar, AvatarFallback } from './ui/avatar';
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from './ui/select';
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from './ui/dialog';
import { Label } from './ui/label';
import { Badge } from './ui/badge';
import { Separator } from './ui/separator';
import { FileUploadArea, FileUploadItem, FileUploadStatus } from './FileUploadArea';
import { motion, AnimatePresence, Variants } from 'framer-motion';
// import zhixiLogo from 'figma:asset/...';
import {
  Send,
  Paperclip,
  Mic,
  User,
  Bot,
  Search,
  Globe,
  Filter,
  FileText,
  Download,
  ArrowRight,
  AlertCircle,
  ShieldCheck,
  Sparkles,
  FileCheck,
  CheckCircle,
  XCircle,
  ChevronDown,
  PenSquare,
  Plus,
  Loader2,
  Copy,
  FileDown,
} from 'lucide-react';
import ReactMarkdown from 'react-markdown';
import remarkGfm from 'remark-gfm';
import rehypeRaw from 'rehype-raw';
import rehypeSanitize, { defaultSchema } from 'rehype-sanitize';
import { ErrorBoundary } from './ErrorBoundary';
import { ContractReviewDisplay } from './ContractReviewDisplay';
import SummaryMetrics from './contract-review/SummaryMetrics';
import DocumentComparisonView,
  {
    DocumentComparisonResult,
    DiffBlock,
    DiffPayload,
    DocumentComparisonReportDetail,
  } from './DocumentComparisonView';

const progressLineRegex = /^\s*\d+\.\s*正在.+$/;
const DOWNLOAD_LINK_REGEX = /(^|[^\[(])(\/api\/downloads-(?:pay-)?complaints\/[^\s)]+)/g;
const DOWNLOAD_LINK_BASE = (() => {
  try {
    return apiClient.getApiBaseUrl().replace(/\/+$/, '');
  } catch (err) {
    console.warn('Unable to resolve API base URL for complaint downloads:', err);
    return '';
  }
})();

function enrichDownloadLinks(text: string): string {
  if (!text || !DOWNLOAD_LINK_BASE) {
    return text;
  }
  return text.replace(
    DOWNLOAD_LINK_REGEX,
    (_match: string, prefix: string, path: string) =>
      `${prefix || ''}[${path}](${DOWNLOAD_LINK_BASE}${path})`
  );
}

export interface FastPathTopicDetail {
  topic_id: string;
  title: string;
  status: string;
  finding_markdown: string;
  citations: string[];
  confidence: number;
  escalation: boolean;
  suggestions: string[];
  metrics?: Record<string, any>;
}

export interface ContractReviewMeta {
  top_findings: FastPathTopicDetail[];
  missing_clauses: Array<{ topic_id: string; title: string; reason: string }>;
  suggestions: Array<{ topic_id: string; title: string; suggestion: string }>;
  session_id?: string;
  filename?: string;
  updated_at?: string;
  review_mode?: string;
  mode?: string;
  contract_title?: string;
  last_reviewed_at?: string;
  coverage: {
    topics_planned: number;
    topics_completed: number;
    missing: string[];
    low_confidence: string[];
    escalation: string[];
  };
  metrics: {
    hits: number;
    tokens: number;
    latency_ms: number;
  };
  escalation: {
    auto_escalate: boolean;
    topics: string[];
  };
  topics: FastPathTopicDetail[];
  word_generate_url?: string;
  word_generate_payload?: Record<string, any>;
  word_download_url?: string;
}

export interface ContractSectionOutline {
  index: number;
  title: string;
  content: string;
  paragraph_span?: [number, number];
  span_quality?: number;
  content_hash?: string;
}

export interface ContractOutlinePayload {
  session_id: string;
  filename?: string;
  sections: ContractSectionOutline[];
}

export interface RiskFeedbackItemState {
  id: string;
  title: string;
  source?: string;
  description?: string;
  order?: number;
  status?: string;
  selected?: boolean;
  isNew?: boolean;
}

export interface RiskAnalysisSuggestion {
  issue_description?: string;
  risk_level?: string | null;
  suggested_revision?: string;
  reason_for_suggestion?: string;
  original_text_snippet?: string;
  source_block_id?: string;
}

export interface RiskGuidanceSource {
  title: string;
  page?: string;
  snippet?: string;
}

export type SourceFacet = 'all' | 'local' | 'web';

export interface RetrievedSource {
  source_type: string;
  source_display: string;
  source_url?: string | null;
  qid?: string | null;
  label?: string | null;
  description?: string | null;
  alias?: string | null;
  snippet?: string | null;
}

export interface RetrievalStats {
  local?: number;
  web?: number;
  [key: string]: number | undefined;
}

const SOURCE_FILTER_OPTIONS: { key: SourceFacet; label: string }[] = [
  { key: 'all', label: '全部' },
  { key: 'local', label: '内部' },
  { key: 'web', label: '网页' },
];

const SOURCE_LABEL_MAP: Record<string, string> = {
  local: '内部资料',
  web: '网页来源',
};

export interface RiskAnalysisRecord {
  analysis_id: string;
  risk_id: string;
  risk_title: string;
  risk_order: number;
  risk_source?: string;
  analysis_summary?: string;
  recommendation?: string;
  suggestions: RiskAnalysisSuggestion[];
  context_sections: ContractSectionOutline[];
  guidance_sources?: RiskGuidanceSource[];
}

export type RiskDecision = 'pending' | 'accepted' | 'ignored';

interface DeepResearchEvidenceItem {
  evidence_id: string;
  task_id: string;
  source?: string;
  source_display?: string;
  source_type?: string;
  source_url?: string | null;
  snippet?: string | null;
  metadata?: Record<string, any>;
}

interface DeepResearchTaskProgress {
  task_id: string;
  title: string;
  status: 'pending' | 'in_progress' | 'completed';
  summary?: string;
  evidence: DeepResearchEvidenceItem[];
  stats?: Record<string, any>;
}

type DeepResearchStageKey = 'idle' | 'planning' | 'awaiting-confirmation' | 'executing';

const DEEP_RESEARCH_STAGE_META: Record<DeepResearchStageKey, {
  label: string;
  description: string;
  badgeClass: string;
  icon: React.ElementType;
}> = {
  idle: {
    label: '准备就绪',
    description: '请在下方输入研究课题并提交，系统将生成研究方案与执行任务。',
    badgeClass: 'bg-slate-100 text-slate-600 border border-slate-200',
    icon: FileText,
  },
  planning: {
    label: '方案生成中',
    description: 'AI 正在拆解研究目标与任务，请稍候查看方案草案。',
    badgeClass: 'bg-blue-100 text-blue-700 border border-blue-200',
    icon: Sparkles,
  },
  'awaiting-confirmation': {
    label: '等待确认',
    description: '请审核方案草案，可在确认前编辑任务或重新生成。',
    badgeClass: 'bg-amber-100 text-amber-700 border border-amber-200',
    icon: AlertCircle,
  },
  executing: {
    label: '执行中',
    description: '代理正在执行多项研究任务，右侧展示进度、证据与报告。',
    badgeClass: 'bg-emerald-100 text-emerald-700 border border-emerald-200',
    icon: Loader2,
  },
};

// 将数字转中文数字（1-99）
function toChineseNumeral(n: number): string {
  const digits = ['零','一','二','三','四','五','六','七','八','九'];
  if (n <= 10) return ['','一','二','三','四','五','六','七','八','九','十'][n] || String(n);
  if (n < 20) return '十' + digits[n - 10];
  const tens = Math.floor(n / 10);
  const ones = n % 10;
  return digits[tens] + '十' + (ones ? digits[ones] : '');
}

function stripProgressArtifacts(text: string): string {
  if (!text) return '';
  const filtered = text
    .split(/\r?\n/)
    .filter((line) => {
      const trimmed = line.trim();
      if (!trimmed) return true;
      let probe = trimmed;
      if (trimmed.startsWith('`') && trimmed.endsWith('`')) {
        probe = trimmed.slice(1, -1).trim();
      }
      if (!probe) return true;
      return !progressLineRegex.test(probe);
    });
  return filtered.join('\n').replace(/\n{3,}/g, '\n\n').trim();
}

const normalizeGuidanceSources = (raw: any): RiskGuidanceSource[] => {
  if (!Array.isArray(raw)) return [];
  return raw
    .filter((item) => item && typeof item === 'object')
    .map((item) => {
      const title = String(item.title ?? '参考资料');
      const entry: RiskGuidanceSource = { title };
      if (item.page !== undefined && item.page !== null && item.page !== '') {
        entry.page = String(item.page);
      }
      if (item.snippet) {
        entry.snippet = String(item.snippet);
      }
      return entry;
    });
};

const emptyDiffPayload: DiffPayload = Object.freeze({
  doc_a: { line_count: 0 },
  doc_b: { line_count: 0 },
  blocks: [],
});

const ensureDiffPayload = (raw: unknown): DiffPayload => {
  if (!raw || typeof raw !== 'object') {
    return emptyDiffPayload;
  }

  const candidate = raw as Partial<DiffPayload>;
  const docA = candidate.doc_a && typeof candidate.doc_a === 'object' ? candidate.doc_a : { line_count: 0 };
  const docB = candidate.doc_b && typeof candidate.doc_b === 'object' ? candidate.doc_b : { line_count: 0 };
  const blocks: DiffBlock[] = Array.isArray(candidate.blocks)
    ? candidate.blocks.map((item) => {
        const block = item as Partial<DiffBlock>;
        return {
          id: String(block.id ?? ''),
          tag: (block.tag as DiffBlock['tag']) ?? 'equal',
          a: {
            start: Number(block.a?.start ?? 0),
            end: Number(block.a?.end ?? 0),
            lines: Array.isArray(block.a?.lines)
              ? block.a!.lines.map((line) => String(line ?? ''))
              : [],
          },
          b: {
            start: Number(block.b?.start ?? 0),
            end: Number(block.b?.end ?? 0),
            lines: Array.isArray(block.b?.lines)
              ? block.b!.lines.map((line) => String(line ?? ''))
              : [],
          },
          preview: block.preview,
        } as DiffBlock;
      })
    : [];

  return {
    doc_a: {
      line_count: typeof docA.line_count === 'number' ? docA.line_count : 0,
    },
    doc_b: {
      line_count: typeof docB.line_count === 'number' ? docB.line_count : 0,
    },
    blocks,
  };
};

const ensureDocMetadata = (raw: unknown): DocumentComparisonResult['doc_metadata'] => {
  if (!raw || typeof raw !== 'object') {
    return {
      doc_a: { basename: '文档A', full_path: null },
      doc_b: { basename: '文档B', full_path: null },
    };
  }
  const candidate = raw as Record<string, unknown>;
  const docA = candidate.doc_a && typeof candidate.doc_a === 'object' ? (candidate.doc_a as Record<string, unknown>) : {};
  const docB = candidate.doc_b && typeof candidate.doc_b === 'object' ? (candidate.doc_b as Record<string, unknown>) : {};
  return {
    doc_a: {
      basename: typeof docA.basename === 'string' ? (docA.basename as string) : '文档A',
      full_path: typeof docA.full_path === 'string' ? (docA.full_path as string) : null,
    },
    doc_b: {
      basename: typeof docB.basename === 'string' ? (docB.basename as string) : '文档B',
      full_path: typeof docB.full_path === 'string' ? (docB.full_path as string) : null,
    },
  };
};

const normalizeComparisonResult = (raw: unknown): DocumentComparisonResult | null => {
  if (!raw || typeof raw !== 'object') {
    return null;
  }

  const candidate = raw as Partial<DocumentComparisonResult> & { success?: unknown };
  if (typeof candidate.success !== 'boolean') {
    return null;
  }

  const wordDownloadPath = typeof candidate.word_download_path === 'string' ? candidate.word_download_path : null;
  let wordDownloadUrl: string | null = null;
  if (typeof candidate.wordDownloadUrl === 'string') {
    wordDownloadUrl = candidate.wordDownloadUrl;
  } else if (wordDownloadPath) {
    const filename = wordDownloadPath.split('/').pop();
    if (filename) {
      wordDownloadUrl = `${apiClient.getApiBaseUrl()}/downloads/${filename}`;
    }
  }

  const report = candidate.report && typeof candidate.report === 'object'
    ? (candidate.report as DocumentComparisonResult['report'])
    : null;

  const warnings: string[] | undefined = Array.isArray(candidate.warnings)
    ? candidate.warnings.map((item) => String(item))
    : undefined;

  const result: DocumentComparisonResult = {
    success: candidate.success,
    report,
    diff: ensureDiffPayload(candidate.diff),
    word_download_path: wordDownloadPath,
    wordDownloadUrl,
    warnings,
    doc_metadata: ensureDocMetadata(candidate.doc_metadata),
    error: typeof candidate.error === 'string' ? candidate.error : undefined,
  };

  return result;
};

const buildComparisonSummary = (result: DocumentComparisonResult): string => {
  if (!result.success) {
    return `### 文档对比失败\n\n${result.error || '系统未能完成对比分析，请稍后重试。'}`;
  }

  let finalContent = '### AI文档对比分析报告\n\n';
  if (result.report?.overall_summary) {
    finalContent += `**核心差异总结:**\n${result.report.overall_summary}\n\n---\n\n`;
    const details = result.report.comparison_details;
    if (details && details.length > 0) {
      finalContent += '**详细差异点:**\n';
      details.forEach((item: DocumentComparisonReportDetail, index: number) => {
        finalContent += `${index + 1}. **${item.section_or_clause}** (类型: ${item.change_type})\n`;
        finalContent += `   - **风险与建议:** ${item.analysis_and_risk}\n\n`;
      });
    } else {
      finalContent += '未发现详细的结构化差异点。\n\n';
    }
  } else {
    finalContent += 'AI未能生成有效的结构化报告，请直接查看下方差异视图。\n\n';
  }

  if (result.wordDownloadUrl) {
    finalContent += `\n\n**[点击此处下载带批注的Word对比文档](${result.wordDownloadUrl})**`;
  }

  finalContent += '\n\n> 已生成并排对比视图，请在下方查看高亮差异。';
  return finalContent;
};

const tryParseComparisonMessage = (content: string): { summary: string; result: DocumentComparisonResult } | null => {
  if (!content || typeof content !== 'string') return null;
  try {
    const parsed = JSON.parse(content);
    const normalized = normalizeComparisonResult(parsed);
    if (!normalized) return null;
    const summary = stripProgressArtifacts(buildComparisonSummary(normalized));
    return { summary, result: normalized };
  } catch (err) {
    return null;
  }
};

// --- 解决方案：简化后的 Markdown 规范化函数 ---
function normalizeMarkdown(src: string, addMainTitle: boolean) {
  if (!src) return '';
  let text = src.replace(/\r\n/g, '\n').replace(/\uFEFF/g, '').replace(/&nbsp;/g, ' ');

  // 仅在法律评估模块且AI未生成主标题时，自动补上文档大标题
  if (addMainTitle && !/^\s*#\s+/.test(text)) {
    text = `# 法律合规评估意见书\n\n${text}`;
  }

  const unicodeSpaceRegex = /[\u00A0\u1680\u2000-\u200A\u202F\u205F\u3000]/g;
  const bulletPrefixRegex = /^[-\*\+•·●▪◦‣]\s+/;

  const lines = text.split('\n');
  const convertedLines: string[] = [];
  let lastHeadingLevel = 0;
  let lastThirdNumber: number | null = null;
  let insideSubLevel = false;
  let parentThirdNumber: number | null = null;
  let lastSubNumber: number | null = null;
  let insideFence = false;

  for (const line of lines) {
    const sanitized = line.replace(unicodeSpaceRegex, ' ');
    const trimmed = sanitized.trim();

    if (!trimmed) {
      convertedLines.push('');
      continue;
    }

    let content = trimmed;

    if (trimmed.startsWith('```')) {
      convertedLines.push(sanitized);
      insideFence = !insideFence;
      continue;
    }

    if (insideFence) {
      convertedLines.push(sanitized);
      continue;
    }

    // 移除常见的包裹标签或粗体标记，便于匹配标题模式
    content = content.replace(/<\/?(strong|b)>/gi, '').trim();
    content = content.replace(bulletPrefixRegex, '').trimStart();
    content = content.replace(/^\*{2}([^*]+?)\*{2}/, '$1').trimStart();
    if (content.startsWith('**') && content.endsWith('**') && content.length > 4) {
      content = content.slice(2, -2).trim();
    }

    const isTopLevel = /^[一二三四五六七八九十百千万零〇]{1,3}、\s*\S+/.test(content);
    const isSecondLevel = /^[\(（][一二三四五六七八九十百千万零〇]{1,3}[\)）]\s*\S+/.test(content);
    const thirdLevelMatch = content.match(/^(\d+)[\.、\)]\s*(.*)$/);
    const thirdLevelParenMatch = thirdLevelMatch ? null : content.match(/^[\(（](\d+)[\)）]\s*(.*)$/);
    const numberMatch = thirdLevelMatch || thirdLevelParenMatch;
    const isThirdLevel = Boolean(numberMatch);

    if (isTopLevel) {
      convertedLines.push(`## ${content.replace(/\s+$/, '')}`);
      lastHeadingLevel = 2;
      lastThirdNumber = null;
      insideSubLevel = false;
      parentThirdNumber = null;
      lastSubNumber = null;
      continue;
    }

    if (isSecondLevel) {
      convertedLines.push(`### ${content.replace(/\s+$/, '')}`);
      lastHeadingLevel = 3;
      lastThirdNumber = null;
      insideSubLevel = false;
      parentThirdNumber = null;
      lastSubNumber = null;
      continue;
    }

    if (isThirdLevel) {
      const numValue = numberMatch ? parseInt(numberMatch[1], 10) : null;
      const trailingRaw = numberMatch ? numberMatch[2] || '' : '';
      const trailingText = trailingRaw.trim();
      const isParenNumber = Boolean(thirdLevelParenMatch);
      const hasInlineAfterColon = /[：:]/.test(trailingText) && !/[：:]\s*$/.test(trailingText);
      const hasOtherInlinePunctuation = /[，,。；;！!？?]/.test(trailingText);
      const hasInlineContent = !isParenNumber && trailingText.length > 0 && (hasInlineAfterColon || hasOtherInlinePunctuation);

      if (hasInlineContent) {
        insideSubLevel = false;
        parentThirdNumber = null;
        lastSubNumber = null;
        convertedLines.push(sanitized);
        continue;
      }

      if (insideSubLevel && numValue !== null && parentThirdNumber !== null && numValue > parentThirdNumber) {
        // 新的同级三级标题，退出子级模式
        insideSubLevel = false;
        parentThirdNumber = null;
        lastSubNumber = null;
      }

      let treatAsSubLevel = insideSubLevel || isParenNumber;
      if (!treatAsSubLevel && lastHeadingLevel === 3 && numValue !== null) {
        if (numValue === 1 || (lastThirdNumber !== null && numValue < lastThirdNumber)) {
          treatAsSubLevel = true;
        }
      }

      if (treatAsSubLevel) {
        if (!insideSubLevel) {
          insideSubLevel = true;
          parentThirdNumber = lastThirdNumber ?? numValue;
          lastSubNumber = null;
        }

        const displayNumber: number = numValue ?? ((lastSubNumber ?? 0) + 1);
        lastSubNumber = displayNumber;
        const subHeadingText = trailingText || content.replace(/^(\d+[\.、\)]|[\(（]\d+[\)）])\s*/, '').trim();
        convertedLines.push(`##### (${displayNumber}) ${subHeadingText}`.trim());
        lastHeadingLevel = 5;
        continue;
      }

      insideSubLevel = false;
      parentThirdNumber = null;
      lastSubNumber = null;
      if (numValue !== null) {
        lastThirdNumber = numValue;
      }
      convertedLines.push(`#### ${content.replace(/\s+$/, '')}`);
      lastHeadingLevel = 4;
      continue;
    }

    // 普通段落直接返回
    convertedLines.push(sanitized);
  }

  text = convertedLines.join('\n');

  // 关键字段加粗（保留此业务逻辑）
  const emphasize = ['评估结论','最终建议','问题分析','风险等级','修改建议','重点','结论','推荐意见'];
  for (const kw of emphasize) {
    // 使用更安全的正则表达式，避免重复加粗
    // 注意：在 new RegExp() 中需要双重转义反斜杠
    const re = new RegExp(`(^|[^\\*])(${kw})(?!\\*)`, 'gm');
    text = text.replace(re, (_m, p1, p2) => `${p1}**${p2}**`);
  }

  // 确保标题前后有空行，这是一个好的Markdown实践，可以保留
  // 确保标题前有空行
  text = text.replace(/([^\n])\n(#{1,4}\s)/g, '$1\n\n$2');
  // 确保标题后有空行
  text = text.replace(/(#{1,4}\s.*)\n([^\n])/g, '$1\n\n$2');

  // 清理多余的连续空行（最多保留一个空行，即两个换行符）
  text = text.replace(/\n{3,}/g, '\n\n');

  

  return text.trim();
}

// 统一的 Markdown 渲染组件：内置常用元素的样式，避免依赖 .prose
function MarkdownRenderer({ content, addMainTitle }: { content: string, addMainTitle: boolean }) {
  const withDownloadLinks = enrichDownloadLinks(content || "");
  const normalized = normalizeMarkdown(withDownloadLinks, addMainTitle);
  // 安全阈值：过长文本使用纯文本渲染，避免性能问题或浏览器卡顿
  if ((normalized?.length || 0) > 120000) {
    return <pre className="whitespace-pre-wrap text-lg leading-relaxed">{normalized}</pre>;
  }
  // 限制允许的标签与属性：允许 a[href|target|rel], sup；禁止 style/script 等
  const baseSchema = defaultSchema || {
    tagNames: [
      'p','a','strong','em','code','pre','blockquote','ul','ol','li','h1','h2','h3','h4','h5','h6','table','thead','tbody','tr','th','td','sup','br','hr'
    ],
    attributes: { a: ['href','target','rel'] },
  } as any;
  const sanitizeSchema: any = {
    ...baseSchema,
    tagNames: Array.from(new Set([...(baseSchema.tagNames || []), 'sup'])),
    attributes: {
      ...(baseSchema.attributes || {}),
      a: [
        ...((baseSchema.attributes && baseSchema.attributes.a) || []),
        ['href'],
        ['target'],
        ['rel']
      ],
    },
  };
  const useRaw = /<[^>]+>/.test(normalized);
  const plugins: any[] = useRaw
    ? [rehypeRaw, [rehypeSanitize, sanitizeSchema]]
    : [[rehypeSanitize, sanitizeSchema]];
  return (
    <>
      <style>{`
        /* Force Tailwind utilities to work by overriding @layer base styles */
        .max-w-none h1.text-4xl { font-size: 2.25rem !important; }
        .max-w-none h1.font-extrabold { font-weight: 800 !important; }
        .max-w-none h1.mt-8 { margin-top: 2rem !important; }
        .max-w-none h1.mb-4 { margin-bottom: 1rem !important; }
        .max-w-none h1.pb-3 { padding-bottom: 0.75rem !important; }
        .max-w-none h1.leading-tight { line-height: 1.25 !important; }

        .max-w-none h2.text-3xl { font-size: 1.875rem !important; }
        .max-w-none h2.font-bold { font-weight: 700 !important; }
        .max-w-none h2.mt-6 { margin-top: 1.5rem !important; }
        .max-w-none h2.mb-3 { margin-bottom: 0.75rem !important; }
        .max-w-none h2.pb-2 { padding-bottom: 0.5rem !important; }
        .max-w-none h2.leading-snug { line-height: 1.375 !important; }

        .max-w-none h3.text-2xl { font-size: 1.5rem !important; }
        .max-w-none h3.font-semibold { font-weight: 600 !important; }
        .max-w-none h3.mt-5 { margin-top: 1.25rem !important; }
        .max-w-none h3.mb-3 { margin-bottom: 0.75rem !important; }
        .max-w-none h3.leading-snug { line-height: 1.375 !important; }

        .max-w-none h4.text-xl { font-size: 1.25rem !important; }
        .max-w-none h4.font-medium { font-weight: 500 !important; }
        .max-w-none h4.mt-4 { margin-top: 1rem !important; }
        .max-w-none h4.mb-2 { margin-bottom: 0.5rem !important; }
        .max-w-none h4.leading-normal { line-height: 1.5 !important; }

        .max-w-none h5.text-lg { font-size: 1.125rem !important; }
        .max-w-none h5.font-medium { font-weight: 500 !important; }
        .max-w-none h5.mt-3 { margin-top: 0.75rem !important; }
        .max-w-none h5.mb-2 { margin-bottom: 0.5rem !important; }
        .max-w-none h5.leading-normal { line-height: 1.5 !important; }

        .max-w-none p.text-lg { font-size: 1.125rem !important; }
        .max-w-none p.leading-loose { line-height: 2 !important; }
        .max-w-none p.mb-5 { margin-bottom: 1.25rem !important; }
        .max-w-none p.font-normal { font-weight: 400 !important; }

        .max-w-none ul.text-lg { font-size: 1.125rem !important; }
        .max-w-none ol.text-lg { font-size: 1.125rem !important; }
        .max-w-none li.text-lg { font-size: 1.125rem !important; }

        /* Blockquote styles for legal citations */
        .max-w-none blockquote.border-l-4 { border-left-width: 4px !important; }
        .max-w-none blockquote.border-amber-500 { border-left-color: rgb(245, 158, 11) !important; }
        .max-w-none blockquote.bg-amber-50\/80 { background-color: rgba(255, 251, 235, 0.8) !important; }
        .max-w-none blockquote.pl-5 { padding-left: 1.25rem !important; }
        .max-w-none blockquote.pr-4 { padding-right: 1rem !important; }
        .max-w-none blockquote.py-4 { padding-top: 1rem !important; padding-bottom: 1rem !important; }
        .max-w-none blockquote.text-sm { font-size: 0.875rem !important; }
        .max-w-none blockquote.text-gray-700 { color: rgb(55, 65, 81) !important; }
        .max-w-none blockquote.my-6 { margin-top: 1.5rem !important; margin-bottom: 1.5rem !important; }
        .max-w-none blockquote.rounded-r-md { border-top-right-radius: 0.375rem !important; border-bottom-right-radius: 0.375rem !important; }
        .max-w-none blockquote.shadow-sm { box-shadow: 0 1px 2px 0 rgb(0 0 0 / 0.05) !important; }
      `}</style>
      <div className="max-w-none text-gray-800 [&_strong]:font-semibold [&_b]:font-semibold break-words">
        <ReactMarkdown
      remarkPlugins={[remarkGfm]}
      rehypePlugins={plugins}
      components={{
        p: ({ node, ...props }) => (
          <p className="text-lg leading-loose mb-5 font-normal whitespace-pre-wrap" {...props} />
        ),
        ul: ({ node, ...props }) => (
          <ul className="pl-6 space-y-2 mb-5 text-lg [&>li]:relative [&>li]:pl-2 [&>li::before]:content-[''] [&>li::before]:absolute [&>li::before]:left-[-1rem] [&>li::before]:top-[0.65em] [&>li::before]:w-1.5 [&>li::before]:h-1.5 [&>li::before]:rounded-full [&>li::before]:bg-blue-500" {...props} />
        ),
        ol: ({ node, ...props }) => (
          <ol className="pl-6 space-y-2 mb-5 text-lg [&>li]:relative [&>li]:pl-2" {...props} />
        ),
        li: ({ node, ...props }) => (
          <li className="font-normal text-lg leading-loose whitespace-pre-wrap" {...props} />
        ),
        h1: ({ node, ...props }) => (
          <h1 className="text-4xl font-extrabold mt-8 mb-4 pb-3 leading-tight" {...props} />
        ),
        h2: ({ node, ...props }) => (
          <h2 className="text-3xl font-bold mt-6 mb-3 pb-2 leading-snug" {...props} />
        ),
        h3: ({ node, ...props }) => (
          <h3 className="text-2xl font-semibold mt-5 mb-3 leading-snug" {...props} />
        ),
        h4: ({ node, ...props }) => (
          <h4 className="text-xl font-medium mt-4 mb-2 leading-normal" {...props} />
        ),
        h5: ({ node, ...props }) => (
          <h5 className="text-lg font-medium mt-3 mb-2 leading-normal" {...props} />
        ),

        a: ({ node, ...props }) => (
          <a className="text-blue-600 underline hover:text-blue-700 transition-colors" target="_blank" rel="noreferrer" {...props} />
        ),
        code: (props: any) => {
          const { inline, children, ...rest } = props || {};
          if (inline) {
            return <code className="bg-gray-100 rounded px-1.5 py-0.5 text-sm font-mono text-gray-800" {...rest}>{children}</code>;
          }
          const textContent = React.Children.toArray(children)
            .map(child => (typeof child === 'string' ? child : ''))
            .join('');
          const handleCopy = () => {
            try {
              void navigator.clipboard.writeText(textContent);
            } catch (err) {
              console.error('复制原文片段失败:', err);
            }
          };
          return (
            <div className="relative mb-4">
              <pre className="rounded-xl border border-gray-200 bg-gray-50 px-4 py-3 text-base leading-relaxed text-gray-800 whitespace-pre-wrap break-words">
                <code className="whitespace-pre-wrap" {...rest}>{children}</code>
              </pre>
              <button
                type="button"
                onClick={handleCopy}
                className="absolute right-3 top-3 inline-flex items-center rounded-md border border-gray-200 bg-white/90 px-2 py-1 text-xs text-gray-600 shadow-sm transition hover:bg-gray-100"
              >
                复制
              </button>
            </div>
          );
        },
        blockquote: ({ node, ...props }) => (
          <blockquote className="border-l-4 border-amber-500 bg-amber-50/80 pl-5 pr-4 py-4 text-sm text-gray-700 my-6 rounded-r-md shadow-sm" {...props} />
        ),
        table: ({ node, ...props }) => (
          <div className="overflow-x-auto my-4">
            <table className="min-w-full border border-gray-200 text-lg" {...props} />
          </div>
        ),
        th: ({ node, ...props }) => (
          <th className="border border-gray-200 px-3 py-2 bg-gray-50 text-left text-lg" {...props} />
        ),
        td: ({ node, ...props }) => (
          <td className="border border-gray-200 px-3 py-2 align-top text-lg" {...props} />
        ),
      }}
    >
          {normalized}
        </ReactMarkdown>
      </div>
    </>
  );
}
export interface Message {
  id: string;
  type: 'user' | 'assistant' | 'error';
  content: string;
  timestamp: Date;
  sources?: RetrievedSource[];
  retrievalStats?: RetrievalStats;
}

// --- 核心修改 1: 更新 props 接口 ---
interface ChatInterfaceProps {
  activeModel: string;
  setActiveModel: React.Dispatch<React.SetStateAction<string>>;
  activeModes: string[];
  setActiveModes: React.Dispatch<React.SetStateAction<string[]>>;
  activeFunction: string;
  activeConversation: ConversationDetail | null;
  setActiveConversation: React.Dispatch<React.SetStateAction<ConversationDetail | null>>;
  refreshConversations: (moduleName: string) => Promise<void>;
  setActiveConversationId: React.Dispatch<React.SetStateAction<number | null>>;
}

interface UploadedFile {
  id: string;
  name: string;
  size: number;
  path: string; // 新增 path 字段来存储后端返回的路径
}

type ComplaintSectionKey = 'issue' | 'account' | 'communication' | 'others';

interface ComplaintUploadedFile extends UploadedFile {
  status: FileUploadStatus;
  error?: string;
}

type ComplaintUploadsState = Record<ComplaintSectionKey, ComplaintUploadedFile[]>;

const COMPLAINT_SECTION_ORDER: ComplaintSectionKey[] = ['issue', 'account', 'communication', 'others'];

const COMPLAINT_SECTION_META: Record<ComplaintSectionKey, { title: string; description: string }> = {
  issue: {
    title: '投诉举报内容',
    description: '上传反映问题的主体描述、事件经过、聊天记录等核心材料。',
  },
  account: {
    title: '核查情况',
    description: '提供涉事账户的基本信息、交易流水、风控记录等资料。',
  },
  communication: {
    title: '客服沟通情况',
    description: '上传与客服沟通的录音、聊天记录、邮件往来等材料，帮助快速还原沟通轨迹。',
  },
  others: {
    title: '其他材料',
    description: '补充性证明,如产品说明、服务协议、法律依据等。',
  },
};

const COMPLAINT_ACCEPTED_FORMATS = 'DOC, DOCX, PDF, XLS, XLSX, JPG, JPEG, PNG, GIF';

const COMPLAINT_CATEGORY_OPTIONS = [
  { value: 'transaction_information', label: '交易信息类' },
  { value: 'payment_account_restriction', label: '支付账户限制类' },
  { value: 'withdrawal_service_fee', label: '提现服务费类' },
  { value: 'real_name_verification', label: '实名认证类' },
  { value: 'transaction_limit', label: '交易年限额类' },
  { value: 'merchant_management', label: '特约商户管理类' },
  { value: 'unlicensed_operation', label: '无证经营类' },
  { value: 'localized_physical_merchant', label: '实体商户本地化经营类' },
  { value: 'barcode_payment', label: '条码支付类' },
  { value: 'outsourcing_provider', label: '外包服务商类' },
  { value: 'personal_information_protection', label: '个人信息保护类' },
  { value: 'anti_money_laundering', label: '洗钱类举报' },
  { value: 'antitrust_unfair_competition', label: '垄断和不正当竞争类举报' },
  { value: 'fraud_victim', label: '被诈骗类' },
  { value: 'account_breach', label: '被盗类' },
  { value: 'gambling_control', label: '赌博类' },
];

const PAYMENT_COMPLAINT_CATEGORY_OPTIONS = [
  { value: 'anti_gambling_anti_fraud_risk_management', label: '反诈骗风险管控类【最优先】' },
  { value: 'personal_anti_money_laundering_compliance', label: '个人反洗钱合规履职' },
  { value: 'authorized_authorities_supervision', label: '有权机关管控' },
  { value: 'transaction_disputes', label: '交易纠纷【优先】' },
  { value: 'user_defrauded_transactions', label: '用户被骗交易' },
  { value: 'merchant_risk_disposal', label: '商户风险处置' },
  { value: 'merchant_products_and_business_rules', label: '商户产品和业务规则' },
  { value: 'user_denied_transactions', label: '用户否认交易【优先】' },
  { value: 'personal_payment_products_and_business_rules', label: '个人支付产品和业务规则类' },
  { value: 'compliance_strategies', label: '合规策略类' },
  { value: 'other', label: '其他' },
  { value: 'non_tenpay_issues', label: '非财付通问题' },
];

const createEmptyComplaintUploads = (): ComplaintUploadsState => ({
  issue: [],
  account: [],
  communication: [],
  others: [],
});
const models = [
  { id: 'qwen3', name: 'Qwen3.5' },
  // { id: 'deepseek-v3', name: 'DeepSeek V3.1' },
  // { id: 'deepseek-r1', name: 'DeepSeek R1' },
  // { id: 'glm-4.6v', name: 'GLM-4.6V' },
  // { id: 'hunyuan', name: 'Hunyuan' },
  // { id: 'kimi-k2', name: 'Kimi K2' }
];

const workModes = [
  { id: 'deep-qa-mode', name: '深度问答', icon: Search },
  { id: 'web-search', name: '联网搜索', icon: Globe },
  { id: 'result-refinement', name: '结果精排', icon: Filter },
  { id: 'long-document', name: '长文深度处理', icon: FileText }
];

const specializedFields = [
  { id: 'payment', name: '支付', icon: FileText },
  { id: 'securities', name: '证券', icon: FileText },
  { id: 'credit', name: '信贷', icon: FileText },
  { id: 'insurance', name: '保险', icon: FileText }
];
const pageVariants: Variants  = {
  initial: {
    opacity: 0,
    y: 20,
    scale: 0.98
  },
  animate: {
    opacity: 1,
    y: 0,
    scale: 1,
    transition: {
      duration: 0.5,
      ease: "easeInOut"
    }
  },
  exit: {
    opacity: 0,
    y: -20,
    scale: 0.98,
    transition: {
      duration: 0.3,
      ease: "easeInOut"
    }
  }
};
const titleVariants: Variants = {
  initial: {
    opacity: 0,
    y: 30,
    scale: 0.95
  },
  animate: {
    opacity: 1,
    y: 0,
    scale: 1,
    transition: {
      duration: 0.6,
      delay: 0.1,
      ease: "easeInOut"
    }
  }
};
const contentVariants: Variants = {
  initial: {
    opacity: 0,
    y: 40
  },
  animate: {
    opacity: 1,
    y: 0,
    transition: {
      duration: 0.6,
      delay: 0.2,
      ease: "easeInOut"
    }
  }
};


export function ChatInterface({
  activeModel,
  setActiveModel,
  activeModes,
  setActiveModes,
  activeFunction,
  activeConversation,
  setActiveConversation,
  refreshConversations,
  setActiveConversationId,
}: ChatInterfaceProps) {
  // Router hooks
  const navigate = useNavigate();

  // Contract review store hooks
  const initSession = useContractReviewStore((state) => state.initSession);
  const setContractOutlineInStore = useContractReviewStore((state) => state.setContractOutline);
  const handleSSEEventInStore = useContractReviewStore((state) => state.handleSSEEvent);

  // Deep research store hooks
  const initDeepResearchSession = useDeepResearchStore((state) => state.initSession);
  const setDeepResearchPlanInStore = useDeepResearchStore((state) => state.setPlan);
  const setDeepResearchStageInStore = useDeepResearchStore((state) => state.setStage);
  const setDeepResearchTasksInStore = useDeepResearchStore((state) => state.setTasks);
  const setDeepResearchEvidenceInStore = useDeepResearchStore((state) => state.setEvidence);
  const setDeepResearchReportPathInStore = useDeepResearchStore((state) => state.setReportPath);
  const addDeepResearchProgressEvent = useDeepResearchStore((state) => state.addProgressEvent);
  const updateDeepResearchTask = useDeepResearchStore((state) => state.updateTask);

  const [messages, setMessages] = useState<Message[]>([]);
  const [inputValue, setInputValue] = useState('');
  const [isLoading, setIsLoading] = useState(false);
  const [progressText, setProgressText] = useState<string | null>(null); // 流程进度小气泡
  const [showWorkspaceDialog, setShowWorkspaceDialog] = useState(false); // 进入工作台对话框
  const [complaintCategory, setComplaintCategory] = useState<string>(() => {
    return COMPLAINT_CATEGORY_OPTIONS[0].value;
  });
  const [pendingSessionId, setPendingSessionId] = useState<string | null>(null); // 待处理的 sessionId

  useEffect(() => {
    if (progressText !== null) {
      console.log('[ChatInterface] progressText updated:', progressText);
    }
  }, [progressText]);
  const [uploadedFiles, setUploadedFiles] = useState<UploadedFile[]>([]);
  const [baseFile, setBaseFile] = useState<UploadedFile | null>(null);
  const [compareFile, setCompareFile] = useState<UploadedFile | null>(null);
  const [comparisonResult, setComparisonResult] = useState<DocumentComparisonResult | null>(null);
  const [activeDiffBlockId, setActiveDiffBlockId] = useState<string | null>(null);
  const [complaintUploads, setComplaintUploads] = useState<ComplaintUploadsState>(() =>
    createEmptyComplaintUploads()
  );
  const [activeFields, setActiveFields] = useState<string[]>([]);
  const [reviewMode, setReviewMode] = useState<'standard' | 'expert'>('standard');
  const [contractReviewMeta, setContractReviewMeta] = useState<ContractReviewMeta | null>(null);
  const [wordRequestInfo, setWordRequestInfo] = useState<{ url?: string; payload?: any; downloadUrl?: string } | null>(null);
  const [isGeneratingWord, setIsGeneratingWord] = useState(false);
  const [lastUserQuery, setLastUserQuery] = useState('');
  const initialSessionIdRef = useRef(`session-react-${Date.now()}-${Math.random()}`);
  const [sessionId, setSessionId] = useState<string>(initialSessionIdRef.current);
  const messagesEndRef = useRef<HTMLDivElement>(null); // 用于自动滚动到消息末尾
  const contractSectionRefs = useRef<Map<string, HTMLDivElement>>(new Map());
  const contractScrollViewportRef = useRef<HTMLDivElement | null>(null);
  const [streamingMessageId, setStreamingMessageId] = useState<string | null>(null); // 当前流式消息ID
  const [contractOutline, setContractOutline] = useState<ContractOutlinePayload | null>(null);
  const [pendingRiskItems, setPendingRiskItems] = useState<RiskFeedbackItemState[]>([]);
  const [confirmedRiskItems, setConfirmedRiskItems] = useState<RiskFeedbackItemState[]>([]);
  const [isAwaitingFeedback, setIsAwaitingFeedback] = useState(false);
  const [isSubmittingFeedback, setIsSubmittingFeedback] = useState(false);
  const [riskAnalyses, setRiskAnalyses] = useState<RiskAnalysisRecord[]>([]);
  const [riskDecisions, setRiskDecisions] = useState<Record<string, RiskDecision>>({});
  const [feedbackError, setFeedbackError] = useState<string | null>(null);
  const [highlightedSectionHashes, setHighlightedSectionHashes] = useState<string[]>([]);
  const [activeRiskId, setActiveRiskId] = useState<string | null>(null);
  const [activeClauseId, setActiveClauseId] = useState<string | null>(null);
  const [expandedRiskCards, setExpandedRiskCards] = useState<Record<string, boolean>>({});
  const [expandedFinalSuggestions, setExpandedFinalSuggestions] = useState<Record<string, boolean>>({});
  const [riskNotes, setRiskNotes] = useState<Record<string, string>>({});
  const [isSavingNotes, setIsSavingNotes] = useState(false);
  const [notesMessage, setNotesMessage] = useState<string | null>(null);
  const [isAwaitingDecisions, setIsAwaitingDecisions] = useState(false);
  const [isSubmittingDecisions, setIsSubmittingDecisions] = useState(false);
  const [decisionError, setDecisionError] = useState<string | null>(null);
  const [contractReviewMarkdown, setContractReviewMarkdown] = useState<string>('');
  const [activeSourceFilter, setActiveSourceFilter] = useState<SourceFacet>('all');
  const [deepResearchStage, setDeepResearchStage] = useState<'idle' | 'planning' | 'awaiting-confirmation' | 'executing'>('idle');
  const [deepResearchPlan, setDeepResearchPlan] = useState<any | null>(null);
  const [deepResearchPlanDraft, setDeepResearchPlanDraft] = useState<string>('');
  const [deepResearchPlanError, setDeepResearchPlanError] = useState<string | null>(null);
  const complaintCategoryLabel = useMemo(() => {
    const options = activeFunction === 'payment-complaint'
      ? PAYMENT_COMPLAINT_CATEGORY_OPTIONS
      : COMPLAINT_CATEGORY_OPTIONS;
    return options.find((item) => item.value === complaintCategory)?.label ?? options[0].label;
  }, [complaintCategory, activeFunction]);
  const [deepResearchTasks, setDeepResearchTasks] = useState<DeepResearchTaskProgress[]>([]);
  const [deepResearchEvidence, setDeepResearchEvidence] = useState<DeepResearchEvidenceItem[]>([]);
  const [deepResearchReportPath, setDeepResearchReportPath] = useState<string | null>(null);
  const deepResearchPlanMessageRef = useRef<string | null>(null);

  const hasComplaintUploadInProgress = useMemo(
    () =>
      (activeFunction === 'complaint-report' || activeFunction === 'payment-complaint') &&
      COMPLAINT_SECTION_ORDER.some((section) =>
        complaintUploads[section].some((item) => item.status === 'uploading')
      ),
    [activeFunction, complaintUploads]
  );

  const complaintUploadErrors = useMemo(
    () =>
      activeFunction === 'complaint-report' || activeFunction === 'payment-complaint'
        ? COMPLAINT_SECTION_ORDER.flatMap((section) =>
            complaintUploads[section]
              .filter((item) => item.status === 'error' && item.error)
              .map((item) => `${item.name}${item.error ? `：${item.error}` : ''}`)
          )
        : [],
    [activeFunction, complaintUploads]
  );

  const reviewSessionId = contractReviewMeta?.session_id || contractOutline?.session_id || sessionId;
  const isExpertReviewActive = reviewMode === 'expert' && Boolean(contractOutline);
  const isContractSummaryView = activeFunction === 'contract-review'
    && !contractOutline
    && Boolean(contractReviewMeta)
    && !isExpertReviewActive
    && !isAwaitingFeedback
    && !isAwaitingDecisions
    && !isLoading;
  const reviewedFileName = contractReviewMeta?.filename
    || (wordRequestInfo?.payload && (wordRequestInfo.payload as any).filename)
    || activeConversation?.title
    || '当前合同';

  const shouldAddMainTitle = activeFunction === 'legal-assessment';

  useEffect(() => {
    if (activeFunction !== 'document-analysis') {
      setComparisonResult(null);
      setActiveDiffBlockId(null);
    }
  }, [activeFunction]);

  useEffect(() => {
    if (activeFunction !== 'complaint-report' && activeFunction !== 'payment-complaint') {
      setComplaintUploads(createEmptyComplaintUploads());
    } else if (activeFunction === 'complaint-report' || activeFunction === 'payment-complaint') {
      // 功能切换时重置为对应功能的第一个类别
      const options = activeFunction === 'payment-complaint'
        ? PAYMENT_COMPLAINT_CATEGORY_OPTIONS
        : COMPLAINT_CATEGORY_OPTIONS;
      setComplaintCategory(options[0].value);
    }
  }, [activeFunction]);

  useEffect(() => {
    if (activeFunction === 'complaint-report' || activeFunction === 'payment-complaint') {
      setComplaintUploads(createEmptyComplaintUploads());
      // 重置为对应功能的第一个类别
      const options = activeFunction === 'payment-complaint'
        ? PAYMENT_COMPLAINT_CATEGORY_OPTIONS
        : COMPLAINT_CATEGORY_OPTIONS;
      setComplaintCategory(options[0].value);
    }
  }, [activeConversation?.id, activeFunction]);

  useEffect(() => {
    contractSectionRefs.current.clear();
    if (contractScrollViewportRef.current) {
      contractScrollViewportRef.current.scrollTo({ top: 0 });
    }
    setHighlightedSectionHashes([]);
    setActiveRiskId(null);
    setActiveClauseId(null);
    setExpandedRiskCards({});
    setExpandedFinalSuggestions({});
  }, [contractOutline]);

  useEffect(() => {
    setExpandedFinalSuggestions({});
  }, [contractReviewMeta?.suggestions]);

  // Initialize deep research session when starting
  useEffect(() => {
    if (activeFunction === 'deep-research' && sessionId) {
      // Sync session ID to store
      initDeepResearchSession(sessionId);
    }
  }, [activeFunction, sessionId, initDeepResearchSession]);

  const buildWordRequestInfo = (meta: ContractReviewMeta | null): { url?: string; payload?: any; downloadUrl?: string } | null => {
    if (!meta) return null;
    const payload = { ...(meta.word_generate_payload || {}) } as Record<string, any>;
    const fallbackSession = payload.session_id || contractOutline?.session_id || sessionId;
    if (fallbackSession && !payload.session_id) {
      payload.session_id = fallbackSession;
    }
    const uploadedPath = payload.uploaded_file_path || uploadedFiles[0]?.path;
    if (uploadedPath) {
      payload.uploaded_file_path = uploadedPath;
    }
    if (!payload.active_model_id && activeModel) {
      payload.active_model_id = activeModel;
    }
    if (!payload.user_query && lastUserQuery) {
      payload.user_query = lastUserQuery;
    }
    if (!payload.review_mode) {
      payload.review_mode = reviewMode;
    }
    if (!payload.standard_profile) {
      payload.standard_profile = reviewMode === 'standard' ? 'fastpath' : 'interactive';
    }
    const hasRequiredFields = Boolean(payload.session_id && payload.uploaded_file_path && payload.active_model_id);
    if (!hasRequiredFields) {
      return meta.word_download_url ? { url: meta.word_generate_url, payload: undefined, downloadUrl: meta.word_download_url } : null;
    }
    const url = meta.word_generate_url || '/api/v1/contract-review/generate-word';
    return {
      url,
      payload,
      downloadUrl: meta.word_download_url,
    };
  };

  const normalizeLegacyMeta = (raw: any): ContractReviewMeta | null => {
    if (!raw || typeof raw !== 'object') return null;
    const looksModern =
      (typeof raw.mode === 'string')
      || ('top_findings' in raw && 'coverage' in raw && 'metrics' in raw)
      || ('metrics' in raw && raw.metrics && typeof raw.metrics === 'object'
        && ('risk_category_counts' in raw.metrics
          || 'risk_level_counts' in raw.metrics
          || 'risk_counts' in raw.metrics))
      || ('risk_category_counts' in raw)
      || ('topics' in raw && Array.isArray(raw.topics));

    if (looksModern) {
      const meta = { ...raw } as ContractReviewMeta;
      if (!meta.mode) {
        meta.mode = 'standard';
      }
      return meta;
    }

    if ('coverage' in raw && typeof raw.coverage === 'object') {
      const legacyCoverage = raw.coverage;
      const normalizedSuggestions = Array.isArray(raw.suggestions)
        ? raw.suggestions.map((item: any) => ({
            topic_id: String(item?.topic_id ?? ''),
            title: String(item?.title ?? ''),
            suggestion: String(item?.suggestion ?? ''),
          }))
        : [];
      const missingClauses = Array.isArray(legacyCoverage.missing_clauses)
        ? legacyCoverage.missing_clauses.map((item: string) => ({
            topic_id: item,
            title: item,
            reason: '建议补充或人工确认',
          }))
        : [];
      return {
        top_findings: [],
        missing_clauses: missingClauses,
        suggestions: normalizedSuggestions,
        coverage: {
          topics_planned: legacyCoverage.total_tasks ?? 0,
          topics_completed: legacyCoverage.completed ?? 0,
          missing: Array.isArray(legacyCoverage.missing_clauses) ? legacyCoverage.missing_clauses : [],
          low_confidence: Array.isArray(legacyCoverage.low_confidence) ? legacyCoverage.low_confidence : [],
          escalation: Array.isArray(legacyCoverage.low_confidence) ? legacyCoverage.low_confidence : [],
        },
        metrics: {
          hits: 0,
          tokens: 0,
          latency_ms: 0,
        },
        escalation: {
          auto_escalate: Boolean(raw.escalation_suggested),
          topics: Array.isArray(legacyCoverage.low_confidence) ? legacyCoverage.low_confidence : [],
        },
        topics: [],
        mode: (typeof raw.mode === 'string' ? raw.mode : 'standard') as any,
        word_generate_url: raw.word_generate_url,
        word_generate_payload: raw.word_generate_payload,
        risk_category_counts: raw.risk_category_counts || {},
        risk_level_counts: raw.risk_level_counts || {},
        risk_counts: raw.risk_counts || {},
      };
    }
    return null;
  };

  const extractReviewMeta = (content: string): { cleaned: string; meta: ContractReviewMeta | null } => {
    const match = content.match(/```json\s*([\s\S]*?)```/);
    if (!match) return { cleaned: content, meta: null };
    let meta: ContractReviewMeta | null = null;
    try {
        const raw = JSON.parse(match[1]);
        meta = normalizeLegacyMeta(raw);
    } catch (err) {
      console.warn('解析合同审核元数据失败:', err);
    }
    const cleaned = content.replace(match[0], '').trim();
    return { cleaned, meta };
  };

  const extractSummarySection = (markdown: string): string => {
    if (!markdown) return '';
    const lines = markdown.split(/\r?\n/);
    const buffer: string[] = [];
    let capturing = false;
    for (const rawLine of lines) {
      const line = rawLine.trim();
      if (line.startsWith('### ')) {
        if (line.includes('合同审核总结')) {
          capturing = true;
          continue;
        }
        if (capturing) break;
      }
      if (capturing) {
        if (!line || line === '---') continue;
        const stripped = line.replace(/^[-*]\s*/, '').replace(/`{3}text|`{3}/g, '');
        buffer.push(stripped);
      }
    }
    const text = buffer.join('\n').replace(/\*{1,2}/g, '');
    return text.trim();
  };

  const handleToggleRiskSelection = (id: string) => {
    setPendingRiskItems(prev => prev.map(item => item.id === id ? { ...item, selected: !item.selected } : item));
  };

  const handleRiskTitleChange = (id: string, value: string) => {
    setPendingRiskItems(prev => prev.map(item => item.id === id ? { ...item, title: value } : item));
  };

  const handleRiskDescriptionChange = (id: string, value: string) => {
    setPendingRiskItems(prev => prev.map(item => item.id === id ? { ...item, description: value } : item));
  };

  const handleAddRiskItem = () => {
    const seed = Date.now();
    setPendingRiskItems(prev => [
      ...prev,
      {
        id: `user-${seed}`,
        title: '',
        source: 'user',
        selected: true,
        isNew: true,
        order: prev.length,
      },
    ]);
  };

  const handleRemoveRiskItem = (id: string) => {
    setPendingRiskItems(prev => prev.filter(item => item.id !== id));
  };

  const handleSubmitRiskFeedback = async () => {
    if (!contractOutline) {
      setIsAwaitingFeedback(false);
      return;
    }
    setIsSubmittingFeedback(true);
    setFeedbackError(null);
    try {
      const cleanedItems = pendingRiskItems.map((item, idx) => ({
        id: item.id,
        title: item.title?.trim() || '',
        source: item.source ?? 'user',
        description: item.description,
        order: typeof item.order === 'number' ? item.order : idx,
        status: item.selected === false ? 'ignored' : 'confirmed',
      })).filter(item => item.title.length > 0);

      await apiClient.submitContractReviewFeedback({
        session_id: contractOutline.session_id || sessionId,
        filename: contractOutline.filename,
        risk_items: cleanedItems,
      });

      setIsAwaitingFeedback(false);
      setConfirmedRiskItems(pendingRiskItems.filter(item => item.selected !== false));
    } catch (error: any) {
      console.error('提交风险点反馈失败:', error);
      setFeedbackError(error?.message || '提交失败，请稍后重试');
    } finally {
      setIsSubmittingFeedback(false);
    }
  };

  const focusContractSections = (analysis: RiskAnalysisRecord) => {
    if (!analysis || !analysis.context_sections) return;
    const clauseIds = analysis.context_sections
      .map(section => section.content_hash || `${section.index}`)
      .filter((hash): hash is string => Boolean(hash));
    if (clauseIds.length === 0) return;
    setHighlightedSectionHashes(clauseIds);
    setActiveRiskId(analysis.risk_id);
    const targetClauseId = clauseIds.find((hash) => contractSectionRefs.current.has(hash)) || clauseIds[0] || null;
    setActiveClauseId(targetClauseId);
    if (targetClauseId) {
      const targetEl = contractSectionRefs.current.get(targetClauseId);
      if (targetEl) {
        targetEl.scrollIntoView({ behavior: 'smooth', block: 'center' });
      }
    }
  };

  const updateRiskDecision = (riskId: string, decision: RiskDecision) => {
    setRiskDecisions(prev => ({ ...prev, [riskId]: decision }));
  };

  const toggleRiskCard = (riskId: string) => {
    setExpandedRiskCards(prev => ({ ...prev, [riskId]: !prev[riskId] }));
  };

  const toggleFinalSuggestion = (key: string) => {
    setExpandedFinalSuggestions(prev => ({ ...prev, [key]: !prev[key] }));
  };

  const handleRiskNoteChange = (riskId: string, value: string) => {
    setRiskNotes(prev => ({ ...prev, [riskId]: value }));
  };

  const sortedRiskAnalyses = useMemo(() => {
    if (riskAnalyses.length === 0) return [] as RiskAnalysisRecord[];
    return [...riskAnalyses].sort((a, b) => a.risk_order - b.risk_order);
  }, [riskAnalyses]);

  const activeRiskAnalysis = useMemo(() => {
    if (!activeRiskId) return undefined;
    return sortedRiskAnalyses.find(item => item.risk_id === activeRiskId);
  }, [activeRiskId, sortedRiskAnalyses]);

  const activeRiskNote = activeRiskId ? riskNotes[activeRiskId] ?? '' : '';
  const hasEmptySelectedTitle = pendingRiskItems.some(item => item.selected !== false && !item.title.trim());
  const anySelectedRisk = pendingRiskItems.some(item => item.selected !== false);
  const disableFeedbackSubmit = isSubmittingFeedback || (pendingRiskItems.length > 0 && hasEmptySelectedTitle);
  const fastPathEscalationCount = contractReviewMeta?.escalation?.topics?.length ?? 0;
  const fastPathMetrics = contractReviewMeta?.metrics ?? { hits: 0, tokens: 0, latency_ms: 0 };
  const fastPathCoverage = contractReviewMeta?.coverage ?? {
    topics_completed: 0,
    topics_planned: 0,
    low_confidence: [] as string[],
    missing: [] as string[],
    escalation: [] as string[],
  };
  const fastPathMissingClauses = contractReviewMeta?.missing_clauses ?? [];
  const fastPathSuggestions = contractReviewMeta?.suggestions ?? [];
  const fastPathTopFindings = contractReviewMeta?.top_findings ?? [];
  const fastPathTopics = contractReviewMeta?.topics ?? [];
  const isLiteStandardMeta = reviewMode === 'standard' && contractReviewMeta?.mode === 'standard';
  const liteSuggestionCount = contractReviewMeta?.suggestion_count ?? fastPathSuggestions.length;
  const liteMissingClauses = fastPathMissingClauses;
  const liteEscalationTopics = contractReviewMeta?.escalation_topics ?? contractReviewMeta?.escalation?.topics ?? [];
  const liteEscalationReason = contractReviewMeta?.escalation_reason ?? '';

  const handleSaveNotes = async () => {
    if (!contractOutline) return;
    setIsSavingNotes(true);
    setNotesMessage(null);
    try {
      await apiClient.saveContractReviewNotes({
        session_id: contractOutline.session_id || sessionId,
        notes: riskNotes,
      });
      setNotesMessage('批注已保存');
      setTimeout(() => setNotesMessage(null), 2000);
    } catch (error: any) {
      console.error('保存批注失败:', error);
      setNotesMessage(error?.message || '批注保存失败，请稍后重试');
    } finally {
      setIsSavingNotes(false);
    }
  };

  const allDecisionsResolved = sortedRiskAnalyses.length > 0 && sortedRiskAnalyses.every(item => (
    riskDecisions[item.risk_id] && riskDecisions[item.risk_id] !== 'pending'
  ));

  const handleSubmitDecisions = async () => {
    if (!contractOutline || !allDecisionsResolved) {
      return;
    }
    setIsSubmittingDecisions(true);
    setDecisionError(null);
    try {
      await apiClient.submitContractReviewDecisions({
        session_id: contractOutline.session_id || sessionId,
        risk_decisions: sortedRiskAnalyses.map(item => ({
          risk_id: item.risk_id,
          decision: riskDecisions[item.risk_id] ?? 'pending',
          note: riskNotes[item.risk_id] ?? '',
        })),
      });
      setIsAwaitingDecisions(false);
    } catch (error: any) {
      console.error('提交风险决策失败:', error);
      setDecisionError(error?.message || '提交失败，请稍后重试');
    } finally {
      setIsSubmittingDecisions(false);
    }
  };

  useEffect(() => {
    if (streamingMessageId) {
      return;
    }
    if (activeConversation) {
      let mapped = (activeConversation.messages || []).map((msg) => ({
        id: String(msg.id),
        type: msg.role === 'assistant' ? 'assistant' : msg.role === 'user' ? 'user' : 'assistant',
        content: msg.content,
        timestamp: new Date(msg.created_at),
      } as Message));
      if (activeFunction === 'contract-review') {
        const reversed = [...mapped].reverse();
        const target = reversed.find(message => message.type === 'assistant');
      if (target) {
        const { cleaned, meta } = extractReviewMeta(target.content);
        target.content = cleaned;
        setContractReviewMarkdown(cleaned);
        setContractReviewMeta(meta);
        setWordRequestInfo(meta ? buildWordRequestInfo(meta) : null);
      } else {
        setContractReviewMeta(null);
        setWordRequestInfo(null);
        setContractReviewMarkdown('');
      }
        setComparisonResult(null);
        setActiveDiffBlockId(null);
      } else if (activeFunction === 'document-analysis') {
        let detectedResult: DocumentComparisonResult | null = null;
        mapped = mapped.map((message) => {
          if (message.type !== 'assistant' || !message.content) {
            return message;
          }
          const parsed = tryParseComparisonMessage(message.content);
          if (!parsed) {
            return message;
          }
          detectedResult = parsed.result.success ? parsed.result : null;
          return {
            ...message,
            content: parsed.summary,
          };
        });

        const resultForState = detectedResult;
        if (resultForState) {
          const diffPayload: DiffPayload = ensureDiffPayload(resultForState.diff);
          const blocks: DiffBlock[] = Array.isArray(diffPayload.blocks) ? diffPayload.blocks : [];
          if (blocks.length > 0) {
            setComparisonResult(resultForState);
            setActiveDiffBlockId((prev) => {
              if (prev && blocks.some((block) => block.id === prev)) {
                return prev;
              }
              const fallback = blocks.find((block) => block.tag !== 'equal')?.id
                ?? blocks[0]?.id
                ?? null;
              return fallback ?? null;
            });
          } else {
            setComparisonResult(resultForState);
            setActiveDiffBlockId(null);
          }
        } else {
          setComparisonResult(resultForState);
          setActiveDiffBlockId(null);
        }
        setContractReviewMeta(null);
        setWordRequestInfo(null);
      } else {
        setContractReviewMeta(null);
        if (activeFunction !== 'complaint-report') {
          setWordRequestInfo(null);
        }
        setComparisonResult(null);
        setActiveDiffBlockId(null);
      }
      setMessages(mapped);
      setSessionId(activeConversation.session_id);
    } else {
      setMessages([]);
      setSessionId(initialSessionIdRef.current);
      setWordRequestInfo(null);
      setComparisonResult(null);
      setActiveDiffBlockId(null);
    }
  }, [activeConversation, activeFunction, streamingMessageId]);

useEffect(() => {
  if (activeFunction !== 'contract-review') {
    setReviewMode('standard');
    setContractReviewMeta(null);
  }
  if (activeFunction !== 'contract-review' && activeFunction !== 'complaint-report' && activeFunction !== 'payment-complaint') {
    setWordRequestInfo(null);
  }
}, [activeFunction]);

  useEffect(() => {
    // 当 messages 数组更新时，平滑滚动到消息末尾
    messagesEndRef.current?.scrollIntoView({ behavior: 'smooth' });
  }, [messages]);

  useEffect(() => {
    if (!activeRiskId && sortedRiskAnalyses.length > 0) {
      setActiveRiskId(sortedRiskAnalyses[0].risk_id);
    }
  }, [sortedRiskAnalyses, activeRiskId]);

const functionNames: Record<string, string> = {
  'knowledge-qa': '知识库问答',
  'complaint-report': '举报报告生成',
  'payment-complaint': '支付处投诉报告生成',
};
  const moduleLabel = functionNames[activeFunction] || '知识库问答';

  const currentModel = models.find(m => m.id === activeModel);

  const toggleMode = (modeId: string) => {
    setActiveModes(prev => 
      prev.includes(modeId)
        ? prev.filter(id => id !== modeId)
        : [...prev, modeId]
    );
  };

  const handleComplaintFileUpload = async (section: ComplaintSectionKey, files: File[]) => {
    if (!files || files.length === 0) return;

    const pendingItems = files.map((file) => {
      const tempId = `${section}-${file.name}-${Date.now()}-${Math.random().toString(16).slice(2)}`;
      const placeholder: ComplaintUploadedFile = {
        id: tempId,
        name: file.name,
        size: file.size,
        path: '',
        status: 'uploading',
      };
      return { tempId, file, placeholder };
    });

    setComplaintUploads((prev) => ({
      ...prev,
      [section]: [...prev[section], ...pendingItems.map((item) => item.placeholder)],
    }));

    await Promise.all(
      pendingItems.map(async ({ tempId, file }) => {
        try {
          const result = (await apiClient.uploadFile(file)) as UploadResponse;
          setComplaintUploads((prev) => ({
            ...prev,
            [section]: prev[section].map((item) =>
              item.id === tempId
                ? {
                    ...item,
                    status: 'uploaded' as FileUploadStatus,
                    path: result.file_path,
                    size: result.size ?? file.size,
                    name: file.name,
                    error: undefined,
                  }
                : item
            ),
          }));
        } catch (error: any) {
          const message =
            error?.message ||
            (typeof error === 'string' ? error : '上传失败，请重试');
          setComplaintUploads((prev) => ({
            ...prev,
            [section]: prev[section].map((item) =>
              item.id === tempId
                ? {
                    ...item,
                    status: 'error' as FileUploadStatus,
                    error: message,
                  }
                : item
            ),
          }));
        }
      })
    );
  };

  const handleComplaintFileRemove = (section: ComplaintSectionKey, file: FileUploadItem) => {
    setComplaintUploads((prev) => ({
      ...prev,
      [section]: prev[section].filter((item) => item.id !== file.id),
    }));
  };

  const toggleField = (fieldId: string) => {
    setActiveFields(prev => 
      prev.includes(fieldId)
        ? prev.filter(id => id !== fieldId)
        : [...prev, fieldId]
    );
  };

  const formatDeepResearchPlanForDisplay = (plan: any): string => {
    if (!plan || typeof plan !== 'object') {
      return '（暂无研究方案）';
    }
    const objective = typeof plan.objective === 'string' ? plan.objective : '待补充';
    const keyQuestions = Array.isArray(plan.key_questions) ? plan.key_questions : [];
    const milestones = Array.isArray(plan.milestones) ? plan.milestones : [];
    const tasks = Array.isArray(plan.tasks) ? plan.tasks : [];
    const lines: string[] = [
      `# 研究方案草案`,
      `## 目标\n${objective}`,
    ];
    if (keyQuestions.length > 0) {
      lines.push(
        '## 核心问题\n' +
        keyQuestions.map((question: any, idx: number) => `- Q${idx + 1}: ${String(question || '')}`).join('\n')
      );
    }
    if (milestones.length > 0) {
      lines.push(
        '## 阶段里程碑\n' +
        milestones
          .map((mile: any) => {
            const name = String(mile?.name ?? mile?.id ?? '里程碑');
            const desc = String(mile?.description ?? '').trim();
            return `- ${name}${desc ? `：${desc}` : ''}`;
          })
          .join('\n')
      );
    }
    if (tasks.length > 0) {
      lines.push(
        '## 任务拆解\n' +
        tasks
          .map((task: any, idx: number) => {
            const id = String(task?.id ?? `T${idx + 1}`);
            const title = String(task?.title ?? `任务 ${idx + 1}`);
            const goal = String(task?.goal ?? '');
            const deliverables = Array.isArray(task?.deliverables) ? task.deliverables : [];
            const primary = Array.isArray(task?.primary_sources) ? task.primary_sources : [];
            const fallback = Array.isArray(task?.fallback_sources) ? task.fallback_sources : [];
            return [
              `### ${id} · ${title}`,
              goal ? `- 目标：${goal}` : '',
              deliverables.length > 0 ? `- 产出：${deliverables.join('，')}` : '',
              primary.length > 0 ? `- 优先数据源：${primary.join('，')}` : '',
              fallback.length > 0 ? `- 备用渠道：${fallback.join('，')}` : '',
            ]
              .filter(Boolean)
              .join('\n');
          })
          .join('\n\n')
      );
    }
    return lines.join('\n\n');
  };

  const normalizeDeepResearchEvidence = (item: any, fallbackTaskId: string): DeepResearchEvidenceItem => {
    const evidenceId = item?.evidence_id
      ? String(item.evidence_id)
      : `${fallbackTaskId}-${Math.random().toString(36).slice(2, 8)}`;
    return {
      evidence_id: evidenceId,
      task_id: String(item?.task_id ?? fallbackTaskId),
      source: item?.source ? String(item.source) : undefined,
      source_display: item?.source_display ? String(item.source_display) : undefined,
      source_type: item?.source_type ? String(item.source_type) : undefined,
      source_url: typeof item?.source_url === 'string' ? item.source_url : null,
      snippet: item?.snippet ? String(item.snippet) : null,
      metadata: item?.metadata && typeof item.metadata === 'object' ? item.metadata : undefined,
    };
  };

  const mergeEvidenceLists = (
    prev: DeepResearchEvidenceItem[],
    incoming: DeepResearchEvidenceItem[]
  ): DeepResearchEvidenceItem[] => {
    if (incoming.length === 0) return prev;
    const map = new Map<string, DeepResearchEvidenceItem>();
    prev.forEach(item => map.set(item.evidence_id, item));
    incoming.forEach(item => {
      map.set(item.evidence_id, item);
    });
    return Array.from(map.values());
  };

  const renderTaskStatusBadge = (status: 'pending' | 'in_progress' | 'completed') => {
    if (status === 'completed') {
      return <Badge className="bg-green-100 text-green-700 border-green-200">已完成</Badge>;
    }
    if (status === 'in_progress') {
      return <Badge className="bg-amber-100 text-amber-700 border-amber-200">执行中</Badge>;
    }
    return <Badge variant="outline">待执行</Badge>;
  };

  const handleSendMessage = async (
    messageOverride?: string,
    modeOverride?: 'standard' | 'expert',
    options?: {
      deepResearchStageOverride?: 'plan' | 'execute';
      deepResearchPlanOverride?: any;
    }
  ) => {
    const messageToSend = (messageOverride ?? inputValue).trim();
    // 当没有输入文字但有上传材料时，使用默认消息
    const finalMessageToSend = messageToSend || (hasUploadedMaterials ? '请根据上传的材料进行处理' : '');
    // 允许空消息（当有上传材料时）
    const hasMessageContent = finalMessageToSend || hasUploadedMaterials;
    if (!hasMessageContent || isLoading) return;
    const modeToUse = modeOverride ?? reviewMode;
    const deepOptions = options ?? {};
    const isDeepResearchModule = moduleLabel === '深度研究';
    const stageForPayload = isDeepResearchModule ? (deepOptions.deepResearchStageOverride ?? 'plan') : undefined;
    const planForPayload = isDeepResearchModule && stageForPayload === 'execute'
      ? (deepOptions.deepResearchPlanOverride ?? deepResearchPlan)
      : undefined;

    // 调试日志
    console.log('[ChatInterface] handleSendMessage called', {
      activeFunction,
      reviewMode: modeToUse,
      messagePreview: finalMessageToSend.substring(0, 50),
      uploadedFiles: uploadedFiles.length,
      deepResearchStage: stageForPayload,
    });

    if (isDeepResearchModule) {
      if (stageForPayload === 'plan') {
        setDeepResearchStage('planning');
        setDeepResearchPlan(null);
        setDeepResearchPlanDraft('');
        setDeepResearchPlanError(null);
        setDeepResearchEvidence([]);
        setDeepResearchTasks([]);
        setDeepResearchReportPath(null);
      } else if (stageForPayload === 'execute') {
        setDeepResearchStage('executing');
        if (planForPayload) {
          setDeepResearchPlan(planForPayload);
        }
      }
    }

    const userMessage: Message = {
      id: Date.now().toString(),
      type: 'user',
      content: finalMessageToSend,
      timestamp: new Date()
    };

    const assistantMessageId = (Date.now() + 1).toString();
    const assistantPlaceholder: Message = {
      id: assistantMessageId,
      type: 'assistant',
      content: '',
      timestamp: new Date(),
      sources: [],
    };

    setActiveSourceFilter('all');

    setMessages(prev => [...prev, userMessage, assistantPlaceholder]);
    const historySource = [...messages, userMessage];
    if (!(isDeepResearchModule && stageForPayload === 'execute')) {
      setLastUserQuery(finalMessageToSend);
    }
    setInputValue('');
    setIsLoading(true);
    setStreamingMessageId(assistantMessageId);
    setProgressText('准备就绪，开始处理...');
    if (isDeepResearchModule) {
      if (stageForPayload === 'plan') {
        deepResearchPlanMessageRef.current = assistantMessageId;
      } else {
        deepResearchPlanMessageRef.current = null;
      }
    } else {
      deepResearchPlanMessageRef.current = null;
    }

    if (activeFunction === 'contract-review' && modeToUse === 'expert') {
      setContractReviewMeta(null);
      setWordRequestInfo(null);
      setContractOutline(null);
      setPendingRiskItems([]);
      setConfirmedRiskItems([]);
      setRiskAnalyses([]);
      setRiskDecisions({});
      setIsAwaitingFeedback(false);
      setActiveRiskId(null);
      setHighlightedSectionHashes([]);
      setFeedbackError(null);
      setRiskNotes({});
      setIsSavingNotes(false);
      setNotesMessage(null);
    }

    let conversation = activeConversation;
    if (!conversation) {
      try {
        const created = await apiClient.createConversation({
          title: finalMessageToSend.slice(0, 40) || '新建对话',
          session_id: sessionId,
          module_name: moduleLabel,
        });
        setActiveConversationId(created.id);
        setSessionId(created.session_id);
        await refreshConversations(moduleLabel);
        conversation = created;
      } catch (error) {
        console.error('创建对话失败:', error);
      }
    }

    if (!conversation) {
      setMessages(prev => prev.map(msg => msg.id === assistantMessageId ? { ...msg, type: 'error', content: '创建对话失败，请稍后重试。' } : msg));
      setIsLoading(false);
      setProgressText(null);
      setStreamingMessageId(null);
      return;
    }

    if ((activeFunction === 'complaint-report' || activeFunction === 'payment-complaint') && hasComplaintUploadInProgress) {
      setProgressText('文件仍在上传，请稍后再发送指令。');
      setTimeout(() => setProgressText(null), 2000);
      return;
    }

    const domainKeyMap: Record<string, string> = {
      payment: 'payment_compliance',
      securities: 'securities_compliance',
      insurance: 'insurance_compliance',
      credit: 'data_compliance',
    };

    const shouldDisableSearchForContract = activeFunction === 'contract-review' && reviewMode === 'expert';
    const enableDeepResearch = shouldDisableSearchForContract
      ? false
      : activeModes.includes('deep-qa-mode');
    const enableWebSearch = moduleLabel === '深度研究'
      ? true
      : shouldDisableSearchForContract || moduleLabel === '知识库问答'
        ? false
        : activeModes.includes('web-search');
    const enableReranking = moduleLabel === '深度研究'
      ? true
      : shouldDisableSearchForContract
        ? false
        : activeModes.includes('result-refinement');
    const enableLongContext = moduleLabel === '深度研究'
      ? true
      : shouldDisableSearchForContract
        ? false
        : activeModes.includes('long-document');
    const complaintMaterialPayload =
      activeFunction === 'complaint-report' || activeFunction === 'payment-complaint'
        ? {
            issue_files: complaintUploads.issue
              .filter((item) => item.status === 'uploaded' && item.path)
              .map((item) => item.path),
            account_files: complaintUploads.account
              .filter((item) => item.status === 'uploaded' && item.path)
              .map((item) => item.path),
            communication_files: complaintUploads.communication
              .filter((item) => item.status === 'uploaded' && item.path)
              .map((item) => item.path),
            others_files: complaintUploads.others
              .filter((item) => item.status === 'uploaded' && item.path)
              .map((item) => item.path),
          }
        : undefined;
    const complaintMaterialCounts = complaintMaterialPayload
      ? {
          issue: complaintMaterialPayload.issue_files.length,
          account: complaintMaterialPayload.account_files.length,
          communication: complaintMaterialPayload.communication_files.length,
          others: complaintMaterialPayload.others_files.length,
        }
      : undefined;
    const complaintCategoryKey = activeFunction === 'complaint-report' || activeFunction === 'payment-complaint' ? complaintCategory : undefined;

    const payload = {
      module_name: moduleLabel,
      user_query: finalMessageToSend,
      chat_history: historySource
        .filter(m => m.type === 'user' || m.type === 'assistant')
        .map(m => ({ role: m.type, content: m.content })),
      session_id: conversation?.session_id || sessionId,
      deep_research_enabled: enableDeepResearch,
      web_search_enabled: enableWebSearch,
      reranking_enabled: enableReranking,
      long_context_enabled: enableLongContext,
      selected_legal_domain_key: activeFields.length > 0 ? (domainKeyMap[activeFields[0]] || 'payment_compliance') : 'payment_compliance',
      active_model_id: activeModel,
      uploaded_file_path_for_contract_review:
        activeFunction === 'contract-review' && uploadedFiles.length > 0 ? uploadedFiles[0].path : undefined,
      review_mode: activeFunction === 'contract-review' ? modeToUse : 'standard',
      doc_a_path: activeFunction === 'document-analysis' && baseFile ? baseFile.path : undefined,
      doc_b_path: activeFunction === 'document-analysis' && compareFile ? compareFile.path : undefined,
      standard_profile:
        activeFunction === 'contract-review'
          ? (modeToUse === 'standard' ? 'fastpath' : 'interactive')
          : 'fastpath',
      complaint_materials: complaintMaterialPayload,
      complaint_material_counts: complaintMaterialCounts,
      complaint_category_key: complaintCategoryKey,
    };
    if (isDeepResearchModule) {
      payload.deep_research_stage = stageForPayload;
      if (stageForPayload === 'execute' && planForPayload) {
        payload.deep_research_plan = planForPayload;
      }
    }

    let assistantBuffer = '';

    const updateAssistantMessage = (nextContent: string) => {
      assistantBuffer = nextContent;
      setMessages(prev => prev.map(m => m.id === assistantMessageId ? { ...m, content: assistantBuffer } : m));
    };

    const appendToAssistantMessage = (chunkText: string) => {
      if (!chunkText) return;
      const nextContent = assistantBuffer ? `${assistantBuffer}${chunkText}` : chunkText;
      updateAssistantMessage(nextContent);
    };

    const tryParseJson = (value: string) => {
      try {
        return JSON.parse(value);
      } catch (_err) {
        return null;
      }
    };

    console.log('[ChatInterface] Starting SSE connection with payload:', {
      module: payload.module_name,
      review_mode: payload.review_mode,
      has_file: Boolean(payload.uploaded_file_path_for_contract_review)
    });

    await apiClient.streamChatMessage(
      payload,
      (event, data) => {
        console.log('[ChatInterface] SSE event received:', event, data.substring(0, 100));

        if (event === 'progress') {
          if (data && data.trim().length > 0) {
            const trimmed = data.trim();
            const numeric = Number(trimmed);
            flushSync(() => {
              if (!Number.isNaN(numeric) && /^-?\d+(\.\d+)?$/.test(trimmed)) {
                const bounded = Math.max(0, Math.min(100, numeric));
                const formatted = `FastPath 进度 ${bounded.toFixed(0)}%`;
                setProgressText(formatted);
              } else {
                setProgressText(trimmed);
              }
            });

            // Sync progress to deep research store
            if (moduleLabel === '深度研究') {
              addDeepResearchProgressEvent(trimmed);
            }
          }
          return;
        }

        if (event === 'plan_draft') {
          const parsed = tryParseJson(data);
          if (parsed && typeof parsed === 'object' && parsed.plan) {
            const planObj = parsed.plan;
            setDeepResearchPlan(planObj);
            try {
              setDeepResearchPlanDraft(JSON.stringify(planObj, null, 2));
            } catch (_err) {
              setDeepResearchPlanDraft('');
            }
            setDeepResearchPlanError(null);
            setDeepResearchStage('awaiting-confirmation');
            const tasksArray: DeepResearchTaskProgress[] = Array.isArray(planObj.tasks)
              ? planObj.tasks.map((task: any, idx: number) => ({
                  task_id: String(task?.id ?? `T${idx + 1}`),
                  title: String(task?.title ?? `任务 ${idx + 1}`),
                  status: 'pending',
                  summary: '',
                  evidence: [],
                  stats: {},
                }))
              : [];
            setDeepResearchTasks(tasksArray);
            setDeepResearchEvidence([]);
            setDeepResearchReportPath(null);
            const planMarkdown = formatDeepResearchPlanForDisplay(planObj);
            updateAssistantMessage(planMarkdown);

            // Sync plan to deep research store
            setDeepResearchPlanInStore(planObj);
            setDeepResearchStageInStore('awaiting-confirmation');
            setDeepResearchTasksInStore(tasksArray);
            setDeepResearchEvidenceInStore([]);
            addDeepResearchProgressEvent('研究方案已生成');
          }
          return;
        }

        if (event === 'task_update') {
          const parsed = tryParseJson(data);
          if (parsed && typeof parsed === 'object' && parsed.task_id) {
            const taskId = String(parsed.task_id);
            const status = parsed.status === 'completed' ? 'completed' : 'in_progress';
            const summary = typeof parsed.summary === 'string' ? parsed.summary : undefined;
            const stats = parsed.stats && typeof parsed.stats === 'object' ? parsed.stats : undefined;
            const evidenceItems = Array.isArray(parsed.evidence)
              ? parsed.evidence.map((item: any) => normalizeDeepResearchEvidence(item, taskId))
              : [];
            setDeepResearchStage('executing');
            setDeepResearchTasks(prev => {
              const next = [...prev];
              const index = next.findIndex(item => item.task_id === taskId);
              if (index >= 0) {
                const existing = next[index];
                next[index] = {
                  ...existing,
                  title: parsed.title ? String(parsed.title) : existing.title,
                  status,
                  summary: summary ?? existing.summary,
                  stats: stats ?? existing.stats,
                  evidence: mergeEvidenceLists(existing.evidence, evidenceItems),
                };
              } else {
                next.push({
                  task_id: taskId,
                  title: parsed.title ? String(parsed.title) : taskId,
                  status,
                  summary,
                  stats,
                  evidence: evidenceItems,
                });
              }
              return next;
            });
            if (evidenceItems.length > 0) {
              setDeepResearchEvidence(prev => mergeEvidenceLists(prev, evidenceItems));
            }

            // Sync task update to deep research store
            setDeepResearchStageInStore('executing');
            updateDeepResearchTask(taskId, {
              title: parsed.title ? String(parsed.title) : taskId,
              status,
              summary,
              stats,
              evidence: evidenceItems,
            });
            if (evidenceItems.length > 0) {
              evidenceItems.forEach(ev => {
                // We need to use setEvidence to merge properly, but for now just update tasks
              });
            }
          }
          return;
        }

        if (event === 'contract_outline') {
          console.log('[ChatInterface] contract_outline event received, reviewMode:', reviewMode);
          const parsed = tryParseJson(data);
          console.log('[ChatInterface] parsed contract_outline:', parsed);

          if (parsed && typeof parsed === 'object' && Array.isArray(parsed.sections)) {
            setContractOutline(parsed as ContractOutlinePayload);

            // 专家模式：初始化 store 并弹窗询问是否进入工作台
            if (reviewMode === 'expert' && parsed.session_id) {
              console.log('[ChatInterface] Expert mode detected, showing workspace dialog');
              initSession(parsed.session_id, parsed.filename);
              setContractOutlineInStore(parsed as ContractOutlinePayload);
              setPendingSessionId(parsed.session_id);
              setShowWorkspaceDialog(true);
            } else {
              console.log('[ChatInterface] NOT showing dialog:', {
                isExpert: reviewMode === 'expert',
                hasSessionId: Boolean(parsed.session_id),
                currentReviewMode: reviewMode
              });
            }
          }
          return;
        }

        if (event === 'await_feedback') {
          const parsed = tryParseJson(data);
          if (parsed && typeof parsed === 'object' && Array.isArray(parsed.risk_items)) {
            const items = (parsed.risk_items as any[]).map((item: any, idx: number) => ({
              id: String(item.id ?? `R${idx + 1}`),
              title: String(item.title ?? ''),
              source: item.source ?? 'ai',
              description: item.description,
              order: typeof item.order === 'number' ? item.order : idx,
              status: item.status,
              selected: item.status ? item.status !== 'ignored' : true,
            } as RiskFeedbackItemState));
            const allowEdits = parsed.allow_user_edits !== false;
            setPendingRiskItems(items);
            setFeedbackError(null);
            if (allowEdits) {
              setIsAwaitingFeedback(true);
            } else {
              setIsAwaitingFeedback(false);
              setConfirmedRiskItems(items);
            }
          }
          return;
        }

        if (event === 'await_decisions') {
          const parsed = tryParseJson(data);
          if (parsed && typeof parsed === 'object') {
            // 专家模式：同步到 Zustand store
            if (reviewMode === 'expert') {
              handleSSEEventInStore('await_decisions', data);
            }

            setIsAwaitingDecisions(true);
            setDecisionError(null);
            const riskItems = Array.isArray(parsed.risk_items) ? parsed.risk_items : [];
            if (riskItems.length > 0) {
              setRiskAnalyses(prev => {
                const existing = [...prev];
                riskItems.forEach((item: any) => {
                  const rid = item?.risk_id || item?.analysis_id;
                  if (!rid) return;
                  const existingIndex = existing.findIndex(entry => entry.risk_id === rid);
                  const guidanceSources = normalizeGuidanceSources(item.guidance_sources);
                  const normalized: RiskAnalysisRecord = {
                    analysis_id: item.analysis_id || rid,
                    risk_id: rid,
                    risk_title: item.risk_title || item.title || '',
                    risk_order: item.risk_order ?? existingIndex ?? 0,
                    risk_source: item.risk_source || 'ai',
                    analysis_summary: item.analysis_summary || item.summary || '',
                    recommendation: item.recommendation || '',
                    suggestions: item.suggestions || [],
                    context_sections: item.context_sections || [],
                    guidance_sources: guidanceSources,
                  };
                  if (existingIndex >= 0) {
                    existing[existingIndex] = { ...existing[existingIndex], ...normalized };
                  } else {
                    existing.push(normalized);
                  }
                  setRiskDecisions(prevDecisions => {
                    if (prevDecisions[rid]) return prevDecisions;
                    return { ...prevDecisions, [rid]: 'pending' };
                  });
                });
                return existing.sort((a, b) => a.risk_order - b.risk_order);
              });
            }
          }
          return;
        }

        if (event === 'risk_analysis') {
          const parsed = tryParseJson(data);
          if (parsed && typeof parsed === 'object' && parsed.analysis) {
            const rawAnalysis = parsed.analysis as any;
            const analysis: RiskAnalysisRecord = {
              ...rawAnalysis,
              guidance_sources: normalizeGuidanceSources(rawAnalysis?.guidance_sources),
            };

            // 专家模式：同步到 Zustand store
            if (reviewMode === 'expert') {
              handleSSEEventInStore('risk_analysis', data);
            }

            setRiskAnalyses(prev => {
              const exists = prev.findIndex(item => item.analysis_id === analysis.analysis_id);
              if (exists >= 0) {
                const next = [...prev];
                next[exists] = analysis;
                return next;
              }
              return [...prev, analysis];
            });
            setRiskDecisions(prev => {
              if (prev[analysis.risk_id]) return prev;
              return { ...prev, [analysis.risk_id]: 'pending' };
            });
          }
          return;
        }

        if (event === 'assistant') {
          const content = data ?? '';
          if (!content.trim()) return;
          appendToAssistantMessage(content);
          return;
        }

        if (event === 'done') {
          let sourcesPayload: RetrievedSource[] = [];
          let retrievalStats: RetrievalStats | undefined;
          const metaPayload = data ? tryParseJson(data) : null;

          if (moduleLabel === '深度研究') {
            if (metaPayload && typeof metaPayload === 'object') {
              if (metaPayload.plan) {
                setDeepResearchPlan(metaPayload.plan);
                try {
                  setDeepResearchPlanDraft(JSON.stringify(metaPayload.plan, null, 2));
                } catch (_err) {
                  setDeepResearchPlanDraft('');
                }
                // Sync plan to store
                setDeepResearchPlanInStore(metaPayload.plan);
              }
              if (Array.isArray(metaPayload.tasks)) {
                const mappedTasks: DeepResearchTaskProgress[] = metaPayload.tasks.map((task: any) => {
                  const taskId = String(task?.task_id ?? task?.id ?? 'T');
                  const evidenceList = Array.isArray(task?.sources)
                    ? task.sources.map((item: any) => normalizeDeepResearchEvidence(item, taskId))
                    : [];
                  return {
                    task_id: taskId,
                    title: String(task?.title ?? taskId),
                    status: 'completed',
                    summary: typeof task?.summary === 'string' ? task.summary : '',
                    stats: task?.stats && typeof task.stats === 'object' ? task.stats : {},
                    evidence: evidenceList,
                  };
                });
                setDeepResearchTasks(mappedTasks);
                // Sync tasks to store
                setDeepResearchTasksInStore(mappedTasks);
              }
              if (Array.isArray(metaPayload.evidence)) {
                const mappedEvidence = metaPayload.evidence.map((item: any) =>
                  normalizeDeepResearchEvidence(item, String(item?.task_id ?? 'T'))
                );
                setDeepResearchEvidence(mappedEvidence);
                // Sync evidence to store
                setDeepResearchEvidenceInStore(mappedEvidence);
              }
              if (typeof metaPayload.report_path === 'string') {
                setDeepResearchReportPath(metaPayload.report_path);
                // Sync report path to store
                setDeepResearchReportPathInStore(metaPayload.report_path);
              }
            }
            const stageFlag = typeof metaPayload?.stage === 'string' ? metaPayload.stage : '';
            if (stageFlag === 'plan_generated') {
              setDeepResearchStage('awaiting-confirmation');
              setDeepResearchStageInStore('awaiting-confirmation');
            } else if (stageFlag === 'completed') {
              setDeepResearchStage('idle');
              setDeepResearchStageInStore('completed');
              addDeepResearchProgressEvent('研究完成');
            } else {
              setDeepResearchStage('idle');
            }
          } else if (metaPayload && typeof metaPayload === 'object') {
            const hasTopics = Array.isArray((metaPayload as any).topics);
            const hasMode = typeof (metaPayload as any).mode === 'string';
            if (hasTopics || hasMode) {
              setContractReviewMeta(metaPayload as ContractReviewMeta);
            } else {
              setContractReviewMeta(null);
            }
            const downloadUrl =
              metaPayload && typeof (metaPayload as any).word_download_url === 'string'
                ? String((metaPayload as any).word_download_url)
                : (metaPayload && typeof (metaPayload as any).downloadUrl === 'string'
                  ? String((metaPayload as any).downloadUrl)
                  : null);
            if (downloadUrl) {
              setWordRequestInfo((prev) => ({
                ...(prev ?? {}),
                downloadUrl,
              }));
            } else {
              const requestInfo = buildWordRequestInfo(metaPayload as ContractReviewMeta);
              setWordRequestInfo(requestInfo);
            }

            if (Array.isArray((metaPayload as any).sources)) {
              sourcesPayload = (metaPayload as any).sources
                .filter((item: any) => item && typeof item === 'object')
                .map((item: any) => ({
                  source_type: String(item.source_type ?? 'unknown'),
                  source_display: String(item.source_display ?? '未知来源'),
                  source_url: item.source_url ?? null,
                  qid: item.qid ?? null,
                  label: item.label ?? null,
                  description: item.description ?? null,
                  alias: item.alias ?? null,
                  snippet: item.snippet ?? null,
                }));
            }
            if (metaPayload && typeof (metaPayload as any).retrieval_stats === 'object') {
              retrievalStats = metaPayload.retrieval_stats as RetrievalStats;
            }
          }

          if (streamingMessageId) {
            setMessages(prev => prev.map(m => {
              if (m.id !== streamingMessageId) return m;
              const { cleaned } = extractReviewMeta(m.content || '');
              assistantBuffer = cleaned;
              return {
                ...m,
                content: cleaned,
                sources: sourcesPayload,
                retrievalStats,
              };
            }));
          }

          if (sourcesPayload.length > 0) {
            setActiveSourceFilter('all');
          }

          setIsAwaitingDecisions(false);
          return;
        }
      },
      () => {
        setIsLoading(false);
        setProgressText(null);
        setStreamingMessageId(null);
        setMessages(prev => prev.map(m => {
          if (m.id !== assistantMessageId) return m;
          const stripped = stripProgressArtifacts(m.content || '');
          return { ...m, content: stripped };
        }));
      },
      (error) => {
        console.error('流式传输出错:', error);
        setIsLoading(false);
        setProgressText(null);
        setStreamingMessageId(null);
        const errorMessage: Message = {
          id: Date.now().toString(),
          type: 'error',
          content: '对话流式传输失败，请检查后端工作流配置或网络连接。',
          timestamp: new Date(),
        };
        setMessages(prev => [...prev, errorMessage]);
      }
    );

    try {
      await refreshConversations(moduleLabel);
      if (conversation) {
        const updated = await apiClient.getConversation(conversation.id, moduleLabel);
        setActiveConversation(updated);
      }
    } catch (error) {
      console.error('刷新对话失败:', error);
    }
  };
  
  const handleExpertDeepDive = (topic: FastPathTopicDetail) => {
    if (isLoading) return;
    const citationText = topic.citations && topic.citations.length > 0 ? `（引用：${topic.citations.join(', ')}）` : '';
    const prompt = `请针对 FastPath 主题“${topic.title}”进行专家深挖分析${citationText}，给出详细风险评估及可执行的修改建议。`;
    handleSendMessage(prompt, 'expert');
  };

  const handleDeepResearchConfirm = () => {
    if (isLoading || !deepResearchPlan || !sessionId) return;

    // Navigate to workspace and trigger execution
    navigate(`/deep-research/${sessionId}`);

    // The workspace page will handle the execution via handleConfirmPlan
  };

  const handleDeepResearchRegenerate = () => {
    if (isLoading) return;
    const originalQuestion = lastUserQuery.trim();
    if (!originalQuestion) {
      setDeepResearchPlanError('未找到原始问题，请重新输入研究问题后再生成方案。');
      return;
    }
    setDeepResearchPlanError(null);
    handleSendMessage(originalQuestion, undefined, {
      deepResearchStageOverride: 'plan',
    });
  };

  const handleGenerateWord = async () => {
    if (!wordRequestInfo || isGeneratingWord) return;

    if (wordRequestInfo.downloadUrl) {
      const fullUrl = wordRequestInfo.downloadUrl.startsWith('http')
        ? wordRequestInfo.downloadUrl
        : `${apiClient.getApiBaseUrl()}${wordRequestInfo.downloadUrl}`;
      window.open(fullUrl, '_blank', 'noopener,noreferrer');
      return;
    }

    if (!wordRequestInfo.payload) {
      const errorMessage: Message = {
        id: Date.now().toString(),
        type: 'error',
        content: '缺少生成 Word 所需的参数，请重新运行一次审核流程。',
        timestamp: new Date(),
      };
      setMessages(prev => [...prev, errorMessage]);
      return;
    }

    setIsGeneratingWord(true);
    try {
      await handleSaveNotes();
      const generatePayload = {
        ...(wordRequestInfo.payload || {}),
        user_notes: riskNotes,
      };
      if (!generatePayload.uploaded_file_path || !generatePayload.session_id) {
        throw new Error('缺少上传文件路径或会话信息，无法生成 Word。');
      }
      const endpoint = wordRequestInfo.url || '/api/v1/contract-review/generate-word';
      const result: any = await apiClient.triggerWordGeneration(generatePayload, endpoint);
      const message = typeof result?.message === 'string' ? result.message : '已生成带批注的 Word 文档。';
      const downloadPath = typeof result?.download_url === 'string' ? result.download_url : null;
      if (downloadPath) {
        const fullUrl = `${apiClient.getApiBaseUrl()}${downloadPath}`;
        window.open(fullUrl, '_blank', 'noopener,noreferrer');
        setWordRequestInfo(prev => ({
          ...(prev || {}),
          url: endpoint,
          downloadUrl: downloadPath,
        }));
      } else {
        console.info('Word generation result without download link:', result);
      }
    } catch (error: any) {
      console.error('生成 Word 失败:', error);
      const errorMessage: Message = {
        id: Date.now().toString(),
        type: 'error',
        content: `生成 Word 失败：${error?.message || '未知错误'}`,
        timestamp: new Date(),
      };
      setMessages(prev => [...prev, errorMessage]);
    } finally {
      setIsGeneratingWord(false);
    }
  };
  // --- 核心修改结束 ---

  const handleKeyPress = (e: React.KeyboardEvent) => {
    if (e.key === 'Enter' && !e.shiftKey) {
      e.preventDefault();
      handleSendMessage();
    }
  };

  const handleFileUpload = async (files: File[]) => {
    try {
      if (activeFunction === 'document-analysis') {
        setComparisonResult(null);
        setActiveDiffBlockId(null);
      }
      const uploadPromises = files.map(async (file): Promise<UploadedFile> => {
        const result = await apiClient.uploadFile(file) as UploadResponse;
        return {
          id: result.filename,
          name: result.filename,
          size: result.size ?? 0,
          path: result.file_path,
        };
      });

      const results = await Promise.all(uploadPromises);
      
      if (activeFunction === 'document-analysis') {
        // 为文档对比分析分配文件
        if (!baseFile && results.length > 0) {
          setBaseFile(results[0] ?? null);
          if (results.length > 1) {
            setCompareFile(results[1] ?? null);
          }
        } else if (!compareFile && results.length > 0) {
          setCompareFile(results[0] ?? null);
        }
      } else {
        setUploadedFiles(prev => [...prev, ...results]);
      }
      
      console.log('Files uploaded successfully:', results);
    } catch (error: unknown) {
      console.error('Failed to upload files:', error);
      const errorMessage: Message = {
        id: Date.now().toString(),
        type: 'error',
        content: `文件上传失败：${(error as Error)?.message ?? '未知错误'}`,
        timestamp: new Date()
      };
      setMessages(prev => [...prev, errorMessage]);
    }
  };

  const handleAnalysis = async () => {
    if (!baseFile || !compareFile || isLoading) {
      const errorMessage: Message = {
        id: Date.now().toString(),
        type: 'error',
        content: '请先分别上传基准文件和对比文件。',
        timestamp: new Date()
      };
      setMessages(prev => [errorMessage]);
      setComparisonResult(null);
      setActiveDiffBlockId(null);
      return;
    }

    let conversation = activeConversation;
    if (!conversation) {
      try {
        const created = await apiClient.createConversation({
          title: '文档对比分析',
          session_id: sessionId,
          module_name: moduleLabel,
        });
        setActiveConversationId(created.id);
        setSessionId(created.session_id);
        await refreshConversations(moduleLabel);
        conversation = created;
      } catch (error) {
        console.error('创建对话失败:', error);
      }
    }

    if (!conversation) {
      const errorMessage: Message = {
        id: Date.now().toString(),
        type: 'error',
        content: '创建对话失败，请稍后重试。',
        timestamp: new Date(),
      };
      setMessages(prev => [...prev, errorMessage]);
      setComparisonResult(null);
      setActiveDiffBlockId(null);
      return;
    }

    setIsLoading(true);
    setComparisonResult(null);
    setActiveDiffBlockId(null);
    // 为AI的回复创建一个占位符
    const assistantMessageId = Date.now().toString();
    const assistantPlaceholder: Message = { id: assistantMessageId, type: 'assistant', content: '', timestamp: new Date() };
    setMessages(prev => [...prev, assistantPlaceholder]);


    // 构造一个符合我们通用 chat 接口的 payload
    const payload = {
        module_name: moduleLabel,
        user_query: "请对这两个文档进行对比分析", // 文档对比的 query 可以是固定的
        chat_history: [], // 文档对比是无状态的，不需要历史
        session_id: conversation?.session_id || sessionId,
        active_model_id: activeModel,
        doc_a_path: baseFile.path, // 使用我们之前存好的路径
        doc_b_path: compareFile.path, // 使用我们之前存好的路径
    };

    try {
      const rawResult = await apiClient.postChatRequest(payload) as any;

      if (!rawResult || typeof rawResult !== 'object') {
        throw new Error('后端返回了无法解析的结果。');
      }

      const normalizedResult = normalizeComparisonResult(rawResult);
      if (!normalizedResult) {
        throw new Error('后端返回了无法识别的对比结构。');
      }

      if (!normalizedResult.success) {
        const message = normalizedResult.error || '文档分析失败，请稍后重试。';
        setMessages(prev => prev.map(msg => msg.id === assistantMessageId ? { ...msg, type: 'error', content: message } : msg));
        return;
      }

      setComparisonResult(normalizedResult);

      const blocks = normalizedResult.diff?.blocks ?? [];
      const defaultBlockId = blocks.find((block) => block.tag !== 'equal')?.id ?? blocks[0]?.id ?? null;
      setActiveDiffBlockId(defaultBlockId ?? null);

      const summary = buildComparisonSummary(normalizedResult);
      const sanitizedContent = stripProgressArtifacts(summary);
      setMessages(prev => prev.map(msg => msg.id === assistantMessageId ? { ...msg, content: sanitizedContent } : msg));
    } catch (error: any) {
      console.error('Failed to analyze documents:', error);
      const reason = error?.message || '文档分析失败，请稍后重试。';
      setMessages(prev => prev.map(msg => msg.id === assistantMessageId ? { ...msg, type: 'error', content: `文档分析失败：${reason}` } : msg));
    } finally {
      setIsLoading(false);
      try {
        await refreshConversations(moduleLabel);
        if (conversation) {
          const updated = await apiClient.getConversation(conversation.id, moduleLabel);
          setActiveConversation(updated);
        }
      } catch (error) {
        console.error('刷新对话失败:', error);
      }
    }
  };

  // ... (getSubtitle 和 renderFunctionSpecificInterface 函数保持不变) ...
  const getSubtitle = () => {
    switch (activeFunction) {
      case 'deep-research':
        return '你已进入深度研究模块，请描述研究课题，系统会生成拆解方案并持续输出执行报告。';
      case 'contract-review':
        if (isContractSummaryView) {
          return `合同《${reviewedFileName}》的专家审核已完成，以下为关键结论与修改建议。`;
        }
        return '你已进入合同审核模块，请上传你需要审核的合同文件，然后在下方的对话框中输入你的具体审核要求或关注点。';
      case 'document-analysis':
        return '你已进入文档对比分析模块，请分别上传作为基准的文档和需要对比的文档，然后点击"开始对比分析"按钮。';
      case 'knowledge-qa':
        return '你已进入 知识库问答 模块，请在下方输入你的问题。';
      case 'legal-assessment':
      default:
        return '你好，我是止息，你的AI法律助手';
    }
  };



  const renderDeepResearchPanel = () => {
    if (moduleLabel !== '深度研究') return null;

    // Only show planning and awaiting-confirmation stages
    // Execution happens in workspace, so don't show it here
    if (deepResearchStage === 'planning') {
      return (
        <Card className="border border-blue-200 bg-blue-50/40">
          <div className="p-4 text-sm text-blue-700">正在生成研究方案草案，请稍候...</div>
        </Card>
      );
    }

    if (deepResearchStage === 'awaiting-confirmation' && deepResearchPlan) {
      const planMarkdown = formatDeepResearchPlanForDisplay(deepResearchPlan);
      return (
        <Card className="border border-blue-200 bg-blue-50/40">
          <div className="p-4 space-y-4">
            <div className="space-y-1">
              <h3 className="text-lg font-semibold text-blue-900">研究方案</h3>
              <p className="text-sm text-gray-600">
                如有修改意见，请在下方对话框中提出，系统会更新方案。没有意见可直接开始执行。
              </p>
            </div>
            <div className="space-y-2">
              <ScrollArea className="max-h-[400px] rounded-md border border-blue-100 bg-white/70 p-4">
                <ReactMarkdown remarkPlugins={[remarkGfm]} rehypePlugins={[rehypeRaw]}>{planMarkdown}</ReactMarkdown>
              </ScrollArea>
            </div>
            {deepResearchPlanError && (
              <p className="text-sm text-red-500">{deepResearchPlanError}</p>
            )}
            <div className="flex justify-end">
              <Button
                size="sm"
                onClick={handleDeepResearchConfirm}
                disabled={isLoading || !deepResearchPlan}
                className="gap-2"
              >
                <ArrowRight className="h-4 w-4" />
                开始执行任务
              </Button>
            </div>
          </div>
        </Card>
      );
    }

    return null;
  };

  // 当有已上传材料时，允许输入框为空时发送
  const hasUploadedMaterials = activeFunction === 'complaint-report' || activeFunction === 'payment-complaint'
    ? COMPLAINT_SECTION_ORDER.some((section) =>
        complaintUploads[section].some((item) => item.status === 'uploaded' && item.path)
      )
    : false;
  const isSendDisabled = (!inputValue.trim() && !hasUploadedMaterials) || isLoading || hasComplaintUploadInProgress;

  const renderComposer = (
    inline = false,
    options?: { className?: string; bodyClassName?: string }
  ) => {
    const containerClass = inline
      ? cn('relative z-10 mt-16', options?.className)
      : cn('p-8 relative z-10', options?.className);
    const bodyClass = cn('max-w-4xl mx-auto', options?.bodyClassName);
    return (
      <motion.div 
        key={inline ? 'composer-inline' : 'composer-expanded'}
        className={containerClass}
        initial={{ opacity: 0, y: inline ? 30 : 50 }}
        animate={{ opacity: 1, y: 0 }}
        transition={{ duration: 0.4, ease: "easeInOut" }}
      >
        <div className={bodyClass}>
          <div className="bg-gray-50 rounded-3xl p-6 border border-gray-200 shadow-sm backdrop-blur-sm">
            {(activeFunction === 'legal-assessment' || activeFunction === 'contract-review') && (
              <motion.div 
                className="flex items-center gap-3 mb-4"
                variants={contentVariants}
              >
                <span className="text-sm text-gray-600 font-medium">专业领域:</span>
                <div className="flex items-center gap-2">
                  {specializedFields.map((field) => {
                    const isActive = activeFields.includes(field.id);
                    return (
                      <Button
                        key={field.id}
                        variant={isActive ? "default" : "outline"}
                        size="sm"
                        className={`gap-2 h-8 text-sm font-normal px-3 ${ 
                          isActive 
                            ? 'bg-blue-600 hover:bg-blue-700 border-blue-600 text-white' 
                            : 'border-gray-300 hover:bg-gray-50 bg-white text-gray-700'
                        }`}
                        onClick={() => toggleField(field.id)}
                      >
                        <span>{field.name}</span>
                      </Button>
                    );
                  })}
                </div>
              </motion.div>
            )}

            {activeFunction === 'contract-review' && (
              <motion.div
                className="flex items-center gap-3 mb-4"
                variants={contentVariants}
              >
                <span className="text-sm text-gray-600 font-medium">审核模式:</span>
                <div className="flex items-center gap-2">
                  <Button
                    size="sm"
                    variant={reviewMode === 'standard' ? 'default' : 'outline'}
                    className={`gap-2 h-8 text-sm font-normal px-3 ${ 
                      reviewMode === 'standard'
                        ? 'bg-blue-600 hover:bg-blue-700 border-blue-600 text-white'
                        : 'border-gray-300 hover:bg-gray-50 bg-white text-gray-700'
                    }`}
                    onClick={() => setReviewMode('standard')}
                  >
                    <ShieldCheck className="w-4 h-4" />
                    <span>标准模式</span>
                  </Button>
                  <Button
                    size="sm"
                    variant={reviewMode === 'expert' ? 'default' : 'outline'}
                    className={`gap-2 h-8 text-sm font-normal px-3 ${ 
                      reviewMode === 'expert'
                        ? 'bg-blue-600 hover:bg-blue-700 border-blue-600 text-white'
                        : 'border-gray-300 hover:bg-gray-50 bg-white text-gray-700'
                    }`}
                    onClick={() => setReviewMode('expert')}
                  >
                    <Sparkles className="w-4 h-4" />
                    <span>专家模式</span>
                  </Button>
                </div>
              </motion.div>
            )}
            
            <div className="relative mb-6">
              <Textarea
                value={inputValue}
                onChange={(e) => setInputValue(e.target.value)}
                onKeyPress={handleKeyPress}
                placeholder={
                  activeFunction === 'contract-review'
                    ? '请输入你的具体审核要求或关注点...'
                    : activeFunction === 'complaint-report' || activeFunction === 'payment-complaint'
                      ? '描述待处理的诉求或补充说明，AI 将结合同步的材料给出建议...'
                      : '问止息'
                }
                disabled={isLoading}
                className="min-h-[100px] pr-24 resize-none border-0 bg-transparent focus:ring-0 focus:border-0 text-lg placeholder:text-gray-500 disabled:opacity-50"
              />
              <div className="absolute bottom-4 right-4 flex items-center gap-3">
                {activeFunction !== 'contract-review' && activeFunction !== 'complaint-report' && activeFunction !== 'payment-complaint' && (
                  <>
                    <Button variant="ghost" size="sm" className="text-gray-400 hover:text-gray-600 h-9 w-9 p-0">
                      <Paperclip className="w-5 h-5" />
                    </Button>
                    <Button variant="ghost" size="sm" className="text-gray-400 hover:text-gray-600 h-9 w-9 p-0">
                      <Mic className="w-5 h-5" />
                    </Button>
                  </>
                )}
                <Button 
                  size="sm" 
                  onClick={() => handleSendMessage()}
                  disabled={isSendDisabled}
                  className="bg-blue-600 hover:bg-blue-700 h-9 w-9 p-0 disabled:opacity-50"
                >
                  <Send className="w-5 h-5" />
                </Button>
              </div>
            </div>

            <div className="space-y-4">
              <div className="flex items-center justify-between">
                <div className="flex flex-wrap items-center gap-4">
                  <Select value={activeModel} onValueChange={setActiveModel}>
                    <SelectTrigger className="w-auto border-gray-300 bg-white h-9 text-sm font-normal">
                      <div className="flex items-center gap-2">
                        <SelectValue />
                      </div>
                    </SelectTrigger>
                    <SelectContent>
                      {models.map((model) => (
                        <SelectItem key={model.id} value={model.id}>
                          {model.name}
                        </SelectItem>
                      ))}
                    </SelectContent>
                  </Select>

                  {(activeFunction === 'complaint-report' || activeFunction === 'payment-complaint') && (
                    <Select value={complaintCategory} onValueChange={setComplaintCategory}>
                      <SelectTrigger className="w-auto border-blue-200 bg-blue-50 h-9 text-sm font-normal text-blue-900">
                        <div className="flex items-center gap-2">
                          <ShieldCheck className="w-4 h-4 text-blue-600" />
                          <span>{complaintCategoryLabel}</span>
                        </div>
                      </SelectTrigger>
                      <SelectContent className="max-h-60 overflow-y-auto">
                        {(activeFunction === 'payment-complaint' ? PAYMENT_COMPLAINT_CATEGORY_OPTIONS : COMPLAINT_CATEGORY_OPTIONS).map((option) => (
                          <SelectItem key={option.value} value={option.value}>
                            {option.label}
                          </SelectItem>
                        ))}
                      </SelectContent>
                    </Select>
                  )}

                  {(activeFunction === 'legal-assessment' || activeFunction === 'knowledge-qa') && (
                    <div className="flex items-center gap-3">
                      {workModes
                        .filter((mode) => !(activeFunction === 'knowledge-qa' && mode.id === 'web-search'))
                        .map((mode) => {
                          const Icon = mode.icon;
                          const isActive = activeModes.includes(mode.id);
                          return (
                            <Button
                              key={mode.id}
                            variant={isActive ? "default" : "outline"}
                            size="sm"
                            className={`gap-2 h-9 text-sm font-normal px-4 ${ 
                              isActive 
                                ? 'bg-green-600 hover:bg-green-700 border-green-600'
                                : 'border-gray-300 hover:bg-gray-50 bg-white'
                            }`}
                            onClick={() => toggleMode(mode.id)}
                          >
                            <Icon className="w-4 h-4" />
                            <span>{mode.name}</span>
                          </Button>
                        );
                      })}
                    </div>
                  )}
                </div>

                <div className="flex items-center gap-2">
                  <span className="text-sm text-gray-500">shift+enter换行</span>
                </div>
              </div>
            </div>
          </div>
        </div>
      </motion.div>
    );
  };

  const handleCopyMessage = async (content: string) => {
    try {
      await navigator.clipboard.writeText(content);
    } catch (err) {
      console.error('复制答案失败:', err);
    }
  };

  const exportMessageAsPDF = (message: Message) => {
    const printable = window.open('', '_blank');
    if (!printable) {
      console.error('无法打开新窗口导出 PDF');
      return;
    }
    const messageNode = document.querySelector(`[data-message-id="${message.id}"] .js-message-content`);
    const contentHtml = messageNode ? messageNode.innerHTML : message.content.replace(/\n/g, '<br/>');
    const html = `<!DOCTYPE html><html lang="zh-CN"><head><meta charset="UTF-8" />
      <title>止息导出答案</title>
      <style>
        body { font-family: 'Helvetica Neue', Arial, sans-serif; padding: 40px; color: #1f2937; }
        h1, h2, h3, h4, h5 { color: #111827; }
        p { line-height: 1.7; }
        blockquote { border-left: 4px solid #60a5fa; padding-left: 16px; color: #1e3a8a; background: #eff6ff; }
        ul, ol { padding-left: 24px; }
      </style>
    </head>
    <body>
      <h2>止息回复</h2>
      <div>${contentHtml}</div>
    </body></html>`;
    printable.document.write(html);
    printable.document.close();
    printable.focus();
    printable.print();
  };

  const renderAssistantMessage = (message: Message, addMainTitleForThis: boolean) => {
    const sources = message.sources ?? [];
    const sourceCounts = sources.reduce<Record<string, number>>((acc, src) => {
      const key = src.source_type ?? 'unknown';
      acc[key] = (acc[key] ?? 0) + 1;
      return acc;
    }, {});
    const visibleSources = sources.filter((src) => (
      activeSourceFilter === 'all' ? true : src.source_type === activeSourceFilter
    ));

    return (
      <div className="max-w-4xl text-gray-800 font-normal space-y-4" data-message-id={message.id}>
        <div className="js-message-content">
          <MarkdownRenderer content={message.content} addMainTitle={addMainTitleForThis} />
        </div>
        {activeFunction !== 'complaint-report' && activeFunction !== 'payment-complaint' && (
          <div className="flex items-center justify-end gap-3 text-sm text-gray-500">
            <Button
              variant="ghost"
              size="sm"
              className="h-8 px-3 text-gray-500 hover:text-blue-600"
              onClick={() => handleCopyMessage(message.content)}
            >
              <Copy className="w-4 h-4 mr-1" /> 复制全文
            </Button>
            <Button
              variant="ghost"
              size="sm"
              className="h-8 px-3 text-gray-500 hover:text-blue-600"
              onClick={() => exportMessageAsPDF(message)}
            >
              <FileDown className="w-4 h-4 mr-1" /> 导出PDF
            </Button>
          </div>
        )}
        {sources.length > 0 && (
          <div className="border-t border-gray-200 pt-4 space-y-3">
            <div className="flex flex-wrap items-center justify-between gap-3">
              <div className="flex flex-wrap gap-2">
                {SOURCE_FILTER_OPTIONS.map((option) => {
                  const count = option.key === 'all'
                    ? sources.length
                    : sourceCounts[option.key] || 0;
                  return (
                    <Button
                      key={option.key}
                      variant={activeSourceFilter === option.key ? 'secondary' : 'ghost'}
                      size="sm"
                      className="h-7 px-3"
                      onClick={() => setActiveSourceFilter(option.key)}
                    >
                      {option.label}
                      {count > 0 && ` (${count})`}
                    </Button>
                  );
                })}
              </div>
              {message.retrievalStats && (
                <div className="text-xs text-gray-500 flex flex-wrap gap-3">
                  <span>内部 {message.retrievalStats.local ?? 0}</span>
                  <span>网页 {message.retrievalStats.web ?? 0}</span>
                </div>
              )}
            </div>
            <div className="border border-gray-200 rounded-lg overflow-hidden divide-y divide-gray-200 bg-white">
              {visibleSources.length > 0 ? (
                visibleSources.map((src, index) => (
                  <div key={`${src.source_type}-${src.qid || index}`} className="p-3 space-y-2">
                    <div className="flex items-start justify-between gap-3">
                      <div>
                        <div className="text-sm font-medium text-gray-900">
                          {src.label || src.source_display}
                        </div>
                        {src.description && (
                          <p className="text-xs text-gray-500 mt-1">{src.description}</p>
                        )}
                      </div>
                      <Badge variant="outline" className="text-xs">
                        {SOURCE_LABEL_MAP[src.source_type ?? 'web'] || src.source_type || '来源'}
                      </Badge>
                    </div>
                    {src.snippet && (
                      <p className="text-sm text-gray-700 bg-gray-50 rounded-md p-2 leading-relaxed">
                        {src.snippet}
                      </p>
                    )}
                    <div className="flex flex-wrap items-center gap-4 text-xs text-blue-600">
                      {src.source_url && (
                        <a
                          href={src.source_url}
                          target="_blank"
                          rel="noopener noreferrer"
                          className="hover:underline"
                        >
                          查看来源
                        </a>
                      )}
                    </div>
                  </div>
                ))
              ) : (
                <div className="p-3 text-sm text-gray-500">当前筛选下暂无引用。</div>
              )}
            </div>
          </div>
        )}
      </div>
    );
  };

  // 渲染特定功能的界面
  const renderFunctionSpecificInterface = () => {
    if (activeFunction === 'contract-review') {
      const isSummaryView = isContractSummaryView;
      const contractReviewContainerClass = contractOutline
        ? 'w-full px-6 lg:px-10 py-8 flex h-full min-h-0 flex-col'
        : 'w-full max-w-6xl mx-auto px-6 lg:px-10 py-8 flex h-full min-h-0 flex-col';
      return (
        <motion.div 
          key="contract-review"
          className={contractReviewContainerClass}
          variants={pageVariants}
          initial="initial"
          animate="animate"
          exit="exit"
        >
          {/* Header */}
          <motion.div 
            className={cn('mb-8', isSummaryView ? 'text-left' : 'text-center')}
            variants={titleVariants}
          >
            {isSummaryView ? (
              <div className="space-y-4">
                <div>
                  <h1 className="text-3xl font-semibold text-gray-900 tracking-tight">
                    合同审核总结
                  </h1>
                  <p className="text-sm text-gray-500 mt-1">
                    {getSubtitle()}
                  </p>
                </div>
                <div className="flex flex-wrap items-center gap-3">
                  {reviewSessionId && (
                    <Button
                      size="sm"
                      variant="outline"
                      onClick={() => navigate(`/contract-review/${reviewSessionId}`)}
                      className="gap-2"
                    >
                      <Search className="w-4 h-4" />
                      返回专家工作台
                    </Button>
                  )}
                  {wordRequestInfo?.downloadUrl ? (
                    <Button
                      size="sm"
                      variant="outline"
                    onClick={() => {
                      const fullUrl = wordRequestInfo.downloadUrl!.startsWith('http')
                        ? wordRequestInfo.downloadUrl!
                        : `${apiClient.getApiBaseUrl()}${wordRequestInfo.downloadUrl}`;
                      window.open(fullUrl, '_blank', 'noopener,noreferrer');
                    }}
                    className="gap-2"
                  >
                    <Download className="w-4 h-4" />
                    下载批注文档
                    </Button>
                  ) : wordRequestInfo?.url || wordRequestInfo?.payload ? (
                    <Button
                      size="sm"
                      variant="outline"
                      onClick={handleGenerateWord}
                      disabled={isGeneratingWord}
                      className="gap-2"
                    >
                      {isGeneratingWord ? (
                        <Loader2 className="w-4 h-4 animate-spin" />
                      ) : (
                        <FileCheck className="w-4 h-4" />
                      )}
                      {isGeneratingWord ? '准备中…' : '下载批注文档'}
                    </Button>
                  ) : null}
                </div>
              </div>
            ) : (
              <>
                <h1 className="text-6xl font-semibold text-gray-900 mb-6 tracking-tight relative">
                  止息
                  <div className="absolute inset-0 bg-gradient-to-r from-transparent via-blue-50 to-transparent opacity-30 blur-2xl -z-10"></div>
                </h1>
                <p className="text-lg text-gray-600 mb-6">
                  当前AI引擎：{currentModel?.name}
                </p>
                <div className="relative max-w-3xl mx-auto">
                  <p className="text-xl text-gray-700 leading-relaxed">
                    {getSubtitle()}
                  </p>
                  <div className="absolute inset-0 bg-gradient-to-r from-transparent via-indigo-25 to-transparent opacity-20 blur-xl -z-10"></div>
                </div>
              </>
            )}
          </motion.div>

          {!isSummaryView && (
            <motion.div 
              className="mb-8"
              variants={contentVariants}
            >
              <FileUploadArea
                acceptedFormats="DOCX"
                maxSize="200MB"
                onFileUpload={handleFileUpload}
                className="compact-small"
              />
            </motion.div>
          )}

          {/* Messages for contract review */}
          {!isSummaryView && (
          <div className={`space-y-8 ${isExpertReviewActive ? 'max-h-[320px] overflow-y-auto pr-2' : ''}`}>
            <AnimatePresence>
              {messages.map((message, index) => (
                <motion.div
                  key={message.id}
                  className={`flex gap-4 ${message.type === 'user' ? 'justify-end' : 'justify-center'}`}
                  initial={{ opacity: 0, y: 30 }}
                  animate={{ opacity: 1, y: 0 }}
                  exit={{ opacity: 0, y: -30 }}
                  transition={{
                    duration: 0.4, 
                    delay: index * 0.1,
                    ease: "easeInOut" 
                  }}
                >

                  {message.type === 'error' && (
                    <Avatar className="w-10 h-10 bg-red-600">
                      <AvatarFallback>
                        <AlertCircle className="w-5 h-5 text-white" />
                      </AvatarFallback>
                    </Avatar>
                  )}
                  
                  {/* --- 核心修改：根据消息类型选择不同的组件 --- */}
                  {message.type === 'assistant' ? (
                    <ErrorBoundary fallback={<pre className="text-sm text-red-600 whitespace-pre-wrap">{message.content}</pre>}>
                      {renderAssistantMessage(message, shouldAddMainTitle)}
                    </ErrorBoundary>
                  ) : (
                    // 2. 如果是用户或错误消息 (用户消息通常不需要Markdown，但为了统一可以都用)
                    <Card className={`max-w-2xl p-5 ${ 
                      message.type === 'user'
                        ? 'bg-blue-600 text-white border-blue-600'
                        : 'bg-red-50 border-red-200 text-red-800' // 这里只剩下 error 类型
                    }`}>
                      <p className="whitespace-pre-wrap text-lg leading-relaxed">{message.content}</p>
                    </Card>
                  )}
                  
                  {message.type === 'user' && (
                    <Avatar className="w-10 h-10 bg-gray-600">
                      <AvatarFallback>
                        <User className="w-5 h-5 text-white" />
                      </AvatarFallback>
                    </Avatar>
                  )}
                </motion.div>
              ))}
              {isLoading && (
                <motion.div
                  initial={{ opacity: 0, y: 30 }}
                  animate={{ opacity: 1, y: 0 }}
                  className="flex justify-center"
                >
                  <div className="flex items-start gap-3">
                    <Avatar className="w-8 h-8 bg-blue-600"><AvatarFallback><Bot className="w-4 h-4 text-white" /></AvatarFallback></Avatar>
                    <Card className="max-w-xl px-4 py-3 text-blue-900 bg-blue-50 border border-blue-100">
                      <div className="flex items-center gap-3">
                        <p className="text-sm">
                          {progressText || '正在处理...'}
                        </p>
                        <div className="flex space-x-1">
                          <div className="w-1.5 h-1.5 bg-blue-400 rounded-full animate-bounce" style={{ animationDelay: '0ms' }}></div>
                          <div className="w-1.5 h-1.5 bg-blue-400 rounded-full animate-bounce" style={{ animationDelay: '150ms' }}></div>
                          <div className="w-1.5 h-1.5 bg-blue-400 rounded-full animate-bounce" style={{ animationDelay: '300ms' }}></div>
                        </div>
                      </div>
                    </Card>
                  </div>
                </motion.div>
              )}
            </AnimatePresence>
            {/* 在这里添加锚点元素 */}
            <div ref={messagesEndRef} />
          </div>
          )}

          {isExpertReviewActive && (
            <div className="mt-8 flex-1 min-h-0 overflow-hidden">
              <div className="h-full w-full lg:min-h-[520px] lg:h-[calc(100vh-320px)] lg:max-h-[calc(100vh-320px)]">
                <ContractReviewDisplay
                  contractOutline={contractOutline}
                  contractSectionRefs={contractSectionRefs}
                  contractScrollViewportRef={contractScrollViewportRef}
                  highlightedSectionHashes={highlightedSectionHashes}
                  sortedRiskAnalyses={sortedRiskAnalyses}
                  riskDecisions={riskDecisions}
                  expandedRiskCards={expandedRiskCards}
                  expandedFinalSuggestions={expandedFinalSuggestions}
                  activeRiskId={activeRiskId}
                  activeClauseId={activeClauseId}
                  activeRiskAnalysis={activeRiskAnalysis}
                  activeRiskNote={activeRiskNote}
                  isSavingNotes={isSavingNotes}
                  notesMessage={notesMessage}
                  isAwaitingDecisions={isAwaitingDecisions}
                  decisionError={decisionError}
                  isSubmittingDecisions={isSubmittingDecisions}
                  confirmedRiskItems={confirmedRiskItems}
                  onFocusContractSections={focusContractSections}
                  onToggleRiskCard={toggleRiskCard}
                  onToggleFinalSuggestion={toggleFinalSuggestion}
                  onUpdateRiskDecision={updateRiskDecision}
                  onClearHighlights={() => {
                    setHighlightedSectionHashes([]);
                    setActiveClauseId(null);
                  }}
                  onSaveNotes={handleSaveNotes}
                  onSubmitDecisions={handleSubmitDecisions}
                  onRiskNoteChange={handleRiskNoteChange}
                />
              </div>
            </div>
          )}
          {reviewMode === 'standard' && !contractOutline && contractReviewMeta && !isLoading && contractReviewMarkdown && (
            <motion.div
              className="bg-white border border-gray-200 rounded-2xl p-6 shadow-sm space-y-6"
              variants={contentVariants}
              initial="initial"
              animate="animate"
              exit="exit"
            >
              <SummaryMetrics
                contractReviewMeta={contractReviewMeta}
                markdown={contractReviewMarkdown}
                context={{
                  contractName: contractReviewMeta?.contract_title || reviewedFileName,
                  reviewModeLabel: reviewMode === 'standard' ? '标准模式' : '专家模式',
                  rawReviewMode: reviewMode,
                  updatedAt: contractReviewMeta?.updated_at
                    || contractReviewMeta?.last_reviewed_at
                    || activeConversation?.updated_at
                    || activeConversation?.created_at
                    || null,
                }}
              />
              <MarkdownRenderer content={contractReviewMarkdown} addMainTitle={false} />
            </motion.div>
          )}
        </motion.div>
      );
    }

    if (activeFunction === 'document-analysis') {
      return (
        <motion.div 
          key="document-analysis"
          className="max-w-6xl mx-auto py-16"
          variants={pageVariants}
          initial="initial"
          animate="animate"
          exit="exit"
        >
          {/* Header */}
          <motion.div 
            className="text-center mb-12"
            variants={titleVariants}
          >
            <h1 className="text-6xl font-semibold text-gray-900 mb-8 tracking-tight relative">
              止息
              <div className="absolute inset-0 bg-gradient-to-r from-transparent via-blue-50 to-transparent opacity-30 blur-2xl -z-10"></div>
            </h1>
            <p className="text-lg text-gray-600 mb-8">
              当前AI引擎：{currentModel?.name}
            </p>
            <div className="relative max-w-4xl mx-auto">
              <p className="text-xl text-gray-700 leading-relaxed">
                {getSubtitle()}
              </p>
              <div className="absolute inset-0 bg-gradient-to-r from-transparent via-indigo-25 to-transparent opacity-20 blur-xl -z-10"></div>
            </div>
          </motion.div>

          {/* Dual File Upload Areas */}
          <motion.div 
            className="grid grid-cols-1 lg:grid-cols-2 gap-8 mb-12"
            variants={contentVariants}
          >
            <motion.div
              variants={{
                initial: { opacity: 0, x: -30 },
                animate: {
                  opacity: 1,
                  x: 0,
                  transition: { duration: 0.6, delay: 0.3 }
                }
              }}
            >
              <FileUploadArea
                title="基准文件"
                description={baseFile ? `已上传: ${baseFile.name}` : "上传作为对比基准的文档"}
                acceptedFormats="DOCX, DOC, PDF, TXT"
                maxSize="200MB"
                onFileUpload={handleFileUpload}
                className="compact"
              />
            </motion.div>
            
            <motion.div
              variants={{
                initial: { opacity: 0, x: 30 },
                animate: {
                  opacity: 1,
                  x: 0,
                  transition: { duration: 0.6, delay: 0.4 }
                }
              }}
            >
              <FileUploadArea
                title="对比文件"
                description={compareFile ? `已上传: ${compareFile.name}` : "上传需要进行对比的文档"}
                acceptedFormats="DOCX, DOC, PDF, TXT"
                maxSize="200MB"
                onFileUpload={handleFileUpload}
                className="compact"
              />
            </motion.div>
          </motion.div>

          {/* Analysis Button */}
          <motion.div 
            className="text-center"
            variants={{
              initial: { opacity: 0, y: 20 },
              animate: {
                opacity: 1,
                y: 0,
                transition: { duration: 0.6, delay: 0.5 }
              }
            }}
          >
            <Button 
              onClick={handleAnalysis}
              disabled={!baseFile || !compareFile || isLoading}
              className="bg-blue-600 hover:bg-blue-700 px-10 py-3 text-lg disabled:opacity-50"
            >
              {isLoading ? '分析中...' : '开始对比分析'}
              <ArrowRight className="w-5 h-5 ml-2" />
            </Button>
          </motion.div>

           {/* --- 新增：消息显示区域 --- */}
          {/* 我们从其他模块把消息显示的逻辑复制到这里 */}
          <div className="mt-12 space-y-8">
            <AnimatePresence>
              {messages.map((message, index) => (
                <motion.div
                  key={message.id}
                  className={`flex gap-4 ${message.type === 'user' ? 'justify-end' : 'justify-center'}`}
                  initial={{ opacity: 0, y: 30 }}
                  animate={{ opacity: 1, y: 0 }}
                  exit={{ opacity: 0, y: -30 }}
                  transition={{ duration: 0.4, delay: index * 0.1, ease: "easeInOut" }}
                >
                  {message.type === 'error' && (
                    <Avatar className="w-10 h-10 bg-red-600"><AvatarFallback><AlertCircle className="w-5 h-5 text-white" /></AvatarFallback></Avatar>
                  )}
                  {/* --- 核心修改：根据消息类型选择不同的组件 --- */}
                  {message.type === 'assistant' ? (
                    // 1. 如果是AI助手的消息
                    <div className="max-w-4xl text-gray-800 font-normal">
                      <ErrorBoundary fallback={<pre className="text-sm text-red-600 whitespace-pre-wrap">{message.content}</pre>}>
                        <MarkdownRenderer content={message.content} addMainTitle={shouldAddMainTitle} />
                      </ErrorBoundary>
                    </div>
                  ) : (
                    // 2. 如果是用户或错误消息 (用户消息通常不需要Markdown，但为了统一可以都用)
                    <Card className={`max-w-2xl p-5 ${ 
                      message.type === 'user'
                        ? 'bg-blue-600 text-white border-blue-600'
                        : 'bg-red-50 border-red-200 text-red-800' // 这里只剩下 error 类型
                    }`}>
                      <p className="whitespace-pre-wrap text-lg leading-relaxed">{message.content}</p>
                    </Card>
                  )}
                  {message.type === 'user' && (
                    <Avatar className="w-10 h-10 bg-gray-600"><AvatarFallback><User className="w-5 h-5 text-white" /></AvatarFallback></Avatar>
                  )}
                </motion.div>
              ))}
            </AnimatePresence>
            {/* 在这里添加锚点元素 */}
            <div ref={messagesEndRef} />
          </div>

          {comparisonResult && comparisonResult.success && comparisonResult.diff?.blocks?.length ? (
            <div className="mt-12">
              <DocumentComparisonView
                result={comparisonResult}
                activeBlockId={activeDiffBlockId}
                onSelectBlock={(blockId) => setActiveDiffBlockId(blockId)}
              />
            </div>
          ) : null}
        </motion.div>
      );
    }

    if (activeFunction === 'deep-research') {
      const stageMeta = DEEP_RESEARCH_STAGE_META[deepResearchStage] ?? DEEP_RESEARCH_STAGE_META.idle;
      const StageIcon = stageMeta.icon;
      const shouldUseSplitLayout =
        deepResearchStage === 'executing'
        || deepResearchTasks.length > 0
        || Boolean(deepResearchReportPath);

      if (!shouldUseSplitLayout) {
        return (
          <motion.div
            key="deep-research-default"
            className="max-w-4xl mx-auto relative"
            variants={pageVariants}
            initial="initial"
            animate="animate"
            exit="exit"
          >
            {messages.length === 0 && (
              <motion.div 
                className="text-center py-32 relative"
                variants={titleVariants}
              >
                <div className="relative z-10 mb-16">
                  <h1 className="text-6xl font-semibold text-gray-900 mb-8 tracking-tight relative">
                    止息
                    <div className="absolute inset-0 bg-gradient-to-r from-transparent via-blue-50 to-transparent opacity-30 blur-2xl -z-10"></div>
                  </h1>
                  <p className="text-lg text-gray-600 mb-8">
                    当前AI引擎：{currentModel?.name}
                  </p>
                  <div className="relative max-w-3xl mx-auto space-y-4">
                    <p className="text-xl text-gray-700 leading-relaxed">
                      {getSubtitle()}
                    </p>
                    {deepResearchStage !== 'idle' && (
                      <div className="inline-flex items-center gap-2 rounded-full bg-blue-50 border border-blue-100 px-4 py-2 text-sm text-blue-700">
                        <StageIcon className={cn('h-4 w-4', deepResearchStage === 'executing' ? 'animate-spin' : '')} />
                        <span>{stageMeta.label}</span>
                      </div>
                    )}
                  </div>
                </div>
              </motion.div>
            )}

            <div className="space-y-8">
              <AnimatePresence>
                {messages.map((message, index) => (
                  <motion.div
                    key={message.id}
                    className={`flex gap-4 ${message.type === 'user' ? 'justify-end' : 'justify-center'}`}
                    initial={{ opacity: 0, y: 30 }}
                    animate={{ opacity: 1, y: 0 }}
                    exit={{ opacity: 0, y: -30 }}
                    transition={{ duration: 0.4, delay: index * 0.1, ease: "easeInOut" }}
                  >
                    {message.type === 'error' && (
                      <Avatar className="w-10 h-10 bg-red-600"><AvatarFallback><AlertCircle className="w-5 h-5 text-white" /></AvatarFallback></Avatar>
                    )}
                    {message.type === 'assistant' ? (
                      renderAssistantMessage(message, shouldAddMainTitle)
                    ) : (
                      <Card className={`max-w-2xl p-5 ${
                        message.type === 'user'
                          ? 'bg-blue-600 text-white border-blue-600'
                          : 'bg-red-50 border-red-200 text-red-800'
                      }`}>
                        <p className="whitespace-pre-wrap text-lg leading-relaxed">{message.content}</p>
                      </Card>
                    )}
                    {message.type === 'user' && (
                      <Avatar className="w-10 h-10 bg-gray-600"><AvatarFallback><User className="w-5 h-5 text-white" /></AvatarFallback></Avatar>
                    )}
                  </motion.div>
                ))}
                {isLoading && (
                  <motion.div
                    initial={{ opacity: 0, y: 30 }}
                    animate={{ opacity: 1, y: 0 }}
                    className="flex justify-center"
                  >
                    <div className="flex items-start gap-3">
                      <Avatar className="w-8 h-8 bg-blue-600"><AvatarFallback><Bot className="w-4 h-4 text-white" /></AvatarFallback></Avatar>
                      <Card className="max-w-xl px-4 py-3 text-blue-900 bg-blue-50 border border-blue-100">
                        <div className="flex items-center gap-3">
                          <p className="text-sm">{progressText || '正在处理...'}</p>
                          <div className="flex space-x-1">
                            <div className="w-1.5 h-1.5 bg-blue-400 rounded-full animate-bounce" style={{ animationDelay: '0ms' }}></div>
                            <div className="w-1.5 h-1.5 bg-blue-400 rounded-full animate-bounce" style={{ animationDelay: '150ms' }}></div>
                            <div className="w-1.5 h-1.5 bg-blue-400 rounded-full animate-bounce" style={{ animationDelay: '300ms' }}></div>
                          </div>
                        </div>
                      </Card>
                    </div>
                  </motion.div>
                )}
              </AnimatePresence>
              <div ref={messagesEndRef} />
            </div>


            {renderDeepResearchPanel()}
            {renderComposer(true)}
          </motion.div>
        );
      }

      const objective = typeof deepResearchPlan?.objective === 'string' ? deepResearchPlan.objective : '';
      const keyQuestions = Array.isArray(deepResearchPlan?.key_questions) ? deepResearchPlan.key_questions : [];
      const milestones = Array.isArray(deepResearchPlan?.milestones) ? deepResearchPlan.milestones : [];
      const plannedTasks = Array.isArray(deepResearchPlan?.tasks) ? deepResearchPlan.tasks : [];
      const sampleQuestions = keyQuestions.slice(0, 3);
      const sampleMilestones = milestones.slice(0, 2);
      const sampleTasks = plannedTasks.slice(0, 3);

      const completedTasks = deepResearchTasks.filter(task => task.status === 'completed').length;
      const executingTasks = deepResearchTasks.length;
      const hasReport = Boolean(deepResearchReportPath);

      return (
        <motion.div
          key="deep-research-split"
          className="w-full px-6 lg:px-10 py-8 flex h-full min-h-0 flex-col"
          variants={pageVariants}
          initial="initial"
          animate="animate"
          exit="exit"
        >
          <motion.div className="mb-6 flex flex-col gap-2 lg:flex-row lg:items-end lg:justify-between" variants={titleVariants}>
            <div>
              <h1 className="text-3xl font-semibold text-slate-900 tracking-tight">深度研究助手</h1>
              <p className="text-sm text-slate-500 mt-1">当前AI引擎：{currentModel?.name}</p>
            </div>
            <div className="flex items-center gap-3">
              <span className={cn('inline-flex w-fit items-center gap-2 rounded-full px-3 py-1 text-xs font-medium', stageMeta.badgeClass)}>
                <StageIcon className={cn('h-3.5 w-3.5', deepResearchStage === 'executing' ? 'animate-spin' : '')} />
                {stageMeta.label}
              </span>
            </div>
          </motion.div>

          <div className="flex flex-1 min-h-0 flex-col">
            <div className="flex-1 min-h-0 overflow-auto">
              <div className="max-w-4xl mx-auto px-6 py-6">
                {renderDeepResearchPanel()}
              </div>
            </div>

            {renderComposer(false, { className: 'border-t border-slate-200 bg-white' })}
          </div>

          <motion.div variants={contentVariants}>
            <Separator className="mt-24 bg-blue-100/60" aria-hidden="true" />
            <div className="h-10" aria-hidden="true" />
            {renderComposer(true, {
              className: 'mt-12 pt-10 border-t border-blue-100/80 bg-white/90 backdrop-blur-sm rounded-3xl shadow-sm',
              bodyClassName: 'max-w-4xl mx-auto',
            })}
          </motion.div>
        </motion.div>
      );
    }

    if (activeFunction === 'complaint-report' || activeFunction === 'payment-complaint') {
      const toDisplayItems = (items: ComplaintUploadedFile[]): FileUploadItem[] =>
        items.map((item) => ({
          id: item.id,
          name: item.name,
          size: item.size,
          status: item.status,
          error: item.error,
        }));

      return (
        <motion.div
          key={activeFunction}
          className="w-full max-w-6xl mx-auto px-6 lg:px-10 py-8 flex flex-col gap-16"
          variants={pageVariants}
          initial="initial"
          animate="animate"
          exit="exit"
        >
          <motion.div
            className="text-center space-y-4 relative"
            variants={titleVariants}
          >
            <div className="relative z-10 space-y-4">
              <div className="space-y-3">
                <h1 className="text-6xl font-semibold text-gray-900 tracking-tight leading-tight relative inline-block">
{activeFunction === 'payment-complaint' ? '支付处投诉报告生成' : '举报报告生成'}
                  <span className="absolute inset-x-0 -top-3 -bottom-3 bg-gradient-to-r from-blue-100/60 via-blue-50 to-transparent opacity-70 blur-2xl -z-10"></span>
                </h1>
                <p className="text-base text-gray-600 max-w-3xl mx-auto leading-relaxed">
                  上传案件材料、补充关键细节，止息将帮助你梳理证据信息、定位风险并生成处理建议。
                </p>
              </div>
            </div>
            <div className="absolute inset-0 bg-gradient-to-r from-transparent via-indigo-25 to-transparent opacity-25 blur-xl -z-20"></div>
          </motion.div>

          <motion.div
            className="grid grid-cols-1 md:grid-cols-2 gap-6 lg:gap-8"
            variants={contentVariants}
          >
            {COMPLAINT_SECTION_ORDER.map((sectionKey, index) => {
              const meta = COMPLAINT_SECTION_META[sectionKey];
              return (
                <motion.div
                  key={sectionKey}
                  initial={{ opacity: 0, y: 24 }}
                  animate={{ opacity: 1, y: 0 }}
                  transition={{ duration: 0.4, delay: 0.08 * index }}
                >
                  <FileUploadArea
                    title={meta.title}
                    description={meta.description}
                    acceptedFormats={COMPLAINT_ACCEPTED_FORMATS}
                    maxSize="200MB"
                    onFileUpload={(newFiles) => handleComplaintFileUpload(sectionKey, newFiles)}
                    files={toDisplayItems(complaintUploads[sectionKey])}
                    onRemoveFile={(file) => handleComplaintFileRemove(sectionKey, file)}
                    className="compact"
                  />
                </motion.div>
              );
            })}
          </motion.div>

          {complaintUploadErrors.length > 0 && (
            <Card className="border-red-200 bg-red-50">
              <div className="px-5 py-4 space-y-2 text-sm text-red-700">
                <p className="font-medium">部分文件上传失败，请检查格式或稍后重试：</p>
                <ul className="list-disc space-y-1 pl-5">
                  {complaintUploadErrors.map((msg, idx) => (
                    <li key={`${msg}-${idx}`}>{msg}</li>
                  ))}
                </ul>
              </div>
            </Card>
          )}

          <div className="py-16" aria-hidden="true">
            <Separator className="bg-blue-100/70" />
          </div>

          <div className="space-y-8">
            <AnimatePresence>
              {messages.map((message, index) => (
                <motion.div
                  key={message.id}
                  className={`flex gap-4 ${message.type === 'user' ? 'justify-end' : 'justify-center'}`}
                  initial={{ opacity: 0, y: 30 }}
                  animate={{ opacity: 1, y: 0 }}
                  exit={{ opacity: 0, y: -30 }}
                  transition={{
                    duration: 0.4,
                    delay: index * 0.1,
                    ease: 'easeInOut',
                  }}
                >
                  {message.type === 'error' && (
                    <Avatar className="w-10 h-10 bg-red-600">
                      <AvatarFallback>
                        <AlertCircle className="w-5 h-5 text-white" />
                      </AvatarFallback>
                    </Avatar>
                  )}
                  {message.type === 'assistant' ? (
                    renderAssistantMessage(message, shouldAddMainTitle)
                  ) : (
                    <Card
                      className={`max-w-2xl p-5 ${
                        message.type === 'user'
                          ? 'bg-blue-600 text-white border-blue-600'
                          : 'bg-red-50 border-red-200 text-red-800'
                      }`}
                    >
                      <p className="whitespace-pre-wrap text-lg leading-relaxed">
                        {message.content}
                      </p>
                    </Card>
                  )}
                  {message.type === 'user' && (
                    <Avatar className="w-10 h-10 bg-gray-600">
                      <AvatarFallback>
                        <User className="w-5 h-5 text-white" />
                      </AvatarFallback>
                    </Avatar>
                  )}
                </motion.div>
              ))}
              {isLoading && (
                <motion.div
                  initial={{ opacity: 0, y: 30 }}
                  animate={{ opacity: 1, y: 0 }}
                  className="flex justify-center"
                >
                  <div className="flex items-start gap-3">
                    <Avatar className="w-8 h-8 bg-blue-600">
                      <AvatarFallback>
                        <Bot className="w-4 h-4 text-white" />
                      </AvatarFallback>
                    </Avatar>
                    <Card className="max-w-xl px-4 py-3 text-blue-900 bg-blue-50 border border-blue-100">
                      <div className="flex items-center gap-3">
                        <p className="text-sm">{progressText || '正在处理投诉材料...'}</p>
                        <div className="flex space-x-1">
                          <div className="w-1.5 h-1.5 bg-blue-400 rounded-full animate-bounce" style={{ animationDelay: '0ms' }}></div>
                          <div className="w-1.5 h-1.5 bg-blue-400 rounded-full animate-bounce" style={{ animationDelay: '150ms' }}></div>
                          <div className="w-1.5 h-1.5 bg-blue-400 rounded-full animate-bounce" style={{ animationDelay: '300ms' }}></div>
                        </div>
                      </div>
                    </Card>
                  </div>
                </motion.div>
              )}
            </AnimatePresence>
            <div ref={messagesEndRef} />
          </div>
          {wordRequestInfo?.downloadUrl && (
            <Card className="border-blue-100 bg-blue-50/70">
              <div className="px-6 py-4 flex flex-col gap-4 md:flex-row md:items-center md:justify-between">
                <div className="text-sm text-blue-900">
                  已生成{activeFunction === 'payment-complaint' ? '支付处投诉' : '投诉举报'}处理报告，可下载 Word 版本留存。
                </div>
                <Button
                  variant="outline"
                  className="gap-2"
                  onClick={() => {
                    const fullUrl = wordRequestInfo.downloadUrl!.startsWith('http')
                      ? wordRequestInfo.downloadUrl!
                      : `${apiClient.getApiBaseUrl()}${wordRequestInfo.downloadUrl}`;
                    window.open(fullUrl, '_blank', 'noopener,noreferrer');
                  }}
                >
                  <Download className="w-4 h-4" />
                  下载 Word 报告
                </Button>
              </div>
            </Card>
          )}
          <div className="py-16">
            {renderComposer(true, { className: 'mt-4' })}
          </div>
        </motion.div>
      );
    }

    if (activeFunction === 'knowledge-qa') {
      return (
        <motion.div 
          key="knowledge-qa"
          className="max-w-4xl mx-auto relative"
          variants={pageVariants}
          initial="initial"
          animate="animate"
          exit="exit"
        >
          {messages.length === 0 && (
            <motion.div 
              className="text-center py-32 relative"
              variants={titleVariants}
            >
              <div className="relative z-10 mb-16">
                <h1 className="text-6xl font-semibold text-gray-900 mb-8 tracking-tight relative">
                  止息
                  <div className="absolute inset-0 bg-gradient-to-r from-transparent via-blue-50 to-transparent opacity-30 blur-2xl -z-10"></div>
                </h1>
                <p className="text-lg text-gray-600 mb-8">
                  当前AI引擎：{currentModel?.name}
                </p>
                <div className="relative">
                  <p className="text-xl text-gray-700 leading-relaxed">
                    {getSubtitle()}
                  </p>
                  <div className="absolute inset-0 bg-gradient-to-r from-transparent via-indigo-25 to-transparent opacity-20 blur-xl -z-10"></div>
                </div>
              </div>
            </motion.div>
          )}
          
          <div className="space-y-8">
            {/* No specialized fields for knowledge-qa module */}
            <AnimatePresence>
              {messages.map((message, index) => (
                <motion.div
                  key={message.id}
                  className={`flex gap-4 ${message.type === 'user' ? 'justify-end' : 'justify-center'}`}
                  initial={{ opacity: 0, y: 30 }}
                  animate={{ opacity: 1, y: 0 }}
                  exit={{ opacity: 0, y: -30 }}
                  transition={{ 
                    duration: 0.4, 
                    delay: index * 0.1,
                    ease: "easeInOut" 
                  }}
                >

                  {message.type === 'error' && (
                    <Avatar className="w-10 h-10 bg-red-600"><AvatarFallback><AlertCircle className="w-5 h-5 text-white" /></AvatarFallback></Avatar>
                  )}
                  
                  {/* --- 核心修改：根据消息类型选择不同的组件 --- */}
                  {message.type === 'assistant' ? (
                    renderAssistantMessage(message, shouldAddMainTitle)
                  ) : (
                    // 2. 如果是用户或错误消息 (用户消息通常不需要Markdown，但为了统一可以都用)
                    <Card className={`max-w-2xl p-5 ${ 
                      message.type === 'user'
                        ? 'bg-blue-600 text-white border-blue-600'
                        : 'bg-red-50 border-red-200 text-red-800' // 这里只剩下 error 类型
                    }`}>
                      <p className="whitespace-pre-wrap text-lg leading-relaxed">{message.content}</p>
                    </Card>
                  )}
                  
                  {message.type === 'user' && (
                    <Avatar className="w-10 h-10 bg-gray-600"><AvatarFallback><User className="w-5 h-5 text-white" /></AvatarFallback></Avatar>
                  )}
                </motion.div>
              ))}
              {isLoading && (
                <motion.div
                  initial={{ opacity: 0, y: 30 }}
                  animate={{ opacity: 1, y: 0 }}
                  className="flex justify-center"
                >
                  <div className="flex items-start gap-3">
                    <Avatar className="w-8 h-8 bg-blue-600"><AvatarFallback><Bot className="w-4 h-4 text-white" /></AvatarFallback></Avatar>
                    <Card className="max-w-xl px-4 py-3 text-blue-900 bg-blue-50 border border-blue-100">
                      <div className="flex items-center gap-3">
                        <p className="text-sm">{progressText || '正在处理...'}</p>
                        <div className="flex space-x-1">
                          <div className="w-1.5 h-1.5 bg-blue-400 rounded-full animate-bounce" style={{ animationDelay: '0ms' }}></div>
                          <div className="w-1.5 h-1.5 bg-blue-400 rounded-full animate-bounce" style={{ animationDelay: '150ms' }}></div>
                          <div className="w-1.5 h-1.5 bg-blue-400 rounded-full animate-bounce" style={{ animationDelay: '300ms' }}></div>
                        </div>
                      </div>
                    </Card>
                  </div>
                </motion.div>
              )}
            </AnimatePresence>
            {/* 在这里添加锚点元素 */}
            <div ref={messagesEndRef} />
          </div>
          {renderComposer(true)}
        </motion.div>
      );
    }

    // 默认聊天界面（法律评估）
    return (
      <motion.div 
        key="legal-assessment"
        className="max-w-4xl mx-auto relative"
        variants={pageVariants}
        initial="initial"
        animate="animate"
        exit="exit"
      >
        {messages.length === 0 ? (
          <div>
            <motion.div 
              className="text-center py-32 relative"
              variants={titleVariants}
            >
              <div className="relative z-10 mb-16">
                <h1 className="text-6xl font-semibold text-gray-900 mb-8 tracking-tight relative">
                  止息
                  <div className="absolute inset-0 bg-gradient-to-r from-transparent via-blue-50 to-transparent opacity-30 blur-2xl -z-10"></div>
                </h1>
                <div className="relative">
                  <p className="text-2xl text-gray-700 font-normal leading-relaxed">
                    {getSubtitle()}
                  </p>
                  <div className="absolute inset-0 bg-gradient-to-r from-transparent via-indigo-25 to-transparent opacity-20 blur-xl -z-10"></div>
                </div>
              </div>
            </motion.div>
            

          </div>
        ) : (
          <div className="space-y-8 mt-16 pb-10">
            <AnimatePresence>
              {messages.map((message, index) => (
                <motion.div
                  key={message.id}
                  className={`flex gap-4 ${message.type === 'user' ? 'justify-end' : 'justify-center'}`}
                  initial={{ opacity: 0, y: 30 }}
                  animate={{ opacity: 1, y: 0 }}
                  exit={{ opacity: 0, y: -30 }}
                  transition={{
                    duration: 0.4, 
                    delay: index * 0.1,
                    ease: "easeInOut" 
                  }}
                >

                  {message.type === 'error' && (
                    <Avatar className="w-10 h-10 bg-red-600">
                      <AvatarFallback>
                        <AlertCircle className="w-5 h-5 text-white" />
                      </AvatarFallback>
                    </Avatar>
                  )}
                  
                  {/* --- 核心修改：根据消息类型选择不同的组件 --- */}
                  {message.type === 'assistant' ? (
                    renderAssistantMessage(message, shouldAddMainTitle)
                  ) : (
                    // 2. 如果是用户或错误消息 (用户消息通常不需要Markdown，但为了统一可以都用)
                    <Card className={`max-w-2xl p-5 ${ 
                      message.type === 'user'
                        ? 'bg-blue-600 text-white border-blue-600'
                        : 'bg-red-50 border-red-200 text-red-800' // 这里只剩下 error 类型
                    }`}>
                      <p className="whitespace-pre-wrap text-lg leading-relaxed">{message.content}</p>
                    </Card>
                  )}
                  
                  {message.type === 'user' && (
                    <Avatar className="w-10 h-10 bg-gray-600">
                      <AvatarFallback>
                        <User className="w-5 h-5 text-white" />
                      </AvatarFallback>
                    </Avatar>
                  )}
                </motion.div>
              ))}
              {isLoading && (
                <motion.div
                  initial={{ opacity: 0, y: 30 }}
                  animate={{ opacity: 1, y: 0 }}
                  className="flex justify-center"
                >
                  <div className="flex items-start gap-3">
                    <Avatar className="w-8 h-8 bg-blue-600"><AvatarFallback><Bot className="w-4 h-4 text-white" /></AvatarFallback></Avatar>
                    <Card className="max-w-xl px-4 py-3 text-blue-900 bg-blue-50 border border-blue-100">
                      <div className="flex items-center gap-3">
                        <p className="text-sm">{progressText || '正在处理...'}</p>
                        <div className="flex space-x-1">
                          <div className="w-1.5 h-1.5 bg-blue-400 rounded-full animate-bounce" style={{ animationDelay: '0ms' }}></div>
                          <div className="w-1.5 h-1.5 bg-blue-400 rounded-full animate-bounce" style={{ animationDelay: '150ms' }}></div>
                          <div className="w-1.5 h-1.5 bg-blue-400 rounded-full animate-bounce" style={{ animationDelay: '300ms' }}></div>
                        </div>
                      </div>
                    </Card>
                  </div>
                </motion.div>
              )}
            </AnimatePresence>
            {/* 在这里添加锚点元素 */}
            <div ref={messagesEndRef} />
          </div>
        )}
        {renderDeepResearchPanel()}
        {renderComposer(true)}
      </motion.div>
    );
  };
  const showExpertReviewLayout = activeFunction === 'contract-review' && reviewMode === 'expert' && Boolean(contractOutline);

  // 调试：监控对话框状态
  useEffect(() => {
    console.log('[ChatInterface] showWorkspaceDialog changed:', showWorkspaceDialog);
  }, [showWorkspaceDialog]);

  useEffect(() => {
    console.log('[ChatInterface] pendingSessionId changed:', pendingSessionId);
  }, [pendingSessionId]);

  return (
    <div className="flex h-full flex-col">
      {/* 工作台导航对话框 */}
      <Dialog open={showWorkspaceDialog} onOpenChange={setShowWorkspaceDialog}>
        <DialogContent className="max-w-md">
          <DialogHeader>
            <DialogTitle>进入专家审核工作台</DialogTitle>
            <DialogDescription>
              合同大纲已加载，是否进入专业审核工作台进行深入分析？
            </DialogDescription>
          </DialogHeader>
          <DialogFooter>
            <Button
              variant="outline"
              onClick={() => {
                setShowWorkspaceDialog(false);
                setPendingSessionId(null);
              }}
            >
              留在聊天页
            </Button>
            <Button
              onClick={() => {
                if (pendingSessionId) {
                  navigate(`/contract-review/${pendingSessionId}`);
                }
                setShowWorkspaceDialog(false);
              }}
            >
              进入工作台
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>

      <Dialog open={isAwaitingFeedback} onOpenChange={() => {}}>
        <DialogContent className="max-w-3xl">
          <DialogHeader>
            <DialogTitle>确认 AI 识别的风险点</DialogTitle>
            <DialogDescription>
              请核对当前识别的风险点，勾选需要深入分析的条目，可编辑描述或新增补充后继续。
            </DialogDescription>
          </DialogHeader>
          <div className="space-y-4 max-h-[360px] pr-2 overflow-y-auto">
            {pendingRiskItems.length === 0 ? (
              <p className="text-sm text-gray-500">暂无风险点，流程将直接继续。</p>
            ) : (
              pendingRiskItems.map(item => (
                <Card key={item.id} className={`border ${item.selected === false ? 'border-gray-200 bg-white' : 'border-blue-200 bg-blue-50/40'}`}>
                  <div className="p-4 space-y-3">
                    <div className="flex items-start gap-3">
                      <Checkbox
                        checked={item.selected !== false}
                        onCheckedChange={() => handleToggleRiskSelection(item.id)}
                      />
                      <div className="flex-1 space-y-2">
                        <Input
                          value={item.title}
                          onChange={(e) => handleRiskTitleChange(item.id, e.target.value)}
                          placeholder="风险点标题"
                        />
                        <Textarea
                          value={item.description ?? ''}
                          onChange={(e) => handleRiskDescriptionChange(item.id, e.target.value)}
                          placeholder="补充说明（可选）"
                          rows={2}
                        />
                        <div className="flex items-center gap-2 text-xs text-gray-500">
                          <Badge variant="outline">{item.source === 'user' ? '用户新增' : 'AI识别'}</Badge>
                          {item.selected === false && <span>已忽略</span>}
                        </div>
                      </div>
                      {item.source === 'user' && (
                        <Button
                          variant="ghost"
                          size="icon"
                          onClick={() => handleRemoveRiskItem(item.id)}
                        >
                          <XCircle className="w-4 h-4 text-gray-500" />
                        </Button>
                      )}
                    </div>
                  </div>
                </Card>
              ))
            )}
          </div>
          {feedbackError && <p className="text-sm text-red-500">{feedbackError}</p>}
          <DialogFooter className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-3 pt-2">
            <div className="flex items-center gap-3">
              <Button variant="outline" size="sm" onClick={handleAddRiskItem} disabled={isSubmittingFeedback}>
                <Plus className="w-4 h-4 mr-1" /> 新增风险点
              </Button>
              {!anySelectedRisk && pendingRiskItems.length > 0 && (
                <span className="text-xs text-gray-500">未勾选任何风险点将继续推进流程。</span>
              )}
            </div>
            <div className="flex items-center gap-3">
              {hasEmptySelectedTitle && <span className="text-xs text-amber-600">请填写所有选中风险点的标题</span>}
              <Button onClick={handleSubmitRiskFeedback} disabled={disableFeedbackSubmit}>
                {isSubmittingFeedback ? '提交中…' : '确认继续'}
              </Button>
            </div>
          </DialogFooter>
        </DialogContent>
      </Dialog>
      <div className="relative flex flex-1 min-h-0 flex-col overflow-hidden">
      {/* 全局渐变背景装饰 */}
      <div className="absolute inset-0 overflow-hidden pointer-events-none">
        <div className="absolute top-0 left-1/2 transform -translate-x-1/2 w-[1200px] h-[800px] bg-gradient-to-br from-blue-50 via-indigo-25 to-purple-25 rounded-full opacity-60 blur-3xl"></div>
        <div className="absolute top-16 right-1/4 w-32 h-32 bg-gradient-to-br from-blue-100 to-blue-200 rounded-full opacity-40 blur-2xl animate-pulse-subtle"></div>
        <div className="absolute top-1/3 left-1/4 w-24 h-24 bg-gradient-to-br from-purple-100 to-indigo-100 rounded-full opacity-30 blur-xl animate-drift"></div>
        <div className="absolute bottom-20 right-1/3 w-20 h-20 bg-gradient-to-br from-indigo-100 to-blue-100 rounded-full opacity-35 blur-xl animate-float"></div>

        <svg className="absolute top-24 left-1/2 transform -translate-x-1/2 w-96 h-96 opacity-5" viewBox="0 0 400 400">
          <defs>
            <linearGradient id="lineGradient" x1="0%" y1="0%" x2="100%" y2="100%">
              <stop offset="0%" stopColor="#3b82f6" stopOpacity="0.3"/>
              <stop offset="100%" stopColor="#8b5cf6" stopOpacity="0.1"/>
            </linearGradient>
          </defs>
          <path d="M50,100 Q200,50 350,100 T350,300 Q200,350 50,300 T50,100"
                stroke="url(#lineGradient)"
                strokeWidth="2"
                fill="none"/>
          <path d="M100,150 L300,150 L300,250 L100,250 Z"
                stroke="url(#lineGradient)"
                strokeWidth="1"
                fill="none"
                opacity="0.6"/>
          <circle cx="200" cy="200" r="80"
                  stroke="url(#lineGradient)"
                  strokeWidth="1"
                  fill="none"
                  opacity="0.4"/>
        </svg>
      </div>

      {/* Messages */}
      {showExpertReviewLayout ? (
        <div className="flex-1 min-h-0 px-8 pt-2 pb-8 relative z-10 flex flex-col overflow-y-auto">
          <AnimatePresence mode="wait">
            {renderFunctionSpecificInterface()}
          </AnimatePresence>
        </div>
      ) : (
        <ScrollArea className="flex-1 h-0 px-8 pt-2 pb-8 relative z-10">
          <AnimatePresence mode="wait">
            {renderFunctionSpecificInterface()}
          </AnimatePresence>
        </ScrollArea>
      )}

      {/* Input Section - 只在聊天模式下显示 */}
      {activeFunction === 'contract-review' && !isContractSummaryView && (
        <motion.div 
          className="p-8 relative z-10"
          initial={{ opacity: 0, y: 50 }}
          animate={{ opacity: 1, y: 0 }}
          transition={{ duration: 0.6, delay: 0.3 }}
        >
          <div className="max-w-4xl mx-auto">
            <div className="bg-gray-50 rounded-3xl p-6 border border-gray-200 shadow-sm backdrop-blur-sm">
              {/* Specialized Fields - above textarea for legal assessment and contract review */}
              {(activeFunction === 'legal-assessment' || activeFunction === 'contract-review') && (
                <motion.div 
                  className="flex items-center gap-3 mb-4"
                  variants={contentVariants}
                >
                  <span className="text-sm text-gray-600 font-medium">专业领域:</span>
                  <div className="flex items-center gap-2">
                    {specializedFields.map((field) => {
                      const isActive = activeFields.includes(field.id);
                      return (
                        <Button
                          key={field.id}
                          variant={isActive ? "default" : "outline"}
                          size="sm"
                          className={`gap-2 h-8 text-sm font-normal px-3 ${ 
                            isActive 
                              ? 'bg-blue-600 hover:bg-blue-700 border-blue-600 text-white' 
                              : 'border-gray-300 hover:bg-gray-50 bg-white text-gray-700'
                          }`}
                          onClick={() => toggleField(field.id)}
                        >
                          <span>{field.name}</span>
                        </Button>
                      );
                    })}
                  </div>
                </motion.div>
              )}

              {activeFunction === 'contract-review' && (
                <motion.div
                  className="flex items-center gap-3 mb-4"
                  variants={contentVariants}
                >
                  <span className="text-sm text-gray-600 font-medium">审核模式:</span>
                  <div className="flex items-center gap-2">
                    <Button
                      size="sm"
                      variant={reviewMode === 'standard' ? 'default' : 'outline'}
                      className={`gap-2 h-8 text-sm font-normal px-3 ${ 
                        reviewMode === 'standard'
                          ? 'bg-blue-600 hover:bg-blue-700 border-blue-600 text-white'
                          : 'border-gray-300 hover:bg-gray-50 bg-white text-gray-700'
                      }`}
                      onClick={() => setReviewMode('standard')}
                    >
                      <ShieldCheck className="w-4 h-4" />
                      <span>标准模式</span>
                    </Button>
                    <Button
                      size="sm"
                      variant={reviewMode === 'expert' ? 'default' : 'outline'}
                      className={`gap-2 h-8 text-sm font-normal px-3 ${ 
                        reviewMode === 'expert'
                          ? 'bg-blue-600 hover:bg-blue-700 border-blue-600 text-white'
                          : 'border-gray-300 hover:bg-gray-50 bg-white text-gray-700'
                      }`}
                      onClick={() => setReviewMode('expert')}
                    >
                      <Sparkles className="w-4 h-4" />
                      <span>专家模式</span>
                    </Button>
                  </div>
                </motion.div>
              )}
              
              <div className="relative mb-6">
                <Textarea
                  value={inputValue}
                  onChange={(e) => setInputValue(e.target.value)}
                  onKeyPress={handleKeyPress}
                  placeholder={
                    activeFunction === 'contract-review'
                      ? '请输入你的具体审核要求或关注点...'
                      : activeFunction === 'complaint-report' || activeFunction === 'payment-complaint'
                        ? '描述待处理的诉求或补充说明，AI 将结合同步的材料给出建议...'
                        : '问止息'
                  }
                  disabled={isLoading}
                  className="min-h-[100px] pr-24 resize-none border-0 bg-transparent focus:ring-0 focus:border-0 text-lg placeholder:text-gray-500 disabled:opacity-50"
                />
                <div className="absolute bottom-4 right-4 flex items-center gap-3">
                  {activeFunction !== 'contract-review' && activeFunction !== 'complaint-report' && activeFunction !== 'payment-complaint' && (
                    <>
                      <Button variant="ghost" size="sm" className="text-gray-400 hover:text-gray-600 h-9 w-9 p-0">
                        <Paperclip className="w-5 h-5" />
                      </Button>
                      <Button variant="ghost" size="sm" className="text-gray-400 hover:text-gray-600 h-9 w-9 p-0">
                        <Mic className="w-5 h-5" />
                      </Button>
                    </>
                  )}
                  <Button 
                    size="sm" 
                    onClick={() => handleSendMessage()}
                    disabled={isSendDisabled}
                    className="bg-blue-600 hover:bg-blue-700 h-9 w-9 p-0 disabled:opacity-50"
                  >
                    <Send className="w-5 h-5" />
                  </Button>
                </div>
              </div>

              <div className="space-y-4">
                <div className="flex items-center justify-between">
                  <div className="flex items-center gap-4">
                    <Select value={activeModel} onValueChange={setActiveModel}>
                      <SelectTrigger className="w-auto border-gray-300 bg-white h-9 text-sm font-normal">
                        <div className="flex items-center gap-2">
                          <SelectValue />
                        </div>
                      </SelectTrigger>
                      <SelectContent>
                        {models.map((model) => (
                          <SelectItem key={model.id} value={model.id}>
                            {model.name}
                          </SelectItem>
                        ))}
                      </SelectContent>
                    </Select>

                    {(activeFunction === 'legal-assessment' || activeFunction === 'knowledge-qa') && (
                      <div className="flex items-center gap-3">
                    {workModes
                      .filter((mode) => !(activeFunction === 'knowledge-qa' && mode.id === 'web-search'))
                      .map((mode) => {
                        const Icon = mode.icon;
                        const isActive = activeModes.includes(mode.id);
                        return (
                          <Button
                            key={mode.id}
                              variant={isActive ? "default" : "outline"}
                              size="sm"
                              className={`gap-2 h-9 text-sm font-normal px-4 ${ 
                                isActive 
                                  ? 'bg-green-600 hover:bg-green-700 border-green-600'
                                  : 'border-gray-300 hover:bg-gray-50 bg-white'
                              }`}
                              onClick={() => toggleMode(mode.id)}
                            >
                              <Icon className="w-4 h-4" />
                              <span>{mode.name}</span>
                            </Button>
                          );
                      })}
                      </div>
                    )}
                  </div>

                  <div className="flex items-center gap-2">
                    <span className="text-sm text-gray-500">
                      {(activeFunction === 'complaint-report' || activeFunction === 'payment-complaint') && hasComplaintUploadInProgress
                        ? '文件上传中，稍候可发送'
                        : 'shift+enter换行'}
                    </span>
                  </div>
                </div>
              </div>
            </div>
          </div>
        </motion.div>
      )}
    </div>
  </div>
  );
}

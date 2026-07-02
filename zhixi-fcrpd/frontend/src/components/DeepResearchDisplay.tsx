import React, { useRef, useCallback } from 'react';
import { Card } from './ui/card';
import { ScrollArea } from './ui/scroll-area';
import { Badge } from './ui/badge';
import { Button } from './ui/button';
import { Textarea } from './ui/textarea';
import { Label } from './ui/label';
import { Progress } from './ui/progress';
import { cn } from './ui/utils';
import {
  Loader2,
  CheckCircle,
  XCircle,
  Clock,
  FileText,
  Download,
  ArrowLeft,
  Sparkles,
  Target,
  ListTodo,
  Flag,
  Send,
  AlertCircle,
} from 'lucide-react';
import ReactMarkdown from 'react-markdown';
import remarkGfm from 'remark-gfm';
import rehypeRaw from 'rehype-raw';

import type {
  DeepResearchPlan,
  DeepResearchTaskProgress,
  DeepResearchEvidenceItem,
  DeepResearchStageKey,
  ChatMessage,
  ProgressEvent,
} from '../stores/deepResearchStore';

type ResizeListeners = {
  mouseMove?: (event: MouseEvent) => void;
  mouseUp?: (event: MouseEvent) => void;
  touchMove?: (event: TouchEvent) => void;
  touchEnd?: (event: TouchEvent) => void;
};

const STAGE_META: Record<DeepResearchStageKey, {
  label: string;
  badgeClass: string;
  icon: React.ElementType;
}> = {
  idle: {
    label: '准备就绪',
    badgeClass: 'bg-slate-100 text-slate-600 border border-slate-200',
    icon: Clock,
  },
  planning: {
    label: '规划中',
    badgeClass: 'bg-blue-100 text-blue-700 border border-blue-200',
    icon: Loader2,
  },
  'awaiting-confirmation': {
    label: '待确认',
    badgeClass: 'bg-amber-100 text-amber-700 border border-amber-200',
    icon: AlertCircle,
  },
  executing: {
    label: '执行中',
    badgeClass: 'bg-emerald-100 text-emerald-700 border border-emerald-200',
    icon: Sparkles,
  },
  completed: {
    label: '已完成',
    badgeClass: 'bg-green-100 text-green-700 border border-green-200',
    icon: CheckCircle,
  },
};

const TASK_STATUS_META: Record<string, {
  label: string;
  badgeClass: string;
  icon: React.ElementType;
}> = {
  pending: {
    label: '待执行',
    badgeClass: 'bg-slate-100 text-slate-600 border border-slate-200',
    icon: Clock,
  },
  in_progress: {
    label: '执行中',
    badgeClass: 'bg-blue-100 text-blue-700 border border-blue-200',
    icon: Loader2,
  },
  completed: {
    label: '已完成',
    badgeClass: 'bg-green-100 text-green-700 border border-green-200',
    icon: CheckCircle,
  },
  failed: {
    label: '失败',
    badgeClass: 'bg-red-100 text-red-700 border border-red-200',
    icon: XCircle,
  },
};

interface DeepResearchDisplayProps {
  sessionId: string | null;
  stage: DeepResearchStageKey;
  plan: DeepResearchPlan | null;
  tasks: DeepResearchTaskProgress[];
  evidence: DeepResearchEvidenceItem[];
  reportPath: string | null;
  progressEvents: ProgressEvent[];
  onConfirmPlan: () => void;
  onSendMessage: (message: string) => void;
  onDownloadReport: () => void;
  onReturnToChat: () => void;
}

export const DeepResearchDisplay: React.FC<DeepResearchDisplayProps> = ({
  sessionId,
  stage,
  plan,
  tasks,
  evidence,
  reportPath,
  progressEvents,
  onConfirmPlan,
  onSendMessage,
  onDownloadReport,
  onReturnToChat,
}) => {
  const [userInput, setUserInput] = React.useState('');
  const containerRef = useRef<HTMLDivElement | null>(null);
  const resizeListenersRef = useRef<ResizeListeners | null>(null);
  const leftPaneWidthRef = useRef<number>(40);
  const resizeHandleRef = useRef<HTMLDivElement | null>(null);

  const handleSendMessage = useCallback(() => {
    const trimmed = userInput.trim();
    if (!trimmed) return;
    onSendMessage(trimmed);
    setUserInput('');
  }, [userInput, onSendMessage]);

  const stageMeta = STAGE_META[stage];
  const StageIcon = stageMeta.icon;

  // Calculate progress
  const completedTasks = tasks.filter(t => t.status === 'completed').length;
  const totalTasks = tasks.length || 1;
  const progressPercentage = Math.min(100, (completedTasks / totalTasks) * 100);

  // Resize handlers (similar to ContractReviewDisplay)
  const clampPaneWidth = useCallback((value: number) => Math.min(60, Math.max(30, value)), []);

  const setPaneWidth = useCallback((value: number) => {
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

  const cleanupResizeListeners = useCallback(() => {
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

  const updatePaneWidth = useCallback((clientX: number) => {
    const container = containerRef.current;
    if (!container) return;
    const rect = container.getBoundingClientRect();
    if (rect.width <= 0) return;
    const rawPercentage = ((clientX - rect.left) / rect.width) * 100;
    if (!Number.isFinite(rawPercentage)) return;
    setPaneWidth(rawPercentage);
  }, [setPaneWidth]);

  const handleMouseDown = useCallback((event: React.MouseEvent<HTMLDivElement>) => {
    event.preventDefault();
    cleanupResizeListeners();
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

  const handleResizeKeyDown = useCallback((event: React.KeyboardEvent<HTMLDivElement>) => {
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
      className="deep-research-container relative flex h-full w-full items-stretch overflow-visible"
    >
      {/* Left panel: Plan overview */}
      <div
        className="deep-research-left flex min-h-0 h-full w-full flex-col"
        style={{ flexBasis: 'var(--left-pane-width, 40%)', flexGrow: 0, flexShrink: 0 }}
      >
        <Card className="flex h-full min-h-0 flex-col overflow-hidden border-r-2 border-gray-200 bg-gray-50">
          {/* Header */}
          <div className="flex items-center justify-between border-b border-gray-200 bg-white px-6 py-4">
            <div>
              <h3 className="text-lg font-semibold text-gray-900">研究方案与进度</h3>
              <p className="text-xs text-gray-500 mt-1">方案详情与任务执行概况</p>
            </div>
            <div className="flex items-center gap-2">
              <span className={cn('inline-flex items-center gap-1.5 rounded-full px-3 py-1 text-xs font-medium', stageMeta.badgeClass)}>
                <StageIcon className={cn('h-3.5 w-3.5', stage === 'executing' ? 'animate-spin' : '')} />
                {stageMeta.label}
              </span>
            </div>
          </div>

          <ScrollArea className="flex-1">
            <div className="px-6 py-5 space-y-4">
              {/* Research objective */}
              {plan?.objective && (
                <Card className="border-blue-200 bg-blue-50/60 p-4">
                <div className="flex items-start gap-2 mb-2">
                  <Target className="h-4 w-4 text-blue-600 mt-0.5" />
                  <h4 className="text-sm font-semibold text-blue-900">研究目标</h4>
                </div>
                <p className="text-sm leading-6 text-blue-800">{plan.objective}</p>
              </Card>
            )}

            {/* Key questions */}
            {plan?.key_questions && plan.key_questions.length > 0 && (
              <Card className="border-slate-200 bg-white p-4">
                <div className="flex items-start gap-2 mb-3">
                  <ListTodo className="h-4 w-4 text-slate-600 mt-0.5" />
                  <h4 className="text-sm font-semibold text-slate-900">关键问题</h4>
                </div>
                <ul className="space-y-2">
                  {plan.key_questions.map((question, idx) => (
                    <li key={idx} className="flex gap-2 text-sm leading-5 text-slate-700">
                      <span className="mt-2 h-1.5 w-1.5 rounded-full bg-slate-400 flex-shrink-0" />
                      <span>{question}</span>
                    </li>
                  ))}
                </ul>
              </Card>
            )}

            {/* Planned tasks */}
            {plan?.planned_tasks && plan.planned_tasks.length > 0 && (
              <Card className="border-slate-200 bg-white p-4">
                <div className="flex items-start gap-2 mb-3">
                  <ListTodo className="h-4 w-4 text-slate-600 mt-0.5" />
                  <h4 className="text-sm font-semibold text-slate-900">任务拆解</h4>
                </div>
                <div className="space-y-2">
                  {plan.planned_tasks.map((task, idx) => (
                    <div key={task.id || idx} className="rounded-lg border border-slate-200 bg-slate-50 px-3 py-2">
                      <p className="text-sm font-medium text-slate-800">{task.title}</p>
                      {task.goal && <p className="mt-1 text-xs text-slate-600">{task.goal}</p>}
                    </div>
                  ))}
                </div>
              </Card>
            )}

            {/* Milestones */}
            {plan?.milestones && plan.milestones.length > 0 && (
              <Card className="border-slate-200 bg-white p-4">
                <div className="flex items-start gap-2 mb-3">
                  <Flag className="h-4 w-4 text-slate-600 mt-0.5" />
                  <h4 className="text-sm font-semibold text-slate-900">里程碑</h4>
                </div>
                <ul className="space-y-2">
                  {plan.milestones.map((milestone, idx) => (
                    <li key={milestone.id || idx} className="text-sm leading-5 text-slate-700">
                      {milestone.name || milestone.title || `里程碑 ${idx + 1}`}
                      {milestone.description && <span className="text-slate-500">: {milestone.description}</span>}
                    </li>
                  ))}
                </ul>
              </Card>
            )}

            {/* Progress summary */}
            {tasks.length > 0 && (
              <Card className="border-slate-200 bg-white p-4">
                <div className="flex items-center justify-between text-xs mb-2">
                  <span className="font-medium text-gray-700">执行进度</span>
                  <span className="font-semibold text-gray-900">
                    {completedTasks} / {totalTasks} 已完成
                    <span className="ml-1 text-gray-500">({progressPercentage.toFixed(0)}%)</span>
                  </span>
                </div>
                <Progress value={progressPercentage} className="h-2" />
                {evidence.length > 0 && (
                  <p className="text-xs text-gray-500 mt-2">已收集 {evidence.length} 条证据</p>
                )}
              </Card>
            )}

            </div>
          </ScrollArea>
        </Card>
      </div>

      {/* Resize handle */}
      <div
        ref={resizeHandleRef}
        className="group flex h-full items-center justify-center px-3 cursor-col-resize select-none focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-blue-400"
        role="separator"
        aria-orientation="vertical"
        aria-label="调整左右面板宽度"
        aria-valuemin={30}
        aria-valuemax={60}
        aria-valuenow={Math.round(leftPaneWidthRef.current)}
        tabIndex={0}
        onMouseDown={handleMouseDown}
        onKeyDown={handleResizeKeyDown}
      >
        <div className="h-12 w-1 rounded-full bg-gray-300 transition-colors group-hover:bg-gray-400 group-focus-within:bg-gray-400" />
      </div>

      {/* Right panel: Task execution + Evidence + Report */}
      <div
        className="deep-research-right flex min-h-0 h-full w-full flex-col pr-6 md:pr-8 lg:pr-10"
        style={{ flexBasis: 'calc(100% - var(--left-pane-width, 40%))', flexGrow: 1, flexShrink: 1 }}
      >
        <Card className="flex h-full min-h-0 flex-col overflow-hidden bg-white">
          {/* Header */}
          <div className="flex-shrink-0 border-b border-gray-200 bg-white px-6 py-4">
            <div className="flex items-center justify-between">
              <div>
                <h3 className="text-lg font-semibold text-gray-900">执行详情与产出</h3>
                <p className="text-xs text-gray-500 mt-1">任务进度、证据池与最终报告</p>
              </div>
              <div className="flex items-center gap-2">
                <Button
                  size="sm"
                  variant="outline"
                  onClick={onReturnToChat}
                  className="flex items-center gap-1"
                >
                  <ArrowLeft className="h-3.5 w-3.5" />
                  返回聊天
                </Button>
                {reportPath && (
                  <Button
                    size="sm"
                    onClick={onDownloadReport}
                    className="flex items-center gap-1"
                  >
                    <Download className="h-3.5 w-3.5" />
                    下载报告
                  </Button>
                )}
              </div>
            </div>
          </div>

          <ScrollArea className="flex-1 min-h-0">
            <div className="px-6 py-5 space-y-5">
              {/* Plan confirmation (awaiting-confirmation stage) */}
              {stage === 'awaiting-confirmation' && plan && (
              <Card className="border-blue-200 bg-blue-50/60 p-5">
                <h4 className="text-base font-semibold text-blue-900 mb-3">研究方案</h4>
                <p className="text-sm text-blue-700 mb-4">如有修改意见，请在下方输入框中提出，系统会更新方案。没有意见可直接开始执行。</p>

                <div className="space-y-4">
                  {/* 研究目标 */}
                  {plan.objective && (
                    <div>
                      <h5 className="text-sm font-semibold text-gray-900 mb-2">研究目标</h5>
                      <p className="text-sm text-gray-700">{plan.objective}</p>
                    </div>
                  )}

                  {/* 关键问题 */}
                  {plan.key_questions && plan.key_questions.length > 0 && (
                    <div>
                      <h5 className="text-sm font-semibold text-gray-900 mb-2">关键问题</h5>
                      <ul className="list-disc list-inside space-y-1">
                        {plan.key_questions.map((q, i) => (
                          <li key={i} className="text-sm text-gray-700">{q}</li>
                        ))}
                      </ul>
                    </div>
                  )}

                  {/* 任务列表 */}
                  {plan.planned_tasks && plan.planned_tasks.length > 0 && (
                    <div>
                      <h5 className="text-sm font-semibold text-gray-900 mb-2">计划任务</h5>
                      <div className="space-y-2">
                        {plan.planned_tasks.map((task, i) => (
                          <div key={i} className="pl-4 border-l-2 border-blue-300">
                            <p className="text-sm font-medium text-gray-900">{task.title}</p>
                            {task.goal && <p className="text-xs text-gray-600 mt-1">{task.goal}</p>}
                          </div>
                        ))}
                      </div>
                    </div>
                  )}

                  {/* 开始执行按钮 */}
                  <div className="pt-2">
                    <Button
                      size="sm"
                      onClick={onConfirmPlan}
                      className="w-full"
                    >
                      开始执行任务
                    </Button>
                  </div>
                </div>
              </Card>
            )}

            {/* Task execution */}
            {tasks.length > 0 && (
              <div className="space-y-4">
                <h4 className="text-base font-semibold text-gray-900">任务执行状态</h4>
                {tasks.map((task) => {
                  const statusMeta = TASK_STATUS_META[task.status] || TASK_STATUS_META.pending;
                  const StatusIcon = statusMeta.icon;

                  return (
                    <Card key={task.task_id} className="border-slate-200 bg-white p-4">
                      <div className="flex items-center justify-between mb-3">
                        <h5 className="text-sm font-semibold text-gray-900">{task.title}</h5>
                        <span className={cn('inline-flex items-center gap-1 rounded-full px-2.5 py-1 text-xs font-medium', statusMeta.badgeClass)}>
                          <StatusIcon className={cn('h-3 w-3', task.status === 'in_progress' ? 'animate-spin' : '')} />
                          {statusMeta.label}
                        </span>
                      </div>

                      {task.summary && (
                        <div className="prose prose-sm max-w-none text-slate-700 mb-3 break-words overflow-wrap-anywhere">
                          <ReactMarkdown
                            remarkPlugins={[remarkGfm]}
                            rehypePlugins={[rehypeRaw]}
                            components={{
                              p: ({node, ...props}) => <p className="mb-3 last:mb-0 leading-relaxed" {...props} />,
                              h1: ({node, ...props}) => <h1 className="text-lg font-bold mb-2 mt-4 first:mt-0" {...props} />,
                              h2: ({node, ...props}) => <h2 className="text-base font-bold mb-2 mt-3 first:mt-0" {...props} />,
                              h3: ({node, ...props}) => <h3 className="text-sm font-semibold mb-2 mt-3 first:mt-0" {...props} />,
                              ul: ({node, ...props}) => <ul className="list-disc list-inside mb-3 space-y-1" {...props} />,
                              ol: ({node, ...props}) => <ol className="list-decimal list-inside mb-3 space-y-1" {...props} />,
                              li: ({node, ...props}) => <li className="leading-relaxed" {...props} />,
                              strong: ({node, ...props}) => <strong className="font-semibold text-slate-900" {...props} />,
                              em: ({node, ...props}) => <em className="italic" {...props} />,
                              code: ({node, inline, ...props}: any) =>
                                inline
                                  ? <code className="bg-slate-100 text-slate-800 px-1 py-0.5 rounded text-xs" {...props} />
                                  : <code className="block bg-slate-100 text-slate-800 p-2 rounded text-xs overflow-x-auto" {...props} />,
                              blockquote: ({node, ...props}) => <blockquote className="border-l-4 border-slate-300 pl-4 italic text-slate-600 my-3" {...props} />,
                            }}
                          >
                            {task.summary}
                          </ReactMarkdown>
                        </div>
                      )}

                      {task.evidence && task.evidence.length > 0 && (
                        <div className="mt-3 rounded-lg border border-slate-200 bg-slate-50 p-3">
                          <p className="text-xs font-medium text-slate-600 mb-2">关联证据 ({task.evidence.length})</p>
                          <div className="space-y-1.5">
                            {task.evidence.slice(0, 3).map((ev) => (
                              <div key={ev.evidence_id} className="text-xs text-slate-600">
                                • {ev.source_display || ev.source || '未知来源'}
                              </div>
                            ))}
                            {task.evidence.length > 3 && (
                              <p className="text-xs text-slate-500">还有 {task.evidence.length - 3} 条证据...</p>
                            )}
                          </div>
                        </div>
                      )}

                      {task.error && (
                        <div className="mt-3 rounded-lg border border-red-200 bg-red-50 px-3 py-2">
                          <p className="text-xs text-red-700">{task.error}</p>
                        </div>
                      )}
                    </Card>
                  );
                })}
              </div>
            )}

            {/* Evidence pool */}
            {evidence.length > 0 && (
              <div className="space-y-3">
                <h4 className="text-base font-semibold text-gray-900">证据池 ({evidence.length})</h4>
                <Card className="border-slate-200 bg-slate-50 p-4">
                  <div className="space-y-3 max-h-[300px] overflow-y-auto">
                    {evidence.map((ev) => (
                      <div key={ev.evidence_id} className="rounded-lg border border-slate-200 bg-white p-3">
                        <div className="flex items-start justify-between mb-2">
                          <p className="text-sm font-medium text-slate-900">{ev.source_display || ev.source || '未知来源'}</p>
                          {ev.source_type && (
                            <Badge variant="outline" className="text-xs">{ev.source_type}</Badge>
                          )}
                        </div>
                        {ev.snippet && (
                          <p className="text-xs text-slate-600 leading-5 break-words whitespace-pre-wrap">{ev.snippet}</p>
                        )}
                        {ev.source_url && (
                          <a
                            href={ev.source_url}
                            target="_blank"
                            rel="noopener noreferrer"
                            className="text-xs text-blue-600 hover:underline mt-1 inline-block"
                          >
                            查看来源 →
                          </a>
                        )}
                      </div>
                    ))}
                  </div>
                </Card>
              </div>
            )}

            {/* Final report */}
            {reportPath && (
              <Card className="border-green-200 bg-green-50/60 p-5">
                <div className="flex items-start gap-3">
                  <FileText className="h-5 w-5 text-green-600 mt-0.5" />
                  <div className="flex-1">
                    <h4 className="text-base font-semibold text-green-900 mb-2">研究报告已生成</h4>
                    <p className="text-sm text-green-700 mb-3">报告已保存，可点击下载按钮获取完整内容。</p>
                    <Button
                      size="sm"
                      onClick={onDownloadReport}
                      className="flex items-center gap-1"
                    >
                      <Download className="h-3.5 w-3.5" />
                      下载报告
                    </Button>
                  </div>
                </div>
              </Card>
            )}

            {/* Empty state */}
            {tasks.length === 0 && stage !== 'awaiting-confirmation' && (
              <div className="rounded-xl border border-dashed border-gray-200 bg-gray-50 p-8 text-center">
                <Sparkles className="h-8 w-8 text-gray-400 mx-auto mb-3" />
                <p className="text-sm text-gray-500">等待任务执行...</p>
              </div>
            )}
            </div>
          </ScrollArea>

          {/* Chat input area - only show during awaiting-confirmation stage */}
          {stage === 'awaiting-confirmation' && (
            <div className="flex-shrink-0 border-t border-gray-200 p-4">
              <div className="space-y-3">
                <Label className="text-sm font-medium text-gray-700">
                  对方案有修改意见？在此输入
                </Label>
                <div className="flex gap-2">
                  <Textarea
                    value={userInput}
                    onChange={(e) => setUserInput(e.target.value)}
                    onKeyDown={(e) => {
                      if (e.key === 'Enter' && !e.shiftKey) {
                        e.preventDefault();
                        handleSendMessage();
                      }
                    }}
                    placeholder="例如：请增加关于XX的调研任务..."
                    rows={2}
                    className="flex-1 resize-none text-sm"
                  />
                  <Button
                    size="sm"
                    onClick={handleSendMessage}
                    disabled={!userInput.trim()}
                    className="self-end"
                  >
                    <Send className="h-4 w-4" />
                  </Button>
                </div>
              </div>
            </div>
          )}
        </Card>
      </div>
    </div>
  );
};

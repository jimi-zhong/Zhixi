// frontend/src/pages/DeepResearchWorkspacePage.tsx
import React, { useEffect, useState, useCallback } from 'react';
import { useParams, useNavigate } from 'react-router-dom';
import { DeepResearchDisplay } from '../components/DeepResearchDisplay';
import { Alert, AlertDescription } from '../components/ui/alert';
import { Loader2, AlertCircle } from 'lucide-react';
import { apiClient } from '../lib/api';
import {
  useDeepResearchStore,
  useStage,
  usePlan,
  usePlanDraft,
  useTasks,
  useEvidence,
  useReportPath,
  useMessages,
  useProgressEvents,
} from '../stores/deepResearchStore';

export const DeepResearchWorkspacePage: React.FC = () => {
  const { sessionId } = useParams<{ sessionId: string }>();
  const navigate = useNavigate();

  // Zustand store state
  const stage = useStage();
  const plan = usePlan();
  const tasks = useTasks();
  const evidence = useEvidence();
  const reportPath = useReportPath();
  const progressEvents = useProgressEvents();

  // Zustand store actions
  const bootstrapSession = useDeepResearchStore((state) => state.bootstrapSession);
  const setStage = useDeepResearchStore((state) => state.setStage);
  const handleSSEEvent = useDeepResearchStore((state) => state.handleSSEEvent);
  const addProgressEvent = useDeepResearchStore((state) => state.addProgressEvent);
  const setError = useDeepResearchStore((state) => state.setError);
  const isLoading = useDeepResearchStore((state) => state.isLoading);
  const error = useDeepResearchStore((state) => state.error);

  // Bootstrap session on mount
  useEffect(() => {
    if (!sessionId) {
      navigate('/chat/deep-research');
      return;
    }

    // If no plan data, bootstrap from backend
    if (!plan) {
      bootstrapSession(sessionId);
    }
  }, [sessionId, plan, bootstrapSession, navigate]);

  // Auto-execute when navigating from chat page with awaiting-confirmation stage
  useEffect(() => {
    if (stage === 'awaiting-confirmation' && plan && sessionId) {
      // Small delay to ensure UI is ready
      const timer = setTimeout(() => {
        handleConfirmPlan();
      }, 100);
      return () => clearTimeout(timer);
    }
  }, []); // Only run once on mount

  // Handle beforeunload to warn about unsaved changes
  useEffect(() => {
    const hasUnsavedWork = stage === 'executing' && tasks.some(t => t.status === 'in_progress');

    const handleBeforeUnload = (e: BeforeUnloadEvent) => {
      if (hasUnsavedWork) {
        e.preventDefault();
        e.returnValue = '';
      }
    };

    window.addEventListener('beforeunload', handleBeforeUnload);
    return () => window.removeEventListener('beforeunload', handleBeforeUnload);
  }, [stage, tasks]);

  // Handler: Confirm plan and start execution
  const handleConfirmPlan = useCallback(async () => {
    if (!sessionId || !plan) {
      setError('会话 ID 或方案无效');
      return;
    }

    // Set executing state
    setStage('executing');
    addProgressEvent('用户已确认方案，开始执行任务...');

    // Call backend to execute plan
    try {
      await apiClient.streamChatMessage(
        {
          module_name: '深度研究',
          user_query: plan.objective || '执行深度研究',
          chat_history: [],
          session_id: sessionId,
          deep_research_enabled: true,
          deep_research_stage: 'execute',
          deep_research_plan: JSON.stringify(plan),
          active_model_id: 'qwen-max',
          web_search_enabled: true,
          reranking_enabled: true,
          long_context_enabled: false,
        },
        (event: string, data: string) => {
          handleSSEEvent(event, data);
        },
        () => {
          console.log('Deep research execution completed');
        },
        (error: any) => {
          console.error('Deep research execution failed:', error);
          setError(`执行失败: ${error.message || '未知错误'}`);
        }
      );
    } catch (error) {
      console.error('Failed to start execution:', error);
      setError(error instanceof Error ? error.message : '启动执行失败');
    }
  }, [sessionId, plan, setStage, setError, handleSSEEvent, addProgressEvent]);

  // Handler: Send message to modify plan
  const handleSendMessage = useCallback(async (message: string) => {
    if (!sessionId || !plan) {
      setError('会话 ID 或方案无效');
      return;
    }

    addProgressEvent(`用户反馈: ${message}`);
    setStage('planning');

    try {
      await apiClient.streamChatMessage(
        {
          module_name: '深度研究',
          user_query: message,
          chat_history: [
            { role: 'assistant', content: `当前研究方案：\n${JSON.stringify(plan, null, 2)}` },
            { role: 'user', content: message },
          ],
          session_id: sessionId,
          deep_research_enabled: true,
          deep_research_stage: 'plan',
          active_model_id: 'qwen-max',
          web_search_enabled: false,
          reranking_enabled: false,
          long_context_enabled: false,
        },
        (event: string, data: string) => {
          handleSSEEvent(event, data);
        },
        () => {
          console.log('Plan update completed');
        },
        (error: any) => {
          console.error('Plan update failed:', error);
          setError(`更新方案失败: ${error.message || '未知错误'}`);
        }
      );
    } catch (error) {
      console.error('Failed to update plan:', error);
      setError(error instanceof Error ? error.message : '更新方案失败');
    }
  }, [sessionId, plan, setStage, setError, handleSSEEvent, addProgressEvent]);

  // Handler: Download report
  const handleDownloadReport = useCallback(() => {
    if (reportPath) {
      window.open(reportPath, '_blank');
    }
  }, [reportPath]);

  // Handler: Return to chat
  const handleReturnToChat = useCallback(() => {
    navigate('/chat/deep-research', {
      state: { sessionId },
      replace: false,
    });
  }, [navigate, sessionId]);

  // Loading state
  if (isLoading) {
    return (
      <div className="flex h-screen items-center justify-center">
        <div className="flex flex-col items-center gap-3">
          <Loader2 className="h-8 w-8 animate-spin text-blue-600" />
          <p className="text-sm text-gray-600">正在加载研究会话...</p>
        </div>
      </div>
    );
  }

  // Error state
  if (error) {
    return (
      <div className="flex h-screen items-center justify-center p-6">
        <Alert variant="destructive" className="max-w-md">
          <AlertCircle className="h-4 w-4" />
          <AlertDescription>{error}</AlertDescription>
        </Alert>
      </div>
    );
  }

  // No data state
  if (!plan && stage !== 'idle') {
    return (
      <div className="flex h-screen items-center justify-center p-6">
        <Alert className="max-w-md">
          <AlertCircle className="h-4 w-4" />
          <AlertDescription>
            会话数据不完整，请返回聊天页重新发起研究。
          </AlertDescription>
        </Alert>
      </div>
    );
  }

  return (
    <div className="flex h-screen flex-col overflow-hidden">
      {/* Main content */}
      <div className="flex-1 overflow-hidden">
        <DeepResearchDisplay
          sessionId={sessionId || null}
          stage={stage}
          plan={plan}
          tasks={tasks}
          evidence={evidence}
          reportPath={reportPath}
          progressEvents={progressEvents}
          onConfirmPlan={handleConfirmPlan}
          onSendMessage={handleSendMessage}
          onDownloadReport={handleDownloadReport}
          onReturnToChat={handleReturnToChat}
        />
      </div>
    </div>
  );
};

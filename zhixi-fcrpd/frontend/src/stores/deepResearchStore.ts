// frontend/src/stores/deepResearchStore.ts
import { create } from 'zustand';
import { persist } from 'zustand/middleware';
import { apiClient } from '../lib/api';

// Types for deep research
export interface DeepResearchEvidenceItem {
  evidence_id: string;
  task_id: string;
  source?: string;
  source_display?: string;
  source_type?: string;
  source_url?: string | null;
  snippet?: string | null;
  metadata?: Record<string, any>;
}

export interface DeepResearchTaskProgress {
  task_id: string;
  title: string;
  status: 'pending' | 'in_progress' | 'completed' | 'failed';
  summary?: string;
  evidence: DeepResearchEvidenceItem[];
  stats?: Record<string, any>;
  error?: string;
}

export interface DeepResearchPlan {
  objective?: string;
  key_questions?: string[];
  planned_tasks?: Array<{
    id: string;
    title: string;
    goal?: string;
    subtasks?: string[];
  }>;
  milestones?: Array<{
    id: string;
    name?: string;
    title?: string;
    description?: string;
  }>;
  constraints?: string[];
  expected_outputs?: string[];
}

export type DeepResearchStageKey = 'idle' | 'planning' | 'awaiting-confirmation' | 'executing' | 'completed';

export interface ProgressEvent {
  timestamp: number;
  message: string;
}

export interface ChatMessage {
  id: string;
  type: 'user' | 'assistant' | 'error';
  content: string;
  timestamp: number;
}

// Store State
interface DeepResearchState {
  // Session data
  sessionId: string | null;

  // Research stage
  stage: DeepResearchStageKey;

  // Research plan
  plan: DeepResearchPlan | null;
  planDraft: string;
  planError: string | null;

  // Task execution
  tasks: DeepResearchTaskProgress[];
  evidence: DeepResearchEvidenceItem[];

  // Report
  reportPath: string | null;
  reportContent: string | null;

  // Chat history
  messages: ChatMessage[];

  // Progress tracking
  progressEvents: ProgressEvent[];

  // UI state
  isLoading: boolean;
  error: string | null;

  // Metadata
  meta: Record<string, any> | null;
}

// Store Actions
interface DeepResearchActions {
  // Session management
  initSession: (sessionId: string) => void;
  clearSession: () => void;
  bootstrapSession: (sessionId: string) => Promise<void>;

  // Event handlers
  handleSSEEvent: (event: string, data: string) => void;

  // Stage management
  setStage: (stage: DeepResearchStageKey) => void;

  // Plan management
  setPlan: (plan: DeepResearchPlan) => void;
  setPlanDraft: (draft: string) => void;
  setPlanError: (error: string | null) => void;

  // Task management
  addTask: (task: DeepResearchTaskProgress) => void;
  updateTask: (taskId: string, updates: Partial<DeepResearchTaskProgress>) => void;
  setTasks: (tasks: DeepResearchTaskProgress[]) => void;

  // Evidence management
  addEvidence: (evidence: DeepResearchEvidenceItem) => void;
  setEvidence: (evidence: DeepResearchEvidenceItem[]) => void;

  // Report management
  setReportPath: (path: string) => void;
  setReportContent: (content: string) => void;

  // Message management
  addMessage: (message: Omit<ChatMessage, 'id' | 'timestamp'>) => void;
  setMessages: (messages: ChatMessage[]) => void;

  // Progress tracking
  addProgressEvent: (message: string) => void;

  // State updates
  setError: (error: string | null) => void;
  setMeta: (meta: Record<string, any>) => void;
}

type DeepResearchStore = DeepResearchState & DeepResearchActions;

// Initial state
const initialState: DeepResearchState = {
  sessionId: null,
  stage: 'idle',
  plan: null,
  planDraft: '',
  planError: null,
  tasks: [],
  evidence: [],
  reportPath: null,
  reportContent: null,
  messages: [],
  progressEvents: [],
  isLoading: false,
  error: null,
  meta: null,
};

export const useDeepResearchStore = create<DeepResearchStore>()(
  persist(
    (set, get) => ({
      ...initialState,

      // Session management
      initSession: (sessionId: string) => {
        set({
          ...initialState,
          sessionId,
        });
      },

      clearSession: () => {
        set(initialState);
      },

      bootstrapSession: async (sessionId: string) => {
        set({ isLoading: true, error: null });
        try {
          // TODO: 实现后端 API 调用获取会话数据
          // const data = await apiClient.getDeepResearchSession(sessionId);

          // 模拟数据结构 - 实际使用时需要从后端获取
          console.log('Bootstrapping deep research session:', sessionId);

          set({
            sessionId,
            isLoading: false,
          });
        } catch (error) {
          console.error('Failed to bootstrap session:', error);
          set({
            error: error instanceof Error ? error.message : 'Failed to load session',
            isLoading: false
          });
        }
      },

      // SSE event handler
      handleSSEEvent: (event: string, data: string) => {
        switch (event) {
          case 'plan_draft':
          case 'deep_research_plan': {
            try {
              const payload = JSON.parse(data);
              if (payload.plan) {
                set({
                  plan: payload.plan,
                  planDraft: JSON.stringify(payload.plan, null, 2),
                  stage: 'awaiting-confirmation'
                });
                get().addProgressEvent('研究方案已生成');
              }
            } catch (error) {
              console.error('Failed to parse plan event:', error);
            }
            break;
          }

          case 'deep_research_stage': {
            try {
              const stage = data as DeepResearchStageKey;
              set({ stage });
              get().addProgressEvent(`阶段切换：${stage}`);
            } catch (error) {
              console.error('Failed to parse deep_research_stage:', error);
            }
            break;
          }

          case 'task_update': {
            try {
              const taskData = JSON.parse(data);
              // Backend sends task data directly, not wrapped in {task: ...}
              const task: DeepResearchTaskProgress = {
                task_id: taskData.task_id,
                title: taskData.title,
                status: taskData.status || 'in_progress',
                summary: taskData.summary,
                evidence: taskData.evidence || [],
                stats: taskData.stats,
                error: taskData.error,
              };
              get().addTask(task);
              get().addProgressEvent(`任务更新：${task.title}`);
            } catch (error) {
              console.error('Failed to parse task_update:', error);
            }
            break;
          }

          case 'deep_research_task': {
            try {
              const taskData = JSON.parse(data);
              if (taskData.task) {
                get().addTask(taskData.task);
                get().addProgressEvent(`任务更新：${taskData.task.title}`);
              }
            } catch (error) {
              console.error('Failed to parse deep_research_task:', error);
            }
            break;
          }

          case 'deep_research_evidence': {
            try {
              const evidenceData = JSON.parse(data);
              if (evidenceData.evidence) {
                get().addEvidence(evidenceData.evidence);
                get().addProgressEvent('新增证据');
              }
            } catch (error) {
              console.error('Failed to parse deep_research_evidence:', error);
            }
            break;
          }

          case 'deep_research_report': {
            try {
              const reportData = JSON.parse(data);
              if (reportData.path) {
                set({ reportPath: reportData.path });
                get().addProgressEvent('报告已生成');
              }
              if (reportData.content) {
                set({ reportContent: reportData.content });
              }
            } catch (error) {
              console.error('Failed to parse deep_research_report:', error);
            }
            break;
          }

          case 'progress': {
            get().addProgressEvent(data);
            break;
          }

          case 'done': {
            try {
              const meta = data ? JSON.parse(data) : null;
              if (meta) {
                set({ meta });
                // Extract report path from meta if available
                if (meta.report_path) {
                  set({ reportPath: meta.report_path });
                }
              }
              set({ stage: 'completed' });
              get().addProgressEvent('研究完成');
            } catch (error) {
              console.error('Failed to parse done event:', error);
            }
            break;
          }

          case 'error': {
            set({ error: data });
            break;
          }

          default:
            break;
        }
      },

      // Stage management
      setStage: (stage: DeepResearchStageKey) => {
        set({ stage });
      },

      // Plan management
      setPlan: (plan: DeepResearchPlan) => {
        set({ plan });
      },

      setPlanDraft: (draft: string) => {
        set({ planDraft: draft });
      },

      setPlanError: (error: string | null) => {
        set({ planError: error });
      },

      // Task management
      addTask: (task: DeepResearchTaskProgress) => {
        set((state) => {
          const existingIndex = state.tasks.findIndex(t => t.task_id === task.task_id);
          if (existingIndex >= 0) {
            const updatedTasks = [...state.tasks];
            updatedTasks[existingIndex] = task;
            return { tasks: updatedTasks };
          }
          return { tasks: [...state.tasks, task] };
        });
      },

      updateTask: (taskId: string, updates: Partial<DeepResearchTaskProgress>) => {
        set((state) => ({
          tasks: state.tasks.map(task =>
            task.task_id === taskId ? { ...task, ...updates } : task
          ),
        }));
      },

      setTasks: (tasks: DeepResearchTaskProgress[]) => {
        set({ tasks });
      },

      // Evidence management
      addEvidence: (evidence: DeepResearchEvidenceItem) => {
        set((state) => ({
          evidence: [...state.evidence, evidence],
        }));
      },

      setEvidence: (evidence: DeepResearchEvidenceItem[]) => {
        set({ evidence });
      },

      // Report management
      setReportPath: (path: string) => {
        set({ reportPath: path });
      },

      setReportContent: (content: string) => {
        set({ reportContent: content });
      },

      // Message management
      addMessage: (message: Omit<ChatMessage, 'id' | 'timestamp'>) => {
        set((state) => ({
          messages: [
            ...state.messages,
            {
              ...message,
              id: `msg-${Date.now()}-${Math.random()}`,
              timestamp: Date.now(),
            },
          ],
        }));
      },

      setMessages: (messages: ChatMessage[]) => {
        set({ messages });
      },

      // Progress tracking
      addProgressEvent: (message: string) => {
        set((state) => ({
          progressEvents: [
            ...state.progressEvents,
            { timestamp: Date.now(), message },
          ],
        }));
      },

      // State updates
      setError: (error: string | null) => {
        set({ error });
      },

      setMeta: (meta: Record<string, any>) => {
        set({ meta });
      },
    }),
    {
      name: 'deep-research-session',
      partialize: (state) => ({
        sessionId: state.sessionId,
        plan: state.plan,
        planDraft: state.planDraft,
      }),
    }
  )
);

// Selector hooks for optimized re-renders
export const useSessionId = () => useDeepResearchStore((state) => state.sessionId);
export const useStage = () => useDeepResearchStore((state) => state.stage);
export const usePlan = () => useDeepResearchStore((state) => state.plan);
export const usePlanDraft = () => useDeepResearchStore((state) => state.planDraft);
export const useTasks = () => useDeepResearchStore((state) => state.tasks);
export const useEvidence = () => useDeepResearchStore((state) => state.evidence);
export const useReportPath = () => useDeepResearchStore((state) => state.reportPath);
export const useReportContent = () => useDeepResearchStore((state) => state.reportContent);
export const useMessages = () => useDeepResearchStore((state) => state.messages);
export const useProgressEvents = () => useDeepResearchStore((state) => state.progressEvents);
export const useMeta = () => useDeepResearchStore((state) => state.meta);

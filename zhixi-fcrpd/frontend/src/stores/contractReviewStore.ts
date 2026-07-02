// frontend/src/stores/contractReviewStore.ts
import { create } from 'zustand';
import { persist } from 'zustand/middleware';
import { apiClient } from '../lib/api';

// Types - imported from ChatInterface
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
  filename: string;
  sections: ContractSectionOutline[];
}

export interface RiskAnalysisSuggestion {
  original_text_snippet?: string;
  issue_description?: string;
  risk_level?: string;
  suggested_revision?: string;
  reason_for_suggestion?: string;
  source_block_id?: string;
}

export interface RiskAnalysisRecord {
  analysis_id: string;
  risk_id: string;
  risk_title: string;
  risk_order: number;
  risk_source: string;
  analysis_summary?: string;
  recommendation?: string;
  suggestions: RiskAnalysisSuggestion[];
  context_sections?: ContractSectionOutline[];
  guidance_sources?: Array<{ title: string; page?: string; snippet?: string }>;
}

export type RiskDecision = 'pending' | 'accepted' | 'ignored';

export interface ProgressEvent {
  timestamp: number;
  message: string;
}

// Store State
interface ContractReviewState {
  // Session data
  sessionId: string | null;
  filename: string | null;

  // Contract outline
  contractOutline: ContractOutlinePayload | null;

  // Risk analyses
  riskAnalyses: RiskAnalysisRecord[];

  // User decisions and notes
  riskDecisions: Record<string, RiskDecision>;
  riskNotes: Record<string, string>;

  // Progress tracking
  progressEvents: ProgressEvent[];

  // UI state
  isAwaitingFeedback: boolean;
  isAwaitingDecisions: boolean;
  isLoading: boolean;
  error: string | null;

  // Metadata
  reviewMeta: Record<string, any> | null;
}

// Store Actions
interface ContractReviewActions {
  // Session management
  initSession: (sessionId: string, filename?: string) => void;
  clearSession: () => void;
  bootstrapSession: (sessionId: string) => Promise<void>;

  // Event handlers
  handleSSEEvent: (event: string, data: string) => void;

  // Risk management
  updateRiskDecision: (riskId: string, decision: RiskDecision) => void;
  updateRiskNote: (riskId: string, note: string) => void;

  // Progress tracking
  addProgressEvent: (message: string) => void;

  // State updates
  setContractOutline: (outline: ContractOutlinePayload) => void;
  addRiskAnalysis: (analysis: RiskAnalysisRecord) => void;
  setAwaitingFeedback: (awaiting: boolean) => void;
  setAwaitingDecisions: (awaiting: boolean) => void;
  setError: (error: string | null) => void;
  setReviewMeta: (meta: Record<string, any>) => void;
}

type ContractReviewStore = ContractReviewState & ContractReviewActions;

// Initial state
const initialState: ContractReviewState = {
  sessionId: null,
  filename: null,
  contractOutline: null,
  riskAnalyses: [],
  riskDecisions: {},
  riskNotes: {},
  progressEvents: [],
  isAwaitingFeedback: false,
  isAwaitingDecisions: false,
  isLoading: false,
  error: null,
  reviewMeta: null,
};

export const useContractReviewStore = create<ContractReviewStore>()(
  persist(
    (set, get) => ({
      ...initialState,

      // Session management
      initSession: (sessionId: string, filename?: string) => {
        set({
          sessionId,
          filename: filename || null,
          contractOutline: null,
          riskAnalyses: [],
          riskDecisions: {},
          riskNotes: {},
          progressEvents: [],
          isAwaitingFeedback: false,
          isAwaitingDecisions: false,
          error: null,
          reviewMeta: null,
        });
      },

      clearSession: () => {
        set(initialState);
      },

      bootstrapSession: async (sessionId: string) => {
        set({ isLoading: true, error: null });
        try {
          const data = await apiClient.getContractReviewSession(sessionId);

          if (data && data.artifact) {
            const artifact = data.artifact;
            const contractSections =
              (Array.isArray(artifact.contract_sections) && artifact.contract_sections.length > 0
                ? artifact.contract_sections
                : artifact.sections) || [];

            set({
              sessionId: data.session_id,
              filename: data.artifact.filename || null,
              contractOutline: contractSections.length > 0
                ? {
                    session_id: data.session_id,
                    filename: data.artifact.filename || '',
                    sections: contractSections,
                  }
                : null,
              riskAnalyses: data.artifact.analysis_history || [],
              riskDecisions: data.artifact.risk_decisions || {},
              riskNotes: data.notes || {},
              reviewMeta: data.artifact.summary_meta_payload || null,
              isLoading: false,
            });
          } else {
            throw new Error('Invalid session data');
          }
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
          case 'contract_outline': {
            try {
              const payload = JSON.parse(data) as ContractOutlinePayload;
              set({ contractOutline: payload });
              get().addProgressEvent('合同大纲已加载');
            } catch (error) {
              console.error('Failed to parse contract_outline:', error);
            }
            break;
          }

          case 'risk_analysis': {
            try {
              const payload = JSON.parse(data);
              if (payload.analysis) {
                get().addRiskAnalysis(payload.analysis);
                get().addProgressEvent(`分析完成：${payload.analysis.risk_title}`);
              }
            } catch (error) {
              console.error('Failed to parse risk_analysis:', error);
            }
            break;
          }

          case 'await_feedback': {
            set({ isAwaitingFeedback: true });
            get().addProgressEvent('等待用户确认风险点...');
            break;
          }

          case 'await_decisions': {
            set({ isAwaitingDecisions: true });
            get().addProgressEvent('等待用户决策...');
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
                set({ reviewMeta: meta });
              }
              get().addProgressEvent('审核完成');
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
            // Handle other events (like 'assistant') if needed
            break;
        }
      },

      // Risk management
      updateRiskDecision: (riskId: string, decision: RiskDecision) => {
        set((state) => ({
          riskDecisions: {
            ...state.riskDecisions,
            [riskId]: decision,
          },
        }));
      },

      updateRiskNote: (riskId: string, note: string) => {
        set((state) => ({
          riskNotes: {
            ...state.riskNotes,
            [riskId]: note,
          },
        }));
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
      setContractOutline: (outline: ContractOutlinePayload) => {
        set({ contractOutline: outline });
      },

      addRiskAnalysis: (analysis: RiskAnalysisRecord) => {
        set((state) => ({
          riskAnalyses: [...state.riskAnalyses, analysis],
        }));
      },

      setAwaitingFeedback: (awaiting: boolean) => {
        set({ isAwaitingFeedback: awaiting });
      },

      setAwaitingDecisions: (awaiting: boolean) => {
        set({ isAwaitingDecisions: awaiting });
      },

      setError: (error: string | null) => {
        set({ error });
      },

      setReviewMeta: (meta: Record<string, any>) => {
        set({ reviewMeta: meta });
      },
    }),
    {
      name: 'contract-review-session',
      partialize: (state) => ({
        sessionId: state.sessionId,
        filename: state.filename,
        riskDecisions: state.riskDecisions,
        riskNotes: state.riskNotes,
      }),
    }
  )
);

// Selector hooks for optimized re-renders
export const useSessionId = () => useContractReviewStore((state) => state.sessionId);
export const useContractOutline = () => useContractReviewStore((state) => state.contractOutline);
export const useRiskAnalyses = () => useContractReviewStore((state) => state.riskAnalyses);
export const useRiskDecisions = () => useContractReviewStore((state) => state.riskDecisions);
export const useRiskNotes = () => useContractReviewStore((state) => state.riskNotes);
export const useProgressEvents = () => useContractReviewStore((state) => state.progressEvents);
export const useIsAwaitingDecisions = () => useContractReviewStore((state) => state.isAwaitingDecisions);
export const useReviewMeta = () => useContractReviewStore((state) => state.reviewMeta);

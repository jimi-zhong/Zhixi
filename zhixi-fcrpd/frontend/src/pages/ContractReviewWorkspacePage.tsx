// frontend/src/pages/ContractReviewWorkspacePage.tsx
import React, { useEffect, useRef, useState, useCallback } from 'react';
import { useParams, useNavigate } from 'react-router-dom';
import { ContractReviewDisplay } from '../components/ContractReviewDisplay';
import { ReviewProgressBar } from '../components/contract-review/ReviewProgressBar';
import { ReviewActionBar } from '../components/contract-review/ReviewActionBar';
import { Alert, AlertDescription } from '../components/ui/alert';
import { Loader2, AlertCircle } from 'lucide-react';
import {
  useContractReviewStore,
  useContractOutline,
  useRiskAnalyses,
  useRiskDecisions,
  useRiskNotes,
  useProgressEvents,
  useIsAwaitingDecisions,
  useReviewMeta,
  type RiskDecision,
} from '../stores/contractReviewStore';
import { apiClient } from '../lib/api';

export const ContractReviewWorkspacePage: React.FC = () => {
  const { sessionId } = useParams<{ sessionId: string }>();
  const navigate = useNavigate();

  // Zustand store state
  const contractOutline = useContractOutline();
  const riskAnalyses = useRiskAnalyses();
  const riskDecisions = useRiskDecisions();
  const riskNotes = useRiskNotes();
  const progressEvents = useProgressEvents();
  const isAwaitingDecisions = useIsAwaitingDecisions();
  const reviewMeta = useReviewMeta();

  // Zustand store actions
  const bootstrapSession = useContractReviewStore((state) => state.bootstrapSession);
  const updateRiskDecision = useContractReviewStore((state) => state.updateRiskDecision);
  const updateRiskNote = useContractReviewStore((state) => state.updateRiskNote);
  const isLoading = useContractReviewStore((state) => state.isLoading);
  const error = useContractReviewStore((state) => state.error);

  // Local UI state
  const [expandedRiskCards, setExpandedRiskCards] = useState<Record<string, boolean>>({});
  const [expandedFinalSuggestions, setExpandedFinalSuggestions] = useState<
    Record<string, boolean>
  >({});
  const [activeRiskId, setActiveRiskId] = useState<string | null>(null);
  const [activeClauseId, setActiveClauseId] = useState<string | null>(null);
  const [highlightedSectionHashes, setHighlightedSectionHashes] = useState<string[]>([]);
  const [isSavingNotes, setIsSavingNotes] = useState(false);
  const [notesMessage, setNotesMessage] = useState<string | null>(null);
  const [isSubmittingDecisions, setIsSubmittingDecisions] = useState(false);
  const [decisionError, setDecisionError] = useState<string | null>(null);

  // Refs for contract sections
  const contractSectionRefs = useRef<Map<string, HTMLDivElement>>(new Map());
  const contractScrollViewportRef = useRef<HTMLDivElement | null>(null);

  // Bootstrap session on mount
  useEffect(() => {
    if (!sessionId) {
      navigate('/chat/contract-review');
      return;
    }

    // If no contract outline, bootstrap from backend
    if (!contractOutline) {
      bootstrapSession(sessionId);
    }
  }, [sessionId, contractOutline, bootstrapSession, navigate]);

  // Handle beforeunload to warn about unsaved changes
  useEffect(() => {
    const hasUnsavedChanges = isAwaitingDecisions && riskAnalyses.length > 0;

    const handleBeforeUnload = (e: BeforeUnloadEvent) => {
      if (hasUnsavedChanges) {
        e.preventDefault();
        e.returnValue = '';
      }
    };

    window.addEventListener('beforeunload', handleBeforeUnload);
    return () => window.removeEventListener('beforeunload', handleBeforeUnload);
  }, [isAwaitingDecisions, riskAnalyses]);

  // Handler: Focus contract sections
  const handleFocusContractSections = useCallback(
    (analysis: any) => {
      const contextSections = Array.isArray(analysis.context_sections)
        ? analysis.context_sections
        : [];

      const prioritised = contextSections
        .map((section: any, originalIndex: number) => ({ section, originalIndex }))
        .sort((a, b) => ((b.section?.span_quality ?? 0) - (a.section?.span_quality ?? 0)));

      const selectedSections = (prioritised.length > 0 ? prioritised : contextSections.map((section: any, originalIndex: number) => ({ section, originalIndex })))
        .filter((entry, index) => {
          if (index === 0) return true;
          const quality = entry.section?.span_quality ?? 0;
          return quality >= 0.6;
        })
        .slice(0, 2)
        .sort((a, b) => a.originalIndex - b.originalIndex)
        .map((entry) => entry.section)
        .filter(Boolean);

      const targetSections = selectedSections.length > 0 ? selectedSections : contextSections;
      const clauseIds = targetSections
        .map((section: any) => section?.content_hash || `${section?.index}`)
        .filter((id: string | undefined): id is string => Boolean(id));

      setHighlightedSectionHashes([]);
      setActiveRiskId(null);
      setActiveClauseId(null);

      setTimeout(() => {
        setHighlightedSectionHashes(clauseIds);
        setActiveRiskId(analysis.risk_id);
        setActiveClauseId(clauseIds[0] || null);

        if (clauseIds[0] && contractSectionRefs.current.has(clauseIds[0])) {
          contractSectionRefs.current.get(clauseIds[0])?.scrollIntoView({ behavior: 'smooth', block: 'center' });
        }
      }, 50);
    },
    []
  );

  // Handler: Toggle risk card
  const handleToggleRiskCard = useCallback((riskId: string) => {
    setExpandedRiskCards((prev) => ({ ...prev, [riskId]: !prev[riskId] }));
  }, []);

  // Handler: Toggle final suggestion
  const handleToggleFinalSuggestion = useCallback((key: string) => {
    setExpandedFinalSuggestions((prev) => ({ ...prev, [key]: !prev[key] }));
  }, []);

  // Handler: Clear highlights
  const handleClearHighlights = useCallback(() => {
    setHighlightedSectionHashes([]);
    setActiveClauseId(null);
  }, []);

  // Handler: Save notes
  const handleSaveNotes = useCallback(async () => {
    if (!sessionId) return;

    setIsSavingNotes(true);
    setNotesMessage(null);

    try {
      await apiClient.saveContractReviewNotes({
        session_id: sessionId,
        notes: riskNotes,
      });
      setNotesMessage('批注已保存');
      setTimeout(() => setNotesMessage(null), 3000);
    } catch (error) {
      console.error('保存批注失败:', error);
      setNotesMessage('保存失败，请重试');
    } finally {
      setIsSavingNotes(false);
    }
  }, [sessionId, riskNotes]);

  // Handler: Submit decisions
  const handleSubmitDecisions = useCallback(async () => {
    if (!sessionId) return;

    setIsSubmittingDecisions(true);
    setDecisionError(null);

    try {
      const decisionsPayload = riskAnalyses.map((analysis) => ({
        risk_id: analysis.risk_id,
        decision: riskDecisions[analysis.risk_id] || 'pending',
        note: riskNotes[analysis.risk_id] || undefined,
      }));

      await apiClient.submitContractReviewDecisions({
        session_id: sessionId,
        risk_decisions: decisionsPayload,
      });

      // Success - navigate back to chat
      navigate('/chat/contract-review', {
        state: { sessionId },
        replace: true,
      });
    } catch (error) {
      console.error('提交决策失败:', error);
      setDecisionError(error instanceof Error ? error.message : '提交失败，请重试');
    } finally {
      setIsSubmittingDecisions(false);
    }
  }, [sessionId, riskAnalyses, riskDecisions, riskNotes, navigate]);

  // Handler: Risk note change
  const handleRiskNoteChange = useCallback(
    (riskId: string, value: string) => {
      updateRiskNote(riskId, value);
    },
    [updateRiskNote]
  );

  // Check if all decisions are resolved
  const allDecisionsResolved =
    riskAnalyses.length > 0 &&
    riskAnalyses.every((item) => {
      const decision = riskDecisions[item.risk_id];
      return decision && decision !== 'pending';
    });

  // Get active risk analysis
  const activeRiskAnalysis = activeRiskId
    ? riskAnalyses.find((a) => a.risk_id === activeRiskId)
    : null;

  const activeRiskNote = activeRiskId ? riskNotes[activeRiskId] || '' : '';

  // Download URL from review meta
  const downloadUrl = reviewMeta?.word_download_url || null;

  // Loading state
  if (isLoading) {
    return (
      <div className="flex h-screen items-center justify-center">
        <div className="flex flex-col items-center gap-3">
          <Loader2 className="h-8 w-8 animate-spin text-blue-600" />
          <p className="text-sm text-gray-600">正在加载审核会话...</p>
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
  if (!contractOutline) {
    return (
      <div className="flex h-screen items-center justify-center p-6">
        <Alert className="max-w-md">
          <AlertCircle className="h-4 w-4" />
          <AlertDescription>
            会话数据不完整，请返回聊天页重新发起审核。
          </AlertDescription>
        </Alert>
      </div>
    );
  }

  const sortedRiskAnalyses = [...riskAnalyses].sort(
    (a, b) => a.risk_order - b.risk_order
  );

  return (
    <div className="flex h-screen flex-col overflow-hidden">
      {/* Progress bar */}
      <ReviewProgressBar
        progressEvents={progressEvents}
        currentStage={isAwaitingDecisions ? 'completed' : 'processing'}
      />

      {/* Main content */}
      <div className="flex-1 overflow-hidden">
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
          confirmedRiskItems={[]}
          onFocusContractSections={handleFocusContractSections}
          onToggleRiskCard={handleToggleRiskCard}
          onToggleFinalSuggestion={handleToggleFinalSuggestion}
          onUpdateRiskDecision={updateRiskDecision}
          onClearHighlights={handleClearHighlights}
          onSaveNotes={handleSaveNotes}
          onSubmitDecisions={handleSubmitDecisions}
          onRiskNoteChange={handleRiskNoteChange}
        />
      </div>

      {/* Action bar */}
      <ReviewActionBar
        sessionId={sessionId || null}
        canSubmit={allDecisionsResolved && !isSubmittingDecisions}
        isSubmitting={isSubmittingDecisions}
        downloadUrl={downloadUrl}
        onSubmitDecisions={isAwaitingDecisions ? handleSubmitDecisions : undefined}
      />
    </div>
  );
};

// frontend/src/components/AppLayout.tsx
import React, { useState, useEffect, useCallback } from 'react';
import { Outlet, useLocation, useNavigate } from 'react-router-dom';
import { Sidebar } from './Sidebar';
import { ErrorBoundary } from './ErrorBoundary';
import { apiClient, ConversationSummary } from '../lib/api';

interface AppLayoutProps {
  activeFunction: string;
  setActiveFunction: (fn: string) => void;
  activeModuleName: string;
}

export const AppLayout: React.FC<AppLayoutProps> = ({
  activeFunction,
  setActiveFunction,
  activeModuleName,
}) => {
  const [conversations, setConversations] = useState<ConversationSummary[]>([]);
  const [activeConversationId, setActiveConversationId] = useState<number | null>(null);
  const [isSidebarCollapsed, setIsSidebarCollapsed] = useState(false);
  const [pendingSessionId, setPendingSessionId] = useState<string | null>(null);
  const location = useLocation();
  const navigate = useNavigate();

  const refreshConversations = useCallback(
    async (moduleName: string) => {
      try {
        const list = await apiClient.listConversations(moduleName);
        setConversations(list);
        if (activeConversationId && !list.some((item) => item.id === activeConversationId)) {
          setActiveConversationId(null);
        }
      } catch (error) {
        console.error('加载对话列表失败:', error);
      }
    },
    [activeConversationId]
  );

  useEffect(() => {
    setActiveConversationId(null);
    setConversations([]);
    refreshConversations(activeModuleName);
  }, [activeModuleName, refreshConversations]);

  useEffect(() => {
    const state = (location.state as { sessionId?: string } | null) || null;
    if (state?.sessionId) {
      setPendingSessionId(state.sessionId);
      navigate(location.pathname, { replace: true });
    }
  }, [location, navigate]);

  useEffect(() => {
    if (!pendingSessionId || conversations.length === 0) {
      return;
    }
    const match = conversations.find((item) => item.session_id === pendingSessionId);
    if (match) {
      setActiveConversationId(match.id);
      setPendingSessionId(null);
    }
  }, [pendingSessionId, conversations]);

  const handleSelectConversation = useCallback(
    async (conversationId: number) => {
      setActiveConversationId(conversationId);
    },
    []
  );

  const handleCreateConversation = useCallback(async () => {
    try {
      const created = await apiClient.createConversation({
        title: '新建对话',
        module_name: activeModuleName,
      });
      setActiveConversationId(created.id);
      await refreshConversations(activeModuleName);
    } catch (error) {
      console.error('创建对话失败:', error);
    }
  }, [activeModuleName, refreshConversations]);

  return (
    <div className="h-screen flex bg-white text-foreground overflow-hidden">
      <Sidebar
        activeFunction={activeFunction}
        setActiveFunction={setActiveFunction}
        conversations={conversations}
        activeConversationId={activeConversationId}
        onSelectConversation={handleSelectConversation}
        onCreateConversation={handleCreateConversation}
        collapsed={isSidebarCollapsed}
        onToggle={() => setIsSidebarCollapsed((prev) => !prev)}
      />
      <div className="flex-1 flex flex-col overflow-hidden">
        <ErrorBoundary
          fallback={<div className="p-6 text-red-700">页面渲染出现错误，请刷新重试。</div>}
        >
          <Outlet
            context={{
              activeConversationId,
              refreshConversations,
              setActiveConversationId,
            }}
          />
        </ErrorBoundary>
      </div>
    </div>
  );
};

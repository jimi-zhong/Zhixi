// frontend/src/pages/ChatPage.tsx
import React, { useState, useCallback, useEffect } from 'react';
import { Navigate, useOutletContext, useParams } from 'react-router-dom';
import { ChatInterface } from '../components/ChatInterface';
import { apiClient, ConversationDetail } from '../lib/api';

interface ChatPageOutletContext {
  activeConversationId: number | null;
  refreshConversations: (moduleName: string) => Promise<void>;
  setActiveConversationId: (id: number | null) => void;
}

const functionNames: Record<string, string> = {
  'knowledge-qa': '知识库问答',
  'complaint-report': '举报报告生成',
  'payment-complaint': '支付处投诉报告生成',
};

export const ChatPage: React.FC = () => {
  const { moduleName } = useParams<{ moduleName: string }>();
  const { activeConversationId, refreshConversations, setActiveConversationId } =
    useOutletContext<ChatPageOutletContext>();

  const [activeModel, setActiveModel] = useState('qwen3');
  const [activeModes, setActiveModes] = useState<string[]>([]);
  const [activeConversation, setActiveConversation] = useState<ConversationDetail | null>(null);

  const isModuleSupported = !moduleName || Boolean(functionNames[moduleName]);
  const activeFunction = moduleName && functionNames[moduleName] ? moduleName : 'knowledge-qa';
  const activeModuleName = functionNames[activeFunction] || '知识库问答';

  if (!isModuleSupported && moduleName) {
    return <Navigate to="/chat/knowledge-qa" replace />;
  }

  useEffect(() => {
    const loadConversation = async () => {
      if (!activeConversationId) {
        setActiveConversation(null);
        return;
      }

      try {
        const detail = await apiClient.getConversation(activeConversationId, activeModuleName);
        setActiveConversation(detail);
      } catch (error) {
        console.error('获取对话详情失败:', error);
        setActiveConversation(null);
      }
    };

    loadConversation();
  }, [activeConversationId, activeModuleName]);

  return (
    <ChatInterface
      key={activeFunction}
      activeModel={activeModel}
      setActiveModel={setActiveModel}
      activeModes={activeModes}
      setActiveModes={setActiveModes}
      activeFunction={activeFunction}
      activeConversation={activeConversation}
      setActiveConversation={setActiveConversation}
      refreshConversations={refreshConversations}
      setActiveConversationId={setActiveConversationId}
    />
  );
};

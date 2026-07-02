// src/App.tsx - 路由改造版

import React, { useState, useEffect } from 'react';
import { BrowserRouter, Routes, Route, Navigate, useLocation } from 'react-router-dom';
import { AppLayout } from './components/AppLayout';
import { ChatPage } from './pages/ChatPage';

const functionNames: Record<string, string> = {
  'knowledge-qa': '知识库问答',
  'complaint-report': '举报报告生成',
  'payment-complaint': '支付处投诉报告生成',
};

// 内部路由包装器，用于同步 activeFunction 和 URL
function AppRoutes() {
  const location = useLocation();
  const [activeFunction, setActiveFunction] = useState('knowledge-qa');
  const activeModuleName = functionNames[activeFunction] || '知识库问答';

  // 从 URL 同步 activeFunction
  useEffect(() => {
    const match = location.pathname.match(/^\/chat\/([^/]+)/);
    if (match) {
      const moduleName = match[1];
      if (functionNames[moduleName]) {
        setActiveFunction(moduleName);
      }
    }
  }, [location.pathname]);

  return (
    <>
      <Routes>
        {/* 默认重定向 */}
        <Route path="/" element={<Navigate to="/chat/knowledge-qa" replace />} />

        {/* 主聊天路由 */}
        <Route
          path="/chat"
          element={
            <AppLayout
              activeFunction={activeFunction}
              setActiveFunction={setActiveFunction}
              activeModuleName={activeModuleName}
            />
          }
        >
          <Route index element={<Navigate to="knowledge-qa" replace />} />
          <Route path=":moduleName" element={<ChatPage />} />
        </Route>

        {/* 404 处理 */}
        <Route path="*" element={<Navigate to="/chat/knowledge-qa" replace />} />
      </Routes>
    </>
  );
}

export default function App() {
  return (
    <BrowserRouter>
      <AppRoutes />
    </BrowserRouter>
  );
}

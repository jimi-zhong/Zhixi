// src/lib/api.ts
// 通过 Vite 环境变量读取后端 API 基础地址
const API_BASE_URL = (() => {
  const value = (import.meta as any).env?.VITE_API_BASE_URL;
  if (!value) {
    throw new Error('Missing VITE_API_BASE_URL. Please configure it via your .env file.');
  }
  return value;
})();

function getAccessToken(): string | null {
  try {
    return sessionStorage.getItem('access_token');
  } catch (err) {
    console.warn('Unable to access sessionStorage for auth token:', err);
    return null;
  }
}

function withAuthHeaders(init?: HeadersInit): Headers {
  const headers = new Headers(init || {});
  const token = getAccessToken();
  if (token && !headers.has('Authorization')) {
    headers.set('Authorization', `Bearer ${token}`);
  }
  return headers;
}

async function apiFetch<T>(path: string, options: RequestInit = {}): Promise<T> {
  const headers = withAuthHeaders(options.headers);
  if (!(options.body instanceof FormData) && !headers.has('Content-Type')) {
    headers.set('Content-Type', 'application/json');
  }
  const res = await fetch(`${API_BASE_URL}${path}`, { ...options, headers });
  if (res.status === 204) {
    return undefined as T;
  }
  if (!res.ok) {
    const errorText = await res.text();
    throw new Error(errorText || `HTTP ${res.status}`);
  }
  return res.json() as Promise<T>;
}

export interface ConversationMessage {
  id: number;
  role: string;
  content: string;
  created_at: string;
}

export interface ConversationSummary {
  id: number;
  title: string;
  session_id: string;
  module_name: string;
  created_at: string;
  updated_at: string;
}

export interface ConversationDetail extends ConversationSummary {
  messages: ConversationMessage[];
}

async function streamChatMessage(
  payload: any,
  onEvent: (event: string, data: string) => void,
  onComplete?: () => void,
  onError?: (error: any) => void
) {
  try {
    const headers = withAuthHeaders({
      'Content-Type': 'application/json',
      'Accept': 'text/event-stream, text/plain;q=0.9, */*;q=0.8',
    });
    const response = await fetch(`${API_BASE_URL}/api/v1/chat`, {
      method: 'POST',
      headers,
      body: JSON.stringify(payload),
      cache: 'no-cache',
      keepalive: true,
    });

    if (!response.ok) throw new Error(`HTTP ${response.status}`);
    if (!response.body) throw new Error('响应体为空，无法读取流。');

    const contentType = (response.headers.get('content-type') || '').toLowerCase();
    const isSSE = contentType.includes('text/event-stream');

    const reader = response.body.getReader();
    const decoder = new TextDecoder();
    let buffer = '';

    while (true) {
      const { value, done } = await reader.read();
      if (done) break;

      const chunkText = decoder.decode(value, { stream: true });

      if (isSSE) {
        // 解析 SSE 帧 (兼容 \n\n 与 \r\n\r\n)
        buffer += chunkText;
        const frames = buffer.split(/\r?\n\r?\n/);
        buffer = frames.pop() || '';

        for (const raw of frames) {
          const frame = raw;
          if (!frame || frame.startsWith(':')) continue;
          let eventName = 'assistant';
          const dataLines: string[] = [];
          for (const line of frame.split(/\r?\n/)) {
            if (line.startsWith('event:')) {
              eventName = line.replace(/^event:\s?/, '').trim() || 'assistant';
            } else if (line.startsWith('data:')) {
              dataLines.push(line.replace(/^data:\s?/, ''));
            }
          }
          const data = dataLines.join('\n');
          
          // 处理心跳事件 - 保持连接活跃但不执行UI更新
          if (eventName === 'heartbeat') {
            // 心跳事件，仅用于保持SSE连接活跃
            // 可以添加调试日志
            // console.debug('[SSE Heartbeat]', data || 'keep-alive');
            continue;
          }
          
          if (eventName === 'done') {
            onEvent?.('done', data);
            onComplete?.();
            return;
          }
          onEvent?.(eventName, data);
        }
      } else {
        // 非 SSE：直接输出文本块
        onEvent?.('assistant', chunkText);
      }
    }

    onComplete?.();
  } catch (err) {
    console.error('Stream connection failed:', err);
    onError?.(err);
  }
}

// postChatRequest, uploadFile, getApiBaseUrl 函数保持不变
async function postChatRequest(payload: any) {
  return apiFetch('/api/v1/chat', {
    method: 'POST',
    body: JSON.stringify(payload),
  });
}

async function uploadFile(file: File) {
  const fd = new FormData();
  fd.append('file', file);
  return apiFetch('/api/v1/upload', { method: 'POST', body: fd });
}

function getApiBaseUrl() { return API_BASE_URL; }

// 以下合同审核相关接口已移除，仅保留占位实现防止旧代码调用时报错
async function triggerWordGeneration(_payload: any, _endpoint = '/api/v1/contract-review/generate-word') {
  throw new Error('合同审核模块已下线');
}

async function submitContractReviewFeedback(_payload: any) {
  throw new Error('合同审核模块已下线');
}

async function saveContractReviewNotes(_payload: any) {
  throw new Error('合同审核模块已下线');
}

async function submitContractReviewDecisions(_payload: any) {
  throw new Error('合同审核模块已下线');
}

async function getContractReviewSession(_sessionId: string) {
  throw new Error('合同审核模块已下线');
}

async function listConversations(moduleName: string) {
  const query = encodeURIComponent(moduleName);
  return apiFetch<ConversationSummary[]>(`/api/conversations?module=${query}`);
}

async function getConversation(id: number, moduleName?: string) {
  const query = moduleName ? `?module=${encodeURIComponent(moduleName)}` : '';
  return apiFetch<ConversationDetail>(`/api/conversations/${id}${query}`);
}

async function createConversation(payload: { title?: string; session_id?: string; module_name: string }) {
  return apiFetch<ConversationDetail>('/api/conversations', {
    method: 'POST',
    body: JSON.stringify(payload),
  });
}

async function appendConversationMessage(conversationId: number, payload: { role: string; content: string }) {
  return apiFetch<ConversationMessage>(`/api/conversations/${conversationId}/messages`, {
    method: 'POST',
    body: JSON.stringify(payload),
  });
}

export const apiClient = {
  streamChatMessage,
  postChatRequest,
  uploadFile,
  getApiBaseUrl,
  listConversations,
  getConversation,
  createConversation,
  appendConversationMessage,
  triggerWordGeneration,
  submitContractReviewFeedback,
  saveContractReviewNotes,
  submitContractReviewDecisions,
  getContractReviewSession,
};
export type UploadResponse = { file_path: string; filename: string; size?: number };
export type { ConversationSummary, ConversationDetail, ConversationMessage };

import React from 'react';
import { useNavigate } from 'react-router-dom';
import { Button } from './ui/button';
import { ScrollArea } from './ui/scroll-area';
import {
  BookOpen,
  Edit,
  Menu,
  ChevronLeft,
  Megaphone,
  CreditCard,
} from 'lucide-react';
import zhixiLogo from 'figma:asset/d3e1fb9c61ac91e24eb33d0a38cc3741b18f91cb.png';
import { ConversationSummary } from '../lib/api';

interface SidebarProps {
  activeFunction: string;
  setActiveFunction: (func: string) => void;
  conversations: ConversationSummary[];
  activeConversationId: number | null;
  onSelectConversation: (conversationId: number) => void;
  onCreateConversation: () => void;
  collapsed: boolean;
  onToggle: () => void;
}

const legalFunctions = [
  { id: 'knowledge-qa', name: '知识库问答', icon: BookOpen, color: 'text-orange-600' },
  { id: 'complaint-report', name: '举报报告生成', icon: Megaphone, color: 'text-blue-600' },
  { id: 'payment-complaint', name: '支付处投诉报告生成', icon: CreditCard, color: 'text-purple-600' },
];

export function Sidebar({
  activeFunction,
  setActiveFunction,
  conversations,
  activeConversationId,
  onSelectConversation,
  onCreateConversation,
  collapsed,
  onToggle,
}: SidebarProps) {
  const navigate = useNavigate();

  const parseTimestamp = (value: string): Date | null => {
    const raw = value?.trim();
    if (!raw) return null;

    // 后端时间使用 UTC 存储但未包含时区信息，这里补齐为 UTC 再解析
    let normalized = raw.replace(' ', 'T');
    const hasTimezone = /[zZ]|[+\-]\d{2}:?\d{2}$/.test(normalized);
    if (!hasTimezone && !normalized.endsWith('Z')) {
      normalized = `${normalized}Z`;
    }

    const parsed = new Date(normalized);
    if (!Number.isNaN(parsed.getTime())) {
      return parsed;
    }

    const fallback = new Date(raw);
    return Number.isNaN(fallback.getTime()) ? null : fallback;
  };

  const formatRelativeTime = (isoString: string) => {
    const updated = parseTimestamp(isoString);
    if (!updated) return '';
    const now = new Date();
    const diff = Math.max(0, now.getTime() - updated.getTime());
    const minute = 60 * 1000;
    const hour = 60 * minute;
    const day = 24 * hour;
    if (diff < minute) return '刚刚';
    if (diff < hour) return `${Math.floor(diff / minute)} 分钟前`;
    if (diff < day) return `${Math.floor(diff / hour)} 小时前`;
    const week = 7 * day;
    if (diff < week) return `${Math.floor(diff / day)} 天前`;
    const month = 30 * day;
    if (diff < month) return `${Math.floor(diff / week)} 周前`;
    const year = 365 * day;
    if (diff < year) return `${Math.floor(diff / month)} 个月前`;
    return `${Math.floor(diff / year)} 年前`;
  };

  return (
    <div
      className={
        `h-full bg-gray-50 flex flex-col transition-all duration-300 ${
          collapsed ? 'w-12' : 'w-72'
        }`
      }
    >
      {/* Header */}
      <div className="flex items-center gap-3 px-3 py-4">
        <Button
          variant="ghost"
          size="icon"
          onClick={onToggle}
          className="shrink-0"
        >
          {collapsed ? <Menu className="w-5 h-5" /> : <ChevronLeft className="w-5 h-5" />}
        </Button>
        {!collapsed && (
          <div className="flex items-center gap-3">
            <img src={zhixiLogo} alt="止息" className="w-8 h-8" />
            <span className="font-medium text-gray-900 text-lg">止息</span>
          </div>
        )}
      </div>

      {/* New conversation */}
      <div className={`flex-shrink-0 ${collapsed ? 'px-1 py-3' : 'px-6 py-4'}`}>
        <Button
          variant="ghost"
          className={`w-full gap-3 h-auto py-3 text-gray-700 hover:bg-gray-100 font-normal ${
            collapsed ? 'justify-center px-0' : 'justify-start px-3'
          }`}
          onClick={onCreateConversation}
        >
          <Edit className="w-5 h-5" />
          {!collapsed && <span>发起新对话</span>}
        </Button>
      </div>

      {/* Function switcher */}
      <div className={`${collapsed ? 'px-1' : 'px-6'} mb-4 flex-shrink-0 transition-all duration-300 ease-in-out`}>
        <div className="space-y-2">
          {legalFunctions.map((func) => {
            const Icon = func.icon;
            const isActive = activeFunction === func.id;
            return (
              <Button
                key={func.id}
                variant="ghost"
                className={`w-full h-auto font-normal gap-3 py-3 ${
                  collapsed ? 'justify-center px-0' : 'justify-start px-3'
                } ${isActive ? 'bg-blue-100 text-blue-700 hover:bg-blue-100' : 'text-gray-700 hover:bg-gray-100'}`}
                onClick={() => {
                  setActiveFunction(func.id);
                  navigate(`/chat/${func.id}`);
                }}
              >
                <Icon className={`w-5 h-5 ${isActive ? 'text-blue-600' : func.color}`} />
                {!collapsed && <span>{func.name}</span>}
              </Button>
            );
          })}
        </div>
      </div>

      {/* Conversations */}
      <div className={`flex-1 flex flex-col min-h-0 transition-all duration-300 ease-in-out ${collapsed ? 'px-0 opacity-0 pointer-events-none scale-95 overflow-hidden' : 'px-6 opacity-100 scale-100'}`}
        style={{ visibility: collapsed ? 'hidden' : 'visible' }}
      >
        <h3 className="text-sm font-medium mb-4 text-gray-500 flex-shrink-0">最近对话</h3>
        <ScrollArea className="flex-1 -mr-2 h-0 overflow-auto">
          <div className="space-y-2 pr-4">
            {conversations.length === 0 && (
              <div className="text-xs text-gray-400 px-2">暂无历史对话</div>
            )}
            {conversations.map((conversation) => (
              <Button
                key={conversation.id}
                variant={conversation.id === activeConversationId ? 'secondary' : 'ghost'}
                className={`w-full justify-start px-3 py-2 h-auto font-normal ${
                  conversation.id === activeConversationId
                    ? 'bg-blue-100 text-blue-700 hover:bg-blue-100'
                    : 'text-gray-700 hover:bg-gray-100'
                }`}
                onClick={() => onSelectConversation(conversation.id)}
              >
                <div className="flex-1 text-left min-w-0">
                  <div className="truncate text-sm">{conversation.title || '未命名对话'}</div>
                  <div className="text-xs text-gray-500">{formatRelativeTime(conversation.updated_at)}</div>
                </div>
              </Button>
            ))}
          </div>
        </ScrollArea>
      </div>

    </div>
  );
}

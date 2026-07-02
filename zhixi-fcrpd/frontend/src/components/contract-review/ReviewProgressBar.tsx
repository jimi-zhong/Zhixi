// frontend/src/components/contract-review/ReviewProgressBar.tsx
import React from 'react';
import { Badge } from '../ui/badge';
import { CheckCircle, Clock, AlertCircle } from 'lucide-react';
import type { ProgressEvent } from '../../stores/contractReviewStore';

interface ReviewProgressBarProps {
  progressEvents: ProgressEvent[];
  currentStage?: string;
}

const stageIcons: Record<string, React.ElementType> = {
  completed: CheckCircle,
  processing: Clock,
  error: AlertCircle,
};

export const ReviewProgressBar: React.FC<ReviewProgressBarProps> = ({
  progressEvents,
  currentStage = 'processing',
}) => {
  // 获取最近的几个进度事件
  const recentEvents = progressEvents.slice(-5);
  const Icon = stageIcons[currentStage] || Clock;

  if (progressEvents.length === 0) {
    return null;
  }

  return (
    <div className="border-b border-gray-200 bg-gradient-to-r from-blue-50 to-indigo-50 px-6 py-3">
      <div className="flex items-center justify-between">
        <div className="flex items-center gap-3">
          <Icon
            className={`h-5 w-5 ${
              currentStage === 'completed'
                ? 'text-emerald-600'
                : currentStage === 'error'
                ? 'text-red-600'
                : 'text-blue-600 animate-pulse'
            }`}
          />
          <div className="flex flex-col">
            <span className="text-sm font-semibold text-gray-900">
              {recentEvents.length > 0
                ? recentEvents[recentEvents.length - 1].message
                : '准备中...'}
            </span>
            <span className="text-xs text-gray-500">
              已处理 {progressEvents.length} 个步骤
            </span>
          </div>
        </div>

        <div className="flex items-center gap-2">
          {recentEvents.slice(0, -1).map((event, idx) => (
            <Badge
              key={event.timestamp}
              variant="outline"
              className="text-xs text-gray-600 bg-white/70"
            >
              {event.message.length > 20
                ? `${event.message.slice(0, 20)}...`
                : event.message}
            </Badge>
          ))}
        </div>
      </div>
    </div>
  );
};

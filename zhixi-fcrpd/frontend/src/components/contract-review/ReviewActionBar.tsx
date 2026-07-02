// frontend/src/components/contract-review/ReviewActionBar.tsx
import React from 'react';
import { useNavigate } from 'react-router-dom';
import { Button } from '../ui/button';
import { Download, ArrowLeft, FileCheck, Loader2 } from 'lucide-react';

interface ReviewActionBarProps {
  sessionId: string | null;
  canSubmit: boolean;
  isSubmitting: boolean;
  downloadUrl?: string | null;
  onSubmitDecisions?: () => void;
  onExportWord?: () => void;
}

export const ReviewActionBar: React.FC<ReviewActionBarProps> = ({
  sessionId,
  canSubmit,
  isSubmitting,
  downloadUrl,
  onSubmitDecisions,
  onExportWord,
}) => {
  const navigate = useNavigate();

  const handleBackToChat = () => {
    navigate('/chat/contract-review', {
      state: sessionId ? { sessionId } : undefined,
    });
  };

  return (
    <div className="border-t border-gray-200 bg-white px-6 py-4">
      <div className="flex items-center justify-between">
        <Button
          variant="outline"
          onClick={handleBackToChat}
          className="gap-2"
        >
          <ArrowLeft className="h-4 w-4" />
          返回主界面
        </Button>

        <div className="flex items-center gap-3">
          {downloadUrl && (
            <Button
              variant="outline"
              onClick={() => window.open(downloadUrl, '_blank')}
              className="gap-2"
            >
              <Download className="h-4 w-4" />
              下载批注文档
            </Button>
          )}

          {onExportWord && (
            <Button
              variant="outline"
              onClick={onExportWord}
              disabled={isSubmitting}
              className="gap-2"
            >
              {isSubmitting ? (
                <Loader2 className="h-4 w-4 animate-spin" />
              ) : (
                <FileCheck className="h-4 w-4" />
              )}
              {isSubmitting ? '准备中…' : '下载批注文档'}
            </Button>
          )}

          {onSubmitDecisions && (
            <Button
              onClick={onSubmitDecisions}
              disabled={!canSubmit || isSubmitting}
              className="gap-2"
            >
              {isSubmitting ? (
                <Loader2 className="h-4 w-4 animate-spin" />
              ) : (
                <FileCheck className="h-4 w-4" />
              )}
              提交决策
            </Button>
          )}
        </div>
      </div>
    </div>
  );
};

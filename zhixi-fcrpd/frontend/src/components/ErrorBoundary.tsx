import React from 'react';

type Props = { fallback?: React.ReactNode; children: React.ReactNode };
type State = { hasError: boolean };

export class ErrorBoundary extends React.Component<Props, State> {
  constructor(props: Props) {
    super(props);
    this.state = { hasError: false };
  }

  static getDerivedStateFromError(_error: any) {
    return { hasError: true };
  }

  componentDidCatch(error: any, errorInfo: any) {
    // 在控制台打印，便于调试
    console.error('Markdown render error:', error, errorInfo);
  }

  render() {
    if (this.state.hasError) {
      return this.props.fallback ?? (
        <div className="text-sm text-red-600">内容渲染发生错误，已切换为安全模式。</div>
      );
    }
    return this.props.children;
  }
}


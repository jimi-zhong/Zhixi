import { DependencyList, RefObject, useCallback, useEffect, useMemo, useRef, useState } from 'react';

export interface UseClauseSyncOptions {
  /** 滚动容器，需可作为 IntersectionObserver root */
  contractRoot: HTMLElement | null | RefObject<HTMLElement | null>;
  /** 右栏风险卡片查询选择器 */
  cardSelector: string;
  /** 左栏条款哨兵元素选择器 */
  sentinelSelector: string;
  /** 顶部头部高度 + sticky 间距，优先级高于 CSS 变量 */
  headerOffsetPx?: number;
  /** 右栏卡片高亮类名，供调用方复用 */
  activeClass?: string;
  /** 条款变化时回调 */
  onActiveChange?: (clauseId: string | null) => void;
  /** 当条款或卡片结构变化时触发重新绑定 */
  dependencies?: DependencyList;
  /** 条款滚动时是否更新地址栏 hash */
  updateHash?: boolean;
}

export interface UseClauseSyncResult {
  scrollToClause: (clauseId: string, behavior?: ScrollBehavior) => void;
  activeClauseId: string | null;
  activeClassName: string;
}

type ClauseInfo = {
  clauseId: string;
  sentinel: HTMLElement;
};

const DEFAULT_ACTIVE_CLASS = 'risk-card-active';

const CSS_FALLBACK_VARS = ['--header-h', '--sticky-gap'];

const getElementFromTarget = (
  target: HTMLElement | null | RefObject<HTMLElement | null>,
): HTMLElement | null => {
  if (!target) return null;
  if (typeof (target as RefObject<HTMLElement | null>).current !== 'undefined') {
    return (target as RefObject<HTMLElement | null>).current;
  }
  return target as HTMLElement;
};

const parseCssPixels = (value: string | null | undefined): number => {
  if (!value) return 0;
  const trimmed = value.trim();
  if (!trimmed) return 0;
  if (trimmed.endsWith('px')) {
    const parsed = parseFloat(trimmed.slice(0, -2));
    return Number.isNaN(parsed) ? 0 : parsed;
  }
  const parsed = parseFloat(trimmed);
  return Number.isNaN(parsed) ? 0 : parsed;
};

export const useClauseSync = (options: UseClauseSyncOptions): UseClauseSyncResult => {
  const {
    contractRoot,
    cardSelector,
    sentinelSelector,
    headerOffsetPx,
    activeClass = DEFAULT_ACTIVE_CLASS,
    onActiveChange,
    dependencies,
    updateHash = false,
  } = options;

  const activeClauseRef = useRef<string | null>(null);
  const clauseListRef = useRef<ClauseInfo[]>([]);
  const observerRef = useRef<IntersectionObserver | null>(null);
  const recomputeFrameRef = useRef<number | null>(null);
  const pendingScrollRef = useRef<number | null>(null);

  const [activeClauseId, setActiveClauseId] = useState<string | null>(null);

  const userDependencies = dependencies ?? [];

  const getEffectiveOffset = useCallback((): number => {
    if (typeof headerOffsetPx === 'number') {
      return headerOffsetPx;
    }
    if (typeof window === 'undefined') {
      return 0;
    }
    const rootStyle = window.getComputedStyle(document.documentElement);
    return CSS_FALLBACK_VARS.reduce((acc, varName) => acc + parseCssPixels(rootStyle.getPropertyValue(varName)), 0);
  }, [headerOffsetPx]);

  const getRootElement = useCallback((): HTMLElement | null => {
    return getElementFromTarget(contractRoot);
  }, [contractRoot]);

  const cancelScheduledRecompute = () => {
    if (recomputeFrameRef.current !== null) {
      cancelAnimationFrame(recomputeFrameRef.current);
      recomputeFrameRef.current = null;
    }
  };

  const scheduleRecompute = useCallback(() => {
    if (typeof window === 'undefined') return;
    cancelScheduledRecompute();
    recomputeFrameRef.current = window.requestAnimationFrame(() => {
      recomputeFrameRef.current = null;
      const rootEl = getRootElement();
      if (!rootEl) return;
      const clauseList = clauseListRef.current;
      if (clauseList.length === 0) return;

      const thresholdLine = rootEl.getBoundingClientRect().top + getEffectiveOffset();
      let best: ClauseInfo | null = null;
      let bestDistance = Number.POSITIVE_INFINITY;
      let fallback: ClauseInfo | null = null;
      let fallbackDistance = Number.POSITIVE_INFINITY;

      clauseList.forEach((info) => {
        const rect = info.sentinel.getBoundingClientRect();
        const distance = rect.top - thresholdLine;
        if (distance <= 0) {
          const absDistance = Math.abs(distance);
          if (absDistance < bestDistance) {
            best = info;
            bestDistance = absDistance;
          }
        } else if (!best) {
          if (distance < fallbackDistance) {
            fallback = info;
            fallbackDistance = distance;
          }
        }
      });

      const nextClauseId = (best ?? fallback ?? clauseList[0]).clauseId;
      if (nextClauseId !== activeClauseRef.current) {
        activeClauseRef.current = nextClauseId;
        setActiveClauseId(nextClauseId);
        if (onActiveChange) {
          onActiveChange(nextClauseId);
        }
      }
    });
  }, [getEffectiveOffset, getRootElement, onActiveChange]);

  const bindSentinels = useCallback(() => {
    const rootEl = getRootElement();
    if (!rootEl || typeof window === 'undefined') {
      clauseListRef.current = [];
      return;
    }

    const sentinelNodes = Array.from(rootEl.querySelectorAll<HTMLElement>(sentinelSelector));
    const nextClauses: ClauseInfo[] = [];
    const duplicateCheck = new Map<string, HTMLElement[]>();

    sentinelNodes.forEach((node) => {
      const clauseId = node.dataset.id || node.getAttribute('data-clause-id') || node.id;
      if (!clauseId) {
        return;
      }
      nextClauses.push({ clauseId, sentinel: node });
      if (!duplicateCheck.has(clauseId)) {
        duplicateCheck.set(clauseId, [node]);
      } else {
        duplicateCheck.get(clauseId)?.push(node);
      }
    });

    const duplicates = Array.from(duplicateCheck.entries()).filter(([, nodes]) => nodes.length > 1);
    if (duplicates.length > 0) {
      console.warn('[useClauseSync] 检测到重复的条款 ID:', duplicates.map(([id]) => id));
    }

    if (cardSelector) {
      const cardNodes = Array.from(document.querySelectorAll<HTMLElement>(cardSelector));
      const unmatchedCards = cardNodes.filter((node) => {
        const targetId = node.dataset.target || node.getAttribute('data-target');
        if (!targetId) return true;
        return !nextClauses.some((info) => info.clauseId === targetId);
      });
      if (unmatchedCards.length > 0) {
        console.warn(
          '[useClauseSync] 存在未匹配到条款哨兵的风险卡片:',
          unmatchedCards.map((el) => el.dataset.target || el.getAttribute('data-target')),
        );
      }
    }

    clauseListRef.current = nextClauses;
  }, [cardSelector, getRootElement, sentinelSelector]);

  const teardownObserver = () => {
    cancelScheduledRecompute();
    if (observerRef.current) {
      observerRef.current.disconnect();
      observerRef.current = null;
    }
  };

  useEffect(() => {
    if (typeof window === 'undefined') return () => undefined;
    const rootEl = getRootElement();
    if (!rootEl) return () => undefined;

    bindSentinels();
    if (clauseListRef.current.length === 0) {
      return () => undefined;
    }

    const rootMarginTop = -getEffectiveOffset();
    teardownObserver();
    observerRef.current = new IntersectionObserver(() => {
      scheduleRecompute();
    }, {
      root: rootEl,
      rootMargin: `${rootMarginTop}px 0px -40% 0px`,
      threshold: [0, 0.1],
    });

    clauseListRef.current.forEach((info) => observerRef.current?.observe(info.sentinel));

    const handleScroll = () => {
      scheduleRecompute();
    };
    rootEl.addEventListener('scroll', handleScroll, { passive: true });

    scheduleRecompute();

    return () => {
      rootEl.removeEventListener('scroll', handleScroll);
      teardownObserver();
      clauseListRef.current = [];
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [cardSelector, getEffectiveOffset, getRootElement, scheduleRecompute, sentinelSelector, ...userDependencies]);

  useEffect(() => () => {
    teardownObserver();
    clauseListRef.current = [];
    if (pendingScrollRef.current !== null && typeof window !== 'undefined') {
      cancelAnimationFrame(pendingScrollRef.current);
    }
  }, []);

  const scrollToClause = useCallback((clauseId: string, behavior: ScrollBehavior = 'smooth') => {
    if (!clauseId) return;
    const rootEl = getRootElement();
    if (!rootEl || typeof window === 'undefined') return;

    const clauseContainer = document.getElementById(clauseId)
      || rootEl.querySelector<HTMLElement>(`[data-clause-id="${clauseId}"]`);

    if (!clauseContainer) {
      console.warn('[useClauseSync] 未找到对应的条款容器:', clauseId);
      return;
    }

    activeClauseRef.current = clauseId;
    setActiveClauseId(clauseId);
    if (onActiveChange) {
      onActiveChange(clauseId);
    }

    const performScroll = () => {
      pendingScrollRef.current = null;
      const offsetTop = getEffectiveOffset();
      const rootRect = rootEl.getBoundingClientRect();
      const targetRect = clauseContainer.getBoundingClientRect();
      const nextTop = rootEl.scrollTop + (targetRect.top - rootRect.top) - offsetTop;
      rootEl.scrollTo({
        top: nextTop < 0 ? 0 : nextTop,
        behavior,
      });
      if (updateHash && window.history?.replaceState) {
        window.history.replaceState(null, '', `#${clauseId}`);
      }
      scheduleRecompute();
    };

    if (pendingScrollRef.current !== null) {
      cancelAnimationFrame(pendingScrollRef.current);
      pendingScrollRef.current = null;
    }
    pendingScrollRef.current = window.requestAnimationFrame(performScroll);
  }, [getEffectiveOffset, getRootElement, onActiveChange, scheduleRecompute, updateHash]);

  const activeClassName = useMemo(() => activeClass, [activeClass]);

  return {
    scrollToClause,
    activeClauseId,
    activeClassName,
  };
};

export default useClauseSync;

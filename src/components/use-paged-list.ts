"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import { DEFAULT_PAGE_SIZE, type PageResult } from "@/lib/paging";

export function usePagedList<T>({
  loadPage,
  pageSize = DEFAULT_PAGE_SIZE,
  resetKey = "",
}: {
  loadPage: (offset: number, limit: number) => Promise<PageResult<T>>;
  pageSize?: number;
  /** When this changes the list resets to the first page. */
  resetKey?: string;
}) {
  const [items, setItems] = useState<T[]>([]);
  const [total, setTotal] = useState(0);
  const [hasMore, setHasMore] = useState(false);
  const [loading, setLoading] = useState(true);
  const [loadingMore, setLoadingMore] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const loadingMoreRef = useRef(false);
  const itemsRef = useRef(items);
  itemsRef.current = items;

  const applyPage = useCallback((page: PageResult<T>, append: boolean) => {
    setItems((current) => (append ? [...current, ...page.items] : page.items));
    setTotal(page.total);
    setHasMore(page.hasMore);
  }, []);

  useEffect(() => {
    let cancelled = false;
    setLoading(true);
    setError(null);
    void loadPage(0, pageSize)
      .then((page) => {
        if (!cancelled) applyPage(page, false);
      })
      .catch((caught) => {
        if (!cancelled) {
          setError(caught instanceof Error ? caught.message : String(caught));
        }
      })
      .finally(() => {
        if (!cancelled) setLoading(false);
      });
    return () => {
      cancelled = true;
    };
  }, [applyPage, loadPage, pageSize, resetKey]);

  const loadMore = useCallback(async () => {
    if (loadingMoreRef.current || !hasMore) return;
    loadingMoreRef.current = true;
    setLoadingMore(true);
    setError(null);
    try {
      const page = await loadPage(itemsRef.current.length, pageSize);
      applyPage(page, true);
    } catch (caught) {
      setError(caught instanceof Error ? caught.message : String(caught));
    } finally {
      loadingMoreRef.current = false;
      setLoadingMore(false);
    }
  }, [applyPage, hasMore, loadPage, pageSize]);

  const refresh = useCallback(async () => {
    const limit = Math.max(itemsRef.current.length, pageSize);
    const page = await loadPage(0, limit);
    applyPage(page, false);
  }, [applyPage, loadPage, pageSize]);

  return {
    items,
    total,
    hasMore,
    loading,
    loadingMore,
    error,
    loadMore,
    refresh,
  };
}

/** Calls `onVisible` when the element enters the scroll root (or viewport). */
export function useInfiniteScrollSentinel(
  onVisible: () => void,
  enabled: boolean,
) {
  const ref = useRef<HTMLDivElement>(null);
  const onVisibleRef = useRef(onVisible);
  onVisibleRef.current = onVisible;

  useEffect(() => {
    const node = ref.current;
    if (!node || !enabled) return;
    const observer = new IntersectionObserver(
      (entries) => {
        if (entries.some((entry) => entry.isIntersecting)) {
          onVisibleRef.current();
        }
      },
      { rootMargin: "120px" },
    );
    observer.observe(node);
    return () => observer.disconnect();
  }, [enabled]);

  return ref;
}

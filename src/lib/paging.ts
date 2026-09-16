export const DEFAULT_PAGE_SIZE = 25;

export type PageParams = {
  offset?: number;
  limit?: number;
};

export type PageResult<T> = {
  items: T[];
  total: number;
  hasMore: boolean;
};

export function parsePageParams(
  searchParams: URLSearchParams,
  fallbackLimit = DEFAULT_PAGE_SIZE,
): { offset: number; limit: number } {
  const offset = Math.max(0, Number(searchParams.get("offset") || 0) || 0);
  const rawLimit = Number(searchParams.get("limit") || fallbackLimit) || fallbackLimit;
  const limit = Math.min(100, Math.max(1, rawLimit));
  return { offset, limit };
}

export function pageResult<T>(
  all: T[],
  offset: number,
  limit: number,
): PageResult<T> {
  const items = all.slice(offset, offset + limit);
  return {
    items,
    total: all.length,
    hasMore: offset + items.length < all.length,
  };
}

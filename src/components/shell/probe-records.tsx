"use client";

import {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useRef,
  useState,
  type ReactNode,
} from "react";
import { usePathname } from "next/navigation";
import {
  backend,
  type AuditSummary,
  type FolderLibrary,
  type PlanSummary,
} from "@/lib/backend";
import { DEFAULT_PAGE_SIZE } from "@/lib/paging";

const POLL_MS = 4000;

type ProbeRecordsContextValue = {
  audits: AuditSummary[];
  plans: PlanSummary[];
  library: FolderLibrary;
  auditTotal: number;
  auditHasMore: boolean;
  planHasMore: boolean;
  auditsLoaded: boolean;
  loadingMore: boolean;
  refresh: () => void;
  loadMoreAudits: () => Promise<void>;
  loadMorePlans: () => Promise<void>;
  setLibrary: (library: FolderLibrary) => void;
};

const ProbeRecordsContext = createContext<ProbeRecordsContextValue | null>(null);

export function ProbeRecordsProvider({ children }: { children: ReactNode }) {
  const pathname = usePathname();
  const [audits, setAudits] = useState<AuditSummary[]>([]);
  const [plans, setPlans] = useState<PlanSummary[]>([]);
  const [auditTotal, setAuditTotal] = useState(0);
  const [auditHasMore, setAuditHasMore] = useState(false);
  const [planHasMore, setPlanHasMore] = useState(false);
  const [loadingMore, setLoadingMore] = useState(false);
  const [auditsLoaded, setAuditsLoaded] = useState(false);
  const [library, setLibrary] = useState<FolderLibrary>({
    folders: [],
    assignments: { audits: {}, plans: {} },
  });
  const auditsRef = useRef(audits);
  const plansRef = useRef(plans);
  auditsRef.current = audits;
  plansRef.current = plans;

  useEffect(() => {
    let cancelled = false;
    let timer: ReturnType<typeof setTimeout> | undefined;

    async function load() {
      const auditLimit = Math.max(auditsRef.current.length, DEFAULT_PAGE_SIZE);
      const planLimit = Math.max(plansRef.current.length, DEFAULT_PAGE_SIZE);
      const [a, p, f] = await Promise.all([
        backend().listAuditsPage({ offset: 0, limit: auditLimit }).catch(() => null),
        backend().listPlansPage({ offset: 0, limit: planLimit }).catch(() => null),
        backend().listFolders().catch(() => null),
      ]);
      if (cancelled) return;
      if (a) {
        setAudits(a.items);
        setAuditTotal(a.total);
        setAuditHasMore(a.hasMore);
      }
      if (p) {
        setPlans(p.items);
        setPlanHasMore(p.hasMore);
      }
      if (f) setLibrary(f);
      setAuditsLoaded(true);
      const busy = a?.items.some(
        (audit) =>
          audit.status === "queued" ||
          audit.status === "running" ||
          audit.status === "waiting",
      );
      if (busy) timer = setTimeout(load, POLL_MS);
    }

    void load();
    function onRecords() {
      void load();
    }
    window.addEventListener("probe-records", onRecords);
    return () => {
      cancelled = true;
      if (timer) clearTimeout(timer);
      window.removeEventListener("probe-records", onRecords);
    };
  }, [pathname]);

  const refresh = useCallback(() => {
    window.dispatchEvent(new Event("probe-records"));
  }, []);

  const loadMoreAudits = useCallback(async () => {
    if (loadingMore || !auditHasMore) return;
    setLoadingMore(true);
    try {
      const page = await backend().listAuditsPage({
        offset: auditsRef.current.length,
        limit: DEFAULT_PAGE_SIZE,
      });
      setAudits((current) => [...current, ...page.items]);
      setAuditTotal(page.total);
      setAuditHasMore(page.hasMore);
    } finally {
      setLoadingMore(false);
    }
  }, [auditHasMore, loadingMore]);

  const loadMorePlans = useCallback(async () => {
    if (loadingMore || !planHasMore) return;
    setLoadingMore(true);
    try {
      const page = await backend().listPlansPage({
        offset: plansRef.current.length,
        limit: DEFAULT_PAGE_SIZE,
      });
      setPlans((current) => [...current, ...page.items]);
      setPlanHasMore(page.hasMore);
    } finally {
      setLoadingMore(false);
    }
  }, [loadingMore, planHasMore]);

  return (
    <ProbeRecordsContext.Provider
      value={{
        audits,
        plans,
        library,
        auditTotal,
        auditHasMore,
        planHasMore,
        auditsLoaded,
        loadingMore,
        refresh,
        loadMoreAudits,
        loadMorePlans,
        setLibrary,
      }}
    >
      {children}
    </ProbeRecordsContext.Provider>
  );
}

export function useProbeRecords() {
  const value = useContext(ProbeRecordsContext);
  if (!value) {
    throw new Error("useProbeRecords must be used within ProbeRecordsProvider");
  }
  return value;
}

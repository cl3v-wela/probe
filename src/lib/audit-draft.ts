export const AUDIT_DRAFT_KEY = "probe-audit-draft";

export type AuditDraft = {
  url: string;
  script: string;
  headed: boolean;
};

export function writeAuditDraft(draft: AuditDraft) {
  try {
    sessionStorage.setItem(AUDIT_DRAFT_KEY, JSON.stringify(draft));
  } catch {
    // Private mode — the form just stays empty.
  }
}

export function takeAuditDraft(): AuditDraft | null {
  try {
    const raw = sessionStorage.getItem(AUDIT_DRAFT_KEY);
    if (!raw) return null;
    sessionStorage.removeItem(AUDIT_DRAFT_KEY);
    return JSON.parse(raw) as AuditDraft;
  } catch {
    return null;
  }
}

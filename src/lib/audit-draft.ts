export const AUDIT_DRAFT_KEY = "probe-audit-draft";
export const AUDIT_FORM_KEY = "probe-audit-form";

export type AuditDraft = {
  id?: string;
  url: string;
  name?: string;
  description?: string;
  goal?: string;
  script: string;
  headed: boolean;
  /** Set on drafts written since the window became opt-in. */
  v?: 2;
};

/** Drafts from before the live panel had `headed` on by default; drop that once. */
function upgrade(draft: AuditDraft): AuditDraft {
  return draft.v === 2 ? draft : { ...draft, headed: false, v: 2 };
}

export function writeAuditDraft(draft: AuditDraft) {
  try {
    sessionStorage.setItem(AUDIT_DRAFT_KEY, JSON.stringify({ ...draft, v: 2 }));
    writeAuditForm(draft);
  } catch {
    // Private mode — the form just stays empty.
  }
}

export function writeAuditForm(draft: AuditDraft) {
  try {
    localStorage.setItem(AUDIT_FORM_KEY, JSON.stringify({ ...draft, v: 2 }));
  } catch {
    // Private mode.
  }
}

export function readAuditForm(): AuditDraft | null {
  try {
    const raw = localStorage.getItem(AUDIT_FORM_KEY);
    if (!raw) return null;
    return upgrade(JSON.parse(raw) as AuditDraft);
  } catch {
    return null;
  }
}

export function peekAuditDraft(): AuditDraft | null {
  try {
    const raw = sessionStorage.getItem(AUDIT_DRAFT_KEY);
    if (!raw) return null;
    return upgrade(JSON.parse(raw) as AuditDraft);
  } catch {
    return null;
  }
}

export function clearAuditDraft() {
  try {
    sessionStorage.removeItem(AUDIT_DRAFT_KEY);
  } catch {
    // Private mode.
  }
}

export function clearAuditForm() {
  try {
    sessionStorage.removeItem(AUDIT_DRAFT_KEY);
    localStorage.removeItem(AUDIT_FORM_KEY);
  } catch {
    // Private mode.
  }
}

export function takeAuditDraft(): AuditDraft | null {
  const draft = peekAuditDraft();
  if (draft) clearAuditDraft();
  return draft;
}

export function loadAuditForm(): AuditDraft | null {
  const incoming = takeAuditDraft();
  if (incoming) {
    writeAuditForm(incoming);
    return incoming;
  }
  return readAuditForm();
}

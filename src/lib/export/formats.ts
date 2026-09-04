export const EXPORT_FORMATS = ["markdown", "html"] as const;

export type ExportFormat = (typeof EXPORT_FORMATS)[number];

export const EXPORT_META: Record<
  ExportFormat,
  { label: string; hint: string; extension: string; mime: string }
> = {
  markdown: {
    label: "Markdown",
    hint: "QA report for Git or review",
    extension: "md",
    mime: "text/markdown; charset=utf-8",
  },
  html: {
    label: "HTML",
    hint: "Printable document",
    extension: "html",
    mime: "text/html; charset=utf-8",
  },
};

export function isExportFormat(value: string | null | undefined): value is ExportFormat {
  return EXPORT_FORMATS.includes(value as ExportFormat);
}

export const EXPORT_SCOPES = ["acceptance", "full"] as const;

export type ExportScope = (typeof EXPORT_SCOPES)[number];

export function isExportScope(value: string | null | undefined): value is ExportScope {
  return EXPORT_SCOPES.includes(value as ExportScope);
}

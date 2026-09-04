export function formatDate(iso: string) {
  return new Intl.DateTimeFormat("en", {
    month: "short",
    day: "numeric",
    hour: "numeric",
    minute: "2-digit",
  }).format(new Date(iso));
}

export function severityLabel(severity: string) {
  return severity;
}

export function releaseCopy(call: string | undefined) {
  if (call === "block") return "Do not ship";
  if (call === "caution") return "Ship with caution";
  if (call === "ship") return "Ready to ship";
  return "In progress";
}

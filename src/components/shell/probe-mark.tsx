/**
 * Probe mark: a heavy P whose stem is a probe tip. One fill, no plate, no hole.
 */
export function ProbeMark({
  className = "size-4",
}: {
  className?: string;
}) {
  return (
    <svg
      viewBox="0 0 32 32"
      fill="currentColor"
      aria-hidden
      className={className}
    >
      <path d="M8.4 3.4h5.5v21.9H8.4z" />
      <circle cx="16.75" cy="10.9" r="7.5" />
      <path d="M8.4 25h5.5l-2.1 3.4a.65.65 0 0 1-1.3 0L8.4 25z" />
    </svg>
  );
}

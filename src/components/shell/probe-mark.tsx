/**
 * The Probe mark — same asset as the desktop / taskbar icon.
 */
export function ProbeMark({
  className = "size-4",
}: {
  className?: string;
}) {
  return (
    // eslint-disable-next-line @next/next/no-img-element -- local brand mark, sized by the shell
    <img
      src="/probe-icon.png"
      alt=""
      width={32}
      height={32}
      draggable={false}
      className={className}
    />
  );
}

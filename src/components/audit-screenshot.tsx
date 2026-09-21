"use client";

import { useState } from "react";
import { backend } from "@/lib/backend";
import { cn } from "@/lib/utils";

type AuditScreenshotProps = {
  auditId: string;
  filename: string;
  /** Prefer the small variant when available. Falls back to full PNG on error. */
  thumb?: boolean;
  className?: string;
};

/** Step/page screenshot with thumb-first loading and automatic full-PNG fallback. */
export function AuditScreenshot({
  auditId,
  filename,
  thumb = true,
  className,
}: AuditScreenshotProps) {
  const [useFull, setUseFull] = useState(false);
  const src = backend().screenshotSrc(auditId, filename, thumb && !useFull);

  return (
    // eslint-disable-next-line @next/next/no-img-element
    <img
      src={src}
      alt=""
      loading="lazy"
      decoding="async"
      onError={() => {
        if (!useFull) setUseFull(true);
      }}
      className={className}
    />
  );
}

type AuditScreenshotFrameProps = AuditScreenshotProps & {
  frameClassName?: string;
};

/** Timeline preview: fixed aspect ratio so layout stays stable while thumbs load. */
export function AuditScreenshotFrame({
  frameClassName,
  className,
  ...props
}: AuditScreenshotFrameProps) {
  return (
    <span
      className={cn(
        "relative block aspect-[16/10] w-full overflow-hidden rounded-[2px] border border-[var(--rule)] bg-muted",
        frameClassName,
      )}
    >
      <AuditScreenshot
        {...props}
        className={cn("absolute inset-0 h-full w-full object-cover object-top", className)}
      />
    </span>
  );
}

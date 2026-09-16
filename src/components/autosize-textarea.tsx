"use client";

import { useLayoutEffect, useRef, type TextareaHTMLAttributes } from "react";
import { cn } from "@/lib/utils";

/** Grows with its value so a long script or name is fully visible. */
export function AutosizeTextarea({
  minRows = 3,
  maxRows,
  className,
  value,
  onChange,
  ...props
}: TextareaHTMLAttributes<HTMLTextAreaElement> & {
  minRows?: number;
  maxRows?: number;
}) {
  const ref = useRef<HTMLTextAreaElement>(null);

  useLayoutEffect(() => {
    const el = ref.current;
    if (!el) return;
    const styles = getComputedStyle(el);
    const line = Number.parseFloat(styles.lineHeight) || 18;
    const pad =
      Number.parseFloat(styles.paddingTop) + Number.parseFloat(styles.paddingBottom);
    const min = minRows * line + pad;
    const max = maxRows ? maxRows * line + pad : Number.POSITIVE_INFINITY;
    el.style.height = "0px";
    el.style.height = `${Math.min(max, Math.max(min, el.scrollHeight))}px`;
  }, [value, minRows, maxRows]);

  return (
    <textarea
      {...props}
      ref={ref}
      rows={minRows}
      value={value}
      onChange={onChange}
      className={cn("resize-none overflow-hidden", className)}
    />
  );
}

import type { ReleaseCall } from "./types";

/** Process exit codes for `probe inspect`. */
export const INSPECT_EXIT = {
  ok: 0,
  error: 1,
  gate: 2,
  timeout: 3,
} as const;

const RANK: Record<ReleaseCall, number> = {
  ship: 0,
  caution: 1,
  block: 2,
};

export function parseFailOn(value: string | undefined): ReleaseCall | null {
  if (!value) return null;
  if (value === "ship" || value === "caution" || value === "block") return value;
  return null;
}

/** True when the release call meets or exceeds the fail threshold. */
export function gateFailed(
  releaseCall: ReleaseCall | undefined,
  failOn: ReleaseCall,
): boolean {
  const actual = releaseCall ?? "block";
  return RANK[actual] >= RANK[failOn];
}

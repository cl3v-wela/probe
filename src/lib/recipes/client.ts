import { LICENSE_CONFIGURED, SUPABASE_ANON_KEY, SUPABASE_URL } from "@/lib/license";
import { readLicense } from "@/lib/license/storage";
import type { Recipe, RecipeResult } from "./types";

const TIMEOUT_MS = 12_000;

export function recipesAvailable() {
  return LICENSE_CONFIGURED && Boolean(readLicense()?.key);
}

type RpcBody =
  | { ok: true; items?: Recipe[]; item?: Recipe }
  | { ok: false; code?: string };

function licenseKey() {
  return readLicense()?.key ?? "";
}

export async function listRecipes(query = ""): Promise<RecipeResult<Recipe[]>> {
  const reply = await rpc("recipe_browse", {
    license_key: licenseKey(),
    q: query.trim(),
  });
  if (!reply.ok) return reply;
  return { ok: true, value: Array.isArray(reply.body.items) ? reply.body.items : [] };
}

export async function publishRecipe(input: {
  title: string;
  note: string;
  host: string;
  script: string;
  author: string;
}): Promise<RecipeResult<Recipe>> {
  const reply = await rpc("recipe_publish", {
    license_key: licenseKey(),
    title: input.title.trim(),
    note: input.note.trim(),
    host: input.host.trim(),
    script: input.script.trim(),
    author: input.author.trim(),
  });
  if (!reply.ok) return reply;
  if (!reply.body.item) return { ok: false, message: "The library did not return the recipe." };
  return { ok: true, value: reply.body.item };
}

export async function unpublishRecipe(id: string): Promise<RecipeResult<void>> {
  const reply = await rpc("recipe_unpublish", {
    license_key: licenseKey(),
    recipe_id: id,
  });
  if (!reply.ok) return reply;
  return { ok: true, value: undefined };
}

/**
 * Same request shape as license_activate: named text args, anon key.
 * PostgREST only sees the function after recipes.sql + a schema reload.
 */
async function rpc(
  name: string,
  args: Record<string, string>,
): Promise<{ ok: true; body: Extract<RpcBody, { ok: true }> } | { ok: false; message: string }> {
  if (!LICENSE_CONFIGURED) {
    return { ok: false, message: "The recipe library is not configured for this build." };
  }
  if (!licenseKey()) {
    return { ok: false, message: "Activate Probe to use the shared step library." };
  }
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), TIMEOUT_MS);
  try {
    const response = await fetch(`${SUPABASE_URL}/rest/v1/rpc/${name}`, {
      method: "POST",
      headers: {
        apikey: SUPABASE_ANON_KEY,
        ...(SUPABASE_ANON_KEY.startsWith("eyJ")
          ? { Authorization: `Bearer ${SUPABASE_ANON_KEY}` }
          : {}),
        "Content-Type": "application/json",
      },
      body: JSON.stringify(args),
      signal: controller.signal,
    });
    const raw = await response.json().catch(() => null);
    if (!response.ok) {
      return { ok: false, message: describeHttpError(response.status, raw) };
    }
    const body = raw as RpcBody;
    if (!body || typeof body !== "object" || typeof body.ok !== "boolean") {
      return { ok: false, message: "The recipe library returned an unexpected response." };
    }
    if (!body.ok) {
      return { ok: false, message: describeRecipeCode(body.code) };
    }
    return { ok: true, body };
  } catch {
    return { ok: false, message: "Could not reach the recipe library. Check your connection." };
  } finally {
    clearTimeout(timer);
  }
}

function describeHttpError(status: number, raw: unknown) {
  const body = raw as { code?: string; message?: string; hint?: string } | null;
  if (body?.code === "PGRST202" || status === 404) {
    return "Schema cache is stale. In SQL Editor run: NOTIFY pgrst, 'reload schema'; — or Project Settings → General → Restart project. Confirm recipe_list exists with the check query in the README.";
  }
  if (body?.code === "42501" || /permission denied/i.test(body?.message ?? "")) {
    return "The library is not callable with this key. Re-run supabase/recipes.sql so anon can execute the RPCs.";
  }
  if (body?.message) return body.message;
  return "The recipe library returned an error. Try again in a moment.";
}

function describeRecipeCode(code?: string) {
  switch (code) {
    case "not_found":
    case "revoked":
    case "expired":
      return "This license cannot use the shared step library.";
    case "forbidden":
      return "Only the publisher can remove this recipe.";
    case "invalid":
      return "Title, host, author, and steps are required.";
    default:
      return "The recipe library returned an error. Try again in a moment.";
  }
}

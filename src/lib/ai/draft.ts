import { parseScript } from "@/lib/audit/script-lang";

export type DraftStepsInput = {
  url: string;
  goal: string;
  apiKey?: string;
  baseUrl?: string;
  model?: string;
};

/**
 * One thing the drafter is doing right now. Emitted in order so the UI can
 * show what has happened, not just that something is happening.
 */
export type DraftPhase = {
  step: "prepare" | "ask" | "check" | "retry";
  text: string;
};

export type DraftPhaseListener = (phase: DraftPhase) => void;

const SYSTEM = `You write Probe inspection scripts. Reply with the script only — no markdown fences, no commentary.

Allowed lines:
goto <path-or-url>
go to <link-or-button-name>
click <label>
fill <field> <value>
upload <field> <file-path>
see <field>
see <field> is <value>
see <field> equals <value>
remember <field> as <name>
remember url as <name>
remember title as <name>
press <key>
wait <milliseconds-or-visible-text>
pause

Rules:
- One command per line.
- If the task includes login, write fill username/email and fill password using the values the user gave. If they did not give a password, use a clear placeholder like YOUR_PASSWORD.
- If they mention OTP, 2FA, or a code from a phone, add pause after the sign-in click so the user can type the code.
- Use see to check a field exists or shows a value. "is" passes when the value contains the text; "equals" needs the whole value. Comparing against a remembered {name} is always exact. Do not use wait for field labels.
- wait is a delay in ms, or text that must be painted on screen.
- press sends one key to the page (press Escape, press Enter, press Control+S). In Frappe child tables, click "Add Row", fill the column, then press Escape to close the row before Save.
- Quote a field or value that has spaces: fill "Send by" "Selected Students".
- upload attaches a file from this computer to a file field. Use the field label and a full path: upload Attachment C:\\docs\\invoice.pdf. Quote the path if it has spaces. Do not click Browse or Choose File — that opens an OS dialog the script cannot use. attach is the same as upload.
- remember reads a field's current value (or the page url / title) and keeps it under a name. Reuse it in a later line as {name}, e.g. remember "Student Name" as who … see Student is {who}. Only use {name} after the line that remembers it. Use this whenever the task says to compare, verify, match, or reuse a value shown on one page in another place.
- Prefer real paths when obvious (/login, /app). Otherwise click the visible name (go to Enrollees).
- Do not invent extra tours. Cover only what they asked.`;

export async function draftInspectionSteps(
  input: DraftStepsInput,
  onPhase: DraftPhaseListener = () => undefined,
): Promise<string> {
  const goal = input.goal.trim();
  if (!goal) throw new Error("Say what Probe should do.");
  onPhase({ step: "prepare", text: "Checking the API key and model settings" });
  const apiKey =
    input.apiKey?.trim() ||
    process.env.PROBE_AI_KEY?.trim() ||
    process.env.OPENAI_API_KEY?.trim();
  if (!apiKey) {
    throw new Error(
      "Add an OpenAI-compatible API key in Settings, or set PROBE_AI_KEY.",
    );
  }
  const base = (input.baseUrl?.trim() ||
    process.env.PROBE_AI_BASE ||
    "https://api.openai.com/v1"
  ).replace(/\/$/, "");
  const model =
    input.model?.trim() || process.env.PROBE_AI_MODEL || "gpt-4o-mini";

  let lastParseError = "";
  for (let attempt = 0; attempt < 2; attempt += 1) {
    const user =
      attempt === 0
        ? `Product URL: ${input.url}\nWhat to do: ${goal}`
        : `Product URL: ${input.url}\nWhat to do: ${goal}\n\nYour last script was invalid:\n${lastParseError}\nRewrite the whole script.`;
    onPhase(
      attempt === 0
        ? { step: "ask", text: `Sending your goal and ${shortHost(input.url)} to ${model}` }
        : { step: "retry", text: `The first script had an error — asking ${model} to rewrite it` },
    );

    const response = await fetch(`${base}/chat/completions`, {
      method: "POST",
      headers: {
        Authorization: `Bearer ${apiKey}`,
        "Content-Type": "application/json",
      },
      body: JSON.stringify({
        model,
        temperature: 0.2,
        messages: [
          { role: "system", content: SYSTEM },
          { role: "user", content: user },
        ],
      }),
    });

    const body = (await response.json().catch(() => null)) as {
      error?: { message?: string };
      choices?: { message?: { content?: string } }[];
    } | null;

    if (!response.ok) {
      throw new Error(body?.error?.message || `The model failed (${response.status}).`);
    }

    const raw = body?.choices?.[0]?.message?.content?.trim();
    if (!raw) throw new Error("The model returned an empty script.");
    onPhase({ step: "check", text: "Reading the reply and checking every line is a valid step" });
    const script = stripFences(raw);
    try {
      if (parseScript(script).length === 0) {
        throw new Error("The model returned an empty script.");
      }
      return script;
    } catch (error) {
      lastParseError = error instanceof Error ? error.message : String(error);
    }
  }

  throw new Error(lastParseError || "The model returned an invalid script.");
}

function shortHost(url: string) {
  try {
    return new URL(url).host || "the product";
  } catch {
    return url.trim() || "the product";
  }
}

function stripFences(text: string) {
  return text
    .replace(/^```(?:[a-z]+)?\s*/i, "")
    .replace(/\s*```$/i, "")
    .trim();
}

export const AI_STORAGE_KEY = "probe-ai";

export type AiSettings = {
  apiKey: string;
  baseUrl: string;
  model: string;
};

export const DEFAULT_AI: AiSettings = {
  apiKey: "",
  baseUrl: "https://api.openai.com/v1",
  model: "gpt-4o-mini",
};

export function readAiSettings(): AiSettings {
  if (typeof window === "undefined") return { ...DEFAULT_AI };
  try {
    const raw = window.localStorage.getItem(AI_STORAGE_KEY);
    if (!raw) return { ...DEFAULT_AI };
    const parsed = JSON.parse(raw) as Partial<AiSettings>;
    return {
      apiKey: typeof parsed.apiKey === "string" ? parsed.apiKey : "",
      baseUrl:
        typeof parsed.baseUrl === "string" && parsed.baseUrl.trim()
          ? parsed.baseUrl.trim()
          : DEFAULT_AI.baseUrl,
      model:
        typeof parsed.model === "string" && parsed.model.trim()
          ? parsed.model.trim()
          : DEFAULT_AI.model,
    };
  } catch {
    return { ...DEFAULT_AI };
  }
}

export function writeAiSettings(settings: AiSettings) {
  window.localStorage.setItem(AI_STORAGE_KEY, JSON.stringify(settings));
}

import { isTauri } from "@/shared/lib/env";

/**
 * Ask AI, shared by the manager (settings) and the island (asking).
 *
 * Every request goes through Rust: the page names a provider and the native
 * side looks the API key up in Windows Credential Manager, so a key never
 * enters a webview after it is saved.
 */
export type AiApi = "claude" | "openai" | "local";
/** Command-line apps the user is signed in to. */
export type AiCli = "claude-cli" | "codex-cli";
export type AiProvider = AiApi | AiCli;

export interface ProviderInfo {
  id: AiProvider;
  label: string;
  /** what goes in the model field when nothing has been picked */
  defaultModel: string;
  /** OpenAI-compatible endpoint; the others have none to choose */
  defaultBase?: string;
  key: "required" | "optional" | "none";
  /** whose mark it carries */
  mark: "claude" | "openai" | "local";
  /** the name to show while it answers; otherwise the model's */
  name?: string;
  /** runs through a command-line app, where an empty model is the app's own choice */
  cli?: boolean;
  hint: string;
}

export const AI_PROVIDERS: Record<AiProvider, ProviderInfo> = {
  claude: {
    id: "claude",
    label: "Claude",
    defaultModel: "claude-opus-5-5",
    key: "required",
    mark: "claude",
    name: "Claude",
    hint: "Anthropic's API, with your key from console.anthropic.com.",
  },
  openai: {
    id: "openai",
    label: "OpenAI-compatible",
    defaultModel: "",
    defaultBase: "https://api.openai.com/v1",
    key: "optional",
    mark: "openai",
    hint: "OpenAI, OpenRouter, Groq, Gemini — anything that speaks /chat/completions.",
  },
  local: {
    id: "local",
    label: "Local",
    defaultModel: "",
    defaultBase: "http://localhost:11434/v1",
    key: "none",
    mark: "local",
    hint: "Ollama (port 11434) or LM Studio (port 1234), running on this PC. Nothing leaves it.",
  },
  "claude-cli": {
    id: "claude-cli",
    label: "Claude Code",
    defaultModel: "",
    key: "none",
    mark: "claude",
    name: "Claude",
    cli: true,
    hint: "Claude Code on this PC, with the account you signed it in to. That account’s terms apply.",
  },
  "codex-cli": {
    id: "codex-cli",
    label: "Codex",
    defaultModel: "",
    key: "none",
    mark: "openai",
    name: "Codex",
    cli: true,
    hint: "OpenAI’s Codex on this PC, with the account you signed it in to. That account’s terms apply.",
  },
};

export const isCli = (p: AiProvider): p is AiCli => !!AI_PROVIDERS[p].cli;

export interface AiTurn {
  role: "user" | "assistant";
  text: string;
}

export type AiEvent =
  | { kind: "started"; model: string }
  | { kind: "delta"; text: string }
  | { kind: "done"; stop: string | null }
  | { kind: "error"; message: string; setup: boolean };

/** What the island needs to ask; the manager sends it as part of the island config. */
export interface AiTarget {
  provider: AiProvider;
  model: string;
  baseUrl: string | null;
  /** the command-line app, when one was chosen by hand */
  cliPath?: string | null;
}

async function call<T>(cmd: string, args?: Record<string, unknown>): Promise<T> {
  if (!isTauri()) throw new Error("Ask AI needs the desktop app.");
  const { invoke } = await import("@tauri-apps/api/core");
  return invoke<T>(cmd, args);
}

/** What to ask with, from the saved settings. */
export function aiTarget(st: {
  aiProvider: AiProvider;
  aiModels: Partial<Record<AiProvider, string>>;
  aiBaseUrls: { openai: string; local: string };
  aiCliPaths: Partial<Record<AiCli, string>>;
}): AiTarget {
  const p = st.aiProvider;
  return {
    provider: p,
    // settings saved before a provider existed have no model for it
    model: st.aiModels[p] ?? "",
    baseUrl: p === "openai" || p === "local" ? st.aiBaseUrls[p] || null : null,
    cliPath: isCli(p) ? st.aiCliPaths[p] || null : null,
  };
}

/**
 * Stream an answer. Resolves when the stream ends; every piece of it, the
 * end included, arrives through `onEvent`. Returns a cancel function at once.
 */
export async function askAi(
  target: AiTarget,
  turns: AiTurn[],
  onEvent: (e: AiEvent) => void,
): Promise<() => void> {
  const { Channel } = await import("@tauri-apps/api/core");
  const id = await call<number>("ai_next_id");
  const channel = new Channel<AiEvent>();
  channel.onmessage = onEvent;
  void call("ai_ask", {
    req: {
      id,
      provider: target.provider,
      model: target.model,
      baseUrl: target.baseUrl,
      cliPath: target.cliPath || null,
      turns,
    },
    onEvent: channel,
  }).catch((e) => onEvent({ kind: "error", message: String(e), setup: false }));
  return () => void call("ai_cancel", { id }).catch(() => {});
}

export const listModels = (provider: AiProvider, baseUrl: string | null) =>
  call<string[]>("ai_models", { provider, baseUrl });

/** What was found of a command-line app; `signedIn` is null when it could not be told. */
export interface CliStatus {
  path: string | null;
  version: string | null;
  signedIn: boolean | null;
}

export const cliStatus = (provider: AiCli, path: string) =>
  call<CliStatus>("ai_cli_status", { provider, path: path || null });
/** Opens the app's own sign-in, in a window of its own. */
export const cliLogin = (provider: AiCli, path: string) =>
  call<void>("ai_cli_login", { provider, path: path || null });

export const saveKey = (provider: AiProvider, key: string) => call<void>("ai_key_set", { provider, key });
export const clearKey = (provider: AiProvider) => call<void>("ai_key_clear", { provider });
export const hasKey = (provider: AiProvider) => call<boolean>("ai_key_status", { provider });
export const readClipboard = () => call<string | null>("clipboard_text");

/** Bring the manager forward on a settings tab. */
export const openManagerSettings = (tab: string) => call<void>("manager_open_settings", { tab });

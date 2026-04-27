/**
 * lib/byteplus-client.ts
 *
 * Shared server-side fetch wrapper for BytePlus ModelArk API.
 * Import ONLY inside API Routes — never in client components.
 * The API key is read from env vars and never sent to the browser.
 */

// ── Config ──────────────────────────────────────────────────────────────────

const ARK_API_KEY =
  process.env.ARK_API_KEY ?? "";

const ARK_BASE_URL =
  process.env.ARK_BASE_URL ??
  "https://ark.cn-beijing.volces.com/api/v3";

/**
 * True when running in mock / dev mode (no real key configured).
 * All API routes can import this to gate real calls.
 */
export const isMockMode =
  !ARK_API_KEY || ARK_API_KEY === "PLACEHOLDER_FILL_LATER";

// ── Model IDs ────────────────────────────────────────────────────────────────
// 文本模型（叙事、场景设计）
const MODEL_TEXT   = process.env.ARK_MODEL_TEXT   ?? "doubao-1-5-pro-32k-250115";

// 视觉模型 — 如果未配置或仍是占位符，fallback 到文本模型（无图片分析能力）
const RAW_VISION   = process.env.ARK_MODEL_VISION ?? "";
const MODEL_VISION =
  !RAW_VISION || RAW_VISION.startsWith("ep-xxx") || RAW_VISION === "PLACEHOLDER_FILL_LATER"
    ? MODEL_TEXT   // graceful degradation: skip image analysis, use description only
    : RAW_VISION;

/** True when no dedicated vision endpoint is configured — falls back to text-only */
export const isVisionDegraded = MODEL_VISION === MODEL_TEXT;

export const MODELS = {
  /** 豆包视觉理解 — photo analysis, personality extraction, conversation */
  SEED_2_PRO:  MODEL_VISION,
  /** 豆包文本生成 — narration, scene scripting */
  SEED_2_LITE: MODEL_TEXT,
  /** Image generation — scene keyframes (Seedream 5.0) */
  SEEDREAM:    "doubao-seedream-5-0-260128",
  /** Image-to-video generation (Seedance 1.5 Pro) */
  SEEDANCE:    "doubao-seedance-1-5-pro-251215",
  /** Text-to-speech voice synthesis */
  SEED_SPEECH: "doubao-speech-tts-240228",
} as const;

// ── Error class ──────────────────────────────────────────────────────────────

export class ArkError extends Error {
  constructor(
    public readonly code: string,
    message: string
  ) {
    super(message);
    this.name = "ArkError";
  }
}

// ── Core fetch wrapper ───────────────────────────────────────────────────────

/**
 * POST to any BytePlus ModelArk endpoint.
 *
 * @param path      API path, e.g. "/chat/completions"
 * @param body      Request body (will be JSON-serialised)
 * @param timeoutMs Abort after this many ms (default 30 s)
 * @returns         Parsed JSON response body
 * @throws          ArkError with a user-friendly message on any failure
 */
export async function arkFetch(
  path: string,
  body: object,
  timeoutMs = 30_000
): Promise<unknown> {
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), timeoutMs);

  // Disable reasoning/thinking mode for chat completions — reasoning models
  // (e.g. doubao-seed-2-0-lite) generate hundreds of thinking tokens that
  // push simple requests over the timeout limit.
  const finalBody =
    path === "/chat/completions"
      ? { thinking: { type: "disabled" }, ...body }
      : body;

  let res: Response;
  try {
    res = await fetch(`${ARK_BASE_URL}${path}`, {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
        Authorization: `Bearer ${ARK_API_KEY}`,
      },
      body: JSON.stringify(finalBody),
      signal: controller.signal,
    });
  } catch (err: unknown) {
    clearTimeout(timer);
    if (err instanceof Error && err.name === "AbortError") {
      throw new ArkError(
        "TIMEOUT",
        `Request timed out after ${timeoutMs / 1000}s`
      );
    }
    throw new ArkError(
      "NETWORK",
      `Network error: ${err instanceof Error ? err.message : String(err)}`
    );
  } finally {
    clearTimeout(timer);
  }

  if (!res.ok) {
    // Try to extract a meaningful message from the API error body
    let apiMessage = `HTTP ${res.status}`;
    try {
      const errBody = await res.json();
      apiMessage =
        errBody?.error?.message ??
        errBody?.message ??
        errBody?.error ??
        apiMessage;
    } catch {
      // ignore parse failure — use status code message
    }
    throw new ArkError("API_ERROR", apiMessage);
  }

  return res.json();
}

// ── Seedream 5.0 — generate scene image ──────────────────────────────────────

export interface SeedreamInput {
  prompt: string;
  /** Square by default; use 16:9 for landscape scenes */
  aspectRatio?: "1:1" | "16:9" | "4:3";
}

export interface SeedreamResult {
  imageUrl: string;
}

/**
 * Generate a scene illustration using Seedream 5.0.
 * The returned URL is used as the visual backdrop context for Seedance video generation.
 */
export async function generateSceneImage(
  input: SeedreamInput
): Promise<SeedreamResult> {
  const result = await arkFetch(
    "/images/generations",
    {
      model: MODELS.SEEDREAM,
      prompt: input.prompt,
      size: input.aspectRatio === "16:9" ? "1280x720"
          : input.aspectRatio === "4:3"  ? "1024x768"
          : "1024x1024",
      n: 1,
      response_format: "url",
    },
    60_000
  ) as { data?: Array<{ url?: string }> };

  const imageUrl = result.data?.[0]?.url;
  if (!imageUrl) throw new Error("Seedream 5.0 returned no image");
  return { imageUrl };
}

// ── Seed Speech — TTS narration ───────────────────────────────────────────────

export interface SeedSpeechInput {
  /** The text to synthesise */
  text: string;
}

export interface SeedSpeechResult {
  /** Base64-encoded MP3 audio, ready to be used as a data URI */
  audioBase64: string;
  audioDataUri: string;
}

/**
 * Convert narrative text to warm spoken audio using Seed Speech.
 * Returns a base64 data URI that can be played directly in an <audio> element.
 */
export async function generateSpeech(
  input: SeedSpeechInput
): Promise<SeedSpeechResult> {
  const result = await arkFetch(
    "/audio/speech",
    {
      model: MODELS.SEED_SPEECH,
      input: input.text,
      voice: "alloy",          // warm, gentle voice
      response_format: "mp3",
      speed: 0.9,              // slightly slower for emotional warmth
    },
    30_000
  ) as { data?: string; audio?: string };

  // ARK TTS may return base64 in `data` or `audio` depending on version
  const audioBase64 = result.data ?? result.audio ?? "";
  if (!audioBase64) throw new Error("Seed Speech returned no audio");

  const audioDataUri = `data:audio/mp3;base64,${audioBase64}`;
  return { audioBase64, audioDataUri };
}

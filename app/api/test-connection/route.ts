import { NextResponse } from "next/server";
import { arkFetch, isMockMode, ArkError, MODELS } from "@/lib/byteplus-client";

const TEST_MODEL_ID = MODELS.SEED_2_LITE;

/**
 * GET /api/test-connection
 *
 * Sends a minimal chat completion request to verify:
 *   1. ARK_API_KEY is readable from env
 *   2. ARK_BASE_URL is reachable
 *   3. Authentication passes
 *   4. We get a response back
 *
 * Always returns HTTP 200 — error details are in the JSON body.
 */
export async function GET() {
  // ── Mock mode ────────────────────────────────────────────────────────────
  if (isMockMode) {
    return NextResponse.json({
      status: "mock",
      message: "API key not configured — set ARK_API_KEY in .env.local",
    });
  }

  // ── Real call ────────────────────────────────────────────────────────────
  try {
    const data = await arkFetch(
      "/chat/completions",
      {
        model: TEST_MODEL_ID,
        messages: [
          {
            role: "user",
            content: "Say 'Hello from Always Here' in 5 words or less.",
          },
        ],
        max_tokens: 20,
      },
      15_000 // 15 s timeout for a simple ping
    ) as {
      choices?: Array<{ message?: { content?: string } }>;
    };

    const reply = data?.choices?.[0]?.message?.content?.trim() ?? "(empty response)";

    return NextResponse.json({
      status: "ok",
      reply,
      model: TEST_MODEL_ID,
    });
  } catch (err: unknown) {
    const message =
      err instanceof ArkError
        ? `[${err.code}] ${err.message}`
        : err instanceof Error
        ? err.message
        : String(err);

    return NextResponse.json({
      status: "error",
      message,
    });
  }
}

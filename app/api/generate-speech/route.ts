import { NextRequest, NextResponse } from "next/server";
import { isMockMode, generateSpeech } from "@/lib/byteplus-client";

/**
 * POST /api/generate-speech
 * Body: { text: string }
 * Returns: { audioDataUri: string }
 *
 * Converts the narrative text to warm spoken audio using Seed Speech.
 * The audio data URI can be played directly in an <audio> element without
 * any additional hosting — it's embedded as base64.
 */
export async function POST(req: NextRequest) {
  try {
    const { text }: { text: string } = await req.json();

    if (!text?.trim()) {
      return NextResponse.json({ message: "text is required." }, { status: 400 });
    }

    if (isMockMode) {
      await delay(300);
      // Return null in mock mode — the UI handles missing audio gracefully
      return NextResponse.json({ audioDataUri: null, mock: true });
    }

    const { audioDataUri } = await generateSpeech({ text: text.trim() });
    return NextResponse.json({ audioDataUri });
  } catch (err: unknown) {
    const message = err instanceof Error ? err.message : "Speech generation failed.";
    // Non-fatal — always return 200 so the journal doesn't break if speech fails
    return NextResponse.json({ audioDataUri: null, message });
  }
}

function delay(ms: number) {
  return new Promise(r => setTimeout(r, ms));
}

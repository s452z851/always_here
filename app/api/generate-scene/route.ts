import { NextRequest, NextResponse } from "next/server";
import { arkFetch, isMockMode, MODELS } from "@/lib/byteplus-client";
import { generateSceneImageFal } from "@/lib/fal-client";
import { type PetPersonality } from "@/lib/types";

export const maxDuration = 130;

/**
 * POST /api/generate-scene
 * Body: { personality: PetPersonality, timeOfDay: string, mood: string, scenePrompt: string }
 * Returns: { sceneImageUrl: string, sceneDescription: string }
 *
 * Two-step agentic pipeline:
 *   1. Seed 2.0 Lite: reason about the pet's personality + time of day → craft a
 *      richly described scene tailored to THIS specific pet's character.
 *   2. Seedream 5.0: render that scene as a high-quality illustration keyframe.
 *
 * The returned image is used as visual context for the Seedance animation.
 */
export async function POST(req: NextRequest) {
  try {
    const {
      personality,
      timeOfDay,
      mood,
      scenePrompt,
    }: {
      personality?: PetPersonality;
      timeOfDay: string;
      mood: string;
      scenePrompt: string;
    } = await req.json();

    if (!timeOfDay || !scenePrompt) {
      return NextResponse.json(
        { message: "timeOfDay and scenePrompt are required." },
        { status: 400 }
      );
    }

    if (isMockMode) {
      await delay(800);
      return NextResponse.json({
        sceneImageUrl: null,
        sceneDescription: scenePrompt,
        mock: true,
      });
    }

    const result = await generateScene({ personality, timeOfDay, mood, scenePrompt });
    return NextResponse.json(result);
  } catch (err: unknown) {
    const message = err instanceof Error ? err.message : "Scene generation failed.";
    console.error("[generate-scene] error:", err);
    return NextResponse.json({ message }, { status: 500 });
  }
}

// ---------------------------------------------------------------------------
// Two-step agentic scene generation
// ---------------------------------------------------------------------------

async function generateScene({
  personality, timeOfDay, mood, scenePrompt,
}: {
  personality?: PetPersonality;
  timeOfDay: string;
  mood: string;
  scenePrompt: string;
}): Promise<{ sceneImageUrl: string; sceneDescription: string }> {

  // ── Step 1: Seed 2.0 Lite — design a personalised scene ──────────────────
  const personalityContext = personality
    ? `Pet personality: ${personality.energyLevel} energy, ${personality.personalityTraits.join(", ")}.
Favourite activities: ${personality.favoriteActivities.join(", ")}.
Coat: ${personality.coatDescription}.`
    : "";

  const sceneJson = await arkFetch(
    "/chat/completions",
    {
      model: MODELS.SEED_2_LITE,
      messages: [
        {
          role: "user",
          content: `You are a visual scene designer for a children's book illustration.

Base scene: ${scenePrompt}
Time of day: ${timeOfDay}
Mood: ${mood}
${personalityContext}

Design a richly detailed scene description for an image generation model.
The scene should feel alive and beautiful — like a frame from a Ghibli film.
Do NOT include any pet/animal in the description — just the environment.
Return ONLY a single JSON object (no markdown):
{"imagePrompt":"<detailed scene description, 40-60 words, children's book illustration style, soft gouache painting, warm pastel colours, no text>","sceneDescription":"<one warm poetic sentence about this place>"}`,
        },
      ],
      max_tokens: 200,
    },
    15_000
  ) as { choices?: Array<{ message?: { content?: string } }> };

  const raw = sceneJson.choices?.[0]?.message?.content ?? "{}";
  let parsed: { imagePrompt?: string; sceneDescription?: string } = {};
  try {
    parsed = JSON.parse(
      raw.replace(/```json?\n?/g, "").replace(/```/g, "").trim()
    );
  } catch {
    // Extract values with regex as fallback for malformed JSON
    const ipMatch = raw.match(/"imagePrompt"\s*:\s*"([^"]+)"/);
    const sdMatch = raw.match(/"sceneDescription"\s*:\s*"([^"]+)"/);
    if (ipMatch) parsed.imagePrompt = ipMatch[1];
    if (sdMatch) parsed.sceneDescription = sdMatch[1];
  }

  const imagePrompt = parsed.imagePrompt ?? `${scenePrompt}, children's book illustration, soft gouache, warm pastel colors`;
  const sceneDescription = parsed.sceneDescription ?? scenePrompt;

  console.log("[generate-scene] step1 done, imagePrompt:", imagePrompt.slice(0, 80));
  // ── Step 2: Flux Schnell (fal.ai) — render the scene illustration ────────
  const { imageUrl } = await generateSceneImageFal({
    prompt: imagePrompt,
    aspectRatio: "16:9",
  });

  return { sceneImageUrl: imageUrl, sceneDescription };
}

function delay(ms: number) {
  return new Promise(r => setTimeout(r, ms));
}

import { NextRequest, NextResponse } from "next/server";
import { arkFetch, isMockMode, MODELS } from "@/lib/byteplus-client";
import { type Scene } from "@/lib/types";

/**
 * POST /api/narrate
 * Body: { scene: Scene, petName: string }
 * Returns: { narrativeEn: string, narrativeZh: string, actionEn: string }
 *
 * Generates a warm, present-tense one-liner describing what the pet is doing.
 * The actionEn string is passed directly to Seedance as the motion prompt.
 */
export async function POST(req: NextRequest) {
  try {
    const { scene, petName }: { scene: Scene; petName: string } = await req.json();

    if (!scene || !petName) {
      return NextResponse.json(
        { message: "scene and petName are required." },
        { status: 400 }
      );
    }

    if (isMockMode) {
      await delay(400);
      return NextResponse.json(mockNarrative(scene, petName));
    }

    const result = await generateNarrative(scene, petName);
    return NextResponse.json(result);
  } catch (err: unknown) {
    const msg = err instanceof Error ? err.message : "Narration failed.";
    return NextResponse.json({ message: msg }, { status: 500 });
  }
}

// ---------------------------------------------------------------------------
// Real API call
// ---------------------------------------------------------------------------

async function generateNarrative(scene: Scene, petName: string) {
  const h = new Date().getHours();
  const timeLabel =
    h < 7 ? "early morning" : h < 12 ? "morning" : h < 17 ? "afternoon" : h < 20 ? "evening" : "night";

  const json = await arkFetch(
    "/chat/completions",
    {
      model: MODELS.SEED_2_LITE,
      messages: [
        {
          role: "user",
          content: `Write two present-continuous lines for someone who just caught a glimpse of their pet in a parallel world.

Pet name: ${petName}
Scene: ${scene.scenePrompt}
Mood: ${scene.mood}
Current real-world time: ${timeLabel}

Rules:
- "actionEn": 1 sentence, present continuous tense, vivid motion description for video generation (e.g. "rolling joyfully through morning grass, tail sweeping wide arcs"), ≤ 20 words
- "narrativeEn": poetic witnessing line, ≤ 15 words, no period
- "narrativeZh": 现在进行时, 诗意, ≤ 20 字, 不加句号
- Tone: warm witness, never sad, never explaining

Return ONLY valid JSON (no markdown):
{"actionEn":"...","narrativeEn":"...","narrativeZh":"..."}`,
        },
      ],
      max_tokens: 150,
    },
    15_000
  ) as { choices?: Array<{ message?: { content?: string } }> };

  const raw = json.choices?.[0]?.message?.content ?? "{}";
  const cleaned = raw.replace(/```json?\n?/g, "").replace(/```/g, "").trim();
  try {
    return JSON.parse(cleaned);
  } catch {
    // Regex fallback for malformed JSON
    const action  = cleaned.match(/"actionEn"\s*:\s*"([^"]+)"/)?.[1];
    const narEn   = cleaned.match(/"narrativeEn"\s*:\s*"([^"]+)"/)?.[1];
    const narZh   = cleaned.match(/"narrativeZh"\s*:\s*"([^"]+)"/)?.[1];
    return {
      actionEn:    action  ?? `${petName} running joyfully through the meadow`,
      narrativeEn: narEn   ?? `${petName} is here, in the light`,
      narrativeZh: narZh   ?? `${petName} 正奔跑在阳光里`,
    };
  }
}

// ---------------------------------------------------------------------------
// Mock narratives
// ---------------------------------------------------------------------------

const MOCK_NARRATIONS = [
  { actionEn: "rolling joyfully through morning grass, tail sweeping wide arcs",          narrativeEn: "rolling through morning grass, tail catching light",     narrativeZh: "在晨光里打滚，尾巴扫过草尖" },
  { actionEn: "sitting perfectly still, watching a butterfly land nearby",                 narrativeEn: "watching a butterfly land, perfectly still",             narrativeZh: "一只蝴蝶停下来，TA 屏住了呼吸" },
  { actionEn: "trotting along a sunlit path, ears lifted by a gentle breeze",             narrativeEn: "trotting along the path, ears lifted by the breeze",     narrativeZh: "小跑在小径上，耳朵被风掀起" },
  { actionEn: "curling up in a warm patch of afternoon sunlight and stretching lazily",   narrativeEn: "napping in the warmest patch of afternoon sun",          narrativeZh: "睡在下午最暖的那一块阳光里" },
  { actionEn: "splashing playfully through a shallow stream, bounding side to side",      narrativeEn: "splashing through the stream, joyfully unaware",         narrativeZh: "踩着溪水，高兴得忘记了一切" },
  { actionEn: "bounding through tall golden grass, leaping with each stride",             narrativeEn: "running with the wind, free and unhurried",              narrativeZh: "迎着风跑，自由又不慌不忙" },
  { actionEn: "sniffing curiously along a mossy stone path, tail wagging steadily",       narrativeEn: "discovering something small and wonderful in the grass",  narrativeZh: "在草丛里发现了一件小小的奇迹" },
  { actionEn: "playfully tossing a pinecone into the air and catching it",                narrativeEn: "playing with a fallen pinecone, utterly content",        narrativeZh: "玩着一颗松果，心满意足" },
  { actionEn: "lying peacefully under a tree, watching leaves drift slowly down",         narrativeEn: "lying under the old oak, listening to the leaves",       narrativeZh: "躺在老橡树下，听叶子讲话" },
  { actionEn: "sitting at the hilltop, gazing peacefully at the golden horizon",          narrativeEn: "looking out at the golden hour, soft-eyed and content",  narrativeZh: "看着金色黄昏，眼神柔和满足" },
];

function mockNarrative(scene: Scene, petName: string) {
  const idx = parseInt(scene.id.replace(/\D/g, "") || "0", 10) % MOCK_NARRATIONS.length;
  const pick = MOCK_NARRATIONS[idx];
  return {
    actionEn: `${petName} ${pick.actionEn}`,
    narrativeEn: `${petName} is ${pick.narrativeEn}`,
    narrativeZh: `${petName} 正在${pick.narrativeZh}`,
  };
}

function delay(ms: number) {
  return new Promise((r) => setTimeout(r, ms));
}

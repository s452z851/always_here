import { NextRequest, NextResponse } from "next/server";
import { arkFetch, isMockMode, isVisionDegraded, MODELS } from "@/lib/byteplus-client";
import { type PetPersonality } from "@/lib/types";

/**
 * POST /api/extract-personality
 * Body: { name: string, description: string, photoUrls?: string[] }
 * Returns: { personality: PetPersonality }
 *
 * Uses Seed 2.0 Pro (vision-capable) to analyse the pet's photos and description,
 * producing a structured personality profile that drives all downstream generation.
 * This is the "understanding" layer of the agentic pipeline.
 */
export async function POST(req: NextRequest) {
  try {
    const { name, description, photoUrls = [] }:
      { name: string; description: string; photoUrls?: string[] } = await req.json();

    if (!name || !description) {
      return NextResponse.json({ message: "name and description are required." }, { status: 400 });
    }

    if (isMockMode) {
      await delay(600);
      return NextResponse.json({ personality: mockPersonality(name, description) });
    }

    const personality = await extractPersonality({ name, description, photoUrls });
    return NextResponse.json({ personality });
  } catch (err: unknown) {
    const message = err instanceof Error ? err.message : "Personality extraction failed.";
    return NextResponse.json({ message }, { status: 500 });
  }
}

// ---------------------------------------------------------------------------
// Real API call — Seed 2.0 Pro with optional vision
// ---------------------------------------------------------------------------

async function extractPersonality({
  name, description, photoUrls,
}: {
  name: string;
  description: string;
  photoUrls: string[];
}): Promise<PetPersonality> {
  // Build message content — attach up to 3 photos for visual analysis if available
  type ContentPart =
    | { type: "text"; text: string }
    | { type: "image_url"; image_url: { url: string } };

  const contentParts: ContentPart[] = [];

  // Add photos (up to 3) for visual analysis — skip if vision endpoint not configured
  const photos = isVisionDegraded ? [] : photoUrls.slice(0, 3);
  for (const url of photos) {
    contentParts.push({ type: "image_url", image_url: { url } });
  }

  contentParts.push({
    type: "text",
    text: `You are an AI agent building a memorial profile for a beloved pet.

Pet name: ${name}
Owner's description: ${description}
${photos.length > 0 ? `Photos provided: ${photos.length} photo(s) attached above.` : "No photos provided — use the description only."}

Analyse everything available and return a structured JSON personality profile.
Be warm, specific, and grounded in the actual details provided.

Return ONLY valid JSON (no markdown, no explanation):
{
  "breed": "<breed or mix, e.g. 'Golden Retriever' or 'mixed breed, terrier-like'>",
  "size": "<small|medium|large>",
  "energyLevel": "<calm|moderate|energetic>",
  "favoriteActivities": ["<activity 1>", "<activity 2>", "<activity 3>"],
  "personalityTraits": ["<trait 1>", "<trait 2>", "<trait 3>"],
  "coatDescription": "<colour, texture, length — used for image generation prompts>",
  "quirks": "<one distinctive behaviour or habit that made them unique>"
}`,
  });

  const json = await arkFetch(
    "/chat/completions",
    {
      model: MODELS.SEED_2_PRO,
      messages: [{ role: "user", content: contentParts }],
      max_tokens: 300,
    },
    20_000
  ) as { choices?: Array<{ message?: { content?: string } }> };

  const raw = json.choices?.[0]?.message?.content ?? "{}";
  const parsed = JSON.parse(
    raw.replace(/```json?\n?/g, "").replace(/```/g, "").trim()
  ) as Partial<PetPersonality>;

  // Ensure all fields have sensible defaults
  return {
    breed:               parsed.breed              ?? "mixed breed",
    size:                parsed.size               ?? "medium",
    energyLevel:         parsed.energyLevel        ?? "moderate",
    favoriteActivities:  parsed.favoriteActivities ?? ["running", "playing fetch", "exploring"],
    personalityTraits:   parsed.personalityTraits  ?? ["loving", "playful", "curious"],
    coatDescription:     parsed.coatDescription    ?? description.slice(0, 80),
    quirks:              parsed.quirks             ?? "always full of joy",
  };
}

// ---------------------------------------------------------------------------
// Mock
// ---------------------------------------------------------------------------

function mockPersonality(name: string, description: string): PetPersonality {
  const lower = description.toLowerCase();
  const isCalm = /calm|gentle|quiet|lazy|sleepy/.test(lower);
  const isEnergetic = /energetic|hyper|active|playful|bouncy/.test(lower);

  return {
    breed: lower.includes("retriever") ? "Golden Retriever"
         : lower.includes("labrador")  ? "Labrador"
         : lower.includes("poodle")    ? "Poodle"
         : lower.includes("husky")     ? "Husky"
         : "Mixed breed",
    size: lower.includes("small") || lower.includes("tiny") ? "small"
        : lower.includes("large") || lower.includes("big")  ? "large"
        : "medium",
    energyLevel: isCalm ? "calm" : isEnergetic ? "energetic" : "moderate",
    favoriteActivities: ["chasing butterflies", "rolling in grass", "splashing in puddles"],
    personalityTraits: ["loving", "curious", "joyful"],
    coatDescription: description.slice(0, 80),
    quirks: `${name} always found the sunniest spot to rest`,
  };
}

function delay(ms: number) {
  return new Promise(r => setTimeout(r, ms));
}

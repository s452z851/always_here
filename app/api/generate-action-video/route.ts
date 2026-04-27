import { NextRequest, NextResponse } from "next/server";
import { generateActionVideo, isFalMockMode } from "@/lib/fal-client";

// App Router: set max duration so Seedance has up to 5 min to respond
export const maxDuration = 310;

/**
 * POST /api/generate-action-video
 * Body: { petImageUrl: string, actionDescription: string }
 * Returns: { videoUrl: string }
 *
 * Calls Seedance 2.0 to animate the pet portrait with a specific action.
 * The visual style inherits from the portrait — no extra style prompting needed.
 */
export async function POST(req: NextRequest) {
  try {
    const {
      petImageUrl,
      actionDescription,
      petDescription,
    }: { petImageUrl: string; actionDescription: string; petDescription?: string } = await req.json();

    const seedanceImageUrl = petImageUrl;

    if (!petImageUrl || !actionDescription) {
      return NextResponse.json(
        { message: "petImageUrl and actionDescription are required." },
        { status: 400 }
      );
    }

    if (isFalMockMode) {
      await delay(2000);
      return NextResponse.json({ videoUrl: null, mock: true });
    }

    // Guard: if petImageUrl is a remote URL (not a data URI), verify it is still
    // reachable before handing it to Seedance. An expired fal.ai CDN URL causes
    // Seedance to silently fall back to a generic/random subject — completely
    // different from the intended pet.
    if (!seedanceImageUrl.startsWith("data:")) {
      try {
        const check = await fetch(seedanceImageUrl, { method: "HEAD" });
        if (!check.ok) {
          return NextResponse.json(
            { message: "Pet image URL has expired. Please start a new story to regenerate the portrait." },
            { status: 422 }
          );
        }
      } catch {
        // Network error — proceed anyway and let Seedance fail naturally
      }
    }

    const { videoUrl } = await generateActionVideo({ petImageUrl: seedanceImageUrl, actionDescription, petDescription });
    return NextResponse.json({ videoUrl });
  } catch (err: unknown) {
    const message = err instanceof Error ? err.message : "Video generation failed.";
    return NextResponse.json({ message }, { status: 500 });
  }
}

function delay(ms: number) {
  return new Promise((r) => setTimeout(r, ms));
}

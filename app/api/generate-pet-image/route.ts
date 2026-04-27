import { NextRequest, NextResponse } from "next/server";
import { generatePetImage, isFalMockMode } from "@/lib/fal-client";

/**
 * POST /api/generate-pet-image
 * Body: { photoUrl: string, description: string }
 * Returns: { imageUrl: string }
 *
 * Calls gpt-image-2/edit to stylise the user's pet photo into a
 * children's-book illustration portrait. The returned URL becomes
 * the permanent subject reference for all downstream generations.
 */
export async function POST(req: NextRequest) {
  try {
    const { photoUrl, description }: { photoUrl: string; description: string } =
      await req.json();

    if (!photoUrl || !description) {
      return NextResponse.json(
        { message: "photoUrl and description are required." },
        { status: 400 }
      );
    }

    if (isFalMockMode) {
      // Return a warm placeholder so the UI still works without a key
      await delay(1500);
      return NextResponse.json({
        imageUrl: `https://placehold.co/512x512/f5e6d3/8B6347?text=${encodeURIComponent(description.slice(0, 20))}`,
        mock: true,
      });
    }

    const { imageUrl } = await generatePetImage({ photoUrl, description });

    // Convert the fal.ai CDN URL to a base64 data URI.
    // fal.ai CDN URLs expire (~1 hour); a data URI is permanent and is safe to
    // store in localStorage and pass to Seedance 2.0 as image_url indefinitely.
    let persistentImageUrl = imageUrl;
    try {
      const imgRes = await fetch(imageUrl);
      if (imgRes.ok) {
        const buffer = await imgRes.arrayBuffer();
        const b64 = Buffer.from(buffer).toString("base64");
        const contentType = imgRes.headers.get("content-type") ?? "image/png";
        persistentImageUrl = `data:${contentType};base64,${b64}`;
      }
    } catch {
      // Conversion failed — fall back to the raw URL (still usable within the session)
    }

    return NextResponse.json({ imageUrl: persistentImageUrl });
  } catch (err: unknown) {
    const message = err instanceof Error ? err.message : "Image generation failed.";
    return NextResponse.json({ message }, { status: 500 });
  }
}

function delay(ms: number) {
  return new Promise((r) => setTimeout(r, ms));
}

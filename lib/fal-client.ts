/**
 * lib/fal-client.ts
 *
 * Server-side fal.ai wrapper for image + video generation.
 * Import ONLY inside API Routes — never in client components.
 */

import { fal } from "@fal-ai/client";

const FAL_KEY = process.env.FAL_KEY ?? "";

export const isFalMockMode = !FAL_KEY || FAL_KEY === "PLACEHOLDER_FILL_LATER";

if (!isFalMockMode) {
  fal.config({ credentials: FAL_KEY });
}

// ── Style anchor ─────────────────────────────────────────────────────────────
export const STYLE_SUFFIX =
  "children's book illustration style, soft gouache painting, " +
  "warm pastel colors, fluffy fur texture, gentle healing atmosphere, " +
  "cozy and tender, no harsh lines, no text";

// ── gpt-image-2 — generate stylised pet portrait ─────────────────────────────

export interface GeneratePetImageInput {
  photoUrl: string;
  description: string;
}

export interface GeneratePetImageResult {
  imageUrl: string;
}

export async function generatePetImage(
  input: GeneratePetImageInput
): Promise<GeneratePetImageResult> {
  const prompt =
    `Transform this pet photo into a portrait. ` +
    `The pet: ${input.description}. ` +
    `${STYLE_SUFFIX}. ` +
    `Keep the pet's distinctive features, breed, and color accurate. ` +
    `Full body portrait, soft background, centered composition.`;

  // fal.ai image_urls must be HTTP URLs — upload data URI to fal storage first
  const imageUrl = await resolveImageUrl(input.photoUrl);

  const result = await fal.subscribe("openai/gpt-image-2/edit", {
    input: {
      prompt,
      image_urls: [imageUrl],
      quality: "high",
      image_size: "square_hd",
      num_images: 1,
      output_format: "png",
    },
  }) as { data: { images: Array<{ url: string }> } };

  const resultImageUrl = result.data?.images?.[0]?.url;
  if (!resultImageUrl) throw new Error("gpt-image-2 returned no image");

  return { imageUrl: resultImageUrl };
}

// ── Shared helper: upload data URI to fal storage → HTTP URL ─────────────────
async function resolveImageUrl(urlOrDataUri: string): Promise<string> {
  if (!urlOrDataUri.startsWith("data:")) return urlOrDataUri;
  const [header, b64] = urlOrDataUri.split(",");
  const mime = header.match(/data:([^;]+)/)?.[1] ?? "image/jpeg";
  const buffer = Buffer.from(b64, "base64");
  const blob = new Blob([buffer], { type: mime });
  const file = new File([blob], "image.jpg", { type: mime });
  return fal.storage.upload(file);
}

// ── Seedance 2.0 — animate pet portrait ──────────────────────────────────────

export interface GenerateActionVideoInput {
  petImageUrl: string;
  actionDescription: string;
  /** Visual anchor — breed + coat description from personality extraction */
  petDescription?: string;
}

export interface GenerateActionVideoResult {
  videoUrl: string;
}

export async function generateActionVideo(
  input: GenerateActionVideoInput
): Promise<GenerateActionVideoResult> {
  const visualAnchor = input.petDescription
    ? `The animal is a ${input.petDescription}. Maintain its exact appearance, fur color, markings, and body shape throughout the entire clip. `
    : "";

  const prompt =
    `${visualAnchor}` +
    `The pet is ${input.actionDescription}. ` +
    `The pet is actively moving throughout the entire clip — never standing still, never sitting, never looking at the camera. ` +
    `Wide establishing shot: pet occupies no more than 15% of the frame height, seen from a distance as a small figure in a large open landscape. ` +
    `Candid wildlife-style framing. Fluid continuous motion with no pauses. ` +
    `Animate this illustration faithfully — preserve the exact art style, character design, colors, and fur texture from the first frame. ` +
    `Soft warm natural light. No scene cut. No camera zoom.`;

  const imageUrl = await resolveImageUrl(input.petImageUrl);

  const result = await Promise.race([
    fal.subscribe("bytedance/seedance-2.0/image-to-video", {
      input: {
        image_url: imageUrl,
        prompt,
        duration: "5",
        resolution: "720p",
        aspect_ratio: "16:9",
        generate_audio: false,
      },
    }),
    new Promise((_, reject) =>
      setTimeout(() => reject(new Error("Seedance timeout after 300s")), 300_000)
    ),
  ]) as { data: { video: { url: string } } };

  const videoUrl = result.data?.video?.url;
  if (!videoUrl) throw new Error("Seedance 2.0 returned no video");

  return { videoUrl };
}

// ── Seedance 2.0 — short conversational response video ───────────────────────

export interface GenerateResponseVideoInput {
  petImageUrl: string;
  actionDescription: string;
  petDescription?: string;
}

export async function generateResponseVideo(
  input: GenerateResponseVideoInput
): Promise<GenerateActionVideoResult> {
  const visualAnchor = input.petDescription
    ? `The animal is a ${input.petDescription}. Maintain its exact appearance, fur color, markings, and body shape throughout. `
    : "";

  const prompt =
    `${visualAnchor}` +
    `The pet is ${input.actionDescription}. ` +
    `Medium shot — the pet is clearly visible and expressive, filling about 40% of the frame. ` +
    `Warm, intimate framing. Gentle continuous motion, fluid and natural. ` +
    `Animate this illustration faithfully — preserve the exact art style, character design, colors, and fur texture from the first frame. ` +
    `Soft warm natural light. No scene cut.`;

  const imageUrl = await resolveImageUrl(input.petImageUrl);

  const result = await Promise.race([
    fal.subscribe("bytedance/seedance-2.0/image-to-video", {
      input: {
        image_url: imageUrl,
        prompt,
        duration: "5",
        resolution: "720p",
        aspect_ratio: "16:9",
        generate_audio: false,
      },
    }),
    new Promise((_, reject) =>
      setTimeout(() => reject(new Error("Seedance timeout after 300s")), 300_000)
    ),
  ]) as { data: { video: { url: string } } };

  const videoUrl = result.data?.video?.url;
  if (!videoUrl) throw new Error("Seedance 2.0 returned no video for response");

  return { videoUrl };
}

// ── Flux Schnell — generate scene background illustration ────────────────────

export interface GenerateSceneImageInput {
  prompt: string;
  aspectRatio?: "1:1" | "16:9" | "4:3";
}

export interface GenerateSceneImageResult {
  imageUrl: string;
}

export async function generateSceneImageFal(
  input: GenerateSceneImageInput
): Promise<GenerateSceneImageResult> {
  const [width, height] =
    input.aspectRatio === "1:1" ? [1024, 1024] :
    input.aspectRatio === "4:3" ? [1024, 768]  :
                                  [1280, 720];

  const result = await Promise.race([
    fal.run("fal-ai/flux/schnell", {
      input: {
        prompt:               input.prompt,
        image_size:           { width, height },
        num_inference_steps:  4,
        num_images:           1,
      },
    }),
    new Promise((_, reject) =>
      setTimeout(() => reject(new Error("Scene image timeout after 60s")), 60_000)
    ),
  ]) as { data: { images: Array<{ url: string }> } };

  const imageUrl = result.data?.images?.[0]?.url;
  if (!imageUrl) throw new Error("Flux returned no scene image");
  return { imageUrl };
}

"use client";

import { useState, useCallback } from "react";
import { useRouter } from "next/navigation";
import Link from "next/link";
import Image from "next/image";
import { type EternalProfile, type PetPersonality, STORAGE_KEYS } from "@/lib/types";

type Phase = "form" | "analyzing" | "generating" | "preview";

// Personality trait badge colours
const TRAIT_COLORS = [
  "bg-amber-100 text-amber-800",
  "bg-rose-100 text-rose-800",
  "bg-sky-100 text-sky-800",
  "bg-emerald-100 text-emerald-800",
  "bg-violet-100 text-violet-800",
  "bg-orange-100 text-orange-800",
];

export default function OnboardingPage() {
  const router = useRouter();

  // ── Form state ────────────────────────────────────────────────────────────
  const [phase, setPhase]             = useState<Phase>("form");
  const [photos, setPhotos]           = useState<File[]>([]);
  const [photoPreviews, setPhotoPreviews] = useState<string[]>([]);
  const [name, setName]               = useState("");
  const [description, setDescription] = useState("");
  const [dragOver, setDragOver]       = useState(false);
  const [error, setError]             = useState("");

  // ── Result state ──────────────────────────────────────────────────────────
  const [personality, setPersonality] = useState<PetPersonality | null>(null);
  const [generatedImageUrl, setGeneratedImageUrl] = useState("");
  const [primaryPhotoDataUrl, setPrimaryPhotoDataUrl] = useState("");

  // ── Photo handling ────────────────────────────────────────────────────────
  const addFiles = useCallback((files: FileList | null) => {
    if (!files) return;
    const valid = Array.from(files).filter(f => f.type.startsWith("image/"));
    if (!valid.length) return;
    setPhotos(prev => {
      const combined = [...prev, ...valid].slice(0, 5); // max 5 photos
      return combined;
    });
    valid.forEach(file => {
      const url = URL.createObjectURL(file);
      setPhotoPreviews(prev => [...prev, url].slice(0, 5));
    });
  }, []);

  const removePhoto = (idx: number) => {
    setPhotos(prev => prev.filter((_, i) => i !== idx));
    setPhotoPreviews(prev => prev.filter((_, i) => i !== idx));
  };

  const handleDrop = useCallback(
    (e: React.DragEvent) => {
      e.preventDefault();
      setDragOver(false);
      addFiles(e.dataTransfer.files);
    },
    [addFiles]
  );

  // ── Convert file to data URL ──────────────────────────────────────────────
  function fileToDataUrl(file: File): Promise<string> {
    return new Promise(resolve => {
      const reader = new FileReader();
      reader.onload = e => resolve(e.target?.result as string);
      reader.readAsDataURL(file);
    });
  }

  // ── Main generation flow ──────────────────────────────────────────────────
  const handleGenerate = async () => {
    setError("");
    if (!photos.length) return setError("Please add at least one photo.");
    if (!name.trim())   return setError("Please tell us their name.");
    if (!description.trim()) return setError("Please describe who they were.");

    // ── Phase 1: Analyze personality ─────────────────────────────────────────
    setPhase("analyzing");

    let extractedPersonality: PetPersonality | null = null;
    try {
      const photoUrls = await Promise.all(photos.map(fileToDataUrl));
      const res = await fetch("/api/extract-personality", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ name: name.trim(), description: description.trim(), photoUrls }),
      });
      const data: { personality?: PetPersonality } = res.ok ? await res.json() : {};
      extractedPersonality = data.personality ?? null;
    } catch {
      // Personality extraction is best-effort
    }
    setPersonality(extractedPersonality);

    // ── Phase 2: Generate portrait ────────────────────────────────────────────
    setPhase("generating");

    try {
      const primaryPhotoUrl = await fileToDataUrl(photos[0]);
      setPrimaryPhotoDataUrl(primaryPhotoUrl);
      const res = await fetch("/api/generate-pet-image", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          photoUrl: primaryPhotoUrl,
          description: extractedPersonality
            ? `${description.trim()}. ${extractedPersonality.coatDescription}`
            : description.trim(),
        }),
      });

      const data: { imageUrl?: string; message?: string } = await res.json();
      if (!res.ok || !data.imageUrl) throw new Error(data.message ?? "Generation failed.");

      setGeneratedImageUrl(data.imageUrl);
      setPhase("preview");
    } catch (err: unknown) {
      setError(err instanceof Error ? err.message : "Something went wrong.");
      setPhase("form");
    }
  };

  // ── Confirm and enter pet space ───────────────────────────────────────────
  const handleConfirm = () => {
    const profile: EternalProfile = {
      name: name.trim(),
      description: description.trim(),
      petImageUrl: generatedImageUrl,
      ...(primaryPhotoDataUrl ? { originalPhotoUrl: primaryPhotoDataUrl } : {}),
      createdAt: new Date().toISOString(),
      ...(personality ? { personality } : {}),
    };
    localStorage.setItem(STORAGE_KEYS.profile, JSON.stringify(profile));
    router.push("/journal");
  };

  const handleRetry = () => {
    setGeneratedImageUrl("");
    setPhase("form");
  };

  // ── Render ────────────────────────────────────────────────────────────────
  return (
    <main className="min-h-screen px-6 py-12 bg-[#FDFAF7]">
      <nav className="max-w-xl mx-auto mb-12 flex items-center justify-between">
        <Link href="/" className="font-serif text-lg text-foreground/60 hover:text-foreground/80 transition-colors">
          Always Here
        </Link>
      </nav>

      {/* ── Phase: Form ──────────────────────────────────────────────────── */}
      {phase === "form" && (
        <div className="max-w-xl mx-auto space-y-10 animate-fade-in-up">
          <div className="space-y-2">
            <h1 className="font-serif text-4xl md:text-5xl font-semibold text-foreground">
              Tell us about them.
            </h1>
            <p className="text-muted-foreground text-lg font-light">
              A few photos and some words — our AI will understand who they were.
            </p>
          </div>

          {/* Photo upload — up to 5 */}
          <div className="space-y-3">
            <label className="block text-xs font-medium text-foreground/50 uppercase tracking-widest">
              Their photos <span className="text-muted-foreground/40 normal-case font-normal">(up to 5)</span>
            </label>

            {/* Photo grid */}
            {photoPreviews.length > 0 && (
              <div className="grid grid-cols-3 gap-2 mb-3">
                {photoPreviews.map((src, i) => (
                  <div key={i} className="relative aspect-square rounded-2xl overflow-hidden group">
                    {/* eslint-disable-next-line @next/next/no-img-element */}
                    <img src={src} alt="" className="w-full h-full object-cover" />
                    <button
                      onClick={() => removePhoto(i)}
                      className="absolute top-1.5 right-1.5 w-6 h-6 rounded-full bg-black/50 text-white text-xs flex items-center justify-center opacity-0 group-hover:opacity-100 transition-opacity"
                    >
                      ×
                    </button>
                    {i === 0 && (
                      <span className="absolute bottom-1.5 left-1.5 text-[10px] bg-black/40 text-white px-1.5 py-0.5 rounded-full">
                        Primary
                      </span>
                    )}
                  </div>
                ))}
              </div>
            )}

            {/* Drop zone */}
            {photoPreviews.length < 5 && (
              <div
                onDrop={handleDrop}
                onDragOver={e => { e.preventDefault(); setDragOver(true); }}
                onDragLeave={() => setDragOver(false)}
                onClick={() => document.getElementById("file-input")?.click()}
                className={`
                  relative border-2 border-dashed rounded-3xl cursor-pointer p-8
                  transition-all duration-300
                  ${dragOver
                    ? "border-foreground/40 bg-amber-50/50 scale-[1.01]"
                    : "border-border/60 bg-card/50 hover:border-foreground/25 hover:bg-amber-50/20"
                  }
                `}
              >
                <input
                  id="file-input"
                  type="file"
                  accept="image/*"
                  multiple
                  className="sr-only"
                  onChange={e => addFiles(e.target.files)}
                />
                <div className="text-center space-y-2">
                  <div className="text-3xl opacity-30">🐾</div>
                  <p className="text-foreground/50 text-sm">
                    {photoPreviews.length > 0 ? "Add more photos" : "Drop photos here, or click to browse"}
                  </p>
                  <p className="text-muted-foreground text-xs">
                    JPG, PNG, HEIC · More photos = better AI understanding
                  </p>
                </div>
              </div>
            )}
          </div>

          {/* Name */}
          <div className="space-y-3">
            <label className="block font-serif text-xl text-foreground">
              What&rsquo;s their name?
            </label>
            <input
              type="text"
              value={name}
              onChange={e => setName(e.target.value)}
              placeholder="e.g. Mochi, Luna, Biscuit..."
              className="w-full px-5 py-4 rounded-2xl bg-card border border-border/60 text-foreground placeholder:text-muted-foreground/40 focus:outline-none focus:ring-2 focus:ring-ring/30 transition-all text-base"
            />
          </div>

          {/* Description */}
          <div className="space-y-3">
            <label className="block font-serif text-xl text-foreground">
              Who were they?
            </label>
            <textarea
              value={description}
              onChange={e => setDescription(e.target.value)}
              placeholder="e.g. A golden retriever with honey-colored fur who greeted every stranger like an old friend. Loved chasing tennis balls and always had to carry a toy to greet guests..."
              rows={4}
              className="w-full px-5 py-4 rounded-2xl bg-card border border-border/60 text-foreground placeholder:text-muted-foreground/40 focus:outline-none focus:ring-2 focus:ring-ring/30 transition-all text-base resize-none"
            />
            <p className="text-xs text-muted-foreground/50">
              Describe their breed, colour, personality, and favourite activities — the AI uses this to understand who they truly were.
            </p>
          </div>

          {error && (
            <p className="text-sm text-rose-400/80 bg-rose-50 px-4 py-3 rounded-2xl">{error}</p>
          )}

          <div className="pb-16">
            <button
              onClick={handleGenerate}
              className="w-full py-5 bg-foreground text-background rounded-full text-base font-medium tracking-wide hover:bg-foreground/85 transition-all duration-300 hover:scale-[1.01] active:scale-[0.99]"
            >
              Understand & paint their portrait
            </button>
          </div>
        </div>
      )}

      {/* ── Phase: Analyzing personality ─────────────────────────────────── */}
      {phase === "analyzing" && (
        <div className="max-w-xl mx-auto flex flex-col items-center justify-center min-h-[60vh] space-y-8 animate-fade-in-up">
          <div className="relative w-20 h-20">
            <div className="absolute inset-0 rounded-full bg-sky-200/60 animate-ping" />
            <div className="absolute inset-2 rounded-full bg-sky-300/80 animate-pulse" />
            <div className="absolute inset-4 rounded-full bg-sky-400 flex items-center justify-center text-white text-lg">
              🧠
            </div>
          </div>
          <div className="text-center space-y-2">
            <p className="font-serif text-2xl text-foreground">Getting to know {name}…</p>
            <p className="text-muted-foreground text-base font-light">
              Our AI is analysing their personality from your photos and description.
            </p>
          </div>
          <div className="flex gap-1.5">
            {["Breed", "Personality", "Activities", "Character"].map((label, i) => (
              <span
                key={label}
                className="text-xs px-2.5 py-1 rounded-full bg-foreground/8 text-foreground/40 animate-gentle-pulse"
                style={{ animationDelay: `${i * 0.3}s` }}
              >
                {label}
              </span>
            ))}
          </div>
        </div>
      )}

      {/* ── Phase: Generating portrait ────────────────────────────────────── */}
      {phase === "generating" && (
        <div className="max-w-xl mx-auto flex flex-col items-center justify-center min-h-[60vh] space-y-8 animate-fade-in-up">
          <div className="relative w-24 h-24">
            <div className="absolute inset-0 rounded-full bg-amber-200/60 animate-ping" />
            <div className="absolute inset-2 rounded-full bg-amber-300/80 animate-pulse" />
            <div className="absolute inset-4 rounded-full bg-amber-400" />
          </div>

          {/* Show personality card while portrait generates */}
          {personality && (
            <div className="w-full max-w-sm bg-white/80 rounded-3xl p-5 space-y-3 border border-border/30 shadow-sm">
              <p className="text-xs text-muted-foreground/50 uppercase tracking-widest">
                {name}&rsquo;s personality profile
              </p>
              <p className="font-serif text-lg text-foreground">{personality.breed}</p>
              <div className="flex flex-wrap gap-1.5">
                {personality.personalityTraits.map((t, i) => (
                  <span key={t} className={`text-xs px-2.5 py-0.5 rounded-full font-medium ${TRAIT_COLORS[i % TRAIT_COLORS.length]}`}>
                    {t}
                  </span>
                ))}
              </div>
              <p className="text-xs text-muted-foreground/60 italic">&ldquo;{personality.quirks}&rdquo;</p>
            </div>
          )}

          <div className="text-center space-y-2">
            <p className="font-serif text-2xl text-foreground">
              Painting {name}&rsquo;s portrait&hellip;
            </p>
            <p className="text-muted-foreground text-base font-light">
              About 20–30 seconds.
            </p>
          </div>
        </div>
      )}

      {/* ── Phase: Preview ────────────────────────────────────────────────── */}
      {phase === "preview" && generatedImageUrl && (
        <div className="max-w-xl mx-auto space-y-8 animate-fade-in-up">
          <div className="space-y-2 text-center">
            <h2 className="font-serif text-3xl md:text-4xl font-semibold text-foreground">
              Is this {name}?
            </h2>
            <p className="text-muted-foreground font-light">
              This portrait will live in their parallel world.
            </p>
          </div>

          {/* Generated portrait */}
          <div className="rounded-3xl overflow-hidden shadow-xl aspect-square relative">
            <Image src={generatedImageUrl} alt={`Portrait of ${name}`} fill className="object-cover" unoptimized />
          </div>

          {/* Personality summary */}
          {personality && (
            <div className="bg-white/70 rounded-3xl p-5 space-y-3 border border-border/20">
              <p className="text-xs text-muted-foreground/50 uppercase tracking-widest">
                What our AI understood about {name}
              </p>
              <div className="grid grid-cols-2 gap-3 text-sm">
                <div>
                  <p className="text-muted-foreground/50 text-xs">Breed</p>
                  <p className="text-foreground/80">{personality.breed}</p>
                </div>
                <div>
                  <p className="text-muted-foreground/50 text-xs">Energy</p>
                  <p className="text-foreground/80 capitalize">{personality.energyLevel}</p>
                </div>
              </div>
              <div>
                <p className="text-muted-foreground/50 text-xs mb-1.5">Favourite activities</p>
                <div className="flex flex-wrap gap-1.5">
                  {personality.favoriteActivities.map((a, i) => (
                    <span key={a} className={`text-xs px-2.5 py-0.5 rounded-full font-medium ${TRAIT_COLORS[i % TRAIT_COLORS.length]}`}>
                      {a}
                    </span>
                  ))}
                </div>
              </div>
              <p className="text-xs text-muted-foreground/50 italic border-t border-border/20 pt-3">
                &ldquo;{personality.quirks}&rdquo;
              </p>
            </div>
          )}

          {/* Actions */}
          <div className="flex flex-col gap-3 pb-16">
            <button
              onClick={handleConfirm}
              className="w-full py-5 bg-foreground text-background rounded-full text-base font-medium tracking-wide hover:bg-foreground/85 transition-all duration-300 hover:scale-[1.01] active:scale-[0.99]"
            >
              Yes, open their world
            </button>
            <button
              onClick={handleRetry}
              className="w-full py-4 text-muted-foreground text-base hover:text-foreground transition-colors"
            >
              Try again
            </button>
          </div>
        </div>
      )}
    </main>
  );
}

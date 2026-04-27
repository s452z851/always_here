"use client";

import { useEffect, useState, useRef, useCallback } from "react";
import { useRouter } from "next/navigation";
import Image from "next/image";
import {
  STORAGE_KEYS,
  SCENE_LIBRARY,
  pickPetAction,
  type EternalProfile,
  type Scene,
  type JournalEntry,
  type PetMessage,
} from "@/lib/types";

// ────────────────────────────────────────────────────────────────────────────
// Fallback narratives — shown when the narration API is unavailable
// ────────────────────────────────────────────────────────────────────────────
const FALLBACK_NARRATIVES = [
  {
    zh: "正在某个温柔的角落，安然地晒着太阳",
    en: "resting in a gentle corner, soaking up the warmth of the sun",
    actionEn: "lying still in a warm patch of sunlight, breathing slowly, eyes half-closed",
  },
  {
    zh: "踩着光影，在草地上慢悠悠地走着",
    en: "stepping through patches of light, wandering peacefully through the grass",
    actionEn: "trotting slowly through dappled grass, pausing now and then to sniff the ground",
  },
  {
    zh: "闻到了什么好闻的味道，尾巴轻轻地摇",
    en: "catching a sweet scent on the breeze, tail swaying softly",
    actionEn: "lifting nose to the breeze, tail wagging gently from side to side",
  },
  {
    zh: "找到了一块最暖的石头，蜷缩在上面打盹",
    en: "curled up on the warmest stone, drifting in and out of sleep",
    actionEn: "curling into a cozy ball on a warm flat stone, chest rising and falling in a slow rhythm",
  },
  {
    zh: "对着远处的蝴蝶伸了一个长长的懒腰",
    en: "stretching a long, slow stretch toward a butterfly in the distance",
    actionEn: "stretching front paws forward in a slow luxurious stretch, watching a butterfly drift past",
  },
  {
    zh: "在清晨的露水里，留下了一串小小的脚印",
    en: "leaving tiny footprints in the morning dew",
    actionEn: "padding lightly through dewy grass, each step leaving a small bright print behind",
  },
  {
    zh: "听到了什么声音，耳朵微微竖起来了",
    en: "ears perking gently at a faraway sound",
    actionEn: "sitting alert, ears rotating toward a distant sound, head tilting with gentle curiosity",
  },
];

function pickFallback(): { zh: string; en: string; actionEn: string } {
  return FALLBACK_NARRATIVES[Math.floor(Math.random() * FALLBACK_NARRATIVES.length)];
}

// ────────────────────────────────────────────────────────────────────────────
// Warm status messages
// ────────────────────────────────────────────────────────────────────────────
const WAITING_MESSAGES = [
  "马上就来了…",
  "正在赶来的路上…",
  "已经在想你了…",
  "快了，快了…",
  "还有一点点…",
  "今天过得很开心…",
  "闻到你的气息了…",
  "小爪子迈得可快了…",
];

function deriveActivityMessage(narrativeZh: string, petName: string): string {
  const stripped = narrativeZh.startsWith(petName)
    ? narrativeZh.slice(petName.length).trimStart()
    : narrativeZh;

  const mappings: Array<[RegExp, string]> = [
    [/蝴蝶/, "在追一只蝴蝶呢 🦋"],
    [/草地|草丛/, "在草地上撒欢儿"],
    [/太阳|阳光|晒/, "正晒着暖暖的太阳"],
    [/脚印|露水/, "留下了小小的脚印"],
    [/懒腰|伸/, "刚伸了个大懒腰"],
    [/打盹|睡|蜷/, "蜷缩着打了个盹"],
    [/尾巴|摇/, "尾巴摇个不停"],
    [/耳朵|竖/, "耳朵竖得直直的"],
  ];

  for (const [pattern, msg] of mappings) {
    if (pattern.test(stripped)) return msg;
  }

  return stripped.length > 20 ? stripped.slice(0, 20) + "…" : stripped || "正在快乐地玩耍";
}

// ────────────────────────────────────────────────────────────────────────────
// Phase machine
// ────────────────────────────────────────────────────────────────────────────
type Phase =
  | "fog"
  | "watching"
  | "gaze-moment"
  | "window-open"
  | "fully-open";

// ────────────────────────────────────────────────────────────────────────────
// Scene selection helpers
// ────────────────────────────────────────────────────────────────────────────
type TimeOfDay = Scene["timeOfDay"];

function currentTimeOfDay(): TimeOfDay {
  const h = new Date().getHours();
  if (h >= 5  && h < 7)  return "dawn";
  if (h >= 7  && h < 12) return "morning";
  if (h >= 12 && h < 17) return "afternoon";
  if (h >= 17 && h < 19) return "golden-hour";
  if (h >= 19 && h < 21) return "dusk";
  return "night";
}

function pickScene(): Scene {
  const normal = SCENE_LIBRARY.filter(s => !s.isGazeScene);
  const tod = currentTimeOfDay();
  const matched = normal.filter(s => s.timeOfDay === tod);
  if (matched.length > 0) return matched[Math.floor(Math.random() * matched.length)];
  return normal[Math.floor(Math.random() * normal.length)];
}

function getTodayScene(): Scene {
  return pickScene();
}

// ────────────────────────────────────────────────────────────────────────────
// Main page
// ────────────────────────────────────────────────────────────────────────────
export default function JournalPage() {
  const router = useRouter();
  const videoRef = useRef<HTMLVideoElement>(null);
  const audioRef = useRef<HTMLAudioElement>(null);
  const loadStarted = useRef(false);
  const convoEndRef = useRef<HTMLDivElement>(null);

  const [profile, setProfile]         = useState<EternalProfile | null>(null);
  const [scene, setScene]             = useState<Scene | null>(null);
  const [narrativeZh, setNarrativeZh] = useState("");
  const [narrativeEn, setNarrativeEn] = useState("");
  const [videoUrl, setVideoUrl]       = useState<string | null>(null);
  const [sceneImageUrl, setSceneImageUrl] = useState<string | null>(null);
  const [speechUrl, setSpeechUrl]     = useState<string | null>(null);
  const [phase, setPhase]             = useState<Phase>("fog");
  const [dayCount, setDayCount]       = useState(1);
  const [menuOpen, setMenuOpen]       = useState(false);
  const [journalEntries, setJournalEntries] = useState<JournalEntry[]>([]);
  const [loadingMsgIdx, setLoadingMsgIdx]   = useState(0);
  const [statusFadeOut, setStatusFadeOut]   = useState(false);

  // ── Conversation state ──────────────────────────────────────────────────────
  const [convoOpen, setConvoOpen]         = useState(false);
  const [convoInput, setConvoInput]       = useState("");
  const [convoMessages, setConvoMessages] = useState<PetMessage[]>([]);
  const [convoLoading, setConvoLoading]   = useState(false);
  const [convoResponseVideo, setConvoResponseVideo] = useState<string | null>(null);

  // ── Bootstrap ──────────────────────────────────────────────────────────────
  useEffect(() => {
    if (loadStarted.current) return;
    loadStarted.current = true;

    const raw = localStorage.getItem(STORAGE_KEYS.profile);
    if (!raw) { router.push("/"); return; }

    const p: EternalProfile = JSON.parse(raw);
    setProfile(p);

    const diff = Math.floor(
      (Date.now() - new Date(p.createdAt).getTime()) / 86_400_000
    );
    setDayCount(Math.max(1, diff + 1));

    const rawJournal = localStorage.getItem(STORAGE_KEYS.journal);
    if (rawJournal) setJournalEntries(JSON.parse(rawJournal));

    // Restore saved conversation
    const rawConvo = localStorage.getItem(STORAGE_KEYS.conversation);
    if (rawConvo) setConvoMessages(JSON.parse(rawConvo));

    loadScene(p);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  // ── Auto-scroll conversation ───────────────────────────────────────────────
  useEffect(() => {
    convoEndRef.current?.scrollIntoView({ behavior: "smooth" });
  }, [convoMessages, convoLoading]);

  const loadScene = useCallback(async (p: EternalProfile) => {
    const today      = new Date().toISOString().split("T")[0];
    const timePeriod = currentTimeOfDay();

    const cachedDate   = localStorage.getItem(STORAGE_KEYS.todayDate);
    const cachedScene  = localStorage.getItem(STORAGE_KEYS.todayScene);
    const cachedNZh    = localStorage.getItem(STORAGE_KEYS.todayNarrativeZh);
    const cachedNEn    = localStorage.getItem(STORAGE_KEYS.todayNarrativeEn);
    const cachedVideo  = localStorage.getItem(STORAGE_KEYS.todayVideo);
    const cachedSceneImg = localStorage.getItem(STORAGE_KEYS.todaySceneImage);
    const cachedSpeech   = localStorage.getItem(STORAGE_KEYS.todaySpeech);

    // ── Cache hit: same day → restore everything, no API calls ──────────────
    if (cachedDate === today && cachedScene) {
      const found = SCENE_LIBRARY.find(s => s.id === cachedScene);
      if (found) setScene(found);
      if (cachedNZh)    setNarrativeZh(cachedNZh);
      if (cachedNEn)    setNarrativeEn(cachedNEn);
      if (cachedVideo)  setVideoUrl(cachedVideo);
      if (cachedSceneImg) setSceneImageUrl(cachedSceneImg);
      if (cachedSpeech)   setSpeechUrl(cachedSpeech);
      setTimeout(() => setPhase("watching"), 1600);

      // If video or scene image is missing (e.g. failed in a previous session),
      // kick off generation in the background without blocking the UI
      if (!cachedVideo || !cachedSceneImg) {
        const s = found ?? pickScene();
        if (!cachedSceneImg) {
          fetch("/api/generate-scene", {
            method: "POST",
            headers: { "Content-Type": "application/json" },
            body: JSON.stringify({
              personality: p.personality,
              timeOfDay:   s.timeOfDay,
              mood:        s.mood,
              scenePrompt: s.scenePrompt,
            }),
          })
            .then(r => r.ok ? r.json() : {})
            .then((d: { sceneImageUrl?: string | null }) => {
              if (d.sceneImageUrl) {
                setSceneImageUrl(d.sceneImageUrl);
                localStorage.setItem(STORAGE_KEYS.todaySceneImage, d.sceneImageUrl);
              }
            })
            .catch(() => {});
        }
        if (!cachedVideo) {
          const action = pickPetAction(p.personality);
          fetch("/api/generate-action-video", {
            method: "POST",
            headers: { "Content-Type": "application/json" },
            body: JSON.stringify({
              petImageUrl:       p.petImageUrl,
              actionDescription: `${action}, ${s.scenePrompt}`,
              petDescription:    p.personality
                ? `${p.personality.breed}, ${p.personality.coatDescription}`
                : undefined,
            }),
          })
            .then(r => r.ok ? r.json() : {})
            .then((d: { videoUrl?: string | null }) => {
              if (!d.videoUrl) return;
              setVideoUrl(d.videoUrl);
              localStorage.setItem(STORAGE_KEYS.todayVideo, d.videoUrl);
              const latestRaw = localStorage.getItem(STORAGE_KEYS.journal);
              const latest: JournalEntry[] = latestRaw ? JSON.parse(latestRaw) : [];
              const patched = latest.map(e =>
                e.date === today ? { ...e, videoUrl: d.videoUrl! } : e
              );
              localStorage.setItem(STORAGE_KEYS.journal, JSON.stringify(patched));
              setJournalEntries(patched);
            })
            .catch(() => {});
        }
      }
      return;
    }

    // ── Cache miss: full generation pipeline ──────────────────────────────────
    const chosenScene = getTodayScene();
    setScene(chosenScene);
    localStorage.setItem(STORAGE_KEYS.todayDate,       today);
    localStorage.setItem(STORAGE_KEYS.todayTimePeriod, timePeriod);
    localStorage.setItem(STORAGE_KEYS.todayScene,      chosenScene.id);

    const videoAction = pickPetAction(p.personality);
    const fallback    = pickFallback();
    let nEn = `${p.name} is ${fallback.en}`;
    let nZh = `${p.name} ${fallback.zh}`;

    // ── Step 1: narration + scene image in parallel ───────────────────────────
    const [narrateData, sceneData] = await Promise.allSettled([
      fetch("/api/narrate", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ scene: chosenScene, petName: p.name }),
      }).then(r => r.ok ? r.json() : {}),

      fetch("/api/generate-scene", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          personality: p.personality,
          timeOfDay:   chosenScene.timeOfDay,
          mood:        chosenScene.mood,
          scenePrompt: chosenScene.scenePrompt,
        }),
      }).then(r => r.ok ? r.json() : {}),
    ]);

    // Profile guard: abort if user started a new story while awaiting
    {
      const cur = localStorage.getItem(STORAGE_KEYS.profile);
      if (!cur || (JSON.parse(cur) as EternalProfile).createdAt !== p.createdAt) return;
    }

    if (narrateData.status === "fulfilled") {
      const d = narrateData.value as { narrativeEn?: string; narrativeZh?: string };
      nEn = d.narrativeEn ?? nEn;
      nZh = d.narrativeZh ?? nZh;
    }

    if (sceneData.status === "fulfilled") {
      const d = sceneData.value as { sceneImageUrl?: string | null };
      if (d.sceneImageUrl) {
        setSceneImageUrl(d.sceneImageUrl);
        localStorage.setItem(STORAGE_KEYS.todaySceneImage, d.sceneImageUrl);
      }
    }

    setNarrativeEn(nEn);
    setNarrativeZh(nZh);
    localStorage.setItem(STORAGE_KEYS.todayNarrativeZh, nZh);
    localStorage.setItem(STORAGE_KEYS.todayNarrativeEn, nEn);

    // ── Step 2: generate speech narration ─────────────────────────────────────
    fetch("/api/generate-speech", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ text: nZh }),
    })
      .then(r => r.ok ? r.json() : {})
      .then((d: { audioDataUri?: string | null }) => {
        const cur = localStorage.getItem(STORAGE_KEYS.profile);
        if (!cur || (JSON.parse(cur) as EternalProfile).createdAt !== p.createdAt) return;
        if (d.audioDataUri) {
          setSpeechUrl(d.audioDataUri);
          localStorage.setItem(STORAGE_KEYS.todaySpeech, d.audioDataUri);
        }
      })
      .catch(() => {});

    // ── Save journal entry (no videoUrl yet) ──────────────────────────────────
    const entry: JournalEntry = {
      date:        today,
      sceneId:     chosenScene.id,
      narrativeEn: nEn,
      narrativeZh: nZh,
      watchedAt:   new Date().toISOString(),
    };
    const rawJournal = localStorage.getItem(STORAGE_KEYS.journal);
    const prev: JournalEntry[] = rawJournal ? JSON.parse(rawJournal) : [];
    const withoutToday = prev.filter(e => e.date !== today);
    const updated = [entry, ...withoutToday].slice(0, 30);
    localStorage.setItem(STORAGE_KEYS.journal, JSON.stringify(updated));
    setJournalEntries(updated);

    // Lift the mist immediately after narrative is ready
    setTimeout(() => setPhase("watching"), 1600);

    // ── Step 3: generate action video (async, best-effort) ────────────────────
    fetch("/api/generate-action-video", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        petImageUrl:       p.petImageUrl,
        actionDescription: `${videoAction}, ${chosenScene.scenePrompt}`,
        petDescription:    p.personality
          ? `${p.personality.breed}, ${p.personality.coatDescription}`
          : undefined,
      }),
    })
      .then(r => { console.log("[video] route status", r.status); return r.ok ? r.json() : r.json().then((e: unknown) => { console.error("[video] route error", e); return {}; }); })
      .then((d: { videoUrl?: string | null }) => {
        console.log("[video] videoUrl received", d.videoUrl?.slice(0, 80));
        if (!d.videoUrl) return;
        const cur = localStorage.getItem(STORAGE_KEYS.profile);
        if (!cur) return;
        const currentProfile: EternalProfile = JSON.parse(cur);
        if (currentProfile.createdAt !== p.createdAt) return;

        setVideoUrl(d.videoUrl);
        localStorage.setItem(STORAGE_KEYS.todayVideo, d.videoUrl);

        const latestRaw = localStorage.getItem(STORAGE_KEYS.journal);
        const latest: JournalEntry[] = latestRaw ? JSON.parse(latestRaw) : [];
        const patched = latest.map(e =>
          e.date === today ? { ...e, videoUrl: d.videoUrl! } : e
        );
        localStorage.setItem(STORAGE_KEYS.journal, JSON.stringify(patched));
        setJournalEntries(patched);
      })
      .catch(() => {});

  // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  // ── Rotate warm loading messages ─────────────────────────────────────────
  useEffect(() => {
    if (videoUrl || !profile) return;
    const t = setInterval(() => setLoadingMsgIdx(i => i + 1), 2800);
    return () => clearInterval(t);
  }, [videoUrl, profile]);

  // ── Fade out status after video loads ────────────────────────────────────
  useEffect(() => {
    if (!videoUrl) return;
    const t = setTimeout(() => setStatusFadeOut(true), 5000);
    return () => clearTimeout(t);
  }, [videoUrl]);

  // ── Auto-play speech when it arrives ─────────────────────────────────────
  useEffect(() => {
    if (speechUrl && audioRef.current) {
      audioRef.current.src = speechUrl;
      audioRef.current.play().catch(() => {});
    }
  }, [speechUrl]);

  // ── Video random seek ─────────────────────────────────────────────────────
  const handleVideoLoaded = () => {
    const v = videoRef.current;
    if (!v || !v.duration) return;
    v.currentTime = Math.random() * v.duration * 0.6;
    v.play().catch(() => {});
  };

  // ── Send message to pet ───────────────────────────────────────────────────
  const sendMessage = useCallback(async () => {
    if (!convoInput.trim() || !profile || convoLoading) return;

    const userMsg: PetMessage = {
      id:        crypto.randomUUID(),
      from:      "user",
      text:      convoInput.trim(),
      createdAt: new Date().toISOString(),
    };

    const newMessages = [...convoMessages, userMsg];
    setConvoMessages(newMessages);
    setConvoInput("");
    setConvoLoading(true);

    try {
      const res = await fetch("/api/pet-respond", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          userMessage: userMsg.text,
          petName:     profile.name,
          petImageUrl: profile.petImageUrl,
          personality: profile.personality,
        }),
        signal: AbortSignal.timeout(25_000),
      });

      const data: {
        responseText?: string;
        responseZh?:   string;
        videoUrl?:     string | null;
      } = res.ok ? await res.json() : {};

      const petMsg: PetMessage = {
        id:        crypto.randomUUID(),
        from:      "pet",
        text:      data.responseZh ?? data.responseText ?? `${profile.name} 向你奔来，尾巴摇个不停`,
        videoUrl:  data.videoUrl ?? undefined,
        createdAt: new Date().toISOString(),
      };

      const withReply = [...newMessages, petMsg];
      setConvoMessages(withReply);
      localStorage.setItem(STORAGE_KEYS.conversation, JSON.stringify(withReply.slice(-40)));

      if (petMsg.videoUrl) {
        setConvoResponseVideo(petMsg.videoUrl);
      }
    } catch {
      const errMsg: PetMessage = {
        id:        crypto.randomUUID(),
        from:      "pet",
        text:      `${profile.name} 听到了，但声音有点远…`,
        createdAt: new Date().toISOString(),
      };
      setConvoMessages(prev => [...prev, errMsg]);
    } finally {
      setConvoLoading(false);
    }
  }, [convoInput, convoMessages, profile, convoLoading]);

  if (!profile) {
    return (
      <main className="min-h-screen flex items-center justify-center bg-[#0d0b08]">
        <span className="w-2 h-2 rounded-full bg-white/20 block animate-gentle-pulse" />
      </main>
    );
  }

  const isGazeOpen    = false;
  const showNarrative = phase !== "fog";

  // Background: video > scene image > pet portrait
  const backgroundLayer = videoUrl ? (
    <video
      ref={videoRef}
      src={videoUrl}
      className="absolute inset-0 w-full h-full object-cover"
      autoPlay loop muted playsInline
      onLoadedMetadata={handleVideoLoaded}
      onError={(e) => console.error("[video] load error", e, videoUrl?.slice(0, 80))}
    />
  ) : sceneImageUrl ? (
    <div className="absolute inset-0">
      <Image
        src={sceneImageUrl}
        alt="Today's scene"
        fill
        className="object-cover"
        style={{ filter: "brightness(0.72) saturate(0.85)" }}
        unoptimized
      />
      <LivingLight isOpen={isGazeOpen} isNight={scene?.timeOfDay === "night"} />
    </div>
  ) : profile.petImageUrl ? (
    <div className="absolute inset-0">
      <Image
        src={profile.petImageUrl}
        alt={profile.name}
        fill
        className="object-cover"
        style={{ filter: "brightness(0.75) saturate(0.9)" }}
        unoptimized
      />
      <LivingLight isOpen={isGazeOpen} isNight={scene?.timeOfDay === "night"} />
    </div>
  ) : (
    <LivingLight isOpen={isGazeOpen} isNight={scene?.timeOfDay === "night"} />
  );

  return (
    <main className="relative min-h-screen bg-[#0d0b08] overflow-hidden">

      {/* ── Hidden speech audio ──────────────────────────────────────────── */}
      {/* eslint-disable-next-line jsx-a11y/media-has-caption */}
      <audio ref={audioRef} style={{ display: "none" }} />

      {/* ── 1. Background world ──────────────────────────────────────────── */}
      <div
        className="fixed inset-0 transition-all duration-[2000ms]"
        style={{
          filter: phase === "fog" ? "blur(8px)" : "blur(0px)",
          transform: isGazeOpen ? "scale(1.04)" : "scale(1)",
          transition: "filter 1.4s ease-out, transform 1.8s cubic-bezier(0.25,0.46,0.45,0.94)",
        }}
      >
        {backgroundLayer}
      </div>

      {/* ── 2. Window panes ──────────────────────────────────────────────── */}
      <WindowPanes isOpen={isGazeOpen} gazeBuilding={phase === "gaze-moment"} />

      {/* ── 3. Window frame + glass ──────────────────────────────────────── */}
      <WindowFrame phase={phase} />

      {/* ── 4. Mist ──────────────────────────────────────────────────────── */}
      <MistLayer visible={phase === "fog"} />

      {/* ── 5. Light burst on open ───────────────────────────────────────── */}
      {phase === "window-open" && (
        <div
          className="absolute inset-0 z-40 pointer-events-none bg-amber-50"
          style={{ animation: "lightBurst 1.8s ease-out forwards" }}
        />
      )}

      {/* ── 6. Video status messages ─────────────────────────────────────── */}
      {phase === "watching" && !convoOpen && (
        <div
          className="absolute bottom-28 left-0 right-0 z-50 flex flex-col items-center gap-3 px-8 pointer-events-none"
          style={{
            transition: "opacity 1.4s ease-out",
            opacity: statusFadeOut ? 0 : 1,
          }}
        >
          {!videoUrl ? (
            <>
              <div className="flex items-center gap-1.5 opacity-35">
                <span className="w-1 h-1 rounded-full bg-white block animate-gentle-pulse" style={{ animationDelay: "0s" }} />
                <span className="w-1 h-1 rounded-full bg-white block animate-gentle-pulse" style={{ animationDelay: "0.3s" }} />
                <span className="w-1 h-1 rounded-full bg-white block animate-gentle-pulse" style={{ animationDelay: "0.6s" }} />
              </div>
              <p
                key={loadingMsgIdx}
                className="text-white/35 text-xs tracking-[0.2em] font-light"
                style={{ animation: "fadeIn 0.9s ease-out forwards" }}
              >
                {profile.name} {WAITING_MESSAGES[loadingMsgIdx % WAITING_MESSAGES.length]}
              </p>
            </>
          ) : (
            <p
              className="text-white/45 text-sm tracking-wide font-light"
              style={{ animation: "fadeIn 1.2s ease-out forwards" }}
            >
              {profile.name} {narrativeZh ? deriveActivityMessage(narrativeZh, profile.name) : "正在快乐地玩耍"}
            </p>
          )}
        </div>
      )}

      {/* ── 7. UI overlay ────────────────────────────────────────────────── */}
      <div className="relative z-50 flex flex-col min-h-screen">
        <nav className="flex items-center justify-between px-6 pt-8 pb-4">
          <span className="font-serif text-white/50 text-xs tracking-[0.2em] uppercase drop-shadow">
            Always Here
          </span>
          <button
            onClick={() => setMenuOpen(v => !v)}
            className="flex flex-col gap-[5px] p-2 opacity-50 hover:opacity-90 transition-opacity"
            aria-label="Journal"
          >
            <span className="w-4 h-px bg-white block" />
            <span className="w-3 h-px bg-white block" />
          </button>
        </nav>

        <div className="flex-1" />

        {/* Scene label */}
        {phase === "watching" && scene && !convoOpen && (
          <div className="px-8 pb-3">
            <p className="text-white/25 text-xs tracking-[0.18em] uppercase">
              {scene.labelZh} · {scene.labelEn}
            </p>
          </div>
        )}

        {/* Narrative */}
        {!convoOpen && (
          <div className="px-8 pb-4 space-y-2">
            {showNarrative && narrativeZh ? (
              <div className="transition-all duration-700">
                <p className="font-serif text-white text-2xl md:text-3xl leading-snug drop-shadow-lg">
                  {narrativeZh}
                </p>
                <p className="text-white/40 text-sm mt-1 tracking-wide font-light">
                  {narrativeEn}
                </p>
              </div>
            ) : null}
            <p className="text-white/20 text-xs tracking-[0.2em] uppercase pt-2">
              {profile.name} &middot; Day {dayCount} on the other side
            </p>
          </div>
        )}

        {/* ── Conversation panel ─────────────────────────────────────────── */}
        {convoOpen ? (
          <ConversationPanel
            profile={profile}
            messages={convoMessages}
            loading={convoLoading}
            input={convoInput}
            convoEndRef={convoEndRef}
            onInputChange={setConvoInput}
            onSend={sendMessage}
            onClose={() => setConvoOpen(false)}
            onPlayVideo={setConvoResponseVideo}
          />
        ) : (
          /* Talk button */
          phase === "watching" && (
            <div className="px-8 pb-10">
              <button
                onClick={() => setConvoOpen(true)}
                className="flex items-center gap-2 px-4 py-2.5 rounded-full text-white/60 text-sm font-light tracking-wide border border-white/15 hover:border-white/30 hover:text-white/80 transition-all backdrop-blur-sm"
                style={{ background: "rgba(0,0,0,0.25)" }}
              >
                <span className="text-base">💬</span>
                和 {profile.name} 说话
              </button>
            </div>
          )
        )}
      </div>

      {/* ── 8. Journal drawer ────────────────────────────────────────────── */}
      {menuOpen && (
        <JournalDrawer
          profile={profile}
          entries={journalEntries}
          todayVideoUrl={videoUrl}
          onClose={() => setMenuOpen(false)}
          onReset={() => {
            Object.values(STORAGE_KEYS).forEach(k => localStorage.removeItem(k));
            router.push("/");
          }}
        />
      )}

      {/* ── 9. Pet response video modal ──────────────────────────────────── */}
      {convoResponseVideo && (
        <ConvoVideoModal
          videoUrl={convoResponseVideo}
          petName={profile.name}
          onClose={() => setConvoResponseVideo(null)}
        />
      )}
    </main>
  );
}

// ────────────────────────────────────────────────────────────────────────────
// ConversationPanel
// ────────────────────────────────────────────────────────────────────────────
function ConversationPanel({
  profile,
  messages,
  loading,
  input,
  convoEndRef,
  onInputChange,
  onSend,
  onClose,
  onPlayVideo,
}: {
  profile: EternalProfile;
  messages: PetMessage[];
  loading: boolean;
  input: string;
  convoEndRef: React.RefObject<HTMLDivElement | null>;
  onInputChange: (v: string) => void;
  onSend: () => void;
  onClose: () => void;
  onPlayVideo: (url: string) => void;
}) {
  return (
    <div
      className="mx-4 mb-6 rounded-3xl flex flex-col overflow-hidden"
      style={{
        background: "rgba(10,8,6,0.92)",
        backdropFilter: "blur(20px)",
        border: "1px solid rgba(255,255,255,0.08)",
        maxHeight: "70vh",
        animation: "slideUpPanel 0.3s ease-out",
      }}
    >
      {/* Header */}
      <div className="flex items-center justify-between px-5 pt-4 pb-3 border-b border-white/8">
        <p className="text-white/70 text-sm font-light tracking-wide">{profile.name} 听着呢…</p>
        <button
          onClick={onClose}
          className="text-white/30 hover:text-white/60 transition-colors text-lg leading-none"
        >
          ×
        </button>
      </div>

      {/* Messages */}
      <div className="overflow-y-auto px-5 py-4 space-y-3" style={{ maxHeight: "60vh" }}>
        {messages.length === 0 && (
          <p className="text-white/20 text-xs text-center italic pt-2">
            跟 {profile.name} 说点什么吧…
          </p>
        )}
        {messages.map(msg => (
          <ConvoMessage
            key={msg.id}
            msg={msg}
            petName={profile.name}
            onPlayVideo={onPlayVideo}
          />
        ))}
        {loading && (
          <div className="flex items-center gap-2">
            <div className="w-6 h-6 rounded-full bg-white/8 flex-shrink-0 flex items-center justify-center text-[10px]">
              🐾
            </div>
            <div className="flex items-center gap-1 px-3 py-2 rounded-2xl bg-white/6">
              <span className="w-1 h-1 rounded-full bg-white/40 block animate-gentle-pulse" style={{ animationDelay: "0s" }} />
              <span className="w-1 h-1 rounded-full bg-white/40 block animate-gentle-pulse" style={{ animationDelay: "0.25s" }} />
              <span className="w-1 h-1 rounded-full bg-white/40 block animate-gentle-pulse" style={{ animationDelay: "0.5s" }} />
            </div>
          </div>
        )}
        <div ref={convoEndRef} />
      </div>

      {/* Input */}
      <div className="px-4 pb-4 pt-2 flex items-center gap-2 border-t border-white/6">
        <input
          value={input}
          onChange={e => onInputChange(e.target.value)}
          onKeyDown={e => { if (e.key === "Enter" && !e.shiftKey) { e.preventDefault(); onSend(); } }}
          placeholder={`跟 ${profile.name} 说…`}
          className="flex-1 bg-white/6 text-white/80 placeholder-white/20 text-sm px-4 py-2.5 rounded-2xl outline-none border border-transparent focus:border-white/15 transition-colors"
        />
        <button
          onClick={onSend}
          disabled={!input.trim() || loading}
          className="w-9 h-9 rounded-full flex items-center justify-center text-sm transition-all"
          style={{
            background: input.trim() && !loading ? "rgba(255,255,255,0.15)" : "rgba(255,255,255,0.05)",
            color: input.trim() && !loading ? "rgba(255,255,255,0.9)" : "rgba(255,255,255,0.2)",
          }}
        >
          ↑
        </button>
      </div>

      <style jsx>{`
        @keyframes slideUpPanel {
          from { transform: translateY(20px); opacity: 0; }
          to   { transform: translateY(0);    opacity: 1; }
        }
      `}</style>
    </div>
  );
}

// ────────────────────────────────────────────────────────────────────────────
// ConvoMessage
// ────────────────────────────────────────────────────────────────────────────
function ConvoMessage({
  msg,
  petName,
  onPlayVideo,
}: {
  msg: PetMessage;
  petName: string;
  onPlayVideo: (url: string) => void;
}) {
  const isUser = msg.from === "user";
  return (
    <div className={`flex items-end gap-2 ${isUser ? "flex-row-reverse" : "flex-row"}`}>
      {!isUser && (
        <div className="w-6 h-6 rounded-full bg-white/8 flex-shrink-0 flex items-center justify-center text-[10px]">
          🐾
        </div>
      )}
      <div
        className={`max-w-[78%] px-3.5 py-2.5 rounded-2xl text-sm leading-relaxed ${
          isUser
            ? "bg-white/12 text-white/85 rounded-br-sm"
            : "bg-white/6 text-white/70 rounded-bl-sm"
        }`}
      >
        <p>{msg.text}</p>
        {msg.videoUrl && (
          <button
            onClick={() => onPlayVideo(msg.videoUrl!)}
            className="mt-2 flex items-center gap-1.5 text-[10px] text-white/35 hover:text-white/55 transition-colors"
          >
            <span className="text-xs">▶</span>
            查看 {petName} 的回应
          </button>
        )}
      </div>
    </div>
  );
}

// ────────────────────────────────────────────────────────────────────────────
// ConvoVideoModal — full-screen pet response video
// ────────────────────────────────────────────────────────────────────────────
function ConvoVideoModal({
  videoUrl,
  petName,
  onClose,
}: {
  videoUrl: string;
  petName: string;
  onClose: () => void;
}) {
  return (
    <div
      className="fixed inset-0 z-[70] flex items-center justify-center"
      onClick={onClose}
      style={{ background: "rgba(0,0,0,0.85)", backdropFilter: "blur(8px)" }}
    >
      <div
        className="relative w-full max-w-sm mx-4 rounded-3xl overflow-hidden"
        onClick={e => e.stopPropagation()}
        style={{ animation: "fadeIn 0.3s ease-out" }}
      >
        {/* eslint-disable-next-line jsx-a11y/media-has-caption */}
        <video
          src={videoUrl}
          autoPlay loop muted playsInline
          className="w-full aspect-video object-cover"
        />
        <div className="absolute bottom-0 left-0 right-0 px-5 py-4"
          style={{ background: "linear-gradient(transparent, rgba(0,0,0,0.7))" }}>
          <p className="text-white/60 text-xs font-light tracking-wide">{petName} 在回应你</p>
        </div>
        <button
          onClick={onClose}
          className="absolute top-3 right-3 w-8 h-8 rounded-full bg-black/50 text-white/60 hover:text-white flex items-center justify-center text-lg leading-none"
        >
          ×
        </button>
      </div>
    </div>
  );
}

// ────────────────────────────────────────────────────────────────────────────
// MistLayer
// ────────────────────────────────────────────────────────────────────────────
const WISPS = [
  { anim: "mistScatter0", delay: "0s",    size: "65%", top: "20%", left: "17%" },
  { anim: "mistScatter1", delay: "0.08s", size: "55%", top: "15%", left: "30%" },
  { anim: "mistScatter2", delay: "0.16s", size: "60%", top: "30%", left: "10%" },
  { anim: "mistScatter3", delay: "0.12s", size: "58%", top: "25%", left: "25%" },
  { anim: "mistScatter4", delay: "0.04s", size: "72%", top: "10%", left: "14%" },
  { anim: "mistScatter5", delay: "0.20s", size: "68%", top: "35%", left: "16%" },
  { anim: "mistScatter6", delay: "0.24s", size: "45%", top: "22%", left: "28%" },
  { anim: "mistScatter7", delay: "0.18s", size: "42%", top: "28%", left: "22%" },
];

function MistLayer({ visible }: { visible: boolean }) {
  const [scattered, setScattered] = useState(false);

  useEffect(() => {
    if (!visible) {
      const t = setTimeout(() => setScattered(true), 50);
      return () => clearTimeout(t);
    } else {
      setScattered(false);
    }
  }, [visible]);

  return (
    <div
      className="fixed inset-0 z-30 pointer-events-none overflow-hidden"
      style={{
        opacity: visible ? 1 : scattered ? 0 : 1,
        transition: scattered ? "opacity 0.6s ease-out 1.1s" : "none",
      }}
    >
      <div
        className="absolute inset-0 bg-[#FDFAF7]"
        style={{
          opacity: scattered ? 0 : 1,
          transition: scattered ? "opacity 1.4s ease-out 0.2s" : "none",
        }}
      />
      {WISPS.map((w, i) => (
        <div
          key={i}
          className="absolute rounded-full"
          style={{
            width: w.size, paddingTop: w.size,
            top: w.top, left: w.left,
            background: "radial-gradient(circle, rgba(253,250,247,0.95) 0%, rgba(253,250,247,0.4) 50%, transparent 75%)",
            filter: "blur(28px)",
            animation: scattered
              ? `${w.anim} 1.4s cubic-bezier(0.25,0.46,0.45,0.94) ${w.delay} forwards`
              : "none",
          }}
        />
      ))}
      {visible && (
        <div className="absolute inset-0 flex items-center justify-center gap-2">
          {[0, 1, 2].map(i => (
            <span
              key={i}
              className="w-1.5 h-1.5 rounded-full bg-foreground/20 block animate-gentle-pulse"
              style={{ animationDelay: `${i * 0.28}s` }}
            />
          ))}
        </div>
      )}
    </div>
  );
}

// ────────────────────────────────────────────────────────────────────────────
// WindowFrame
// ────────────────────────────────────────────────────────────────────────────
function WindowFrame({ phase }: { phase: Phase }) {
  const hidden = phase === "fog";
  const open   = phase === "window-open" || phase === "fully-open";

  return (
    <div
      className="fixed inset-0 z-20 pointer-events-none"
      style={{ opacity: hidden ? 0 : 1, transition: "opacity 1s ease-out" }}
    >
      <div
        className="absolute inset-0"
        style={{
          background: "linear-gradient(135deg, rgba(255,248,235,0.06) 0%, rgba(180,140,80,0.04) 100%)",
          backdropFilter: open ? "none" : "brightness(0.92) saturate(0.85)",
          transition: "backdrop-filter 1.5s ease-out",
        }}
      />
      <div
        className="absolute left-0 right-0"
        style={{
          top: "42%", height: "1px",
          background: "linear-gradient(90deg, transparent 4%, rgba(255,255,255,0.18) 15%, rgba(255,255,255,0.22) 50%, rgba(255,255,255,0.18) 85%, transparent 96%)",
          transform: open ? "scaleX(1.5) translateY(-8px)" : "scaleX(1)",
          opacity: open ? 0 : 1,
          transition: "opacity 0.6s ease-out, transform 0.8s ease-out",
        }}
      />
      <div
        className="absolute top-0 bottom-0"
        style={{
          left: "50%", width: "1px",
          background: "linear-gradient(180deg, transparent 3%, rgba(255,255,255,0.14) 12%, rgba(255,255,255,0.20) 50%, rgba(255,255,255,0.14) 88%, transparent 97%)",
          transform: open ? "scaleY(1.5)" : "scaleY(1)",
          opacity: open ? 0 : 1,
          transition: "opacity 0.6s ease-out, transform 0.8s ease-out",
        }}
      />
      <div
        className="absolute inset-0"
        style={{
          boxShadow: open
            ? "inset 0 0 0px rgba(0,0,0,0)"
            : "inset 0 0 80px rgba(0,0,0,0.55), inset 0 0 160px rgba(0,0,0,0.3)",
          transition: "box-shadow 1.6s ease-out",
        }}
      />
    </div>
  );
}

// ────────────────────────────────────────────────────────────────────────────
// WindowPanes
// ────────────────────────────────────────────────────────────────────────────
function WindowPanes({ isOpen, gazeBuilding }: { isOpen: boolean; gazeBuilding: boolean }) {
  return (
    <>
      <div
        className="absolute top-0 bottom-0 left-0 z-[25] pointer-events-none"
        style={{
          width: "50%",
          transformOrigin: "left center",
          animation: isOpen ? "paneOpenLeft 1.4s cubic-bezier(0.4,0,0.2,1) forwards" : "none",
        }}
      >
        <div
          className="absolute inset-0"
          style={{
            background: "linear-gradient(90deg, rgba(180,150,100,0.12) 0%, rgba(220,200,160,0.06) 100%)",
            backdropFilter: gazeBuilding ? "blur(3px)" : "none",
            opacity: gazeBuilding ? 0.18 : 0,
            transition: "opacity 0.8s ease-out",
            borderRight: gazeBuilding ? "1px solid rgba(255,240,200,0.2)" : "none",
          }}
        />
      </div>
      <div
        className="absolute top-0 bottom-0 right-0 z-[25] pointer-events-none"
        style={{
          width: "50%",
          transformOrigin: "right center",
          animation: isOpen ? "paneOpenRight 1.4s cubic-bezier(0.4,0,0.2,1) forwards" : "none",
        }}
      >
        <div
          className="absolute inset-0"
          style={{
            background: "linear-gradient(270deg, rgba(180,150,100,0.12) 0%, rgba(220,200,160,0.06) 100%)",
            backdropFilter: gazeBuilding ? "blur(3px)" : "none",
            opacity: gazeBuilding ? 0.18 : 0,
            transition: "opacity 0.8s ease-out",
            borderLeft: gazeBuilding ? "1px solid rgba(255,240,200,0.2)" : "none",
          }}
        />
      </div>
    </>
  );
}

// ────────────────────────────────────────────────────────────────────────────
// LivingLight
// ────────────────────────────────────────────────────────────────────────────
function LivingLight({ isOpen, isNight }: { isOpen: boolean; isNight?: boolean }) {
  const base = isNight ? "#100c1e" : "#180e04";
  return (
    <div className="absolute inset-0 mix-blend-screen opacity-60" style={{ backgroundColor: base }}>
      <div
        className="absolute rounded-full"
        style={{
          width: "75%", paddingTop: "75%", top: "5%", left: "12%",
          background: `radial-gradient(circle, ${isOpen ? "#6b3a0a" : "#3d1f06"} 0%, transparent 70%)`,
          filter: "blur(70px)", opacity: isOpen ? 0.9 : 0.65,
          animation: "drift1 20s ease-in-out infinite",
          transition: "opacity 1.8s ease-out",
        }}
      />
      <div
        className="absolute rounded-full"
        style={{
          width: "60%", paddingTop: "60%", bottom: "10%", right: "8%",
          background: `radial-gradient(circle, ${isOpen ? "#8b4a18" : "#4a2608"} 0%, transparent 70%)`,
          filter: "blur(90px)", opacity: isOpen ? 0.75 : 0.45,
          animation: "drift2 26s ease-in-out infinite",
          transition: "opacity 1.8s ease-out",
        }}
      />
    </div>
  );
}

// ────────────────────────────────────────────────────────────────────────────
// JournalDrawer
// ────────────────────────────────────────────────────────────────────────────
function JournalDrawer({
  profile, entries, todayVideoUrl, onClose, onReset,
}: {
  profile: EternalProfile;
  entries: JournalEntry[];
  todayVideoUrl: string | null;
  onClose: () => void;
  onReset: () => void;
}) {
  const [expandedIdx, setExpandedIdx] = useState<number | null>(null);
  const [failedIdx, setFailedIdx]     = useState<Set<number>>(new Set());

  const today = new Date().toISOString().split("T")[0];

  return (
    <div className="fixed inset-0 z-[60]" onClick={onClose}>
      <div className="absolute inset-0 bg-black/50 backdrop-blur-sm" />
      <div
        className="absolute right-0 top-0 bottom-0 w-80 bg-[#FDFAF7] shadow-2xl flex flex-col"
        style={{ animation: "slideInRight 0.28s ease-out" }}
        onClick={e => e.stopPropagation()}
      >
        <div className="px-6 pt-8 pb-5 border-b border-border/40">
          <h2 className="font-serif text-xl text-foreground">{profile.name}&rsquo;s Journal</h2>
          <p className="text-xs text-muted-foreground mt-1">Moments you&rsquo;ve witnessed</p>
        </div>

        <div className="flex-1 overflow-y-auto px-6 py-5 space-y-4">
          {entries.length === 0 ? (
            <p className="text-sm text-muted-foreground/60 italic pt-2">Your first visit is being written now...</p>
          ) : entries.map((e, i) => {
            const isToday = e.date === today;
            const effectiveVideoUrl = e.videoUrl ?? (isToday ? todayVideoUrl : null);
            const hasFailed = failedIdx.has(i);

            return (
              <div key={i} className="border-b border-border/20 pb-4 last:border-0">
                <div
                  className="flex items-start justify-between gap-2 cursor-pointer"
                  onClick={() => setExpandedIdx(expandedIdx === i ? null : i)}
                >
                  <div className="flex-1 min-w-0">
                    <p className="text-[10px] text-muted-foreground/40 uppercase tracking-widest mb-1">
                      {new Date(e.watchedAt).toLocaleDateString("zh-CN", { month: "long", day: "numeric" })}
                    </p>
                    <p className="font-serif text-sm text-foreground/75 leading-relaxed">{e.narrativeZh}</p>
                  </div>
                  {effectiveVideoUrl && (
                    <span className="shrink-0 mt-1 w-6 h-6 rounded-full bg-foreground/8 flex items-center justify-center text-[10px] text-foreground/30">
                      {expandedIdx === i ? "▾" : "▸"}
                    </span>
                  )}
                </div>

                {effectiveVideoUrl && expandedIdx === i && (
                  <div className="mt-3 rounded-2xl overflow-hidden bg-black/90 aspect-video flex items-center justify-center">
                    {hasFailed ? (
                      <p className="text-white/30 text-xs text-center px-4">
                        这段影像已经消散了<br />
                        <span className="text-white/20">明天还会再见到</span>
                      </p>
                    ) : (
                      <video
                        src={effectiveVideoUrl}
                        autoPlay loop muted playsInline
                        className="w-full h-full object-cover"
                        onError={() => setFailedIdx(prev => new Set(prev).add(i))}
                      />
                    )}
                  </div>
                )}
              </div>
            );
          })}
        </div>

        <div className="px-6 py-5 border-t border-border/30 space-y-1">
          <button onClick={onClose} className="w-full py-3 text-sm text-muted-foreground/60 hover:text-foreground transition-colors">关闭</button>
          <button
            onClick={() => { if (confirm("重新开始一段新的故事？")) onReset(); }}
            className="w-full py-2 text-xs text-muted-foreground/25 hover:text-rose-400/60 transition-colors"
          >重新开始</button>
        </div>
      </div>
      <style jsx>{`
        @keyframes slideInRight { from { transform: translateX(100%); } to { transform: translateX(0); } }
      `}</style>
    </div>
  );
}

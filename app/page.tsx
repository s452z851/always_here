"use client";

import { useEffect, useRef, useState } from "react";
import { useRouter } from "next/navigation";
import { STORAGE_KEYS } from "@/lib/types";

// ─────────────────────────────────────────────────────────────────────────────
// FireflyCanvas
// ─────────────────────────────────────────────────────────────────────────────
interface Firefly {
  x: number; y: number;
  vx: number; vy: number;
  r: number; alpha: number; phase: number; speed: number;
}

function FireflyCanvas() {
  const ref = useRef<HTMLCanvasElement>(null);
  useEffect(() => {
    const canvas = ref.current; if (!canvas) return;
    let raf: number, mounted = true;
    const resize = () => { canvas.width = window.innerWidth; canvas.height = window.innerHeight; };
    resize(); window.addEventListener("resize", resize);
    const flies: Firefly[] = Array.from({ length: 32 }, () => ({
      x: Math.random() * window.innerWidth, y: Math.random() * window.innerHeight,
      vx: (Math.random() - 0.5) * 0.28, vy: (Math.random() - 0.5) * 0.22,
      r: 1.2 + Math.random() * 1.6, alpha: 0.35 + Math.random() * 0.55,
      phase: Math.random() * Math.PI * 2, speed: 0.6 + Math.random() * 1.2,
    }));
    const ctx = canvas.getContext("2d")!;
    const tick = (now: number) => {
      if (!mounted) return;
      const t = now / 1000, W = canvas.width, H = canvas.height;
      ctx.clearRect(0, 0, W, H);
      flies.forEach(f => {
        f.vx += (Math.random() - 0.5) * 0.012; f.vy += (Math.random() - 0.5) * 0.012;
        const spd = Math.sqrt(f.vx*f.vx + f.vy*f.vy);
        if (spd > 0.4) { f.vx *= 0.4/spd; f.vy *= 0.4/spd; }
        f.x = (f.x + f.vx + W) % W; f.y = (f.y + f.vy + H) % H;
        const pulse = 0.5 + 0.5 * Math.sin(t * f.speed + f.phase);
        const a = f.alpha * (0.4 + 0.6 * pulse);
        const grad = ctx.createRadialGradient(f.x, f.y, 0, f.x, f.y, f.r * 5.5);
        grad.addColorStop(0, `rgba(210,170,90,${(a*0.55).toFixed(3)})`);
        grad.addColorStop(0.4, `rgba(195,148,62,${(a*0.18).toFixed(3)})`);
        grad.addColorStop(1, "rgba(195,148,62,0)");
        ctx.beginPath(); ctx.arc(f.x, f.y, f.r*5.5, 0, Math.PI*2);
        ctx.fillStyle = grad; ctx.fill();
        ctx.beginPath(); ctx.arc(f.x, f.y, f.r*(0.7+0.3*pulse), 0, Math.PI*2);
        ctx.fillStyle = `rgba(240,210,130,${(a*0.92).toFixed(3)})`; ctx.fill();
      });
      raf = requestAnimationFrame(tick);
    };
    raf = requestAnimationFrame(tick);
    return () => { mounted = false; cancelAnimationFrame(raf); window.removeEventListener("resize", resize); };
  }, []);
  return <canvas ref={ref} className="fixed inset-0 w-full h-full pointer-events-none" style={{ zIndex: 2 }} />;
}

// ─────────────────────────────────────────────────────────────────────────────
// CursorLayer — paw cursor only (no trail, no ripple)
// ─────────────────────────────────────────────────────────────────────────────
function CursorLayer() {
  const ref = useRef<HTMLDivElement>(null);
  useEffect(() => { document.body.style.cursor = "none"; return () => { document.body.style.cursor = ""; }; }, []);
  useEffect(() => {
    const el = ref.current; if (!el) return;
    const mv = (e: MouseEvent) => { el.style.transform = `translate(${e.clientX-16}px,${e.clientY-16}px)`; el.style.opacity="1"; };
    const lv = () => { if (el) el.style.opacity="0"; };
    window.addEventListener("mousemove", mv); document.addEventListener("mouseleave", lv);
    return () => { window.removeEventListener("mousemove", mv); document.removeEventListener("mouseleave", lv); };
  }, []);
  return (
    <div ref={ref} className="fixed top-0 left-0 pointer-events-none" style={{ zIndex:9999, width:32, height:32, willChange:"transform", opacity:0 }}>
      <svg viewBox="0 0 32 32" fill="none" style={{ width:"100%", height:"100%" }}>
        <ellipse cx="16"   cy="22"   rx="7.5" ry="6"   fill="rgba(90,55,20,0.82)" />
        <ellipse cx="9.5"  cy="13.5" rx="3.2" ry="2.8" fill="rgba(90,55,20,0.82)" />
        <ellipse cx="16"   cy="11.5" rx="3.2" ry="2.8" fill="rgba(90,55,20,0.82)" />
        <ellipse cx="22.5" cy="13.5" rx="3.2" ry="2.8" fill="rgba(90,55,20,0.82)" />
        <ellipse cx="6.5"  cy="18"   rx="2.5" ry="2.2" fill="rgba(90,55,20,0.82)" />
      </svg>
    </div>
  );
}

// ─────────────────────────────────────────────────────────────────────────────
// Animal SVG silhouettes — macaron palette
// ─────────────────────────────────────────────────────────────────────────────

// ─────────────────────────────────────────────────────────────────────────────
// FloatTitle — each letter lifts on hover
// ─────────────────────────────────────────────────────────────────────────────
function FloatTitle({ children }: { children: string }) {
  return (
    <>
      {children.split("").map((ch, i) => (
        <span
          key={i}
          style={{ display: "inline-block", transition: "transform 0.35s cubic-bezier(.22,1,.36,1)" }}
          onMouseEnter={e => { (e.currentTarget as HTMLElement).style.transform = "translateY(-9px)"; }}
          onMouseLeave={e => { (e.currentTarget as HTMLElement).style.transform = "translateY(0)"; }}
        >
          {ch === " " ? "\u00A0" : ch}
        </span>
      ))}
    </>
  );
}

// ─────────────────────────────────────────────────────────────────────────────
// Landing Page
// ─────────────────────────────────────────────────────────────────────────────
export default function LandingPage() {
  const router = useRouter();
  const [hasProfile, setHasProfile] = useState<boolean | null>(null);
  useEffect(() => { setHasProfile(!!localStorage.getItem(STORAGE_KEYS.profile)); }, []);

  return (
    <main className="fixed inset-0 overflow-hidden" style={{ background: "#FDFAF7" }}>
      {/* Background illustration */}
      <div className="fixed inset-0 bg-center bg-cover pointer-events-none" style={{ backgroundImage:"url(/pet-bg.png)", opacity:0.18, zIndex:0 }} />

      {/* Ambient vignette */}
      <div className="fixed inset-0 pointer-events-none" style={{ background:"radial-gradient(ellipse 80% 70% at 50% 55%, transparent 30%, oklch(0.96 0.018 70 / 0.55) 100%)", zIndex:1, animation:"ambientDrift 18s ease-in-out infinite" }} />

      <FireflyCanvas />
      <CursorLayer />

      {/* UI layer */}
      <div className="fixed inset-0 flex flex-col items-center justify-between pointer-events-none" style={{ zIndex:10, padding:"40px 32px 52px" }}>

        {/* Top bar */}
        <div className="w-full flex justify-between items-center">
          <span className="font-serif text-sm text-foreground/45 tracking-[0.2em] uppercase select-none">Always Here</span>
          {hasProfile && (
            <button style={{ pointerEvents:"auto" }} className="text-xs text-muted-foreground/40 hover:text-muted-foreground/70 transition-colors underline underline-offset-2"
              onClick={() => { Object.values(STORAGE_KEYS).forEach(k => localStorage.removeItem(k)); router.push("/onboarding"); }}>
              New story
            </button>
          )}
        </div>

        {/* Hero text with orange-yellow ellipse glow */}
        <div className="text-center select-none relative" style={{ animation:"fadeIn 2.2s ease-out 0.5s both" }}>
          {/* Glow halo behind text */}
          <div style={{
            position:"absolute", left:"50%", top:"50%",
            transform:"translate(-50%, -50%)",
            width:"540px", height:"290px",
            background:"radial-gradient(ellipse at center, rgba(255,155,35,0.14) 0%, rgba(255,155,35,0.07) 45%, transparent 75%)",
            borderRadius:"50%", filter:"blur(10px)",
            pointerEvents:"none", zIndex:-1,
          }} />
          <h1 className="font-serif text-6xl md:text-8xl text-foreground/85 leading-none tracking-tight cursor-default">
            <FloatTitle>{"It\u2019s still"}</FloatTitle>
            <br />
            <FloatTitle>{"here."}</FloatTitle>
          </h1>
          <p className="mt-5 text-muted-foreground/70 text-base md:text-lg font-light tracking-wide" style={{ animation:"fadeIn 2s ease-out 1.3s both" }}>
            In a parallel world, they&rsquo;re warm, happy,<br className="hidden md:block" /> and full of life.
          </p>
        </div>

        {/* CTA */}
        <div className="flex flex-col items-center gap-3" style={{ animation:"fadeIn 2s ease-out 2s both", pointerEvents:"auto" }}>
          <button
            onClick={() => { const hp = !!localStorage.getItem(STORAGE_KEYS.profile); router.push(hp ? "/journal" : "/onboarding"); }}
            className="px-10 py-4 bg-foreground text-background rounded-full text-base font-medium tracking-wide hover:bg-foreground/85 transition-all duration-300 hover:scale-[1.02] active:scale-[0.98]"
          >
            Enter their world
          </button>
          <p className="text-muted-foreground/35 text-xs tracking-[0.14em] uppercase select-none">a place they never left</p>
        </div>
      </div>

      {process.env.NODE_ENV === "development" && <DevApiTest />}
    </main>
  );
}

function DevApiTest() {
  const [st, setSt] = useState<"idle"|"loading"|"ok"|"mock"|"error">("idle");
  const [msg, setMsg] = useState("");
  const run = async () => {
    setSt("loading");
    try {
      const r = await fetch("/api/test-connection");
      const d: { status:string; reply?:string; message?:string } = await r.json();
      setSt(d.status as typeof st); setMsg(d.reply ?? d.message ?? "");
    } catch { setSt("error"); setMsg("Network error"); }
  };
  return (
    <div className="fixed bottom-4 left-1/2 -translate-x-1/2 text-center space-y-1" style={{ zIndex:20 }}>
      <button onClick={run} disabled={st==="loading"} className="text-xs text-muted-foreground/25 hover:text-muted-foreground/60 transition-colors">
        {st==="loading" ? "…" : "🔧 Test API"}
      </button>
      {st !== "idle" && st !== "loading" && (
        <p className={`text-xs ${st==="ok" ? "text-emerald-600/60" : "text-rose-500/60"}`}>{msg}</p>
      )}
    </div>
  );
}

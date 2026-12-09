import { motion } from "framer-motion";
import {
  ArrowRight, AudioLines, Captions, Download, FileDown, Gauge, Languages, Palette, Sparkles, UploadCloud, Wand2, MonitorPlay,
} from "lucide-react";
import { useEffect, useState } from "react";
import { Link } from "react-router-dom";
import { AnimatedBackground } from "@/components/ui/AnimatedBackground";
import { buttonVariants } from "@/components/ui/button";
import { Logo } from "@/components/ui/Logo";
import { cn } from "@/lib/utils";
import { FALLBACK_LANGUAGES } from "@/types";

const FEATURES = [
  { icon: AudioLines, title: "AI Speech Recognition", text: "Whisper-powered transcription with automatic language detection and word-level timing." },
  { icon: Languages, title: "Multilingual Translation", text: "Translate subtitles between Kannada, Malayalam, Tamil, English, Hindi, Spanish and French." },
  { icon: Captions, title: "Automatic Subtitle Synchronization", text: "Segments are aligned to your video's timeline and play back frame-accurately." },
  { icon: Palette, title: "Subtitle Customization", text: "Tune font size, color, background opacity and position right in the player." },
  { icon: FileDown, title: "SRT / VTT Export", text: "Download production-ready SRT, WebVTT or JSON files in any available language." },
  { icon: Gauge, title: "Fast AI Processing", text: "Streaming pipeline with live progress, remaining-time estimates and cancel anytime." },
];

const STEPS = [
  { icon: UploadCloud, title: "Upload", text: "Drop in an MP4, WebM, MOV or MKV video." },
  { icon: Wand2, title: "AI does the work", text: "Audio is extracted, speech is recognized and translated." },
  { icon: MonitorPlay, title: "Watch & refine", text: "Play with synced subtitles, edit any line, then export." },
];

const fade = { hidden: { opacity: 0, y: 24 }, show: { opacity: 1, y: 0 } };

interface AndroidRelease {
  apkUrl: string;
  version: string;
}

export default function LandingPage() {
  const [androidRelease, setAndroidRelease] = useState<AndroidRelease | null>(null);
  const [releaseStatus, setReleaseStatus] = useState<"checking" | "ready" | "unavailable" | "error">("checking");

  useEffect(() => {
    let active = true;
    fetch("/downloads/android-release.json", { cache: "no-store" })
      .then(async (response) => {
        const contentType = response.headers.get("content-type") ?? "";
        if (response.status === 404 || !contentType.includes("application/json")) return null;
        if (!response.ok) throw new Error(`Release check failed (${response.status})`);
        const manifest: unknown = await response.json();
        if (
          typeof manifest !== "object" || manifest === null ||
          !("apkUrl" in manifest) || typeof manifest.apkUrl !== "string" ||
          !("version" in manifest) || typeof manifest.version !== "string"
        ) {
          throw new Error("Android release manifest is invalid");
        }
        const apk = new URL(manifest.apkUrl, window.location.origin);
        if (apk.origin !== window.location.origin || !apk.pathname.startsWith("/downloads/") || !apk.pathname.endsWith(".apk")) {
          throw new Error("Android APK must be hosted on this website");
        }
        return { apkUrl: `${apk.pathname}${apk.search}`, version: manifest.version };
      })
      .then((release) => {
        if (!active) return;
        setAndroidRelease(release);
        setReleaseStatus(release ? "ready" : "unavailable");
      })
      .catch((error: unknown) => {
        console.error("Could not check for an Android release", error);
        if (active) setReleaseStatus("error");
      });
    return () => { active = false; };
  }, []);

  const androidDownload = androidRelease ? (
    <a
      href={androidRelease.apkUrl}
      download="LiveSub.apk"
      className={cn(buttonVariants({ size: "lg" }), "w-full sm:w-auto")}
    >
      <Download className="h-4 w-4" /> Download Android APK v{androidRelease.version}
    </a>
  ) : (
    <a
      href="#download"
      className={cn(buttonVariants({ variant: "outline", size: "lg" }), "w-full sm:w-auto")}
    >
      <Download className="h-4 w-4" /> Android app
    </a>
  );

  return (
    <div className="relative min-h-screen overflow-x-hidden">
      <AnimatedBackground />

      <header className="sticky top-0 z-20 border-b border-white/5 bg-ink-950/60 backdrop-blur-xl">
        <div className="mx-auto flex h-16 max-w-6xl items-center justify-between px-4 sm:px-8">
          <Logo />
          <nav className="hidden items-center gap-8 text-sm text-slate-300 md:flex">
            <a href="#features" className="hover:text-white">Features</a>
            <a href="#how" className="hover:text-white">How it works</a>
            <a href="#languages" className="hover:text-white">Languages</a>
            <a href="#download" className="hover:text-white">Android app</a>
          </nav>
          <div className="flex items-center gap-2">
            <a href="#download" className={buttonVariants({ variant: "outline", size: "sm" })}>Download</a>
            <Link to="/app" className={buttonVariants({ size: "sm" })}>Open App</Link>
          </div>
        </div>
      </header>

      {/* Hero */}
      <section className="mx-auto max-w-5xl px-4 pb-24 pt-20 text-center sm:px-8 sm:pt-28">
        <motion.div initial="hidden" animate="show" transition={{ staggerChildren: 0.12 }}>
          <motion.div variants={fade} className="mx-auto mb-6 inline-flex items-center gap-2 rounded-full border border-white/10 bg-white/5 px-4 py-1.5 text-xs text-slate-300">
            <Sparkles className="h-3.5 w-3.5 text-brand-purple" /> AI-powered multilingual subtitles
          </motion.div>
          <motion.h1 variants={fade} className="font-display text-4xl font-extrabold leading-tight tracking-tight text-white sm:text-6xl md:text-7xl">
            Watch Anything.<br /><span className="gradient-text">Understand Everything.</span>
          </motion.h1>
          <motion.p variants={fade} className="mx-auto mt-6 max-w-2xl text-lg text-slate-400">
            Turn any video into perfectly synchronized multilingual subtitles with AI.
          </motion.p>
          <motion.div variants={fade} className="mt-10 flex flex-col items-center justify-center gap-3 sm:flex-row">
            <Link to="/app" className={cn(buttonVariants({ size: "lg" }), "w-full sm:w-auto")}>
              Start Translating <ArrowRight className="h-4 w-4" />
            </Link>
            <a href="#features" className={cn(buttonVariants({ variant: "outline", size: "lg" }), "w-full sm:w-auto")}>
              Explore Features
            </a>
            {androidDownload}
          </motion.div>
        </motion.div>

        {/* Floating subtitle preview */}
        <motion.div initial={{ opacity: 0, y: 40 }} animate={{ opacity: 1, y: 0 }} transition={{ delay: 0.5, duration: 0.8 }}
          className="glass mx-auto mt-16 max-w-3xl p-3 shadow-2xl shadow-brand-purple/10">
          <div className="relative aspect-video animate-float overflow-hidden rounded-xl bg-gradient-to-br from-ink-700 via-ink-800 to-ink-900">
            <div className="absolute inset-0 bg-[radial-gradient(circle_at_30%_30%,rgba(139,92,246,.35),transparent_55%),radial-gradient(circle_at_75%_70%,rgba(59,130,246,.3),transparent_55%)]" />
            <div className="absolute bottom-6 left-1/2 w-[85%] -translate-x-1/2 space-y-2">
              <p className="rounded-lg bg-black/60 px-3 py-1.5 text-sm text-slate-300 sm:text-base">Hello, how are you today?</p>
              <p className="lang-kn rounded-lg bg-black/70 px-3 py-1.5 text-base font-medium text-white sm:text-lg">ನಮಸ್ಕಾರ, ಇಂದು ನೀವು ಹೇಗಿದ್ದೀರಿ?</p>
            </div>
          </div>
        </motion.div>
      </section>

      <section id="download" className="mx-auto max-w-5xl scroll-mt-20 px-4 pb-16 sm:px-8">
        <div className="glass p-8 text-center sm:p-10">
          <h2 className="font-display text-3xl font-bold text-white">Get LiveSub for Android</h2>
          <p className="mx-auto mt-3 max-w-2xl text-slate-400">
            The Android app supports Android 8.0 and newer. It needs microphone and display-over-other-apps
            permissions for live translated subtitles.
          </p>
          <div className="mt-6 flex justify-center">
            {androidRelease ? (
              androidDownload
            ) : (
              <p role="status" className="text-sm text-slate-300">
                {releaseStatus === "checking" ? "Checking for the signed Android release…" :
                  releaseStatus === "error" ? "The Android release could not be checked. Please try again later." :
                    "The signed Android download is not published yet."}
              </p>
            )}
          </div>
          <p className="mt-4 text-xs text-slate-500">
            Install only APKs from a trusted source. Live translation also requires the secure LiveSub service.
          </p>
        </div>
      </section>

      {/* Features */}
      <section id="features" className="mx-auto max-w-6xl scroll-mt-20 px-4 py-20 sm:px-8">
        <h2 className="text-center font-display text-3xl font-bold text-white sm:text-4xl">Everything you need to <span className="gradient-text">go global</span></h2>
        <div className="mt-12 grid gap-5 sm:grid-cols-2 lg:grid-cols-3">
          {FEATURES.map(({ icon: Icon, title, text }, i) => (
            <motion.div key={title} initial={{ opacity: 0, y: 24 }} whileInView={{ opacity: 1, y: 0 }} viewport={{ once: true }}
              transition={{ delay: i * 0.06 }} whileHover={{ y: -6 }} className="glass p-6 transition-colors hover:border-brand-purple/40">
              <span className="mb-4 grid h-11 w-11 place-items-center rounded-xl bg-gradient-to-br from-brand-purple/30 to-brand-blue/30 ring-1 ring-white/10">
                <Icon className="h-5 w-5 text-violet-200" />
              </span>
              <h3 className="font-display text-lg font-semibold text-white">{title}</h3>
              <p className="mt-2 text-sm leading-relaxed text-slate-400">{text}</p>
            </motion.div>
          ))}
        </div>
      </section>

      {/* How it works */}
      <section id="how" className="mx-auto max-w-5xl scroll-mt-20 px-4 py-20 sm:px-8">
        <h2 className="text-center font-display text-3xl font-bold text-white sm:text-4xl">How it works</h2>
        <div className="mt-12 grid gap-6 md:grid-cols-3">
          {STEPS.map(({ icon: Icon, title, text }, i) => (
            <motion.div key={title} initial={{ opacity: 0, y: 24 }} whileInView={{ opacity: 1, y: 0 }} viewport={{ once: true }}
              transition={{ delay: i * 0.12 }} className="glass relative p-6">
              <span className="absolute -top-3 left-6 rounded-full bg-gradient-to-r from-brand-purple to-brand-blue px-3 py-0.5 text-xs font-bold text-white">Step {i + 1}</span>
              <Icon className="mb-4 mt-2 h-7 w-7 text-brand-cyan" />
              <h3 className="font-display text-lg font-semibold text-white">{title}</h3>
              <p className="mt-2 text-sm text-slate-400">{text}</p>
            </motion.div>
          ))}
        </div>
      </section>

      {/* Languages */}
      <section id="languages" className="mx-auto max-w-5xl scroll-mt-20 px-4 py-20 sm:px-8">
        <h2 className="text-center font-display text-3xl font-bold text-white sm:text-4xl">Supported languages</h2>
        <p className="mx-auto mt-3 max-w-xl text-center text-slate-400">Pick any subtitle language, regardless of what's spoken in the video.</p>
        <div className="mt-10 grid grid-cols-2 gap-4 sm:grid-cols-3">
          {FALLBACK_LANGUAGES.map((l, i) => (
            <motion.div key={l.code} initial={{ opacity: 0, scale: 0.94 }} whileInView={{ opacity: 1, scale: 1 }} viewport={{ once: true }}
              transition={{ delay: i * 0.05 }} className="glass flex items-center justify-between p-5">
              <div>
                <p className="font-display text-lg font-semibold text-white">{l.name}</p>
                <p className={cn("text-sm text-slate-400", `lang-${l.code}`)}>{l.native_name}</p>
              </div>
              <span className="rounded-md bg-white/10 px-2 py-1 font-mono text-xs uppercase text-slate-300">{l.code}</span>
            </motion.div>
          ))}
        </div>
        <div className="mt-14 text-center">
          <Link to="/app" className={buttonVariants({ size: "lg" })}>Start Translating <ArrowRight className="h-4 w-4" /></Link>
        </div>
      </section>

      <footer className="border-t border-white/10 py-10">
        <div className="mx-auto flex max-w-6xl flex-col items-center justify-between gap-4 px-4 text-sm text-slate-500 sm:flex-row sm:px-8">
          <Logo />
          <p>© {new Date().getFullYear()} LiveSub AI. Powered by faster-whisper &amp; FFmpeg.</p>
        </div>
      </footer>
    </div>
  );
}

"use client";

import { useEffect, useRef, useState } from "react";
import { useRouter } from "next/navigation";
import dynamic from "next/dynamic";

const SearchRadarMap = dynamic(() => import("@/components/map/SearchRadarMap"), {
  ssr: false,
  loading: () => <div className="h-full w-full" style={{ background: "#dfe7f0" }} />,
});

type Phase = "idle" | "recording" | "review" | "processing" | "error";
const MAX_SECONDS = 30;

interface SR {
  lang: string; continuous: boolean; interimResults: boolean;
  onresult: (e: { results: ArrayLike<{ 0: { transcript: string; confidence?: number }; isFinal: boolean }> }) => void;
  onend: (() => void) | null;
  onerror: ((e: { error?: string }) => void) | null;
  start: () => void; stop: () => void;
}

/* ---- language detection: keep Hindi in Devanagari, English in English ---- */
const HINDI_ROMAN = ["mujhe", "mujhko", "mera", "mere", "meri", "raha", "rahi", "rha", "hai", "hain", "nahi", "nhi", "dard", "seene", "sine", "saans", "sans", "gaya", "gayi", "karo", "jaldi", "bhejo", "madad", "haddi", "toot", "ghayal", "bahut", "tez", "aa", "ko", "ka", "ki", "se", "par", "aur", "kya", "abhi", "yahan", "wahan", "bhai", "papa", "dost"];
const ENGLISH_WORDS = ["the", "is", "my", "i", "am", "have", "having", "pain", "help", "chest", "breathing", "breathe", "heart", "attack", "please", "emergency", "accident", "injured", "broken", "bone", "leg", "bleeding", "friend", "father", "mother", "severe", "can't", "cannot", "need", "ambulance"];

const STRONG_HI = ["mujhe", "mujhko", "mera", "meri", "raha", "rahi", "nahi", "dard", "seene", "saans", "madad", "bachao", "jaldi", "bhejo", "haddi", "ghayal", "hua", "gaya"];
const STRONG_EN = ["help", "please", "chest", "pain", "breathing", "heart", "attack", "emergency", "ambulance", "having", "broken", "bleeding", "injured"];

/** 8-language detection: unique scripts decide instantly; romanized
 *  distinctive words route Latin-script speech to the right engine. */
const SCRIPTS: [RegExp, string][] = [
  [/[\u0C00-\u0C7F]/, "te-IN"], // Telugu
  [/[\u0B80-\u0BFF]/, "ta-IN"], // Tamil
  [/[\u0C80-\u0CFF]/, "kn-IN"], // Kannada
  [/[\u0980-\u09FF]/, "bn-IN"], // Bengali
  [/[\u0A80-\u0AFF]/, "gu-IN"], // Gujarati
];
const MARATHI_DEV = /(मला|आहे|झाला|झाली|मदत|कृपया|लवकर|दुखत)/;
const ROMAN_TABLES: [string, string[]][] = [
  ["te-IN", ["naaku", "nenu", "noppi", "gunde", "ayyindi", "cheyandi", "tondaraga", "pampandi", "sahayam"]],
  ["ta-IN", ["enakku", "naan", "vali", "nenju", "udavi", "seekiram", "anuppungal", "mudiyala"]],
  ["mr-IN", ["mala", "majha", "majhi", "aahe", "madat", "dukhat", "zala", "zali", "lavkar", "pathva"]],
  ["kn-IN", ["nanage", "nanna", "novu", "yede", "sahaya", "bega", "kalisi", "aagide"]],
  ["bn-IN", ["amar", "ami", "betha", "byatha", "buke", "sahajjo", "taratari", "pathan"]],
  ["gu-IN", ["mane", "maru", "mari", "dukhe", "chhati", "thayu", "jhadpathi", "moklo"]],
];

function detectLang(text: string): string | null {
  for (const [re, code] of SCRIPTS) if (re.test(text)) return code;
  if (/[ऀ-ॿ]/.test(text)) return MARATHI_DEV.test(text) ? "mr-IN" : "hi-IN";
  const words = text.toLowerCase().split(/\s+/).filter(Boolean);
  if (words.length < 2) return null;
  for (const [code, table] of ROMAN_TABLES) {
    if (words.filter((w) => table.includes(w)).length >= 1) return code;
  }
  const strongHi = words.filter((w) => STRONG_HI.includes(w)).length;
  const strongEn = words.filter((w) => STRONG_EN.includes(w)).length;
  if (strongHi >= 1 && strongHi >= strongEn) return "hi-IN";
  if (strongEn >= 1 && strongEn > strongHi) return "en-IN";
  const hi = words.filter((w) => HINDI_ROMAN.includes(w)).length;
  const en = words.filter((w) => ENGLISH_WORDS.includes(w)).length;
  if (hi >= 2 && hi > en) return "hi-IN";
  if (en >= 2 && en > hi) return "en-IN";
  return null;
}

const LANG_NAMES: Record<string, string> = {
  "hi-IN": "हिन्दी", "en-IN": "English", "te-IN": "తెలుగు", "ta-IN": "தமிழ்",
  "mr-IN": "मराठी", "kn-IN": "ಕನ್ನಡ", "bn-IN": "বাংলা", "gu-IN": "ગુજરાતી",
};

/** Merge speech segments WITHOUT duplication: Android double-fires final
 *  results and repeats them across engine restarts — overlapping words are
 *  detected and only the genuinely new tail is appended. */
function mergeTranscripts(base: string, add: string): string {
  const b = base.trim(), a = add.trim();
  if (!b) return a;
  if (!a) return b;
  const bw = b.toLowerCase().split(/\s+/), aw = a.toLowerCase().split(/\s+/);
  for (let k = Math.min(bw.length, aw.length); k > 0; k--) {
    if (bw.slice(-k).join(" ") === aw.slice(0, k).join(" ")) {
      const rest = a.split(/\s+/).slice(k).join(" ");
      return rest ? `${b} ${rest}` : b;
    }
  }
  return `${b} ${a}`;
}

const AGENT_STEPS = [
  "Understanding your call…",
  "Triage agent assessing severity…",
  "Hospital + ambulance agents matching in parallel…",
  "Routing agent computing both legs…",
  "Verifier auditing plan → dispatching…",
];

export default function VoiceEmergency({ coords }: { coords?: { lat: number; lon: number } | null }) {
  const router = useRouter();
  const [phase, setPhase] = useState<Phase>("idle");
  const [seconds, setSeconds] = useState(0);
  const [error, setError] = useState<string | null>(null);
  const [liveText, setLiveText] = useState("");
  const [agentStep, setAgentStep] = useState("");

  const mediaRef = useRef<MediaRecorder | null>(null);
  const chunksRef = useRef<Blob[]>([]);
  const gpsRef = useRef<{ lat: number; lon: number } | null>(null);
  const transcriptRef = useRef("");
  const liveTextRef = useRef("");
  const recognitionRef = useRef<SR | null>(null);
  const timerRef = useRef<ReturnType<typeof setInterval> | null>(null);
  const mimeRef = useRef("audio/webm");
  const lastSpeechRef = useRef(0);
  const autoSubmitRef = useRef(false);
  const silenceTimerRef = useRef<ReturnType<typeof setInterval> | null>(null);
  const langRef = useRef("");
  const langSwitchesRef = useRef(0);
  const recordStartRef = useRef(0);
  const confidencesRef = useRef<number[]>([]);
  const stopIntentRef = useRef(false); // true while we are stopping on purpose
  const committedRef = useRef(""); // final text preserved across Android recognizer restarts
  const [langLabel, setLangLabel] = useState("");
  const [silentCountdown, setSilentCountdown] = useState<number | null>(null);
  const silentRef = useRef(false);
  const silentCancelledRef = useRef(false);

  // HARDWARE-STYLE SOS: shake the phone hard 3× (or launch via the app-icon
  // "Silent SOS" shortcut) -> cancellable 5s countdown -> Silent SOS dispatch.
  const [sosCountdown, setSosCountdown] = useState<number | null>(null);
  const [needMotionPerm, setNeedMotionPerm] = useState(false);
  const sosTimerRef = useRef<ReturnType<typeof setInterval> | null>(null);
  const phaseRef = useRef<Phase>("idle");
  const shakeSpikesRef = useRef<number[]>([]);
  const lastSpikeRef = useRef(0);
  useEffect(() => { phaseRef.current = phase; }, [phase]);

  // SOS GUARD: armed mode keeps the screen awake (wake lock) with the motion
  // sensor hot — phone in a pocket or on a table still fires shake-SOS.
  const [armed, setArmed] = useState(false);
  const wakeLockRef = useRef<{ release: () => Promise<void> } | null>(null);

  async function armGuard() {
    try {
      const wl = await (navigator as unknown as { wakeLock?: { request: (t: string) => Promise<{ release: () => Promise<void> }> } }).wakeLock?.request("screen");
      if (wl) wakeLockRef.current = wl;
    } catch { /* screen may still time out — guard works while it is on */ }
    setArmed(true);
    if (navigator.vibrate) navigator.vibrate(120);
  }
  function disarmGuard() {
    wakeLockRef.current?.release().catch(() => undefined);
    wakeLockRef.current = null;
    setArmed(false);
  }
  useEffect(() => {
    if (!armed) return;
    const onVis = async () => {
      if (document.visibilityState === "visible" && !wakeLockRef.current) {
        try {
          const wl = await (navigator as unknown as { wakeLock?: { request: (t: string) => Promise<{ release: () => Promise<void> }> } }).wakeLock?.request("screen");
          if (wl) wakeLockRef.current = wl;
        } catch { /* ignore */ }
      }
    };
    document.addEventListener("visibilitychange", onVis);
    return () => document.removeEventListener("visibilitychange", onVis);
  }, [armed]);

  function triggerHardwareSOS() {
    if (phaseRef.current !== "idle" && phaseRef.current !== "error") return;
    if (sosTimerRef.current) return; // already counting down
    disarmGuard(); // leave armed overlay so the countdown + cancel are visible
    if (navigator.vibrate) navigator.vibrate([200, 100, 200, 100, 200]);
    let remain = 5;
    setSosCountdown(remain);
    sosTimerRef.current = setInterval(() => {
      remain -= 1;
      if (remain <= 0) {
        if (sosTimerRef.current) clearInterval(sosTimerRef.current);
        sosTimerRef.current = null;
        setSosCountdown(null);
        void submitSilent();
      } else setSosCountdown(remain);
    }, 1000);
  }
  function cancelHardwareSOS() {
    if (sosTimerRef.current) { clearInterval(sosTimerRef.current); sosTimerRef.current = null; }
    setSosCountdown(null);
    shakeSpikesRef.current = [];
  }
  function onMotion(e: DeviceMotionEvent) {
    let mag = 0;
    const a = e.acceleration;
    if (a && (a.x != null || a.y != null || a.z != null)) {
      mag = Math.sqrt((a.x ?? 0) ** 2 + (a.y ?? 0) ** 2 + (a.z ?? 0) ** 2);
    } else {
      const g = e.accelerationIncludingGravity;
      if (!g) return;
      mag = Math.abs(Math.sqrt((g.x ?? 0) ** 2 + (g.y ?? 0) ** 2 + (g.z ?? 0) ** 2) - 9.81);
    }
    const now = Date.now();
    if (mag > 14 && now - lastSpikeRef.current > 300) {
      lastSpikeRef.current = now;
      shakeSpikesRef.current = [...shakeSpikesRef.current.filter((t) => now - t < 2500), now];
      if (shakeSpikesRef.current.length >= 3) {
        shakeSpikesRef.current = [];
        triggerHardwareSOS();
      }
    }
  }
  async function enableShake() {
    try {
      const DME = (window as unknown as { DeviceMotionEvent?: { requestPermission?: () => Promise<string> } }).DeviceMotionEvent;
      const res = await DME?.requestPermission?.();
      if (res === "granted") {
        window.addEventListener("devicemotion", onMotion);
        setNeedMotionPerm(false);
      }
    } catch { /* stays manual */ }
  }

  useEffect(() => {
    navigator.geolocation?.getCurrentPosition(
      (pos) => { gpsRef.current = { lat: pos.coords.latitude, lon: pos.coords.longitude }; },
      () => undefined,
      { enableHighAccuracy: true, timeout: 8000 }
    );
    // Shake listener: Android arms automatically; iOS needs a one-tap permission.
    const DME = (window as unknown as { DeviceMotionEvent?: { requestPermission?: () => Promise<string> } }).DeviceMotionEvent;
    let attached = false;
    if (DME) {
      if (typeof DME.requestPermission === "function") setNeedMotionPerm(true);
      else { window.addEventListener("devicemotion", onMotion); attached = true; }
    }
    // App-icon shortcut: long-press JeevanSetu icon -> "Silent SOS" -> /?sos=silent
    if (new URLSearchParams(window.location.search).get("sos") === "silent") triggerHardwareSOS();
    return () => {
      if (timerRef.current) clearInterval(timerRef.current);
      if (silenceTimerRef.current) clearInterval(silenceTimerRef.current);
      if (sosTimerRef.current) clearInterval(sosTimerRef.current);
      if (attached) window.removeEventListener("devicemotion", onMotion);
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  function effectiveCoords() {
    return coords ?? gpsRef.current;
  }

  function swapLanguage(to: string) {
    if (langSwitchesRef.current >= 3) return;
    langSwitchesRef.current += 1;
    langRef.current = to;
    confidencesRef.current = [];
    // wrong-language text is garbage — clear it so the correct script starts clean
    transcriptRef.current = "";
    liveTextRef.current = "";
    committedRef.current = "";
    setLiveText("");
    setLangLabel(LANG_NAMES[to] ?? to);
    startRecognition(to);
  }

  function startRecognition(langCode: string) {
    try { recognitionRef.current?.stop(); } catch { /* ignore */ }
    try {
      const w = window as unknown as { webkitSpeechRecognition?: new () => SR };
      if (!w.webkitSpeechRecognition) return;
      const sr = new w.webkitSpeechRecognition();
      sr.lang = langCode;
      sr.continuous = true;
      sr.interimResults = true;
      sr.onresult = (e) => {
        let finalT = "", interimT = "";
        for (let i = 0; i < e.results.length; i++) {
          const r = e.results[i];
          if (r.isFinal) {
            finalT = mergeTranscripts(finalT, r[0].transcript); // dedupe double-fired finals
            if (typeof r[0].confidence === "number" && r[0].confidence > 0) confidencesRef.current.push(r[0].confidence);
          } else interimT = mergeTranscripts(interimT, r[0].transcript);
        }
        transcriptRef.current = mergeTranscripts(committedRef.current, finalT);
        liveTextRef.current = mergeTranscripts(transcriptRef.current, interimT);
        setLiveText(liveTextRef.current);
        lastSpeechRef.current = Date.now();

        // LANGUAGE GUARD — never mix scripts, route to the right engine:
        const cur = langRef.current;
        const detected = detectLang(liveTextRef.current);
        if (detected && detected.split("-")[0] !== cur.toLowerCase().split("-")[0]) {
          swapLanguage(detected);
          return;
        }
        // low recognizer confidence over multiple phrases = wrong engine
        const conf = confidencesRef.current;
        if (conf.length >= 2) {
          const avg = conf.reduce((a, b) => a + b, 0) / conf.length;
          if (avg < 0.45) swapLanguage(cur.startsWith("hi") ? "en-IN" : "hi-IN");
        }
      };
      // ANDROID FIX: mobile Chrome ends recognition after every pause even in
      // continuous mode — commit the text heard so far and restart instantly.
      sr.onend = () => {
        committedRef.current = transcriptRef.current;
        if (recognitionRef.current === sr && !stopIntentRef.current && phaseRef.current === "recording") {
          setTimeout(() => {
            try {
              if (recognitionRef.current === sr && !stopIntentRef.current && phaseRef.current === "recording") sr.start();
            } catch { /* already restarted */ }
          }, 120);
        }
      };
      sr.onerror = (ev) => {
        if (ev.error === "not-allowed" || ev.error === "service-not-allowed") {
          setError("Microphone is blocked for this site. Tap the lock icon in the address bar → Permissions → allow Microphone, then try again.");
          setPhase("error");
          stopIntentRef.current = true;
        }
        // "no-speech" / "aborted" are normal on phones — onend restarts us
      };
      sr.start();
      recognitionRef.current = sr;
    } catch { /* live preview is optional */ }
  }

  async function startRecording() {
    setError(null);
    setLiveText("");
    transcriptRef.current = "";
    liveTextRef.current = "";
    committedRef.current = "";
    stopIntentRef.current = false;
    chunksRef.current = [];
    mediaRef.current = null;
    const isMobile = /android|iphone|ipad|mobi/i.test(navigator.userAgent);
    try {
      if (isMobile) {
        // PHONE FIX: on Android/iOS the audio recorder and the speech
        // recognizer FIGHT for the microphone — recognition hears nothing.
        // Phones use recognition only: request permission, release instantly.
        const stream = await navigator.mediaDevices.getUserMedia({ audio: true });
        stream.getTracks().forEach((t) => t.stop());
      } else {
        const stream = await navigator.mediaDevices.getUserMedia({ audio: true });
        const mimeType = MediaRecorder.isTypeSupported("audio/webm") ? "audio/webm" : "";
        const rec = new MediaRecorder(stream, mimeType ? { mimeType } : undefined);
        rec.ondataavailable = (e) => { if (e.data.size > 0) chunksRef.current.push(e.data); };
        rec.onstop = () => {
          stream.getTracks().forEach((t) => t.stop());
          mimeRef.current = rec.mimeType || "audio/webm";
          if (silentRef.current) {
            void submitSilent(); // caller could not speak — Silent SOS
            return;
          }
          const hasText = (transcriptRef.current || liveTextRef.current || "").trim().length >= 8;
          if (autoSubmitRef.current || hasText) {
            void submit(); // dispatch immediately — no button click needed
          } else {
            setPhase("review"); // nothing was understood — let them type it
          }
        };
        rec.start();
        mediaRef.current = rec;
      }

      // LIVE transcript — AUTO language: start with the device language and
      // hot-swap English<->Hindi if nothing is being understood. Any other
      // language is handled by the Gemini audio path automatically.
      langRef.current = navigator.language || "en-IN";
      langSwitchesRef.current = 0;
      confidencesRef.current = [];
      silentRef.current = false;
      silentCancelledRef.current = false;
      setSilentCountdown(null);
      recordStartRef.current = Date.now();
      setLangLabel(LANG_NAMES[langRef.current] ?? (langRef.current.toLowerCase().startsWith("hi") ? "हिन्दी" : "English"));
      startRecognition(langRef.current);

      setSeconds(0);
      setPhase("recording");
      autoSubmitRef.current = false;
      lastSpeechRef.current = 0;
      timerRef.current = setInterval(() => {
        setSeconds((s) => {
          if (s + 1 >= MAX_SECONDS) stopRecording();
          return s + 1;
        });
      }, 1000);
      // AUTO-DISPATCH: 2s of silence after speaking -> dispatch, no click needed
      silenceTimerRef.current = setInterval(() => {
        // AUTO LANGUAGE: speech happening but zero words after 3.5s -> swap engine
        if (
          langSwitchesRef.current === 0 &&
          liveTextRef.current.trim().length === 0 &&
          Date.now() - recordStartRef.current > 3500
        ) {
          swapLanguage(langRef.current.toLowerCase().startsWith("hi") ? "en-IN" : "hi-IN");
        }
        // SILENT SOS: mic active but no voice at all — countdown, then dispatch anyway
        if (!silentCancelledRef.current && liveTextRef.current.trim().length === 0) {
          const el = Date.now() - recordStartRef.current;
          if (el > 6000) {
            const remain = Math.max(0, Math.ceil((12000 - el) / 1000));
            setSilentCountdown(remain);
            if (el >= 12000 && !autoSubmitRef.current) {
              silentRef.current = true;
              autoSubmitRef.current = true;
              stopRecording();
              return;
            }
          }
        } else if (silentCountdown !== null) {
          setSilentCountdown(null);
        }
        // AUTO-DISPATCH: 2s of silence after speaking -> dispatch, no click needed
        if (
          lastSpeechRef.current > 0 &&
          (transcriptRef.current || liveTextRef.current).trim().length >= 8 &&
          Date.now() - lastSpeechRef.current > 2000
        ) {
          autoSubmitRef.current = true;
          stopRecording();
        }
      }, 400);
    } catch {
      setError("Microphone access denied. Please allow the microphone and try again.");
      setPhase("error");
    }
  }

  function stopRecording() {
    if (timerRef.current) clearInterval(timerRef.current);
    if (silenceTimerRef.current) clearInterval(silenceTimerRef.current);
    stopIntentRef.current = true;
    try { recognitionRef.current?.stop(); } catch { /* ignore */ }
    if (mediaRef.current && mediaRef.current.state !== "inactive") {
      mediaRef.current.stop(); // desktop: onstop decides — dispatch or review
      return;
    }
    // PHONES (no recorder): decide directly, same rules as desktop onstop
    if (silentRef.current) {
      void submitSilent();
      return;
    }
    const hasText = (transcriptRef.current || liveTextRef.current || "").trim().length >= 8;
    if (autoSubmitRef.current || hasText) void submit();
    else setPhase("review");
  }

  async function submitSilent() {
    setPhase("processing");
    setSilentCountdown(null);
    setAgentStep("Silent SOS — dispatching help to your location…");
    const loc = effectiveCoords();
    try {
      const res = await fetch("/api/voice-emergency", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          silent: true,
          latitude: loc?.lat ?? null,
          longitude: loc?.lon ?? null,
          profileId: localStorage.getItem("pd_profile_id"),
        }),
      });
      const data = await res.json();
      if (data.status === "NEED_LOCATION") { setError(data.error); setPhase("error"); return; }
      if (!data.emergencyId) { setError(data.error ?? "Something went wrong."); setPhase("error"); return; }
      try { localStorage.setItem("pd_caller_lang", navigator.language?.startsWith("hi") ? "Hindi" : "English"); } catch { /* ignore */ }
      router.push(`/live/${data.emergencyId}`);
    } catch {
      setError("Could not reach the server. Are both servers running?");
      setPhase("error");
    }
  }

  async function submit() {
    const mimeType = mimeRef.current;
    const transcript = liveText.trim() || transcriptRef.current.trim() || liveTextRef.current.trim();
    if (transcript.length < 8 && chunksRef.current.length === 0) {
      setPhase("review"); // phones record no audio — too little heard, let them type
      return;
    }
    setPhase("processing");
    setAgentStep("Understanding your call…");
    const loc = effectiveCoords();

    try {
      let payload: Record<string, unknown>;
      if (transcript.length >= 8) {
        // FAST PATH — transcript only, ~2-3s total understanding.
        payload = { transcript, latitude: loc?.lat ?? null, longitude: loc?.lon ?? null, profileId: localStorage.getItem("pd_profile_id") };
      } else {
        setAgentStep("Analyzing audio…");
        const blob = new Blob(chunksRef.current, { type: mimeType });
        const audioBase64 = await new Promise<string>((resolve, reject) => {
          const fr = new FileReader();
          fr.onload = () => resolve((fr.result as string).split(",")[1] ?? "");
          fr.onerror = reject;
          fr.readAsDataURL(blob);
        });
        payload = { audioBase64, mimeType: mimeType.split(";")[0], transcript: transcript || undefined, latitude: loc?.lat ?? null, longitude: loc?.lon ?? null, profileId: localStorage.getItem("pd_profile_id") };
      }

      const stepTicker = setInterval(() => {
        setAgentStep((s) =>
          s === "Understanding your call…" ? "Triage agent assessing severity…"
          : s === "Triage agent assessing severity…" ? "Hospital + ambulance agents matching in parallel…"
          : s === "Hospital + ambulance agents matching in parallel…" ? "Routing agent computing both legs…"
          : "Verifier auditing plan → dispatching…"
        );
      }, 1600);

      const res = await fetch("/api/voice-emergency", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(payload),
      });
      const data = await res.json();
      clearInterval(stepTicker);

      if (data.status === "NEED_LOCATION") {
        setError(data.error);
        setPhase("error");
        return;
      }
      if (!data.emergencyId) {
        setError(data.error ?? "Something went wrong. Please try again.");
        setPhase("error");
        return;
      }
      try {
        const engine = langRef.current.toLowerCase().startsWith("hi") ? "Hindi" : "English";
        localStorage.setItem("pd_caller_lang", data.intake?.detectedLanguage || engine);
      } catch { /* ignore */ }
      router.push(`/live/${data.emergencyId}`);
    } catch {
      setError("Could not reach the server. Are both servers running?");
      setPhase("error");
    }
  }

  const locReady = !!effectiveCoords();

  return (
    <div className="glass-panel flex flex-col items-center gap-5 rounded-2xl p-8 text-center">
      {/* UBER-STYLE DISPATCH SEARCH: pulsing radar + live agent checklist */}
      {phase === "processing" && (
        <div className="fixed inset-0 z-[190] flex flex-col bg-[#050b16]">
          <div className="relative flex-1 overflow-hidden">
            {(() => {
              const loc = effectiveCoords();
              return loc ? (
                <SearchRadarMap lat={loc.lat} lon={loc.lon} />
              ) : (
                <div className="h-full w-full" style={{ background: "#dfe7f0" }} />
              );
            })()}
            <div className="absolute top-4 left-1/2 -translate-x-1/2 z-[1000] bg-surface/90 backdrop-blur rounded-full px-4 py-1.5 text-label-md uppercase tracking-widest font-bold text-on-surface flex items-center gap-2 pointer-events-none shadow-lg">
              <span className="w-2 h-2 rounded-full bg-secondary animate-pulse inline-block" />
              Locating nearest ambulances
            </div>
          </div>
          <div className="rounded-t-3xl bg-surface border-t border-white/10 p-6 pb-8 space-y-4 text-left">
            <div>
              <h3 className="font-display text-headline-md font-bold text-on-surface">Searching for help nearby…</h3>
              <div className="mt-3 h-1.5 rounded-full bg-white/10 overflow-hidden">
                <div className="sos-progress h-full w-1/3 rounded-full bg-gradient-to-r from-primary to-secondary" />
              </div>
            </div>
            <div className="space-y-2.5">
              {AGENT_STEPS.map((s2, i) => {
                const idx = AGENT_STEPS.indexOf(agentStep);
                const cur = idx === -1 ? 0 : idx;
                const done = i < cur;
                const active = i === cur;
                return (
                  <div key={s2} className="flex items-center gap-2.5">
                    {done ? (
                      <span className="w-4 h-4 rounded-full bg-secondary text-on-secondary text-[10px] font-bold flex items-center justify-center shrink-0">✓</span>
                    ) : active ? (
                      <span className="w-4 h-4 rounded-full border-2 border-secondary/30 border-t-secondary animate-spin shrink-0" />
                    ) : (
                      <span className="w-4 h-4 rounded-full bg-white/10 shrink-0" />
                    )}
                    <span className={`text-body-sm ${done ? "text-on-surface-variant line-through" : active ? "text-on-surface font-bold" : "text-on-surface-variant/40"}`}>{s2}</span>
                  </div>
                );
              })}
              {AGENT_STEPS.indexOf(agentStep) === -1 && agentStep && (
                <p className="text-body-sm text-secondary font-bold flex items-center gap-2">
                  <span className="w-4 h-4 rounded-full border-2 border-secondary/30 border-t-secondary animate-spin inline-block shrink-0" />
                  {agentStep}
                </p>
              )}
            </div>
            {liveText && <p className="text-body-sm text-on-surface-variant border-t border-white/5 pt-3">&ldquo;{liveText}&rdquo;</p>}
          </div>
          <style>{`
            .sos-progress{animation:sosProg 1.4s ease-in-out infinite;}
            @keyframes sosProg{0%{transform:translateX(-110%)}100%{transform:translateX(330%)}}
          `}</style>
        </div>
      )}
      {armed && sosCountdown === null && (
        <div className="fixed inset-0 z-[200] bg-black/95 flex flex-col items-center justify-center gap-6 p-8 text-center">
          <span className="material-symbols-outlined text-primary status-pulse" style={{ fontSize: 72 }}>gpp_maybe</span>
          <div>
            <p className="font-display text-headline-lg font-black text-on-surface tracking-tight">SOS GUARD ARMED</p>
            <p className="text-body-md text-on-surface-variant mt-2 max-w-sm">
              Screen stays awake. Shake the phone hard <b>3 times</b> — an ambulance dispatches
              to your live location automatically. Works from a pocket or bedside.
            </p>
          </div>
          <div className="flex items-center gap-2 text-[11px] uppercase tracking-[0.16em] font-semibold text-secondary">
            <span className="w-2 h-2 rounded-full bg-secondary animate-pulse inline-block" />
            Motion sensor live · GPS locked
          </div>
          <button
            onClick={disarmGuard}
            className="px-6 py-3 rounded-xl border border-white/15 text-body-sm font-bold text-on-surface-variant hover:bg-white/5"
          >
            Disarm
          </button>
        </div>
      )}
      {(liveText || phase === "processing" || phase === "review") && (
        <div className="w-full space-y-2 text-left">
          {(liveText || phase === "review") && (
            <div className="flex justify-end w-full">
              <div className="w-full sm:max-w-[85%] bg-primary-container/20 border border-primary/20 rounded-2xl rounded-br-sm px-4 py-2">
                <p className="text-label-md uppercase text-primary font-bold mb-0.5">
                  You {phase === "review" ? "· check & edit if needed" : ""}
                </p>
                {phase === "review" ? (
                  <textarea
                    value={liveText}
                    onChange={(e) => setLiveText(e.target.value)}
                    rows={3}
                    placeholder="Your words appear here — type if the transcript missed something"
                    className="w-full bg-transparent text-body-md text-on-surface focus:outline-none resize-none placeholder:text-white/20"
                  />
                ) : (
                  <p className="text-body-md text-on-surface">{liveText}</p>
                )}
              </div>
            </div>
          )}
          {phase === "processing" && (
            <div className="flex justify-start">
              <div className="max-w-[85%] bg-secondary/10 border border-secondary/20 rounded-2xl rounded-bl-sm px-4 py-2">
                <p className="text-label-md uppercase text-secondary font-bold mb-0.5">Dispatch Agent</p>
                <p className="text-body-md text-on-surface flex items-center gap-2">
                  <span className="h-3 w-3 animate-spin rounded-full border-2 border-secondary/30 border-t-secondary inline-block" />
                  {agentStep}
                </p>
              </div>
            </div>
          )}
        </div>
      )}

      {phase === "idle" || phase === "error" ? (
        sosCountdown !== null ? (
          <div className="rounded-2xl border-2 border-error/50 bg-error-container/20 px-8 py-8 max-w-md w-full">
            <p className="font-display text-[44px] leading-none font-black text-error tracking-tight flex items-center justify-center gap-3">
              <span className="material-symbols-outlined mso-fill" style={{ fontSize: 44 }}>sos</span>
              <span className="num">{sosCountdown}</span>
            </p>
            <p className="font-display text-headline-md font-bold text-on-surface mt-3">Emergency SOS triggered</p>
            <p className="text-body-sm text-on-surface-variant mt-1">
              Ambulance dispatches to your live location in {sosCountdown}s — no voice needed.
            </p>
            <button
              onClick={cancelHardwareSOS}
              className="mt-5 w-full py-3.5 rounded-xl border-2 border-white/20 font-bold text-on-surface hover:bg-white/5 active:scale-[0.98] transition"
            >
              Cancel — I&apos;m safe
            </button>
          </div>
        ) : (
        <>
          <div className="relative py-3">
            <span className="mic-ring" />
            <span className="mic-ring mic-ring--2" />
            <button onClick={startRecording} className="mic-btn" aria-label="Start emergency voice recording">
              <span className="material-symbols-outlined mso-fill" style={{ fontSize: 52 }}>mic</span>
            </button>
          </div>
          <div>
            <p className="font-display text-headline-md font-bold text-on-surface tracking-tight">Tap and speak — any language</p>
            <p className="text-body-sm text-on-surface-variant mt-1 max-w-md">
              Say what happened and who the patient is — dispatch is automatic. Can&apos;t speak at all? Just tap and stay silent: Silent SOS sends help to your location.
            </p>
          </div>
          <div className="flex items-center gap-4 flex-wrap justify-center text-[11px] uppercase tracking-[0.14em] font-semibold">
            <span className="flex items-center gap-1.5 text-secondary"><span className="material-symbols-outlined" style={{ fontSize: 15 }}>translate</span>Auto language</span>
            <span className={`flex items-center gap-1.5 ${locReady ? "text-secondary" : "text-tertiary"}`}>
              <span className="material-symbols-outlined" style={{ fontSize: 15 }}>{locReady ? "my_location" : "location_searching"}</span>
              {locReady ? "Location locked" : "Locating…"}
            </span>
            {needMotionPerm ? (
              <button onClick={enableShake} className="flex items-center gap-1.5 text-tertiary border border-tertiary/30 rounded-full px-2.5 py-1 hover:bg-tertiary/10">
                <span className="material-symbols-outlined" style={{ fontSize: 15 }}>vibration</span>Enable Shake SOS
              </button>
            ) : (
              <span className="flex items-center gap-1.5 text-secondary"><span className="material-symbols-outlined" style={{ fontSize: 15 }}>vibration</span>Shake ×3 = SOS</span>
            )}
            {!needMotionPerm && (
              <button onClick={armGuard} className="flex items-center gap-1.5 text-primary border border-primary/30 rounded-full px-2.5 py-1 hover:bg-primary/10">
                <span className="material-symbols-outlined" style={{ fontSize: 15 }}>gpp_maybe</span>Arm SOS Guard
              </button>
            )}
          </div>
          {error && (
            <div className="rounded-lg border border-error/30 bg-error-container/20 px-4 py-3 text-body-sm text-on-error-container max-w-md">
              {error}
            </div>
          )}
        </>
        )
      ) : phase === "review" ? (
        <>
          <button
            onClick={submit}
            className="w-full max-w-md py-5 rounded-2xl bg-gradient-to-r from-error-container to-primary-container text-on-error-container font-black text-xl uppercase tracking-tight flex items-center justify-center gap-3 emergency-glow hover:brightness-110 active:scale-[0.98] transition"
          >
            <span className="material-symbols-outlined mso-fill" style={{ fontSize: 32 }}>emergency_share</span>
            Dispatch Ambulance
          </button>
          <button
            onClick={startRecording}
            className="text-label-md uppercase font-bold text-on-surface-variant border border-white/10 rounded-full px-4 py-2 hover:bg-white/5 transition"
          >
            Speak again
          </button>
        </>
      ) : phase === "recording" ? (
        <>
          <div className="relative py-3">
            <button onClick={stopRecording} className="mic-btn mic-btn--rec" aria-label="Stop recording and dispatch">
              <span className="material-symbols-outlined mso-fill" style={{ fontSize: 46 }}>graphic_eq</span>
            </button>
          </div>
          {silentCountdown !== null ? (
            <div className="rounded-xl border border-error/40 bg-error-container/15 px-6 py-4 max-w-md">
              <p className="font-display text-headline-md font-bold text-error tracking-tight flex items-center justify-center gap-2">
                <span className="material-symbols-outlined mso-fill">sos</span>
                Silent SOS in <span className="num">{silentCountdown}s</span>
              </p>
              <p className="text-body-sm text-on-surface-variant mt-1">
                Can&apos;t speak? Stay still — help dispatches to your location automatically.
              </p>
              <button
                onClick={() => { silentCancelledRef.current = true; setSilentCountdown(null); }}
                className="mt-3 px-4 py-2 rounded-full border border-white/15 text-body-sm text-on-surface hover:bg-white/5"
              >
                I can speak — cancel
              </button>
            </div>
          ) : (
          <div>
            <p className="font-display text-headline-md font-bold text-primary tracking-tight">Listening <span className="num">{seconds}s</span>{langLabel && <span className="text-body-sm text-on-surface-variant font-normal"> · {langLabel}</span>}</p>
            <p className="text-body-sm text-on-surface-variant mt-1">
              Your words appear above. Go silent for 2s → auto-dispatch. Or tap to dispatch now.
            </p>
          </div>
          )}
        </>
      ) : (
        <p className="text-label-md uppercase tracking-widest text-on-surface-variant animate-pulse">
          Autonomous dispatch in progress
        </p>
      )}
      <p className="text-[10px] uppercase tracking-[0.16em] text-on-surface-variant/45">
        Any language · GPS auto-shared · records attach only when it is you · demo build
      </p>
    </div>
  );
}

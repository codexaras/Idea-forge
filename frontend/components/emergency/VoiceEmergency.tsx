"use client";

import { useEffect, useRef, useState } from "react";
import { useRouter } from "next/navigation";

type Phase = "idle" | "recording" | "review" | "processing" | "error";
const MAX_SECONDS = 30;

interface SR {
  lang: string; continuous: boolean; interimResults: boolean;
  onresult: (e: { results: ArrayLike<{ 0: { transcript: string; confidence?: number }; isFinal: boolean }> }) => void;
  start: () => void; stop: () => void;
}

/* ---- language detection: keep Hindi in Devanagari, English in English ---- */
const HINDI_ROMAN = ["mujhe", "mujhko", "mera", "mere", "meri", "raha", "rahi", "rha", "hai", "hain", "nahi", "nhi", "dard", "seene", "sine", "saans", "sans", "gaya", "gayi", "karo", "jaldi", "bhejo", "madad", "haddi", "toot", "ghayal", "bahut", "tez", "aa", "ko", "ka", "ki", "se", "par", "aur", "kya", "abhi", "yahan", "wahan", "bhai", "papa", "dost"];
const ENGLISH_WORDS = ["the", "is", "my", "i", "am", "have", "having", "pain", "help", "chest", "breathing", "breathe", "heart", "attack", "please", "emergency", "accident", "injured", "broken", "bone", "leg", "bleeding", "friend", "father", "mother", "severe", "can't", "cannot", "need", "ambulance"];

function detectLang(text: string): "hi" | "en" | null {
  if (/[ऀ-ॿ]/.test(text)) return "hi"; // Devanagari script = Hindi
  const words = text.toLowerCase().split(/\s+/).filter(Boolean);
  if (words.length < 3) return null;
  const hi = words.filter((w) => HINDI_ROMAN.includes(w)).length;
  const en = words.filter((w) => ENGLISH_WORDS.includes(w)).length;
  if (hi >= 2 && hi > en) return "hi";
  if (en >= 2 && en > hi) return "en";
  return null;
}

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
  const [langLabel, setLangLabel] = useState("");

  useEffect(() => {
    navigator.geolocation?.getCurrentPosition(
      (pos) => { gpsRef.current = { lat: pos.coords.latitude, lon: pos.coords.longitude }; },
      () => undefined,
      { enableHighAccuracy: true, timeout: 8000 }
    );
    return () => {
      if (timerRef.current) clearInterval(timerRef.current);
      if (silenceTimerRef.current) clearInterval(silenceTimerRef.current);
    };
  }, []);

  function effectiveCoords() {
    return coords ?? gpsRef.current;
  }

  function swapLanguage(to: string) {
    if (langSwitchesRef.current >= 2) return;
    langSwitchesRef.current += 1;
    langRef.current = to;
    confidencesRef.current = [];
    // wrong-language text is garbage — clear it so the correct script starts clean
    transcriptRef.current = "";
    liveTextRef.current = "";
    setLiveText("");
    setLangLabel(to.startsWith("hi") ? "हिन्दी" : "English");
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
            finalT += r[0].transcript + " ";
            if (typeof r[0].confidence === "number" && r[0].confidence > 0) confidencesRef.current.push(r[0].confidence);
          } else interimT += r[0].transcript + " ";
        }
        transcriptRef.current = finalT.trim();
        liveTextRef.current = (finalT + interimT).trim();
        setLiveText(liveTextRef.current);
        lastSpeechRef.current = Date.now();

        // LANGUAGE GUARD — never mix scripts:
        const cur = langRef.current.toLowerCase();
        const detected = detectLang(liveTextRef.current);
        if (detected === "hi" && cur.startsWith("en") && !/[\u0900-\u097F]/.test(liveTextRef.current)) {
          swapLanguage("hi-IN"); // romanized-Hindi words caught by English engine
          return;
        }
        if (detected === "en" && cur.startsWith("hi") && !/[\u0900-\u097F]/.test(liveTextRef.current)) {
          swapLanguage("en-IN");
          return;
        }
        // low recognizer confidence over multiple phrases = wrong engine
        const conf = confidencesRef.current;
        if (conf.length >= 2) {
          const avg = conf.reduce((a, b) => a + b, 0) / conf.length;
          if (avg < 0.45) swapLanguage(cur.startsWith("hi") ? "en-IN" : "hi-IN");
        }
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
    try {
      const stream = await navigator.mediaDevices.getUserMedia({ audio: true });
      const mimeType = MediaRecorder.isTypeSupported("audio/webm") ? "audio/webm" : "";
      const rec = new MediaRecorder(stream, mimeType ? { mimeType } : undefined);
      chunksRef.current = [];
      rec.ondataavailable = (e) => { if (e.data.size > 0) chunksRef.current.push(e.data); };
      rec.onstop = () => {
        stream.getTracks().forEach((t) => t.stop());
        mimeRef.current = rec.mimeType || "audio/webm";
        const hasText = (transcriptRef.current || liveTextRef.current || "").trim().length >= 8;
        if (autoSubmitRef.current || hasText) {
          void submit(); // dispatch immediately — no button click needed
        } else {
          setPhase("review"); // nothing was understood — let them type it
        }
      };
      rec.start();
      mediaRef.current = rec;

      // LIVE transcript — AUTO language: start with the device language and
      // hot-swap English<->Hindi if nothing is being understood. Any other
      // language is handled by the Gemini audio path automatically.
      langRef.current = navigator.language || "en-IN";
      langSwitchesRef.current = 0;
      confidencesRef.current = [];
      recordStartRef.current = Date.now();
      setLangLabel(langRef.current.toLowerCase().startsWith("hi") ? "हिन्दी" : "English");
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
    try { recognitionRef.current?.stop(); } catch { /* ignore */ }
    if (mediaRef.current && mediaRef.current.state !== "inactive") {
      mediaRef.current.stop(); // onstop decides: dispatch or review
    } else {
      setPhase("review");
    }
  }

  async function submit() {
    const mimeType = mimeRef.current;
    setPhase("processing");
    setAgentStep("Understanding your call…");
    const loc = effectiveCoords();
    const transcript = liveText.trim() || transcriptRef.current.trim() || liveTextRef.current.trim();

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
          s === "Understanding your call…" ? "Scanning nearby hospitals & beds…"
          : s === "Scanning nearby hospitals & beds…" ? "Selecting lowest-ETA ambulance…"
          : "Dispatching…"
        );
      }, 1800);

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
      router.push(`/live/${data.emergencyId}`);
    } catch {
      setError("Could not reach the server. Are both servers running?");
      setPhase("error");
    }
  }

  const locReady = !!effectiveCoords();

  return (
    <div className="glass-panel flex flex-col items-center gap-5 rounded-2xl p-8 text-center">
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
              Say what happened and who the patient is. Stop speaking for 2 seconds — the ambulance dispatches automatically.
            </p>
          </div>
          <div className="flex items-center gap-4 flex-wrap justify-center text-[11px] uppercase tracking-[0.14em] font-semibold">
            <span className="flex items-center gap-1.5 text-secondary"><span className="material-symbols-outlined" style={{ fontSize: 15 }}>translate</span>Auto language</span>
            <span className={`flex items-center gap-1.5 ${locReady ? "text-secondary" : "text-tertiary"}`}>
              <span className="material-symbols-outlined" style={{ fontSize: 15 }}>{locReady ? "my_location" : "location_searching"}</span>
              {locReady ? "Location locked" : "Locating…"}
            </span>
          </div>
          {error && (
            <div className="rounded-lg border border-error/30 bg-error-container/20 px-4 py-3 text-body-sm text-on-error-container max-w-md">
              {error}
            </div>
          )}
        </>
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
          <div>
            <p className="font-display text-headline-md font-bold text-primary tracking-tight">Listening <span className="num">{seconds}s</span>{langLabel && <span className="text-body-sm text-on-surface-variant font-normal"> · {langLabel}</span>}</p>
            <p className="text-body-sm text-on-surface-variant mt-1">
              Your words appear above. Go silent for 2s → auto-dispatch. Or tap to dispatch now.
            </p>
          </div>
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

"use client";

import { useEffect, useRef, useState } from "react";
import { useRouter } from "next/navigation";

type Phase = "idle" | "recording" | "processing" | "error";

const MAX_SECONDS = 45;

export default function VoiceEmergency() {
  const router = useRouter();
  const [phase, setPhase] = useState<Phase>("idle");
  const [seconds, setSeconds] = useState(0);
  const [error, setError] = useState<string | null>(null);
  const [detected, setDetected] = useState<string | null>(null);

  const mediaRef = useRef<MediaRecorder | null>(null);
  const chunksRef = useRef<Blob[]>([]);
  const coordsRef = useRef<{ lat: number; lon: number } | null>(null);
  const transcriptRef = useRef<string>("");
  const recognitionRef = useRef<{ stop: () => void } | null>(null);
  const timerRef = useRef<ReturnType<typeof setInterval> | null>(null);

  useEffect(() => {
    // Grab location immediately — the caller may not be able to say the address.
    navigator.geolocation?.getCurrentPosition(
      (pos) => { coordsRef.current = { lat: pos.coords.latitude, lon: pos.coords.longitude }; },
      () => undefined,
      { enableHighAccuracy: true, timeout: 10000 }
    );
    return () => { if (timerRef.current) clearInterval(timerRef.current); };
  }, []);

  async function startRecording() {
    setError(null);
    try {
      const stream = await navigator.mediaDevices.getUserMedia({ audio: true });
      const mimeType = MediaRecorder.isTypeSupported("audio/webm") ? "audio/webm" : "";
      const rec = new MediaRecorder(stream, mimeType ? { mimeType } : undefined);
      chunksRef.current = [];
      rec.ondataavailable = (e) => { if (e.data.size > 0) chunksRef.current.push(e.data); };
      rec.onstop = () => {
        stream.getTracks().forEach((t) => t.stop());
        void submit(rec.mimeType || "audio/webm");
      };
      rec.start();
      mediaRef.current = rec;

      // Optional live transcript as a backup extraction path
      try {
        const w = window as unknown as { webkitSpeechRecognition?: new () => { lang: string; continuous: boolean; interimResults: boolean; onresult: (e: { results: ArrayLike<ArrayLike<{ transcript: string }>> }) => void; start: () => void; stop: () => void } };
        if (w.webkitSpeechRecognition) {
          const sr = new w.webkitSpeechRecognition();
          sr.lang = navigator.language || "en-US";
          sr.continuous = true;
          sr.interimResults = false;
          sr.onresult = (e) => {
            let t = "";
            for (let i = 0; i < e.results.length; i++) t += e.results[i][0].transcript + " ";
            transcriptRef.current = t.trim();
          };
          sr.start();
          recognitionRef.current = sr;
        }
      } catch { /* transcript is optional */ }

      setSeconds(0);
      setPhase("recording");
      timerRef.current = setInterval(() => {
        setSeconds((s) => {
          if (s + 1 >= MAX_SECONDS) stopRecording();
          return s + 1;
        });
      }, 1000);
    } catch {
      setError("Microphone access denied. Please allow the microphone and try again.");
      setPhase("error");
    }
  }

  function stopRecording() {
    if (timerRef.current) clearInterval(timerRef.current);
    try { recognitionRef.current?.stop(); } catch { /* ignore */ }
    if (mediaRef.current && mediaRef.current.state !== "inactive") {
      setPhase("processing");
      mediaRef.current.stop(); // onstop() submits
    }
  }

  async function submit(mimeType: string) {
    setPhase("processing");
    try {
      const blob = new Blob(chunksRef.current, { type: mimeType });
      const audioBase64 = await new Promise<string>((resolve, reject) => {
        const fr = new FileReader();
        fr.onload = () => resolve((fr.result as string).split(",")[1] ?? "");
        fr.onerror = reject;
        fr.readAsDataURL(blob);
      });

      const res = await fetch("/api/voice-emergency", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          audioBase64,
          mimeType: mimeType.split(";")[0],
          transcript: transcriptRef.current || undefined,
          latitude: coordsRef.current?.lat ?? null,
          longitude: coordsRef.current?.lon ?? null,
        }),
      });
      const data = await res.json();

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
      if (data.intake?.detectedLanguage) setDetected(data.intake.detectedLanguage);
      router.push(`/emergency/result/${data.emergencyId}`);
    } catch {
      setError("Could not reach the server. Are both servers running?");
      setPhase("error");
    }
  }

  return (
    <div className="flex flex-col items-center gap-6 rounded-xl border border-slate-800 bg-slate-900 p-10 text-center">
      {phase === "idle" || phase === "error" ? (
        <>
          <button
            onClick={startRecording}
            className="h-40 w-40 rounded-full bg-red-600 hover:bg-red-500 text-6xl shadow-lg shadow-red-900/50 active:scale-95 transition"
            aria-label="Start emergency voice recording"
          >
            🎤
          </button>
          <div>
            <p className="text-xl font-bold">Tap and speak — any language</p>
            <p className="text-sm text-slate-400 mt-2 max-w-md">
              Say what happened, who the patient is, their age, and where you are.
              Your device location is used automatically. Tap again to finish.
            </p>
          </div>
          {error && (
            <div className="rounded-lg border border-red-800 bg-red-950 px-4 py-3 text-sm text-red-300 max-w-md">
              {error}
            </div>
          )}
        </>
      ) : phase === "recording" ? (
        <>
          <button
            onClick={stopRecording}
            className="h-40 w-40 rounded-full bg-red-600 text-6xl animate-pulse ring-8 ring-red-900/40"
            aria-label="Stop recording and dispatch"
          >
            ⏹
          </button>
          <div>
            <p className="text-xl font-bold text-red-400">Listening… {seconds}s</p>
            <p className="text-sm text-slate-400 mt-2">
              Speak clearly. Tap the button when finished — dispatch starts immediately.
            </p>
          </div>
        </>
      ) : (
        <>
          <div className="h-16 w-16 animate-spin rounded-full border-4 border-slate-700 border-t-red-500" />
          <div>
            <p className="text-xl font-bold">Understanding your call…</p>
            <p className="text-sm text-slate-400 mt-2">
              Transcribing{detected ? ` (${detected})` : ""}, assessing severity, matching
              hospital and ambulance, calculating routes…
            </p>
          </div>
        </>
      )}
      <p className="text-xs text-slate-600">
        🌐 Works in any language · 📍 location shared automatically · hackathon demo
      </p>
    </div>
  );
}

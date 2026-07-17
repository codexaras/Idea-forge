"use client";

/**
 * JeevanSetu speaks back — reassurance in the caller's own language.
 * 8 languages, native script. If the device lacks a voice for the caller's
 * language, it gracefully falls back to Hindi, then English — it NEVER reads
 * one language's script with another language's voice, and never stays silent.
 */

export function langToBcp47(detected?: string | null): string {
  const d = (detected ?? "").toLowerCase();
  if (d.includes("hindi") || d === "hi" || d.startsWith("hi-")) return "hi-IN";
  if (d.includes("telugu") || d.startsWith("te")) return "te-IN";
  if (d.includes("tamil") || d.startsWith("ta")) return "ta-IN";
  if (d.includes("marathi") || d.startsWith("mr")) return "mr-IN";
  if (d.includes("kannada") || d.startsWith("kn")) return "kn-IN";
  if (d.includes("bengali") || d.includes("bangla") || d.startsWith("bn")) return "bn-IN";
  if (d.includes("gujarati") || d.startsWith("gu")) return "gu-IN";
  return "en-IN";
}

const DISPATCH_T: Record<string, (u: string, e: number, h: string) => string> = {
  "hi-IN": (u, e, h) => `मदद आ रही है। एम्बुलेंस ${u} भेज दी गई है, लगभग ${e} मिनट में आप तक पहुंचेगी। आपको ${h} ले जाया जाएगा। घबराइए मत, शांत रहिए।`,
  "te-IN": (u, e, h) => `సహాయం వస్తోంది. అంబులెన్స్ ${u} పంపబడింది, సుమారు ${e} నిమిషాల్లో మీ దగ్గరకు చేరుకుంటుంది. మిమ్మల్ని ${h} కి తీసుకెళ్తారు. భయపడకండి.`,
  "ta-IN": (u, e, h) => `உதவி வருகிறது. ஆம்புலன்ஸ் ${u} அனுப்பப்பட்டது, சுமார் ${e} நிமிடங்களில் உங்களை வந்தடையும். நீங்கள் ${h} மருத்துவமனைக்கு அழைத்துச் செல்லப்படுவீர்கள். பயப்பட வேண்டாம்.`,
  "mr-IN": (u, e, h) => `मदत येत आहे. रुग्णवाहिका ${u} पाठवली आहे, सुमारे ${e} मिनिटांत तुमच्यापर्यंत पोहोचेल. तुम्हाला ${h} येथे नेले जाईल. घाबरू नका.`,
  "kn-IN": (u, e, h) => `ಸಹಾಯ ಬರುತ್ತಿದೆ. ಆಂಬ್ಯುಲೆನ್ಸ್ ${u} ಕಳುಹಿಸಲಾಗಿದೆ, ಸುಮಾರು ${e} ನಿಮಿಷಗಳಲ್ಲಿ ನಿಮ್ಮ ಬಳಿ ತಲುಪುತ್ತದೆ. ನಿಮ್ಮನ್ನು ${h} ಗೆ ಕರೆದೊಯ್ಯಲಾಗುವುದು. ಭಯಪಡಬೇಡಿ.`,
  "bn-IN": (u, e, h) => `সাহায্য আসছে। অ্যাম্বুলেন্স ${u} পাঠানো হয়েছে, প্রায় ${e} মিনিটে আপনার কাছে পৌঁছাবে। আপনাকে ${h} এ নিয়ে যাওয়া হবে। ভয় পাবেন না।`,
  "gu-IN": (u, e, h) => `મદદ આવી રહી છે. એમ્બ્યુલન્સ ${u} મોકલવામાં આવી છે, લગભગ ${e} મિનિટમાં તમારી પાસે પહોંચશે. તમને ${h} લઈ જવામાં આવશે. ગભરાશો નહીં.`,
  "en-IN": (u, e, h) => `Help is on the way. Ambulance ${u} has been dispatched and will reach you in about ${e} minutes. You will be taken to ${h}. Please stay calm.`,
};

const ARRIVAL_T: Record<string, string> = {
  "hi-IN": "एम्बुलेंस आप तक पहुंच गई है। टीम आपके साथ है।",
  "te-IN": "అంబులెన్స్ మీ దగ్గరకు చేరుకుంది. బృందం మీతో ఉంది.",
  "ta-IN": "ஆம்புலன்ஸ் உங்களை வந்தடைந்தது. குழு உங்களுடன் உள்ளது.",
  "mr-IN": "रुग्णवाहिका तुमच्यापर्यंत पोहोचली आहे. टीम तुमच्यासोबत आहे.",
  "kn-IN": "ಆಂಬ್ಯುಲೆನ್ಸ್ ನಿಮ್ಮ ಬಳಿ ತಲುಪಿದೆ. ತಂಡ ನಿಮ್ಮೊಂದಿಗಿದೆ.",
  "bn-IN": "অ্যাম্বুলেন্স আপনার কাছে পৌঁছে গেছে। দল আপনার সাথে আছে।",
  "gu-IN": "એમ્બ્યુલન્સ તમારી પાસે પહોંચી ગઈ છે. ટીમ તમારી સાથે છે.",
  "en-IN": "The ambulance has reached you. The crew is with you now.",
};

/** Wait for the voice list (loads async in Chrome). */
function voicesReady(): Promise<SpeechSynthesisVoice[]> {
  return new Promise((resolve) => {
    try {
      const v = speechSynthesis.getVoices();
      if (v.length) return resolve(v);
      const t = setTimeout(() => resolve(speechSynthesis.getVoices()), 400);
      speechSynthesis.onvoiceschanged = () => { clearTimeout(t); resolve(speechSynthesis.getVoices()); };
    } catch { resolve([]); }
  });
}

function pickVoice(voices: SpeechSynthesisVoice[], lang: string): SpeechSynthesisVoice | null {
  return voices.find((v) => v.lang.replace("_", "-") === lang)
    ?? voices.find((v) => v.lang.replace("_", "-").startsWith(lang.split("-")[0]))
    ?? null;
}

/** Speak text+voice matched to caller's language, with hi→en fallback chain. */
async function speakIn(lang: string, build: (finalLang: string) => string) {
  try {
    if (typeof speechSynthesis === "undefined") return;
    const voices = await voicesReady();
    // choose the best language the DEVICE can actually speak
    const chain = [lang, "hi-IN", "en-IN"];
    let finalLang = "en-IN";
    let voice: SpeechSynthesisVoice | null = null;
    for (const l of chain) {
      const v = pickVoice(voices, l);
      if (v) { finalLang = l; voice = v; break; }
    }
    const u = new SpeechSynthesisUtterance(build(finalLang));
    u.lang = finalLang;
    u.rate = 0.95;
    if (voice) u.voice = voice;
    speechSynthesis.cancel();
    speechSynthesis.speak(u);
  } catch { /* voice reply is best-effort */ }
}

export function speakDispatch(lang: string, unit: string, etaMin: number, hospital: string) {
  void speakIn(lang, (l) => (DISPATCH_T[l] ?? DISPATCH_T["en-IN"])(unit, etaMin, hospital));
}

export function speakArrival(lang: string) {
  void speakIn(lang, (l) => ARRIVAL_T[l] ?? ARRIVAL_T["en-IN"]);
}

export function speakDispatchOnce(key: string, lang: string, unit: string, etaMin: number, hospital: string) {
  try {
    if (localStorage.getItem(`pd_spoke_${key}`)) return;
    localStorage.setItem(`pd_spoke_${key}`, "1");
    speakDispatch(lang, unit, etaMin, hospital);
  } catch { /* ignore */ }
}

export function speakArrivalOnce(key: string, lang: string) {
  try {
    if (localStorage.getItem(`pd_spoke_${key}`)) return;
    localStorage.setItem(`pd_spoke_${key}`, "1");
    speakArrival(lang);
  } catch { /* ignore */ }
}

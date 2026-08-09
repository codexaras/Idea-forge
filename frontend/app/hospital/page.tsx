"use client";

/**
 * HOSPITAL COMMAND — decision-first ER console (restructure brief v1.0).
 *
 * Canonical two-axis state model:
 *   Axis A hospitalDecision: PENDING | ACCEPTED          (on-device, demo scope)
 *   Axis B transport:        TO_PATIENT | AT_PATIENT | INBOUND | ARRIVED | COMPLETED
 * The primary action is COMPUTED from (decision × transport) — never from
 * display text — so contradictory labels and invalid actions cannot render.
 */
import { useEffect, useMemo, useState } from "react";
import NotificationCenter from "@/components/ops/NotificationCenter";
import { pushNotification } from "@/lib/notify";

const SIM_SPEED = 6;
const PICKUP_SIM_SECONDS = 60;

/* ---------- clinical command-center tokens (brief §05) ---------- */
const T = {
  canvas: "#06111F", surface: "#0B1728", elevated: "#12243A", border: "#21364F",
  text: "#F7FAFC", muted: "#9CB0C8", blue: "#3377FF", cyan: "#42C7E8",
  green: "#20B486", amber: "#F5A524", red: "#EC5162",
};

/* ---------------- types (existing SOS models only) ---------------- */
interface HospitalAuth {
  code: string; name: string; address: string; updatedAt: string;
  resources?: { generalBedsAvailable: number; icuBedsAvailable: number; ventilatorsAvailable: number; emergencyDoctors: number; specializations: string[] } | null;
}
interface IssuedId { code: string; name: string; activeCases: number }
interface Incident {
  id: string;
  createdAt: string;
  status: string;
  ambulanceToPatientMin: number;
  ambulanceToPatientKm: number;
  patientToHospitalMin: number;
  patientToHospitalKm: number;
  emergencyRequest: {
    id: string; patientName: string; age: number; phone: string; symptoms: string;
    existingConditions?: string | null; address: string; severity?: string | null;
    emergencyCategory?: string | null; status: string; recordsShared?: boolean;
    medicalSummary?: string | null; createdAt: string;
  };
  ambulance: { vehicleNo: string; carrier?: string | null; driverName?: string | null; driverPhone?: string | null; equipment: string[] };
  hospital: { name: string; address: string; resources?: { generalBedsAvailable: number; icuBedsAvailable: number; ventilatorsAvailable: number; specializations: string[] } | null };
}

/* ---------------- emergency-type playbooks ---------------- */
function playbook(category?: string | null): { resources: string[]; tasks: string[] } {
  const c = (category ?? "").toLowerCase();
  if (c.includes("cardiac") || c.includes("heart"))
    return {
      resources: ["ICU bed", "Cardiologist", "Defibrillator", "Ventilator standby", "ECG"],
      tasks: ["Reserve resuscitation bay", "Alert emergency physician", "Alert cardiologist on call", "Prepare ECG + defibrillator", "Ventilator standby", "Notify ICU"],
    };
  if (c.includes("stroke"))
    return {
      resources: ["Emergency bed", "Neurologist", "CT scan", "Stroke team"],
      tasks: ["Reserve emergency bed", "Activate stroke team", "Alert neurologist", "Prepare CT room", "Record last-known-well time"],
    };
  if (c.includes("trauma") || c.includes("injury"))
    return {
      resources: ["Trauma bay", "Imaging", "Orthopaedics", "Blood bank", "Emergency bed"],
      tasks: ["Reserve trauma bay", "Alert trauma surgeon", "Prepare imaging", "Notify blood bank", "Prepare OT if required"],
    };
  if (c.includes("respiratory") || c.includes("breath"))
    return {
      resources: ["Emergency bed", "Ventilator", "Oxygen", "ICU standby"],
      tasks: ["Reserve emergency bed", "Ventilator + oxygen ready", "Alert ICU coordinator", "Alert emergency physician"],
    };
  if (c.includes("burn"))
    return {
      resources: ["Burn unit", "Emergency bed", "Fluids", "Pain management"],
      tasks: ["Reserve emergency bed", "Alert burn specialist", "Prepare fluid resuscitation", "Prepare dressing kit"],
    };
  return {
    resources: ["Emergency bed", "Emergency physician"],
    tasks: ["Reserve emergency bed", "Alert emergency physician", "Prepare triage bay"],
  };
}

/* ---------------- canonical state selectors (brief §04) ---------------- */
type Transport = "TO_PATIENT" | "AT_PATIENT" | "INBOUND" | "ARRIVED" | "COMPLETED";
type Decision = "PENDING" | "ACCEPTED";
type AccEntry = { tasks: Record<string, boolean>; teamReady: boolean; handoff?: boolean };

function simClock(d: Incident) {
  const t0 = new Date(d.createdAt).getTime();
  const elapsed = Math.max(0, ((Date.now() - t0) / 1000) * SIM_SPEED);
  const leg1 = Math.max(60, d.ambulanceToPatientMin * 60);
  const leg2 = Math.max(60, d.patientToHospitalMin * 60);
  const total = leg1 + PICKUP_SIM_SECONDS + leg2;
  const etaHospSec = Math.max(0, total - elapsed);
  return { elapsed, leg1, leg2, etaHospSec };
}

function transportOf(inc: Incident): Transport {
  if (["COMPLETED", "FAILED"].includes(inc.emergencyRequest.status)) return "COMPLETED";
  const { elapsed, leg1, leg2 } = simClock(inc);
  if (elapsed < leg1) return "TO_PATIENT";
  if (elapsed < leg1 + PICKUP_SIM_SECONDS) return "AT_PATIENT";
  if (elapsed < leg1 + PICKUP_SIM_SECONDS + leg2) return "INBOUND";
  return "ARRIVED";
}

const TRANSPORT_LABEL: Record<Transport, string> = {
  TO_PATIENT: "Heading to patient",
  AT_PATIENT: "At patient",
  INBOUND: "Inbound to hospital",
  ARRIVED: "Arrived at hospital",
  COMPLETED: "Case completed",
};

function etaClock(inc: Incident): string {
  const t = transportOf(inc);
  if (t === "ARRIVED") return "Arrived";
  if (t === "COMPLETED") return "—";
  const s = simClock(inc).etaHospSec;
  const mm = Math.floor(s / 60), ss = Math.floor(s % 60);
  return `${String(mm).padStart(2, "0")}:${String(ss).padStart(2, "0")}`;
}

const SEV_RANK: Record<string, number> = { CRITICAL: 0, HIGH: 1, MEDIUM: 2, LOW: 3 };
function sevColor(sev?: string | null) {
  return sev === "CRITICAL" ? T.red : sev === "HIGH" ? T.amber : sev === "MEDIUM" ? T.cyan : T.muted;
}

/** ONE valid primary action, computed from decision × transport (brief rule 3). */
function primaryActionOf(decision: Decision, transport: Transport, acc?: AccEntry):
  { key: "accept" | "ready" | "handoff" | "complete"; label: string; icon: string } | null {
  if (transport === "COMPLETED") return null;
  if (decision === "PENDING") {
    return { key: "accept", label: transport === "ARRIVED" ? "Accept & begin handoff" : "Accept patient", icon: "check_circle" };
  }
  if (transport === "ARRIVED") {
    return acc?.handoff
      ? { key: "complete", label: "Complete handoff", icon: "task_alt" }
      : { key: "handoff", label: "Begin handoff", icon: "handshake" };
  }
  if (!acc?.teamReady) return { key: "ready", label: "Mark team ready", icon: "verified" };
  return null; // accepted, team ready, patient still inbound — nothing to do but monitor
}

const REDIRECT_REASONS = [
  "No emergency bed", "No ICU bed", "Required specialist unavailable",
  "Required equipment unavailable", "ER overloaded", "Technical issue", "Temporary closure",
];

/* ---------------- shared primitives ---------------- */
function Chip({ text, color, icon }: { text: string; color: string; icon?: string }) {
  return (
    <span className="inline-flex items-center gap-1 rounded-md px-2 py-0.5 text-[11px] font-semibold"
      style={{ background: `${color}1f`, color, border: `1px solid ${color}44` }}>
      {icon && <span className="material-symbols-outlined" style={{ fontSize: 13 }}>{icon}</span>}
      {text}
    </span>
  );
}

function Card({ title, icon, children, accent }: { title: string; icon: string; children: React.ReactNode; accent?: string }) {
  return (
    <div className="rounded-xl overflow-hidden" style={{ background: T.surface, border: `1px solid ${T.border}` }}>
      <div className="px-4 py-2.5 flex items-center gap-2" style={{ borderBottom: `1px solid ${T.border}` }}>
        <span className="material-symbols-outlined" style={{ fontSize: 16, color: accent ?? T.muted }}>{icon}</span>
        <span className="text-[12px] font-semibold" style={{ color: T.muted }}>{title}</span>
      </div>
      <div className="p-4">{children}</div>
    </div>
  );
}

/* ---------------- isolated ER shell (no citizen UI) ---------------- */
function ErShell({ children, hospitalName, onSignOut }: { children: React.ReactNode; hospitalName?: string | null; onSignOut?: () => void }) {
  return (
    <div className="min-h-screen" style={{ background: T.canvas, color: T.text }}>
      <header className="fixed top-0 left-0 w-full h-16 flex items-center justify-between px-5 z-40"
        style={{ background: `${T.surface}f2`, borderBottom: `1px solid ${T.border}`, backdropFilter: "blur(12px)" }}>
        <div className="flex items-center gap-3 min-w-0">
          <span className="font-display text-headline-md font-bold tracking-tight flex items-center gap-1.5 shrink-0">
            <span><span style={{ color: T.text }}>Jeevan</span><span className="text-primary">Setu</span></span>
            <span className="inline-flex items-center justify-center w-[20px] h-[20px] rounded-md bg-gradient-to-br from-primary to-primary-container text-white text-[12px] font-black leading-none">✚</span>
          </span>
          <span className="hidden sm:block h-5 w-px" style={{ background: T.border }} />
          <span className="hidden sm:block text-[13px] font-semibold truncate" style={{ color: T.muted }}>
            Hospital Command{hospitalName ? ` · ${hospitalName}` : ""}
          </span>
        </div>
        <div className="flex items-center gap-3">
          <span className="hidden sm:flex items-center gap-1.5 text-[11px] font-semibold" style={{ color: T.green }}>
            <span className="w-1.5 h-1.5 rounded-full animate-pulse inline-block" style={{ background: T.green }} />Live
          </span>
          <NotificationCenter />
          {onSignOut && (
            <button onClick={onSignOut} className="px-3 py-1.5 rounded-lg text-[12px] font-semibold hover:brightness-125 transition"
              style={{ border: `1px solid ${T.border}`, color: T.muted }}>
              Sign out
            </button>
          )}
        </div>
      </header>
      <main className="pt-16 min-h-screen">{children}</main>
    </div>
  );
}

/* ============================ PAGE ============================ */
export default function HospitalDashboard() {
  const [auth, setAuth] = useState<HospitalAuth | null>(null);
  const [loginInput, setLoginInput] = useState("");
  const [loginError, setLoginError] = useState<string | null>(null);
  const [issued, setIssued] = useState<IssuedId[]>([]);
  const [showConsole, setShowConsole] = useState(false);
  const [incidents, setIncidents] = useState<Incident[]>([]);
  const [caseId, setCaseId] = useState<string | null>(null);
  const [loaded, setLoaded] = useState(false);
  const [tab, setTab] = useState<"active" | "history">("active");
  const [redirecting, setRedirecting] = useState<string | null>(null);
  const [redirectReason, setRedirectReason] = useState(REDIRECT_REASONS[0]);
  const [busy, setBusy] = useState(false);
  const [, setTick] = useState(0);
  const [accepted, setAccepted] = useState<Record<string, AccEntry>>({});

  useEffect(() => {
    try { setAccepted(JSON.parse(localStorage.getItem("pd_hospital_accept") ?? "{}")); } catch { /* ignore */ }
    const t = setInterval(() => setTick((x) => x + 1), 1000);
    return () => clearInterval(t);
  }, []);

  function persistAccepted(next: Record<string, AccEntry>) {
    setAccepted(next);
    try { localStorage.setItem("pd_hospital_accept", JSON.stringify(next)); } catch { /* ignore */ }
  }

  async function login(codeRaw: string) {
    setLoginError(null);
    try {
      const res = await fetch("/api/hospital/login", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ accessId: codeRaw }),
      });
      const data = await res.json();
      if (!res.ok) { setLoginError(data.error ?? "Invalid hospital access ID"); return; }
      setAuth(data);
      localStorage.setItem("pd_hospital_code", data.code);
      pushNotification("Hospital signed in", `${data.name} — access verified. Incoming cases are now visible only to you.`);
    } catch {
      setLoginError("Could not reach the server.");
    }
  }
  function logout() {
    localStorage.removeItem("pd_hospital_code");
    setAuth(null); setIncidents([]); setCaseId(null);
  }
  async function loadIncidents(code: string) {
    try {
      const r = await fetch(`/api/hospital/incidents?code=${encodeURIComponent(code)}`);
      if (r.status === 401) { logout(); return; }
      const d: Incident[] = await r.json();
      setIncidents(d);
      setCaseId((cur) => cur ?? d.find((x) => !["COMPLETED", "FAILED"].includes(x.emergencyRequest.status))?.id ?? d[0]?.id ?? null);
    } catch { /* retry on next poll */ }
  }
  async function loadIssued() {
    try { setIssued(await fetch("/api/hospital").then((r) => r.json())); } catch { /* ignore */ }
  }

  useEffect(() => {
    const saved = localStorage.getItem("pd_hospital_code");
    if (saved) void login(saved);
    setLoaded(true);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);
  useEffect(() => {
    if (!auth) return;
    loadIncidents(auth.code);
    const t = setInterval(() => loadIncidents(auth.code), 5000);
    return () => clearInterval(t);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [auth?.code]);

  /* ---------- derived: queue split + sorting (brief rule 4) ---------- */
  const active = useMemo(
    () => incidents
      .filter((i) => !["COMPLETED", "FAILED"].includes(i.emergencyRequest.status))
      .sort((a, b) =>
        (SEV_RANK[a.emergencyRequest.severity ?? ""] ?? 4) - (SEV_RANK[b.emergencyRequest.severity ?? ""] ?? 4) ||
        simClock(a).etaHospSec - simClock(b).etaHospSec),
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [incidents, Math.floor(Date.now() / 5000)]
  );
  const history = useMemo(
    () => incidents.filter((i) => ["COMPLETED", "FAILED"].includes(i.emergencyRequest.status)),
    [incidents]
  );
  const list = tab === "active" ? active : history;
  const current = incidents.find((i) => i.id === caseId) ?? null;
  const latestRes = incidents[0]?.hospital.resources ?? auth?.resources ?? null;

  /* ---------------- actions ---------------- */
  function acceptCase(inc: Incident) {
    const pb = playbook(inc.emergencyRequest.emergencyCategory);
    const next = { ...accepted, [inc.emergencyRequest.id]: { tasks: Object.fromEntries(pb.tasks.map((t) => [t, false])), teamReady: false } };
    persistAccepted(next);
    pushNotification("Patient accepted", `${inc.emergencyRequest.emergencyCategory ?? "Emergency"} case accepted — readiness checklist created. Ambulance ${inc.ambulance.vehicleNo} notified.`);
  }
  function toggleTask(emergencyId: string, task: string) {
    const cur = accepted[emergencyId];
    if (!cur) return;
    persistAccepted({ ...accepted, [emergencyId]: { ...cur, tasks: { ...cur.tasks, [task]: !cur.tasks[task] } } });
  }
  function markTeamReady(inc: Incident) {
    const cur = accepted[inc.emergencyRequest.id];
    if (!cur) return;
    persistAccepted({ ...accepted, [inc.emergencyRequest.id]: { ...cur, teamReady: true } });
    pushNotification("Hospital team ready", `Readiness confirmed for case #${inc.emergencyRequest.id.slice(-6).toUpperCase()} — sent to ambulance ${inc.ambulance.vehicleNo}.`);
  }
  function beginHandoff(inc: Incident) {
    const cur = accepted[inc.emergencyRequest.id] ?? { tasks: {}, teamReady: true };
    persistAccepted({ ...accepted, [inc.emergencyRequest.id]: { ...cur, handoff: true } });
    pushNotification("Handoff started", `ER team receiving patient of case #${inc.emergencyRequest.id.slice(-6).toUpperCase()} from ${inc.ambulance.vehicleNo}.`);
  }
  async function completeHandoff(inc: Incident) {
    setBusy(true);
    try {
      await fetch(`/api/emergencies/${inc.emergencyRequest.id}`, {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ status: "COMPLETED" }),
      });
      pushNotification("Handoff complete", `Case #${inc.emergencyRequest.id.slice(-6).toUpperCase()} closed — record moved to History (read-only).`);
      if (auth) await loadIncidents(auth.code);
    } catch {
      pushNotification("Could not complete handoff", "Network error — try again.");
    } finally { setBusy(false); }
  }
  async function redirectCase(inc: Incident) {
    setBusy(true);
    try {
      const res = await fetch("/api/hospital/redirect", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ emergencyId: inc.emergencyRequest.id, reason: redirectReason }),
      });
      const data = await res.json();
      if (!res.ok) { pushNotification("Redirect failed", data.error ?? "Could not redirect"); return; }
      pushNotification(
        "Case redirected",
        `Reason: ${redirectReason}. Re-routed to ${data.newHospital.name} (${data.newHospital.distanceKm} km · ETA ${data.newHospital.etaMin} min)${data.newHospital.capacityOverride ? " — capacity override" : ""}.`
      );
      setRedirecting(null);
      if (auth) loadIncidents(auth.code);
    } catch {
      pushNotification("Redirect failed", "Network error");
    } finally { setBusy(false); }
  }

  function runPrimary(inc: Incident, key: "accept" | "ready" | "handoff" | "complete") {
    if (key === "accept") { acceptCase(inc); if (transportOf(inc) === "ARRIVED") beginHandoff(inc); }
    else if (key === "ready") markTeamReady(inc);
    else if (key === "handoff") beginHandoff(inc);
    else void completeHandoff(inc);
  }

  /* ---------------- render ---------------- */
  if (!loaded)
    return <ErShell><p className="p-8 animate-pulse" style={{ color: T.muted }}>Connecting to hospital command…</p></ErShell>;

  if (!auth)
    return (
      <ErShell>
        <div className="max-w-md mx-auto py-16 px-4">
          <div className="rounded-2xl p-8 text-center" style={{ background: T.surface, border: `1px solid ${T.border}` }}>
            <span className="material-symbols-outlined text-primary" style={{ fontSize: 44 }}>local_hospital</span>
            <h2 className="font-display text-headline-md font-bold mt-3 tracking-tight">Hospital Command access</h2>
            <p className="text-body-sm mt-2 mb-5" style={{ color: T.muted }}>
              Enter your hospital&apos;s unique access ID (issued by central dispatch when a case
              is routed to you). Each hospital sees only its own incoming patients.
            </p>
            <form onSubmit={(ev) => { ev.preventDefault(); void login(loginInput); }} className="flex gap-2">
              <input
                value={loginInput}
                onChange={(ev) => setLoginInput(ev.target.value.toUpperCase())}
                placeholder="e.g. H-4X2B9A"
                className="flex-1 rounded-lg px-4 py-3 text-body-md font-mono tracking-widest focus:outline-none focus:ring-2"
                style={{ background: T.canvas, border: `1px solid ${T.border}`, color: T.text }}
              />
              <button type="submit" className="px-5 rounded-lg font-bold text-white hover:brightness-110 transition" style={{ background: T.blue }}>
                Sign in
              </button>
            </form>
            {loginError && (
              <p className="mt-3 text-body-sm rounded-lg px-3 py-2" style={{ color: T.red, background: `${T.red}14`, border: `1px solid ${T.red}44` }}>{loginError}</p>
            )}
          </div>

          <div className="mt-4 rounded-xl overflow-hidden" style={{ background: T.surface, border: `1px solid ${T.border}` }}>
            <button
              onClick={() => { setShowConsole((s) => !s); if (!showConsole) void loadIssued(); }}
              className="w-full px-4 py-3 text-left text-[12px] font-semibold flex justify-between items-center hover:brightness-125"
              style={{ color: T.muted }}
            >
              112 Dispatch console — issued hospital IDs (demo only)
              <span className="material-symbols-outlined">{showConsole ? "expand_less" : "expand_more"}</span>
            </button>
            {showConsole && (
              <div className="px-4 pb-4 space-y-1.5">
                {issued.length === 0 ? (
                  <p className="text-body-sm" style={{ color: T.muted }}>No hospitals have received cases yet — run a Voice SOS dispatch first.</p>
                ) : (
                  issued.map((h) => (
                    <button key={h.code} onClick={() => { setLoginInput(h.code); void login(h.code); }} className="w-full flex justify-between items-center text-left rounded-lg px-3 py-2 hover:bg-white/5">
                      <span className="text-body-sm truncate pr-2" style={{ color: T.text }}>{h.name}</span>
                      <span className="font-mono text-body-sm text-primary shrink-0">{h.code} · {h.activeCases} active</span>
                    </button>
                  ))
                )}
              </div>
            )}
          </div>
        </div>
      </ErShell>
    );

  return (
    <ErShell hospitalName={auth.name} onSignOut={logout}>
      <div className="mx-auto max-w-[1920px] px-4 lg:px-6 py-5 grid gap-4 lg:grid-cols-[300px_minmax(0,1fr)] xl:grid-cols-[304px_minmax(620px,1fr)_336px] items-start">

        {/* ============ INCOMING QUEUE (left) ============ */}
        <aside className="rounded-xl overflow-hidden lg:sticky lg:top-[80px]" style={{ background: T.surface, border: `1px solid ${T.border}` }}>
          <div className="px-4 pt-3.5 pb-0" style={{ borderBottom: `1px solid ${T.border}` }}>
            <div className="flex items-center justify-between">
              <span className="text-[12px] font-semibold" style={{ color: T.muted }}>Incoming cases</span>
              <span className="num text-[12px] font-bold rounded-md px-2 py-0.5" style={{ background: `${T.blue}22`, color: T.cyan }}>{active.length}</span>
            </div>
            <div className="flex gap-1 mt-2.5">
              {(["active", "history"] as const).map((t2) => (
                <button key={t2} onClick={() => { setTab(t2); const first = (t2 === "active" ? active : history)[0]; if (first) setCaseId(first.id); }}
                  className="px-3 py-2 text-[12px] font-semibold rounded-t-lg capitalize transition-colors"
                  style={tab === t2 ? { color: T.text, background: T.elevated, borderBottom: `2px solid ${T.blue}` } : { color: T.muted }}>
                  {t2} {t2 === "active" ? `(${active.length})` : `(${history.length})`}
                </button>
              ))}
            </div>
          </div>
          <div className="max-h-[calc(100vh-220px)] overflow-y-auto divide-y" style={{ borderColor: T.border }}>
            {list.length === 0 && (
              <div className="p-5 text-center">
                <p className="text-body-sm" style={{ color: T.muted }}>
                  {tab === "active" ? "No active inbound cases." : "No completed cases yet."}
                </p>
                {tab === "active" && <p className="text-[11px] mt-1" style={{ color: T.muted, opacity: 0.7 }}>Connection live · auto-refreshes every 5s</p>}
              </div>
            )}
            {list.map((inc) => {
              const sev = inc.emergencyRequest.severity;
              const transport = transportOf(inc);
              const decision: Decision = accepted[inc.emergencyRequest.id] ? "ACCEPTED" : "PENDING";
              const isSel = inc.id === caseId;
              return (
                <button key={inc.id} onClick={() => setCaseId(inc.id)}
                  className="w-full text-left p-3.5 transition-colors hover:bg-white/[0.03]"
                  style={{ background: isSel ? T.elevated : undefined, borderLeft: `3px solid ${isSel ? sevColor(sev) : "transparent"}` }}>
                  <div className="flex items-center justify-between gap-2">
                    <span className="text-[11px] font-bold" style={{ color: sevColor(sev) }}>{sev ?? "ASSESSING"}</span>
                    <span className="num text-[13px] font-bold" style={{ color: transport === "ARRIVED" ? T.green : T.text }}>
                      {transport === "ARRIVED" ? "Arrived" : transport === "COMPLETED" ? "Done" : `ETA ${etaClock(inc)}`}
                    </span>
                  </div>
                  <p className="font-semibold leading-snug mt-0.5 text-[14px]" style={{ color: T.text }}>{inc.emergencyRequest.emergencyCategory ?? "Assessing"}</p>
                  <p className="text-[12px] mt-0.5 truncate" style={{ color: T.muted }}>
                    #{inc.emergencyRequest.id.slice(-6).toUpperCase()} · {inc.ambulance.vehicleNo}
                  </p>
                  <div className="flex items-center gap-1.5 mt-1.5 flex-wrap">
                    <Chip text={TRANSPORT_LABEL[transport]} color={transport === "ARRIVED" ? T.green : T.cyan} />
                    {tab === "active" && (decision === "ACCEPTED"
                      ? <Chip text="Accepted" color={T.green} icon="check" />
                      : <Chip text="Awaiting decision" color={T.amber} icon="pending" />)}
                  </div>
                </button>
              );
            })}
          </div>
        </aside>

        {/* ============ CASE WORKSPACE (centre) ============ */}
        <section className="min-w-0 space-y-4">
          {!current ? (
            <div className="rounded-xl p-12 text-center" style={{ background: T.surface, border: `1px solid ${T.border}`, color: T.muted }}>
              Select a case from the queue.
            </div>
          ) : (() => {
            const inc = current;
            const e = inc.emergencyRequest;
            const transport = transportOf(inc);
            const decision: Decision = accepted[e.id] ? "ACCEPTED" : "PENDING";
            const acc = accepted[e.id];
            const action = primaryActionOf(decision, transport, acc);
            const pb = playbook(e.emergencyCategory);
            const done = acc ? Object.values(acc.tasks).filter(Boolean).length : 0;
            const total = acc ? Object.keys(acc.tasks).length : 0;
            const specs = inc.hospital.resources?.specializations ?? [];
            const readOnly = transport === "COMPLETED";
            return (
              <>
                {/* --- case command header (sticky) --- */}
                <div className="rounded-xl p-4 lg:p-5 sticky top-[72px] z-20"
                  style={{ background: `${T.elevated}fa`, border: `1px solid ${T.border}`, backdropFilter: "blur(10px)" }}>
                  <div className="flex flex-wrap items-center justify-between gap-3">
                    <div className="min-w-0">
                      <p className="font-mono text-[11px]" style={{ color: T.muted }}>Case #{e.id.slice(-6).toUpperCase()}</p>
                      <h2 className="font-display text-[22px] lg:text-[26px] font-bold leading-tight" style={{ color: T.text }}>
                        {e.emergencyCategory ?? "Assessing…"}
                      </h2>
                      <div className="flex items-center gap-1.5 mt-1.5 flex-wrap">
                        <Chip text={e.severity ?? "Assessing"} color={sevColor(e.severity)} icon="emergency" />
                        <Chip text={decision === "ACCEPTED" ? "Accepted by hospital" : "Awaiting decision"} color={decision === "ACCEPTED" ? T.green : T.amber} icon={decision === "ACCEPTED" ? "check" : "pending"} />
                        <Chip text={TRANSPORT_LABEL[transport]} color={transport === "ARRIVED" ? T.green : T.cyan} icon="ambulance" />
                      </div>
                    </div>
                    <div className="flex items-center gap-4">
                      <div className="text-right">
                        <p className="text-[11px] font-semibold" style={{ color: T.muted }}>{transport === "ARRIVED" ? "Arrival" : "Hospital ETA"}</p>
                        <p className="num font-display text-[30px] leading-8 font-bold" style={{ color: transport === "ARRIVED" ? T.green : T.text }}>
                          {etaClock(inc)}
                        </p>
                      </div>
                      <div className="flex flex-col gap-1.5">
                        {action && (
                          <button disabled={busy || (action.key === "ready" && done < total)}
                            onClick={() => runPrimary(inc, action.key)}
                            className="h-12 px-5 rounded-xl font-bold text-white flex items-center gap-2 hover:brightness-110 active:scale-[0.98] transition disabled:opacity-40"
                            style={{ background: action.key === "accept" ? T.green : T.blue }}>
                            <span className="material-symbols-outlined text-[20px]">{action.icon}</span>
                            {action.label}
                          </button>
                        )}
                        {!action && !readOnly && <Chip text="Team ready — monitoring inbound" color={T.green} icon="verified" />}
                        {readOnly && <Chip text="Read-only record" color={T.muted} icon="lock" />}
                        {decision === "PENDING" && !readOnly && (
                          <button onClick={() => setRedirecting(e.id)}
                            className="h-9 rounded-lg text-[12px] font-bold hover:brightness-125 transition"
                            style={{ border: `1px solid ${T.red}55`, color: T.red }}>
                            Redirect
                          </button>
                        )}
                      </div>
                    </div>
                  </div>

                  {redirecting === e.id && (
                    <div className="mt-4 rounded-lg p-4" style={{ background: `${T.red}10`, border: `1px solid ${T.red}44` }}>
                      <p className="text-body-sm font-bold mb-2" style={{ color: T.text }}>
                        Redirect this patient — the dispatch optimiser picks the next suitable hospital. Reason:
                      </p>
                      {transport === "ARRIVED" && <p className="text-[12px] mb-2" style={{ color: T.amber }}>⚠ Patient has already arrived — redirect only if clinically unavoidable.</p>}
                      <div className="flex flex-wrap gap-2">
                        <select value={redirectReason} onChange={(ev) => setRedirectReason(ev.target.value)}
                          className="rounded-lg px-3 py-2 text-body-sm" style={{ background: T.canvas, border: `1px solid ${T.border}`, color: T.text }}>
                          {REDIRECT_REASONS.map((r) => <option key={r}>{r}</option>)}
                        </select>
                        <button disabled={busy} onClick={() => redirectCase(inc)} className="px-4 py-2 rounded-lg font-bold text-white hover:brightness-110 disabled:opacity-50" style={{ background: T.red }}>
                          {busy ? "Re-routing…" : "Confirm redirect"}
                        </button>
                        <button onClick={() => setRedirecting(null)} className="px-4 py-2 rounded-lg text-body-sm" style={{ border: `1px solid ${T.border}`, color: T.muted }}>Cancel</button>
                      </div>
                    </div>
                  )}
                </div>

                {/* --- clinical brief + readiness --- */}
                <div className="grid gap-4 xl:grid-cols-2 items-start">
                  <div className="space-y-4">
                    <Card title="Clinical brief" icon="clinical_notes" accent={T.cyan}>
                      <p className="text-[15px] font-bold" style={{ color: T.text }}>
                        {e.patientName}{e.age > 0 ? `, ${e.age}` : " · age not stated"}
                      </p>
                      <p className="text-[12px] mt-0.5" style={{ color: T.muted }}>{e.phone} · {e.address}</p>
                      <p className="text-body-sm mt-2.5" style={{ color: T.text }}><b>Complaint:</b> {e.symptoms}</p>
                      {e.existingConditions && <p className="text-body-sm mt-1" style={{ color: T.muted }}><b>History:</b> {e.existingConditions}</p>}
                      <div className="mt-3 rounded-lg p-3" style={{ background: `${T.cyan}0d`, border: `1px solid ${T.cyan}33` }}>
                        <p className="text-[11px] font-bold mb-1" style={{ color: T.cyan }}>AI-assisted handoff — requires clinical verification</p>
                        <p className="text-body-sm" style={{ color: T.muted }}>
                          {e.patientName}{e.age > 0 ? `, ${e.age}` : ", age not stated"}. {e.emergencyCategory ?? "Emergency"} — {e.severity ?? "severity pending"} severity.
                          {e.medicalSummary ? ` ${e.medicalSummary}.` : " No shared medical records."}
                          {" "}Requested: {pb.resources.slice(0, 3).join(", ")}.
                        </p>
                      </div>
                    </Card>

                    <Card title="Resource capacity" icon="inventory_2" accent={T.blue}>
                      <div className="flex flex-wrap gap-2">
                        {pb.resources.map((r) => {
                          const have =
                            (r.includes("ICU") && (inc.hospital.resources?.icuBedsAvailable ?? 0) > 0) ||
                            (r.includes("Ventilator") && (inc.hospital.resources?.ventilatorsAvailable ?? 0) > 0) ||
                            (r.includes("Emergency bed") && (inc.hospital.resources?.generalBedsAvailable ?? 0) > 0) ||
                            specs.some((sp) => r.toLowerCase().includes(sp)) ||
                            ["ECG", "Imaging", "Oxygen", "Fluids", "Pain management", "Emergency physician", "Triage bay", "Blood bank", "Stroke team", "Dressing kit"].some((x) => r.includes(x));
                          return <Chip key={r} text={r} color={have ? T.green : T.red} icon={have ? "check" : "close"} />;
                        })}
                      </div>
                      <div className="grid grid-cols-3 gap-2 mt-3">
                        {[["ER beds", latestRes?.generalBedsAvailable ?? 0], ["ICU beds", latestRes?.icuBedsAvailable ?? 0], ["Ventilators", latestRes?.ventilatorsAvailable ?? 0]].map(([l2, v]) => (
                          <div key={String(l2)} className="rounded-lg p-2.5 text-center" style={{ background: T.canvas, border: `1px solid ${T.border}` }}>
                            <p className="num text-[20px] font-bold" style={{ color: T.text }}>{String(v)}</p>
                            <p className="text-[10px] font-semibold" style={{ color: T.muted }}>{String(l2)}</p>
                          </div>
                        ))}
                      </div>
                      <p className="text-[11px] mt-2.5" style={{ color: T.muted }}>
                        Why this hospital: {inc.hospital.name} matched {specs.length ? specs.join(", ") : "general emergency capability"} with beds available
                        and lowest total treatment time ({inc.patientToHospitalMin} min · {inc.patientToHospitalKm} km).
                      </p>
                    </Card>
                  </div>

                  <Card title={`ER readiness ${acc ? `· ${done}/${total} tasks` : ""}`} icon="checklist" accent={T.green}>
                    {!acc ? (
                      <p className="text-body-sm" style={{ color: T.muted }}>
                        Accept the patient to generate the {(e.emergencyCategory ?? "emergency").toLowerCase()} readiness checklist.
                      </p>
                    ) : (
                      <>
                        <div className="h-1.5 rounded-full overflow-hidden mb-3" style={{ background: T.canvas }}>
                          <div className="h-full transition-all" style={{ width: `${total ? (done / total) * 100 : 0}%`, background: T.green }} />
                        </div>
                        <div className="space-y-2">
                          {Object.entries(acc.tasks).map(([task, doneT]) => (
                            <label key={task} className="flex items-center gap-2.5 cursor-pointer rounded-lg px-2 py-1.5 hover:bg-white/[0.03]">
                              <input type="checkbox" checked={doneT} disabled={readOnly} onChange={() => toggleTask(e.id, task)}
                                className="h-4 w-4 rounded" style={{ accentColor: T.green }} />
                              <span className="text-body-sm" style={{ color: doneT ? T.muted : T.text, textDecoration: doneT ? "line-through" : undefined }}>{task}</span>
                            </label>
                          ))}
                        </div>
                        {acc.teamReady
                          ? <p className="mt-3 text-[12px] font-bold text-center" style={{ color: T.green }}>✓ Team ready — ambulance notified</p>
                          : done < total && <p className="mt-3 text-[11px]" style={{ color: T.muted }}>Complete all tasks to enable “Mark team ready”.</p>}
                        {acc.handoff && !readOnly && (
                          <p className="mt-2 text-[12px] font-bold text-center" style={{ color: T.cyan }}>Handoff in progress — receiving clinician at bay</p>
                        )}
                      </>
                    )}
                  </Card>
                </div>
              </>
            );
          })()}
        </section>

        {/* ============ TRANSPORT RAIL (right) ============ */}
        <aside className="space-y-4 xl:sticky xl:top-[80px]">
          {current && (() => {
            const inc = current;
            const transport = transportOf(inc);
            return (
              <>
                <div className="rounded-xl p-5" style={{ background: T.surface, border: `1px solid ${T.border}` }}>
                  <p className="text-[12px] font-semibold" style={{ color: T.muted }}>{transport === "ARRIVED" ? "Ambulance status" : "Live ETA to hospital"}</p>
                  <p className="num font-display text-[44px] leading-[48px] font-bold mt-1" style={{ color: transport === "ARRIVED" ? T.green : T.text }}>
                    {etaClock(inc)}
                  </p>
                  <p className="text-[12px] mt-1" style={{ color: T.muted }}>
                    {inc.patientToHospitalKm} km transport · {TRANSPORT_LABEL[transport]}
                  </p>
                  <div className="h-1.5 rounded-full overflow-hidden mt-3" style={{ background: T.canvas }}>
                    <div className="h-full transition-all duration-1000" style={{
                      background: transport === "ARRIVED" ? T.green : T.cyan,
                      width: `${transport === "ARRIVED" || transport === "COMPLETED" ? 100 : Math.min(96, Math.max(4, 100 - (simClock(inc).etaHospSec / ((inc.ambulanceToPatientMin + inc.patientToHospitalMin) * 60 + PICKUP_SIM_SECONDS)) * 100))}%`,
                    }} />
                  </div>
                </div>

                <Card title="Inbound unit" icon="ambulance" accent={T.amber}>
                  <p className="font-mono text-[15px] font-bold" style={{ color: T.text }}>{inc.ambulance.vehicleNo}</p>
                  <p className="text-[12px]" style={{ color: T.muted }}>{inc.ambulance.carrier ?? "108 City EMS Fleet"}</p>
                  <p className="text-body-sm mt-2" style={{ color: T.text }}><b>Crew:</b> {inc.ambulance.driverName ?? "On-duty paramedic"}</p>
                  <p className="text-[12px] mt-1" style={{ color: T.muted }}><b>Equipment:</b> {inc.ambulance.equipment.join(", ") || "standard"}</p>
                  {inc.ambulance.driverPhone && (
                    <a href={`tel:${inc.ambulance.driverPhone}`}
                      className="mt-3 w-full h-11 rounded-lg font-bold text-white flex items-center justify-center gap-2 hover:brightness-110 transition"
                      style={{ background: T.green }}>
                      <span className="material-symbols-outlined text-[18px]">call</span>
                      Call ambulance
                    </a>
                  )}
                  <button
                    onClick={() => pushNotification("Instruction sent to crew", `“Report patient status on approach” — logged for ${inc.ambulance.vehicleNo}.`)}
                    className="mt-2 w-full h-10 rounded-lg text-[13px] font-bold hover:brightness-125 transition"
                    style={{ border: `1px solid ${T.border}`, color: T.muted }}>
                    Send instruction
                  </button>
                </Card>

                <Card title="Incident timeline" icon="timeline" accent={T.cyan}>
                  <div className="space-y-1.5 text-body-sm">
                    {(() => {
                      const e = inc.emergencyRequest;
                      const acc = accepted[e.id];
                      const rows: { t: number; label: string }[] = [
                        { t: new Date(e.createdAt).getTime(), label: `Emergency reported — AI triage: ${e.severity ?? "pending"} ${e.emergencyCategory ?? ""}` },
                        { t: new Date(inc.createdAt).getTime(), label: `${inc.ambulance.vehicleNo} dispatched · ${inc.hospital.name} selected & alerted` },
                      ];
                      const t0 = new Date(inc.createdAt).getTime();
                      const leg1 = Math.max(60, inc.ambulanceToPatientMin * 60) / SIM_SPEED * 1000;
                      const pick = PICKUP_SIM_SECONDS / SIM_SPEED * 1000;
                      const leg2 = Math.max(60, inc.patientToHospitalMin * 60) / SIM_SPEED * 1000;
                      if (Date.now() > t0 + leg1) rows.push({ t: t0 + leg1, label: "Ambulance reached patient" });
                      if (Date.now() > t0 + leg1 + pick) rows.push({ t: t0 + leg1 + pick, label: "Patient onboard — en route to hospital" });
                      if (Date.now() > t0 + leg1 + pick + leg2) rows.push({ t: t0 + leg1 + pick + leg2, label: `Arrived at ${inc.hospital.name} — handoff` });
                      if (acc) rows.push({ t: t0 + 1, label: "Hospital accepted patient — readiness checklist created" });
                      if (acc?.teamReady) rows.push({ t: t0 + 2, label: "Hospital team marked READY — crew notified" });
                      if (acc?.handoff) rows.push({ t: Date.now(), label: "Handoff in progress" });
                      return rows.sort((a, b) => a.t - b.t).map((r, i) => (
                        <p key={i} className="flex gap-2.5">
                          <span className="num font-mono text-[11px] shrink-0 pt-0.5" style={{ color: T.muted }}>
                            {new Date(r.t).toLocaleTimeString([], { hour: "2-digit", minute: "2-digit", second: "2-digit" })}
                          </span>
                          <span style={{ color: T.muted }}>{r.label}</span>
                        </p>
                      ));
                    })()}
                  </div>
                </Card>
              </>
            );
          })()}
        </aside>
      </div>
    </ErShell>
  );
}

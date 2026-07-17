"use client";

import { useEffect, useMemo, useState } from "react";
import StatusBadge from "@/components/dashboard/StatusBadge";
import NotificationCenter from "@/components/ops/NotificationCenter";
import { pushNotification } from "@/lib/notify";

const SIM_SPEED = 6;
const PICKUP_SIM_SECONDS = 60;

/**
 * ISOLATED ER ZONE — Hospital Command deliberately does NOT use the public
 * Shell: no citizen sidebar, no Voice SOS / dispatch / profile links. Triage
 * staff see only their own incoming queue, readiness and redirection tools.
 */
function ErShell({ children }: { children: React.ReactNode }) {
  return (
    <div className="min-h-screen bg-base">
      <header className="fixed top-0 left-0 w-full h-16 bg-surface/60 backdrop-blur-lg border-b border-white/10 flex items-center justify-between px-4 z-40">
        <span className="font-display text-headline-md font-bold tracking-tight flex items-center gap-1.5">
          <span><span className="text-on-surface">Jeevan</span><span className="text-primary">Setu</span></span>
          <span className="inline-flex items-center justify-center w-[20px] h-[20px] rounded-md bg-gradient-to-br from-primary to-primary-container text-white text-[12px] font-black leading-none shadow-[0_0_12px_rgba(255,90,90,0.45)]">✚</span>
        </span>
        <div className="flex items-center gap-3">
          <span className="text-label-md uppercase tracking-widest text-secondary border border-secondary/30 bg-secondary/10 rounded-full px-3 py-1 font-bold flex items-center gap-1.5">
            <span className="material-symbols-outlined text-[16px]">local_hospital</span>
            <span className="hidden sm:inline">Hospital Command</span>
            <span className="sm:hidden">ER</span>
          </span>
          <NotificationCenter />
        </div>
      </header>
      <main className="pt-16 px-4 min-h-screen">{children}</main>
    </div>
  );
}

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

/* ---------------- emergency-type playbooks (derived from AI category) ---------------- */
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

/* ---------------- live simulation clock (same as patient view) ---------------- */
function simPhase(d: Incident) {
  const t0 = new Date(d.createdAt).getTime();
  const elapsed = Math.max(0, ((Date.now() - t0) / 1000) * SIM_SPEED);
  const leg1 = Math.max(60, d.ambulanceToPatientMin * 60);
  const leg2 = Math.max(60, d.patientToHospitalMin * 60);
  if (elapsed < leg1) return { phase: "TO PATIENT", etaHospMin: (leg1 - elapsed + PICKUP_SIM_SECONDS + leg2) / 60, arrived: false };
  if (elapsed < leg1 + PICKUP_SIM_SECONDS) return { phase: "PICKING UP", etaHospMin: (leg1 + PICKUP_SIM_SECONDS + leg2 - elapsed) / 60, arrived: false };
  if (elapsed < leg1 + PICKUP_SIM_SECONDS + leg2) return { phase: "INBOUND", etaHospMin: (leg1 + PICKUP_SIM_SECONDS + leg2 - elapsed) / 60, arrived: false };
  return { phase: "ARRIVED", etaHospMin: 0, arrived: true };
}

const REDIRECT_REASONS = [
  "No emergency bed", "No ICU bed", "Required specialist unavailable",
  "Required equipment unavailable", "ER overloaded", "Technical issue", "Temporary closure",
];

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
  const [redirecting, setRedirecting] = useState<string | null>(null); // emergencyId being redirected
  const [redirectReason, setRedirectReason] = useState(REDIRECT_REASONS[0]);
  const [busy, setBusy] = useState(false);
  const [, setTick] = useState(0);
  // accepted cases + readiness stored on-device (demo scope)
  const [accepted, setAccepted] = useState<Record<string, { tasks: Record<string, boolean>; teamReady: boolean }>>({});

  useEffect(() => {
    try { setAccepted(JSON.parse(localStorage.getItem("pd_hospital_accept") ?? "{}")); } catch { /* ignore */ }
    const t = setInterval(() => setTick((x) => x + 1), 1000);
    return () => clearInterval(t);
  }, []);

  function persistAccepted(next: Record<string, { tasks: Record<string, boolean>; teamReady: boolean }>) {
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
      if (!res.ok) {
        setLoginError(data.error ?? "Invalid hospital access ID");
        return;
      }
      setAuth(data);
      localStorage.setItem("pd_hospital_code", data.code);
      pushNotification("Hospital signed in", `${data.name} — access verified. Incoming cases are now visible only to you.`);
    } catch {
      setLoginError("Could not reach the server.");
    }
  }
  function logout() {
    localStorage.removeItem("pd_hospital_code");
    setAuth(null);
    setIncidents([]);
    setCaseId(null);
  }
  async function loadIncidents(code: string) {
    try {
      const r = await fetch(`/api/hospital/incidents?code=${encodeURIComponent(code)}`);
      if (r.status === 401) { logout(); return; }
      const d: Incident[] = await r.json();
      setIncidents(d);
      setCaseId((cur) => cur ?? d.find((x) => !["COMPLETED", "FAILED"].includes(x.emergencyRequest.status))?.id ?? d[0]?.id ?? null);
    } catch { /* retry */ }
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

  const latestRes = incidents[0]?.hospital.resources ?? auth?.resources ?? null;
  const hospital = auth ? { ...auth, resources: latestRes } : null;
  const active = incidents.filter((i) => !["COMPLETED", "FAILED"].includes(i.emergencyRequest.status));
  const critical = active.filter((i) => i.emergencyRequest.severity === "CRITICAL");
  const nextEta = useMemo(() => {
    const etas = active.map((i) => simPhase(i)).filter((s) => !s.arrived).map((s) => s.etaHospMin);
    return etas.length ? Math.min(...etas) : null;
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [active, Math.floor(Date.now() / 1000)]);
  const freshMin = hospital ? Math.round((Date.now() - new Date(hospital.updatedAt).getTime()) / 60000) : 0;
  const current = incidents.find((i) => i.id === caseId) ?? null;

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
  async function redirectCase(inc: Incident) {
    setBusy(true);
    try {
      const res = await fetch("/api/hospital/redirect", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ emergencyId: inc.emergencyRequest.id, reason: redirectReason }),
      });
      const data = await res.json();
      if (!res.ok) {
        pushNotification("Redirect failed", data.error ?? "Could not redirect");
        return;
      }
      pushNotification(
        "Case redirected",
        `Reason: ${redirectReason}. Re-routed to ${data.newHospital.name} (${data.newHospital.distanceKm} km · ETA ${data.newHospital.etaMin} min)${data.newHospital.capacityOverride ? " — capacity override" : ""}${data.newHospital.specialtyMatched === false ? " — specialty unavailable, stabilisation" : ""}.`
      );
      setRedirecting(null);
      if (auth) loadIncidents(auth.code);
    } catch {
      pushNotification("Redirect failed", "Network error");
    } finally {
      setBusy(false);
    }
  }

  /* ---------------- render ---------------- */
  if (!loaded)
    return <ErShell><p className="text-on-surface-variant p-8 animate-pulse">Connecting to hospital command…</p></ErShell>;

  if (!auth)
    return (
      <ErShell>
        <div className="max-w-md mx-auto py-16">
          <div className="glass-panel rounded-2xl p-8 text-center">
            <span className="material-symbols-outlined text-primary" style={{ fontSize: 44 }}>local_hospital</span>
            <h2 className="font-display text-headline-md font-bold mt-3 tracking-tight">Hospital Command Access</h2>
            <p className="text-body-sm text-on-surface-variant mt-2 mb-5">
              Enter your hospital&apos;s unique access ID (issued by central dispatch when a case
              is routed to you). Each hospital can only see its own incoming patients.
            </p>
            <form
              onSubmit={(ev) => { ev.preventDefault(); void login(loginInput); }}
              className="flex gap-2"
            >
              <input
                value={loginInput}
                onChange={(ev) => setLoginInput(ev.target.value.toUpperCase())}
                placeholder="e.g. H-4X2B9A"
                className="flex-1 bg-surface-container-low border border-white/10 rounded-lg px-4 py-3 text-body-md font-mono tracking-widest text-on-surface focus:outline-none focus:ring-2 focus:ring-primary placeholder:text-white/20"
              />
              <button type="submit" className="px-5 rounded-lg bg-primary-container text-on-primary-container font-bold hover:brightness-110 transition">
                Sign in
              </button>
            </form>
            {loginError && (
              <p className="mt-3 text-body-sm text-on-error-container bg-error-container/20 border border-error/30 rounded-lg px-3 py-2">{loginError}</p>
            )}
          </div>

          {/* Demo-only: dispatch console showing issued IDs */}
          <div className="mt-4 glass-card rounded-xl overflow-hidden">
            <button
              onClick={() => { setShowConsole((s) => !s); if (!showConsole) void loadIssued(); }}
              className="w-full px-4 py-3 text-left text-label-md uppercase font-bold text-on-surface-variant hover:text-primary flex justify-between items-center"
            >
              112 Dispatch Console — issued hospital IDs (demo only)
              <span className="material-symbols-outlined">{showConsole ? "expand_less" : "expand_more"}</span>
            </button>
            {showConsole && (
              <div className="px-4 pb-4 space-y-1.5">
                {issued.length === 0 ? (
                  <p className="text-body-sm text-on-surface-variant">No hospitals have received cases yet — run a Voice SOS dispatch first.</p>
                ) : (
                  issued.map((h) => (
                    <button key={h.code} onClick={() => { setLoginInput(h.code); void login(h.code); }} className="w-full flex justify-between items-center text-left rounded-lg px-3 py-2 hover:bg-white/5">
                      <span className="text-body-sm text-on-surface truncate pr-2">{h.name}</span>
                      <span className="font-mono text-body-sm text-primary shrink-0">{h.code} · {h.activeCases} active</span>
                    </button>
                  ))
                )}
                <p className="text-[10px] uppercase text-on-surface-variant/50 pt-1">In production this list lives only inside the secured 112 operator console.</p>
              </div>
            )}
          </div>
        </div>
      </ErShell>
    );

  const card = "glass-panel rounded-xl p-4";
  const metric = (label: string, value: string, cls: string, icon: string) => (
    <div className="glass-panel hairline rounded-xl px-4 py-3.5" key={label}>
      <div className="flex items-center justify-between gap-2">
        <p className="text-[10px] uppercase tracking-[0.16em] text-on-surface-variant font-semibold truncate">{label}</p>
        <span className={`material-symbols-outlined ${cls}`} style={{ fontSize: 17, opacity: 0.85 }}>{icon}</span>
      </div>
      <p className={`num text-[30px] leading-9 font-bold mt-1.5 ${cls}`}>{value}</p>
    </div>
  );

  return (
    <ErShell>
      <div className="py-6 flex flex-col gap-5 max-w-7xl mx-auto">
        {/* Header: hospital identity */}
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div>
            <p className="panel-title mb-1"><span className="material-symbols-outlined">local_hospital</span>Emergency Command</p>
            <h2 className="font-display text-headline-lg font-bold text-on-surface leading-tight">{auth.name}</h2>
            <p className="text-body-sm text-on-surface-variant mt-0.5">{hospital?.address || "Emergency response coordination"}</p>
          </div>
          <div className="flex items-center gap-3 flex-wrap">
            <div className="text-right">
              <p className="text-label-md uppercase tracking-widest text-on-surface-variant">Access ID</p>
              <p className="mono-id text-body-md text-primary">{auth.code}</p>
            </div>
            <button onClick={logout} className="px-3 py-2 rounded-lg border border-white/10 text-body-sm text-on-surface-variant hover:bg-white/5">
              Sign out
            </button>
          </div>
        </div>

        {/* Metrics */}
        <section className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-6 gap-3">
          {metric("Incoming", String(active.length).padStart(2, "0"), "text-primary", "ambulance")}
          {metric("Critical", String(critical.length).padStart(2, "0"), "text-error", "emergency")}
          {metric("Next arrival", nextEta != null ? `${Math.max(1, Math.ceil(nextEta))} min` : "—", "text-tertiary", "schedule")}
          {metric("ER beds", String(hospital?.resources?.generalBedsAvailable ?? 0), "text-secondary", "bed")}
          {metric("ICU beds", String(hospital?.resources?.icuBedsAvailable ?? 0), "text-secondary", "monitor_heart")}
          {metric("Ventilators", String(hospital?.resources?.ventilatorsAvailable ?? 0), "text-secondary", "respiratory_rate")}
        </section>
        <p className="text-[10px] uppercase tracking-[0.14em] text-on-surface-variant/60 -mt-3 flex items-center gap-2 flex-wrap">
          <span className={`inline-block w-1.5 h-1.5 rounded-full ${freshMin <= 5 ? "bg-secondary" : freshMin <= 15 ? "bg-tertiary" : "bg-error"}`} />
          Capacity {freshMin <= 5 ? "fresh" : freshMin <= 15 ? "aging" : "stale"} · updated {freshMin} min ago
          <span className="opacity-50">/</span> AI-assisted triage · simulated availability · demo build
        </p>

        {/* Queue + detail */}
        <section className="grid grid-cols-12 gap-5 items-start">
          {/* Incoming queue */}
          <div className="col-span-12 lg:col-span-3 glass-panel rounded-xl overflow-hidden">
            <div className="p-4 border-b border-white/10 flex justify-between items-center bg-primary/5">
              <h3 className="panel-title" style={{ color: "#ffb3ad" }}><span className="material-symbols-outlined">ambulance</span>Incoming Queue</h3>
              <span className="num text-body-sm bg-primary/10 text-primary px-2.5 py-0.5 rounded-md font-bold shrink-0">{active.length}</span>
            </div>
            <div className="max-h-[560px] overflow-y-auto divide-y divide-white/5">
              {incidents.length === 0 && <p className="p-4 text-body-sm text-on-surface-variant">No cases for this hospital yet.</p>}
              {incidents.map((inc) => {
                const s = simPhase(inc);
                const acc = accepted[inc.emergencyRequest.id];
                const isSel = inc.id === caseId;
                const sev = inc.emergencyRequest.severity;
                return (
                  <button
                    key={inc.id}
                    onClick={() => setCaseId(inc.id)}
                    className={`w-full text-left p-4 transition-colors ${isSel ? "bg-primary/10 border-l-4 border-primary" : "hover:bg-white/[0.03] border-l-4 border-transparent"} ${sev === "CRITICAL" ? "bg-error-container/5" : ""}`}
                  >
                    <div className="flex justify-between items-start gap-2">
                      <div>
                        <p className="mono-id text-[11px] text-on-surface-variant/70">#{inc.emergencyRequest.id.slice(-6).toUpperCase()}</p>
                        <p className="font-display font-semibold text-on-surface leading-snug">{inc.emergencyRequest.emergencyCategory ?? "Assessing"}</p>
                        <p className="text-body-sm text-on-surface-variant mt-0.5">
                          {inc.emergencyRequest.patientName}{inc.emergencyRequest.age > 0 ? `, ${inc.emergencyRequest.age}` : ""} · {inc.ambulance.vehicleNo}
                          {inc.emergencyRequest.recordsShared && " · records attached"}
                        </p>
                      </div>
                      <div className="text-right shrink-0">
                        <StatusBadge value={sev} />
                        <p className={`num text-body-md font-bold mt-1 ${s.arrived ? "text-secondary" : "text-tertiary"}`}>
                          {s.arrived ? "ARRIVED" : `${Math.max(1, Math.ceil(s.etaHospMin))} min`}
                        </p>
                      </div>
                    </div>
                    <div className="flex gap-2 mt-2 items-center flex-wrap">
                      <StatusBadge value={inc.emergencyRequest.status} />
                      {acc && <span className="text-label-md font-bold text-secondary uppercase">✓ accepted{acc.teamReady ? " · team ready" : ""}</span>}
                      {!acc && !["COMPLETED", "FAILED"].includes(inc.emergencyRequest.status) && (
                        <span className="text-label-md font-bold text-tertiary uppercase animate-pulse">confirmation pending</span>
                      )}
                    </div>
                  </button>
                );
              })}
            </div>
          </div>

          {/* Case detail */}
          <div className="col-span-12 lg:col-span-9 space-y-4">
            {!current ? (
              <div className={`${card} p-10 text-center text-on-surface-variant`}>Select a case from the queue.</div>
            ) : (
              <>
                {(() => {
                  const inc = current;
                  const e = inc.emergencyRequest;
                  const s = simPhase(inc);
                  const pb = playbook(e.emergencyCategory);
                  const acc = accepted[e.id];
                  const done = acc ? Object.values(acc.tasks).filter(Boolean).length : 0;
                  const total = acc ? Object.keys(acc.tasks).length : 0;
                  const specs = inc.hospital.resources?.specializations ?? [];
                  const closed = ["COMPLETED", "FAILED"].includes(e.status);
                  return (
                    <>
                      {/* header + actions */}
                      <div className={card}>
                        <div className="flex flex-wrap justify-between items-start gap-3">
                          <div>
                            <p className="mono-id text-[11px] text-primary/80">CASE #{e.id.slice(-6).toUpperCase()}</p>
                            <p className="font-display text-headline-md font-bold leading-tight">{e.emergencyCategory ?? "Assessing…"}</p>
                            <div className="flex gap-2 mt-1 flex-wrap">
                              <StatusBadge value={e.severity} /><StatusBadge value={e.status} />
                              <span className="text-label-md uppercase tracking-widest font-bold text-tertiary self-center">{s.arrived ? "ARRIVED AT HOSPITAL" : `${s.phase} · ETA ${Math.max(1, Math.ceil(s.etaHospMin))} MIN`}</span>
                            </div>
                          </div>
                          {!closed && !acc && (
                            <div className="flex gap-2">
                              <button onClick={() => acceptCase(inc)} className="px-5 py-2.5 rounded-lg bg-secondary-container text-on-secondary-container font-bold hover:brightness-110 transition flex items-center gap-2">
                                <span className="material-symbols-outlined text-[20px]">check_circle</span> Accept Patient
                              </button>
                              <button onClick={() => setRedirecting(e.id)} className="px-5 py-2.5 rounded-lg border border-error/40 text-error font-bold hover:bg-error-container/20 transition">
                                Redirect
                              </button>
                            </div>
                          )}
                          {acc && <span className="text-label-md font-bold text-secondary uppercase bg-secondary/10 border border-secondary/20 rounded-full px-3 py-1.5">✓ Accepted{acc.teamReady ? " · Team Ready" : ""}</span>}
                        </div>

                        {/* redirect confirm */}
                        {redirecting === e.id && (
                          <div className="mt-4 rounded-lg border border-error/30 bg-error-container/10 p-4">
                            <p className="text-body-sm font-bold text-on-error-container mb-2">Redirect this patient — the dispatch optimiser will pick the next suitable hospital. Reason:</p>
                            <div className="flex flex-wrap gap-2">
                              <select value={redirectReason} onChange={(ev) => setRedirectReason(ev.target.value)} className="bg-surface-container-low border border-white/10 rounded-lg px-3 py-2 text-body-sm">
                                {REDIRECT_REASONS.map((r) => <option key={r}>{r}</option>)}
                              </select>
                              <button disabled={busy} onClick={() => redirectCase(inc)} className="px-4 py-2 rounded-lg bg-error-container text-on-error-container font-bold hover:brightness-110 disabled:opacity-50">
                                {busy ? "Re-routing…" : "Confirm redirect"}
                              </button>
                              <button onClick={() => setRedirecting(null)} className="px-4 py-2 rounded-lg border border-white/10 text-body-sm">Cancel</button>
                            </div>
                          </div>
                        )}
                      </div>

                      <div className="grid grid-cols-12 gap-4 items-start">
                        {/* ============ ARRIVING PATIENT ============ */}
                        <div className="col-span-12 xl:col-span-7 space-y-4">
                        <p className="panel-title" style={{ color: "#4edea3" }}><span className="material-symbols-outlined">personal_injury</span>Arriving Patient</p>
                        {/* Patient snapshot + AI handoff */}
                        <div className={card}>
                          <h4 className="panel-title mb-3"><span className="material-symbols-outlined">badge</span>Patient Snapshot</h4>
                          <p className="text-body-md font-bold">{e.patientName}{e.age > 0 ? `, ${e.age}` : " · age not stated"}</p>
                          <p className="text-body-sm text-on-surface-variant">{e.phone} · {e.address}</p>
                          <p className="text-body-sm text-on-surface mt-2"><b>Complaint:</b> {e.symptoms}</p>
                          {e.existingConditions && <p className="text-body-sm text-on-surface-variant mt-1"><b>History:</b> {e.existingConditions}</p>}
                          <div className="mt-3 rounded-lg bg-secondary/5 border border-secondary/20 p-3">
                            <p className="text-label-md uppercase text-secondary font-bold mb-1">AI-Structured Handoff {e.recordsShared ? "· medical records attached" : ""}</p>
                            <p className="text-body-sm text-on-surface-variant">
                              {e.patientName}{e.age > 0 ? `, ${e.age}` : ", age not stated"}. {e.emergencyCategory ?? "Emergency"} — {e.severity ?? "severity pending"} severity (AI-assisted triage). Complaint: {e.symptoms}.
                              {e.medicalSummary ? ` ${e.medicalSummary}.` : " No shared medical records."}
                              {" "}Requested: {pb.resources.slice(0, 3).join(", ")}.
                            </p>
                          </div>
                        </div>

                        {/* Required resources */}
                        <div className={card}>
                          <h4 className="panel-title mb-3"><span className="material-symbols-outlined">medical_services</span>Required Resources</h4>
                          <div className="flex flex-wrap gap-2">
                            {pb.resources.map((r) => {
                              const have =
                                (r.includes("ICU") && (inc.hospital.resources?.icuBedsAvailable ?? 0) > 0) ||
                                (r.includes("Ventilator") && (inc.hospital.resources?.ventilatorsAvailable ?? 0) > 0) ||
                                (r.includes("Emergency bed") && (inc.hospital.resources?.generalBedsAvailable ?? 0) > 0) ||
                                specs.some((sp) => r.toLowerCase().includes(sp)) ||
                                ["ECG", "Imaging", "Oxygen", "Fluids", "Pain management", "Emergency physician", "Triage bay", "Blood bank", "Stroke team", "Dressing kit"].some((x) => r.includes(x));
                              return (
                                <span key={r} className={`text-label-md font-bold px-3 py-1 rounded-full border ${have ? "bg-secondary/10 text-secondary border-secondary/20" : "bg-error-container/20 text-on-error-container border-error/30"}`}>
                                  {have ? "✓ " : "— "}{r}
                                </span>
                              );
                            })}
                          </div>
                          <div className="mt-3 rounded-lg bg-white/[0.03] border border-white/5 p-3">
                            <p className="text-label-md uppercase text-on-surface-variant font-bold mb-1">Why this hospital was selected</p>
                            <p className="text-body-sm text-on-surface-variant">
                              {inc.hospital.name} matched {specs.length ? `capabilities (${specs.join(", ")})` : "general emergency capability"} with
                              {" "}{inc.hospital.resources?.generalBedsAvailable ?? 0} ER + {inc.hospital.resources?.icuBedsAvailable ?? 0} ICU beds available
                              and the lowest total treatment time ({inc.patientToHospitalMin} min transport · {inc.patientToHospitalKm} km).
                              Closer facilities without required capability were rejected by the dispatch optimiser.
                            </p>
                          </div>
                        </div>

                        {/* Readiness workflow */}
                        <div className={card}>
                          <h4 className="panel-title mb-3"><span className="material-symbols-outlined">checklist</span>ER Readiness</h4>
                          {!acc ? (
                            <p className="text-body-sm text-on-surface-variant">Accept the patient to generate the {(e.emergencyCategory ?? "emergency").toLowerCase()} readiness checklist.</p>
                          ) : (
                            <>
                              <div className="flex justify-between text-label-md uppercase text-on-surface-variant mb-1">
                                <span>{done}/{total} tasks</span><span>{total ? Math.round((done / total) * 100) : 0}% ready</span>
                              </div>
                              <div className="h-1.5 bg-surface-container rounded-full overflow-hidden mb-3">
                                <div className="h-full bg-secondary transition-all" style={{ width: `${total ? (done / total) * 100 : 0}%` }} />
                              </div>
                              <div className="space-y-2">
                                {Object.entries(acc.tasks).map(([task, doneT]) => (
                                  <label key={task} className="flex items-center gap-2 cursor-pointer">
                                    <input type="checkbox" checked={doneT} onChange={() => toggleTask(e.id, task)} className="h-4 w-4 rounded border-white/20 bg-surface-container text-secondary focus:ring-secondary" />
                                    <span className={`text-body-sm ${doneT ? "line-through text-on-surface-variant" : "text-on-surface"}`}>{task}</span>
                                  </label>
                                ))}
                              </div>
                              {!acc.teamReady ? (
                                <button
                                  onClick={() => markTeamReady(inc)}
                                  disabled={done < total}
                                  className="mt-3 w-full py-2.5 rounded-lg bg-secondary-container text-on-secondary-container font-bold hover:brightness-110 disabled:opacity-40 transition"
                                >
                                  Mark Team Ready → notify ambulance
                                </button>
                              ) : (
                                <p className="mt-3 text-label-md uppercase font-bold text-secondary text-center">✓ Team ready — ambulance notified</p>
                              )}
                            </>
                          )}
                        </div>
                        </div>

                        {/* ============ AMBULANCE STATUS ============ */}
                        <div className="col-span-12 xl:col-span-5 space-y-4">
                        <p className="panel-title" style={{ color: "#ffb690" }}><span className="material-symbols-outlined">ambulance</span>Ambulance Status</p>
                        
                        <div className={card}>
                          <h4 className="panel-title mb-3"><span className="material-symbols-outlined">emergency_share</span>Inbound Unit</h4>
                          <p className="text-body-md font-bold">{inc.ambulance.vehicleNo}</p>
                          <p className="text-body-sm text-on-surface-variant">{inc.ambulance.carrier ?? "108 City EMS Fleet"}</p>
                          <p className="text-body-sm mt-1"><b>Crew:</b> {inc.ambulance.driverName ?? "On-duty paramedic"}</p>
                          {inc.ambulance.driverPhone && (
                            <a href={`tel:${inc.ambulance.driverPhone}`} className="text-body-sm text-secondary font-bold">{inc.ambulance.driverPhone}</a>
                          )}
                          <p className="text-body-sm text-on-surface-variant mt-2"><b>Equipment:</b> {inc.ambulance.equipment.join(", ") || "standard"}</p>
                          <div className="mt-3">
                            <div className="flex justify-between text-label-md uppercase text-on-surface-variant mb-1">
                              <span>{s.phase}</span><span>{s.arrived ? "arrived" : `${Math.max(1, Math.ceil(s.etaHospMin))} min to hospital`}</span>
                            </div>
                            <div className="h-1.5 bg-surface-container rounded-full overflow-hidden">
                              <div className="h-full bg-tertiary transition-all duration-1000" style={{ width: `${s.arrived ? 100 : Math.min(96, Math.max(4, 100 - (s.etaHospMin / (inc.ambulanceToPatientMin + inc.patientToHospitalMin + 1)) * 100))}%` }} />
                            </div>
                          </div>
                        </div>

                      {/* Timeline */}
                      <div className={card}>
                        <h4 className="panel-title mb-3"><span className="material-symbols-outlined">timeline</span>Incident Timeline</h4>
                        <div className="space-y-1.5 text-body-sm">
                          {(() => {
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
                            if (acc?.teamReady) rows.push({ t: Date.now(), label: "Hospital team marked READY" });
                            return rows.sort((a, b) => a.t - b.t).map((r, i) => (
                              <p key={i} className="flex gap-3">
                                <span className="text-on-surface-variant/60 font-mono shrink-0">{new Date(r.t).toLocaleTimeString()}</span>
                                <span className="text-on-surface-variant">{r.label}</span>
                              </p>
                            ));
                          })()}
                        </div>
                      </div>
                        </div>
                      </div>
                    </>
                  );
                })()}
              </>
            )}
          </div>
        </section>
      </div>
    </ErShell>
  );
}

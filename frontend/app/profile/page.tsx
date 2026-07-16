"use client";

import { useEffect, useState } from "react";
import Shell from "@/components/ops/Shell";

interface Profile {
  id?: string;
  name: string;
  age: string;
  phone: string;
  bloodGroup: string;
  conditions: string;
  medications: string;
  allergies: string;
  emergencyContact: string;
}

const EMPTY: Profile = { name: "", age: "", phone: "", bloodGroup: "", conditions: "", medications: "", allergies: "", emergencyContact: "" };
const input =
  "w-full bg-surface-container-low border border-white/5 rounded-lg py-3 px-4 focus:ring-2 focus:ring-secondary focus:outline-none text-on-surface placeholder:text-white/20 text-body-md";
const label = "text-label-md uppercase text-on-surface-variant font-semibold";

export default function ProfilePage() {
  const [p, setP] = useState<Profile>(EMPTY);
  const [saved, setSaved] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [loadedId, setLoadedId] = useState<string | null>(null);

  useEffect(() => {
    const id = localStorage.getItem("pd_profile_id");
    if (!id) return;
    fetch(`/api/profile?id=${id}`)
      .then((r) => (r.ok ? r.json() : Promise.reject()))
      .then((d) => {
        setLoadedId(d.id);
        setP({
          id: d.id,
          name: d.name ?? "",
          age: String(d.age ?? ""),
          phone: d.phone ?? "",
          bloodGroup: d.bloodGroup ?? "",
          conditions: d.conditions ?? "",
          medications: d.medications ?? "",
          allergies: d.allergies ?? "",
          emergencyContact: d.emergencyContact ?? "",
        });
      })
      .catch(() => localStorage.removeItem("pd_profile_id"));
  }, []);

  async function save(e: React.FormEvent) {
    e.preventDefault();
    setError(null);
    setSaved(false);
    try {
      const res = await fetch("/api/profile", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(p),
      });
      const data = await res.json();
      if (!res.ok) {
        setError(data.error ?? "Could not save profile");
        return;
      }
      localStorage.setItem("pd_profile_id", data.id);
      setLoadedId(data.id);
      setP((cur) => ({ ...cur, id: data.id }));
      setSaved(true);
    } catch {
      setError("Could not reach the server.");
    }
  }

  function forget() {
    localStorage.removeItem("pd_profile_id");
    setP(EMPTY);
    setLoadedId(null);
    setSaved(false);
  }

  const set = (k: keyof Profile) => (e: React.ChangeEvent<HTMLInputElement | HTMLTextAreaElement>) =>
    setP((cur) => ({ ...cur, [k]: e.target.value }));

  return (
    <Shell title="Medical Profile">
      <div className="max-w-2xl mx-auto py-6">
        <h2 className="text-headline-lg font-black text-on-surface">🩺 My Medical Profile</h2>
        <p className="text-body-sm text-on-surface-variant mt-1 mb-6">
          Optional — but in an emergency, if you report for <b>yourself</b>, these records are sent
          automatically to the receiving hospital. If you report for someone else, your records stay private.
          No account or password needed; the profile is remembered on this device.
        </p>

        {saved && (
          <div className="mb-4 rounded-lg border border-secondary/30 bg-secondary/10 px-4 py-3 text-body-sm text-secondary">
            ✓ Profile saved on this device. It will be attached automatically when you report an emergency for yourself.
          </div>
        )}
        {error && (
          <div className="mb-4 rounded-lg border border-error/30 bg-error-container/20 px-4 py-3 text-body-sm text-on-error-container">
            {error}
          </div>
        )}

        <form onSubmit={save} className="glass-panel rounded-xl p-6 grid gap-5">
          <div className="grid sm:grid-cols-2 gap-4">
            <div className="flex flex-col gap-1.5">
              <label className={label}>Full name *</label>
              <input className={input} value={p.name} onChange={set("name")} required maxLength={120} />
            </div>
            <div className="flex flex-col gap-1.5">
              <label className={label}>Age *</label>
              <input className={input} value={p.age} onChange={set("age")} type="number" min={0} max={130} required />
            </div>
          </div>
          <div className="grid sm:grid-cols-2 gap-4">
            <div className="flex flex-col gap-1.5">
              <label className={label}>Phone *</label>
              <input className={input} value={p.phone} onChange={set("phone")} required maxLength={20} />
            </div>
            <div className="flex flex-col gap-1.5">
              <label className={label}>Blood group</label>
              <input className={input} value={p.bloodGroup} onChange={set("bloodGroup")} placeholder="e.g. B+" maxLength={10} />
            </div>
          </div>
          <div className="flex flex-col gap-1.5">
            <label className={label}>Existing conditions</label>
            <textarea className={`${input} resize-none`} rows={2} value={p.conditions} onChange={set("conditions")} placeholder="e.g. Type 2 diabetes, hypertension, previous bypass surgery (2022)" />
          </div>
          <div className="flex flex-col gap-1.5">
            <label className={label}>Current medications</label>
            <textarea className={`${input} resize-none`} rows={2} value={p.medications} onChange={set("medications")} placeholder="e.g. Metformin 500mg, Aspirin 75mg" />
          </div>
          <div className="grid sm:grid-cols-2 gap-4">
            <div className="flex flex-col gap-1.5">
              <label className={label}>Allergies</label>
              <input className={input} value={p.allergies} onChange={set("allergies")} placeholder="e.g. Penicillin" />
            </div>
            <div className="flex flex-col gap-1.5">
              <label className={label}>Emergency contact</label>
              <input className={input} value={p.emergencyContact} onChange={set("emergencyContact")} placeholder="Name · phone" maxLength={120} />
            </div>
          </div>
          <div className="flex gap-3">
            <button type="submit" className="flex-1 py-3 rounded-xl bg-secondary-container text-on-secondary-container font-bold hover:brightness-110 transition">
              💾 Save profile on this device
            </button>
            {loadedId && (
              <button type="button" onClick={forget} className="px-4 rounded-xl border border-white/10 text-on-surface-variant text-body-sm hover:bg-white/5">
                Forget me
              </button>
            )}
          </div>
          <p className="text-label-md uppercase text-on-surface-variant/50 text-center">
            SOS works with or without a profile — this only adds your records when it&apos;s you who needs help.
          </p>
        </form>
      </div>
    </Shell>
  );
}

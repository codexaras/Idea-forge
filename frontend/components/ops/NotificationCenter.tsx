"use client";

import { useEffect, useRef, useState } from "react";
import { PdNotification } from "@/lib/notify";

export default function NotificationCenter() {
  const [items, setItems] = useState<PdNotification[]>([]);
  const [open, setOpen] = useState(false);
  const [toasts, setToasts] = useState<{ id: string; title: string; body: string }[]>([]);
  const panelRef = useRef<HTMLDivElement | null>(null);

  function load() {
    try {
      setItems(JSON.parse(localStorage.getItem("pd_notifs") ?? "[]"));
    } catch { /* ignore */ }
  }

  useEffect(() => {
    load();
    const onNotify = (e: Event) => {
      load();
      const d = (e as CustomEvent).detail as { title: string; body: string };
      const id = `${Date.now()}-${Math.random().toString(36).slice(2, 6)}`;
      setToasts((t) => [{ id, ...d }, ...t].slice(0, 3));
      setTimeout(() => setToasts((t) => t.filter((x) => x.id !== id)), 6000);
    };
    const onClick = (e: MouseEvent) => {
      if (panelRef.current && !panelRef.current.contains(e.target as Node)) setOpen(false);
    };
    window.addEventListener("pd-notify", onNotify);
    document.addEventListener("mousedown", onClick);
    return () => {
      window.removeEventListener("pd-notify", onNotify);
      document.removeEventListener("mousedown", onClick);
    };
  }, []);

  const unread = items.filter((i) => !i.read).length;

  function openPanel() {
    const next = !open;
    setOpen(next);
    if (next) {
      const marked = items.map((i) => ({ ...i, read: true }));
      setItems(marked);
      try { localStorage.setItem("pd_notifs", JSON.stringify(marked)); } catch { /* ignore */ }
    }
  }

  return (
    <div className="relative" ref={panelRef}>
      <button onClick={openPanel} className="relative material-symbols-outlined text-on-surface-variant hover:text-primary" aria-label="Notifications">
        notifications
        {unread > 0 && (
          <span className="absolute -top-1 -right-1 min-w-[16px] h-4 px-1 rounded-full bg-primary-container text-on-primary-container text-[10px] font-bold flex items-center justify-center font-sans not-italic">
            {unread}
          </span>
        )}
      </button>

      {open && (
        <div className="absolute right-0 top-10 w-80 glass-panel rounded-xl z-[100] overflow-hidden">
          <div className="px-4 py-3 border-b border-white/10 flex justify-between items-center">
            <span className="text-label-md uppercase font-bold text-primary">Notifications</span>
            <button
              className="text-label-md text-on-surface-variant hover:text-error uppercase"
              onClick={() => { setItems([]); try { localStorage.setItem("pd_notifs", "[]"); } catch { /* */ } }}
            >
              Clear
            </button>
          </div>
          <div className="max-h-80 overflow-y-auto">
            {items.length === 0 ? (
              <p className="p-4 text-body-sm text-on-surface-variant">No notifications yet.</p>
            ) : (
              items.map((n) => (
                <div key={n.id} className="px-4 py-3 border-b border-white/5 hover:bg-white/[0.03]">
                  <p className="text-body-sm font-bold text-on-surface">{n.title}</p>
                  <p className="text-body-sm text-on-surface-variant">{n.body}</p>
                  <p className="text-[10px] uppercase text-on-surface-variant/50 mt-1">
                    {new Date(n.time).toLocaleTimeString()}
                  </p>
                </div>
              ))
            )}
          </div>
        </div>
      )}

      {/* Toasts */}
      <div className="fixed top-20 right-4 z-[110] space-y-2 w-80 pointer-events-none">
        {toasts.map((t) => (
          <div key={t.id} className="glass-panel rounded-xl p-4 border-l-4 border-l-primary animate-[slideIn_.3s_ease]">
            <p className="text-body-sm font-bold text-on-surface flex items-center gap-1.5"><span className="material-symbols-outlined text-primary" style={{ fontSize: 16 }}>emergency_share</span>{t.title}</p>
            <p className="text-body-sm text-on-surface-variant">{t.body}</p>
          </div>
        ))}
      </div>
    </div>
  );
}

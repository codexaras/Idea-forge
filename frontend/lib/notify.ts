"use client";

export interface PdNotification {
  id: string;
  title: string;
  body: string;
  time: string;
  read: boolean;
}

/** Push a notification: notification centre + toast + native browser notification. */
export function pushNotification(title: string, body: string) {
  try {
    const list: PdNotification[] = JSON.parse(localStorage.getItem("pd_notifs") ?? "[]");
    list.unshift({
      id: `${Date.now()}-${Math.random().toString(36).slice(2, 7)}`,
      title,
      body,
      time: new Date().toISOString(),
      read: false,
    });
    localStorage.setItem("pd_notifs", JSON.stringify(list.slice(0, 30)));
    window.dispatchEvent(new CustomEvent("pd-notify", { detail: { title, body } }));
    if (typeof Notification !== "undefined" && Notification.permission === "granted") {
      new Notification(title, { body, icon: "/favicon.ico" });
    }
  } catch { /* notifications are best-effort */ }
}

export function requestNotifyPermission() {
  try {
    if (typeof Notification !== "undefined" && Notification.permission === "default") {
      void Notification.requestPermission();
    }
  } catch { /* ignore */ }
}

/** Fire a notification exactly once per key (survives page refreshes). */
export function pushNotificationOnce(key: string, title: string, body: string) {
  try {
    if (localStorage.getItem(`pd_notified_${key}`)) return;
    localStorage.setItem(`pd_notified_${key}`, "1");
    pushNotification(title, body);
  } catch { /* ignore */ }
}

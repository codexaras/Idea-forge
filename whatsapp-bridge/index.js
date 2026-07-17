/**
 * JeevanSetu WhatsApp Bridge
 * --------------------------
 * Links to a real WhatsApp account (scan the QR once, like WhatsApp Web) and
 * exposes a tiny local API the dispatch server calls to deliver automatic
 * SOS alerts to the saved emergency contact. No third-party gateway.
 *
 *   POST http://localhost:3100  {"phone":"919876543210","text":"..."}
 *   GET  http://localhost:3100  -> {"ready":true|false}
 */
const { Client, LocalAuth } = require("whatsapp-web.js");
const qrcode = require("qrcode-terminal");
const http = require("http");

let ready = false;

const client = new Client({
  authStrategy: new LocalAuth({ dataPath: "./wa-session" }),
  puppeteer: { headless: true, args: ["--no-sandbox", "--disable-setuid-sandbox"] },
});

client.on("qr", (qr) => {
  console.log("");
  console.log("================================================================");
  console.log(" SCAN THIS QR with the SENDER WhatsApp account:");
  console.log(" WhatsApp -> Settings -> Linked devices -> Link a device");
  console.log(" (Use a spare/teammate number as sender if possible)");
  console.log("================================================================");
  qrcode.generate(qr, { small: true });
});

client.on("ready", () => {
  ready = true;
  console.log("");
  console.log("✅ WhatsApp bridge READY — automatic SOS alerts are LIVE.");
});

client.on("disconnected", (reason) => {
  ready = false;
  console.log("⚠️ WhatsApp disconnected:", reason, "— restart this window to relink.");
});

client.initialize();

http
  .createServer((req, res) => {
    res.setHeader("Content-Type", "application/json");
    if (req.method !== "POST") {
      res.end(JSON.stringify({ ready }));
      return;
    }
    let body = "";
    req.on("data", (c) => (body += c));
    req.on("end", async () => {
      try {
        if (!ready) throw new Error("Bridge not linked yet — scan the QR in this window first");
        const { phone, text } = JSON.parse(body || "{}");
        const digits = String(phone || "").replace(/\D/g, "");
        if (digits.length < 10) throw new Error("Invalid phone: " + phone);
        await client.sendMessage(`${digits}@c.us`, String(text || ""));
        console.log(new Date().toLocaleTimeString(), "→ WhatsApp SOS alert sent to +" + digits);
        res.end(JSON.stringify({ ok: true }));
      } catch (e) {
        console.error("send failed:", e.message || e);
        res.statusCode = 500;
        res.end(JSON.stringify({ ok: false, error: String(e.message || e) }));
      }
    });
  })
  .listen(3100, () => console.log("Bridge listening on http://localhost:3100 — waiting for WhatsApp link…"));

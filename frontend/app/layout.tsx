import type { Metadata } from "next";
import "./globals.css";

export const metadata: Metadata = {
  title: "JeevanSetu 112 | Bridge of Life — Emergency Response",
  description:
    "JeevanSetu — the bridge of life. Autonomous AI emergency response: any-language voice SOS, capability-matched hospitals, live ambulance dispatch. Hackathon demo — not a certified medical device.",
};

export default function RootLayout({ children }: { children: React.ReactNode }) {
  return (
    <html lang="en" className="dark">
      <head>
        <link rel="preconnect" href="https://fonts.googleapis.com" />
        <link
          href="https://fonts.googleapis.com/css2?family=Inter:wght@400;500;600;700;800&family=Space+Grotesk:wght@500;600;700&display=swap"
          rel="stylesheet"
        />
        <link
          href="https://fonts.googleapis.com/css2?family=Material+Symbols+Outlined:opsz,wght,FILL,GRAD@20..48,100..700,0..1,-50..200&display=swap"
          rel="stylesheet"
        />
      </head>
      <body className="min-h-screen antialiased selection:bg-primary-container selection:text-on-primary-container">
        {children}
      </body>
    </html>
  );
}

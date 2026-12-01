"use client";

// B4: last resort when the root layout itself fails (it replaces <html>, so it can't rely on the app's styles or fonts)
export default function GlobalError({ reset }: { error: Error & { digest?: string }; reset: () => void }) {
  return (
    <html lang="en">
      <body style={{ margin: 0, fontFamily: "system-ui, sans-serif", background: "#F7F7F6", color: "#30343B" }}>
        <main style={{ minHeight: "100vh", display: "flex", alignItems: "center", justifyContent: "center", padding: 24 }}>
          <div style={{ maxWidth: 420, textAlign: "center" }}>
            <p style={{ color: "#C27803", fontWeight: 700, letterSpacing: 2, fontSize: 13 }}>REVALANCHE</p>
            <h1 style={{ fontSize: 24, margin: "8px 0" }}>Something went wrong</h1>
            <p style={{ color: "#666D7A", fontSize: 14, lineHeight: 1.6 }}>Your data is safe. Reload the page to try again.</p>
            <button
              onClick={reset}
              style={{ marginTop: 20, background: "#F2A65A", color: "#30343B", border: 0, borderRadius: 8, padding: "10px 18px", fontWeight: 700, cursor: "pointer" }}
              type="button"
            >
              Try again
            </button>
          </div>
        </main>
      </body>
    </html>
  );
}

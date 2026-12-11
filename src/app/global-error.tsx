"use client";

/**
 * Last-resort page when the root layout itself fails. It replaces the whole
 * document, so it can't use our stylesheet, fonts or translations: plain
 * inline styles, both languages, and the OS color scheme.
 */
export default function GlobalError({ retry }: { error: unknown; retry: () => void }) {
  return (
    <html lang="en">
      <body style={{ margin: 0, fontFamily: "system-ui, sans-serif", colorScheme: "light dark" }}>
        <title>Gather</title>
        <main style={{ maxWidth: 480, margin: "15vh auto", padding: "0 24px", textAlign: "center", lineHeight: 1.5 }}>
          <h1 style={{ fontSize: 22 }}>Something went wrong</h1>
          <p lang="fr" style={{ marginTop: -8, opacity: 0.75 }}>Une erreur s&apos;est produite</p>
          <p>Please try again in a moment. · <span lang="fr">Veuillez réessayer dans un instant.</span></p>
          <button
            type="button"
            onClick={() => retry()}
            style={{ marginTop: 16, padding: "10px 18px", borderRadius: 8, border: "1px solid currentColor", background: "transparent", color: "inherit", font: "inherit", cursor: "pointer" }}
          >
            Try again · <span lang="fr">Réessayer</span>
          </button>
        </main>
      </body>
    </html>
  );
}

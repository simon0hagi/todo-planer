/** Platzhalter aus Phase 0. Wird in AP4 durch den App-Rahmen ersetzt. */
export function App() {
  return (
    <main className="mx-auto flex min-h-dvh max-w-xl flex-col justify-center gap-3 p-6">
      <h1 className="text-2xl font-semibold">ToDo-Planer</h1>
      <p className="text-muted">Grundgerüst steht. Die Oberfläche folgt in Arbeitspaket AP4.</p>
      <ul className="flex gap-2" aria-label="Prioritätsfarben">
        {[1, 2, 3, 4].map((p) => (
          <li
            key={p}
            className="rounded-full border-2 px-3 py-1 text-sm"
            style={{ borderColor: `var(--prio-${p})`, color: `var(--prio-${p})` }}
          >
            P{p}
          </li>
        ))}
      </ul>
    </main>
  );
}

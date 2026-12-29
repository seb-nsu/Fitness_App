import { useEffect, useState, type ReactNode } from "react";

// Loading and read errors, the same everywhere: never an endless "Lade …", never an error that looks empty.

export const SLOW_AFTER_MS = 15_000;

/** true once `active` has lasted 15 seconds. */
export function useSlow(active = true): boolean {
  const [slow, setSlow] = useState(false);
  useEffect(() => {
    setSlow(false);
    if (!active) return;
    const id = setTimeout(() => setSlow(true), SLOW_AFTER_MS);
    return () => clearTimeout(id);
  }, [active]);
  return slow;
}

export function SlowHint({ children }: { children?: ReactNode }) {
  return (
    <span className="warn small slow-hint">
      Das dauert länger als erwartet. {children ?? "Liegt der Ordner in OneDrive, prüfe, ob OneDrive läuft und die Dateien auf diesem Gerät sind. Sonst die Seite neu laden."}
    </span>
  );
}

export function Loading({ what, hint }: { what: string; hint?: string }) {
  const slow = useSlow();
  return (
    <section className="card muted" role="status">
      Lade {what} …{slow && <SlowHint>{hint}</SlowHint>}
    </section>
  );
}

export function LoadError(props: { title: string; reason: string; help?: string; action: string; onAction: () => void }) {
  return (
    <section className="card" role="alert">
      <p className="load-error">
        <strong>{props.title}</strong>
      </p>
      <p className="muted small">{props.reason}</p>
      <div className="row">
        <p>{props.help}</p>
        <button onClick={props.onAction}>{props.action}</button>
      </div>
    </section>
  );
}

/** Übungskatalog: part of the app itself, so only a reload can bring it back. */
export function CatalogError({ reason }: { reason: string }) {
  return (
    <LoadError
      title="Der Übungskatalog ließ sich nicht laden."
      reason={reason}
      help="Läuft das Studio noch? Falls nicht, neu starten. Dann die Seite neu laden."
      action="Seite neu laden"
      onAction={() => location.reload()}
    />
  );
}

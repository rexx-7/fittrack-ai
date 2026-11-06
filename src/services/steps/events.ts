/** Tiny event so the Steps card hears about steps sent in by a Shortcut link. */
type Listener = (steps: number | null) => void;

const listeners = new Set<Listener>();

export function onStepsImported(fn: Listener): () => void {
  listeners.add(fn);
  return () => {
    listeners.delete(fn);
  };
}

/** `steps` is null when the link opened without a usable step count. */
export function emitStepsImported(steps: number | null): void {
  listeners.forEach((fn) => fn(steps));
}

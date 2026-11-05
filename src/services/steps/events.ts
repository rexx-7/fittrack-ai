/** Tiny event so the Steps card hears about steps sent in by a Shortcut link. */
const listeners = new Set<() => void>();

export function onStepsImported(fn: () => void): () => void {
  listeners.add(fn);
  return () => {
    listeners.delete(fn);
  };
}

export function emitStepsImported(): void {
  listeners.forEach((fn) => fn());
}

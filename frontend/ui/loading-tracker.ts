/** Tracks independent operations so one completion cannot hide another's progress. */
export function createLoadingTracker() {
  const tasks = new Map<symbol, string>();
  const listeners = new Set<() => void>();
  const notify = () => listeners.forEach(listener => listener());
  return {
    subscribe(listener: () => void) {
      listeners.add(listener);
      return () => { listeners.delete(listener); };
    },
    getSnapshot: (): string | null => tasks.values().next().value ?? null,
    begin(message: string) {
      const id = Symbol();
      tasks.set(id, message);
      notify();
      return () => { if (tasks.delete(id)) notify(); };
    },
  };
}

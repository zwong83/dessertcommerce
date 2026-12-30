// The HttpOnly session cookie is shared across tabs. Never put credentials or
// account details in browser storage. A change marker is enough to notify peers.
const sessionChange = "sweetcommerce.sessionChanged";

export function replaceSession(destination: string) {
  window.dispatchEvent(new Event(sessionChange));
  const channel = openSessionChannel();
  if (channel) {
    channel.postMessage("changed");
    channel.close();
  } else {
    try {
      localStorage.setItem(sessionChange, crypto.randomUUID());
    } catch { /* The current tab still starts fresh if storage is disabled. */ }
  }
  // Drop the previous session's React tree and Next.js router cache together.
  window.location.replace(destination);
}

function openSessionChannel() {
  try {
    return new BroadcastChannel(sessionChange);
  } catch {
    return null;
  }
}

export function watchSessionChange(clear: () => void) {
  function reload() {
    clear();
    window.location.reload();
  }
  function onStorage(event: StorageEvent) {
    if (event.key === sessionChange) reload();
  }
  function onRestore(event: PageTransitionEvent) {
    if (event.persisted) reload();
  }
  const channel = openSessionChannel();
  if (channel) channel.onmessage = reload;
  function leaveSession() {
    // The initiating tab already has a destination. Only peer tabs should reload.
    channel?.close();
    clear();
  }
  window.addEventListener(sessionChange, leaveSession);
  window.addEventListener("storage", onStorage);
  window.addEventListener("pageshow", onRestore);
  return () => {
    channel?.close();
    window.removeEventListener(sessionChange, leaveSession);
    window.removeEventListener("storage", onStorage);
    window.removeEventListener("pageshow", onRestore);
  };
}

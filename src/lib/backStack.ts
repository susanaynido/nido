type BackHandler = () => void;
type RootPopHandler = (state: unknown) => void;

interface StackEntry {
  token: number;
  onBack: BackHandler;
}

const handlers: StackEntry[] = [];
let seq = 0;
let programmaticBackCount = 0;
let rootPopHandler: RootPopHandler | null = null;
let listenerInstalled = false;

function handleGlobalPopState(event: PopStateEvent) {
  if (programmaticBackCount > 0) {
    programmaticBackCount -= 1;
    return;
  }

  if (handlers.length > 0) {
    const top = handlers.pop()!;
    top.onBack();
    return;
  }

  if (rootPopHandler) {
    rootPopHandler(event.state);
  }
}

function ensureListener() {
  if (listenerInstalled || typeof window === 'undefined') return;
  window.addEventListener('popstate', handleGlobalPopState);
  listenerInstalled = true;
}

export function setRootPopHandler(handler: RootPopHandler | null) {
  ensureListener();
  rootPopHandler = handler;
}

export function pushBackHandler(onBack: BackHandler): () => void {
  ensureListener();
  const token = ++seq;
  handlers.push({ token, onBack });

  if (typeof window !== 'undefined') {
    try {
      window.history.pushState({ __nidoBackToken: token }, '');
    } catch {
      // Ignore history restriction in non-standard contexts
    }
  }

  let cleaned = false;
  return () => {
    if (cleaned) return;
    cleaned = true;

    const idx = handlers.findIndex((h) => h.token === token);
    if (idx === -1) {
      // Already popped via browser back / edge swipe
      return;
    }

    handlers.splice(idx, 1);

    if (typeof window !== 'undefined') {
      const st = window.history.state as { __nidoBackToken?: number } | null;
      if (st?.__nidoBackToken === token) {
        programmaticBackCount += 1;
        try {
          window.history.back();
        } catch {
          programmaticBackCount = Math.max(0, programmaticBackCount - 1);
        }
      }
    }
  };
}

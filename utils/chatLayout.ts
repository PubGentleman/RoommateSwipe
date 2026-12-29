import { useSyncExternalStore } from 'react';

const CHAT_ROUTES = new Set(['Chat', 'SupportChat', 'AdminChatView', 'WebChat']);

/** Deepest focused route name under a tab route, including routes opened directly through nested params. */
export function focusedChatLeaf(route: any): string | undefined {
  let current = route;
  for (let depth = 0; current && depth < 12; depth++) {
    const state = current.state;
    if (state?.routes?.length) {
      const index = state.index ?? (state.type === 'stack' ? state.routes.length - 1 : 0);
      current = state.routes[index] ?? state.routes[state.routes.length - 1];
      continue;
    }
    const screen = !state ? current.params?.screen : undefined;
    if (typeof screen === 'string' && CHAT_ROUTES.has(screen)) return screen;
    return current.name;
  }
  return current?.name;
}

export function isChatTabRoute(route: any): boolean {
  const leaf = focusedChatLeaf(route);
  return !!leaf && CHAT_ROUTES.has(leaf);
}

// The focused chat also reports itself, so the shell follows focus even when a deep link opens a chat first.
const active = new Set<symbol>();
const listeners = new Set<() => void>();
const emit = () => listeners.forEach((l) => l());

export function markChatFocused(): () => void {
  const id = Symbol('chat');
  active.add(id);
  emit();
  return () => {
    active.delete(id);
    emit();
  };
}

function subscribe(l: () => void) {
  listeners.add(l);
  return () => { listeners.delete(l); };
}
const snapshot = () => active.size > 0;

export function useChatFocused(): boolean {
  return useSyncExternalStore(subscribe, snapshot, () => false);
}

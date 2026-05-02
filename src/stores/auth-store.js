import { create } from "zustand";

function sameUser(a, b) {
  return (a?.id || "") === (b?.id || "") && (a?.balance || 0) === (b?.balance || 0) && (a?.role || "") === (b?.role || "");
}

export const useAuthStore = create((set, get) => ({
  user: null,
  setUser(nextUser) {
    const normalized = nextUser || null;
    const current = get().user;
    if (sameUser(current, normalized)) {
      return;
    }
    set({ user: normalized });
  },
  clearUser() {
    if (!get().user) {
      return;
    }
    set({ user: null });
  }
}));

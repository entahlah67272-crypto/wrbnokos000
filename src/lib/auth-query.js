import { AUTH_SNAPSHOT_QUERY_KEY } from "@/lib/query-keys";

function createEmptySnapshot() {
  return {
    user: null,
    purchases: [],
    topups: []
  };
}

export function patchAuthSnapshot(queryClient, updater) {
  if (!queryClient || typeof updater !== "function") {
    return;
  }

  queryClient.setQueryData(AUTH_SNAPSHOT_QUERY_KEY, (previous) => {
    const base = previous && typeof previous === "object" ? previous : createEmptySnapshot();
    const next = updater(base);
    return next && typeof next === "object" ? next : base;
  });
}

export function mergeAuthSnapshotUser(queryClient, nextUser) {
  patchAuthSnapshot(queryClient, (snapshot) => ({
    ...snapshot,
    user: nextUser || null
  }));
}

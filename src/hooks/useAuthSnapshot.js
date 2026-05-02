"use client";

import { useEffect } from "react";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { fetchAuthSnapshot } from "@/lib/fetch-client";
import { AUTH_SNAPSHOT_QUERY_KEY } from "@/lib/query-keys";
import { useAuthStore } from "@/stores/auth-store";

export function useAuthSnapshot(options = {}) {
  const storedUser = useAuthStore((state) => state.user);
  const setUser = useAuthStore((state) => state.setUser);
  const clearUser = useAuthStore((state) => state.clearUser);

  const query = useQuery({
    queryKey: AUTH_SNAPSHOT_QUERY_KEY,
    queryFn: fetchAuthSnapshot,
    staleTime: 45_000,
    gcTime: 5 * 60_000,
    refetchOnWindowFocus: false,
    refetchOnReconnect: true,
    retry(failureCount, error) {
      const status = Number(error?.status || 0);
      return status >= 500 && failureCount < 1;
    },
    ...options
  });

  useEffect(() => {
    if (query.isSuccess) {
      if (query.data?.user) {
        setUser(query.data.user);
      } else {
        clearUser();
      }
      return;
    }

    if (query.isError) {
      const status = Number(query.error?.status || 0);
      if (status === 401 || status === 403) {
        clearUser();
      }
    }
  }, [clearUser, query.data, query.error, query.isError, query.isSuccess, setUser]);

  return {
    ...query,
    user: query.data?.user ?? storedUser ?? null,
    purchases: Array.isArray(query.data?.purchases) ? query.data.purchases : [],
    topups: Array.isArray(query.data?.topups) ? query.data.topups : []
  };
}

export function useRefreshAuthSnapshot() {
  const queryClient = useQueryClient();
  return () => queryClient.invalidateQueries({ queryKey: AUTH_SNAPSHOT_QUERY_KEY });
}

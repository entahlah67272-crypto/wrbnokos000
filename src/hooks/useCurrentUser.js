"use client";

import { useEffect } from "react";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { fetchCurrentUser } from "@/lib/fetch-client";
import { AUTH_ME_QUERY_KEY } from "@/lib/query-keys";
import { useAuthStore } from "@/stores/auth-store";

export function useCurrentUser(options = {}) {
  const storedUser = useAuthStore((state) => state.user);
  const setUser = useAuthStore((state) => state.setUser);
  const clearUser = useAuthStore((state) => state.clearUser);

  const query = useQuery({
    queryKey: AUTH_ME_QUERY_KEY,
    queryFn: fetchCurrentUser,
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
      if (query.data) {
        setUser(query.data);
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
    user: query.data ?? storedUser ?? null
  };
}

export function useRefreshCurrentUser() {
  const queryClient = useQueryClient();
  return () => queryClient.invalidateQueries({ queryKey: AUTH_ME_QUERY_KEY });
}

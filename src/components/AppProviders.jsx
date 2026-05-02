"use client";

import { useEffect, useMemo, useState } from "react";
import { QueryClient, QueryClientProvider, useQueryClient } from "@tanstack/react-query";
import { SWRConfig, mutate } from "swr";
import { usePathname } from "next/navigation";
import { fetchJsonOrThrow } from "@/lib/fetch-client";
import { AUTH_ME_QUERY_KEY } from "@/lib/query-keys";
import { UI_LANGUAGE_EVENT } from "@/lib/ui-language";
import { useAuthStore } from "@/stores/auth-store";

function buildQueryClient() {
  return new QueryClient({
    defaultOptions: {
      queries: {
        staleTime: 30_000,
        gcTime: 5 * 60_000,
        refetchOnWindowFocus: false,
        refetchOnReconnect: true,
        retry: 1
      },
      mutations: {
        retry: 0
      }
    }
  });
}

function ScrollRestorationDisabler() {
  useEffect(() => {
    if ("scrollRestoration" in window.history) {
      window.history.scrollRestoration = "manual";
    }
  }, []);

  return null;
}

function RouteScrollReset() {
  const pathname = usePathname();

  useEffect(() => {
    if (!pathname) return;
    window.scrollTo({ top: 0, left: 0, behavior: "auto" });
  }, [pathname]);

  return null;
}

function AuthChangedBridge() {
  const queryClient = useQueryClient();
  const clearUser = useAuthStore((state) => state.clearUser);

  useEffect(() => {
    function handleAuthChanged(event) {
      const authState = String(event?.detail?.authState || "").trim().toLowerCase();
      if (authState === "logged-out") {
        clearUser();
        queryClient.setQueryData(AUTH_ME_QUERY_KEY, null);
      }

      queryClient.invalidateQueries({ queryKey: AUTH_ME_QUERY_KEY });
      mutate("/api/site-settings");
    }

    window.addEventListener("auth-changed", handleAuthChanged);
    return () => {
      window.removeEventListener("auth-changed", handleAuthChanged);
    };
  }, [clearUser, queryClient]);

  return null;
}

function LanguageNotificationBridge() {
  const queryClient = useQueryClient();

  useEffect(() => {
    function handleLanguageChanged(event) {
      const nextLanguage = event?.detail?.language || "";
      if (!nextLanguage) return;

      // Invalidate site settings to refetch with new language
      mutate("/api/site-settings");
      queryClient.invalidateQueries({ queryKey: ["ui-language"] });

      // Dispatch custom event for components that need to know about language change
      window.dispatchEvent(
        new CustomEvent("app-language-updated", {
          detail: { language: nextLanguage }
        })
      );
    }

    window.addEventListener(UI_LANGUAGE_EVENT, handleLanguageChanged);
    return () => {
      window.removeEventListener(UI_LANGUAGE_EVENT, handleLanguageChanged);
    };
  }, [queryClient]);

  return null;
}

export default function AppProviders({ children, initialSiteSettings = null }) {
  const [queryClient] = useState(() => buildQueryClient());
  const swrConfig = useMemo(
    () => ({
      fetcher: (url) => fetchJsonOrThrow(url, { cache: "no-store" }),
      revalidateOnFocus: false,
      revalidateOnReconnect: true,
      dedupingInterval: 30_000,
      shouldRetryOnError: false,
      keepPreviousData: true,
      fallback: initialSiteSettings
        ? {
            "/api/site-settings": {
              siteSettings: initialSiteSettings,
              languageSource: "site"
            }
          }
        : undefined
    }),
    [initialSiteSettings]
  );

  return (
    <QueryClientProvider client={queryClient}>
      <SWRConfig value={swrConfig}>
        <ScrollRestorationDisabler />
        <RouteScrollReset />
        <AuthChangedBridge />
        <LanguageNotificationBridge />
        {children}
      </SWRConfig>
    </QueryClientProvider>
  );
}

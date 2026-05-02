import { useMemo } from "react";
import useSWR from "swr";
import useSiteSettings from "@/hooks/useSiteSettings";
import { useCurrentUser } from "@/hooks/useCurrentUser";

const DEFAULT_MAINTENANCE_MESSAGE =
  "Website sedang maintenance sebentar. Silakan coba lagi beberapa menit ke depan.";

async function fetchMaintenanceStatus(url) {
  const endpoint = `${url}${url.includes("?") ? "&" : "?"}_=${Date.now()}`;
  const response = await fetch(endpoint, {
    cache: "no-store",
    headers: {
      Accept: "application/json",
      "Cache-Control": "no-cache, no-store, max-age=0",
      Pragma: "no-cache"
    }
  });

  if (!response.ok) {
    throw new Error("Gagal memuat status maintenance.");
  }

  return response.json();
}

function text(value) {
  return String(value || "").trim();
}

export default function useMaintenanceStatus() {
  const siteSettings = useSiteSettings();
  const { user, isLoading } = useCurrentUser();
  const isAdmin = user?.role === "admin";
  const { data: maintenanceData } = useSWR("/api/site-settings?maintenanceCheck=1", fetchMaintenanceStatus, {
    dedupingInterval: 0,
    revalidateOnFocus: true,
    revalidateOnReconnect: true,
    keepPreviousData: false,
    refreshInterval: 2_000
  });
  
  return useMemo(() => ({
    enabled:
      Boolean(
        typeof maintenanceData?.siteSettings?.maintenanceEnabled === "boolean"
          ? maintenanceData.siteSettings.maintenanceEnabled
          : siteSettings.maintenanceEnabled
      ) &&
      !isAdmin &&
      !isLoading,
    message:
      text(maintenanceData?.siteSettings?.maintenanceMessage) ||
      text(siteSettings.maintenanceMessage) ||
      DEFAULT_MAINTENANCE_MESSAGE
  }), [
    isAdmin,
    isLoading,
    maintenanceData?.siteSettings?.maintenanceEnabled,
    maintenanceData?.siteSettings?.maintenanceMessage,
    siteSettings.maintenanceEnabled,
    siteSettings.maintenanceMessage
  ]);
}

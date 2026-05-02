"use client";

import { useCallback, useEffect, useState } from "react";
import useSiteSettings from "@/hooks/useSiteSettings";

export default function NotificationIcon() {
  const { popupData } = useSiteSettings();
  const [dismissedPopupId, setDismissedPopupId] = useState(() => {
    if (typeof window === "undefined") {
      return "";
    }

    try {
      return window.localStorage.getItem("kv_popup_seen") || "";
    } catch {
      return "";
    }
  });

  const popupId = popupData?.updatedAt || "default";
  const show = Boolean(popupData?.enabled) && dismissedPopupId !== popupId;

  const handleDismiss = useCallback(() => {
    if (!popupData) {
      return;
    }

    setDismissedPopupId(popupId);

    try {
      window.localStorage.setItem("kv_popup_seen", popupId);
    } catch {
      // Ignore storage write failure.
    }
  }, [popupData, popupId]);

  if (!show || !popupData) {
    return null;
  }

  return (
    <div 
      className="d-inline-flex align-items-center position-relative"
      title={popupData.title || "Notifikasi"}
      data-bs-toggle="tooltip"
      data-bs-title={popupData.content || "Ada informasi terbaru"}
    >
      <button 
        type="button" 
        className="btn btn-sm btn-link position-relative p-0 text-warning"
        onClick={handleDismiss}
        style={{ 
          fontSize: "1.5rem",
          textDecoration: "none"
        }}
        aria-label="Notifikasi"
      >
        <i className="bi bi-bell-fill"></i>
        <span 
          className="position-absolute top-0 start-100 translate-middle badge rounded-pill bg-danger"
          style={{ transform: "translate(-50%, -50%)" }}
        >
          1
          <span className="visually-hidden">notifikasi</span>
        </span>
      </button>
    </div>
  );
}

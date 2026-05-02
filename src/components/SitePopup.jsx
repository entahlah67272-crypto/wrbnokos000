"use client";

import Link from "next/link";
import { useCallback, useEffect, useState } from "react";
import useSiteSettings from "@/hooks/useSiteSettings";

export default function SitePopup() {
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

  const handleClose = useCallback(() => {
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

  useEffect(() => {
    if (show && popupData?.closeAfter > 0) {
      const timer = window.setTimeout(() => {
        handleClose();
      }, popupData.closeAfter * 1000);
      return () => window.clearTimeout(timer);
    }
  }, [handleClose, popupData?.closeAfter, show]);

  if (!show || !popupData) {
    return null;
  }

  const hasImage = Boolean(popupData.imageUrl);
  const hasButton = Boolean(popupData.buttonText && popupData.buttonLink);

  return (
    <>
      {/* Backdrop */}
      <div 
        className="modal-backdrop show" 
        style={{ zIndex: 2000, backgroundColor: "rgba(0,0,0,0.6)", backdropFilter: "blur(4px)" }}
        onClick={handleClose}
      ></div>

      {/* Popup Container */}
      <div 
        className="modal show d-block p-4" 
        tabIndex="-1" 
        style={{ zIndex: 2001, pointerEvents: "none" }}
      >
        <div className="modal-dialog modal-dialog-centered" style={{ pointerEvents: "auto", maxWidth: "450px" }}>
          <div className="modal-content border-0 shadow-lg" style={{ borderRadius: "24px", overflow: "hidden" }}>
            
            {/* Close Button Top Right */}
            <button 
              type="button" 
              className="btn-close position-absolute top-0 end-0 m-3" 
              style={{ zIndex: 10, backgroundColor: "white", padding: "8px", borderRadius: "50%", boxShadow: "0 2px 8px rgba(0,0,0,0.1)" }}
              onClick={handleClose}
              aria-label="Close"
            ></button>

            {hasImage && (
              <div className="position-relative w-100" style={{ height: "240px" }}>
                <img 
                  src={popupData.imageUrl} 
                  alt={popupData.title || "Announcement"} 
                  style={{ width: "100%", height: "100%", objectFit: "cover" }}
                />
                <div 
                  className="position-absolute bottom-0 start-0 w-100 p-4"
                  style={{ background: "linear-gradient(transparent, rgba(0,0,0,0.7))" }}
                >
                  {popupData.title && (
                    <h5 className="modal-title font-bold text-white mb-0">{popupData.title}</h5>
                  )}
                </div>
              </div>
            )}

            <div className="modal-body p-4 text-center">
              {!hasImage && popupData.title && (
                 <h5 className="modal-title font-bold mb-3" style={{ fontSize: "1.25rem" }}>{popupData.title}</h5>
              )}
              
              <div className="text-muted" style={{ lineHeight: "1.6", whiteSpace: "pre-wrap" }}>
                {popupData.content}
              </div>

              {hasButton && (
                <div className="mt-4">
                  <Link 
                    href={popupData.buttonLink} 
                    className="btn btn-success w-100 py-3 fw-bold rounded-pill shadow-sm"
                    style={{ letterSpacing: "0.5px" }}
                    onClick={handleClose}
                  >
                    {popupData.buttonText}
                  </Link>
                </div>
              )}
              
              {!hasButton && (
                <div className="mt-4">
                  <button 
                    type="button" 
                    className="btn btn-outline-secondary w-100 py-2 rounded-pill fw-bold"
                    onClick={handleClose}
                  >
                    Tutup
                  </button>
                </div>
              )}
            </div>
          </div>
        </div>
      </div>
    </>
  );
}

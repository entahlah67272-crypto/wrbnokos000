"use client";

import { useEffect } from "react";
import { initializeTracking, stopTracking } from "@/lib/page-tracking";

export default function PageTracker() {
  useEffect(() => {
    initializeTracking();

    return () => {
      stopTracking();
    };
  }, []);

  return null;
}

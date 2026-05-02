"use client";

import { Suspense } from "react";
import { CardSkeleton, ListSkeleton } from "@/components/SkeletonLoader";

/**
 * SuspenseBoundary - Wraps async components with a loading fallback
 * Prevents layout shift and shows smooth loading state
 */
export function SuspenseBoundary({
  children,
  fallback,
  type = "card"
}) {
  const defaultFallback = {
    card: <CardSkeleton />,
    list: <ListSkeleton />,
    custom: fallback
  }[type] || <CardSkeleton />;

  return (
    <Suspense fallback={defaultFallback}>
      {children}
    </Suspense>
  );
}

/**
 * AsyncDataWrapper - Handles async data loading with smooth transitions
 */
export function AsyncDataWrapper({ 
  isLoading, 
  error, 
  children,
  loadingFallback = <CardSkeleton />,
  errorMessage = "Gagal memuat data"
}) {
  if (error) {
    return (
      <div 
        className="kv-alert kv-alert-danger"
        style={{
          padding: "12px 16px",
          borderRadius: "8px",
          animation: "fadeIn 0.3s ease-in-out"
        }}
      >
        ⚠️ {errorMessage}
      </div>
    );
  }

  if (isLoading) {
    return loadingFallback;
  }

  return <>{children}</>;
}

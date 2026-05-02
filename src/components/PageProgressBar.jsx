 "use client";

import { useEffect, useState } from "react";
import { useRouter } from "next/navigation";

export default function PageProgressBar() {
  const [isLoading, setIsLoading] = useState(false);
  const [progress, setProgress] = useState(0);
  const router = useRouter();

  useEffect(() => {
    // Track router navigation
    const handleStart = () => {
      setIsLoading(true);
      setProgress(10);
    };

    const handleStop = () => {
      setProgress(100);
      setTimeout(() => {
        setIsLoading(false);
        setProgress(0);
      }, 300);
    };

    // Listen to popstate for back/forward navigation
    window.addEventListener("popstate", handleStart);
    
    // Intercept link clicks for SPA-style navigation
    document.addEventListener("click", (e) => {
      const target = e.target.closest("a");
      if (target && target.href && !target.target) {
        const href = target.href;
        const currentUrl = window.location.href;
        
        // Only show progress for same-origin navigation
        if (href.startsWith(currentUrl.split("/").slice(0, 3).join("/")) && 
            !href.includes("#") &&
            !href.includes("javascript:")) {
          handleStart();
        }
      }
    }, true);

    // Simulate progress increment
    const interval = setInterval(() => {
      setProgress((prev) => {
        if (prev >= 90) return prev;
        return prev + Math.random() * 30;
      });
    }, 200);

    return () => {
      clearInterval(interval);
      window.removeEventListener("popstate", handleStart);
    };
  }, []);

  // Complete progress when page is fully loaded
  useEffect(() => {
    const handleLoad = () => {
      setProgress(100);
      setTimeout(() => {
        setIsLoading(false);
        setProgress(0);
      }, 500);
    };

    window.addEventListener("load", handleLoad);
    return () => window.removeEventListener("load", handleLoad);
  }, []);

  return (
    <div
      style={{
        position: "fixed",
        top: 0,
        left: 0,
        right: 0,
        height: "3px",
        zIndex: 99999,
        background: `linear-gradient(to right, var(--green), var(--blue))`,
        transform: `scaleX(${progress / 100})`,
        transformOrigin: "left",
        transition: progress === 100 
          ? "opacity 0.3s ease-out, transform 0.3s ease-out" 
          : "transform 0.1s linear",
        opacity: isLoading ? 1 : 0,
        pointerEvents: "none"
      }}
    />
  );
}

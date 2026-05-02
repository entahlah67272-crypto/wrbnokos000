"use client";

import Image from "next/image";
import { useState } from "react";

/**
 * OptimizedImage - Prevents layout shift and improves Core Web Vitals
 * - Automatically calculates aspect ratio
 * - Shows placeholder while loading
 * - Uses next/image for automatic optimization
 */
export default function OptimizedImage({
  src,
  alt,
  width,
  height,
  priority = false,
  className = "",
  containerClassName = "",
  onLoad,
  ...props
}) {
  const [isLoading, setIsLoading] = useState(!priority);

  return (
    <div
      className={`optimized-image-container ${containerClassName}`}
      style={{
        position: "relative",
        overflow: "hidden",
        backgroundColor: "var(--border)"
      }}
    >
      <Image
        src={src}
        alt={alt}
        width={width}
        height={height}
        priority={priority}
        className={`${className} ${isLoading ? "opacity-50" : "opacity-100"}`}
        style={{
          transition: "opacity 0.3s ease-in-out",
          objectFit: "cover"
        }}
        onLoadingComplete={(result) => {
          setIsLoading(false);
          onLoad?.(result);
        }}
        {...props}
      />
    </div>
  );
}

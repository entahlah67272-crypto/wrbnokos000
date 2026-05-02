"use client";

export function SkeletonLoader({ width = "100%", height = "20px", borderRadius = "4px", className = "" }) {
  return (
    <div
      className={`skeleton-loader ${className}`}
      style={{
        width,
        height,
        borderRadius,
        background: "linear-gradient(90deg, var(--border) 25%, rgba(255, 255, 255, 0.1) 50%, var(--border) 75%)",
        backgroundSize: "200% 100%",
        animation: "skeleton-loading 1.5s infinite"
      }}
    />
  );
}

export function CardSkeleton({ lines = 3 }) {
  return (
    <div className="kv-card" style={{ padding: "20px" }}>
      <SkeletonLoader width="60%" height="24px" borderRadius="6px" style={{ marginBottom: "12px" }} />
      {Array.from({ length: lines }).map((_, i) => (
        <SkeletonLoader 
          key={i}
          width={i === lines - 1 ? "80%" : "100%"}
          height="16px" 
          borderRadius="4px"
          style={{ marginBottom: i < lines - 1 ? "8px" : "0" }}
        />
      ))}
    </div>
  );
}

export function TableSkeleton({ rows = 5, columns = 4 }) {
  return (
    <table className="kv-table">
      <tbody>
        {Array.from({ length: rows }).map((_, i) => (
          <tr key={i}>
            {Array.from({ length: columns }).map((_, j) => (
              <td key={j}>
                <SkeletonLoader width="100%" height="20px" borderRadius="4px" />
              </td>
            ))}
          </tr>
        ))}
      </tbody>
    </table>
  );
}

export function ListSkeleton({ items = 6 }) {
  return (
    <div style={{ display: "flex", flexDirection: "column", gap: "12px" }}>
      {Array.from({ length: items }).map((_, i) => (
        <SkeletonLoader key={i} width="100%" height="60px" borderRadius="8px" />
      ))}
    </div>
  );
}

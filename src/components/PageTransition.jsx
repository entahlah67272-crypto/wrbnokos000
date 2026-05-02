"use client";

import { usePathname } from "next/navigation";

export default function PageTransition({ children }) {
  const pathname = usePathname();

  return (
    <div
      key={pathname}
      className="kv-page-transition animate__animated animate__fadeIn"
    >
      {children}
    </div>
  );
}

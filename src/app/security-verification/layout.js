import { Suspense } from "react";

export default function SecurityVerificationLayout({ children }) {
  return (
    <Suspense fallback={null}>
      {children}
    </Suspense>
  );
}

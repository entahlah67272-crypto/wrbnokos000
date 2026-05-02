"use client";

import { useState } from "react";

export default function MaintenanceNotice({ message }) {
  const [dismissed, setDismissed] = useState(false);

  if (dismissed) {
    return null;
  }

  return (
    <div className="alert alert-warning alert-dismissible fade show" role="alert">
      <i className="bi bi-exclamation-triangle me-2" />
      <strong>Maintenance Mode:</strong> {message}
      <button
        type="button"
        className="btn-close"
        onClick={() => setDismissed(true)}
        aria-label="Tutup notifikasi"
      />
    </div>
  );
}

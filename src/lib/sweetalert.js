"use client";

import Swal from "sweetalert2";
import { sanitizeNotificationText } from "@/lib/api-error";

const BASE_OPTIONS = {
  buttonsStyling: false,
  reverseButtons: true,
  heightAuto: false,
  customClass: {
    popup: "kv-swal-popup",
    title: "kv-swal-title",
    htmlContainer: "kv-swal-text",
    confirmButton: "kv-swal-confirm",
    cancelButton: "kv-swal-cancel",
    actions: "kv-swal-actions"
  }
};

export function showSuccessAlert(title, text, options = {}) {
  return Swal.fire({
    ...BASE_OPTIONS,
    ...options,
    icon: "success",
    title: sanitizeNotificationText(title),
    text: sanitizeNotificationText(text)
  });
}

export function showErrorAlert(title, text, options = {}) {
  return Swal.fire({
    ...BASE_OPTIONS,
    ...options,
    icon: "error",
    title: sanitizeNotificationText(title),
    text: sanitizeNotificationText(text)
  });
}

export function showConfirmAlert({
  title,
  text,
  confirmButtonText = "Lanjutkan",
  cancelButtonText = "Batal",
  ...options
}) {
  return Swal.fire({
    ...BASE_OPTIONS,
    ...options,
    icon: "warning",
    title: sanitizeNotificationText(title),
    text: sanitizeNotificationText(text),
    showCancelButton: true,
    confirmButtonText,
    cancelButtonText
  });
}

export function showUploadProgressAlert(title, text, options = {}) {
  const safeTitle = sanitizeNotificationText(title);
  const safeText = sanitizeNotificationText(text || "Mohon tunggu...");

  return Swal.fire({
    ...BASE_OPTIONS,
    ...options,
    icon: "info",
    title: safeTitle,
    html: `<div class="kv-upload-progress-wrap"><p>${safeText}</p><div class="kv-upload-progress-value" data-upload-progress-value>0%</div><div class="kv-upload-progress-bar"><span data-upload-progress-bar></span></div></div>`,
    showConfirmButton: false,
    allowOutsideClick: false,
    allowEscapeKey: false
  });
}

export function updateUploadProgressAlert(percent) {
  if (!Swal.isVisible()) {
    return;
  }

  const safePercent = Math.min(100, Math.max(0, Math.floor(Number(percent) || 0)));
  const container = Swal.getHtmlContainer();
  if (!container) {
    return;
  }

  const textNode = container.querySelector("[data-upload-progress-value]");
  const barNode = container.querySelector("[data-upload-progress-bar]");
  if (textNode) {
    textNode.textContent = `${safePercent}%`;
  }
  if (barNode) {
    barNode.style.width = `${safePercent}%`;
  }
}

export function closeAlert() {
  Swal.close();
}

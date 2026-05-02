import { parseJsonResponse } from "@/lib/api-error";

function createHttpError(response, payload, fallbackMessage) {
  const error = new Error(String(payload?.message || payload?.error || fallbackMessage || "Request failed."));
  error.status = Number(response?.status || 0);
  error.payload = payload || null;
  return error;
}

export async function fetchJson(url, init = {}) {
  const response = await fetch(url, {
    cache: "no-store",
    ...init
  });

  const data = await parseJsonResponse(response);
  return {
    response,
    data
  };
}

export async function fetchJsonOrThrow(url, init = {}, fallbackMessage = "Request gagal diproses.") {
  const { response, data } = await fetchJson(url, init);
  if (!response.ok) {
    throw createHttpError(response, data, fallbackMessage);
  }
  return data;
}

export async function fetchCurrentUser() {
  const { response, data } = await fetchJson("/api/auth/me", {
    cache: "no-store",
    headers: {
      "x-auth-guest-ok": "1"
    }
  });

  if (response.status === 401) {
    return null;
  }

  if (response.status === 403) {
    throw createHttpError(response, data, "Akses akun ditolak.");
  }

  if (!response.ok) {
    throw createHttpError(response, data, "Gagal memuat sesi akun.");
  }

  return data?.user || null;
}

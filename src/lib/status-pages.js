export const STATUS_PAGE_CODES = [
  400,
  401,
  402,
  403,
  404,
  405,
  408,
  409,
  410,
  422,
  429,
  500,
  502,
  503,
  504
];

const STATUS_PAGE_CODE_SET = new Set(STATUS_PAGE_CODES);

export function normalizeStatusPageCode(status) {
  const code = Number(status);
  if (STATUS_PAGE_CODE_SET.has(code)) {
    return code;
  }

  if (code >= 500) {
    return 500;
  }

  if (code === 404) {
    return 404;
  }

  return 400;
}

export function isStatusPagePath(pathname) {
  const normalized = String(pathname || "").replace(/\/+$/, "") || "/";
  if (normalized === "/") {
    return false;
  }

  const code = Number(normalized.slice(1));
  return STATUS_PAGE_CODE_SET.has(code) && normalized === `/${code}`;
}

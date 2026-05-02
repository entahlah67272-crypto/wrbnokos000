export function normalizeTelegramId(value) {
  return String(value || "")
    .trim()
    .replace(/\D/g, "");
}

export function maskTelegramId(value) {
  const telegramId = normalizeTelegramId(value);
  if (!telegramId) {
    return "";
  }

  if (telegramId.length <= 2) {
    return `${telegramId[0] || ""}${telegramId.length > 1 ? "*" : ""}`;
  }

  if (telegramId.length <= 4) {
    return `${telegramId.slice(0, 1)}${"*".repeat(telegramId.length - 2)}${telegramId.slice(-1)}`;
  }

  if (telegramId.length <= 8) {
    return `${telegramId.slice(0, 2)}${"*".repeat(telegramId.length - 4)}${telegramId.slice(-2)}`;
  }

  return `${telegramId.slice(0, 3)}${"*".repeat(Math.max(3, telegramId.length - 6))}${telegramId.slice(-3)}`;
}

export function getMaskedTelegramIdMeta(value) {
  const telegramId = normalizeTelegramId(value);
  return {
    masked: maskTelegramId(telegramId),
    digits: telegramId.length
  };
}

export function normalizeTelegramPhone(value) {
  return String(value || "")
    .trim()
    .replace(/[^\d+]/g, "")
    .replace(/^\+/, "")
    .replace(/^00/, "");
}

export function maskTelegramPhone(value) {
  const phone = normalizeTelegramPhone(value);
  if (!phone) {
    return "";
  }

  if (phone.length <= 4) {
    return `${phone.slice(0, 1)}${"*".repeat(Math.max(1, phone.length - 1))}`;
  }

  if (phone.length <= 7) {
    return `${phone.slice(0, 2)}${"*".repeat(Math.max(2, phone.length - 3))}${phone.slice(-1)}`;
  }

  return `${phone.slice(0, 3)}****${phone.slice(-4)}`;
}

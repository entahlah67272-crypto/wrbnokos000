const SERVER_CATALOG = [
  {
    id: 1,
    key: "otpcepat",
    name: "Server 1",
    providerName: "server1",
    defaultActive: true
  },
  {
    id: 2,
    key: "jasaotp",
    name: "Server 2",
    providerName: "server2",
    defaultActive: true
  },
  {
    id: 3,
    key: "oceansim",
    name: "Server 3",
    providerName: "server3",
    defaultActive: true
  },
  {
    id: 4,
    key: "ruangotp",
    name: "Server 4",
    providerName: "server4",
    defaultActive: true
  },
  {
    id: 5,
    key: "rumahotp",
    name: "Server 5",
    providerName: "server5",
    defaultActive: true
  },
  {
    id: 6,
    key: "jasaotpv1",
    name: "Server 6",
    providerName: "server6",
    defaultActive: true
  },
  {
    id: 7,
    key: "noktel",
    name: "Server 7",
    providerName: "telegram",
    defaultActive: true
  },
  {
    id: 8,
    key: "otpinstan",
    name: "Server 8",
    providerName: "otpinstan",
    defaultActive: true
  }
];

export const DEFAULT_NOKOS_SERVER_ID = SERVER_CATALOG[0]?.id || 1;

function toPositiveInteger(value) {
  const amount = Math.floor(Number(value));
  return Number.isFinite(amount) && amount > 0 ? amount : 0;
}

function isServerEnabled(server, siteSettings) {
  const serverKey = String(server.key || "").toUpperCase();
  const envKey = `${serverKey}_ENABLED`;
  if (process.env[envKey] === "false" || process.env[envKey] === "0") {
    return false;
  }

  const statusMap =
    siteSettings?.nokosServerStatus && typeof siteSettings.nokosServerStatus === "object"
      ? siteSettings.nokosServerStatus
      : {};

  if (Object.prototype.hasOwnProperty.call(statusMap, String(server.id))) {
    return Boolean(statusMap[String(server.id)]);
  }

  if (Object.prototype.hasOwnProperty.call(statusMap, server.key)) {
    return Boolean(statusMap[server.key]);
  }

  return Boolean(server.defaultActive);
}

export function getNokosServerOptions(siteSettings = null) {
  return SERVER_CATALOG.map((item) => ({
    ...item,
    isActive: isServerEnabled(item, siteSettings)
  }));
}

export function resolveNokosServer(serverId, siteSettings = null) {
  const options = getNokosServerOptions(siteSettings);
  const activeServers = options.filter((s) => s.isActive);

  if (activeServers.length === 0) {
    return null;
  }

  const normalizedId = toPositiveInteger(serverId);
  if (normalizedId) {
    const requested = activeServers.find((item) => item.id === normalizedId);
    if (requested) {
      return { ...requested };
    }
  }

  // Fallback to first active server if requested is missing or disabled
  return { ...activeServers[0] };
}

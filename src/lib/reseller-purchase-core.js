import {
  createOtpCepatOrder,
  getOtpCepatCountries,
  getOtpCepatOperators,
  getOtpCepatServices,
  setOtpCepatOrderStatus
} from "@/lib/otpcepat";
import {
  createJasaOtpOrder,
  getJasaOtpCountries,
  getJasaOtpProviders,
  getJasaOtpServices,
  setJasaOtpOrderStatus
} from "@/lib/jasaotp";
import {
  createOceanMainOrder,
  getOceanMainCountries,
  getOceanMainServices
} from "@/lib/oceansim-main";
import {
  createRuangOtpIndoOrder,
  getRuangOtpIndoCountries,
  getRuangOtpIndoProviders,
  getRuangOtpIndoServices,
  setRuangOtpIndoOrderStatus
} from "@/lib/ruangotp-indo";
import {
  createRumahOtpOrder,
  getRumahOtpCountries,
  getRumahOtpProviders,
  getRumahOtpServices,
  setRumahOtpOrderStatus
} from "@/lib/rumahotp";
import {
  createJasaOtpV1Order,
  getJasaOtpV1Countries,
  getJasaOtpV1Operators,
  getJasaOtpV1Services,
  setJasaOtpV1OrderStatus
} from "@/lib/jasaotp-v1";
import { setVirtuSimOrderStatus } from "@/lib/virtusim";

export function normalizeText(value) {
  return String(value || "")
    .trim()
    .toLowerCase();
}

export function toPositiveInteger(value) {
  const amount = Math.floor(Number(value));
  return Number.isFinite(amount) && amount > 0 ? amount : 0;
}

export function toNonNegativeInteger(value) {
  const amount = Math.floor(Number(value));
  return Number.isFinite(amount) && amount >= 0 ? amount : -1;
}

export function createHttpError(message, status = 400, source = "") {
  const error = new Error(String(message || "Terjadi kesalahan."));
  error.status = status;
  if (source) {
    error.source = source;
  }
  return error;
}

function findCountryByNumberId(countries, countryNumberId) {
  const normalizedId = toNonNegativeInteger(countryNumberId);
  if (normalizedId < 0) {
    return null;
  }

  return (
    (Array.isArray(countries) ? countries : []).find((item) => {
      const itemId = toNonNegativeInteger(item?.id);
      const itemNumberId = toNonNegativeInteger(item?.numberId);
      return itemId === normalizedId || itemNumberId === normalizedId;
    }) || null
  );
}

function findServiceById(services, serviceId) {
  const normalizedServiceId = normalizeText(serviceId);
  if (!normalizedServiceId) {
    return null;
  }

  return (
    (Array.isArray(services) ? services : []).find((item) => {
      return normalizeText(item?.serviceId) === normalizedServiceId;
    }) || null
  );
}

function findOperatorById(operators, operatorId) {
  const normalizedOperatorId = normalizeText(operatorId);
  if (!normalizedOperatorId) {
    return null;
  }

  return (
    (Array.isArray(operators) ? operators : []).find((item) => {
      const current = normalizeText(item?.operatorId || item?.id || item?.name);
      return current === normalizedOperatorId;
    }) || null
  );
}

function resolveCatalogPrice(primaryPrice, expectedPrice) {
  const normalizedPrimaryPrice = toPositiveInteger(primaryPrice);
  if (normalizedPrimaryPrice > 0) {
    return normalizedPrimaryPrice;
  }

  return toPositiveInteger(expectedPrice);
}

export function resolveChargeAmount(orderPrice, catalogPrice, expectedPrice) {
  const normalizedOrderPrice = toPositiveInteger(orderPrice);
  if (normalizedOrderPrice > 0) {
    return normalizedOrderPrice;
  }

  const normalizedCatalogPrice = toPositiveInteger(catalogPrice);
  if (normalizedCatalogPrice > 0) {
    return normalizedCatalogPrice;
  }

  return toPositiveInteger(expectedPrice);
}

function getServerLabel(server) {
  return server.name;
}

export function normalizeOrderStatus(status) {
  const normalized = normalizeText(status);
  if (normalized === "received" || normalized === "completed") {
    return normalized;
  }

  if (normalized === "canceled" || normalized === "cancelled") {
    return "canceled";
  }

  if (normalized === "failed" || normalized === "expired" || normalized === "timeout") {
    return "failed";
  }

  if (normalized === "active" || normalized === "pending") {
    return normalized;
  }

  return "waiting";
}

export function shouldSetCompletedAt(status) {
  const normalized = normalizeOrderStatus(status);
  return normalized === "received" || normalized === "completed";
}

export function buildInsufficientBalancePayload(balance, requiredBalance) {
  const normalizedBalance = toPositiveInteger(balance);
  const normalizedRequiredBalance = toPositiveInteger(requiredBalance);
  const shortage = Math.max(0, normalizedRequiredBalance - normalizedBalance);

  return {
    code: "INSUFFICIENT_BALANCE",
    message: `Saldo kamu tidak cukup. Saldo ${normalizedBalance.toLocaleString("id-ID")}, butuh ${normalizedRequiredBalance.toLocaleString("id-ID")}, kurang ${shortage.toLocaleString("id-ID")}.`,
    balance: normalizedBalance,
    requiredBalance: normalizedRequiredBalance,
    shortage
  };
}

export async function rollbackProviderOrder(sourceKey, orderId) {
  const normalizedSource = normalizeText(sourceKey);
  const normalizedOrderId = String(orderId || "").trim();

  if (!normalizedOrderId) {
    return;
  }

  try {
    if (normalizedSource === "otpcepat") {
      await setOtpCepatOrderStatus(normalizedOrderId, "cancel");
      return;
    }

    if (normalizedSource === "jasaotp") {
      await setJasaOtpOrderStatus(normalizedOrderId, "cancel");
      return;
    }

    if (normalizedSource === "ruangotpindo") {
      await setRuangOtpIndoOrderStatus(normalizedOrderId, "cancel");
      return;
    }

    if (normalizedSource === "rumahotp") {
      await setRumahOtpOrderStatus(normalizedOrderId, "cancel");
      return;
    }

    if (normalizedSource === "virtusim") {
      await setVirtuSimOrderStatus(normalizedOrderId, "cancel");
      return;
    }

    if (normalizedSource === "jasaotpv1") {
      await setJasaOtpV1OrderStatus(normalizedOrderId, "cancel");
      return;
    }
  } catch {
    // Best effort only; ignore rollback failures.
  }
}

export async function preparePurchaseContext({
  server,
  serviceId,
  countryNumberId,
  providerId,
  operatorId,
  expectedPrice
}) {
  const sourceKey = normalizeText(server?.key);
  if (!sourceKey) {
    throw createHttpError("Server tidak valid.", 400);
  }

  if (sourceKey === "otpcepat") {
    const countries = await getOtpCepatCountries();
    const country = findCountryByNumberId(countries, countryNumberId);
    if (!country) {
      throw createHttpError("Negara tidak valid.", 400);
    }

    const normalizedCountryNumberId = toNonNegativeInteger(country?.numberId ?? country?.id);
    const operators = await getOtpCepatOperators(normalizedCountryNumberId);
    const selectedOperator = findOperatorById(operators, operatorId);
    if (!selectedOperator) {
      throw createHttpError("Operator tidak tersedia untuk negara ini.", 400);
    }

    const services = await getOtpCepatServices(normalizedCountryNumberId);
    const service = findServiceById(services, serviceId);
    if (!service) {
      throw createHttpError("Layanan tidak tersedia untuk negara ini.", 400);
    }

    const catalogPrice = resolveCatalogPrice(service?.price, expectedPrice);
    if (!catalogPrice) {
      throw createHttpError("Harga layanan tidak valid.", 400);
    }

    return {
      source: sourceKey,
      serverId: server.id,
      server: getServerLabel(server),
      serviceId: String(service.serviceId),
      serviceName: String(service.serviceName || service.serviceId),
      countryNumberId: normalizedCountryNumberId,
      country: String(country.name || "Unknown"),
      providerId: 0,
      operatorId: String(selectedOperator.operatorId || operatorId),
      expectedPrice: toPositiveInteger(expectedPrice),
      catalogPrice,
      createOrder: () =>
        createOtpCepatOrder({
          countryId: normalizedCountryNumberId,
          serviceId: String(service.serviceId),
          operatorId: String(selectedOperator.operatorId || operatorId)
        })
    };
  }

  if (sourceKey === "jasaotp") {
    const countries = await getJasaOtpCountries();
    const country = findCountryByNumberId(countries, countryNumberId);
    if (!country) {
      throw createHttpError("Negara tidak valid.", 400);
    }

    const normalizedCountryNumberId = toNonNegativeInteger(country?.numberId ?? country?.id);
    const operators = await getJasaOtpProviders(normalizedCountryNumberId);
    const selectedOperator = findOperatorById(operators, operatorId);
    if (!selectedOperator) {
      throw createHttpError("Operator tidak tersedia untuk negara ini.", 400);
    }

    const services = await getJasaOtpServices(normalizedCountryNumberId);
    const service = findServiceById(services, serviceId);
    if (!service) {
      throw createHttpError("Layanan tidak tersedia untuk negara ini.", 400);
    }

    const catalogPrice = resolveCatalogPrice(service?.price, expectedPrice);
    if (!catalogPrice) {
      throw createHttpError("Harga layanan tidak valid.", 400);
    }

    return {
      source: sourceKey,
      serverId: server.id,
      server: getServerLabel(server),
      serviceId: String(service.serviceId),
      serviceName: String(service.serviceName || service.serviceId),
      countryNumberId: normalizedCountryNumberId,
      country: String(country.name || "Unknown"),
      providerId: 0,
      operatorId: String(selectedOperator.operatorId || operatorId),
      expectedPrice: toPositiveInteger(expectedPrice),
      catalogPrice,
      createOrder: () =>
        createJasaOtpOrder({
          countryId: normalizedCountryNumberId,
          serviceId: String(service.serviceId),
          operatorId: String(selectedOperator.operatorId || operatorId)
        })
    };
  }

  if (sourceKey === "oceansim") {
    const countries = await getOceanMainCountries();
    const country = findCountryByNumberId(countries, countryNumberId);
    if (!country) {
      throw createHttpError("Negara tidak valid.", 400);
    }

    const normalizedCountryNumberId = toNonNegativeInteger(country?.numberId ?? country?.id);
    const services = await getOceanMainServices(normalizedCountryNumberId);
    const service = findServiceById(services, serviceId);
    if (!service) {
      throw createHttpError("Layanan tidak tersedia untuk negara ini.", 400);
    }

    const catalogPrice = resolveCatalogPrice(service?.price, expectedPrice);
    if (!catalogPrice) {
      throw createHttpError("Harga layanan tidak valid.", 400);
    }

    return {
      source: sourceKey,
      serverId: server.id,
      server: getServerLabel(server),
      serviceId: String(service.serviceId),
      serviceName: String(service.serviceName || service.serviceId),
      countryNumberId: normalizedCountryNumberId,
      country: String(country.name || "Unknown"),
      providerId: 0,
      operatorId,
      expectedPrice: toPositiveInteger(expectedPrice),
      catalogPrice,
      createOrder: () =>
        createOceanMainOrder({
          countryId: normalizedCountryNumberId,
          serviceId: String(service.serviceId),
          operatorId
        })
    };
  }

  if (sourceKey === "ruangotpindo") {
    const services = await getRuangOtpIndoServices();
    const service = findServiceById(services, serviceId);
    if (!service) {
      throw createHttpError("Layanan tidak valid.", 400);
    }

    const countries = await getRuangOtpIndoCountries(String(service.serviceId));
    const country = findCountryByNumberId(countries, countryNumberId);
    if (!country) {
      throw createHttpError("Negara tidak valid.", 400);
    }

    const normalizedCountryNumberId = toNonNegativeInteger(country?.numberId ?? country?.id);
    const operators = await getRuangOtpIndoProviders(normalizedCountryNumberId);
    const selectedOperator = findOperatorById(operators, operatorId);
    if (!selectedOperator) {
      throw createHttpError("Operator tidak tersedia untuk negara ini.", 400);
    }

    const pricelist = Array.isArray(country?.pricelist) ? country.pricelist : [];
    if (!pricelist.length) {
      throw createHttpError("Stok nomor untuk negara ini sedang kosong.", 400);
    }

    const normalizedProviderId = toPositiveInteger(providerId);
    const selectedPriceEntry =
      pricelist.find((item) => toPositiveInteger(item?.providerId) === normalizedProviderId) || pricelist[0];
    if (!selectedPriceEntry?.productCode) {
      throw createHttpError("Product code tidak ditemukan untuk negara ini.", 400);
    }

    const catalogPrice = resolveCatalogPrice(selectedPriceEntry?.price, expectedPrice);
    if (!catalogPrice) {
      throw createHttpError("Harga layanan tidak valid.", 400);
    }

    const resolvedProviderId = toPositiveInteger(selectedPriceEntry?.providerId);
    return {
      source: sourceKey,
      serverId: server.id,
      server: getServerLabel(server),
      serviceId: String(service.serviceId),
      serviceName: String(service.serviceName || service.serviceId),
      countryNumberId: normalizedCountryNumberId,
      country: String(country.name || "Unknown"),
      providerId: resolvedProviderId,
      operatorId: String(selectedOperator.operatorId || operatorId),
      expectedPrice: toPositiveInteger(expectedPrice),
      catalogPrice,
      createOrder: () =>
        createRuangOtpIndoOrder({
          productCode: String(selectedPriceEntry.productCode),
          operatorId: String(selectedOperator.operatorId || operatorId),
          expectedPrice: toPositiveInteger(expectedPrice) || catalogPrice
        })
    };
  }

  if (sourceKey === "rumahotp") {
    const normalizedProviderId = toPositiveInteger(providerId);
    if (!normalizedProviderId) {
      throw createHttpError("Provider ID wajib diisi untuk server ini.", 400);
    }

    const services = await getRumahOtpServices();
    const service = findServiceById(services, serviceId);
    if (!service) {
      throw createHttpError("Layanan tidak valid.", 400);
    }

    const countries = await getRumahOtpCountries(String(service.serviceId));
    const country = findCountryByNumberId(countries, countryNumberId);
    if (!country) {
      throw createHttpError("Negara tidak valid.", 400);
    }

    const selectedEntry = (Array.isArray(country?.pricelist) ? country.pricelist : []).find((item) => {
      return toPositiveInteger(item?.providerId) === normalizedProviderId;
    });
    if (!selectedEntry) {
      throw createHttpError("Provider ID tidak valid untuk negara ini.", 400);
    }

    const operators = await getRumahOtpProviders(String(country?.name || ""), normalizedProviderId);
    const selectedOperator = findOperatorById(operators, operatorId);
    if (!selectedOperator) {
      throw createHttpError("Operator tidak tersedia untuk provider ini.", 400);
    }

    const catalogPrice = resolveCatalogPrice(selectedEntry?.price, expectedPrice);
    if (!catalogPrice) {
      throw createHttpError("Harga layanan tidak valid.", 400);
    }

    const normalizedCountryNumberId = toNonNegativeInteger(country?.numberId ?? country?.id);
    return {
      source: sourceKey,
      serverId: server.id,
      server: getServerLabel(server),
      serviceId: String(service.serviceId),
      serviceName: String(service.serviceName || service.serviceId),
      countryNumberId: normalizedCountryNumberId,
      country: String(country.name || "Unknown"),
      providerId: normalizedProviderId,
      operatorId: String(selectedOperator.operatorId || operatorId),
      expectedPrice: toPositiveInteger(expectedPrice),
      catalogPrice,
      createOrder: () =>
        createRumahOtpOrder({
          numberId: toPositiveInteger(country?.numberId ?? country?.id),
          providerId: normalizedProviderId,
          operatorId: String(selectedOperator.operatorId || operatorId)
        })
    };
  }

  if (sourceKey === "jasaotpv1") {
    const countries = await getJasaOtpV1Countries();
    const country = findCountryByNumberId(countries, countryNumberId);
    if (!country) {
      throw createHttpError("Negara tidak valid.", 400);
    }

    const normalizedCountryNumberId = toNonNegativeInteger(country?.numberId ?? country?.id);
    const operators = await getJasaOtpV1Operators(normalizedCountryNumberId);
    const selectedOperator = findOperatorById(operators, operatorId);
    if (!selectedOperator) {
      throw createHttpError("Operator tidak tersedia untuk negara ini.", 400);
    }

    const services = await getJasaOtpV1Services(normalizedCountryNumberId);
    const service = findServiceById(services, serviceId);
    if (!service) {
      throw createHttpError("Layanan tidak tersedia untuk negara ini.", 400);
    }

    const catalogPrice = resolveCatalogPrice(service?.price, expectedPrice);
    if (!catalogPrice) {
      throw createHttpError("Harga layanan tidak valid.", 400);
    }

    return {
      source: sourceKey,
      serverId: server.id,
      server: getServerLabel(server),
      serviceId: String(service.serviceId),
      serviceName: String(service.serviceName || service.serviceId),
      countryNumberId: normalizedCountryNumberId,
      country: String(country.name || "Unknown"),
      providerId: 0,
      operatorId: String(selectedOperator.operatorId || operatorId),
      expectedPrice: toPositiveInteger(expectedPrice),
      catalogPrice,
      createOrder: () =>
        createJasaOtpV1Order({
          countryId: normalizedCountryNumberId,
          serviceId: String(service.serviceId),
          operatorId: String(selectedOperator.operatorId || operatorId)
        })
    };
  }

  throw createHttpError("Server ini belum didukung.", 400);
}

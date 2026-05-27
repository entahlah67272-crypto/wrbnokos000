import { NextResponse } from "next/server";
import { getCurrentUser } from "@/lib/auth";
import { readDb, updateDb } from "@/lib/db";
import { getMaintenanceResponse } from "@/lib/maintenance";
import { resolveNokosServer } from "@/lib/nokos-server";
import { getSiteSettingsFromDb } from "@/lib/site-settings";
import { generateId } from "@/lib/security";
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
import {
  createNoktelOrder,
  getNoktelCountries,
  getNoktelProviders,
  getNoktelServices,
  setNoktelOrderStatus
} from "@/lib/noktel";
import {
  createOtpinstanOrder,
  getOtpinstanCountries,
  getOtpinstanOperators,
  getOtpinstanServices,
  setOtpinstanOrderStatus
} from "@/lib/otpinstan";
import { normalizePurchaseRecord, sanitizePurchaseForUser } from "@/lib/purchase-status";
import { 
  extractAdminOnlyTelegramIds, 
  extractChannelTargets, 
  notifyAdmins, 
  notifyChannels, 
  TelegramTemplates 
} from "@/lib/telegram-bot";
import { getRequestMetadata } from "@/lib/request-metadata";

function normalizeText(value) {
  return String(value || "")
    .trim()
    .toLowerCase();
}

function toPositiveInteger(value) {
  const amount = Math.floor(Number(value));
  return Number.isFinite(amount) && amount > 0 ? amount : 0;
}

function toNonNegativeInteger(value) {
  const amount = Math.floor(Number(value));
  return Number.isFinite(amount) && amount >= 0 ? amount : -1;
}

function createHttpError(message, status = 400, source = "") {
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

function resolveChargeAmount(orderPrice, catalogPrice, expectedPrice) {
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

function normalizeOrderStatus(status) {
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

function shouldSetCompletedAt(status) {
  const normalized = normalizeOrderStatus(status);
  return normalized === "received" || normalized === "completed";
}

function buildInsufficientBalancePayload(balance, requiredBalance) {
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

async function rollbackProviderOrder(sourceKey, orderId) {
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

    if (normalizedSource === "noktel") {
      await setNoktelOrderStatus(normalizedOrderId, "cancel");
      return;
    }

    if (normalizedSource === "otpinstan") {
      await setOtpinstanOrderStatus(normalizedOrderId, "cancel");
      return;
    }
  } catch {
    // Best effort only; ignore rollback failures.
  }
}

async function preparePurchaseContext({
  server,
  serviceId,
  countryNumberId,
  providerId,
  operatorId,
  accountId,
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

  if (sourceKey === "noktel") {
    const services = await getNoktelServices();
    const service = findServiceById(services, serviceId);
    if (!service) {
      throw createHttpError("Layanan tidak tersedia.", 400);
    }

    const countries = await getNoktelCountries(serviceId);
    const country = findCountryByNumberId(countries, countryNumberId);
    if (!country) {
      throw createHttpError("Negara tidak tersedia.", 400);
    }

    const normalizedCountryNumberId = toNonNegativeInteger(country.numberId ?? country.id);
    const selectedAccountKey = String(accountId || operatorId || "").trim();
    const providers = await getNoktelProviders(normalizedCountryNumberId);
    const selectedOperator = findOperatorById(providers, selectedAccountKey);
    if (!selectedOperator) {
      throw createHttpError("Akun Telegram tidak tersedia atau sedang digunakan.", 400);
    }

    const catalogPrice = resolveCatalogPrice(selectedOperator?.price || country.pricelist?.[0]?.price, expectedPrice || 5000);

    return {
      source: sourceKey,
      serverId: server.id,
      server: getServerLabel(server),
      serviceId: String(service.serviceId),
      serviceName: String(service.serviceName || service.serviceId),
      countryNumberId: normalizedCountryNumberId,
      country: String(country.name),
      providerId: 0,
      operatorId: String(selectedOperator.operatorId),
      operatorLabel: String(selectedOperator.name || selectedOperator.operatorName || selectedOperator.operatorId),
      expectedPrice: toPositiveInteger(expectedPrice),
      catalogPrice,
      createOrder: () =>
        createNoktelOrder({
          countryId: normalizedCountryNumberId,
          serviceId: String(service.serviceId),
          operatorId: "telegram",
          accountId: String(selectedOperator.accountId || selectedOperator.operatorId)
        })
    };
  }

  if (sourceKey === "otpinstan") {
    const countries = await getOtpinstanCountries();
    const country = findCountryByNumberId(countries, countryNumberId);
    if (!country) {
      throw createHttpError("Negara tidak valid.", 400);
    }

    const normalizedCountryNumberId = toNonNegativeInteger(country?.numberId ?? country?.id);
    const allServices = await getOtpinstanServices();
    // Filter services by selected country
    const countryServices = (Array.isArray(allServices) ? allServices : []).filter(
      (item) => toNonNegativeInteger(item?.countryId) === normalizedCountryNumberId
    );

    const service = findServiceById(countryServices, serviceId);
    if (!service) {
      throw createHttpError("Layanan tidak tersedia untuk negara ini.", 400);
    }

    // Extract service type from the composite serviceId
    const serviceTypeParts = String(service.serviceId || "").split(":");
    const serviceType = serviceTypeParts.length > 1 ? serviceTypeParts[1] : String(service.service || "");

    // Get operators for this country and service combination
    const operators = await getOtpinstanOperators(normalizedCountryNumberId, serviceType);
    const selectedOperator = findOperatorById(operators, operatorId);
    if (!selectedOperator) {
      // If no specific operator found, fallback to "any"
      const anyOperator = {
        operatorId: "any",
        name: "Any (Acak)"
      };
      return {
        source: sourceKey,
        serverId: server.id,
        server: getServerLabel(server),
        serviceId: String(service.serviceId),
        serviceName: String(service.serviceName || service.serviceId),
        countryNumberId: normalizedCountryNumberId,
        country: String(country.name || "Unknown"),
        providerId: 0,
        operatorId: "any",
        expectedPrice: toPositiveInteger(expectedPrice),
        catalogPrice: resolveCatalogPrice(service?.price, expectedPrice),
        createOrder: () =>
          createOtpinstanOrder({
            countryId: normalizedCountryNumberId,
            serviceId: String(service.serviceId),
            operatorId: "any"
          })
      };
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
        createOtpinstanOrder({
          countryId: normalizedCountryNumberId,
          serviceId: String(service.serviceId),
          operatorId: String(selectedOperator.operatorId || operatorId)
        })
    };
  }

  throw createHttpError("Server ini belum didukung.", 400);
}

export async function POST(request) {
  const user = await getCurrentUser();
  if (!user) {
    return NextResponse.json({ message: "Belum login." }, { status: 401 });
  }
  const requestMetadata = getRequestMetadata(request);

  let payload;
  try {
    payload = await request.json();
  } catch {
    return NextResponse.json({ message: "Payload tidak valid." }, { status: 400 });
  }

  const serverId = toPositiveInteger(payload?.serverId);
  const serviceId = String(payload?.serviceId || "").trim();
  const countryNumberId = toNonNegativeInteger(payload?.countryNumberId);
  const providerId = toPositiveInteger(payload?.providerId);
  const operatorId = normalizeText(payload?.operatorId);
  const accountId = String(payload?.accountId || "").trim();
  const expectedPrice = toPositiveInteger(payload?.expectedPrice);

  if (!serverId) {
    return NextResponse.json({ message: "Server wajib dipilih." }, { status: 400 });
  }
  if (!serviceId) {
    return NextResponse.json({ message: "Layanan wajib dipilih." }, { status: 400 });
  }
  if (countryNumberId < 0) {
    return NextResponse.json({ message: "Negara wajib dipilih." }, { status: 400 });
  }
  if (!operatorId) {
    return NextResponse.json({ message: "Operator wajib dipilih." }, { status: 400 });
  }

  const db = await readDb();
  const maintenanceResponse = getMaintenanceResponse(db, user);
  if (maintenanceResponse) {
    return maintenanceResponse;
  }

  const siteSettings = getSiteSettingsFromDb(db);
  const server = resolveNokosServer(serverId, siteSettings);
  if (!server || Number(server.id) !== serverId) {
    return NextResponse.json({ message: "Server tidak valid atau sedang dinonaktifkan." }, { status: 400 });
  }

  const userRecord = (Array.isArray(db.users) ? db.users : []).find((item) => item.id === user.id);
  if (!userRecord) {
    return NextResponse.json({ message: "User tidak ditemukan." }, { status: 404 });
  }

  let context;
  try {
    context = await preparePurchaseContext({
      server,
      serviceId,
      countryNumberId,
      providerId,
      operatorId,
      accountId,
      expectedPrice
    });
  } catch (error) {
    return NextResponse.json(
      {
        source: error?.source || server.key,
        message: error?.message || "Data order tidak valid."
      },
      { status: error?.status || 400 }
    );
  }

  const initialBalance = toPositiveInteger(userRecord.balance);
  if (initialBalance < context.catalogPrice) {
    return NextResponse.json(buildInsufficientBalancePayload(initialBalance, context.catalogPrice), { status: 400 });
  }

  let orderResult;
  try {
    orderResult = await context.createOrder();
  } catch (error) {
    return NextResponse.json(
      {
        source: error?.source || context.source || server.key,
        message: error?.message || "Gagal membuat order ke provider."
      },
      { status: error?.status || 502 }
    );
  }

  const orderId = String(orderResult?.orderId || "").trim();
  const chargeAmount = resolveChargeAmount(orderResult?.price, context.catalogPrice, context.expectedPrice);
  if (!orderId || !chargeAmount) {
    await rollbackProviderOrder(context.source, orderId);
    return NextResponse.json(
      {
        source: context.source,
        message: "Response order dari provider tidak lengkap."
      },
      { status: 502 }
    );
  }

  let persistResult;
  try {
    // Wrap updateDb with timeout protection
    persistResult = await Promise.race([
      updateDb((nextDb) => {
        const mutableUser = (Array.isArray(nextDb.users) ? nextDb.users : []).find((item) => item.id === user.id);
        if (!mutableUser) {
          return { error: "User tidak ditemukan.", status: 404 };
        }

    const existingPurchase = (Array.isArray(nextDb.purchases) ? nextDb.purchases : []).find((item) => {
      return item.userId === user.id && String(item.orderId) === orderId;
    });
    if (existingPurchase) {
      return {
        duplicate: true,
        purchase: existingPurchase,
        balance: toPositiveInteger(mutableUser.balance)
      };
    }

    let finalChargeAmount = chargeAmount;
    let promoRedeemed = null;

    if (payload?.promoCode) {
      const pCode = String(payload.promoCode).trim().toUpperCase();
      const promo = nextDb.promoCodes.find((p) => p.code === pCode);
      if (promo) {
        if (promo.isActive) {
          const globalClaims = nextDb.promoUsage.filter((u) => u.promoId === promo.id).length;
          const userClaimed = nextDb.promoUsage.some((u) => u.promoId === promo.id && u.userId === user.id);
          
          const isGlobalLimitReached = promo.maxClaims > 0 && globalClaims >= promo.maxClaims;
          const isUserLimitReached = promo.oncePerUser && userClaimed;

          if (!isGlobalLimitReached && !isUserLimitReached) {
            const discount = Math.floor((chargeAmount * (promo.discountPercent || 0)) / 100);
            finalChargeAmount = Math.max(0, chargeAmount - discount);
            promoRedeemed = promo;
          }
        }
      }
    }

    const currentBalance = toPositiveInteger(mutableUser.balance);
    if (currentBalance < finalChargeAmount) {
      return {
        insufficientBalance: true,
        balance: currentBalance,
        requiredBalance: finalChargeAmount
      };
    }

    const nowMs = Date.now();
    const now = new Date(nowMs).toISOString();
    const normalizedStatus = normalizeOrderStatus(orderResult?.status);
    mutableUser.balance = currentBalance - finalChargeAmount;

    if (promoRedeemed) {
      nextDb.promoUsage.push({
        id: generateId("pru"),
        promoId: promoRedeemed.id,
        userId: user.id,
        orderId,
        discountAmount: chargeAmount - finalChargeAmount,
        usedAt: now
      });
    }

    let purchase = {
      id: generateId("purchase"),
      userId: user.id,
      orderId,
      number: String(orderResult?.number || "").trim(),
      numberMasked: String(orderResult?.numberMasked || orderResult?.phoneNumberMasked || "").trim(),
      phoneNumberMasked: String(orderResult?.phoneNumberMasked || orderResult?.numberMasked || "").trim(),
      status: normalizedStatus,
      sms: String(orderResult?.sms || "").trim(),
      otpCode: String(orderResult?.otpCode || "").trim(),
      price: finalChargeAmount,
      originalPrice: chargeAmount,
      promoCode: promoRedeemed?.code || null,
      telegramIdMasked: String(orderResult?.telegramIdMasked || "").trim(),
      telegramIdDigits: toPositiveInteger(orderResult?.telegramIdDigits),
      source: context.source,
      serverId: context.serverId,
      server: context.server,
      serviceId: context.serviceId,
      serviceName: context.serviceName,
      countryNumberId: context.countryNumberId,
      country: context.country,
      providerId: context.providerId || 0,
      provider: context.operatorLabel || orderResult?.providerName || context.operatorId,
      operatorId: context.operatorId,
      operatorLabel: context.operatorLabel || orderResult?.providerName || "",
      expectedPrice: context.expectedPrice || 0,
      twoFactorPassword: orderResult?.twoFactorPassword || "",
      requestMetadata,
      createdAtMs: nowMs,
      createdAt: now,
      updatedAt: now,
      completedAt: shouldSetCompletedAt(normalizedStatus) ? now : null,
      canceledAt: null,
      refundedAt: null,
      refundAmount: 0,
      refundReason: ""
    };
    purchase = normalizePurchaseRecord(purchase);
    purchase.completedAt = shouldSetCompletedAt(purchase.status) ? now : null;

    if (!Array.isArray(nextDb.purchases)) {
      nextDb.purchases = [];
    }
    nextDb.purchases.unshift(purchase);

    return {
      purchase,
      balance: toPositiveInteger(mutableUser.balance),
      adminTelegramIds: extractAdminOnlyTelegramIds(nextDb),
      channelTargets: extractChannelTargets(nextDb)
    };
      }),
      new Promise((_, reject) => 
        setTimeout(() => reject(new Error("Purchase creation timeout")), 40_000)
      )
    ]);
  } catch (error) {
    console.error(`[API] POST /purchase error:`, error?.message);
    await rollbackProviderOrder(context.source, orderId);
    return NextResponse.json(
      { message: "Gagal membuat order, silakan coba lagi." },
      { status: 500 }
    );
  }

  if (persistResult?.insufficientBalance) {
    await rollbackProviderOrder(context.source, orderId);
    return NextResponse.json(
      buildInsufficientBalancePayload(persistResult.balance, persistResult.requiredBalance),
      { status: 400 }
    );
  }

  if (persistResult?.error) {
    await rollbackProviderOrder(context.source, orderId);
    return NextResponse.json({ message: persistResult.error }, { status: persistResult.status || 400 });
  }

  if (persistResult?.duplicate) {
    return NextResponse.json({
      message: "Order sudah tercatat sebelumnya.",
      purchase: sanitizePurchaseForUser(persistResult.purchase),
      balance: persistResult.balance
    });
  }

  // Notify Telegram
  try {
    const p = persistResult.purchase;
    const adminMsg = TelegramTemplates.adminNewOrderNotify(
      userRecord.name || "User",
      p.serviceName,
      p.country,
      p.number,
      p.price,
      p.orderId
    );
    const channelMsg = TelegramTemplates.channelNewOrderNotify(
      userRecord.name || "User",
      p.serviceName,
      p.country,
      p.number
    );

    void notifyAdmins(persistResult.adminTelegramIds, adminMsg, {
      context: `new_order_admin:${p.id}`,
      requestMetadata
    });
    void notifyChannels(persistResult.channelTargets, channelMsg, {
      context: `new_order_channel:${p.id}`,
      requestMetadata
    });
  } catch (err) {
    console.error("[Purchase] Telegram notification error:", err);
  }

  return NextResponse.json({
    message: "Order nomor berhasil dibuat.",
    purchase: sanitizePurchaseForUser(persistResult.purchase),
    balance: persistResult.balance
  });
}

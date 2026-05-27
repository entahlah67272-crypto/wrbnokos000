"use client";

import Link from "next/link";
import { Suspense, useCallback, useDeferredValue, useEffect, useMemo, useRef, useState } from "react";
import { usePathname, useRouter, useSearchParams } from "next/navigation";
import AppBottomNav from "@/components/AppBottomNav";
import StatusPage from "@/components/StatusPage";
import CountryFlag from "@/components/CountryFlag";
import { SkeletonLoader } from "@/components/SkeletonLoader";
import useSiteSettings from "@/hooks/useSiteSettings";
import useMaintenanceStatus from "@/hooks/useMaintenanceStatus";
import { useJsonLdSchemas } from "@/hooks/useJsonLdSchema";
import { formatApiErrorMessage, parseJsonResponse } from "@/lib/api-error";
import { getNokosServerOptions } from "@/lib/nokos-server";
import { getLocale, getUiCopy } from "@/lib/ui-copy";
import { generateServiceSchema, generateBreadcrumbSchema } from "@/lib/schema-generator";
import {
  closeAlert,
  showConfirmAlert,
  showErrorAlert,
  showSuccessAlert,
  showUploadProgressAlert,
  updateUploadProgressAlert
} from "@/lib/sweetalert";

function formatCurrency(value, locale = "id-ID") {
  return new Intl.NumberFormat(locale, {
    style: "currency",
    currency: "IDR",
    maximumFractionDigits: 0
  }).format(value || 0);
}

function formatDate(value, locale = "id-ID") {
  const date = new Date(value);
  if (!value || Number.isNaN(date.getTime())) {
    return "-";
  }

  const isIndonesian = String(locale || "id-ID").toLowerCase().startsWith("id");

  return date.toLocaleString(locale, {
    dateStyle: isIndonesian ? "long" : "medium",
    timeStyle: "short"
  });
}

function getGreeting(date, copy) {
  const hour = date.getHours();
  if (hour < 11) {
    return copy.dashboard_greetMorning || "Selamat pagi";
  }
  if (hour < 15) {
    return copy.dashboard_greetNoon || "Selamat siang";
  }
  if (hour < 19) {
    return copy.dashboard_greetAfternoon || "Selamat sore";
  }
  return copy.dashboard_greetNight || "Selamat malam";
}

function formatHeaderTime(date, copy, locale = "id-ID") {
  return `${getGreeting(date, copy)} - ${formatDate(date, locale)}`;
}

function toPositiveInteger(value) {
  const amount = Math.floor(Number(value));
  return Number.isFinite(amount) && amount > 0 ? amount : 0;
}

function toFiniteNumber(value) {
  const amount = Number(value);
  return Number.isFinite(amount) ? amount : 0;
}

function readFirstValue(...values) {
  for (const value of values) {
    if (value === undefined || value === null) {
      continue;
    }

    const text = String(value).trim();
    if (text) {
      return value;
    }
  }

  return "";
}

function normalizeCatalogId(...values) {
  const rawValue = readFirstValue(...values);
  const text = String(rawValue).trim();
  if (!text) {
    return "";
  }

  const amount = Number(text);
  if (Number.isFinite(amount) && Number.isInteger(amount)) {
    return amount;
  }

  return text;
}

function normalizePricelistOption(item = {}) {
  const providerId = toPositiveInteger(readFirstValue(item?.providerId, item?.provider_id));
  const serverId = toPositiveInteger(readFirstValue(item?.serverId, item?.server_id));
  const productCode = String(readFirstValue(item?.productCode, item?.product_code)).trim();
  const rate = toFiniteNumber(readFirstValue(item?.rate, item?.successRate, item?.success_rate));
  const stock = Math.max(0, Math.floor(toFiniteNumber(readFirstValue(item?.stock, item?.stock_total))));
  const price = toPositiveInteger(readFirstValue(item?.price, item?.amount));
  const rawAvailable = readFirstValue(item?.available, item?.isAvailable, item?.is_available);
  const availableText = String(rawAvailable).trim().toLowerCase();
  const available = rawAvailable === "" ? true : !["false", "0", "no"].includes(availableText);

  return {
    ...item,
    providerId,
    serverId,
    serverName: String(readFirstValue(item?.serverName, item?.server_name)).trim(),
    productCode,
    stock,
    rate,
    price,
    priceFormat: String(readFirstValue(item?.priceFormat, item?.price_format)).trim(),
    available
  };
}

function getPricelistOptionId(item = {}, index = 0) {
  const value = readFirstValue(item?.providerId, item?.provider_id, item?.productCode, item?.product_code, item?.serverId, item?.server_id);
  const text = String(value).trim();
  return text || `option-${index}`;
}

function normalizeCountryOption(item = {}) {
  const rawId = readFirstValue(item?.id, item?.numberId, item?.number_id, item?.countryId, item?.country_id);
  const pricelist = Array.isArray(item?.pricelist)
    ? item.pricelist.map((entry) => normalizePricelistOption(entry)).filter((entry) => entry.available)
    : [];
  const pricelistStock = pricelist.reduce((total, entry) => total + Math.max(0, entry.stock), 0);
  const ownRate = toFiniteNumber(readFirstValue(item?.rate, item?.successRate, item?.success_rate));
  const fallbackRate = pricelist.find((entry) => entry.rate > 0)?.rate || 0;

  return {
    ...item,
    id: normalizeCatalogId(rawId),
    numberId: normalizeCatalogId(item?.numberId, item?.number_id, rawId),
    name: String(item?.name || item?.countryName || item?.country_name || "").trim(),
    prefix: String(item?.prefix || "").trim(),
    stockTotal: toPositiveInteger(readFirstValue(item?.stockTotal, item?.stock_total)) || pricelistStock,
    pricelist,
    image: String(readFirstValue(item?.image, item?.img)).trim(),
    isoCode: String(readFirstValue(item?.isoCode, item?.iso_code)).trim().toLowerCase(),
    rate: ownRate || fallbackRate
  };
}

function normalizeCountryPayload(data) {
  const list = Array.isArray(data?.countries) ? data.countries : Array.isArray(data?.data) ? data.data : Array.isArray(data) ? data : [];
  return list.map((item) => normalizeCountryOption(item)).filter((item) => item.id !== "" && item.name);
}

function formatDecimal(value, locale = "id-ID") {
  const amount = toFiniteNumber(value);
  if (!amount) {
    return "";
  }

  return new Intl.NumberFormat(locale, {
    maximumFractionDigits: 2
  }).format(amount);
}

function formatPricelistMeta(item = {}, country = null, locale = "id-ID") {
  const parts = [];
  const rate = toFiniteNumber(readFirstValue(item?.rate, country?.rate));
  const serverId = readFirstValue(item?.serverId, item?.server_id);
  const stock = toPositiveInteger(item?.stock);

  if (rate > 0) {
    parts.push(`Rate: ${formatDecimal(rate, locale)}`);
  }
  if (String(serverId).trim()) {
    parts.push(`Srv: ${serverId}`);
  }
  if (stock > 0) {
    parts.push(`Stok: ${stock}`);
  }

  return parts.join(" - ") || "Rate tersedia";
}

function buildInsufficientBalanceMessage({ balance, price, shortage, locale = "id-ID" }) {
  const normalizedBalance = toPositiveInteger(balance);
  const normalizedPrice = toPositiveInteger(price);
  const normalizedShortage = toPositiveInteger(shortage);

  if (normalizedBalance <= 0) {
    return `Saldo kamu kosong. Tidak bisa order layanan ini. Harga layanan ${formatCurrency(normalizedPrice, locale)}. Kurang ${formatCurrency(normalizedShortage, locale)}.`;
  }

  return `Saldo kamu tidak cukup untuk order layanan ini. Saldo ${formatCurrency(normalizedBalance, locale)}, harga layanan ${formatCurrency(normalizedPrice, locale)}, kurang ${formatCurrency(normalizedShortage, locale)}.`;
}

function getInitials(name) {
  return String(name || "AR")
    .split(" ")
    .filter(Boolean)
    .slice(0, 2)
    .map((part) => part[0]?.toUpperCase() || "")
    .join("");
}

function BatteryIndicator() {
  const [battery, setBattery] = useState({ level: 100, charging: false, supported: true });

  useEffect(() => {
    if (typeof navigator === "undefined" || !navigator.getBattery) {
      setBattery((prev) => ({ ...prev, supported: false }));
      return;
    }

    let batteryManager;

    const updateBattery = () => {
      setBattery({
        level: Math.round(batteryManager.level * 100),
        charging: batteryManager.charging,
        supported: true
      });
    };

    navigator.getBattery().then((bm) => {
      batteryManager = bm;
      updateBattery();
      batteryManager.addEventListener("levelchange", updateBattery);
      batteryManager.addEventListener("chargingchange", updateBattery);
    }).catch(() => {
      setBattery((prev) => ({ ...prev, supported: false }));
    });

    return () => {
      if (batteryManager) {
        batteryManager.removeEventListener("levelchange", updateBattery);
        batteryManager.removeEventListener("chargingchange", updateBattery);
      }
    };
  }, []);

  if (!battery.supported) return null;

  const getIcon = () => {
    if (battery.charging) return "bi-battery-charging";
    if (battery.level > 90) return "bi-battery-full";
    if (battery.level > 60) return "bi-battery-half";
    if (battery.level > 20) return "bi-battery";
    return "bi-battery-low";
  };

  const getLevelColor = () => {
    if (battery.charging) return "text-success";
    if (battery.level > 20) return "";
    return "text-danger animate__animated animate__flash animate__infinite animate__slow";
  };

  return (
    <div className="kv-battery-indicator d-flex align-items-center gap-2" title={battery.charging ? "Sedang diisi daya" : "Sisa baterai"}>
      <div className="kv-battery-visual-container">
        <div className="kv-battery-visual-cap" />
        <div className="kv-battery-visual-body">
          <div 
            className={`kv-battery-visual-fill ${battery.level <= 20 && !battery.charging ? 'is-low' : ''} ${battery.charging ? 'is-charging' : ''}`}
            style={{ 
              width: `${battery.level}%`,
              backgroundColor: battery.charging ? '#22c55e' : (battery.level > 20 ? '#10b981' : '#ef4444')
            }}
          />
        </div>
      </div>
      <span className="kv-battery-text">{battery.level}%</span>
    </div>
  );
}

function humanizeProvider(provider, anyLabel = "Any Operator") {
  const rawName =
    provider && typeof provider === "object"
      ? String(provider?.name || provider?.operatorName || provider?.operatorId || provider?.id || "").trim()
      : String(provider || "").trim();
  const value = rawName.toLowerCase();

  if (!value) {
    return "-";
  }

  if (value === "any") {
    return anyLabel;
  }

  return value
    .split(/[-_\s]+/)
    .filter(Boolean)
    .map((part) => part[0].toUpperCase() + part.slice(1))
    .join(" ");
}

function normalizeSearch(value) {
  return String(value || "")
    .toLowerCase()
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "")
    .trim();
}

function getRemoteImageUrl(value) {
  const url = String(value || "").trim();
  if (!url) {
    return "";
  }

  if (url.startsWith("/") || /^https?:\/\//i.test(url)) {
    return url;
  }

  return "";
}

function getProviderMeta(provider, anyLabel = "Any Operator") {
  if (!provider || typeof provider !== "object") {
    return "";
  }

  const telegramIdMasked = String(provider?.telegramIdMasked || "").trim();
  const numberMasked = String(provider?.numberMasked || provider?.phoneNumberMasked || "").trim();
  if (telegramIdMasked || numberMasked) {
    const parts = [];
    if (numberMasked) {
      parts.push(`Nomor: ${numberMasked}`);
    }
    if (telegramIdMasked && !normalizeSearch(provider?.name).includes(normalizeSearch(telegramIdMasked))) {
      parts.unshift(`ID Telegram: ${telegramIdMasked}`);
    }
    if (provider?.telegramIdDigits) {
      parts.push(`${provider.telegramIdDigits} digit`);
    }
    return parts.join(" | ");
  }

  const operatorId = String(provider?.operatorId || provider?.id || "").trim();
  const displayName = humanizeProvider(provider, anyLabel);
  if (!operatorId || normalizeSearch(operatorId) === normalizeSearch(displayName)) {
    return "";
  }

  return `ID: ${operatorId}`;
}

function statusLabel(status, copy) {
  const normalized = String(status || "").toLowerCase();
  if (normalized === "received") {
    return copy.dashboard_otpReceived || "OTP masuk";
  }
  if (normalized === "completed") {
    return copy.dashboard_finished || "Selesai";
  }
  if (normalized === "cancelled" || normalized === "canceled") {
    return copy.dashboard_cancelled || "Dibatalkan";
  }
  if (normalized === "failed") {
    return copy.dashboard_failed || "Gagal";
  }
  return copy.dashboard_waitingOtp || "Menunggu OTP";
}

function statusClass(status) {
  const normalized = String(status || "").toLowerCase();
  if (normalized === "received" || normalized === "completed") {
    return "kv-badge kv-badge-success";
  }
  if (normalized === "failed" || normalized === "cancelled" || normalized === "canceled") {
    return "kv-badge kv-badge-danger";
  }
  return "kv-badge kv-badge-warning";
}

function getServerFlowLabel(server) {
  const key = String(server?.key || "").toLowerCase();
  if (!server?.isActive) {
    return "Sedang dinonaktifkan";
  }

  if (key === "ruangotp" || key === "rumahotp") {
    return "Aplikasi -> Negara -> Operator";
  }

  if (key === "noktel") {
    return "Aplikasi -> Negara -> ID Telegram";
  }

  if (key === "otpcepat" || key === "jasaotp" || key === "jasaotpv1") {
    return "Negara -> Operator -> Aplikasi";
  }

  if (key === "oceansim") {
    return "Negara -> Aplikasi";
  }

  if (key === "otpinstan") {
    return "Negara -> Aplikasi -> Operator";
  }

  return "Server aktif";
}



function DashboardPageContent() {
  const pathname = usePathname();
  const router = useRouter();
  const searchParams = useSearchParams();
  const siteSettings = useSiteSettings();
  const maintenanceStatus = useMaintenanceStatus();
  const copy = getUiCopy(siteSettings.language);
  const locale = getLocale(siteSettings.language);
  const anyOperatorLabel = copy.dashboard_anyOperator || "Any Operator";
  const serverOptions = useMemo(() => getNokosServerOptions(siteSettings), [siteSettings]);
  const [services, setServices] = useState([]);

  // JSON-LD Schema injection for SEO
  const dashboardBreadcrumbSchema = useMemo(
    () => generateBreadcrumbSchema([
      { name: "Home", url: "/" },
      { name: "Dashboard", url: "/dashboard" }
    ]),
    []
  );

  // Generate service schemas for all loaded services
  const servicesSchemas = useMemo(() => {
    const schemas = {};
    services.forEach((service, index) => {
      schemas[`service-${index}`] = generateServiceSchema({
        name: service.serviceName,
        description: `${service.serviceName} - Service ID: ${service.serviceId}`,
        image: service.image,
        priceRange: service.price ? `IDR ${service.price}` : "Contact for price",
        category: service.category || "Virtual Number Service"
      });
    });
    return schemas;
  }, [services]);

  // Combine all schemas
  const allSchemas = useMemo(
    () => ({ ...dashboardBreadcrumbSchema, ...servicesSchemas }),
    [dashboardBreadcrumbSchema, servicesSchemas]
  );

  useJsonLdSchemas(allSchemas);

  const [loading, setLoading] = useState(true);
  const [loadingCountries, setLoadingCountries] = useState(false);
  const [loadingProviders, setLoadingProviders] = useState(false);
  const [loadingServices, setLoadingServices] = useState(false);
  const [submittingOrder, setSubmittingOrder] = useState(false);
  const [uploadingAvatar, setUploadingAvatar] = useState(false);
  const [user, setUser] = useState(null);
  const [countries, setCountries] = useState([]);
  const [providers, setProviders] = useState([]);
  const [selectedServerId, setSelectedServerId] = useState("");
  const [serverLocked, setServerLocked] = useState(false);
  const [selectedCountryId, setSelectedCountryId] = useState("");
  const [countryListLocked, setCountryListLocked] = useState(false);
  const [selectedProviderId, setSelectedProviderId] = useState("");
  const [selectedProvider, setSelectedProvider] = useState("");
  const [providerLocked, setProviderLocked] = useState(false);
  const [selectedServiceId, setSelectedServiceId] = useState("");
  const [serviceLocked, setServiceLocked] = useState(false);
  const [pricelistLocked, setPricelistLocked] = useState(false);
  const [countrySearch, setCountrySearch] = useState("");
  const [providerSearch, setProviderSearch] = useState("");
  const [serviceSearch, setServiceSearch] = useState("");
  const [now, setNow] = useState(null);
  const [countryStats, setCountryStats] = useState({});
  const [promoCode, setPromoCode] = useState("");
  const [checkingPromo, setCheckingPromo] = useState(false);
  const [promoApplied, setPromoApplied] = useState(null);
  const [mounted, setMounted] = useState(false);
  const avatarInputRef = useRef(null);
  const serviceStepRef = useRef(null);
  const countryStepRef = useRef(null);
  const providerStepRef = useRef(null);

  const deferredCountrySearch = useDeferredValue(countrySearch);
  const deferredProviderSearch = useDeferredValue(providerSearch);
  const deferredServiceSearch = useDeferredValue(serviceSearch);

  const selectedServer = useMemo(
    () => serverOptions.find((item) => String(item.id) === String(selectedServerId)) || null,
    [selectedServerId, serverOptions]
  );
  const inactiveServerOptions = useMemo(
    () => serverOptions.filter((item) => !item.isActive),
    [serverOptions]
  );
  const activeServerCount = useMemo(
    () => serverOptions.filter((item) => item.isActive).length,
    [serverOptions]
  );
  const isRuangOtpServer = selectedServer?.key === "ruangotp";
  const isRumahOtpServer = selectedServer?.key === "rumahotp";
  const isJasaOtpServer = selectedServer?.key === "jasaotp";
  const isJasaOtpV1Server = selectedServer?.key === "jasaotpv1";
  const isOceanMainServer = selectedServer?.key === "oceansim";
  const isOtpCepatServer = selectedServer?.key === "otpcepat";
  const isVirtusimServer = selectedServer?.key === "virtusim";
  const isNoktelServer = selectedServer?.key === "noktel";
  const isOtpinstanServer = selectedServer?.key === "otpinstan";

  const isServiceFirstServer = isRuangOtpServer || isRumahOtpServer || isVirtusimServer || isNoktelServer;
  const isCountryFirstServer = isJasaOtpServer || isJasaOtpV1Server || isOceanMainServer || isOtpCepatServer;
  const requiresProviderBeforeService = isOtpCepatServer || isJasaOtpServer || isJasaOtpV1Server;
  const isPricelistServer = isRuangOtpServer || isRumahOtpServer;
  const requiresProviderId = isRumahOtpServer || isRuangOtpServer;
  const shouldShowServiceCatalogMeta = isCountryFirstServer || isNoktelServer || isOtpinstanServer;
  const selectedService = useMemo(
    () => services.find((item) => item.serviceId === selectedServiceId) || null,
    [services, selectedServiceId]
  );
  const selectedCountry = useMemo(
    () => countries.find((item) => String(item.id) === String(selectedCountryId)) || null,
    [countries, selectedCountryId]
  );
  const selectedPricelist = useMemo(() => {
    if (!isPricelistServer) {
      return null;
    }

    const entries = Array.isArray(selectedCountry?.pricelist) ? selectedCountry.pricelist : [];
    if (!entries.length) {
      return null;
    }

    if (selectedProviderId) {
      return entries.find((item, index) => String(getPricelistOptionId(item, index)) === String(selectedProviderId)) || entries[0];
    }

    return entries[0];
  }, [isPricelistServer, selectedCountry?.pricelist, selectedProviderId]);
  const selectedProviderOption = useMemo(
    () => providers.find((item) => String(item?.operatorId || "") === String(selectedProvider)) || null,
    [providers, selectedProvider]
  );
  const activeBalance = useMemo(() => toPositiveInteger(user?.balance), [user?.balance]);
  const selectedServicePrice = useMemo(() => {
    if (isCountryFirstServer || isOtpinstanServer) {
      return toPositiveInteger(selectedService?.price);
    }

    if (isNoktelServer) {
      const accountPrice = toPositiveInteger(selectedProviderOption?.price);
      if (accountPrice) {
        return accountPrice;
      }
      const countryPrice = selectedCountry?.pricelist?.[0]?.price;
      return toPositiveInteger(countryPrice || selectedService?.price);
    }

    return toPositiveInteger(selectedPricelist?.price);
  }, [isCountryFirstServer, isNoktelServer, isOtpinstanServer, selectedCountry?.pricelist, selectedPricelist?.price, selectedProviderOption?.price, selectedService?.price]);

  const discountedPrice = useMemo(() => {
    if (!promoApplied || !selectedServicePrice) return selectedServicePrice;
    const discount = Math.floor((selectedServicePrice * (promoApplied.discountPercent || 0)) / 100);
    return Math.max(0, selectedServicePrice - discount);
  }, [promoApplied, selectedServicePrice]);

  const hasProviderCatalog = useMemo(
    () => (isPricelistServer ? Boolean(selectedPricelist) : true),
    [isPricelistServer, selectedPricelist]
  );
  const orderShortage = useMemo(
    () => Math.max(0, discountedPrice - activeBalance),
    [activeBalance, discountedPrice]
  );
  const isBalanceInsufficient = discountedPrice > 0 && orderShortage > 0;
  const balanceStepDescription = useMemo(() => {
    if (!selectedService) {
      return copy.dashboard_balanceNeedSelectService || "Pilih aplikasi dulu untuk melihat kebutuhan saldo.";
    }

    if (isBalanceInsufficient) {
      return `${copy.dashboard_balanceShortLabel || "Saldo kurang"} ${formatCurrency(orderShortage, locale)}.`;
    }

    return copy.dashboard_balanceEnough || "Saldo cukup, siap order.";
  }, [copy.dashboard_balanceEnough, copy.dashboard_balanceNeedSelectService, copy.dashboard_balanceShortLabel, isBalanceInsufficient, locale, orderShortage, selectedService]);

  const filteredCountries = useMemo(() => {
    if (countryListLocked && selectedCountry) {
      return [selectedCountry];
    }

    const keyword = normalizeSearch(deferredCountrySearch);
    if (!keyword) {
      return countries;
    }

    return countries.filter((country) => {
      return normalizeSearch(country.name).includes(keyword) || String(country.id).includes(keyword);
    });
  }, [countries, countryListLocked, deferredCountrySearch, selectedCountry]);

  const providerOptions = useMemo(() => providers, [providers]);

  const filteredProviders = useMemo(() => {
    const keyword = normalizeSearch(deferredProviderSearch);
    if (!keyword) {
      return providerOptions;
    }

    const nextProviders = providerOptions.filter((provider) => {
      return (
        normalizeSearch(provider?.name).includes(keyword) ||
        normalizeSearch(provider?.operatorId).includes(keyword) ||
        normalizeSearch(provider?.telegramIdMasked).includes(keyword) ||
        normalizeSearch(provider?.numberMasked || provider?.phoneNumberMasked).includes(keyword) ||
        normalizeSearch(humanizeProvider(provider, anyOperatorLabel)).includes(keyword)
      );
    });

    if (selectedProvider && !nextProviders.some((item) => String(item?.operatorId) === String(selectedProvider))) {
      const selectedEntry =
        providerOptions.find((item) => String(item?.operatorId) === String(selectedProvider)) || null;
      if (selectedEntry) {
        return [selectedEntry, ...nextProviders];
      }
    }

    return nextProviders;
  }, [anyOperatorLabel, deferredProviderSearch, providerOptions, selectedProvider]);

  const filteredServices = useMemo(() => {
    const keyword = normalizeSearch(deferredServiceSearch);
    if (!keyword) {
      return services;
    }

    return services.filter((service) => {
      return (
        normalizeSearch(service.serviceName).includes(keyword) ||
        normalizeSearch(service.serviceId).includes(keyword) ||
        normalizeSearch(service.category).includes(keyword)
      );
    });
  }, [deferredServiceSearch, services]);

  const canUseServiceStep =
    Boolean(selectedServerId) &&
    (!isCountryFirstServer || Boolean(selectedCountryId)) &&
    (!requiresProviderBeforeService || Boolean(selectedProvider));
  const canUseCountryStep = Boolean(selectedServerId) && (!isServiceFirstServer || Boolean(selectedServiceId));
  const canUseProviderStep = Boolean(selectedCountryId) && (!isOtpinstanServer || Boolean(selectedServiceId));

  const isServerSelected = !!selectedServerId;
  const isServiceSelected = !!selectedServiceId;
  const isCountrySelected = !!selectedCountryId;
  const isOperatorSelected = !!selectedProvider;

  const showServiceStep = isServiceFirstServer
    ? isServerSelected
    : requiresProviderBeforeService
      ? isOperatorSelected
      : isCountrySelected;
  const showCountryStep = isServiceFirstServer ? isServiceSelected : isServerSelected;
  const showOperatorStep = isCountrySelected && (requiresProviderBeforeService ? true : isCountryFirstServer ? isServiceSelected : isOtpinstanServer ? isServiceSelected : (isPricelistServer ? pricelistLocked : true));
  const showOrderSummary = isCountrySelected && isOperatorSelected && isServiceSelected;
  const operatorLabel = isNoktelServer ? "ID Telegram" : (copy.dashboard_operator || "Operator");
  const operatorStepTitle = isNoktelServer ? "Pilih ID Telegram" : (copy.dashboard_stepOperatorTitle || "Pilih Operator");
  const operatorStepDescription = isNoktelServer
    ? "Pilih akun berdasarkan ID Telegram. Nomor ditampilkan tersensor."
    : (copy.dashboard_stepOperatorDesc || "Pilih operator sesuai kebutuhan aplikasi kamu.");
  const serviceStepIndex = isServiceFirstServer ? 2 : requiresProviderBeforeService ? 4 : 3;
  const operatorStepIndex = requiresProviderBeforeService ? 3 : (isPricelistServer ? 5 : 4);
  const orderStepIndex = isPricelistServer ? 6 : 5;

  const loadDashboard = useCallback(async () => {
    setLoading(true);

    try {
      const meResponse = await fetch("/api/auth/me", { cache: "no-store" });

      if (meResponse.status === 401) {
        router.replace("/401", { scroll: false });
        return;
      }

      const meData = (await parseJsonResponse(meResponse)) || {};
      if (!meResponse.ok) {
        await showErrorAlert("Gagal memuat akun", meData.message || "Gagal memuat akun.");
        return;
      }

      const userData = meData.user || null;
      setUser(userData);

      // Check if user is suspended
      if (userData && String(userData.status || "").toLowerCase() === "suspended") {
        const reason = userData.suspensionReason || "Akun Anda telah disuspend oleh admin.";
        await showErrorAlert(
          "Akun Disuspend",
          `${reason}\n\nHubungi dukungan pelanggan untuk informasi lebih lanjut.`
        );
        // Optionally redirect to login
        setTimeout(() => router.replace("/401", { scroll: false }), 2000);
      }
    } catch {
      await showErrorAlert("Terjadi kesalahan", "Terjadi kesalahan saat memuat dashboard.");
    } finally {
      setLoading(false);
    }
  }, [router]);

  const loadServices = useCallback(async () => {
    if (!selectedServerId) {
      setServices([]);
      setSelectedServiceId("");
      setServiceLocked(false);
      return;
    }

    if (isCountryFirstServer && !selectedCountryId) {
      setServices([]);
      setSelectedServiceId("");
      setServiceLocked(false);
      return;
    }

    if (requiresProviderBeforeService && !selectedProvider) {
      setServices([]);
      setSelectedServiceId("");
      setServiceLocked(false);
      return;
    }

    setLoadingServices(true);
    try {
      const query = new URLSearchParams({
        serverId: String(selectedServerId)
      });
      if (isCountryFirstServer) {
        query.set("countryId", String(selectedCountryId));
      }

      const response = await fetch(`/api/nokos/services?${query.toString()}`, {
        cache: "no-store"
      });
      const data = (await parseJsonResponse(response)) || {};

      if (!response.ok) {
        if (response.status === 401) {
          router.replace("/401", { scroll: false });
          return;
        }
        await showErrorAlert(
          "Gagal memuat layanan",
          formatApiErrorMessage(data, "Gagal memuat daftar layanan.")
        );
        setServices([]);
        setSelectedServiceId("");
        setServiceLocked(false);
        return;
      }

      const nextServices = Array.isArray(data.services) ? data.services : [];
      setServices(nextServices);
      setSelectedServiceId((current) => {
        if (current && nextServices.some((item) => item.serviceId === current)) {
          return current;
        }

        setServiceLocked(false);
        return "";
      });
    } catch {
      await showErrorAlert("Terjadi kesalahan", "Terjadi kesalahan saat memuat daftar layanan.");
      setServices([]);
      setSelectedServiceId("");
      setServiceLocked(false);
    } finally {
      setLoadingServices(false);
    }
  }, [isCountryFirstServer, requiresProviderBeforeService, router, selectedCountryId, selectedProvider, selectedServerId]);

  const loadCountryStats = useCallback(async () => {
    try {
      const response = await fetch("/api/purchases/ratings", { cache: "no-store" });
      const data = await response.json();
      if (response.ok) {
        setCountryStats(data.ratings || {});
      }
    } catch {
      // Silent error
    }
  }, []);

  useEffect(() => {
    loadDashboard();
    loadCountryStats();
  }, [loadDashboard, loadCountryStats]);

  useEffect(() => {
    loadServices();
  }, [loadServices]);

  useEffect(() => {
    setNow(new Date());
    setMounted(true);
    const timer = window.setInterval(() => {
      setNow(new Date());
    }, 1000);

    return () => window.clearInterval(timer);
  }, []);

  useEffect(() => {
    if (!services.length) {
      return;
    }

    const queryServiceId = String(searchParams.get("serviceId") || "").trim();
    if (queryServiceId && services.some((item) => item.serviceId === queryServiceId)) {
      setSelectedServiceId(queryServiceId);
      setServiceLocked(true);
      return;
    }

    setSelectedServiceId((current) => {
      if (current && services.some((item) => item.serviceId === current)) {
        return current;
      }

      return "";
    });
  }, [services, searchParams]);

  useEffect(() => {
    if (!selectedServerId) {
      return;
    }

    const selectedEntry = serverOptions.find((item) => String(item.id) === String(selectedServerId)) || null;
    if (selectedEntry?.isActive) {
      return;
    }

    setSelectedServerId("");
    setServerLocked(false);
    setServices([]);
    setSelectedServiceId("");
    setServiceLocked(false);
    setServiceSearch("");
    setCountries([]);
    setSelectedCountryId("");
    setCountryListLocked(false);
    setCountrySearch("");
    setSelectedProviderId("");
    setProviders([]);
    setSelectedProvider("");
    setProviderLocked(false);
    setProviderSearch("");
    setPricelistLocked(false);
  }, [selectedServerId, serverOptions]);

  useEffect(() => {
    const queryCountryId = String(searchParams.get("countryId") || "").trim();
    if (!countries.length) {
      setSelectedCountryId("");
      setCountryListLocked(false);
      return;
    }

    if (queryCountryId && countries.some((item) => String(item.id) === queryCountryId)) {
      setSelectedCountryId(queryCountryId);
      setCountryListLocked(true);
      return;
    }

    setSelectedCountryId((current) => {
      if (current && countries.some((item) => String(item.id) === String(current))) {
        return current;
      }
      return "";
    });
  }, [countries, searchParams]);

  useEffect(() => {
    if (!selectedCountry) {
      setSelectedProviderId("");
      return;
    }

    if (!requiresProviderId) {
      setSelectedProviderId("");
      return;
    }

    const entries = Array.isArray(selectedCountry.pricelist) ? selectedCountry.pricelist : [];
    const defaultProviderId = entries.length ? String(getPricelistOptionId(entries[0], 0)) : "";
    setSelectedProviderId((current) => {
      if (current && entries.some((item, index) => String(getPricelistOptionId(item, index)) === String(current))) {
        return current;
      }

      return defaultProviderId;
    });
  }, [requiresProviderId, selectedCountry]);

  useEffect(() => {
    let mounted = true;

    async function loadCountries() {
      if (!selectedServerId || (isServiceFirstServer && !selectedServiceId)) {
        setCountries([]);
        setSelectedCountryId("");
        setCountryListLocked(false);
        setSelectedProviderId("");
        setProviders([]);
        setSelectedProvider("");
        setProviderLocked(false);
        setProviderSearch("");
        return;
      }

      setLoadingCountries(true);
      try {
        const query = new URLSearchParams({
          serverId: String(selectedServerId)
        });
        if (isServiceFirstServer) {
          query.set("serviceId", String(selectedServiceId));
        }
        const response = await fetch(`/api/nokos/countries?${query.toString()}`, { cache: "no-store" });
        const data = (await parseJsonResponse(response)) || {};

        if (!mounted) {
          return;
        }

        if (!response.ok) {
          if (response.status === 401) {
            router.replace("/401", { scroll: false });
            return;
          }

          setCountries([]);
          setSelectedCountryId("");
          await showErrorAlert("Gagal memuat negara", formatApiErrorMessage(data, "Gagal memuat daftar negara."));
          return;
        }

        const nextCountries = normalizeCountryPayload(data);
        setCountries(nextCountries);
        setSelectedCountryId((current) => {
          const valid = current && nextCountries.some((item) => String(item.id) === String(current));
          if (!valid) {
            setCountryListLocked(false);
          }

          return valid ? current : "";
        });
      } catch {
        if (mounted) {
          setCountries([]);
          setSelectedCountryId("");
          await showErrorAlert("Terjadi kesalahan", "Terjadi kesalahan saat memuat daftar negara.");
        }
      } finally {
        if (mounted) {
          setLoadingCountries(false);
        }
      }
    }

    loadCountries();
    return () => {
      mounted = false;
    };
  }, [isServiceFirstServer, router, selectedServerId, selectedServiceId]);

  useEffect(() => {
    let mounted = true;

    async function loadProviders() {
      const needsProviderId = requiresProviderId;
      // For otpinstan, operators require both country and service to be selected
      if (!selectedServerId || !selectedCountry || (needsProviderId && !selectedProviderId)) {
        setProviders([]);
        setSelectedProvider("");
        setProviderLocked(false);
        setProviderSearch("");
        return;
      }

      // otpinstan requires service to be selected before fetching operators
      if (isOtpinstanServer && !selectedServiceId) {
        setProviders([]);
        setSelectedProvider("");
        setProviderLocked(false);
        setProviderSearch("");
        return;
      }

      setLoadingProviders(true);
      try {
        const query = new URLSearchParams({
          serverId: String(selectedServerId)
        });
        if (needsProviderId) {
          query.set("country", String(selectedCountry.name));
          query.set("providerId", String(selectedProviderId));
        } else {
          query.set("countryId", String(selectedCountry.id));
        }
        // otpinstan needs service type to fetch correct operators
        if (isOtpinstanServer && selectedServiceId) {
          // serviceId format is "countryId:serviceType" e.g. "6:wa"
          const serviceTypeParts = String(selectedServiceId).split(":");
          const serviceType = serviceTypeParts.length > 1 ? serviceTypeParts[1] : selectedServiceId;
          query.set("service", serviceType);
        }
        const response = await fetch(`/api/nokos/providers?${query.toString()}`, { cache: "no-store" });
        const data = (await parseJsonResponse(response)) || {};

        if (!mounted) {
          return;
        }

        if (!response.ok) {
          if (response.status === 401) {
            router.replace("/401", { scroll: false });
            return;
          }

          // For otpinstan, gracefully fall back to "any" operator on non-auth errors
          if (isOtpinstanServer) {
            setProviders([
              { operatorId: "any", providerId: "", name: "any", price: 0, count: 0 }
            ]);
            setSelectedProvider("");
            return;
          }

          setProviders([]);
          setSelectedProvider("");
          await showErrorAlert("Gagal memuat operator", formatApiErrorMessage(data, "Gagal memuat operator."));
          return;
        }

        const nextProviders = Array.isArray(data.providers)
          ? data.providers
              .map((item) => {
                const operatorId = String(item?.operatorId ?? item?.id ?? item?.name ?? "").trim();
                const name = String(item?.name ?? item?.operatorName ?? item?.operatorId ?? item?.id ?? "").trim();

                return {
                  ...item,
                  operatorId,
                  name: name || operatorId,
                  image: String(item?.image || "").trim()
                };
              })
              .filter((item) => item.operatorId)
          : [];

        // For otpinstan, ensure "any" operator is always present
        const finalProviders = (() => {
          if (!isOtpinstanServer) return nextProviders;
          const hasAny = nextProviders.some((p) => p.operatorId === "any");
          if (hasAny) return nextProviders;
          return [{ operatorId: "any", providerId: "", name: "any", price: 0, count: 0 }, ...nextProviders];
        })();

        setProviders(finalProviders);
        setSelectedProvider((current) => {
          if (current && finalProviders.some((item) => String(item.operatorId) === String(current))) {
            return current;
          }

          setProviderLocked(false);
          return "";
        });
      } catch {
        if (mounted) {
          setProviders([]);
          setSelectedProvider("");
          await showErrorAlert("Terjadi kesalahan", "Terjadi kesalahan saat memuat operator.");
        }
      } finally {
        if (mounted) {
          setLoadingProviders(false);
        }
      }
    }

    loadProviders();
    return () => {
      mounted = false;
    };
  }, [isOtpinstanServer, requiresProviderId, router, selectedCountry, selectedProviderId, selectedServiceId, selectedServerId]);

  async function handleLogout() {
    const confirm = await showConfirmAlert({
      title: "Keluar dari akun?",
      text: "Kamu harus login lagi untuk melanjutkan.",
      confirmButtonText: "Ya, Keluar",
      cancelButtonText: "Batal"
    });
    if (!confirm?.isConfirmed) {
      return;
    }

    try {
      const response = await fetch("/api/auth/logout", {
        method: "POST"
      });
      const data = await parseJsonResponse(response);

      if (!response.ok) {
        await showErrorAlert("Logout gagal", formatApiErrorMessage(data, "Tidak bisa keluar akun saat ini."));
        return;
      }

      await showSuccessAlert("Logout berhasil", data?.message || "Kamu sudah keluar dari akun.");
      window.dispatchEvent(new CustomEvent("auth-changed", { detail: { authState: "logged-out" } }));
      router.push("/login", { scroll: false });
      router.refresh();
    } catch {
      await showErrorAlert("Logout gagal", "Terjadi kesalahan saat logout.");
    }
  }

  function updateServer(serverId) {
    const nextServerId = String(serverId || "").trim();
    if (!nextServerId) {
      return;
    }

    const selectedEntry = serverOptions.find((item) => String(item.id) === nextServerId) || null;
    if (!selectedEntry?.isActive) {
      return;
    }

    const isSameServer = String(selectedServerId) === nextServerId;
    setSelectedServerId(nextServerId);
    setServerLocked(true);

    if (isSameServer) {
      return;
    }

    setSelectedServiceId("");
    setServiceLocked(false);
    setServiceSearch("");
    setCountries([]);
    setSelectedCountryId("");
    setCountryListLocked(false);
    setCountrySearch("");
    setSelectedProviderId("");
    setProviders([]);
    setSelectedProvider("");
    setProviderLocked(false);
    setProviderSearch("");

    const params = new URLSearchParams(searchParams.toString());
    params.delete("countryId");
    setPromoCode("");
    setPromoApplied(null);
    const query = params.toString();
    router.replace(query ? `${pathname}?${query}` : pathname, { scroll: false });
  }

  function unlockServer() {
    setServerLocked(false);
    setSelectedServerId("");
    setServices([]);
    setSelectedServiceId("");
    setServiceLocked(false);
    setServiceSearch("");
    setCountries([]);
    setSelectedCountryId("");
    setCountryListLocked(false);
    setCountrySearch("");
    setSelectedProviderId("");
    setProviders([]);
    setSelectedProvider("");
    setProviderLocked(false);
    setProviderSearch("");
    setPricelistLocked(false);

    const params = new URLSearchParams(searchParams.toString());
    params.delete("countryId");
    setPromoCode("");
    setPromoApplied(null);
    const query = params.toString();
    router.replace(query ? `${pathname}?${query}` : pathname, { scroll: false });
  }

  function updateCountry(countryId) {
    const nextCountry = countries.find((item) => String(item.id) === String(countryId)) || null;
    const defaultProviderId =
      requiresProviderId && nextCountry?.pricelist?.length
        ? String(getPricelistOptionId(nextCountry.pricelist[0], 0))
        : "";

    setSelectedCountryId(String(countryId));
    setCountryListLocked(true);
    setSelectedProviderId(defaultProviderId);
    setSelectedProvider("");
    setProviderLocked(false);
    setProviderSearch("");
    setPromoCode("");
    setPromoApplied(null);

    if (isCountryFirstServer) {
      setSelectedServiceId("");
      setServiceLocked(false);
      setServiceSearch("");
    }

    const params = new URLSearchParams(searchParams.toString());
    params.set("countryId", String(countryId));
    router.replace(`${pathname}?${params.toString()}`, { scroll: false });
  }

  function unlockCountryList() {
    setCountryListLocked(false);
    setPricelistLocked(false);
    setProviderLocked(false);
    setSelectedProvider("");

    if (requiresProviderBeforeService) {
      setServices([]);
      setSelectedServiceId("");
      setServiceLocked(false);
      setServiceSearch("");
    }
    setPromoCode("");
    setPromoApplied(null);
  }

  function updateProvider(provider) {
    const nextProvider = String(provider || "").trim();
    setSelectedProvider(nextProvider);
    setProviderLocked(Boolean(nextProvider));

    if (requiresProviderBeforeService) {
      setSelectedServiceId("");
      setServiceLocked(false);
      setServiceSearch("");
    }
  }

  function unlockProvider() {
    setProviderLocked(false);
    setSelectedProvider("");
  }

  function updatePricelist(providerId) {
    setSelectedProviderId(String(providerId));
    setPricelistLocked(true);
    setProviderLocked(false);
    setSelectedProvider("");
  }

  function unlockPricelist() {
    setPricelistLocked(false);
    setProviderLocked(false);
    setSelectedProvider("");
  }

  function updateService(serviceId) {
    if (!selectedServerId) {
      return;
    }

    if (isCountryFirstServer && !selectedCountryId) {
      return;
    }

    setSelectedServiceId(serviceId);
    setServiceLocked(true);

    if (!requiresProviderBeforeService) {
      setProviders([]);
      setSelectedProvider("");
      setProviderLocked(false);
      setProviderSearch("");
    }

    if (isCountryFirstServer) {
      return;
    }

    setCountryListLocked(false);
    setCountrySearch("");
    setSelectedCountryId("");
    setSelectedProviderId("");

    const params = new URLSearchParams(searchParams.toString());
    params.delete("countryId");
    setPromoCode("");
    setPromoApplied(null);
    const query = params.toString();
    router.replace(query ? `${pathname}?${query}` : pathname, { scroll: false });
  }

  function unlockService() {
    setSelectedServiceId("");
    setServiceLocked(false);
    setServiceSearch("");
    setPricelistLocked(false);
    setProviderLocked(false);
    setSelectedProvider("");

    if (isCountryFirstServer) {
      return;
    }

    setCountries([]);
    setSelectedCountryId("");
    setCountryListLocked(false);
    setSelectedProviderId("");
    setProviders([]);
    setPromoCode("");
    setPromoApplied(null);
  }

  function resetAvatarInput() {
    if (avatarInputRef.current) {
      avatarInputRef.current.value = "";
    }
  }

  async function uploadProfileAvatar(file) {
    return new Promise((resolve) => {
      setUploadingAvatar(true);
      showUploadProgressAlert(copy.upload_photo || "Upload Foto Profil", copy.upload_uploading || "Sedang mengunggah foto profil...");
      updateUploadProgressAlert(0);

      const xhr = new XMLHttpRequest();
      xhr.open("POST", "/api/profile/avatar");
      xhr.responseType = "json";

      xhr.upload.onprogress = (event) => {
        if (!event.lengthComputable) {
          return;
        }

        const percent = Math.floor((event.loaded / event.total) * 100);
        updateUploadProgressAlert(percent);
      };

      xhr.onload = async () => {
        updateUploadProgressAlert(100);
        const data = xhr.response && typeof xhr.response === "object" ? xhr.response : null;
        closeAlert();

        if (xhr.status === 401) {
          router.replace("/401", { scroll: false });
          setUploadingAvatar(false);
          resolve();
          return;
        }

        if (xhr.status === 403) {
          router.replace("/403", { scroll: false });
          setUploadingAvatar(false);
          resolve();
          return;
        }

        if (xhr.status < 200 || xhr.status >= 300) {
          await showErrorAlert(copy.upload_error || "Upload gagal", formatApiErrorMessage(data, copy.upload_error || "Gagal upload foto profil."));
          setUploadingAvatar(false);
          resolve();
          return;
        }

        setUser((prev) => (prev ? { ...prev, ...data?.user } : prev));
        window.dispatchEvent(new Event("auth-changed"));
        await showSuccessAlert(copy.upload_success || "Foto profil diperbarui", data?.message || copy.upload_success || "Foto profil berhasil diperbarui.");
        setUploadingAvatar(false);
        resolve();
      };

      xhr.onerror = async () => {
        closeAlert();
        await showErrorAlert(copy.upload_error || "Upload gagal", "Terjadi kesalahan saat upload foto profil.");
        setUploadingAvatar(false);
        resolve();
      };

      const formData = new FormData();
      formData.append("avatar", file);
      xhr.send(formData);
    });
  }

  async function handleAvatarFileChange(event) {
    const file = event.target.files?.[0];
    if (!file) {
      return;
    }

    const confirm = await showConfirmAlert({
      title: "Ganti Foto Profil?",
      text: `Upload foto ${file.name} (${Math.max(1, Math.round(file.size / 1024))} KB).`,
      confirmButtonText: "Upload Foto",
      cancelButtonText: "Batal"
    });

    if (!confirm?.isConfirmed) {
      resetAvatarInput();
      return;
    }

    await uploadProfileAvatar(file);
    resetAvatarInput();
  }

  async function checkPromoCode() {
    const code = String(promoCode || "").trim().toUpperCase();
    if (!code) {
      await showErrorAlert("Kode promo kosong", "Masukkan kode promo terlebih dahulu.");
      return;
    }

    if (promoApplied) {
      setPromoApplied(null);
      setPromoCode("");
      return;
    }

    setCheckingPromo(true);
    try {
      const response = await fetch("/api/promo/validate", {
        method: "POST",
        headers: {
          "Content-Type": "application/json"
        },
        body: JSON.stringify({ code })
      });
      const data = await parseJsonResponse(response);

      if (!response.ok) {
        await showErrorAlert("Promo Gagal", formatApiErrorMessage(data, "Kode promo tidak valid atau sudah tidak berlaku."));
        return;
      }

      setPromoApplied(data.promo);
      await showSuccessAlert("Promo Berhasil", `Diskon ${data.promo.discountPercent}% berhasil diterapkan!`);
    } catch {
      await showErrorAlert("Error", "Gagal memverifikasi kode promo.");
    } finally {
      setCheckingPromo(false);
    }
  }

  async function createOrder() {
    if (!selectedServerId) {
      await showErrorAlert("Server belum dipilih", "Pilih server dulu sebelum memilih layanan.");
      return;
    }

    if (!selectedServiceId) {
      await showErrorAlert("Layanan belum dipilih", "Pilih layanan dulu sebelum memilih negara.");
      return;
    }

    if (!selectedCountryId) {
      await showErrorAlert("Negara belum dipilih", "Pilih negara dulu sebelum order.");
      return;
    }

    if (requiresProviderId && !selectedProviderId) {
      await showErrorAlert("Provider belum tersedia", "Provider untuk negara ini belum tersedia.");
      return;
    }

    if (!selectedProvider) {
      await showErrorAlert(`${operatorLabel} belum dipilih`, `Pilih ${operatorLabel.toLowerCase()} dulu sebelum order.`);
      return;
    }

    if (isBalanceInsufficient) {
      await showErrorAlert(
        activeBalance <= 0 ? "Saldo kosong" : "Saldo tidak cukup",
        buildInsufficientBalanceMessage({
          balance: activeBalance,
          price: discountedPrice,
          shortage: orderShortage,
          locale
        })
      );
      return;
    }

    const confirmLines = [
      `Server: ${selectedServer ? selectedServer.name : "-"}`,
      `Layanan: ${selectedService?.serviceName || "-"}`,
      `Negara: ${selectedCountry?.name || "-"}`
    ];
    if (requiresProviderId) {
      confirmLines.push(`Provider ID: ${selectedProviderId || "-"}`);
    }
    confirmLines.push(`${operatorLabel}: ${humanizeProvider(selectedProviderOption || selectedProvider, anyOperatorLabel)}`);
    if (isNoktelServer && selectedProviderOption?.numberMasked) {
      confirmLines.push(`Nomor: ${selectedProviderOption.numberMasked}`);
    }
    if (promoApplied) {
      confirmLines.push(`Promo: ${promoApplied.code} (-${promoApplied.discountPercent}%)`);
    }

    const confirm = await showConfirmAlert({
      title: "Konfirmasi Order Nomor",
      text: confirmLines.join(" | "),
      confirmButtonText: "Ya, Order",
      cancelButtonText: "Batal"
    });
    if (!confirm?.isConfirmed) {
      return;
    }

    setSubmittingOrder(true);

    try {
      const response = await fetch("/api/purchase", {
        method: "POST",
        headers: {
          "Content-Type": "application/json"
        },
        body: JSON.stringify({
          serverId: Number(selectedServerId),
          serviceId: selectedServiceId,
          countryNumberId: Number(selectedCountryId) || 0,
          providerId: Number(selectedProviderId) || 0,
          operatorId: selectedProvider,
          accountId: isNoktelServer ? selectedProvider : "",
          expectedPrice: selectedServicePrice,
          promoCode: promoApplied?.code || ""
        })
      });

      const data = (await parseJsonResponse(response)) || {};
      if (!response.ok) {
        if (response.status === 401) {
          router.replace("/401", { scroll: false });
          return;
        }
        if (data.code === "INSUFFICIENT_BALANCE") {
          await showErrorAlert(
            activeBalance <= 0 ? "Saldo kosong" : "Saldo tidak cukup",
            data.message ||
              buildInsufficientBalanceMessage({
                balance: data.balance,
                price: data.requiredBalance,
                shortage: data.shortage,
                locale
              })
          );
          return;
        }

        await showErrorAlert("Order gagal", formatApiErrorMessage(data, "Gagal membuat order nomor."));
        return;
      }

      setUser((prev) =>
        prev
          ? {
              ...prev,
              balance: Number(data.balance) || 0
            }
          : prev
      );
      await showSuccessAlert("Order berhasil", data.message || "Order nomor berhasil dibuat.");
      router.push("/orders", { scroll: false });
    } catch {
      await showErrorAlert("Terjadi kesalahan", "Terjadi kesalahan saat membuat order.");
    } finally {
      setSubmittingOrder(false);
    }
  }

  if (maintenanceStatus.enabled) {
    return (
      <StatusPage
        code="503"
        title="Website Sedang Maintenance"
        description={maintenanceStatus.message}
        primaryHref="/"
        primaryLabel="Coba Lagi"
        secondaryHref="/login"
        secondaryLabel="Masuk Admin"
      />
    );
  }

  return (
    <div className="kv-user-app kv-dashboard-page kv-has-bottom-nav">
      <header className="kv-header">
        <div className="kv-header-row">
          <div className="kv-user-row">
            <div className="kv-avatar kv-avatar-profile">
              {user?.avatarUrl ? (
                <>
                  { }
                  <img
                    src={user.avatarUrl}
                    alt={`Foto profil ${user?.name || "User"}`}
                    className="kv-avatar-image"
                    onError={(event) => {
                      event.currentTarget.onerror = null;
                      event.currentTarget.src = "/favicon.png";
                    }}
                  />
                </>
              ) : (
                getInitials(user?.name)
              )}
              <button
                type="button"
                className="kv-avatar-upload-btn"
                onClick={() => avatarInputRef.current?.click()}
                disabled={!user || uploadingAvatar}
                aria-label="Upload foto profil"
                title={uploadingAvatar ? "Sedang upload..." : "Ganti foto profil"}
              >
                <i className={`bi ${uploadingAvatar ? "bi-arrow-repeat" : "bi-camera-fill"}`} />
              </button>
              <input
                ref={avatarInputRef}
                type="file"
                accept="image/png,image/jpeg,image/webp,image/gif"
                className="d-none"
                onChange={handleAvatarFileChange}
              />
            </div>
            <div className="kv-greet">
              <span className="kv-time">{mounted && now ? formatHeaderTime(now, copy, locale) : (copy.dashboard_loadingDashboard || "Memuat dashboard...")}</span>
              <div className="d-flex align-items-center justify-content-between">
                <span className="kv-username">
                  {loading ? (
                    <SkeletonLoader width="120px" height="20px" borderRadius="4px" />
                  ) : (
                    user?.name || copy.dashboard_userFallback || "User"
                  )}
                </span>
                <BatteryIndicator />
              </div>
            </div>
          </div>
          <div className="kv-actions d-flex align-items-center gap-1">
            <Link href="/" className="kv-icon-btn" aria-label={copy.nav_home || "Beranda"} scroll={false}>
              <i className="bi bi-house-door-fill" />
            </Link>
            <Link href="/topup" className="kv-icon-btn" aria-label={copy.nav_deposit || "Deposit"} scroll={false}>
              <i className="bi bi-wallet2" />
            </Link>
            <Link href="/profile" className="kv-icon-btn" aria-label={copy.nav_profile || "Profil"} scroll={false}>
              <i className="bi bi-person-circle" />
            </Link>
            {user?.role === "admin" && (
              <Link href="/admin" className="kv-icon-btn" aria-label={copy.nav_admin || "Admin"} scroll={false}>
                <i className="bi bi-grid-1x2-fill" />
                <span className="kv-badge">A</span>
              </Link>
            )}
            <button type="button" className="kv-icon-btn kv-icon-btn-button" onClick={handleLogout} aria-label={copy.profile_logout || "Logout"}>
              <i className="bi bi-box-arrow-right" />
            </button>
          </div>
        </div>
        <div className="kv-ticker">
          <i className="bi bi-megaphone-fill" />
          <div className="kv-ticker-inner">
            <span className="kv-ticker-text">{copy.dashboard_ticker}</span>
          </div>
        </div>
      </header>

      <main>
        <div className="kv-balance-card">
          <div className="kv-balance-label">
            <i className="bi bi-wallet2" /> {copy.dashboard_balance || "Saldo Aktif"}
          </div>
          <div className="kv-balance-row">
          <div className="kv-balance-amount">{formatCurrency(user?.balance, locale)}</div>
          <Link 
            href={String(user?.status || "").toLowerCase() === "suspended" ? "#" : "/topup"} 
            className="kv-topup-btn"
            scroll={false}
            onClick={(e) => {
              if (String(user?.status || "").toLowerCase() === "suspended") {
                e.preventDefault();
                showErrorAlert("Akun Disuspend", "Akun Anda telah disuspend. Anda tidak bisa menambah saldo saat ini.");
              }
            }}
            style={{
              opacity: String(user?.status || "").toLowerCase() === "suspended" ? 0.5 : 1,
              cursor: String(user?.status || "").toLowerCase() === "suspended" ? "not-allowed" : "pointer"
            }}
          >
            <i className="bi bi-plus-circle-fill" />
            {copy.dashboard_topup || "Isi Saldo"}
          </Link>
        </div>
      </div>

      <section className="kv-section">
        <div className="kv-section-title kv-section-title-dashboard">
          <i className="bi bi-globe-central-south-asia" />
          <div className="kv-section-title-copy">
            <span>{(copy.dashboard_countryList || "LIST NEGARA").toUpperCase()}</span>
            <small>
              {loading
                ? copy.dashboard_loadingCountries || "Menyiapkan daftar negara..."
                : !selectedServer
                  ? "Pilih server dulu untuk memuat layanan dan negara."
                  : isServiceFirstServer && !selectedService
                    ? "Pilih layanan dulu untuk memuat negara."
                  : selectedCountry
                    ? `${copy.dashboard_country || "Negara"} aktif: ${selectedCountry.name}`
                    : `${filteredCountries.length} negara siap dipilih`}
            </small>
          </div>
        </div>

        <div className="kv-card kv-card-padded">
          <div className="kv-order-stepper" aria-label="Alur order nomor">
            <div className={`kv-order-step ${selectedServer ? "active" : ""}`}>
              <span>1</span>
              <small>Server</small>
            </div>
            {isServiceFirstServer ? (
              <>
                <div className={`kv-order-step ${selectedService ? "active" : ""} ${!selectedServer ? "is-hidden" : ""}`}>
                  <span>2</span>
                  <small>{copy.dashboard_serviceLabel || "Aplikasi"}</small>
                </div>
                <div className={`kv-order-step ${selectedCountry ? "active" : ""} ${!selectedService ? "is-hidden" : ""}`}>
                  <span>3</span>
                  <small>{copy.dashboard_country || "Negara"}</small>
                </div>
              </>
            ) : requiresProviderBeforeService ? (
              <>
                <div className={`kv-order-step ${selectedCountry ? "active" : ""} ${!selectedServer ? "is-hidden" : ""}`}>
                  <span>2</span>
                  <small>{copy.dashboard_country || "Negara"}</small>
                </div>
                <div className={`kv-order-step ${selectedProvider ? "active" : ""} ${!selectedCountry ? "is-hidden" : ""}`}>
                  <span>3</span>
                  <small>{operatorLabel}</small>
                </div>
                <div className={`kv-order-step ${selectedService ? "active" : ""} ${!selectedProvider ? "is-hidden" : ""}`}>
                  <span>4</span>
                  <small>{copy.dashboard_serviceLabel || "Aplikasi"}</small>
                </div>
              </>
            ) : (
              <>
                <div className={`kv-order-step ${selectedCountry ? "active" : ""} ${!selectedServer ? "is-hidden" : ""}`}>
                  <span>2</span>
                  <small>{copy.dashboard_country || "Negara"}</small>
                </div>
                <div className={`kv-order-step ${selectedService ? "active" : ""} ${!selectedCountry ? "is-hidden" : ""}`}>
                  <span>3</span>
                  <small>{copy.dashboard_serviceLabel || "Aplikasi"}</small>
                </div>
              </>
            )}
            {(isServiceFirstServer || !requiresProviderBeforeService) && (
              <div className={`kv-order-step ${selectedProvider ? "active" : ""} ${(!selectedCountry || (isCountryFirstServer && !selectedService) || (isPricelistServer && !pricelistLocked)) ? "is-hidden" : ""}`}>
                <span>{operatorStepIndex}</span>
                <small>{operatorLabel}</small>
              </div>
            )}
          </div>

          <div className="kv-order-checklist">
            <div className={`kv-order-checklist-item ${selectedServer ? "done" : ""}`}>
              <span className="kv-order-checklist-icon">
                <i className={`bi ${selectedServer ? "bi-check2" : "bi-1-circle"}`} />
              </span>
              <div className="kv-order-checklist-copy">
                <strong>Pilih Server</strong>
                          <small>Pilih server sebelum memilih layanan.</small>
              </div>
            </div>

            {isServiceFirstServer ? (
              <>
                {selectedServer && (
                  <div className={`kv-order-checklist-item ${selectedService ? "done" : ""}`}>
                    <span className="kv-order-checklist-icon">
                      <i className={`bi ${selectedService ? "bi-check2" : "bi-2-circle"}`} />
                    </span>
                    <div className="kv-order-checklist-copy">
                      <strong>{copy.dashboard_stepServiceTitle || "Pilih Aplikasi"}</strong>
                      <small>{copy.dashboard_stepServiceDesc || "Pilih aplikasi/layanan dulu untuk memuat negara dan harga."}</small>
                    </div>
                  </div>
                )}
                {selectedService && (
                  <div className={`kv-order-checklist-item ${selectedCountry ? "done" : ""}`}>
                    <span className="kv-order-checklist-icon">
                      <i className={`bi ${selectedCountry ? "bi-check2" : "bi-3-circle"}`} />
                    </span>
                    <div className="kv-order-checklist-copy">
                      <strong>{copy.dashboard_stepCountryTitle || "Pilih Negara"}</strong>
                      <small>{copy.dashboard_stepCountryDesc || "Pilih negara setelah layanan dipilih."}</small>
                    </div>
                  </div>
                )}
              </>
            ) : requiresProviderBeforeService ? (
              <>
                {selectedServer && (
                  <div className={`kv-order-checklist-item ${selectedCountry ? "done" : ""}`}>
                    <span className="kv-order-checklist-icon">
                      <i className={`bi ${selectedCountry ? "bi-check2" : "bi-2-circle"}`} />
                    </span>
                    <div className="kv-order-checklist-copy">
                      <strong>{copy.dashboard_stepCountryTitle || "Pilih Negara"}</strong>
                      <small>{copy.dashboard_stepCountryDesc || "Pilih negara setelah server dipilih."}</small>
                    </div>
                  </div>
                )}
                {selectedCountry && (
                  <div className={`kv-order-checklist-item ${selectedProvider ? "done" : ""}`}>
                    <span className="kv-order-checklist-icon">
                      <i className={`bi ${selectedProvider ? "bi-check2" : "bi-3-circle"}`} />
                    </span>
                    <div className="kv-order-checklist-copy">
                      <strong>{operatorStepTitle}</strong>
                      <small>{operatorStepDescription}</small>
                    </div>
                  </div>
                )}
                {selectedProvider && (
                  <div className={`kv-order-checklist-item ${selectedService ? "done" : ""}`}>
                    <span className="kv-order-checklist-icon">
                      <i className={`bi ${selectedService ? "bi-check2" : "bi-4-circle"}`} />
                    </span>
                    <div className="kv-order-checklist-copy">
                      <strong>{copy.dashboard_stepServiceTitle || "Pilih Aplikasi"}</strong>
                      <small>{copy.dashboard_stepServiceDesc || "Pilih aplikasi/layanan setelah operator dipilih."}</small>
                    </div>
                  </div>
                )}
              </>
            ) : (
              <>
                {selectedServer && (
                  <div className={`kv-order-checklist-item ${selectedCountry ? "done" : ""}`}>
                    <span className="kv-order-checklist-icon">
                      <i className={`bi ${selectedCountry ? "bi-check2" : "bi-2-circle"}`} />
                    </span>
                    <div className="kv-order-checklist-copy">
                      <strong>{copy.dashboard_stepCountryTitle || "Pilih Negara"}</strong>
                      <small>{copy.dashboard_stepCountryDesc || "Pilih negara setelah server dipilih."}</small>
                    </div>
                  </div>
                )}
                {selectedCountry && (
                  <div className={`kv-order-checklist-item ${selectedService ? "done" : ""}`}>
                    <span className="kv-order-checklist-icon">
                      <i className={`bi ${selectedService ? "bi-check2" : "bi-3-circle"}`} />
                    </span>
                    <div className="kv-order-checklist-copy">
                      <strong>{copy.dashboard_stepServiceTitle || "Pilih Aplikasi"}</strong>
                      <small>{copy.dashboard_stepServiceDesc || "Pilih aplikasi/layanan dulu untuk memuat harga dan provider."}</small>
                    </div>
                  </div>
                )}
              </>
            )}

            {isPricelistServer && selectedCountry && (
              <div className={`kv-order-checklist-item ${pricelistLocked ? "done" : ""}`}>
                <span className="kv-order-checklist-icon">
                  <i className={`bi ${pricelistLocked ? "bi-check2" : "bi-4-circle"}`} />
                </span>
                <div className="kv-order-checklist-copy">
                  <strong>Pilih Rate & Server</strong>
                  <small>Pilih salah satu rate/harga yang tersedia.</small>
                </div>
              </div>
            )}

            {(isServiceFirstServer || !requiresProviderBeforeService) && selectedCountry && (isCountryFirstServer ? selectedService : true) && (isPricelistServer ? pricelistLocked : true) && (
              <div className={`kv-order-checklist-item ${selectedProvider ? "done" : ""}`}>
                <span className="kv-order-checklist-icon">
                  <i className={`bi ${selectedProvider ? "bi-check2" : (isPricelistServer ? "bi-5-circle" : "bi-4-circle")}`} />
                </span>
                <div className="kv-order-checklist-copy">
                  <strong>{operatorStepTitle}</strong>
                  <small>{operatorStepDescription}</small>
                </div>
              </div>
            )}

            {selectedService && selectedCountry && (
              <div
                className={`kv-order-checklist-item ${selectedService && !isBalanceInsufficient ? "done" : ""} ${isBalanceInsufficient ? "warn" : ""}`}
              >
                <span className="kv-order-checklist-icon">
                  <i
                    className={`bi ${
                      selectedService && !isBalanceInsufficient
                        ? "bi-check2"
                        : isBalanceInsufficient
                          ? "bi-exclamation-triangle"
                          : (isPricelistServer ? "bi-6-circle" : "bi-5-circle")
                    }`}
                  />
                </span>
                <div className="kv-order-checklist-copy">
                  <strong>{copy.dashboard_stepBalanceTitle || "Cek Saldo & Order"}</strong>
                  <small>{selectedService ? balanceStepDescription : (copy.dashboard_stepBalanceDesc || "Pastikan saldo cukup, lalu klik tombol order.")}</small>
                </div>
              </div>
            )}
          </div>

          <div className={`kv-inline-block ${serverLocked ? "is-complete" : ""}`}>
            <div className="kv-inline-block-head">
              <span className="kv-inline-block-index">1</span>
              <div>
                <strong>Server</strong>
                  <small>Pilih server terlebih dahulu.</small>
              </div>
              {serverLocked && (
                <button
                  type="button"
                  className="kv-btn kv-btn-outline kv-btn-xs ms-auto"
                  onClick={unlockServer}
                >
                  Ganti Server
                </button>
              )}
            </div>

            {!serverLocked ? (
              <div className="kv-server-picker">
                <div className="kv-server-picker-head">
                  <span className="kv-search-inline-label">Pilih Server</span>
                  <small>{activeServerCount} server aktif</small>
                </div>
                <div className="kv-server-select-grid" role="list" aria-label="Pilih Server">
                  {serverOptions.map((server) => {
                    const isActiveServer = String(selectedServerId) === String(server.id);
                    return (
                      <button
                        key={`server-${server.id}`}
                        type="button"
                        className={`kv-server-select-card ${isActiveServer ? "active" : ""} ${!server.isActive ? "is-disabled" : ""}`}
                        onClick={() => updateServer(server.id)}
                        disabled={!server.isActive}
                        aria-pressed={isActiveServer}
                      >
                        <span className="kv-server-select-icon" aria-hidden="true">
                          <i className={`bi ${server.isActive ? "bi-hdd-network-fill" : "bi-lock-fill"}`} />
                        </span>
                        <span className="kv-server-select-copy">
                          <strong>{server.name}</strong>
                          <small>{getServerFlowLabel(server)}</small>
                        </span>
                        <span className={`kv-server-status ${server.isActive ? "is-on" : "is-off"}`}>
                          {server.isActive ? "Aktif" : "Off"}
                        </span>
                      </button>
                    );
                  })}
                </div>
                {!selectedServerId ? (
                  <small className="kv-server-muted-note">Pilih salah satu server aktif untuk lanjut ke layanan dan negara.</small>
                ) : null}
                {inactiveServerOptions.length > 0 ? (
                  <small className="kv-server-muted-note text-warning">
                    Sedang dinonaktifkan: {inactiveServerOptions.map((item) => item.name).join(", ")}
                  </small>
                ) : null}
              </div>
            ) : selectedServer ? (
              <div className="kv-selected-info">
                <i className="bi bi-check-circle-fill text-success" />
                <span>{selectedServer.name}</span>
              </div>
            ) : (
              <div className="kv-empty-state">Server belum dipilih.</div>
            )}
          </div>

          {isServiceFirstServer && showServiceStep && (
            <div ref={serviceStepRef} className={`kv-inline-block ${serviceLocked ? "is-complete" : ""}`}>
              <div className="kv-inline-block-head">
                <span className="kv-inline-block-index">2</span>
                <div>
                  <strong>{copy.dashboard_serviceLabel || "Aplikasi"}</strong>
                  <small>{copy.dashboard_stepServiceDesc || "Pilih aplikasi/layanan dulu untuk memuat negara dan harga."}</small>
                </div>
                {serviceLocked && (
                  <button
                    type="button"
                    className="kv-btn kv-btn-outline kv-btn-xs ms-auto"
                    onClick={unlockService}
                  >
                    {copy.dashboard_changeService || "Ganti Aplikasi"}
                  </button>
                )}
              </div>

              {!serviceLocked ? (
                <>
                  <div className="kv-search-inline-stack kv-search-inline-stack-tight">
                    <label className="kv-search-inline-label" htmlFor="service-search-input">
                      {copy.dashboard_serviceSearchLabel || "Cari Aplikasi"}
                    </label>
                    <div className="kv-input-group">
                      <span className="kv-input-group-icon">
                        <i className="bi bi-search" />
                      </span>
                      <input
                        id="service-search-input"
                        type="text"
                        className="kv-input"
                        placeholder={copy.dashboard_serviceSearchPlaceholder || "Ketik nama app atau service ID..."}
                        value={serviceSearch}
                        onChange={(event) => setServiceSearch(event.target.value)}
                      />
                    </div>
                  </div>

                  {loadingServices ? (
                    <div className="kv-service-select-grid">
                      {Array.from({ length: 3 }, (_, i) => (
                        <div key={`service-first-skeleton-${i}`} className="kv-service-select-chip kv-skeleton-item">
                          <div className="kv-service-select-chip-head">
                            <div className="kv-service-select-chip-media kv-skeleton" style={{ borderRadius: "10px" }} />
                            <div className="kv-service-select-chip-copy">
                              <div className="kv-skeleton kv-skeleton-text" style={{ width: "80%" }} />
                              <div className="kv-skeleton kv-skeleton-text" style={{ width: "50%", height: "9px" }} />
                              <div className="kv-skeleton kv-skeleton-text" style={{ width: "40%", height: "9px" }} />
                            </div>
                          </div>
                        </div>
                      ))}
                    </div>
                  ) : filteredServices.length === 0 ? (
                    <div className="kv-empty-state">{copy.dashboard_serviceNotFound || "Aplikasi tidak ditemukan untuk kata kunci ini."}</div>
                  ) : (
                    <div className="kv-service-select-grid">
                      {filteredServices.map((service) => (
                        <button
                          key={service.serviceId}
                          type="button"
                          className={`kv-service-select-chip ${selectedServiceId === service.serviceId ? "active" : ""}`}
                          onClick={() => updateService(service.serviceId)}
                        >
                          <div className="kv-service-select-chip-head">
                            {getRemoteImageUrl(service.image) ? (
                               
                              <img
                                src={getRemoteImageUrl(service.image)}
                                alt={service.serviceName}
                                className="kv-service-select-chip-media"
                                width={40}
                                height={40}
                                loading="lazy"
                                decoding="async"
                              />
                            ) : (
                              <span className="kv-service-select-chip-media-fallback" aria-hidden="true">
                                <i className="bi bi-grid-1x2-fill" />
                              </span>
                            )}
                            <div className="kv-service-select-chip-copy">
                              <strong>{service.serviceName}</strong>
                              <small>{copy.dashboard_serviceId || "Service ID"}: {service.serviceId}</small>
                              {shouldShowServiceCatalogMeta ? (
                                <small>
                                  {copy.dashboard_servicePrice || "Harga Service"}:{" "}
                                  {toPositiveInteger(service?.price) > 0
                                    ? formatCurrency(toPositiveInteger(service.price), locale)
                                    : "-"}
                                </small>
                              ) : (
                                <small>{service.category || "-"}</small>
                              )}
                              {shouldShowServiceCatalogMeta ? (
                                <div className="mt-1">
                                  <div className="d-flex align-items-center justify-content-between mb-1">
                                    <small className="m-0">Stok: {Math.max(0, Math.floor(Number(service?.count ?? service?.stock) || 0))}</small>
                                  </div>
                                  <div className="kv-stock-bar">
                                    <div
                                      className="kv-stock-fill"
                                      style={{
                                        width: `${Math.min(100, (Math.max(0, Number(service?.count ?? service?.stock ?? 0)) / 1000) * 100)}%`,
                                        backgroundColor: Number(service?.count ?? service?.stock ?? 0) > 100 ? '#10b981' : '#f59e0b'
                                      }}
                                    />
                                  </div>
                                </div>
                              ) : null}
                            </div>
                          </div>
                        </button>
                      ))}
                    </div>
                  )}
                </>
              ) : (
                selectedService && (
                  <div className="kv-selected-info">
                    <i className="bi bi-check-circle-fill text-success" />
                    <span>{selectedService.serviceName} ({selectedService.serviceId})</span>
                  </div>
                )
              )}
            </div>
          )}

          {showCountryStep && (
            <div ref={countryStepRef} className={`kv-inline-block ${countryListLocked ? "is-complete" : ""}`}>
              <div className="kv-inline-block-head">
                <span className="kv-inline-block-index">{isServiceFirstServer ? 3 : 2}</span>
                <div>
                  <strong>{copy.dashboard_stepCountryTitle || "Pilih Negara"}</strong>
                  <small>{copy.dashboard_stepCountryDesc || "Pilih negara setelah layanan dipilih."}</small>
                </div>
              </div>

              {!countryListLocked ? (
                <div className="kv-search-inline-stack">
                  <label className="kv-search-inline-label" htmlFor="country-search-input">
                    {copy.dashboard_countrySearchLabel || "Cari Negara"}
                  </label>
                  <div className="kv-input-group">
                    <span className="kv-input-group-icon">
                      <i className="bi bi-search" />
                    </span>
                    <input
                      id="country-search-input"
                      type="text"
                      className="kv-input"
                      placeholder={copy.dashboard_countrySearchPlaceholder || "Ketik nama atau ID negara..."}
                      value={countrySearch}
                      onChange={(event) => setCountrySearch(event.target.value)}
                    />
                  </div>
                </div>
              ) : (
                <div className="kv-empty-state kv-empty-state-compact">
                  Negara sudah dipilih. Daftar negara lain disembunyikan supaya lebih rapi.
                </div>
              )}

              {loadingCountries ? (
                <div className="kv-country-stack">
                  {Array.from({ length: 8 }, (_, index) => (
                    <div key={`dashboard-country-skeleton-${index}`} className="kv-country-row kv-country-row-skeleton">
                      <div className="kv-country-row-main">
                        <span className="kv-country-row-badge kv-skeleton" />
                        <div className="kv-country-row-copy">
                          <div className="kv-skeleton kv-country-row-line" />
                          <div className="kv-skeleton kv-country-row-line kv-country-row-line-short" />
                        </div>
                      </div>
                      <span className="kv-skeleton kv-country-row-arrow" />
                    </div>
                  ))}
                </div>
              ) : filteredCountries.length === 0 ? (
                <div className="kv-empty-state">{copy.dashboard_countryNotFound || "Negara tidak ditemukan untuk kata kunci ini."}</div>
              ) : (
                <div className={`kv-country-stack ${countryListLocked ? "is-locked" : ""}`}>
                  {filteredCountries.map((country) => {
                    const isSelected = String(selectedCountryId) === String(country.id);
                    const isCountryDisabled = countryListLocked && !isSelected;

                    if (isCountryDisabled) {
                      return null;
                    }

                    return (
                      <div key={country.id} className="kv-country-row-wrap">
                        <button
                          type="button"
                          className={`kv-country-row ${isSelected ? "active" : ""} ${isCountryDisabled ? "kv-country-row-disabled" : ""}`}
                          onClick={() => updateCountry(country.id)}
                          disabled={isCountryDisabled}
                        >
                          <div className="kv-country-row-main">
                            <div className="kv-country-row-identity">
                              <CountryFlag
                                countryName={country.name}
                                src={country.image}
                                className="kv-country-row-flag"
                                fallbackClassName="kv-country-row-flag kv-country-row-flag-fallback"
                              />
                              <span className="kv-country-row-id">#{country.id}</span>
                            </div>
                            <div>
                              <div className="d-flex align-items-center gap-2">
                                <strong>{country.name}</strong>
                                {countryStats[country.name] && (
                                  <div className="kv-country-rating-pill">
                                    <i className="bi bi-star-fill text-warning me-1" />
                                    {countryStats[country.name].avg}
                                  </div>
                                )}
                              </div>
                              <div className="d-flex align-items-center gap-2 flex-wrap">
                                <small>{copy.dashboard_countryHint || "Pilih negara ini untuk lanjut melihat operator."}</small>
                                {Number(country.rate) > 0 && (
                                  <span className="kv-badge kv-badge-info ms-auto" style={{ fontSize: "10px", padding: "2px 6px" }}>
                                    Rate: {formatDecimal(country.rate, locale)}
                                  </span>
                                )}
                              </div>
                              <div className="kv-stock-bar mt-1" style={{ maxWidth: "150px" }}>
                                <div 
                                  className="kv-stock-fill" 
                                  style={{ 
                                    width: `${Math.min(100, (Math.max(0, Number(country?.stockTotal || 0)) / 1000) * 100)}%`,
                                    backgroundColor: Number(country?.stockTotal || 0) > 100 ? '#10b981' : '#f59e0b'
                                  }} 
                                />
                              </div>
                            </div>
                          </div>
                          <i className="bi bi-chevron-right" />
                        </button>

                        {isSelected && (
                          <div className="kv-country-inline-panel">
                            <div className="kv-country-inline-head">
                              <CountryFlag
                                countryName={country.name}
                                src={country.image}
                                className="kv-country-inline-flag"
                                fallbackClassName="kv-country-inline-flag kv-country-inline-flag-fallback"
                              />
                              <div className="kv-country-inline-head-copy">
                                <small>{copy.dashboard_country || "Negara"}: {country.name}</small>
                                <span>{(copy.dashboard_orderNow || "Order Nomor Sekarang").toUpperCase()}</span>
                              </div>
                              <div className="kv-country-inline-head-actions">
                                <button
                                  type="button"
                                  className="kv-btn kv-btn-outline kv-btn-sm"
                                  onClick={unlockCountryList}
                                  disabled={!countryListLocked}
                                >
                                  {copy.dashboard_changeCountry || "Ganti Negara"}
                                </button>
                              </div>
                            </div>

                            {isPricelistServer && Array.isArray(country?.pricelist) && country.pricelist.length > 0 && (
                              <div className={`kv-inline-block ${pricelistLocked ? "is-complete" : ""}`}>
                                <div className="kv-inline-block-head">
                                  <span className="kv-inline-block-index">4</span>
                                  <div>
                                    <strong>Pilih Rate & Server</strong>
                                    <small>Pilih salah satu rate/harga yang tersedia untuk negara ini.</small>
                                  </div>
                                  {pricelistLocked && (
                                    <button
                                      type="button"
                                      className="kv-btn kv-btn-outline kv-btn-xs ms-auto"
                                      onClick={unlockPricelist}
                                    >
                                      Ganti Rate
                                    </button>
                                  )}
                                </div>

                                {!pricelistLocked ? (
                                  <div className="kv-pricelist-grid mt-3">
                                    {country.pricelist.map((item, index) => {
                                      const optionId = getPricelistOptionId(item, index);
                                      const isItemActive = String(selectedProviderId) === String(optionId);
                                      return (
                                        <button
                                          key={`pricelist-${optionId}`}
                                          type="button"
                                          className={`kv-pricelist-item ${isItemActive ? "active" : ""}`}
                                          onClick={() => updatePricelist(optionId)}
                                        >
                                          <div className="kv-pricelist-item-body">
                                            <div className="kv-pricelist-item-main">
                                              <strong>{formatCurrency(item.price, locale)}</strong>
                                              <small>{formatPricelistMeta(item, country, locale)}</small>
                                            </div>
                                            {isItemActive && <i className="bi bi-check-circle-fill" />}
                                          </div>
                                        </button>
                                      );
                                    })}
                                  </div>
                                ) : (
                                  selectedPricelist && (
                                    <div className="kv-selected-info">
                                      <i className="bi bi-check-circle-fill text-success" />
                                      <span>{formatCurrency(selectedPricelist.price, locale)} ({formatPricelistMeta(selectedPricelist, selectedCountry, locale)})</span>
                                    </div>
                                  )
                                )}
                              </div>
                            )}

                            {!isServiceFirstServer && !requiresProviderBeforeService && showServiceStep && (
                              <div ref={serviceStepRef} className={`kv-inline-block ${serviceLocked ? "is-complete" : ""}`}>
                                <div className="kv-inline-block-head">
                                  <span className="kv-inline-block-index">{serviceStepIndex}</span>
                                  <div>
                                    <strong>{copy.dashboard_serviceLabel || "Aplikasi"}</strong>
                                    <small>{copy.dashboard_stepServiceDesc || "Pilih aplikasi/layanan dulu untuk memuat negara dan harga."}</small>
                                  </div>
                                  {serviceLocked && (
                                    <button
                                      type="button"
                                      className="kv-btn kv-btn-outline kv-btn-xs ms-auto"
                                      onClick={unlockService}
                                    >
                                      {copy.dashboard_changeService || "Ganti Aplikasi"}
                                    </button>
                                  )}
                                </div>

                                {!serviceLocked ? (
                                  <>
                                    <div className="kv-search-inline-stack kv-search-inline-stack-tight">
                                      <label className="kv-search-inline-label" htmlFor="service-search-input">
                                        {copy.dashboard_serviceSearchLabel || "Cari Aplikasi"}
                                      </label>
                                      <div className="kv-input-group">
                                        <span className="kv-input-group-icon">
                                          <i className="bi bi-search" />
                                        </span>
                                        <input
                                          id="service-search-input"
                                          type="text"
                                          className="kv-input"
                                          placeholder={copy.dashboard_serviceSearchPlaceholder || "Ketik nama app atau service ID..."}
                                          value={serviceSearch}
                                          onChange={(event) => setServiceSearch(event.target.value)}
                                        />
                                      </div>
                                    </div>

                                    {filteredServices.length === 0 ? (
                                      <div className="kv-empty-state">{copy.dashboard_serviceNotFound || "Aplikasi tidak ditemukan untuk kata kunci ini."}</div>
                                    ) : (
                                      <div className="kv-service-select-grid">
                                        {filteredServices.map((service) => (
                                          <button
                                            key={service.serviceId}
                                            type="button"
                                            className={`kv-service-select-chip ${selectedServiceId === service.serviceId ? "active" : ""}`}
                                            onClick={() => updateService(service.serviceId)}
                                          >
                                            <div className="kv-service-select-chip-head">
                                              {getRemoteImageUrl(service.image) ? (
                                                 
                                                <img
                                                  src={getRemoteImageUrl(service.image)}
                                                  alt={service.serviceName}
                                                  className="kv-service-select-chip-media"
                                                  width={40}
                                                  height={40}
                                                  loading="lazy"
                                                  decoding="async"
                                                />
                                              ) : (
                                                <span className="kv-service-select-chip-media-fallback" aria-hidden="true">
                                                  <i className="bi bi-grid-1x2-fill" />
                                                </span>
                                              )}
                                              <div className="kv-service-select-chip-copy">
                                                <strong>{service.serviceName}</strong>
                                                <small>{copy.dashboard_serviceId || "Service ID"}: {service.serviceId}</small>
                                                {shouldShowServiceCatalogMeta ? (
                                                  <small>
                                                    {copy.dashboard_servicePrice || "Harga Service"}:{" "}
                                                    {toPositiveInteger(service?.price) > 0
                                                      ? formatCurrency(toPositiveInteger(service.price), locale)
                                                      : "-"}
                                                  </small>
                                                ) : (
                                                  <small>{service.category || "-"}</small>
                                                )}
                                                {shouldShowServiceCatalogMeta ? (
                                                  <small>Stok: {Math.max(0, Math.floor(Number(service?.stock) || 0))}</small>
                                                ) : null}
                                              </div>
                                            </div>
                                          </button>
                                        ))}
                                      </div>
                                    )}
                                  </>
                                ) : (
                                  selectedService && (
                                    <div className="kv-selected-info">
                                      <i className="bi bi-check-circle-fill text-success" />
                                      <span>{selectedService.serviceName} ({selectedService.serviceId})</span>
                                    </div>
                                  )
                                )}
                              </div>
                            )}

                            {!hasProviderCatalog ? (
                              <div className="kv-empty-state">Provider untuk negara ini tidak tersedia.</div>
                            ) : loadingProviders ? (
                               <div className="kv-provider-grid">
                                 {Array.from({ length: 6 }, (_, i) => (
                                   <div key={`provider-skeleton-${i}`} className="kv-provider-chip kv-skeleton-item">
                                     <div className="kv-provider-chip-media kv-skeleton kv-skeleton-circle" />
                                     <div className="kv-provider-chip-copy">
                                       <div className="kv-skeleton kv-skeleton-text" style={{ width: "70%" }} />
                                       <div className="kv-skeleton kv-skeleton-text" style={{ width: "40%", height: "9px" }} />
                                     </div>
                                   </div>
                                 ))}
                               </div>
                            ) : (
                              <>
                                {showOperatorStep && (
                                  <div ref={providerStepRef} className={`kv-inline-block ${providerLocked ? "is-complete" : ""}`}>
                                      <div className="kv-inline-block-head">
                                        <span className="kv-inline-block-index">{operatorStepIndex}</span>
                                        <div>
                                          <strong>{operatorLabel}</strong>
                                          <small>{operatorStepDescription}</small>
                                        </div>
                                        {providerLocked && (
                                          <button
                                            type="button"
                                            className="kv-btn kv-btn-outline kv-btn-xs ms-auto"
                                            onClick={unlockProvider}
                                          >
                                            {isNoktelServer ? "Ganti ID Telegram" : (copy.dashboard_changeProvider || "Ganti Operator")}
                                          </button>
                                        )}
                                      </div>

                                      {!providerLocked && (
                                        <>
                                          <div className="kv-search-inline-stack kv-search-inline-stack-tight">
                                            <label className="kv-search-inline-label" htmlFor={`provider-search-${country.id}`}>
                                              {isNoktelServer ? "Cari ID Telegram" : (copy.dashboard_providerSearchLabel || "Cari Operator")}
                                            </label>
                                            <div className="kv-input-group">
                                              <span className="kv-input-group-icon">
                                                <i className="bi bi-search" />
                                              </span>
                                              <input
                                                id={`provider-search-${country.id}`}
                                                type="text"
                                                className="kv-input"
                                                placeholder={isNoktelServer ? "Ketik ID Telegram atau nomor tersensor..." : (copy.dashboard_providerSearchPlaceholder || "Ketik nama operator...")}
                                                value={providerSearch}
                                                onChange={(event) => setProviderSearch(event.target.value)}
                                              />
                                            </div>
                                          </div>

                                        <div className="kv-provider-grid">
                                          {filteredProviders.map((provider) => {
                                            const providerImage = getRemoteImageUrl(provider.image);
                                            const providerName = humanizeProvider(provider, anyOperatorLabel);
                                            const providerMeta = getProviderMeta(provider, anyOperatorLabel);

                                            return (
                                              <button
                                                key={`${country.id}-${provider.operatorId}`}
                                                type="button"
                                                className={`kv-provider-chip ${selectedProvider === provider.operatorId ? "active" : ""}`}
                                                onClick={() => updateProvider(provider.operatorId)}
                                              >
                                                {providerImage ? (
                                                   
                                                  <img
                                                    src={providerImage}
                                                    alt={providerName}
                                                    className="kv-provider-chip-media"
                                                    width={34}
                                                    height={34}
                                                    loading="lazy"
                                                    decoding="async"
                                                  />
                                                ) : (
                                                  <span className="kv-provider-chip-media-fallback" aria-hidden="true">
                                                    <i className="bi bi-broadcast-pin" />
                                                  </span>
                                                )}
                                                <span className="kv-provider-chip-copy">
                                                  <strong>{providerName}</strong>
                                                  {providerMeta ? <small>{providerMeta}</small> : null}
                                                </span>
                                              </button>
                                            );
                                          })}
                                          </div>

                                          {filteredProviders.length === 0 ? (
                                            <div className="kv-empty-state">{isNoktelServer ? "ID Telegram tidak ditemukan untuk kata kunci ini." : (copy.dashboard_providerNotFound || "Operator tidak ditemukan untuk kata kunci ini.")}</div>
                                          ) : null}
                                        </>
                                      )}

                                      {providerLocked && selectedProvider && (
                                        <div className="kv-selected-info">
                                          <i className="bi bi-check-circle-fill text-success" />
                                          <span>{humanizeProvider(selectedProviderOption || selectedProvider, anyOperatorLabel)}</span>
                                        </div>
                                      )}
                                    </div>
                                )}

                                {!isServiceFirstServer && requiresProviderBeforeService && showServiceStep && (
                                  <div ref={serviceStepRef} className={`kv-inline-block ${serviceLocked ? "is-complete" : ""}`}>
                                    <div className="kv-inline-block-head">
                                      <span className="kv-inline-block-index">{serviceStepIndex}</span>
                                      <div>
                                        <strong>{copy.dashboard_serviceLabel || "Aplikasi"}</strong>
                                        <small>{copy.dashboard_stepServiceDesc || "Pilih aplikasi/layanan setelah operator dipilih."}</small>
                                      </div>
                                      {serviceLocked && (
                                        <button
                                          type="button"
                                          className="kv-btn kv-btn-outline kv-btn-xs ms-auto"
                                          onClick={unlockService}
                                        >
                                          {copy.dashboard_changeService || "Ganti Aplikasi"}
                                        </button>
                                      )}
                                    </div>

                                    {!serviceLocked ? (
                                      <>
                                        <div className="kv-search-inline-stack kv-search-inline-stack-tight">
                                          <label className="kv-search-inline-label" htmlFor="service-search-input">
                                            {copy.dashboard_serviceSearchLabel || "Cari Aplikasi"}
                                          </label>
                                          <div className="kv-input-group">
                                            <span className="kv-input-group-icon">
                                              <i className="bi bi-search" />
                                            </span>
                                            <input
                                              id="service-search-input"
                                              type="text"
                                              className="kv-input"
                                              placeholder={copy.dashboard_serviceSearchPlaceholder || "Ketik nama app atau service ID..."}
                                              value={serviceSearch}
                                              onChange={(event) => setServiceSearch(event.target.value)}
                                            />
                                          </div>
                                        </div>

                                        {loadingServices ? (
                                          <div className="kv-service-select-grid">
                                            {Array.from({ length: 6 }, (_, i) => (
                                              <div key={`service-skeleton-${i}`} className="kv-service-select-chip kv-skeleton-item">
                                                <div className="kv-service-select-chip-head">
                                                  <div className="kv-service-select-chip-media kv-skeleton" style={{ borderRadius: "10px" }} />
                                                  <div className="kv-service-select-chip-copy">
                                                    <div className="kv-skeleton kv-skeleton-text" style={{ width: "80%" }} />
                                                    <div className="kv-skeleton kv-skeleton-text" style={{ width: "50%", height: "9px" }} />
                                                    <div className="kv-skeleton kv-skeleton-text" style={{ width: "40%", height: "9px" }} />
                                                  </div>
                                                </div>
                                              </div>
                                            ))}
                                          </div>
                                        ) : filteredServices.length === 0 ? (
                                          <div className="kv-empty-state">{copy.dashboard_serviceNotFound || "Aplikasi tidak ditemukan untuk kata kunci ini."}</div>
                                        ) : (
                                          <div className="kv-service-select-grid">
                                            {filteredServices.map((service) => (
                                              <button
                                                key={service.serviceId}
                                                type="button"
                                                className={`kv-service-select-chip ${selectedServiceId === service.serviceId ? "active" : ""}`}
                                                onClick={() => updateService(service.serviceId)}
                                              >
                                                <div className="kv-service-select-chip-head">
                                                  {getRemoteImageUrl(service.image) ? (
                                                     
                                                    <img
                                                      src={getRemoteImageUrl(service.image)}
                                                      alt={service.serviceName}
                                                      className="kv-service-select-chip-media"
                                                      width={40}
                                                      height={40}
                                                      loading="lazy"
                                                      decoding="async"
                                                    />
                                                  ) : (
                                                    <span className="kv-service-select-chip-media-fallback" aria-hidden="true">
                                                      <i className="bi bi-grid-1x2-fill" />
                                                    </span>
                                                  )}
                                                  <div className="kv-service-select-chip-copy">
                                                    <strong>{service.serviceName}</strong>
                                                    <small>{copy.dashboard_serviceId || "Service ID"}: {service.serviceId}</small>
                                                    {shouldShowServiceCatalogMeta ? (
                                                      <small>
                                                        {copy.dashboard_servicePrice || "Harga Service"}:{" "}
                                                        {toPositiveInteger(service?.price) > 0
                                                          ? formatCurrency(toPositiveInteger(service.price), locale)
                                                          : "-"}
                                                      </small>
                                                    ) : (
                                                      <small>{service.category || "-"}</small>
                                                    )}
                                                    {shouldShowServiceCatalogMeta ? (
                                                      <small>Stok: {Math.max(0, Math.floor(Number(service?.stock) || 0))}</small>
                                                    ) : null}
                                                  </div>
                                                </div>
                                              </button>
                                            ))}
                                          </div>
                                        )}
                                      </>
                                    ) : (
                                      selectedService && (
                                        <div className="kv-selected-info">
                                          <i className="bi bi-check-circle-fill text-success" />
                                          <span>{selectedService.serviceName} ({selectedService.serviceId})</span>
                                        </div>
                                      )
                                    )}
                                  </div>
                                )}

                                {showOrderSummary && (
                                  <>
                                    <div className="kv-inline-block is-complete">
                                      <div className="kv-inline-block-head">
                                        <span className="kv-inline-block-index">{orderStepIndex}</span>
                                        <div>
                                          <strong>{copy.dashboard_stepBalanceTitle || "Cek Saldo & Order"}</strong>
                                          <small>{selectedService ? balanceStepDescription : (copy.dashboard_stepBalanceDesc || "Pastikan saldo cukup, lalu klik tombol order.")}</small>
                                        </div>
                                      </div>
                                      {selectedService ? (
                                        <div className="kv-selected-info">
                                          <i className="bi bi-check-circle-fill text-success" />
                                          <span>{selectedService.serviceName} ({selectedService.serviceId})</span>
                                        </div>
                                      ) : (
                                        <div className="kv-empty-state">Layanan belum dipilih.</div>
                                      )}
                                    </div>

                                    <div className="kv-order-flow">
                                      <div className="kv-order-flow-head">
                                        <i className="bi bi-ticket-perforated-fill me-2" />
                                        PROMO KODE
                                      </div>
                                      <div className="p-3">
                                        <div className="kv-input-group mb-2">
                                          <span className="kv-input-group-icon">
                                            <i className="bi bi-tag-fill" />
                                          </span>
                                          <input
                                            type="text"
                                            className="kv-input"
                                            placeholder="Masukkan kode promo..."
                                            value={promoCode}
                                            onChange={(e) => setPromoCode(e.target.value.toUpperCase())}
                                            disabled={checkingPromo || !!promoApplied}
                                          />
                                          <button
                                            type="button"
                                            className={`kv-btn ${promoApplied ? "kv-btn-danger" : "kv-btn-primary"} kv-btn-sm ms-2`}
                                            onClick={checkPromoCode}
                                            disabled={checkingPromo || (!promoCode && !promoApplied)}
                                            style={{ minWidth: "80px" }}
                                          >
                                            {checkingPromo ? (
                                              <span className="spinner-border spinner-border-sm" />
                                            ) : promoApplied ? (
                                              "Hapus"
                                            ) : (
                                              "Pakai"
                                            )}
                                          </button>
                                        </div>
                                        {promoApplied && (
                                          <div className="kv-alert kv-alert-success py-2 mb-0">
                                            <i className="bi bi-check-circle-fill me-2" />
                                            <span>
                                              Diskon <strong>{promoApplied.discountPercent}%</strong> diterapkan (<strong>{promoApplied.code}</strong>)
                                            </span>
                                          </div>
                                        )}
                                      </div>

                                      <div className="kv-order-flow-head">{copy.dashboard_orderSummary || "Ringkasan Order"}</div>
                                      <div className="kv-order-flow-line">
                                        <span>Server</span>
                                        <strong>{selectedServer ? selectedServer.name : "-"}</strong>
                                      </div>
                                      <div className="kv-order-flow-line">
                                        <span>{copy.dashboard_serviceLabel || "Aplikasi"}</span>
                                        <strong>{selectedService?.serviceName || "-"}</strong>
                                      </div>
                                      <div className="kv-order-flow-line">
                                        <span>{copy.dashboard_serviceId || "Service ID"}</span>
                                        <strong>{selectedService?.serviceId || "-"}</strong>
                                      </div>
                                      <div className="kv-order-flow-line">
                                        <span>{copy.dashboard_country || "Negara"}</span>
                                        <strong>{selectedCountry?.name || "-"}</strong>
                                      </div>
                                      {requiresProviderId ? (
                                        <div className="kv-order-flow-line">
                                          <span>Provider ID</span>
                                          <strong>{selectedProviderId || "-"}</strong>
                                        </div>
                                      ) : null}
                                      {isPricelistServer && selectedPricelist ? (
                                        <div className="kv-order-flow-line">
                                          <span>Rate & Server</span>
                                          <strong>{formatPricelistMeta(selectedPricelist, selectedCountry, locale)}</strong>
                                        </div>
                                      ) : null}
                                      <div className="kv-order-flow-line">
                                        <span>{operatorLabel}</span>
                                        <strong>{humanizeProvider(selectedProviderOption || selectedProvider, anyOperatorLabel)}</strong>
                                      </div>
                                      {isNoktelServer && selectedProviderOption?.numberMasked ? (
                                        <div className="kv-order-flow-line">
                                          <span>Nomor</span>
                                          <strong className="font-monospace">{selectedProviderOption.numberMasked}</strong>
                                        </div>
                                      ) : null}
                                      <div className="kv-order-flow-line">
                                        <span>{copy.dashboard_servicePrice || "Harga Service"}</span>
                                        <strong className={promoApplied ? "text-decoration-line-through text-muted small" : ""}>
                                          {selectedService ? formatCurrency(selectedServicePrice, locale) : "-"}
                                        </strong>
                                      </div>
                                      {promoApplied && (
                                        <div className="kv-order-flow-line">
                                          <span>{copy.dashboard_servicePrice || "Harga Akhir"} (Promo)</span>
                                          <strong className="text-success">{formatCurrency(discountedPrice, locale)}</strong>
                                        </div>
                                      )}
                                      <div className="kv-order-flow-line">
                                        <span>{copy.dashboard_balance || "Saldo Aktif"}</span>
                                        <strong>{formatCurrency(activeBalance, locale)}</strong>
                                      </div>
                                      {isBalanceInsufficient ? (
                                        <div className="kv-order-flow-line">
                                          <span>{copy.dashboard_balanceShortLabel || "Kekurangan Saldo"}</span>
                                          <strong>{formatCurrency(orderShortage, locale)}</strong>
                                        </div>
                                      ) : null}
                                    </div>

                                    <div className="kv-order-submit-wrap">
                                      {isBalanceInsufficient ? (
                                        <div className="kv-alert kv-alert-danger">
                                          <i className="bi bi-exclamation-triangle-fill" />
                                          <span>
                                            {buildInsufficientBalanceMessage({
                                              balance: activeBalance,
                                              price: selectedServicePrice,
                                              shortage: orderShortage,
                                              locale
                                            })}{" "}
                                            <Link href="/topup" scroll={false}>Isi saldo dulu.</Link>
                                          </span>
                                        </div>
                                      ) : null}
                                      <button
                                        type="button"
                                        className="kv-btn kv-btn-primary kv-btn-full"
                                        onClick={createOrder}
                                        disabled={
                                          submittingOrder ||
                                          loadingProviders ||
                                          !selectedServerId ||
                                          !serverLocked ||
                                          (requiresProviderId && !selectedProviderId) ||
                                          !providerLocked ||
                                          !serviceLocked ||
                                          isBalanceInsufficient ||
                                          String(user?.status || "").toLowerCase() === "suspended"
                                        }
                                      >
                                        {submittingOrder ? copy.dashboard_ordering || "Membuat Order..." : copy.dashboard_orderNow || "Order Nomor Sekarang"}
                                      </button>
                                    </div>
                                  </>
                                )}
                              </>
                            )}
                          </div>
                        )}
                      </div>
                    );
                  })}
                </div>
              )}
            </div>
          )}
        </div>
      </section>
      </main>

      <AppBottomNav active="/dashboard" user={user} />
    </div>
  );
}

export default function DashboardPage() {
  const siteSettings = useSiteSettings();
  const copy = getUiCopy(siteSettings.language);

  return (
    <Suspense
      fallback={
        <div className="kv-user-app">
          <div className="kv-section">
            <div className="kv-card kv-card-padded kv-skeleton-item" style={{ height: "160px", marginBottom: "20px" }}>
              <div className="kv-skeleton kv-skeleton-text" style={{ width: "40%", height: "24px", marginBottom: "16px" }} />
              <div className="kv-skeleton kv-skeleton-text" style={{ width: "100%", height: "12px" }} />
              <div className="kv-skeleton kv-skeleton-text" style={{ width: "80%", height: "12px" }} />
              <div className="kv-skeleton kv-skeleton-text" style={{ width: "90%", height: "12px" }} />
            </div>
            <div className="kv-card kv-card-padded kv-skeleton-item">
              <div className="kv-skeleton kv-skeleton-text" style={{ width: "30%", height: "20px", marginBottom: "20px" }} />
              <div className="kv-skeleton" style={{ width: "100%", height: "45px", borderRadius: "10px", marginBottom: "12px" }} />
              <div className="kv-skeleton" style={{ width: "100%", height: "45px", borderRadius: "10px" }} />
            </div>
          </div>
        </div>
      }
    >
      <DashboardPageContent />
    </Suspense>
  );
}

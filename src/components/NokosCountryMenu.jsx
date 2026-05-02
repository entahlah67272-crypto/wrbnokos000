"use client";

import Link from "next/link";
import { useState } from "react";
import useSWR from "swr";
import CountryFlag from "@/components/CountryFlag";
import useSiteSettings from "@/hooks/useSiteSettings";
import { getUiCopy, translate } from "@/lib/ui-copy";

function formatCurrency(value, locale = "id-ID") {
  return new Intl.NumberFormat(locale, {
    style: "currency",
    currency: "IDR",
    maximumFractionDigits: 0
  }).format(Math.max(0, Math.floor(Number(value) || 0)));
}

export default function NokosCountryMenu() {
  const siteSettings = useSiteSettings();
  const copy = getUiCopy(siteSettings.language);
  const [selectedServiceId, setSelectedServiceId] = useState("");

  const {
    data: servicesData,
    error: servicesError,
    isLoading: loadingServices
  } = useSWR("/api/nokos/services", {
    dedupingInterval: 60_000,
    revalidateOnFocus: false,
    keepPreviousData: true
  });

  const services = Array.isArray(servicesData?.services) ? servicesData.services : [];

  const {
    data: countriesData,
    error: countriesError,
    isLoading: loadingCountries
  } = useSWR(
    selectedServiceId ? `/api/nokos/countries?serviceId=${encodeURIComponent(selectedServiceId)}` : null,
    {
      dedupingInterval: 60_000,
      revalidateOnFocus: false,
      keepPreviousData: true
    }
  );

  const countries = Array.isArray(countriesData?.countries) ? countriesData.countries : [];
  const serviceErrorMessage = String(servicesError?.payload?.message || servicesError?.message || copy.country_error);
  const countryErrorMessage = String(countriesError?.payload?.message || countriesError?.message || copy.country_error);

  if (loadingServices) {
    return (
      <div className="kv-service-select-grid">
        {Array.from({ length: 6 }, (_, i) => (
          <div key={`service-skeleton-${i}`} className="kv-service-select-chip kv-skeleton-item" style={{ height: "60px" }}>
            <div className="kv-skeleton kv-skeleton-text" style={{ width: "70%", height: "14px" }} />
            <div className="kv-skeleton kv-skeleton-text" style={{ width: "40%", height: "10px" }} />
          </div>
        ))}
      </div>
    );
  }

  if (servicesError) {
    return <p className="kv-empty-state">{serviceErrorMessage}</p>;
  }

  return (
    <>
      <div className="kv-service-select-grid">
        {services.map((service) => (
          <button
            key={service.serviceId}
            type="button"
            className={`kv-service-select-chip ${selectedServiceId === service.serviceId ? "active" : ""}`}
            onClick={() => setSelectedServiceId(service.serviceId)}
          >
            <strong>{service.serviceName}</strong>
            <small>ID: {service.serviceId}</small>
            {Math.floor(Number(service?.price) || 0) > 0 ? <small>Harga: {formatCurrency(service.price)}</small> : null}
          </button>
        ))}
      </div>

      {!selectedServiceId ? (
        <p className="kv-home-note">Pilih layanan dulu untuk melihat negara yang tersedia.</p>
      ) : loadingCountries ? (
        <div className="kv-country-grid">
          {Array.from({ length: 6 }, (_, i) => (
            <div key={`country-skeleton-${i}`} className="kv-country-item kv-skeleton-item" style={{ minHeight: "100px" }}>
              <div className="kv-country-top">
                <div className="kv-country-flag kv-skeleton" style={{ width: "32px", height: "24px", borderRadius: "4px" }} />
                <div className="kv-skeleton" style={{ width: "60px", height: "18px", borderRadius: "10px" }} />
              </div>
              <div className="kv-skeleton kv-skeleton-text" style={{ width: "70%", height: "16px", marginTop: "8px" }} />
              <div className="kv-skeleton kv-skeleton-text" style={{ width: "50%", height: "12px" }} />
            </div>
          ))}
        </div>
      ) : countriesError ? (
        <p className="kv-empty-state">{countryErrorMessage}</p>
      ) : countries.length === 0 ? (
        <p className="kv-empty-state">{copy.country_noCountries}</p>
      ) : (
        <>
          <div className="kv-country-grid">
            {countries.map((country) => {
              return (
                <Link
                  key={country.id}
                  href={`/dashboard?serviceId=${encodeURIComponent(selectedServiceId)}&countryId=${encodeURIComponent(country.id)}`}
                  className="kv-country-item"
                >
                  <div className="kv-country-top">
                    <CountryFlag
                      countryName={country.name}
                      className="kv-country-flag"
                      fallbackClassName="kv-country-code"
                    />
                    <span className="kv-country-tag">RuangOTP</span>
                  </div>
                  <strong>{country.name}</strong>
                  <small>{copy.country_hint}</small>
                </Link>
              );
            })}
          </div>

          <p className="kv-home-note">{translate(copy, "country_countNote", { count: countries.length })}</p>
        </>
      )}
    </>
  );
}

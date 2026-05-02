"use client";

import { useMemo, useState } from "react";
import { getCountryFallbackCode, getCountryFlagUrls } from "@/lib/country-flags";

function CountryFlagInner({ countryName, className, fallbackClassName, src = "", style }) {
  const [failed, setFailed] = useState(false);
  const [sourceIndex, setSourceIndex] = useState(0);

  const sources = useMemo(() => {
    const preferredSrc = String(src || "").trim();
    const fallbackSources = getCountryFlagUrls(countryName);
    if (!preferredSrc) {
      return fallbackSources;
    }

    return [preferredSrc, ...fallbackSources.filter((item) => item !== preferredSrc)];
  }, [countryName, src]);
  const currentSrc = sources[sourceIndex] || "";
  const fallbackCode = useMemo(() => getCountryFallbackCode(countryName), [countryName]);

  if (!currentSrc || failed) {
    return <span className={fallbackClassName}>{fallbackCode}</span>;
  }

  return (
    <>
      {/* eslint-disable-next-line @next/next/no-img-element */}
      <img
        src={currentSrc}
        alt={`Bendera ${countryName}`}
        className={className}
        style={style}
        width={24}
        height={18}
        loading="lazy"
        decoding="async"
        onError={() => {
          if (sourceIndex < sources.length - 1) {
            setSourceIndex((value) => value + 1);
            return;
          }
          setFailed(true);
        }}
      />
    </>
  );
}

export default function CountryFlag(props) {
  return <CountryFlagInner key={`${String(props.countryName || "")}:${String(props.src || "")}`} {...props} />;
}

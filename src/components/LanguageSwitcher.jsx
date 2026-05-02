"use client";

import { useState, useRef, useEffect } from "react";
import useSiteSettings from "@/hooks/useSiteSettings";
import { broadcastUiLanguageChange } from "@/lib/ui-language";
import { getUiCopy } from "@/lib/ui-copy";

const LANGUAGES = [
  { id: "id", name: "Bahasa Indonesia", flag: "id", label: "ID" },
  { id: "en", name: "English", flag: "us", label: "EN" },
  { id: "ru", name: "Русский", flag: "ru", label: "RU" },
  { id: "ar", name: "العربية", flag: "sa", label: "AR" }
];

export default function LanguageSwitcher({ variant = "dropdown" }) {
  const siteSettings = useSiteSettings();
  const currentLang = siteSettings.language || "id";
  const copy = getUiCopy(currentLang);
  const [isOpen, setIsOpen] = useState(false);
  const dropdownRef = useRef(null);

  useEffect(() => {
    function handleClickOutside(event) {
      if (dropdownRef.current && !dropdownRef.current.contains(event.target)) {
        setIsOpen(false);
      }
    }
    document.addEventListener("mousedown", handleClickOutside);
    return () => document.removeEventListener("mousedown", handleClickOutside);
  }, []);

  const handleLanguageChange = (langId) => {
    if (langId === currentLang) {
      setIsOpen(false);
      return;
    }

    broadcastUiLanguageChange(langId);
    setIsOpen(false);
    
    if (typeof window !== "undefined") {
      // The app does not support locale-prefixed routes (e.g., /id/, /en/).
      // We only use cookie-based translation.
      window.location.reload();
    }
  };

  const activeLang = LANGUAGES.find(l => l.id === currentLang) || LANGUAGES[0];

  if (variant === "pills") {
    return (
      <div className="d-flex gap-2 flex-wrap">
        {LANGUAGES.map((lang) => (
          <button
            key={lang.id}
            onClick={() => handleLanguageChange(lang.id)}
            className={`btn btn-sm rounded-pill px-3 ${
              currentLang === lang.id ? "btn-primary" : "btn-light border"
            }`}
          >
            <span className={`fi fi-${lang.flag} me-1`}></span>
            {lang.label}
          </button>
        ))}
      </div>
    );
  }

  return (
    <div className="kv-lang-switcher" ref={dropdownRef}>
      <button 
        className="kv-lang-toggle" 
        onClick={() => setIsOpen(!isOpen)}
        aria-label="Cange Language"
      >
        <div className="kv-lang-flag">
           <img 
             src={`https://flagcdn.com/w40/${activeLang.flag}.png`} 
             alt={activeLang.name}
             width="20"
           />
        </div>
        <span className="kv-lang-label">{activeLang.label}</span>
        <i className={`bi bi-chevron-${isOpen ? 'up' : 'down'} ms-1`}></i>
      </button>

      {isOpen && (
        <div className="kv-lang-dropdown shadow-lg border">
          <div className="kv-lang-dropdown-header px-3 py-2 border-bottom">
            <span className="small fw-bold text-muted">{copy.profile_languageTitle || "Pilih Bahasa"}</span>
          </div>
          {LANGUAGES.map((lang) => (
            <button
              key={lang.id}
              className={`kv-lang-item ${currentLang === lang.id ? 'active' : ''}`}
              onClick={() => handleLanguageChange(lang.id)}
            >
              <img 
                src={`https://flagcdn.com/w40/${lang.flag}.png`} 
                alt={lang.name}
                width="20"
                className="me-2"
              />
              <span className="flex-grow-1 text-start">{lang.name}</span>
              {currentLang === lang.id && <i className="bi bi-check2 ms-2"></i>}
            </button>
          ))}
        </div>
      )}

      <style jsx>{`
        .kv-lang-switcher {
          position: relative;
          display: inline-block;
        }
        .kv-lang-toggle {
          display: flex;
          align-items: center;
          gap: 6px;
          background: rgba(255, 255, 255, 0.1);
          border: 1px solid rgba(255, 255, 255, 0.2);
          padding: 6px 10px;
          border-radius: 50px;
          color: inherit;
          font-size: 0.85rem;
          font-weight: 600;
          transition: all 0.2s;
        }
        .kv-lang-toggle:hover {
          background: rgba(255, 255, 255, 0.2);
        }
        .kv-lang-flag {
          width: 20px;
          height: 15px;
          overflow: hidden;
          border-radius: 2px;
          display: flex;
          align-items: center;
        }
        .kv-lang-dropdown {
          position: absolute;
          top: calc(100% + 8px);
          right: 0;
          background: white;
          min-width: 200px;
          border-radius: 12px;
          z-index: 1000;
          padding: 6px;
          animation: kvFadeUp 0.2s ease-out;
        }
        .kv-lang-item {
          display: flex;
          align-items: center;
          width: 100%;
          padding: 10px 12px;
          border: none;
          background: none;
          border-radius: 8px;
          font-size: 0.9rem;
          color: #333;
          transition: background 0.2s;
        }
        .kv-lang-item:hover {
          background: #f8f9fa;
        }
        .kv-lang-item.active {
          background: #eef2ff;
          color: #4f46e5;
          font-weight: 600;
        }
        @keyframes kvFadeUp {
          from { opacity: 0; transform: translateY(10px); }
          to { opacity: 1; transform: translateY(0); }
        }
      `}</style>
    </div>
  );
}

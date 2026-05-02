"use client";

import Image from "next/image";
import Link from "next/link";
import { usePathname, useRouter } from "next/navigation";
import { useCurrentUser } from "@/hooks/useCurrentUser";
import useSiteSettings from "@/hooks/useSiteSettings";
import { formatApiErrorMessage, parseJsonResponse } from "@/lib/api-error";
import { showConfirmAlert, showErrorAlert, showSuccessAlert } from "@/lib/sweetalert";
import LanguageSwitcher from "./LanguageSwitcher";

function isExternalUrl(value) {
  const src = String(value || "").trim();
  return src.startsWith("http://") || src.startsWith("https://") || src.startsWith("//");
}

function formatCurrency(value) {
  return new Intl.NumberFormat("id-ID", {
    style: "currency",
    currency: "IDR",
    maximumFractionDigits: 0
  }).format(value || 0);
}

function NavItem({ href, children, active }) {
  return (
    <Link href={href} className={`nav-link ${active ? "active" : ""}`} scroll={false}>
      {children}
    </Link>
  );
}

export default function NavBar() {
  const pathname = usePathname();
  const router = useRouter();
  const siteSettings = useSiteSettings();
  const { user, isLoading: loading } = useCurrentUser({
    enabled: pathname !== "/"
  });
  const logoSrc = siteSettings.logoUrl || "/site-logo.jpg";
  const useNativeLogoImage = isExternalUrl(logoSrc);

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

  if (pathname === "/") {
    return null;
  }

  return (
    <header className="top-nav">
      <Link href="/" className="brand" style={{ display: 'flex', alignItems: 'center', gap: '8px' }} scroll={false}>
        {useNativeLogoImage ? (
          <img
            src={logoSrc}
            alt={siteSettings.siteName}
            width={32}
            height={32}
            loading="eager"
            decoding="async"
            style={{ height: "32px", width: "auto" }}
          />
        ) : (
          <Image
            src={logoSrc}
            alt={siteSettings.siteName}
            width={32}
            height={32}
            unoptimized
            style={{ height: "32px", width: "auto" }}
          />
        )}
        <span style={{ fontWeight: 800, letterSpacing: '-0.02em' }}>{siteSettings.siteName}</span>
      </Link>

      <nav className="nav-center">
        <NavItem href="/" active={pathname === "/"}>
          Home
        </NavItem>
        <NavItem href="/blog" active={pathname === "/blog" || pathname.startsWith("/blog/")}>
          Blog
        </NavItem>
        {user && (
          <NavItem href="/dashboard" active={pathname === "/dashboard"}>
            Beli Nokos
          </NavItem>
        )}
        {user && (
          <NavItem href="/topup" active={pathname === "/topup"}>
            Isi Saldo
          </NavItem>
        )}
        {user && (
          <NavItem href="/profile" active={pathname === "/profile"}>
            Profil
          </NavItem>
        )}
        {user?.role === "admin" && (
          <NavItem href="/admin" active={pathname === "/admin"}>
            Admin
          </NavItem>
        )}
      </nav>

      <div className="nav-right">
        <div className="me-2 d-none d-md-block">
          <LanguageSwitcher />
        </div>

        {loading && (
          <div className="user-chip kv-skeleton-item" style={{ width: "120px", height: "36px", borderRadius: "18px" }}>
            <div className="kv-skeleton" style={{ width: "100%", height: "100%", borderRadius: "18px" }} />
          </div>
        )}

        {!loading && user && (
          <div className="user-chip">
            <span className="user-name">{user.name}</span>
            <span className="user-balance">{formatCurrency(user.balance)}</span>
          </div>
        )}

        {!user && !loading && (
          <>
            <Link href="/login" className="button button-ghost" scroll={false}>
              Login
            </Link>
            <Link href="/register" className="button button-primary" scroll={false}>
              Register
            </Link>
          </>
        )}

        {user && (
          <button type="button" className="button button-ghost" onClick={handleLogout}>
            Logout
          </button>
        )}
      </div>
    </header>
  );
}

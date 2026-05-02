"use client";

import Link from "next/link";
import useSWR from "swr";
import AppBottomNav from "@/components/AppBottomNav";
import { useCurrentUser } from "@/hooks/useCurrentUser";
import useSiteSettings from "@/hooks/useSiteSettings";
import useMaintenanceStatus from "@/hooks/useMaintenanceStatus";
import { getLocale, getUiCopy } from "@/lib/ui-copy";
import AiAssistant from "@/components/AiAssistant";
import { getAssetUrl } from "@/lib/assets";
import StatusPage from "@/components/StatusPage";

function formatReviewDate(value, locale = "id-ID") {
  if (!value) {
    return "-";
  }

  const date = new Date(value);
  if (Number.isNaN(date.getTime())) {
    return "-";
  }

  return date.toLocaleString(locale, {
    dateStyle: "medium",
    timeStyle: "short"
  });
}

function formatCurrency(value, locale = "id-ID") {
  return new Intl.NumberFormat(locale, {
    style: "currency",
    currency: "IDR",
    maximumFractionDigits: 0
  }).format(Number(value) || 0);
}

function formatCount(value, locale = "id-ID") {
  return new Intl.NumberFormat(locale, {
    maximumFractionDigits: 0
  }).format(Math.max(0, Math.floor(Number(value) || 0)));
}

function stripStepPrefix(value) {
  return String(value || "")
    .replace(/^\d+\s*[\.\-)]\s*/, "")
    .trim();
}

export default function HomePage() {
  const siteSettings = useSiteSettings();
  const maintenanceStatus = useMaintenanceStatus();
  const copy = getUiCopy(siteSettings.language);
  const locale = getLocale(siteSettings.language);
  const { user, isLoading: loadingUser } = useCurrentUser();
  const { data: reviewsData, isLoading: loadingReviews } = useSWR("/api/reviews?limit=6", {
    dedupingInterval: 60_000,
    revalidateOnFocus: false,
    keepPreviousData: true
  });
  const { data: leaderboardData, error: leaderboardError, isLoading: loadingLeaderboard } = useSWR(
    user ? "/api/leaderboard?limit=10" : null,
    {
      dedupingInterval: 60_000,
      revalidateOnFocus: false,
      keepPreviousData: true
    }
  );
  const reviews = Array.isArray(reviewsData?.reviews) ? reviewsData.reviews : [];
  const leaderboard = Array.isArray(leaderboardData?.leaderboard) ? leaderboardData.leaderboard : [];
  const currentLeaderboardUser =
    leaderboardData?.currentUser && typeof leaderboardData.currentUser === "object"
      ? leaderboardData.currentUser
      : null;
  const isEnglish = String(locale).toLowerCase().startsWith("en");
  const stepLabel = isEnglish ? "Step" : "Langkah";
  const leaderboardTitle = isEnglish ? "Top User Leaderboard" : "Leaderboard User Teratas";
  const leaderboardSubtitle = isEnglish
    ? "Ranked by total orders first, then successful deposit amount."
    : "Diurutkan dari total pesanan, lalu total deposit yang berhasil.";
  const leaderboardLockedTitle = isEnglish ? "Login required" : "Harus login dulu";
  const leaderboardLockedMessage = isEnglish
    ? "Please login to view the user leaderboard."
    : "Silakan login dulu untuk melihat leaderboard user.";
  const leaderboardEmptyMessage = isEnglish
    ? "No leaderboard data available yet."
    : "Belum ada data leaderboard saat ini.";
  const leaderboardErrorMessage = isEnglish
    ? "Failed to load leaderboard. Please try again."
    : "Leaderboard gagal dimuat. Coba lagi sebentar.";
  const leaderboardOrderLabel = isEnglish ? "orders" : "pesanan";
  const leaderboardDepositLabel = isEnglish ? "deposit" : "deposit";
  const leaderboardPositionPrefix = isEnglish ? "Your position" : "Posisi kamu";
  const homeHeroTitle = copy.meta_title || (isEnglish ? "Buy Virtual Numbers & Top Up Balance Automatically" : "Beli Nomor Virtual & Top Up Saldo Otomatis");
  const homeHeroDescription = copy.meta_description || (isEnglish
    ? "Order virtual numbers in a few taps, top up instantly, and manage everything from one dashboard."
    : "Order nomor virtual lebih cepat, isi saldo instan, dan kelola semua transaksi dari satu dashboard.");
  const howToSteps = [
    {
      id: 1,
      image: getAssetUrl("/step1.png"),
      title: copy.home_step1Title || "1. Top Up Saldo",
      description: copy.home_step1Desc || "Isi saldo dulu sebelum order.",
      details: isEnglish
        ? ["Open the top-up page and choose payment method.", "Wait until balance is updated before ordering."]
        : ["Buka menu top up lalu pilih metode pembayaran.", "Pastikan saldo sudah bertambah sebelum order."]
    },
    {
      id: 2,
      image: getAssetUrl("/step2.png"),
      title: copy.home_step2Title || "2. Pilih Layanan",
      description: copy.home_step2Desc || "Pilih negara dan aplikasi sesuai kebutuhan.",
      details: isEnglish
        ? ["Choose country, operator, and service/application.", "Check price and stock before continuing."]
        : ["Pilih negara, operator, dan service/aplikasi.", "Cek harga dan stok sebelum lanjut."]
    },
    {
      id: 3,
      image: getAssetUrl("/step3.png"),
      title: copy.home_step3Title || "3. Terima Nomor",
      description: copy.home_step3Desc || "Nomor muncul otomatis setelah order sukses.",
      details: isEnglish
        ? ["Click order and wait for a successful response.", "The virtual number appears in OTP status panel."]
        : ["Klik order lalu tunggu status berhasil.", "Nomor virtual muncul di panel status OTP."]
    },
    {
      id: 4,
      image: getAssetUrl("/step4.png"),
      title: copy.home_step4Title || "4. Selesai",
      description: copy.home_step4Desc || "Masukkan OTP yang masuk di dashboard.",
      details: isEnglish
        ? ["Use the number on your target app/site.", "Read incoming OTP SMS directly from dashboard."]
        : ["Gunakan nomor untuk verifikasi di aplikasi tujuan.", "Pantau SMS OTP yang masuk langsung dari dashboard."]
    }
  ];

  const menuItems = [
    {
      href: user ? "/dashboard" : "/login",
      icon: "bi-phone-fill",
      label: copy.nav_nokos || "Nokos"
    },
    {
      href: user ? "/topup" : "/login",
      icon: "bi-wallet2",
      label: copy.nav_deposit || "Deposit"
    },
    {
      href: user ? "/orders" : "/login",
      icon: "bi-clock-history",
      label: copy.nav_history || copy.dashboard_historyTitle || "Riwayat"
    },
    {
      href: user ? "/profile" : "/login",
      icon: "bi-person-circle",
      label: copy.nav_profile || "Profil"
    },
    {
      href: "/reviews",
      icon: "bi-chat-left-text-fill",
      label: copy.nav_reviews || "Ulasan"
    },
    {
      href: "/blog",
      icon: "bi-journal-richtext",
      label: copy.nav_blog || "Blog"
    },
    {
      href: "#cara-penggunaan",
      icon: "bi-book-half",
      label: copy.profile_openTutorials || "Tutorial"
    },
    {
      href: "/status",
      icon: "bi-activity",
      label: copy.nav_status || "Status"
    }
  ];

  if (user?.role === "admin") {
    menuItems.push({
      href: "/admin",
      icon: "bi-grid-1x2-fill",
      label: copy.nav_admin || "Admin"
    });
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
    <div className="kv-home-app kv-home-page kv-has-bottom-nav">
      <header className="kv-header kv-home-header">
        <div className="kv-header-row">
          <div className="kv-brand">
            <i className="bi bi-phone-vibrate-fill" />
            <span>{siteSettings.siteName || "ARYANOKOS"}</span>
          </div>

          <div className="kv-auth-buttons d-flex align-items-center gap-2">
            {loadingUser ? (
              <div className="kv-skeleton" style={{ width: "80px", height: "30px", borderRadius: "10px" }} />
            ) : user ? (
              <>
                <Link href="/dashboard" className="kv-btn-header kv-btn-light" scroll={false}>
                  {copy.home_dashboard || "Dashboard"}
                </Link>
                <Link href={user.role === "admin" ? "/admin" : "/profile"} className="kv-btn-header kv-btn-outline-white" scroll={false}>
                  {user.role === "admin" ? (copy.home_admin || "Admin") : (copy.nav_profile || "Profil")}
                </Link>
              </>
            ) : (
              <>
                <Link href="/login" className="kv-btn-header kv-btn-light" scroll={false}>
                  {copy.home_login || "Masuk"}
                </Link>
                <Link href="/register" className="kv-btn-header kv-btn-outline-white" scroll={false}>
                  {copy.home_register || "Daftar"}
                </Link>
              </>
            )}
          </div>
        </div>

        <div className="kv-ticker">
          <i className="bi bi-lightning-charge-fill" />
          <div className="kv-ticker-inner">
            <span className="kv-ticker-text">{copy.home_ticker}</span>
          </div>
        </div>

        <div className="kv-home-hero">
          <span className="kv-home-hero-kicker">{copy.home_welcome || "Selamat Datang"}</span>
          <h1>{homeHeroTitle}</h1>
          <p>{homeHeroDescription}</p>
        </div>
      </header>


      <main className="kv-home-main">
        <section className="kv-section kv-home-menu-section">
          <div className="kv-section-title kv-section-title-contrast mb-3">
            <i className="bi bi-grid-1x2-fill" />
            <span>{copy.home_mainMenu || "Menu Utama"}</span>
          </div>

          <div className="kv-card kv-card-padded kv-home-menu-card">
            <div className="kv-services-grid">
              {menuItems.map((item) => (
                <Link key={item.href + item.label} href={item.href} className="kv-service-item" scroll={false}>
                  <span className="kv-service-icon">
                    <i className={`bi ${item.icon}`} />
                  </span>
                  <span className="kv-service-label">{item.label}</span>
                </Link>
              ))}
            </div>
          </div>
        </section>

        <section id="cara-penggunaan" className="kv-section kv-home-howto">
          <div className="kv-section-title">
            <i className="bi bi-list-check" />
            <span>{copy.home_howItWorks || "Cara Penggunaan"}</span>
          </div>

          <div className="kv-card kv-card-padded">
            <div className="kv-home-steps-grid">
              {howToSteps.map((step) => (
                <article key={step.id} className="kv-home-step-card">
                  {/* eslint-disable-next-line @next/next/no-img-element */}
                  <img
                    src={step.image}
                    alt={`${stepLabel} ${step.id} - ${stripStepPrefix(step.title) || step.title}`}
                    className="kv-home-step-image"
                    loading="lazy"
                    decoding="async"
                  />
                  <div className="kv-home-step-body">
                    <span className="kv-home-step-number">
                      {stepLabel} {step.id}
                    </span>
                    <strong>{stripStepPrefix(step.title) || step.title}</strong>
                    <p>{step.description}</p>
                    <ul className="kv-home-step-notes">
                      {step.details.map((detail, index) => (
                        <li key={`${step.id}-detail-${index}`}>{detail}</li>
                      ))}
                    </ul>
                  </div>
                </article>
              ))}
            </div>
          </div>
        </section>

        <section className="kv-section">
          <div className="kv-section-title">
            <i className="bi bi-stars" />
            <div className="kv-section-title-copy">
              <span>{copy.home_reviewsTitle || "Ulasan Pengguna"}</span>
              <small>{copy.home_reviewsSubtitle || "Nama user disamarkan, ditampilkan bersama negara pesanan."}</small>
            </div>
          </div>

          <div className="kv-card kv-card-padded">
            {loadingReviews ? (
              <div className="kv-review-list">
                {Array.from({ length: 3 }, (_, i) => (
                  <div key={`review-skeleton-${i}`} className="kv-review-item kv-skeleton-item">
                    <div className="kv-review-head">
                      <div className="kv-skeleton kv-skeleton-text" style={{ width: "40%", height: "14px" }} />
                      <div className="kv-skeleton kv-skeleton-text" style={{ width: "30%", height: "10px" }} />
                    </div>
                    <div className="kv-skeleton kv-skeleton-text" style={{ width: "60%", height: "12px", marginTop: "8px" }} />
                    <div className="kv-skeleton kv-skeleton-text" style={{ width: "100%", height: "12px", marginTop: "4px" }} />
                  </div>
                ))}
              </div>
            ) : reviews.length === 0 ? (
              <div className="kv-empty-state">{copy.home_reviewsEmpty || "Belum ada ulasan masuk."}</div>
            ) : (
              <div className="kv-review-list">
                {reviews.map((review) => (
                  <article key={review.id} className="kv-review-item">
                    <div className="kv-review-head">
                      <strong>{review.reviewer}</strong>
                      <small>{formatReviewDate(review.createdAt, locale)}</small>
                    </div>
                    <div className="kv-review-meta">
                      <span>{review.country || "-"}</span>
                      <div className="kv-review-stars" aria-label={`Rating ${review.rating}`}>
                        {Array.from({ length: 5 }, (_, index) => (
                          <i
                            key={`${review.id}-star-${index}`}
                            className={`bi ${index < Number(review.rating || 0) ? "bi-star-fill" : "bi-star"}`}
                          />
                        ))}
                      </div>
                    </div>
                    <p>{review.comment || "-"}</p>
                  </article>
                ))}
              </div>
            )}

            <Link href="/reviews" className="kv-btn kv-btn-outline kv-btn-full mt-3" scroll={false}>
              <i className="bi bi-box-arrow-up-right" />
              {copy.home_reviewsOpenAll || "Lihat Semua Ulasan"}
            </Link>
          </div>
        </section>

        <section className="kv-section kv-section-last">
          <div className="kv-section-title">
            <i className="bi bi-trophy-fill" />
            <div className="kv-section-title-copy">
              <span>{leaderboardTitle}</span>
              <small>{leaderboardSubtitle}</small>
            </div>
          </div>

          <div className="kv-card kv-card-padded">
            {loadingUser ? (
              <div className="kv-home-leaderboard-list">
                {Array.from({ length: 3 }, (_, i) => (
                  <div key={`leaderboard-auth-skeleton-${i}`} className="kv-home-leaderboard-item kv-skeleton-item">
                    <div className="kv-skeleton kv-home-leaderboard-rank" />
                    <div className="kv-home-leaderboard-main">
                      <div className="kv-skeleton kv-skeleton-text" style={{ width: "45%", height: "13px" }} />
                      <div className="kv-skeleton kv-skeleton-text" style={{ width: "82%", height: "11px" }} />
                    </div>
                  </div>
                ))}
              </div>
            ) : !user ? (
              <div className="kv-home-leaderboard-lock">
                <div className="kv-empty-state">
                  <strong>{leaderboardLockedTitle}</strong>
                  <p>{leaderboardLockedMessage}</p>
                </div>
                <Link href="/login" className="kv-btn kv-btn-primary kv-btn-full" scroll={false}>
                  <i className="bi bi-box-arrow-in-right" />
                  {copy.nav_login || (isEnglish ? "Login" : "Masuk")}
                </Link>
              </div>
            ) : loadingLeaderboard ? (
              <div className="kv-home-leaderboard-list">
                {Array.from({ length: 5 }, (_, i) => (
                  <div key={`leaderboard-skeleton-${i}`} className="kv-home-leaderboard-item kv-skeleton-item">
                    <div className="kv-skeleton kv-home-leaderboard-rank" />
                    <div className="kv-home-leaderboard-main">
                      <div className="kv-skeleton kv-skeleton-text" style={{ width: "50%", height: "13px" }} />
                      <div className="kv-skeleton kv-skeleton-text" style={{ width: "90%", height: "11px" }} />
                    </div>
                  </div>
                ))}
              </div>
            ) : leaderboardError ? (
              <div className="kv-empty-state">{leaderboardErrorMessage}</div>
            ) : leaderboard.length === 0 ? (
              <div className="kv-empty-state">{leaderboardEmptyMessage}</div>
            ) : (
              <>
                <div className="kv-home-leaderboard-list">
                  {leaderboard.map((entry) => (
                    <article
                      key={`${entry.rank}-${entry.name}`}
                      className={`kv-home-leaderboard-item ${entry.isCurrentUser ? "is-me" : ""}`}
                    >
                      <span
                        className={`kv-home-leaderboard-rank ${
                          entry.rank <= 3 ? `kv-home-leaderboard-rank-${entry.rank}` : ""
                        }`}
                      >
                        {entry.rank}
                      </span>
                      <div className="kv-home-leaderboard-main">
                        <strong>{entry.name}</strong>
                        <div className="kv-home-leaderboard-meta">
                          <span>
                            <i className="bi bi-bag-check-fill" />
                            {formatCount(entry.totalOrders, locale)} {leaderboardOrderLabel}
                          </span>
                          <span>
                            <i className="bi bi-wallet-fill" />
                            {leaderboardDepositLabel}: {formatCurrency(entry.totalDeposit, locale)}
                          </span>
                        </div>
                      </div>
                    </article>
                  ))}
                </div>

                {currentLeaderboardUser ? (
                  <div className="kv-home-leaderboard-summary">
                    <i className="bi bi-person-check-fill" />
                    <span>
                      {leaderboardPositionPrefix} <strong>#{currentLeaderboardUser.rank}</strong> |{" "}
                      {formatCount(currentLeaderboardUser.totalOrders, locale)} {leaderboardOrderLabel} |{" "}
                      {leaderboardDepositLabel}: {formatCurrency(currentLeaderboardUser.totalDeposit, locale)}
                    </span>
                  </div>
                ) : null}
              </>
            )}
          </div>
        </section>
      </main>

      <AppBottomNav active="/" user={user} />
      <AiAssistant />
    </div>
  );
}


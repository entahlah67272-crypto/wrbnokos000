"use client";

import { useMemo } from "react";

export function SecurityTips({ user, connectedAccounts = [] }) {
  const securityTips = useMemo(() => {
    const tips = [];
    const hasFingerprint = connectedAccounts?.some(acc => acc.provider === "fingerprint" && acc.connected);
    const hasMultipleLoginMethods = connectedAccounts?.filter(acc => acc.connected).length > 1;
    const emailVerified = user?.emailVerified !== false;
    const hasPassword = connectedAccounts?.some(acc => acc.provider === "credentials" && acc.connected);

    // Tip 1: Email verification
    if (!emailVerified) {
      tips.push({
        id: "email-verify",
        icon: "bi-envelope-check",
        color: "danger",
        title: "Verifikasi Email",
        description: "Email kamu belum diverifikasi. Ini penting untuk keamanan akun.",
        priority: 1,
        action: "Periksa inbox email Anda atau minta link verifikasi baru"
      });
    }

    // Tip 2: Multiple login methods
    if (!hasMultipleLoginMethods) {
      tips.push({
        id: "multi-login",
        icon: "bi-shield-lock",
        color: "warning",
        title: "Hubungkan Metode Login Alternatif",
        description: "Hubungkan Google, Telegram, atau GitHub untuk keamanan ekstra dan akses yang lebih mudah.",
        priority: 2,
        action: "Tambahkan minimal satu metode login alternatif"
      });
    }

    // Tip 3: Biometric/Fingerprint
    if (!hasFingerprint && typeof window !== "undefined" && window.PublicKeyCredential) {
      tips.push({
        id: "fingerprint",
        icon: "bi-fingerprint",
        color: "info",
        title: "Aktifkan Fingerprint/Biometrik",
        description: "Gunakan sensor sidik jari untuk login yang lebih aman dan cepat tanpa perlu mengingat password.",
        priority: 3,
        action: "Daftar fingerprint di pengaturan keamanan"
      });
    }

    // Tip 4: Login history
    tips.push({
      id: "check-history",
      icon: "bi-clock-history",
      color: "secondary",
      title: "Pantau Riwayat Login",
      description: "Cek riwayat login Anda secara berkala untuk memastikan tidak ada akses mencurigakan.",
      priority: 4,
      action: "Lihat daftar login terakhir di bagian bawah profil"
    });

    // Tip 5: Password security
    if (hasPassword) {
      tips.push({
        id: "password-security",
        icon: "bi-key",
        color: "primary",
        title: "Jaga Keamanan Password",
        description: "Gunakan password yang kuat (minimal 12 karakter) dengan kombinasi huruf besar, kecil, angka, dan simbol.",
        priority: 5,
        action: "Ganti password secara berkala, minimal 3 bulan sekali"
      });
    }

    // Tip 6: Account status
    if (user?.status === "suspended") {
      tips.push({
        id: "account-status",
        icon: "bi-exclamation-triangle",
        color: "danger",
        title: "Akun Disuspend",
        description: "Akun Anda sedang tidak aktif. Hubungi dukungan pelanggan untuk informasi lebih lanjut.",
        priority: 0,
        action: "Hubungi tim support melalui halaman bantuan"
      });
    }

    return tips.sort((a, b) => a.priority - b.priority);
  }, [user, connectedAccounts]);

  const getColorClass = (color) => {
    const colorMap = {
      danger: "text-danger",
      warning: "text-warning",
      info: "text-info",
      primary: "text-primary",
      secondary: "text-secondary",
      success: "text-success"
    };
    return colorMap[color] || "text-primary";
  };

  const getBgColorClass = (color) => {
    const colorMap = {
      danger: "bg-danger bg-opacity-10",
      warning: "bg-warning bg-opacity-10",
      info: "bg-info bg-opacity-10",
      primary: "bg-primary bg-opacity-10",
      secondary: "bg-secondary bg-opacity-10",
      success: "bg-success bg-opacity-10"
    };
    return colorMap[color] || "bg-primary bg-opacity-10";
  };

  if (securityTips.length === 0) {
    return (
      <div className="card border-0 shadow-sm rounded-4 overflow-hidden bg-white p-4 text-center">
        <div className="mb-3">
          <i className="bi bi-shield-check text-success" style={{ fontSize: "2.5rem" }} />
        </div>
        <h4 className="h6 fw-bold mb-2">Akun Anda Aman!</h4>
        <p className="text-muted small mb-0">Tidak ada rekomendasi keamanan yang diperlukan saat ini. Terus jaga keamanan akun Anda dengan baik.</p>
      </div>
    );
  }

  return (
    <div className="card border-0 shadow-sm rounded-4 overflow-hidden bg-white">
      <div className="p-3 bg-light-subtle border-bottom">
        <h3 className="h6 fw-bold mb-0">
          <i className="bi bi-exclamation-diamond me-2" />
          Saran Keamanan Akun
        </h3>
        <small className="text-muted">Ikuti saran di bawah untuk meningkatkan keamanan akun Anda</small>
      </div>
      <div className="list-group list-group-flush">
        {securityTips.map((tip, index) => (
          <div key={tip.id} className={`list-group-item py-3 px-3 ${index < securityTips.length - 1 ? "border-light" : "border-0"}`}>
            <div className="d-flex gap-3">
              <div className={`rounded-circle d-flex align-items-center justify-content-center flex-shrink-0 ${getBgColorClass(tip.color)}`} style={{ width: "44px", height: "44px" }}>
                <i className={`bi ${tip.icon} ${getColorClass(tip.color)} fs-5`} />
              </div>
              <div className="flex-grow-1">
                <div className="d-flex align-items-start justify-content-between gap-2">
                  <div>
                    <h5 className="mb-1 fw-bold small">{tip.title}</h5>
                    <p className="text-muted mb-2" style={{ fontSize: "0.85rem" }}>{tip.description}</p>
                    <small className={`d-inline-block px-2 py-1 rounded bg-light text-muted border ${getColorClass(tip.color)}`}>
                      <i className="bi bi-lightbulb me-1" />
                      {tip.action}
                    </small>
                  </div>
                  {tip.priority === 0 && (
                    <span className="badge bg-danger text-white rounded-pill mt-1">URGENT</span>
                  )}
                </div>
              </div>
            </div>
          </div>
        ))}
      </div>
    </div>
  );
}

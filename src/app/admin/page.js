"use client";

import Image from "next/image";
import Link from "next/link";
import { useCallback, useEffect, useRef, useState } from "react";
import { useRouter } from "next/navigation";
import AdminSiteSettingsCard from "@/components/AdminSiteSettingsCard.jsx";
import { formatApiErrorMessage, parseJsonResponse } from "@/lib/api-error";
import { showConfirmAlert, showErrorAlert, showSuccessAlert } from "@/lib/sweetalert";
import { getMaskedTelegramIdMeta } from "@/lib/telegram-identity";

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

function formatDate(value) {
  if (!value) return "-";
  return new Date(value).toLocaleString("id-ID", {
    dateStyle: "medium",
    timeStyle: "short"
  });
}

function toBoolean(value) {
  if (value === true || value === 1) {
    return true;
  }

  const normalized = String(value || "").trim().toLowerCase();
  return normalized === "true" || normalized === "1" || normalized === "yes" || normalized === "on";
}

function normalizeTelegramOtp(value) {
  return String(value || "").replace(/\s+/g, "").trim();
}

function normalizeRole(role) {
  const normalized = String(role || "").toLowerCase();
  if (normalized === "admin") {
    return "admin";
  }

  if (normalized === "reseller") {
    return "reseller";
  }

  return "user";
}

function roleBadge(role) {
  const normalized = normalizeRole(role);
  if (normalized === "admin") {
    return { label: "Admin", className: "bg-danger-subtle text-danger-emphasis border border-danger-subtle" };
  }

  if (normalized === "reseller") {
    return { label: "Reseller", className: "bg-warning-subtle text-warning-emphasis border border-warning-subtle" };
  }

  return { label: "User", className: "bg-primary-subtle text-primary-emphasis border border-primary-subtle" };
}

export default function AdminPage() {
  const router = useRouter();

  const [activeTab, setActiveTab] = useState("overview");
  const [users, setUsers] = useState([]);
  const [me, setMe] = useState(null);
  const [topUpValues, setTopUpValues] = useState({});
  const [loading, setLoading] = useState(true);
  const [sidebarOpen, setSidebarOpen] = useState(false);
  const [siteSettings, setSiteSettings] = useState(null);
  const [importDbFile, setImportDbFile] = useState(null);
  const [exportingDb, setExportingDb] = useState(false);
  const [importingDb, setImportingDb] = useState(false);
  const [promos, setPromos] = useState([]);
  const [loadingPromos, setLoadingPromos] = useState(false);
  const [referralRewards, setReferralRewards] = useState([]);
  const [referralBonusInput, setReferralBonusInput] = useState(0);
  const [savingReferralBonus, setSavingReferralBonus] = useState(false);
  const [resellerRequests, setResellerRequests] = useState([]);
  const [reviewingResellerRequestId, setReviewingResellerRequestId] = useState("");
  const [promoForm, setPromoForm] = useState({
    code: "",
    discountPercent: 10,
    maxClaims: 0,
    oncePerUser: true,
    generateRandom: false
  });
  const [savingPromo, setSavingPromo] = useState(false);
  const [adminStats, setAdminStats] = useState({
    totalRevenue: 0,
    totalProfit: 0,
    totalUsers: 0,
    activeBalance: 0,
    dailyStats: []
  });
  const [backups, setBackups] = useState([]);
  const [loadingBackups, setLoadingBackups] = useState(false);
  const [restoringDb, setRestoringDb] = useState(false);
  const [loadingStats, setLoadingStats] = useState(true);
  const [mounted, setMounted] = useState(false);
  const [suspendingUserId, setSuspendingUserId] = useState(null);
  const [suspensionReason, setSuspensionReason] = useState("");
  const [showSuspensionModal, setShowSuspensionModal] = useState(false);
  const [selectedUserForSuspension, setSelectedUserForSuspension] = useState(null);
  const [searchQuery, setSearchQuery] = useState("");
  const [openActionUserId, setOpenActionUserId] = useState(null);
  const [telegramAccounts, setTelegramAccounts] = useState([]);
  const [loadingTelegram, setLoadingTelegram] = useState(false);
  const [telegramForm, setTelegramForm] = useState({
    phoneNumber: "",
    sessionString: "",
    otpCode: "",
    country: "Indonesia",
    countryId: "62",
    prefix: "62",
    isoCode: "id",
    price: 5000,
    twoFactorPassword: "",
    telegramId: ""
  });
  const [savingTelegram, setSavingTelegram] = useState(false);
  const [sendingTelegramOtp, setSendingTelegramOtp] = useState(false);
  const [verifyingTelegramSession, setVerifyingTelegramSession] = useState(false);
  const [telegramLoginSession, setTelegramLoginSession] = useState(null);
  const [showToggleTelegramModal, setShowToggleTelegramModal] = useState(false);
  const [selectedTelegramForToggle, setSelectedTelegramForToggle] = useState(null);
  const [toggleTelegramLoading, setToggleTelegramLoading] = useState(false);
  const [loadingTelegramError, setLoadingTelegramError] = useState(null);
  const [waBotStatus, setWaBotStatus] = useState(null);
  const [loadingWaBot, setLoadingWaBot] = useState(false);
  const [waBotActionLoading, setWaBotActionLoading] = useState("");
  const [waBotTestForm, setWaBotTestForm] = useState({
    target: "",
    message: "Halo, ini pesan test dari wa bot."
  });
  const [waPairingNumber, setWaPairingNumber] = useState("");
  const [waConnectionMethod, setWaConnectionMethod] = useState("QR");
  const [savingWaSettings, setSavingWaSettings] = useState(false);
  const importDbInputRef = useRef(null);
  const telegramAutoVerifyOtpRef = useRef("");
  const telegramFormIdMeta = getMaskedTelegramIdMeta(telegramForm.telegramId);

  useEffect(() => {
    setMounted(true);
  }, []);

  useEffect(() => {
    if (siteSettings) {
      setReferralBonusInput(Math.max(0, Math.floor(Number(siteSettings.referralBonusAmount) || 0)));
    }
  }, [siteSettings]);

  useEffect(() => {
    const otpCode = normalizeTelegramOtp(telegramForm.otpCode);
    if (
      activeTab !== "noktel" ||
      !telegramLoginSession?.id ||
      telegramLoginSession.requiresPassword ||
      telegramForm.sessionString ||
      verifyingTelegramSession ||
      savingTelegram ||
      otpCode.length < 5 ||
      otpCode.length > 8 ||
      !/^\d+$/.test(otpCode) ||
      telegramAutoVerifyOtpRef.current === otpCode
    ) {
      return;
    }

    const timer = window.setTimeout(() => {
      telegramAutoVerifyOtpRef.current = otpCode;
      verifyTelegramSession({ otpCode, showSuccess: true });
    }, 800);

    return () => window.clearTimeout(timer);
  }, [
    activeTab,
    savingTelegram,
    telegramForm.otpCode,
    telegramForm.sessionString,
    telegramLoginSession?.id,
    telegramLoginSession?.requiresPassword,
    verifyingTelegramSession
  ]);

  const loadAdminData = useCallback(async () => {
    setLoading(true);

    try {
      const meResponse = await fetch("/api/auth/me", { cache: "no-store" });
      if (meResponse.status === 401) {
        router.replace("/401", { scroll: false });
        return;
      }

      const meData = await meResponse.json();
      if (!meResponse.ok) {
        await showErrorAlert("Gagal memuat akun", meData.message || "Gagal memuat akun.");
        return;
      }

      if (meData.user?.role !== "admin") {
        router.replace("/403", { scroll: false });
        return;
      }

      setMe(meData.user);

      const [usersResponse, siteSettingsResponse, promoResponse, resellerResponse, referralResponse] = await Promise.all([
        fetch("/api/admin/users", { cache: "no-store" }),
        fetch("/api/admin/site-settings", { cache: "no-store" }),
        fetch("/api/admin/promo", { cache: "no-store" }),
        fetch("/api/admin/reseller-requests", { cache: "no-store" }),
        fetch("/api/admin/referrals", { cache: "no-store" })
      ]);

      const usersData = await usersResponse.json();
      if (usersResponse.status === 401) {
        router.replace("/401", { scroll: false });
        return;
      }

      if (usersResponse.status === 403) {
        router.replace("/403", { scroll: false });
        return;
      }

      if (!usersResponse.ok) {
        await showErrorAlert("Gagal memuat data user", usersData.message || "Gagal memuat data user.");
        return;
      }

      setUsers(usersData.users || []);

      const siteSettingsData = await siteSettingsResponse.json();
      if (siteSettingsResponse.ok && siteSettingsData?.siteSettings) {
        setSiteSettings(siteSettingsData.siteSettings);
        setWaConnectionMethod(siteSettingsData.siteSettings.waConnectionMethod || "QR");
        setWaPairingNumber(siteSettingsData.siteSettings.waPairingNumber || "");
      }

      const promoData = await promoResponse.json();
      if (promoResponse.ok && promoData?.promos) {
        setPromos(promoData.promos);
      }

      const resellerData = await resellerResponse.json();
      if (resellerResponse.ok && Array.isArray(resellerData?.requests)) {
        setResellerRequests(resellerData.requests);
      } else {
        setResellerRequests([]);
      }

      const referralData = await referralResponse.json();
      if (referralResponse.ok) {
        setReferralRewards(Array.isArray(referralData.rewards) ? referralData.rewards : []);
        setReferralBonusInput(Math.max(0, Math.floor(Number(referralData.referralBonusAmount) || 0)));
      } else {
        setReferralRewards([]);
      }

      // Load Stats
      setLoadingStats(true);
      const statsResponse = await fetch("/api/admin/stats", { cache: "no-store" });
      const statsData = await statsResponse.json();
      if (statsResponse.ok) {
        setAdminStats(statsData);
      }
      setLoadingStats(false);

      // Load Telegram Accounts
      try {
        const noktelResponse = await fetch("/api/admin/noktel", { cache: "no-store" });
        const noktelData = await noktelResponse.json();
        if (noktelResponse.ok && noktelData?.accounts) {
          setTelegramAccounts(noktelData.accounts);
          setLoadingTelegramError(null);
        } else {
          setLoadingTelegramError(noktelData?.message || "Gagal memuat akun Telegram Server 7.");
          setTelegramAccounts([]);
        }
      } catch (error) {
        setLoadingTelegramError("Error memuat akun Telegram Server 7: " + (error.message || "Unknown error"));
        setTelegramAccounts([]);
      }
    } catch {
      await showErrorAlert("Terjadi kesalahan", "Terjadi kesalahan saat memuat panel admin.");
    } finally {
      setLoading(false);
      setLoadingStats(false);
    }
  }, [router]);

  const loadBackups = useCallback(async (silent = false) => {
    if (!silent) {
      setLoadingBackups(true);
    }
    
    try {
      const response = await fetch("/api/admin/db/backups", { cache: "no-store" });
      const data = await response.json();
      if (response.ok && data?.backups) {
        setBackups(data.backups);
      }
    } catch {
      // Ignore background load error
    } finally {
      setLoadingBackups(false);
    }
  }, []);

  const loadWaBotStatus = useCallback(async (silent = false) => {
    if (!silent) {
      setLoadingWaBot(true);
    }

    try {
      const response = await fetch("/api/admin/wa-bot", { cache: "no-store" });
      const data = await parseJsonResponse(response);
      if (response.ok && data?.waBot) {
        setWaBotStatus(data.waBot);
      }
    } catch {
      if (!silent) {
        setWaBotStatus((prev) => prev || { status: "error" });
      }
    } finally {
      setLoadingWaBot(false);
    }
  }, []);

  useEffect(() => {
    loadAdminData();
    loadBackups();
  }, [loadAdminData, loadBackups]);

  useEffect(() => {
    if (activeTab !== "whatsapp") {
      return;
    }

    const initialTimer = window.setTimeout(() => {
      loadWaBotStatus();
    }, 0);
    const timer = window.setInterval(() => {
      loadWaBotStatus(true);
    }, 3000);

    return () => {
      window.clearTimeout(initialTimer);
      window.clearInterval(timer);
    };
  }, [activeTab, loadWaBotStatus]);

  function toggleSidebar() {
    setSidebarOpen((prev) => !prev);
  }

  function updateTopUpValue(userId, value) {
    setTopUpValues((prev) => ({
      ...prev,
      [userId]: value
    }));
  }

  async function handleTopUp(userId) {
    let rawValue = String(topUpValues[userId] || "").trim();
    if (!rawValue) {
      await showErrorAlert("Nominal kosong", "Silakan masukkan nominal top up.");
      return;
    }

    // Robust Indonesian number parsing
    let cleanedValue = rawValue.replace(/\s/g, "");
    if (cleanedValue.includes(".") && !cleanedValue.includes(",")) {
       // If dots exist but no commas, check if they look like thousands separators
       if (/\.\d{3}($|\.)/.test(cleanedValue)) {
         cleanedValue = cleanedValue.replace(/\./g, "");
       }
    } else if (cleanedValue.includes(",")) {
       // Indonesian decimal style
       cleanedValue = cleanedValue.replace(/\./g, "").replace(",", ".");
    }

    const amount = Math.floor(Number(cleanedValue));
    if (!Number.isFinite(amount) || amount === 0) {
      await showErrorAlert("Nominal tidak valid", "Nominal top up tidak valid atau nol.");
      return;
    }

    const targetUser = users.find((item) => item.id === userId);
    const confirmation = await showConfirmAlert({
      title: "Konfirmasi Top Up User?",
      text: `User: ${targetUser?.name || "-"} | Nominal: ${formatCurrency(amount)}`,
      confirmButtonText: "Ya, Top Up",
      cancelButtonText: "Batal"
    });
    if (!confirmation?.isConfirmed) {
      return;
    }

    const response = await fetch("/api/admin/users", {
      method: "POST",
      headers: {
        "Content-Type": "application/json"
      },
      body: JSON.stringify({ userId, amount })
    });

    const data = await response.json();
    if (!response.ok) {
      await showErrorAlert("Top up gagal", data.message || "Saldo user tidak bisa ditambah.");
      return;
    }

    await showSuccessAlert("Saldo berhasil ditambah", "Saldo user sudah diperbarui.");
    setTopUpValues((prev) => ({
      ...prev,
      [userId]: ""
    }));
    await loadAdminData();
  }

  async function handleSuspend(userId) {
    const targetUser = users.find((u) => u.id === userId);
    if (!targetUser) return;

    const isSuspended = String(targetUser.status || "").toLowerCase() === "suspended";
    
    if (isSuspended) {
      // If already suspended, directly reactivate
      const confirmation = await showConfirmAlert({
        title: "Aktifkan kembali user?",
        text: "User akan dapat login kembali dan mengakses akun mereka.",
        confirmButtonText: "Ya, Aktifkan",
        cancelButtonText: "Batal"
      });
      if (!confirmation.isConfirmed) {
        return;
      }

      setSuspendingUserId(userId);

      try {
        const response = await fetch(`/api/admin/users/${userId}`, {
          method: "PATCH",
          headers: {
            "Content-Type": "application/json"
          },
          body: JSON.stringify({ status: "active" })
        });

        const data = await response.json();
        if (!response.ok) {
          await showErrorAlert("Aktifkan user gagal", data.message || "User tidak bisa diaktifkan.");
          return;
        }

        await showSuccessAlert(
          "User diaktifkan",
          `Akun ${targetUser.email} sudah diaktifkan dan bisa login lagi.`
        );
        await loadAdminData();
      } finally {
        setSuspendingUserId(null);
      }
    } else {
      // If not suspended, show modal to input reason
      setSelectedUserForSuspension(targetUser);
      setSuspensionReason("");
      setShowSuspensionModal(true);
    }
  }

  async function handleConfirmSuspension() {
    if (!selectedUserForSuspension) return;

    const reason = suspensionReason.trim();
    if (!reason) {
      await showErrorAlert("Alasan diperlukan", "Silakan masukkan alasan suspend.");
      return;
    }

    setSuspendingUserId(selectedUserForSuspension.id);
    setShowSuspensionModal(false);

    try {
      const response = await fetch(`/api/admin/users/${selectedUserForSuspension.id}`, {
        method: "PATCH",
        headers: {
          "Content-Type": "application/json"
        },
        body: JSON.stringify({ 
          status: "suspended",
          reason: reason
        })
      });

      const data = await response.json();
      if (!response.ok) {
        await showErrorAlert("Suspend user gagal", data.message || "User tidak bisa disuspend.");
        return;
      }

      await showSuccessAlert(
        "User disuspend",
        `Akun ${selectedUserForSuspension.email} sudah disuspend.\n\nAlasan: ${reason}`
      );
      await loadAdminData();
    } finally {
      setSuspendingUserId(null);
      setSelectedUserForSuspension(null);
      setSuspensionReason("");
    }
  }

  async function handleDelete(userId) {
    const confirmation = await showConfirmAlert({
      title: "Hapus user?",
      text: "Akun user, sesi login, dan data pembeliannya akan ikut dihapus.",
      confirmButtonText: "Ya, hapus",
      cancelButtonText: "Batal"
    });
    if (!confirmation.isConfirmed) {
      return;
    }

    const response = await fetch(`/api/admin/users/${userId}`, {
      method: "DELETE"
    });

    const data = await response.json();
    if (!response.ok) {
      await showErrorAlert("Hapus user gagal", data.message || "User tidak bisa dihapus.");
      return;
    }

    await showSuccessAlert("User dihapus", "Akun user berhasil dihapus dari sistem.");
    await loadAdminData();
  }

  async function handleLogout() {
    const confirmation = await showConfirmAlert({
      title: "Keluar dari panel admin?",
      text: "Sesi admin akan diakhiri.",
      confirmButtonText: "Ya, Keluar",
      cancelButtonText: "Batal"
    });
    if (!confirmation?.isConfirmed) {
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

  async function handleExportDb() {
    setExportingDb(true);

    try {
      const response = await fetch("/api/admin/db", {
        method: "GET",
        cache: "no-store"
      });

      if (response.status === 401) {
        router.replace("/401", { scroll: false });
        return;
      }

      if (response.status === 403) {
        router.replace("/403", { scroll: false });
        return;
      }

      if (!response.ok) {
        const data = await parseJsonResponse(response);
        await showErrorAlert("Export database gagal", formatApiErrorMessage(data, "Gagal export database."));
        return;
      }

      const blob = await response.blob();
      const disposition = response.headers.get("content-disposition") || "";
      const fileNameMatch = disposition.match(/filename=\"?([^\";]+)\"?/i);
      const fileName = fileNameMatch?.[1] || `db-backup-${Date.now()}.zip`;

      const downloadUrl = window.URL.createObjectURL(blob);
      const anchor = document.createElement("a");
      anchor.href = downloadUrl;
      anchor.download = fileName;
      document.body.appendChild(anchor);
      anchor.click();
      anchor.remove();
      window.URL.revokeObjectURL(downloadUrl);

      await showSuccessAlert("Export berhasil", "Backup database berhasil diunduh dalam format ZIP.");
    } catch {
      await showErrorAlert("Export database gagal", "Terjadi kesalahan saat menyiapkan file export.");
    } finally {
      setExportingDb(false);
    }
  }

  async function handleImportDb() {
    if (!importDbFile) {
      await showErrorAlert("File belum dipilih", "Pilih file db.json atau db-backup.zip terlebih dahulu.");
      return;
    }

    const confirmation = await showConfirmAlert({
      title: "Import database sekarang?",
      text: "Import akan menimpa data database saat ini. Pastikan file yang diupload benar.",
      confirmButtonText: "Ya, Import",
      cancelButtonText: "Batal"
    });
    if (!confirmation?.isConfirmed) {
      return;
    }

    setImportingDb(true);

    try {
      const formData = new FormData();
      formData.append("file", importDbFile);

      const response = await fetch("/api/admin/db", {
        method: "POST",
        body: formData
      });
      const data = await parseJsonResponse(response);

      if (response.status === 401) {
        router.replace("/401", { scroll: false });
        return;
      }

      if (response.status === 403) {
        router.replace("/403", { scroll: false });
        return;
      }

      if (!response.ok) {
        await showErrorAlert("Import database gagal", formatApiErrorMessage(data, "Gagal import database."));
        return;
      }

      setImportDbFile(null);
      if (importDbInputRef.current) {
        importDbInputRef.current.value = "";
      }

      await showSuccessAlert("Import berhasil", data?.message || "Database berhasil diimport.");
      await loadAdminData();
      await loadBackups();
    } catch {
      await showErrorAlert("Import database gagal", "Terjadi kesalahan saat mengirim file import.");
    } finally {
      setImportingDb(false);
    }
  }

  async function handleRestoreDb(filename) {
    const confirmation = await showConfirmAlert({
      title: "Restore database dengan file ini?",
      text: `File: ${filename}\n\nPERINGATAN: Seluruh database saat ini akan diganti dengan data dari backup ini.`,
      confirmButtonText: "Ya, Restore Sekarang",
      cancelButtonText: "Batal"
    });
    if (!confirmation?.isConfirmed) {
      return;
    }

    setRestoringDb(true);

    try {
      const response = await fetch("/api/admin/db/backups", {
        method: "POST",
        headers: {
          "Content-Type": "application/json"
        },
        body: JSON.stringify({ filename })
      });
      const data = await response.json();

      if (!response.ok) {
        await showErrorAlert("Restore gagal", data.message || "Gagal restore database.");
        return;
      }

      await showSuccessAlert("Restore berhasil!", "Database telah dikembalikan ke versi backup yang dipilih.");
      await loadAdminData();
      await loadBackups(true);
    } catch {
      await showErrorAlert("Restore gagal", "Terjadi kesalahan saat proses restore.");
    } finally {
      setRestoringDb(false);
    }
  }

  async function handlePromoSubmit(e) {
    if (e) e.preventDefault();

    if (!promoForm.code && !promoForm.generateRandom) {
      await showErrorAlert("Input tidak lengkap", "Kode promo wajib diisi atau pilih generate random.");
      return;
    }

    setSavingPromo(true);
    try {
      const response = await fetch("/api/admin/promo", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(promoForm)
      });
      const data = await parseJsonResponse(response);

      if (!response.ok) {
        await showErrorAlert("Gagal simpan", data.message || "Gagal membuat kode promo.");
        return;
      }

      await showSuccessAlert("Berhasil", "Kode promo berhasil dibuat.");
      setPromoForm({
        code: "",
        discountPercent: 10,
        maxClaims: 0,
        oncePerUser: true,
        generateRandom: false
      });
      await loadAdminData();
    } catch {
      await showErrorAlert("Error", "Gagal memproses request.");
    } finally {
      setSavingPromo(false);
    }
  }

  async function handleReferralBonusSave(event) {
    event.preventDefault();

    setSavingReferralBonus(true);
    try {
      const response = await fetch("/api/admin/referrals", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          referralBonusAmount: Math.max(0, Math.floor(Number(referralBonusInput) || 0))
        })
      });
      const data = await response.json();

      if (!response.ok) {
        await showErrorAlert("Gagal simpan bonus referral", data.message || "Bonus referral belum bisa disimpan.");
        return;
      }

      setReferralRewards(Array.isArray(data.rewards) ? data.rewards : []);
      setReferralBonusInput(Math.max(0, Math.floor(Number(data.referralBonusAmount) || 0)));
      setSiteSettings((prev) => ({
        ...(prev || {}),
        referralBonusAmount: Math.max(0, Math.floor(Number(data.referralBonusAmount) || 0))
      }));
      await showSuccessAlert("Bonus referral disimpan", data.message || "Pengaturan bonus referral berhasil diperbarui.");
    } catch {
      await showErrorAlert("Terjadi kesalahan", "Pengaturan bonus referral belum bisa disimpan saat ini.");
    } finally {
      setSavingReferralBonus(false);
    }
  }

  async function handleTogglePromo(id, isActive) {
    try {
      const response = await fetch("/api/admin/promo", {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ id, isActive })
      });
      if (response.ok) {
        setPromos((prev) => prev.map((p) => (p.id === id ? { ...p, isActive } : p)));
      }
    } catch {
      /* ignore */
    }
  }

  async function handleDeletePromo(id) {
    const confirm = await showConfirmAlert({
      title: "Hapus kode promo?",
      text: "Data ini akan dihapus permanen.",
      confirmButtonText: "Ya, Hapus",
      cancelButtonText: "Batal"
    });
    if (!confirm.isConfirmed) return;

    try {
      const response = await fetch(`/api/admin/promo?id=${id}`, {
        method: "DELETE"
      });
      if (response.ok) {
        setPromos((prev) => prev.filter((p) => p.id !== id));
        await showSuccessAlert("Terhapus", "Kode promo berhasil dihapus.");
      }
    } catch {
      /* ignore */
    }
  }

  async function handleWaBotAction(action) {
    setWaBotActionLoading(action);

    try {
      const response = await fetch("/api/admin/wa-bot", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ action })
      });
      const data = await parseJsonResponse(response);

      if (data?.waBot) {
        setWaBotStatus(data.waBot);
      }

      if (!response.ok) {
        await showErrorAlert("wa bot gagal", data.message || "wa bot belum bisa diproses.");
        return;
      }

      await showSuccessAlert("wa bot", data.message || "Perintah wa bot diproses.");
      await loadWaBotStatus(true);
    } catch {
      await showErrorAlert("wa bot error", "Terjadi kesalahan saat menghubungi wa bot.");
    } finally {
      setWaBotActionLoading("");
    }
  }

  async function handleSaveWaSettings() {
    setSavingWaSettings(true);
    try {
      const response = await fetch("/api/admin/site-settings", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          waConnectionMethod,
          waPairingNumber
        })
      });
      const data = await response.json();
      if (response.ok) {
        await showSuccessAlert("Berhasil", "Pengaturan wa bot disimpan.");
        setSiteSettings(data.siteSettings);
      } else {
        await showErrorAlert("Gagal", data.message || "Gagal menyimpan pengaturan.");
      }
    } catch {
      await showErrorAlert("Error", "Gagal menyimpan pengaturan.");
    } finally {
      setSavingWaSettings(false);
    }
  }

  async function handleWaBotTestSend(event) {
    event.preventDefault();
    const target = String(waBotTestForm.target || "").trim();
    const message = String(waBotTestForm.message || "").trim();

    if (!target || !message) {
      await showErrorAlert("Data test kosong", "Isi nomor WhatsApp tujuan dan pesan test dulu.");
      return;
    }

    setWaBotActionLoading("send-test");

    try {
      const response = await fetch("/api/admin/wa-bot", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          action: "send-test",
          target,
          message
        })
      });
      const data = await parseJsonResponse(response);

      if (data?.waBot) {
        setWaBotStatus(data.waBot);
      }

      if (!response.ok) {
        await showErrorAlert("Test WA gagal", data.message || "Pesan test belum bisa dikirim.");
        return;
      }

      await showSuccessAlert("Test WA terkirim", data.message || "Pesan test berhasil dikirim.");
    } catch {
      await showErrorAlert("Test WA error", "Terjadi kesalahan saat mengirim pesan test.");
    } finally {
      setWaBotActionLoading("");
    }
  }

  async function handleSendTelegramOtp() {
    const phoneNumber = String(telegramForm.phoneNumber || "").trim();
    if (!phoneNumber) {
      await showErrorAlert("Nomor kosong", "Masukkan nomor Telegram dulu.");
      return;
    }

    setSendingTelegramOtp(true);
    telegramAutoVerifyOtpRef.current = "";
    try {
      const response = await fetch("/api/admin/noktel/session/send-code", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ phoneNumber })
      });
      const data = await parseJsonResponse(response);

      if (!response.ok) {
        await showErrorAlert("Gagal kirim OTP", data.message || "Telegram tidak bisa mengirim OTP.");
        return;
      }

      setTelegramLoginSession({
        id: data.loginSessionId,
        expiresAt: data.expiresAt,
        isCodeViaApp: data.isCodeViaApp,
        requiresPassword: false
      });
      setTelegramForm((prev) => ({
        ...prev,
        phoneNumber: data.phoneNumber || prev.phoneNumber,
        sessionString: "",
        otpCode: "",
        telegramId: ""
      }));
      await showSuccessAlert("OTP dikirim", data.message || "Cek kode OTP dari Telegram.");
    } catch {
      await showErrorAlert("Gagal kirim OTP", "Terjadi kesalahan saat meminta OTP Telegram.");
    } finally {
      setSendingTelegramOtp(false);
    }
  }

  async function verifyTelegramSession(options = {}) {
    const otpCode = normalizeTelegramOtp(options.otpCode ?? telegramForm.otpCode);
    const twoFactorPassword = String((options.twoFactorPassword ?? telegramForm.twoFactorPassword) || "").trim();
    const showSuccess = options.showSuccess !== false;

    if (telegramForm.sessionString) {
      return {
        success: true,
        sessionString: telegramForm.sessionString,
        phoneNumber: telegramForm.phoneNumber,
        hasPassword: Boolean(telegramForm.twoFactorPassword)
      };
    }

    if (!telegramLoginSession?.id) {
      await showErrorAlert("OTP belum dikirim", "Klik Kirim OTP dulu supaya session bisa dibuat otomatis.");
      return { success: false };
    }

    if (!telegramLoginSession.requiresPassword && !otpCode) {
      await showErrorAlert("OTP kosong", "Masukkan OTP real yang diterima dari Telegram.");
      return { success: false };
    }

    if (telegramLoginSession.requiresPassword && !twoFactorPassword) {
      await showErrorAlert("Password 2FA kosong", "Masukkan password 2FA akun Telegram untuk membuat session.");
      return { success: false };
    }

    setVerifyingTelegramSession(true);
    try {
      const verifyResponse = await fetch("/api/admin/noktel/session/verify", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          loginSessionId: telegramLoginSession.id,
          otpCode,
          twoFactorPassword
        })
      });
      const verifyData = await parseJsonResponse(verifyResponse);

      if (verifyResponse.status === 409 && verifyData?.requiresPassword) {
        setTelegramLoginSession((prev) => ({
          ...prev,
          requiresPassword: true,
          passwordHint: verifyData.passwordHint || ""
        }));
        await showErrorAlert("Password 2FA diperlukan", verifyData.message || "Masukkan password 2FA akun Telegram.");
        return { success: false, requiresPassword: true };
      }

      if (!verifyResponse.ok) {
        await showErrorAlert("Verifikasi gagal", verifyData.message || "OTP Telegram tidak bisa diverifikasi.");
        return { success: false };
      }

      const sessionString = String(verifyData.sessionString || "").trim();
      const telegramId = String(verifyData.telegramId || "").trim();
      if (!sessionString) {
        await showErrorAlert("Session kosong", "OTP berhasil diverifikasi, tetapi session string belum diterima.");
        return { success: false };
      }

      const verifiedPhoneNumber = verifyData.phoneNumber || telegramForm.phoneNumber;
      const hasPassword = Boolean(verifyData.hasPassword || twoFactorPassword);
      setTelegramForm((prev) => ({
        ...prev,
        phoneNumber: verifiedPhoneNumber,
        otpCode,
        sessionString,
        twoFactorPassword: hasPassword ? prev.twoFactorPassword : "",
        telegramId
      }));
      setTelegramLoginSession((prev) => ({
        ...prev,
        status: "verified",
        hasPassword,
        requiresPassword: false
      }));

      if (showSuccess) {
        await showSuccessAlert("Session terisi", "Session string Server 7 sudah otomatis masuk ke form.");
      }

      return {
        success: true,
        sessionString,
        phoneNumber: verifiedPhoneNumber,
        hasPassword,
        telegramId
      };
    } catch {
      await showErrorAlert("Error", "Gagal memverifikasi OTP Telegram.");
      return { success: false };
    } finally {
      setVerifyingTelegramSession(false);
    }
  }

  async function handleTelegramSubmit(e) {
    if (e) e.preventDefault();

    if (!telegramForm.phoneNumber) {
      await showErrorAlert("Input tidak lengkap", "Nomor telepon wajib diisi.");
      return;
    }

    if (!telegramForm.sessionString && !telegramLoginSession?.id) {
      await showErrorAlert("OTP belum dikirim", "Klik Kirim OTP dulu supaya session string dibuat otomatis.");
      return;
    }

    if (!telegramForm.sessionString && !telegramLoginSession?.requiresPassword && !telegramForm.otpCode) {
      await showErrorAlert("OTP kosong", "Masukkan OTP real yang diterima dari Telegram.");
      return;
    }

    setSavingTelegram(true);
    try {
      let sessionString = telegramForm.sessionString;
      let verifiedPhoneNumber = telegramForm.phoneNumber;
      let hasPassword = Boolean(telegramForm.twoFactorPassword);
      let telegramId = telegramForm.telegramId;

      if (!sessionString) {
        const verifyResult = await verifyTelegramSession({ showSuccess: false });
        if (!verifyResult?.success) {
          return;
        }

        sessionString = verifyResult.sessionString;
        verifiedPhoneNumber = verifyResult.phoneNumber || verifiedPhoneNumber;
        hasPassword = Boolean(verifyResult.hasPassword);
        telegramId = verifyResult.telegramId || telegramId;
      }

      const response = await fetch("/api/admin/noktel", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          ...telegramForm,
          phoneNumber: verifiedPhoneNumber,
          sessionString,
          telegramId,
          twoFactorPassword: hasPassword ? telegramForm.twoFactorPassword : ""
        })
      });
      const data = await parseJsonResponse(response);

      if (!response.ok) {
        await showErrorAlert("Gagal simpan", data.message || "Gagal menambahkan akun Telegram.");
        return;
      }

      await showSuccessAlert("Berhasil", "Akun Telegram berhasil ditambahkan.");
      setTelegramForm({
        phoneNumber: "",
        sessionString: "",
        otpCode: "",
        country: "Indonesia",
        countryId: "62",
        prefix: "62",
        isoCode: "id",
        price: 5000,
        twoFactorPassword: "",
        telegramId: ""
      });
      telegramAutoVerifyOtpRef.current = "";
      setTelegramLoginSession(null);
      await loadAdminData();
    } catch {
      await showErrorAlert("Error", "Gagal memproses request.");
    } finally {
      setSavingTelegram(false);
    }
  }

  async function handleToggleTelegram(account) {
    setSelectedTelegramForToggle(account);
    setShowToggleTelegramModal(true);
  }

  async function handleSaveToggleTelegram(isActive) {
    if (!selectedTelegramForToggle) return;
    
    setToggleTelegramLoading(true);
    try {
      const response = await fetch("/api/admin/noktel", {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ id: selectedTelegramForToggle.id, isActive })
      });
      const data = await response.json();
      
      if (response.ok) {
        setTelegramAccounts((prev) => prev.map((a) => (a.id === selectedTelegramForToggle.id ? { ...a, isActive } : a)));
        await showSuccessAlert(
          "Berhasil",
          `Akun ${selectedTelegramForToggle.phoneNumber} ${isActive ? "diaktifkan" : "dinonaktifkan"}.`
        );
        setShowToggleTelegramModal(false);
        setSelectedTelegramForToggle(null);
      } else {
        await showErrorAlert("Gagal", data.message || "Gagal mengubah status akun.");
      }
    } catch (error) {
      await showErrorAlert("Error", "Gagal mengubah status: " + error.message);
    } finally {
      setToggleTelegramLoading(false);
    }
  }

  async function handleDeleteTelegram(id) {
    const confirm = await showConfirmAlert({
      title: "Hapus akun Telegram?",
      text: "Data ini akan dihapus permanen dari Server 7.",
      confirmButtonText: "Ya, Hapus",
      cancelButtonText: "Batal"
    });
    if (!confirm.isConfirmed) return;

    try {
      const response = await fetch(`/api/admin/noktel?id=${id}`, {
        method: "DELETE"
      });
      if (response.ok) {
        setTelegramAccounts((prev) => prev.filter((a) => a.id !== id));
        await showSuccessAlert("Terhapus", "Akun Telegram berhasil dihapus.");
      }
    } catch {
      /* ignore */
    }
  }

  async function handleReviewResellerRequest(requestId, action) {
    const normalizedAction = String(action || "").toLowerCase();
    if (normalizedAction !== "approve" && normalizedAction !== "reject") {
      return;
    }

    const confirmation = await showConfirmAlert({
      title: normalizedAction === "approve" ? "Setujui pengajuan reseller?" : "Tolak pengajuan reseller?",
      text:
        normalizedAction === "approve"
          ? "User akan langsung mendapatkan role reseller."
          : "Pengajuan akan ditandai sebagai ditolak.",
      confirmButtonText: normalizedAction === "approve" ? "Ya, Setujui" : "Ya, Tolak",
      cancelButtonText: "Batal"
    });
    if (!confirmation?.isConfirmed) {
      return;
    }

    let reviewNote = "";
    if (normalizedAction === "reject" && typeof window !== "undefined") {
      reviewNote = String(window.prompt("Catatan penolakan (opsional):", "") || "").trim();
    }

    setReviewingResellerRequestId(requestId);
    try {
      const response = await fetch("/api/admin/reseller-requests", {
        method: "PATCH",
        headers: {
          "Content-Type": "application/json"
        },
        body: JSON.stringify({
          requestId,
          action: normalizedAction,
          reviewNote
        })
      });
      const data = await parseJsonResponse(response);

      if (!response.ok) {
        await showErrorAlert("Gagal memproses", formatApiErrorMessage(data, "Pengajuan reseller tidak bisa diproses."));
        return;
      }

      await showSuccessAlert(
        "Berhasil",
        normalizedAction === "approve" ? "Pengajuan reseller disetujui." : "Pengajuan reseller ditolak."
      );
      await loadAdminData();
    } catch {
      await showErrorAlert("Terjadi kesalahan", "Tidak bisa memproses pengajuan reseller.");
    } finally {
      setReviewingResellerRequestId("");
    }
  }

  function formatSize(bytes) {
    if (!bytes) {
      return "0 KB";
    }
    const kb = bytes / 1024;
    return kb < 1024 ? `${kb.toFixed(1)} KB` : `${(kb / 1024).toFixed(2)} MB`;
  }

  const filteredUsers = users.filter(user => 
    user.email.toLowerCase().includes(searchQuery.toLowerCase()) || 
    (user.name && user.name.toLowerCase().includes(searchQuery.toLowerCase())) ||
    (user.referralCode && user.referralCode.toLowerCase().includes(searchQuery.toLowerCase()))
  );
  const pendingResellerCount = resellerRequests.filter((item) => String(item?.status || "").toLowerCase() === "pending").length;
  const referralTotalBonus = referralRewards.reduce((sum, reward) => sum + (Number(reward.bonusAmount) || 0), 0);
  const referralReferrerCount = new Set(referralRewards.map((reward) => reward.referrerId).filter(Boolean)).size;
  const chartHasRevenue = adminStats.dailyStats.some((item) => Number(item.revenue) > 0);
  const waStatus = String(waBotStatus?.status || "disconnected").toLowerCase();
  const waStatusLabel = {
    connected: "Connected",
    synchronizing: "Sinkronisasi",
    awaiting_scan: "Menunggu Scan",
    connecting: "Connecting",
    disconnected: "Disconnected",
    error: "Error"
  }[waStatus] || waStatus;
  const waStatusBadge =
    waStatus === "connected"
      ? "bg-success"
      : waStatus === "awaiting_scan"
        ? "bg-warning text-dark"
        : waStatus === "connecting" || waStatus === "synchronizing"
          ? "bg-primary"
          : "bg-secondary";

  if (!mounted) return null;

  return (
    <div className="kv-admin-body">
      <div className={`kv-sidebar-backdrop ${sidebarOpen ? "show" : ""}`} onClick={toggleSidebar} />

      <aside className={`kv-sidebar ${sidebarOpen ? "show" : ""}`}>
        <button type="button" className="kv-sidebar-close" onClick={toggleSidebar}>
          <i className="bi bi-x-lg" />
        </button>

        <Link href="/dashboard" className="kv-logo" scroll={false}>
          <Image
            src={siteSettings?.logoUrl || "/site-logo.jpg"}
            alt="Logo"
            width={32}
            height={32}
            unoptimized
            style={{ height: "32px", width: "auto", borderRadius: "4px" }}
          />
          <span className="text-truncate">{siteSettings?.siteName || "ARYANOKOS"}</span>
        </Link>

        <ul className="kv-nav-list">
          <li className="kv-sidebar-item">
            <button 
              type="button" 
              className={`kv-nav-link border-0 w-100 text-start bg-transparent ${activeTab === "overview" ? "active" : ""}`}
              onClick={() => { setActiveTab("overview"); setSidebarOpen(false); }}
            >
              <i className="bi bi-grid-1x2-fill" />
              Ringkasan
            </button>
          </li>
          <li className="kv-sidebar-item">
            <button 
              type="button" 
              className={`kv-nav-link border-0 w-100 text-start bg-transparent ${activeTab === "users" ? "active" : ""}`}
              onClick={() => { setActiveTab("users"); setSidebarOpen(false); }}
            >
              <i className="bi bi-people-fill" />
              Daftar User
            </button>
          </li>
          <li className="kv-sidebar-item">
            <button
              type="button"
              className={`kv-nav-link border-0 w-100 text-start bg-transparent ${activeTab === "reseller" ? "active" : ""}`}
              onClick={() => { setActiveTab("reseller"); setSidebarOpen(false); }}
            >
              <i className="bi bi-key-fill" />
              Reseller
              {pendingResellerCount > 0 ? (
                <span className="badge rounded-pill bg-warning text-dark ms-2">{pendingResellerCount}</span>
              ) : null}
            </button>
          </li>
          <li className="kv-sidebar-item">
            <button 
              type="button" 
              className={`kv-nav-link border-0 w-100 text-start bg-transparent ${activeTab === "settings" ? "active" : ""}`}
              onClick={() => { setActiveTab("settings"); setSidebarOpen(false); }}
            >
              <i className="bi bi-gear-fill" />
              Pengaturan
            </button>
          </li>
          <li className="kv-sidebar-item">
            <button 
              type="button" 
              className={`kv-nav-link border-0 w-100 text-start bg-transparent ${activeTab === "promo" ? "active" : ""}`}
              onClick={() => { setActiveTab("promo"); setSidebarOpen(false); }}
            >
              <i className="bi bi-ticket-perforated-fill" />
              Kode Promo
            </button>
          </li>
          <li className="kv-sidebar-item">
            <button
              type="button"
              className={`kv-nav-link border-0 w-100 text-start bg-transparent ${activeTab === "referrals" ? "active" : ""}`}
              onClick={() => { setActiveTab("referrals"); setSidebarOpen(false); }}
            >
              <i className="bi bi-gift-fill" />
              Referral
            </button>
          </li>
          <li className="kv-sidebar-item">
            <button 
              type="button" 
              className={`kv-nav-link border-0 w-100 text-start bg-transparent ${activeTab === "maintenance" ? "active" : ""}`}
              onClick={() => { setActiveTab("maintenance"); setSidebarOpen(false); }}
            >
              <i className="bi bi-tools" />
              Database
            </button>
          </li>
          <li className="kv-sidebar-item">
            <button 
              type="button" 
              className={`kv-nav-link border-0 w-100 text-start bg-transparent ${activeTab === "noktel" ? "active" : ""}`}
              onClick={() => { setActiveTab("noktel"); setSidebarOpen(false); }}
            >
              <i className="bi bi-telegram" />
              Server 7 (Telegram)
            </button>
          </li>
          <li className="kv-sidebar-item">
            <button
              type="button"
              className={`kv-nav-link border-0 w-100 text-start bg-transparent ${activeTab === "whatsapp" ? "active" : ""}`}
              onClick={() => { setActiveTab("whatsapp"); setSidebarOpen(false); }}
            >
              <i className="bi bi-whatsapp" />
              wa bot
            </button>
          </li>
          <hr className="my-2 opacity-10 border-light" />
          <li className="kv-sidebar-item">
            <Link href="/admin/analytics" className="kv-nav-link" scroll={false}>
              <i className="bi bi-graph-up" />
              Analytics
            </Link>
          </li>
          <li className="kv-sidebar-item">
            <Link href="/admin/blog" className="kv-nav-link" scroll={false}>
              <i className="bi bi-journal-richtext" />
              Blog Post
            </Link>
          </li>
          <li className="kv-sidebar-item">
            <Link href="/dashboard" className="kv-nav-link" scroll={false}>
              <i className="bi bi-phone-fill" />
              Sisi Pengguna
            </Link>
          </li>
        </ul>

        <div className="kv-sidebar-footer">
          <div className="kv-sidebar-user">
            <strong className="text-truncate">{me?.name || "Admin"}</strong>
            <span className="text-truncate">{me?.email || "admin@aryashop.local"}</span>
          </div>
          <button type="button" className="kv-btn kv-btn-primary kv-btn-full" onClick={handleLogout}>
            Logout
          </button>
        </div>
      </aside>

      <main className="kv-main">
        <header className="kv-topbar">
          <div className="d-flex align-items-center gap-2 gap-md-3 kv-admin-title-wrap">
            <button type="button" className="kv-menu-toggle d-block d-lg-none" onClick={toggleSidebar}>
              <i className="bi bi-list" />
            </button>
            <div>
              <h1 className="kv-page-title fs-4 fs-md-3">
                {activeTab === "overview" && "Admin Dashboard"}
                {activeTab === "users" && "Managemen Pengguna"}
                {activeTab === "reseller" && "Approval Reseller"}
                {activeTab === "settings" && "Setelan Aplikasi"}
                {activeTab === "promo" && "Manajemen Kode Promo"}
                {activeTab === "referrals" && "Program Referral"}
                {activeTab === "maintenance" && "Panel Database"}
                {activeTab === "noktel" && "Server 7 (Nokos Telegram)"}
                {activeTab === "whatsapp" && "wa bot"}
              </h1>
              <p className="kv-page-subtitle d-none d-sm-block">Semua kontrol {siteSettings?.siteName || "ARYANOKOS"} ada di sini.</p>
            </div>
          </div>

          <div className="kv-user-info p-2 p-md-3">
            <div className="kv-user-avatar" style={{ width: "32px", height: "32px", fontSize: "0.8rem" }}>
              {me?.avatarUrl ? (
                <img src={me.avatarUrl} alt="Me" style={{ width: "100%", height: "100%", objectFit: "cover" }} />
              ) : (
                String(me?.name || "AD").slice(0, 2).toUpperCase()
              )}
            </div>
            <div className="d-none d-md-block">
              <strong>{me?.name || "Admin"}</strong>
              <div className="kv-page-subtitle" style={{ fontSize: "0.65rem" }}>Administrator</div>
            </div>
          </div>
        </header>

        {activeTab === "overview" && (
          <div className="fade-in">
            <div className="row g-2 g-md-3 mb-4">
              <div className="col-12 col-sm-6 col-xl-4">
                <div className="kv-stat-card-modern kv-stat-card-green p-3 p-md-4">
                  <div className="kv-stat-modern-head">
                    <i className="bi bi-wallet2" />
                    <span>Total Omset</span>
                  </div>
                  <div className="kv-stat-modern-value fs-3 fs-md-2">
                    {loadingStats ? "..." : formatCurrency(adminStats.totalRevenue)}
                  </div>
                  <div className="kv-stat-modern-footer">Akumulasi seluruh penjualan</div>
                </div>
              </div>
              <div className="col-12 col-sm-6 col-xl-4">
                <div className="kv-stat-card-modern kv-stat-card-indigo p-3 p-md-4">
                  <div className="kv-stat-modern-head">
                    <i className="bi bi-graph-up-arrow" />
                    <span>Total Profit</span>
                  </div>
                  <div className="kv-stat-modern-value fs-3 fs-md-2">
                    {loadingStats ? "..." : formatCurrency(adminStats.totalProfit)}
                  </div>
                  <div className="kv-stat-modern-desc">Estimasi profit 20% margin</div>
                </div>
              </div>
              <div className="col-12 col-sm-6 col-xl-4">
                <div className="kv-stat-card-modern kv-stat-card-dark p-3 p-md-4">
                  <div className="kv-stat-modern-head">
                    <i className="bi bi-people" />
                    <span>Total Users</span>
                  </div>
                  <div className="kv-stat-modern-value fs-3 fs-md-2">{users.length}</div>
                  <div className="kv-stat-modern-desc">Pengguna dalam database</div>
                </div>
              </div>
            </div>

            <div className="row g-3">
              <div className="col-12 col-xl-8">
                <div className="kv-card h-100 overflow-hidden">
                  <div className="kv-card-header p-3 border-bottom d-flex justify-content-between align-items-center">
                    <div>
                      <div className="kv-card-title">Grafik Pendapatan</div>
                      <div className="kv-card-subtitle">Tren omset 7 hari terakhir.</div>
                    </div>
                  </div>
                  <div className="kv-chart-container p-2 p-md-3">
                    {loadingStats ? (
                      <div className="text-center py-5 text-muted">Memuat grafik...</div>
                    ) : adminStats.dailyStats.length > 1 && chartHasRevenue ? (
                      <div className="kv-mini-chart-wrap">
                        <svg viewBox="0 0 700 200" className="kv-svg-chart">
                          <defs>
                            <linearGradient id="chartGradient" x1="0%" y1="0%" x2="0%" y2="100%">
                              <stop offset="0%" stopColor="rgba(var(--accent-rgb), 0.2)" />
                              <stop offset="100%" stopColor="rgba(var(--accent-rgb), 0)" />
                            </linearGradient>
                          </defs>
                          {(() => {
                            const maxVal = Math.max(...adminStats.dailyStats.map(s => s.revenue), 1000);
                            const points = adminStats.dailyStats.map((s, i) => {
                              const x = (i * 110) + 20;
                              const y = 170 - ((s.revenue / maxVal) * 140);
                              return `${x},${y}`;
                            }).join(" ");
                            const areaPoints = `20,170 ${points} ${(adminStats.dailyStats.length - 1) * 110 + 20},170`;
                            return (
                              <>
                                <polyline fill="url(#chartGradient)" points={areaPoints} />
                                <polyline fill="none" stroke="var(--green)" strokeWidth="3" strokeLinecap="round" strokeLinejoin="round" points={points} />
                                {adminStats.dailyStats.map((s, i) => (
                                  <g key={i} className="kv-chart-dot">
                                    <circle cx={(i * 110) + 20} cy={170 - ((s.revenue / maxVal) * 140)} r="5" fill="white" stroke="var(--green)" strokeWidth="2.5" />
                                    <text x={(i * 110) + 20} y="195" textAnchor="middle" fontSize="10" fill="var(--muted)" fontWeight="700">{s.date}</text>
                                  </g>
                                ))}
                              </>
                            );
                          })()}
                        </svg>
                      </div>
                    ) : (
                      <div className="text-center py-5 text-muted small">Data belum tersedia untuk grafik ini.</div>
                    )}
                  </div>
                </div>
              </div>
              <div className="col-12 col-xl-4">
                <div className="kv-card h-100">
                  <div className="kv-card-header p-3 border-bottom">
                    <div className="kv-card-title">Statistik Sistem</div>
                  </div>
                  <div className="p-3">
                    <div className="kv-mini-stats-list">
                      <div className="kv-mini-stat-item px-0">
                        <div className="kv-ms-icon text-indigo"><i className="bi bi-person-plus" /></div>
                        <div className="kv-ms-info">
                          <small>Member Baru (7H)</small>
                          <strong>{users.filter(u => Date.now() - new Date(u.createdAt).getTime() <= 7 * 86400000).length} Orang</strong>
                        </div>
                      </div>
                      <div className="kv-mini-stat-item px-0">
                        <div className="kv-ms-icon text-green"><i className="bi bi-safe2" /></div>
                        <div className="kv-ms-info">
                          <small>Total Saldo User</small>
                          <strong>{formatCurrency(users.reduce((s, u) => s + (Number(u.balance) || 0), 0))}</strong>
                        </div>
                      </div>
                      <div className="kv-mini-stat-item px-0 border-0">
                        <div className="kv-ms-icon text-orange"><i className="bi bi-box-seam" /></div>
                        <div className="kv-ms-info">
                          <small>Total Pesanan</small>
                          <strong>{adminStats.dailyStats.reduce((sum, s) => sum + s.count, 0)} Order</strong>
                        </div>
                      </div>
                    </div>
                  </div>
                </div>
              </div>
            </div>
          </div>
        )}

        {activeTab === "users" && (
          <div className="fade-in">
            <div className="kv-card border-0 shadow-sm overflow-hidden mb-4">
              <div className="kv-card-header p-3 border-bottom d-flex flex-column flex-md-row justify-content-between align-items-start align-items-md-center gap-3">
                <div>
                  <h2 className="kv-card-title m-0">Pengguna Terdaftar</h2>
                  <p className="kv-card-subtitle m-0">Menampilkan {filteredUsers.length} user sesuai pencarian.</p>
                </div>
                <div className="position-relative w-100 w-md-auto kv-admin-search-wrap">
                  <i className="bi bi-search position-absolute top-50 start-0 translate-middle-y ms-3 text-muted" />
                  <input 
                    type="text" 
                    className="kv-input ps-5 py-2 kv-admin-search-input" 
                    placeholder="Search name or email..." 
                    value={searchQuery}
                    onChange={(e) => setSearchQuery(e.target.value)}
                  />
                </div>
              </div>
              <div className="table-responsive">
                <table className="table table-hover align-middle mb-0" style={{ fontSize: "0.88rem" }}>
                  <thead className="bg-light">
                    <tr>
                      <th className="ps-3 py-3 border-0">Pengguna</th>
                      <th className="py-3 border-0 text-center">Status</th>
                      <th className="py-3 border-0 text-center">Saldo</th>
                      <th className="py-3 border-0 text-center d-none d-lg-table-cell">Referral</th>
                      <th className="py-3 border-0 text-center d-none d-md-table-cell">Registrasi</th>
                      <th className="pe-3 py-3 border-0 text-end">Kelola</th>
                    </tr>
                  </thead>
                  <tbody>
                    {loading ? (
                      <tr><td colSpan="6" className="text-center py-5">
                         <div className="spinner-border spinner-border-sm text-green me-2" />
                         Memuat data...
                      </td></tr>
                    ) : filteredUsers.length === 0 ? (
                      <tr><td colSpan="6" className="text-center py-5 text-muted">User tidak ditemukan.</td></tr>
                    ) : filteredUsers.map((user) => (
                      <tr key={user.id}>
                        <td className="ps-3 py-3">
                           <div className="d-flex align-items-center gap-3">
                              <div className="kv-user-avatar" style={{ width: "36px", height: "36px", fontSize: "0.8rem", flexShrink: 0 }}>
                                 {user.avatarUrl ? (
                                   <img src={user.avatarUrl} alt="" style={{ width: "100%", height: "100%", objectFit: "cover" }} />
                                 ) : String(user.name || user.email || "U").slice(0, 1).toUpperCase()}
                              </div>
                              <div className="kv-admin-user-copy text-truncate">
                                 <div className="fw-bold text-truncate">{user.name || "User"}</div>
                                 <div className="text-muted small text-truncate">{user.email}</div>
                                 <div className="mt-1">
                                    <span className={`badge ${roleBadge(user.role).className}`} style={{ fontSize: "0.65rem" }}>
                                      {roleBadge(user.role).label}
                                    </span>
                                 </div>
                              </div>
                           </div>
                        </td>
                        <td className="text-center">
                           {String(user.status || "").toLowerCase() === "suspended" ? (
                             <span className="kv-badge kv-badge-danger">Suspended</span>
                           ) : (
                             <span className="kv-badge kv-badge-success">Aktif</span>
                           )}
                        </td>
                        <td className="text-center fw-bold text-nowrap">{formatCurrency(user.balance)}</td>
                        <td className="text-center d-none d-lg-table-cell">
                          <div className="fw-bold font-monospace small">{user.referralCode || "-"}</div>
                          <div className="text-muted" style={{ fontSize: "0.7rem" }}>
                            {Number(user.referralStats?.totalRewards || 0)} bonus
                          </div>
                        </td>
                        <td className="text-center d-none d-md-table-cell text-muted small">{formatDate(user.createdAt)}</td>
                         <td className="pe-3 py-2 kv-admin-action-cell">
                            <div style={{ position: "relative" }}>
                               <button
                                  className="btn btn-sm border d-flex align-items-center gap-1 kv-admin-action-trigger"
                                  type="button"
                                  onClick={() => setOpenActionUserId(openActionUserId === user.id ? null : user.id)}
                               >
                                  Aksi <i className={`bi bi-chevron-${openActionUserId === user.id ? "up" : "down"}`} style={{ fontSize: "0.7rem" }} />
                               </button>
                               {openActionUserId === user.id && (
                                  <div className="kv-admin-user-action-menu">
                                     <div className="kv-admin-user-action-section">
                                        <div className="kv-label mb-2">Top Up Saldo</div>
                                        <div className="kv-admin-topup-row">
                                           <input
                                              type="text"
                                              className="form-control form-control-sm"
                                              placeholder="Nominal Rp"
                                              value={topUpValues[user.id] || ""}
                                              onChange={(e) => updateTopUpValue(user.id, e.target.value)}
                                           />
                                           <button
                                              className="btn btn-success btn-sm px-2 flex-shrink-0 kv-admin-topup-submit"
                                              onClick={() => { handleTopUp(user.id); setOpenActionUserId(null); }}
                                              disabled={!topUpValues[user.id]}
                                           >
                                              <i className="bi bi-check-lg" />
                                           </button>
                                        </div>
                                     </div>
                                     <button
                                        className={`w-100 btn btn-sm mb-1 d-flex align-items-center gap-2 ${String(user.status || "").toLowerCase() === "suspended" ? "btn-outline-success" : "btn-outline-warning"}`}
                                        onClick={() => { handleSuspend(user.id); setOpenActionUserId(null); }}
                                     >
                                        <i className={`bi ${String(user.status || "").toLowerCase() === "suspended" ? "bi-person-check" : "bi-person-x"}`} />
                                        {String(user.status || "").toLowerCase() === "suspended" ? "Aktifkan Akun" : "Suspend Akun"}
                                     </button>
                                     <button
                                        className="w-100 btn btn-sm btn-outline-danger d-flex align-items-center gap-2"
                                        onClick={() => { handleDelete(user.id); setOpenActionUserId(null); }}
                                     >
                                        <i className="bi bi-trash3" /> Hapus User
                                     </button>
                                  </div>
                               )}
                            </div>
                         </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            </div>
          </div>
        )}

        {activeTab === "reseller" && (
          <div className="fade-in">
            <div className="kv-card border-0 shadow-sm overflow-hidden mb-4">
              <div className="kv-card-header p-3 border-bottom d-flex flex-column flex-md-row justify-content-between align-items-start align-items-md-center gap-3">
                <div>
                  <h2 className="kv-card-title m-0">Pengajuan Upgrade Reseller</h2>
                  <p className="kv-card-subtitle m-0">
                    Pending: {pendingResellerCount} dari total {resellerRequests.length} pengajuan.
                  </p>
                </div>
                <button className="btn btn-outline-secondary btn-sm" type="button" onClick={loadAdminData}>
                  Refresh
                </button>
              </div>

              <div className="table-responsive">
                <table className="table table-hover align-middle mb-0" style={{ fontSize: "0.87rem" }}>
                  <thead className="bg-light">
                    <tr>
                      <th className="ps-3 py-3 border-0">Pemohon</th>
                      <th className="py-3 border-0">Detail</th>
                      <th className="py-3 border-0 text-center">Status</th>
                      <th className="py-3 border-0 text-center">Tanggal</th>
                      <th className="pe-3 py-3 border-0 text-end">Aksi</th>
                    </tr>
                  </thead>
                  <tbody>
                    {resellerRequests.length === 0 ? (
                      <tr>
                        <td colSpan="5" className="text-center py-5 text-muted">
                          Belum ada pengajuan reseller.
                        </td>
                      </tr>
                    ) : (
                      resellerRequests.map((request) => (
                        <tr key={request.id}>
                          <td className="ps-3 py-3">
                            <div className="fw-semibold">{request.user?.name || request.fullName || "-"}</div>
                            <div className="text-muted small">{request.user?.email || "-"}</div>
                            <div className="small mt-1">
                              <span className={`badge ${roleBadge(request.user?.role).className}`}>{roleBadge(request.user?.role).label}</span>
                            </div>
                          </td>
                          <td className="py-3">
                            <div className="small"><strong>Bisnis:</strong> {request.businessName || "-"}</div>
                            <div className="small"><strong>Kontak:</strong> {request.contact || "-"}</div>
                            <div className="small"><strong>Use Case:</strong> {request.useCase || "-"}</div>
                            <div className="small"><strong>Alasan:</strong> {request.reason || "-"}</div>
                            {request.monthlyOrders > 0 ? (
                              <div className="small"><strong>Estimasi order:</strong> {request.monthlyOrders}/bulan</div>
                            ) : null}
                            {request.reviewNote ? (
                              <div className="small text-muted mt-1">
                                <strong>Catatan admin:</strong> {request.reviewNote}
                              </div>
                            ) : null}
                          </td>
                          <td className="text-center">
                            {String(request.status || "").toLowerCase() === "approved" ? (
                              <span className="badge bg-success-subtle text-success-emphasis border border-success-subtle">Approved</span>
                            ) : String(request.status || "").toLowerCase() === "rejected" ? (
                              <span className="badge bg-danger-subtle text-danger-emphasis border border-danger-subtle">Rejected</span>
                            ) : (
                              <span className="badge bg-warning text-dark">Pending</span>
                            )}
                          </td>
                          <td className="text-center text-muted small">{formatDate(request.createdAt)}</td>
                          <td className="pe-3 text-end">
                            {String(request.status || "").toLowerCase() === "pending" ? (
                              <div className="d-flex justify-content-end gap-2 flex-wrap">
                                <button
                                  type="button"
                                  className="btn btn-sm btn-success"
                                  disabled={reviewingResellerRequestId === request.id}
                                  onClick={() => handleReviewResellerRequest(request.id, "approve")}
                                >
                                  {reviewingResellerRequestId === request.id ? "Proses..." : "Terima"}
                                </button>
                                <button
                                  type="button"
                                  className="btn btn-sm btn-outline-danger"
                                  disabled={reviewingResellerRequestId === request.id}
                                  onClick={() => handleReviewResellerRequest(request.id, "reject")}
                                >
                                  Tolak
                                </button>
                              </div>
                            ) : (
                              <span className="text-muted small">Selesai diproses</span>
                            )}
                          </td>
                        </tr>
                      ))
                    )}
                  </tbody>
                </table>
              </div>
            </div>
          </div>
        )}

        {activeTab === "settings" && (
          <div className="fade-in">
             {loading || !siteSettings ? (
               <div className="d-flex flex-column align-items-center justify-content-center py-5 gap-3 text-muted">
                  <div className="spinner-border" style={{ color: "var(--green)", width: "2rem", height: "2rem" }} />
                  <span className="small fw-bold">Memuat pengaturan...</span>
               </div>
             ) : (
             <div className="row g-3">
                <div className="col-12 col-xl-7">
                   <AdminSiteSettingsCard
                     initialSettings={siteSettings}
                     onSaved={async () => {
                       try {
                         const res = await fetch("/api/admin/site-settings", { cache: "no-store" });
                         const data = await res.json();
                         if (res.ok && data?.siteSettings) setSiteSettings(data.siteSettings);
                       } catch { /* silent */ }
                     }}
                   />
                </div>
                <div className="col-12 col-xl-5">
                   <div className="kv-card border-0 shadow-sm h-100">
                      <div className="kv-card-header p-3 border-bottom">
                         <h2 className="kv-card-title m-0">Informasi Notifikasi</h2>
                         <p className="kv-card-subtitle m-0">Kelola pesan notifikasi untuk user.</p>
                      </div>
                      <div className="p-3">
                         <form className="d-grid gap-3">
                            <div className="kv-form-group mb-0">
                               <label className="kv-label">Judul Notifikasi</label>
                               <input type="text" className="kv-input fw-bold" defaultValue={siteSettings?.notificationData?.title || ""} placeholder="Informasi Penting" />
                            </div>
                            <div className="kv-form-group mb-0">
                               <label className="kv-label">Pesan Notifikasi</label>
                               <textarea className="kv-input" rows="3" defaultValue={siteSettings?.notificationData?.content || ""} placeholder="Isi pesan notifikasi di sini..." />
                            </div>
                            <div className="d-flex align-items-center justify-content-between bg-light-subtle p-3 rounded-3 border border-dashed kv-admin-toggle-row">
                               <div className="small fw-bold">Aktifkan Notifikasi</div>
                               <div className="form-check form-switch pe-2">
                                  <input className="form-check-input" type="checkbox" defaultChecked={siteSettings?.notificationData?.enabled || false} />
                               </div>
                            </div>
                            <button type="button" className="kv-btn kv-btn-primary py-3 w-100" disabled>
                               Update Notifikasi (Dikelola via Dashboard)
                            </button>
                         </form>
                      </div>
                   </div>
                </div>
             </div>
           )}
          </div>
        )}

        {activeTab === "referrals" && (
          <div className="fade-in">
            <div className="row g-3 mb-4">
              <div className="col-12 col-md-4">
                <div className="kv-stat-card-modern kv-stat-card-green p-3 p-md-4">
                  <div className="kv-stat-modern-head">
                    <i className="bi bi-cash-coin" />
                    <span>Bonus per Top Up</span>
                  </div>
                  <div className="kv-stat-modern-value fs-4">{formatCurrency(referralBonusInput)}</div>
                  <div className="kv-stat-modern-footer">Diberikan ke pemilik kode referral</div>
                </div>
              </div>
              <div className="col-12 col-md-4">
                <div className="kv-stat-card-modern kv-stat-card-indigo p-3 p-md-4">
                  <div className="kv-stat-modern-head">
                    <i className="bi bi-gift" />
                    <span>Total Bonus</span>
                  </div>
                  <div className="kv-stat-modern-value fs-4">{formatCurrency(referralTotalBonus)}</div>
                  <div className="kv-stat-modern-footer">{referralRewards.length} bonus tercatat</div>
                </div>
              </div>
              <div className="col-12 col-md-4">
                <div className="kv-stat-card-modern kv-stat-card-dark p-3 p-md-4">
                  <div className="kv-stat-modern-head">
                    <i className="bi bi-people" />
                    <span>Referrer Aktif</span>
                  </div>
                  <div className="kv-stat-modern-value fs-4">{referralReferrerCount}</div>
                  <div className="kv-stat-modern-footer">User yang sudah menerima bonus</div>
                </div>
              </div>
            </div>

            <div className="row g-3">
              <div className="col-12 col-xl-4">
                <div className="kv-card border-0 shadow-sm">
                  <div className="kv-card-header p-3 border-bottom">
                    <h2 className="kv-card-title m-0">Pengaturan Bonus</h2>
                    <p className="kv-card-subtitle m-0">Nominal bonus saldo untuk referrer.</p>
                  </div>
                  <div className="p-3">
                    <form onSubmit={handleReferralBonusSave} className="d-grid gap-3">
                      <div>
                        <label className="kv-label">Bonus per top up sukses</label>
                        <div className="input-group">
                          <span className="input-group-text">Rp</span>
                          <input
                            type="number"
                            className="kv-input"
                            value={referralBonusInput}
                            onChange={(event) => setReferralBonusInput(Math.max(0, Math.floor(Number(event.target.value) || 0)))}
                            min="0"
                          />
                        </div>
                        <div className="form-text">
                          Jika diisi 0, referral tetap tersimpan tetapi bonus saldo tidak diberikan.
                        </div>
                      </div>
                      <button type="submit" className="kv-btn kv-btn-primary py-3 w-100" disabled={savingReferralBonus}>
                        {savingReferralBonus ? "Menyimpan..." : "Simpan Bonus Referral"}
                      </button>
                    </form>
                  </div>
                </div>
              </div>

              <div className="col-12 col-xl-8">
                <div className="kv-card border-0 shadow-sm overflow-hidden">
                  <div className="kv-card-header p-3 border-bottom d-flex justify-content-between align-items-center">
                    <div>
                      <h2 className="kv-card-title m-0">Catatan Bonus Referral</h2>
                      <p className="kv-card-subtitle m-0">Semua bonus dari top up referral dicatat di sini.</p>
                    </div>
                    <button className="btn btn-outline-secondary btn-sm" type="button" onClick={loadAdminData}>
                      Refresh
                    </button>
                  </div>
                  <div className="table-responsive">
                    <table className="table table-hover align-middle mb-0" style={{ fontSize: "0.85rem" }}>
                      <thead className="bg-light">
                        <tr>
                          <th className="ps-3 border-0 py-3">Referrer</th>
                          <th className="border-0 py-3">Referral</th>
                          <th className="border-0 py-3 text-center">Top Up</th>
                          <th className="border-0 py-3 text-center">Bonus</th>
                          <th className="pe-3 border-0 py-3 text-end">Waktu</th>
                        </tr>
                      </thead>
                      <tbody>
                        {referralRewards.length === 0 ? (
                          <tr>
                            <td colSpan="5" className="text-center py-5 text-muted small">
                              Belum ada bonus referral tercatat.
                            </td>
                          </tr>
                        ) : (
                          referralRewards.map((reward) => (
                            <tr key={reward.id}>
                              <td className="ps-3 py-3">
                                <div className="fw-bold">{reward.referrerName || "User"}</div>
                                <div className="text-muted small">{reward.referrerEmail || "-"}</div>
                                <div className="font-monospace text-muted" style={{ fontSize: "0.7rem" }}>{reward.referralCode || "-"}</div>
                              </td>
                              <td className="py-3">
                                <div className="fw-bold">{reward.referredUserName || "User"}</div>
                                <div className="text-muted small">{reward.referredUserEmail || "-"}</div>
                              </td>
                              <td className="py-3 text-center">
                                <div className="fw-bold">{formatCurrency(reward.topupAmount)}</div>
                                <div className="text-muted font-monospace" style={{ fontSize: "0.7rem" }}>{reward.topupOrderId || reward.topupId || "-"}</div>
                              </td>
                              <td className="py-3 text-center fw-bold text-success">{formatCurrency(reward.bonusAmount)}</td>
                              <td className="pe-3 py-3 text-end text-muted small">{formatDate(reward.createdAt)}</td>
                            </tr>
                          ))
                        )}
                      </tbody>
                    </table>
                  </div>
                </div>
              </div>
            </div>
          </div>
        )}

        {activeTab === "promo" && (
          <div className="fade-in">
            <div className="row g-3">
              <div className="col-12 col-xl-4">
                <div className="kv-card border-0 shadow-sm">
                  <div className="kv-card-header p-3 border-bottom">
                    <h2 className="kv-card-title m-0">Tambah Promo Baru</h2>
                  </div>
                  <div className="p-3">
                    <form onSubmit={handlePromoSubmit} className="d-grid gap-3">
                      <div className="kv-form-group mb-0">
                        <label className="kv-label">Kode Promo</label>
                        <div className="kv-promo-code-row">
                          <input
                            type="text"
                            className="kv-input fw-bold"
                            value={promoForm.code}
                            onChange={(e) => setPromoForm({ ...promoForm, code: e.target.value.toUpperCase() })}
                            placeholder="DISKON50"
                          />
                          <button
                            type="button"
                            className="kv-btn kv-btn-outline kv-btn-sm kv-promo-random-btn"
                            onClick={() => {
                              const randomCode = Math.random().toString(36).substring(2, 10).toUpperCase();
                              setPromoForm({ ...promoForm, code: randomCode });
                            }}
                          >
                            <i className="bi bi-shuffle me-1" />
                            Acak
                          </button>
                        </div>
                      </div>
                      <div className="row g-2">
                        <div className="col-12 col-sm-6">
                          <label className="kv-label">Diskon (%)</label>
                          <input
                            type="number"
                            className="kv-input"
                            value={promoForm.discountPercent}
                            onChange={(e) => setPromoForm({ ...promoForm, discountPercent: Number(e.target.value) })}
                            min="1"
                            max="100"
                          />
                        </div>
                        <div className="col-12 col-sm-6">
                          <label className="kv-label">Maks. Klaim (User)</label>
                          <input
                            type="number"
                            className="kv-input"
                            value={promoForm.maxClaims}
                            onChange={(e) => setPromoForm({ ...promoForm, maxClaims: Number(e.target.value) })}
                            placeholder="Contoh: 100"
                          />
                        </div>
                      </div>
                      <div className="d-flex align-items-center justify-content-between bg-light-subtle p-3 rounded-3 border border-dashed kv-admin-toggle-row">
                        <div>
                          <div className="small fw-bold">Sekali Klaim / User</div>
                          <div className="text-muted" style={{ fontSize: "0.65rem" }}>Tiap user hanya bisa pakai 1x</div>
                        </div>
                        <div className="form-check form-switch pe-2">
                          <input
                            className="form-check-input"
                            type="checkbox"
                            checked={promoForm.oncePerUser}
                            onChange={(e) => setPromoForm({ ...promoForm, oncePerUser: e.target.checked })}
                          />
                        </div>
                      </div>
                      <button type="submit" className="kv-btn kv-btn-primary py-3 w-100" disabled={savingPromo}>
                        {savingPromo ? "Menyimpan..." : "Buat Kode Promo"}
                      </button>
                    </form>
                  </div>
                </div>
              </div>
              <div className="col-12 col-xl-8">
                <div className="kv-card border-0 shadow-sm overflow-hidden text-nowrap">
                  <div className="kv-card-header p-3 border-bottom d-flex justify-content-between align-items-center">
                    <h2 className="kv-card-title m-0">Daftar Kode Promo</h2>
                  </div>
                  <div className="table-responsive">
                    <table className="table table-hover align-middle mb-0" style={{ fontSize: "0.85rem" }}>
                      <thead className="bg-light">
                        <tr>
                          <th className="ps-3 border-0 py-3">Kode</th>
                          <th className="border-0 py-3 text-center">Diskon</th>
                          <th className="border-0 py-3 text-center">Status</th>
                          <th className="border-0 py-3 text-center">Terpakai</th>
                          <th className="pe-3 border-0 py-3 text-end">Aksi</th>
                        </tr>
                      </thead>
                      <tbody>
                        {promos.length === 0 ? (
                          <tr>
                            <td colSpan="5" className="text-center py-5 text-muted small">
                              Belum ada kode promo aktif.
                            </td>
                          </tr>
                        ) : (
                          promos.map((p) => (
                            <tr key={p.id}>
                          <td className="ps-3 py-3">
                                <div className="fw-bold fs-6">{p.code}</div>
                                <div className="text-muted" style={{ fontSize: "0.7rem" }}>
                                  Limit: {p.maxClaims > 0 ? p.maxClaims : "Tanpa Batas"} | {p.oncePerUser ? "1x/User" : "Bebas/User"}
                                </div>
                              </td>
                              <td className="text-center">
                                <span className="fw-bold text-success">{p.discountPercent}%</span>
                              </td>
                              <td className="text-center">
                                <div className="form-check form-switch d-inline-block">
                                  <input
                                    className="form-check-input"
                                    type="checkbox"
                                    checked={p.isActive}
                                    onChange={(e) => handleTogglePromo(p.id, e.target.checked)}
                                  />
                                </div>
                              </td>
                              <td className="text-center">
                                <span className="badge bg-light text-dark border">
                                  {p.usageCount || 0} Kali
                                </span>
                              </td>
                              <td className="pe-3 text-end">
                                <button className="btn btn-sm btn-outline-danger border-0" onClick={() => handleDeletePromo(p.id)}>
                                  <i className="bi bi-trash" />
                                </button>
                              </td>
                            </tr>
                          ))
                        )}
                      </tbody>
                    </table>
                  </div>
                </div>
              </div>
            </div>
          </div>
        )}

        {activeTab === "maintenance" && (
          <div className="fade-in">
             <div className="row g-3">
                <div className="col-12 col-md-6">
                   <div className="kv-card border-0 shadow-sm h-100 p-4">
                      <div className="d-flex align-items-center gap-3 mb-4 kv-admin-maint-head">
                         <div className="kv-user-avatar bg-success text-white"><i className="bi bi-cloud-download" /></div>
                         <div>
                            <h3 className="h6 mb-0 fw-bold">Ekspor Database</h3>
                            <p className="small text-muted mb-0">Unduh data ke file ZIP</p>
                         </div>
                      </div>
                      <p className="text-muted small mb-4">Mencadangkan seluruh user, transaksi, dan pengaturan situs. Simpan file ini di tempat aman.</p>
                      <button className="kv-btn kv-btn-primary w-100 py-3" onClick={handleExportDb} disabled={exportingDb}>
                         <i className={`bi ${exportingDb ? "bi-hourglass-split" : "bi-file-zip"} me-2`} />
                         {exportingDb ? "Memproses..." : "Download Backup ZIP"}
                      </button>
                   </div>
                </div>
                <div className="col-12 col-md-6">
                   <div className="kv-card border-0 shadow-sm h-100 p-4">
                      <div className="d-flex align-items-center gap-3 mb-4 kv-admin-maint-head">
                         <div className="kv-user-avatar bg-warning text-white"><i className="bi bi-cloud-upload" /></div>
                         <div>
                            <h3 className="h6 mb-0 fw-bold">Impor Database</h3>
                            <p className="small text-muted mb-0">Pulihkan data dari file</p>
                         </div>
                      </div>
                      <p className="text-muted small mb-2"><strong className="text-danger">PENTING:</strong> Data saat ini di database akan ditimpa sepenuhnya.</p>
                      <input type="file" ref={importDbInputRef} className="kv-input mb-3" accept=".json,.zip" onChange={(e) => setImportDbFile(e.target.files[0])} />
                      <button className="kv-btn kv-btn-outline w-100 py-3" onClick={handleImportDb} disabled={importingDb || !importDbFile}>
                         <i className={`bi ${importingDb ? "bi-hourglass-split" : "bi-check2-circle"} me-2`} />
                         {importingDb ? "Mengimpor..." : "Jalankan Impor Data"}
                      </button>
                   </div>
                </div>
                <div className="col-12">
                   <div className="kv-card border-0 shadow-sm overflow-hidden">
                      <div className="kv-card-header p-3 border-bottom d-flex justify-content-between align-items-center kv-admin-card-head-row">
                         <h2 className="kv-card-title m-0">Pencadangan Lokal</h2>
                         <button className="btn btn-sm btn-link text-decoration-none" onClick={() => loadBackups(true)}>Refresh List</button>
                      </div>
                      <div className="table-responsive">
                         <table className="table table-hover align-middle mb-0" style={{ fontSize: "0.85rem" }}>
                            <thead className="bg-light">
                               <tr>
                                  <th className="ps-3 border-0 py-3">Berkas Cadangan (Storage)</th>
                                  <th className="border-0 py-3 text-center">Ukuran</th>
                                  <th className="pe-3 border-0 py-3 text-end">Aksi</th>
                               </tr>
                            </thead>
                            <tbody>
                               {loadingBackups ? (
                                 <tr><td colSpan="3" className="text-center py-5 text-muted">Memuat riwayat backup...</td></tr>
                               ) : backups.length === 0 ? (
                                 <tr><td colSpan="3" className="text-center py-5 text-muted small">Belum ada backup otomatis tersimpan di storage admin.</td></tr>
                               ) : backups.sort((a,b) => new Date(b.mtime) - new Date(a.mtime)).map((bk, i) => (
                                 <tr key={i}>
                                    <td className="ps-3 py-3 font-monospace">
                                       <div className="fw-bold">{bk.name}</div>
                                       <div className="text-muted" style={{ fontSize: "0.7rem" }}>Dibuat: {bk.mtime ? new Date(bk.mtime).toLocaleString("id-ID") : "-"}</div>
                                    </td>
                                    <td className="text-center text-muted">{formatSize(bk.size)}</td>
                                    <td className="pe-3 text-end">
                                       <button className="kv-btn kv-btn-sm kv-btn-outline" onClick={() => handleRestoreDb(bk.name)} disabled={restoringDb}>
                                          Rollback
                                       </button>
                                    </td>
                                 </tr>
                               ))}
                            </tbody>
                         </table>
                      </div>
                   </div>
                </div>
             </div>
          </div>
        )}

        {activeTab === "whatsapp" && (
          <div className="fade-in">
            <div className="row g-3">
              <div className="col-12 col-xl-4">
                <div className="kv-card border-0 shadow-sm p-4 mb-3">
                  <div className="d-flex align-items-center justify-content-between gap-3 mb-3">
                    <div>
                      <h2 className="h6 fw-bold mb-1">Koneksi wa bot</h2>
                      <p className="text-muted small mb-0">Pilih metode koneksi bot.</p>
                    </div>
                    <span className={`badge rounded-pill ${waStatusBadge}`}>{waStatusLabel}</span>
                  </div>

                  <div className="mb-3">
                    <label className="kv-label">Metode Koneksi</label>
                    <select 
                      className="kv-input" 
                      value={waConnectionMethod}
                      onChange={(e) => setWaConnectionMethod(e.target.value)}
                    >
                      <option value="QR">Scan QR Code</option>
                      <option value="PAIRING">Pairing Code</option>
                    </select>
                  </div>

                  {waConnectionMethod === "PAIRING" && (
                    <div className="mb-3">
                      <label className="kv-label">Nomor Pairing (Format: 62...)</label>
                      <input 
                        type="text" 
                        className="kv-input" 
                        placeholder="628123456789"
                        value={waPairingNumber}
                        onChange={(e) => setWaPairingNumber(e.target.value)}
                      />
                    </div>
                  )}

                  <button 
                    className="kv-btn kv-btn-secondary w-100 py-2 mb-3"
                    onClick={handleSaveWaSettings}
                    disabled={savingWaSettings}
                  >
                    {savingWaSettings ? "Menyimpan..." : "Simpan Setelan Koneksi"}
                  </button>

                  <div className="rounded-4 border bg-light-subtle p-3 text-center mb-3">
                    {loadingWaBot ? (
                      <div className="py-5 text-muted">
                        <div className="spinner-border spinner-border-sm me-2" />
                        Memuat status...
                      </div>
                    ) : (waBotStatus?.qrDataUrl && waConnectionMethod === "QR") ? (
                      <>
                        <img
                          src={waBotStatus?.qrDataUrl}
                          alt="QR wa bot"
                          className="img-fluid rounded-3 bg-white p-2 border"
                          style={{ maxWidth: "260px" }}
                        />
                        <div className="small text-muted mt-2">
                          Buka WhatsApp, pilih perangkat tertaut, lalu scan QR ini.
                        </div>
                      </>
                    ) : (waBotStatus?.pairingCode && waConnectionMethod === "PAIRING") ? (
                      <div className="py-4">
                        <div className="small text-muted mb-2">Kode Pairing:</div>
                        <div className="display-6 fw-bold text-primary font-monospace">{waBotStatus?.pairingCode}</div>
                        <div className="small text-muted mt-3">
                          Buka WhatsApp, pilih Perangkat Tertaut  Tautkan dengan nomor telepon, lalu masukkan kode ini.
                        </div>
                      </div>
                    ) : waStatus === "connected" ? (
                      <div className="py-4">
                        <i className="bi bi-check-circle-fill text-success fs-1" />
                        <div className="fw-bold mt-2">wa bot tersambung</div>
                        <div className="text-muted small">Nomor: {waBotStatus?.botNumber || "-"}</div>
                      </div>
                    ) : (
                      <div className="py-4">
                        <i className="bi bi-qr-code-scan text-success fs-1" />
                        <div className="fw-bold mt-2">
                          {waConnectionMethod === "QR" ? "Belum ada QR aktif" : "Belum ada kode aktif"}
                        </div>
                        <div className="text-muted small">
                          Klik {waConnectionMethod === "QR" ? "Tampilkan QR" : "Dapatkan Kode"} untuk mulai login.
                        </div>
                      </div>
                    )}
                  </div>

                  <div className="d-grid gap-2">
                    <button
                      type="button"
                      className="kv-btn kv-btn-primary py-2"
                      onClick={() => handleWaBotAction("start")}
                      disabled={Boolean(waBotActionLoading)}
                    >
                      {waBotActionLoading === "start" ? "Menyiapkan..." : (waConnectionMethod === "QR" ? "Tampilkan QR / Reconnect" : "Dapatkan Kode Pairing")}
                    </button>
                    <button
                      type="button"
                      className="kv-btn kv-btn-outline py-2"
                      onClick={() => loadWaBotStatus()}
                      disabled={loadingWaBot || Boolean(waBotActionLoading)}
                    >
                      Refresh Status
                    </button>
                    <button
                      type="button"
                      className="btn btn-outline-danger rounded-3 py-2"
                      onClick={() => handleWaBotAction("logout")}
                      disabled={Boolean(waBotActionLoading)}
                    >
                      {waBotActionLoading === "logout" ? "Logout..." : "Hapus Session WA"}
                    </button>
                  </div>
                </div>
              </div>

              <div className="col-12 col-xl-8">
                <div className="kv-card border-0 shadow-sm p-4 h-100">
                  <div className="d-flex align-items-start justify-content-between gap-3 flex-wrap mb-3">
                    <div>
                      <h2 className="h6 fw-bold mb-1">Test Kirim Pesan</h2>
                      <p className="text-muted small mb-0">Gunakan ini untuk memastikan wa bot sudah bisa mengirim pesan.</p>
                    </div>
                    <span className="badge bg-light text-muted border rounded-pill">
                      {waBotStatus?.isFullyReady ? "Ready" : "Belum ready"}
                    </span>
                  </div>

                  <form className="row g-3" onSubmit={handleWaBotTestSend}>
                    <div className="col-12 col-md-5">
                      <label className="kv-label">Nomor Tujuan</label>
                      <input
                        type="text"
                        className="kv-input"
                        placeholder="628123456789"
                        value={waBotTestForm.target}
                        onChange={(event) => setWaBotTestForm((prev) => ({ ...prev, target: event.target.value }))}
                      />
                      <div className="text-muted small mt-1">Format 08 atau 62 bisa dipakai.</div>
                    </div>
                    <div className="col-12 col-md-7">
                      <label className="kv-label">Pesan Test</label>
                      <textarea
                        className="kv-input"
                        rows="4"
                        value={waBotTestForm.message}
                        onChange={(event) => setWaBotTestForm((prev) => ({ ...prev, message: event.target.value }))}
                      />
                    </div>
                    <div className="col-12">
                      <button
                        type="submit"
                        className="kv-btn kv-btn-primary py-2"
                        disabled={waStatus !== "connected" || !waBotStatus?.isFullyReady || waBotActionLoading === "send-test"}
                      >
                        {waBotActionLoading === "send-test" ? "Mengirim..." : "Kirim Pesan Test"}
                      </button>
                    </div>
                  </form>

                  <div className="row g-2 mt-3">
                    {[
                      ["Status", waStatusLabel],
                      ["Nomor Bot", waBotStatus?.botNumber || "-"],
                      ["Sync", waBotStatus?.isSyncing ? "Berjalan" : "Tidak"],
                      ["Sending", waBotStatus?.isSending ? "Ya" : "Tidak"]
                    ].map(([label, value]) => (
                      <div key={label} className="col-6 col-lg-3">
                        <div className="border rounded-4 p-3 bg-light-subtle h-100">
                          <div className="text-muted small">{label}</div>
                          <div className="fw-bold text-dark">{value}</div>
                        </div>
                      </div>
                    ))}
                    {waBotStatus?.pairingCode && waConnectionMethod === "PAIRING" && (
                      <div className="col-12 mt-2">
                        <div className="border rounded-4 p-3 bg-primary-subtle border-primary-subtle">
                          <div className="text-primary small fw-bold">Kode Pairing Aktif</div>
                          <div className="display-5 fw-bold text-primary font-monospace">{waBotStatus.pairingCode}</div>
                        </div>
                      </div>
                    )}
                  </div>
                </div>
              </div>
            </div>
          </div>
        )}

        {activeTab === "noktel" && (
          <div className="fade-in">
            <div className="row g-3">
              <div className="col-12 col-xl-4">
                <div className="kv-card border-0 shadow-sm p-4 h-100">
                  <h3 className="h6 fw-bold mb-3">Tambah Akun Telegram (Server 7)</h3>
                  <form onSubmit={handleTelegramSubmit}>
                    <div className="mb-3">
                      <label className="kv-label small">Nomor Telepon (Contoh: 628123456789)</label>
                      <input
                        type="text"
                        className="kv-input"
                        placeholder="628..."
                        value={telegramForm.phoneNumber}
                        onChange={(e) => {
                          telegramAutoVerifyOtpRef.current = "";
                          setTelegramForm({ ...telegramForm, phoneNumber: e.target.value, sessionString: "", otpCode: "", telegramId: "" });
                          setTelegramLoginSession(null);
                        }}
                      />
                    </div>
                    <div className="mb-3">
                      <button
                        className="kv-btn kv-btn-secondary w-100 py-2"
                        type="button"
                        onClick={handleSendTelegramOtp}
                        disabled={sendingTelegramOtp || savingTelegram || verifyingTelegramSession || !telegramForm.phoneNumber}
                      >
                        {sendingTelegramOtp ? "Mengirim OTP..." : "Kirim OTP Telegram"}
                      </button>
                    </div>
                    <div className="mb-3">
                      <label className="kv-label small">Kode OTP Telegram</label>
                      <input
                        type="text"
                        inputMode="numeric"
                        className="kv-input"
                        placeholder={telegramLoginSession ? "Masukkan OTP real..." : "Kirim OTP dulu"}
                        value={telegramForm.otpCode}
                        disabled={!telegramLoginSession || telegramLoginSession.requiresPassword || verifyingTelegramSession || Boolean(telegramForm.sessionString)}
                        onChange={(e) => setTelegramForm({ ...telegramForm, otpCode: e.target.value })}
                      />
                      {telegramLoginSession && (
                        <div className="text-muted small mt-1">
                          {telegramForm.sessionString
                            ? "Session string sudah otomatis terisi."
                            : `OTP dikirim via ${telegramLoginSession.isCodeViaApp ? "aplikasi Telegram" : "Telegram/SMS"}. Session akan terisi otomatis setelah OTP valid.`}
                        </div>
                      )}
                    </div>
                    <div className="mb-3">
                      <label className="kv-label small">Password 2FA (Opsional)</label>
                      <input
                        type="text"
                        className="kv-input"
                        placeholder="Password jika ada..."
                        value={telegramForm.twoFactorPassword}
                        disabled={verifyingTelegramSession || Boolean(telegramForm.sessionString)}
                        onChange={(e) => setTelegramForm({ ...telegramForm, twoFactorPassword: e.target.value })}
                      />
                      {telegramLoginSession?.requiresPassword && (
                        <div className="text-warning small mt-1">
                          Akun ini memakai 2FA{telegramLoginSession.passwordHint ? `, hint: ${telegramLoginSession.passwordHint}` : ""}. Isi password lalu klik verifikasi session.
                        </div>
                      )}
                    </div>
                    <div className="mb-3">
                      <button
                        className="kv-btn kv-btn-secondary w-100 py-2"
                        type="button"
                        onClick={() => verifyTelegramSession({ showSuccess: true })}
                        disabled={
                          savingTelegram ||
                          verifyingTelegramSession ||
                          !telegramLoginSession?.id ||
                          Boolean(telegramForm.sessionString) ||
                          (!telegramLoginSession?.requiresPassword && !telegramForm.otpCode) ||
                          (telegramLoginSession?.requiresPassword && !telegramForm.twoFactorPassword)
                        }
                      >
                        {telegramForm.sessionString
                          ? "Session Sudah Terisi"
                          : verifyingTelegramSession
                            ? "Mengisi Session..."
                            : "Verifikasi & Isi Session"}
                      </button>
                    </div>
                    <div className="mb-3">
                      <label className="kv-label small">Session String</label>
                      <textarea
                        className="kv-input"
                        rows={3}
                        readOnly
                        value={telegramForm.sessionString}
                        placeholder="Akan terisi otomatis setelah OTP Server 7 berhasil diverifikasi."
                        style={{ resize: "vertical", minHeight: "92px", fontFamily: "monospace", fontSize: "0.78rem" }}
                      />
                      <div className="text-muted small mt-1">
                        Session ini akan ikut tersimpan saat tombol Tambahkan Akun ditekan.
                      </div>
                    </div>
                    {telegramFormIdMeta.masked && (
                      <div className="mb-3 rounded-3 border bg-light p-3">
                        <div className="text-muted small mb-1">ID Telegram</div>
                        <div className="d-flex align-items-center justify-content-between gap-2">
                          <strong className="font-monospace">{telegramFormIdMeta.masked}</strong>
                          <span className="badge bg-secondary">{telegramFormIdMeta.digits} digit</span>
                        </div>
                      </div>
                    )}
                    <div className="row g-2 mb-3">
                      <div className="col-6">
                        <label className="kv-label small">Negara</label>
                        <input
                          type="text"
                          className="kv-input"
                          value={telegramForm.country}
                          onChange={(e) => setTelegramForm({ ...telegramForm, country: e.target.value })}
                        />
                      </div>
                      <div className="col-6">
                        <label className="kv-label small">Country ID (Num)</label>
                        <input
                          type="number"
                          className="kv-input"
                          value={telegramForm.countryId}
                          onChange={(e) => setTelegramForm({ ...telegramForm, countryId: e.target.value })}
                        />
                      </div>
                    </div>
                    <div className="row g-2 mb-3">
                      <div className="col-6">
                        <label className="kv-label small">Prefix (Contoh: 62)</label>
                        <input
                          type="text"
                          className="kv-input"
                          value={telegramForm.prefix}
                          onChange={(e) => setTelegramForm({ ...telegramForm, prefix: e.target.value })}
                        />
                      </div>
                      <div className="col-6">
                        <label className="kv-label small">ISO Code (Contoh: id)</label>
                        <input
                          type="text"
                          className="kv-input"
                          value={telegramForm.isoCode}
                          onChange={(e) => setTelegramForm({ ...telegramForm, isoCode: e.target.value })}
                        />
                      </div>
                    </div>
                    <div className="mb-4">
                      <label className="kv-label small">Harga Sewa (IDR)</label>
                      <input
                        type="number"
                        className="kv-input"
                        value={telegramForm.price}
                        onChange={(e) => setTelegramForm({ ...telegramForm, price: e.target.value })}
                      />
                    </div>
                    <button className="kv-btn kv-btn-primary w-100 py-2" type="submit" disabled={savingTelegram || verifyingTelegramSession}>
                      {savingTelegram ? "Menyimpan..." : "Tambahkan Akun"}
                    </button>
                  </form>
                </div>
              </div>
              <div className="col-12 col-xl-8">
                <div className="kv-card border-0 shadow-sm overflow-hidden h-100">
                  <div className="kv-card-header p-3 border-bottom">
                    <h2 className="kv-card-title m-0">Daftar Akun Server 7</h2>
                  </div>
                  {loadingTelegramError && (
                    <div className="alert alert-warning border-0 rounded-0 mb-0 m-3">
                      <i className="bi bi-exclamation-triangle"></i> {loadingTelegramError}
                    </div>
                  )}
                  {telegramAccounts.length > 0 && (
                    <div className="p-3 border-bottom small text-muted">
                      <i className="bi bi-info-circle"></i> Akun dengan badge <span className="badge bg-danger">Terjual</span> tidak bisa diubah atau dihapus
                    </div>
                  )}
                  <div className="table-responsive">
                    <table className="table table-hover align-middle mb-0" style={{ fontSize: "0.85rem" }}>
                      <thead className="bg-light">
                        <tr>
                          <th className="ps-3 border-0 py-3">Nomor</th>
                          <th className="border-0 py-3">ID Telegram</th>
                          <th className="border-0 py-3">Negara</th>
                          <th className="border-0 py-3">Password 2FA</th>
                          <th className="border-0 py-3 text-center">Status</th>
                          <th className="border-0 py-3 text-center">Harga</th>
                          <th className="pe-3 border-0 py-3 text-end">Aksi</th>
                        </tr>
                      </thead>
                      <tbody>
                        {telegramAccounts.length === 0 ? (
                          <tr>
                            <td colSpan="7" className="text-center py-5 text-muted small">
                              Belum ada akun Telegram yang ditambahkan.
                            </td>
                          </tr>
                        ) : (
                          telegramAccounts.map((acc) => {
                            const telegramIdMeta = getMaskedTelegramIdMeta(acc.telegramId);
                            return (
                            <tr key={acc.id} className={acc.isActive ? "" : "opacity-50"}>
                              <td className="ps-3 py-3">
                                <div className="fw-bold">{acc.phoneNumber}</div>
                                <div className="text-muted small">Prefix: +{acc.prefix}</div>
                              </td>
                              <td>
                                {telegramIdMeta.masked ? (
                                  <>
                                    <div className="fw-semibold font-monospace">{telegramIdMeta.masked}</div>
                                    <div className="text-muted small">{telegramIdMeta.digits} digit</div>
                                  </>
                                ) : (
                                  <span className="text-muted small">Belum tersimpan</span>
                                )}
                              </td>
                              <td>
                                <div className="d-flex align-items-center gap-2">
                                  <img 
                                    src={`https://flagcdn.com/w20/${acc.isoCode}.png`} 
                                    alt={acc.country}
                                    style={{ width: "20px", height: "auto", borderRadius: "2px" }}
                                  />
                                  <span>{acc.country} ({acc.countryId})</span>
                                </div>
                              </td>
                              <td>
                                {acc.twoFactorPassword ? (
                                  <span className="font-monospace small">{acc.twoFactorPassword}</span>
                                ) : (
                                  <span className="text-muted small">None</span>
                                )}
                              </td>
                              <td className="text-center">
                                {acc.isActive ? (
                                  <button
                                    className="btn btn-sm btn-outline-primary border-0"
                                    onClick={() => handleToggleTelegram(acc)}
                                    title="Klik untuk nonaktifkan"
                                  >
                                    <i className="bi bi-toggle-on text-success" />
                                  </button>
                                ) : (
                                  <span className="badge bg-danger">Terjual</span>
                                )}
                              </td>
                              <td className="text-center fw-bold text-success">
                                {formatCurrency(acc.price)}
                              </td>
                              <td className="pe-3 text-end">
                                {acc.isActive ? (
                                  <button className="btn btn-sm btn-outline-danger border-0" onClick={() => handleDeleteTelegram(acc.id)} title="Hapus akun">
                                    <i className="bi bi-trash" />
                                  </button>
                                ) : (
                                  <span className="text-muted small" title="Akun sudah terjual">-</span>
                                )}
                              </td>
                            </tr>
                            );
                          })
                        )}
                      </tbody>
                    </table>
                  </div>
                </div>
              </div>
            </div>
          </div>
        )}
      </main>

      {/* Toggle Telegram Status Modal */}
      {showToggleTelegramModal && selectedTelegramForToggle && (
        <div className="modal fade show d-block" style={{ backgroundColor: "rgba(0,0,0,0.6)", zIndex: 1100 }}>
          <div className="modal-dialog modal-dialog-centered">
            <div className="modal-content border-0 shadow-lg" style={{ borderRadius: "20px" }}>
              <div className={`modal-header ${selectedTelegramForToggle.isActive ? "bg-warning" : "bg-success"} text-white border-0 py-3`} style={{ borderRadius: "20px 20px 0 0" }}>
                <h5 className="modal-title font-bold h6">
                  {selectedTelegramForToggle.isActive ? "Nonaktifkan" : "Aktifkan"} Akun Server 7
                </h5>
                <button type="button" className="btn-close btn-close-white" onClick={() => { setShowToggleTelegramModal(false); setSelectedTelegramForToggle(null); }} />
              </div>
              <div className="modal-body p-4">
                <div className="d-flex align-items-center gap-3 mb-4 bg-light p-3 rounded-3">
                  <div className="kv-user-avatar" style={{ width: "42px", height: "42px" }}>
                    <i className="bi bi-telephone" />
                  </div>
                  <div>
                    <div className="fw-bold">{selectedTelegramForToggle.phoneNumber}</div>
                    <div className="small text-muted">{selectedTelegramForToggle.country}</div>
                  </div>
                </div>
                <div className="alert alert-info border-0 rounded-3">
                  <i className="bi bi-info-circle"></i> 
                  {selectedTelegramForToggle.isActive 
                    ? "Akun ini akan dinonaktifkan dan tidak akan muncul di dashboard user."
                    : "Akun ini akan diaktifkan dan akan muncul di dashboard user untuk digunakan."}
                </div>
              </div>
              <div className="modal-footer border-0 p-4 pt-0">
                <button 
                  type="button" 
                  className="kv-btn kv-btn-secondary flex-grow-1" 
                  onClick={() => { setShowToggleTelegramModal(false); setSelectedTelegramForToggle(null); }}
                  disabled={toggleTelegramLoading}
                >
                  Batal
                </button>
                <button 
                  type="button" 
                  className={`kv-btn ${selectedTelegramForToggle.isActive ? "kv-btn-warning" : "kv-btn-success"} flex-grow-1`}
                  onClick={() => handleSaveToggleTelegram(!selectedTelegramForToggle.isActive)}
                  disabled={toggleTelegramLoading}
                >
                  {toggleTelegramLoading ? "Mengubah..." : (selectedTelegramForToggle.isActive ? "Nonaktifkan" : "Aktifkan")}
                </button>
              </div>
            </div>
          </div>
        </div>
      )}

      {/* Suspension Modal */}
      {showSuspensionModal && (
        <div className="modal fade show d-block" style={{ backgroundColor: "rgba(0,0,0,0.6)", zIndex: 1100 }}>
          <div className="modal-dialog modal-dialog-centered">
            <div className="modal-content border-0 shadow-lg" style={{ borderRadius: "20px" }}>
              <div className="modal-header bg-danger text-white border-0 py-3" style={{ borderRadius: "20px 20px 0 0" }}>
                <h5 className="modal-title font-bold h6">Suspend User Account</h5>
                <button type="button" className="btn-close btn-close-white" onClick={() => setShowSuspensionModal(false)} />
              </div>
              <div className="modal-body p-4">
                <div className="d-flex align-items-center gap-3 mb-4 bg-light p-3 rounded-3">
                   <div className="kv-user-avatar" style={{ width: "42px", height: "42px" }}>
                      {String(selectedUserForSuspension?.email || "U").slice(0,1).toUpperCase()}
                   </div>
                   <div>
                      <div className="fw-bold">{selectedUserForSuspension?.name || "User"}</div>
                      <div className="small text-muted">{selectedUserForSuspension?.email}</div>
                   </div>
                </div>
                <div className="kv-form-group">
                   <label className="kv-label">Alasan Suspend</label>
                   <textarea 
                      className="kv-input border-2" 
                      rows="3" 
                      placeholder="Contoh: Melanggar ketentuan layanan / kecurangan" 
                      value={suspensionReason}
                      onChange={(e) => setSuspensionReason(e.target.value)}
                   />
                   <p className="small text-muted mt-2 mb-0">Alasan ini akan tampil saat user mencoba login.</p>
                </div>
              </div>
              <div className="modal-footer border-0 p-4 pt-0">
                <button type="button" className="kv-btn kv-btn-secondary flex-grow-1" onClick={() => setShowSuspensionModal(false)}>Batal</button>
                <button type="button" className="kv-btn kv-btn-danger flex-grow-1" onClick={handleConfirmSuspension} disabled={!suspensionReason.trim()}>Terapkan Suspend</button>
              </div>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}

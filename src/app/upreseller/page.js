"use client";

import Link from "next/link";
import { useCallback, useEffect, useState } from "react";
import { useRouter } from "next/navigation";
import AppBottomNav from "@/components/AppBottomNav";
import StatusPage from "@/components/StatusPage";
import useMaintenanceStatus from "@/hooks/useMaintenanceStatus";
import { formatApiErrorMessage, parseJsonResponse } from "@/lib/api-error";
import { showConfirmAlert, showErrorAlert, showSuccessAlert } from "@/lib/sweetalert";
import styles from "./page.module.css";

export default function UpResellerPage() {
  const router = useRouter();
  const maintenanceStatus = useMaintenanceStatus();

  const [loading, setLoading] = useState(true);
  const [submitting, setSubmitting] = useState(false);
  const [user, setUser] = useState(null);
  const [resellerState, setResellerState] = useState({
    role: "user",
    resellerActive: false,
    request: null
  });
  
  const [form, setForm] = useState({
    fullName: "",
    businessName: "",
    contact: "",
    useCase: "",
    reason: "",
    monthlyOrders: ""
  });

  const loadData = useCallback(async () => {
    setLoading(true);
    try {
      const [meRes, resellerRes] = await Promise.all([
        fetch("/api/auth/me"),
        fetch("/api/reseller/request")
      ]);

      if (meRes.status === 401) return router.replace("/login");
      
      const meData = await meRes.json();
      const resellerData = await resellerRes.json();

      setUser(meData.user);
      setResellerState({
        role: resellerData.role || "user",
        resellerActive: resellerData.resellerActive,
        request: resellerData.request
      });
      
      setForm(prev => ({
        ...prev,
        fullName: prev.fullName || meData.user?.name || ""
      }));
    } catch (err) {
      console.error(err);
    } finally {
      setLoading(false);
    }
  }, [router]);

  useEffect(() => {
    loadData();
  }, [loadData]);

  const handleSubmit = async (e) => {
    e.preventDefault();
    const confirm = await showConfirmAlert({
      title: "Kirim Pengajuan?",
      text: "Data Anda akan ditinjau oleh tim kami.",
      icon: "question"
    });
    if (!confirm.isConfirmed) return;

    setSubmitting(true);
    try {
      const res = await fetch("/api/reseller/request", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(form)
      });
      const data = await res.json();
      if (!res.ok) throw new Error(data.message);
      
      showSuccessAlert("Berhasil", "Pengajuan reseller Anda telah dikirim.");
      loadData();
    } catch (err) {
      showErrorAlert("Gagal", err.message);
    } finally {
      setSubmitting(false);
    }
  };

  if (maintenanceStatus.enabled) return <StatusPage code="503" title="Maintenance" description={maintenanceStatus.message} />;
  if (loading) return <div className="d-flex justify-content-center align-items-center vh-100"><div className="spinner-border text-primary" /></div>;

  const isPending = resellerState.request?.status === "pending";

  return (
    <div className={styles.page}>
      <main className={`container ${styles.main}`}>
        
        {/* Hero Section */}
        <header className={styles.hero}>
          <span className={styles.kicker}><i className="bi bi-stars" /> Program Eksklusif</span>
          <h1 className={styles.title}>Bawa Bisnis Anda ke <span>Level Berikutnya</span></h1>
          <p className={styles.subtitle}>
            Bergabunglah sebagai reseller resmi dan nikmati akses API tanpa batas, harga khusus, dan dukungan teknis prioritas.
          </p>
        </header>

        {/* Benefits Grid */}
        <section className={styles.benefitsGrid}>
          {[
            { icon: 'bi-lightning-charge-fill', title: 'Akses API Kilat', desc: 'Endpoint RESTful yang stabil dan cepat untuk integrasi otomatis.' },
            { icon: 'bi-shield-check', title: 'IP Whitelisting', desc: 'Keamanan ekstra dengan membatasi akses API hanya dari server Anda.' },
            { icon: 'bi-graph-up-arrow', title: 'Harga Reseller', desc: 'Dapatkan margin keuntungan lebih besar dengan skema harga khusus.' }
          ].map((item, i) => (
            <div key={i} className={styles.benefitCard}>
              <div className={styles.iconWrapper}><i className={`bi ${item.icon}`} /></div>
              <h3>{item.title}</h3>
              <p>{item.desc}</p>
            </div>
          ))}
        </section>

        {/* Status / Form Section */}
        {resellerState.resellerActive ? (
          <div className={`${styles.statusAlert} bg-white border`}>
            <div className={`${styles.statusIcon} text-success`}><i className="bi bi-check-circle-fill" /></div>
            <h2>Akun Reseller Aktif</h2>
            <p className="text-muted">Selamat! Anda sudah memiliki akses penuh ke fitur reseller.</p>
            <Link href="/reseller" className="btn btn-primary btn-lg rounded-pill px-5">Masuk Dashboard Reseller</Link>
          </div>
        ) : isPending ? (
          <div className={`${styles.statusAlert} ${styles.statusPending}`}>
            <div className={styles.statusIcon}><i className="bi bi-hourglass-split" /></div>
            <h2>Sedang Ditinjau</h2>
            <p>Tim kami sedang memverifikasi data Anda. Proses ini biasanya memakan waktu 1-24 jam kerja.</p>
            <div className="mt-2 small">Diajukan pada: {new Date(resellerState.request.createdAt).toLocaleString()}</div>
          </div>
        ) : (
          <section className={styles.formCard}>
            <div className={styles.formHeader}>
              <h2>Formulir Pengajuan</h2>
              <p>Lengkapi data di bawah ini untuk memulai proses verifikasi.</p>
            </div>
            <div className={styles.formBody}>
              <form onSubmit={handleSubmit}>
                <div className={styles.formGrid}>
                  <div className={styles.inputGroup}>
                    <label>Nama Lengkap</label>
                    <input type="text" placeholder="Masukkan nama sesuai KTP" value={form.fullName} onChange={e => setForm({...form, fullName: e.target.value})} required />
                  </div>
                  <div className={styles.inputGroup}>
                    <label>Nama Bisnis / Toko</label>
                    <input type="text" placeholder="Nama brand atau panel Anda" value={form.businessName} onChange={e => setForm({...form, businessName: e.target.value})} required />
                  </div>
                  <div className={styles.inputGroup}>
                    <label>Kontak (WhatsApp/Telegram)</label>
                    <input type="text" placeholder="Contoh: @username atau 0812..." value={form.contact} onChange={e => setForm({...form, contact: e.target.value})} required />
                  </div>
                  <div className={styles.inputGroup}>
                    <label>Estimasi Order Per Bulan</label>
                    <select value={form.monthlyOrders} onChange={e => setForm({...form, monthlyOrders: e.target.value})} required>
                      <option value="">Pilih Estimasi</option>
                      <option value="100-500">100 - 500 Order</option>
                      <option value="501-1000">501 - 1000 Order</option>
                      <option value="1001+">1000+ Order</option>
                    </select>
                  </div>
                  <div className={`${styles.inputGroup} ${styles.fullWidth}`}>
                    <label>Kebutuhan API (Usecase)</label>
                    <textarea rows="3" placeholder="Jelaskan bagaimana Anda akan menggunakan API kami..." value={form.useCase} onChange={e => setForm({...form, useCase: e.target.value})} required />
                  </div>
                  <div className={`${styles.inputGroup} ${styles.fullWidth}`}>
                    <label>Alasan Memilih Kami</label>
                    <textarea rows="3" placeholder="Apa yang membuat Anda tertarik dengan layanan kami?" value={form.reason} onChange={e => setForm({...form, reason: e.target.value})} required />
                  </div>
                </div>
                <button type="submit" className={styles.submitBtn} disabled={submitting}>
                  {submitting ? <span className="spinner-border spinner-border-sm" /> : <i className="bi bi-send-fill" />}
                  Kirim Pengajuan Sekarang
                </button>
              </form>
            </div>
          </section>
        )}

      </main>
      <AppBottomNav active="/profile" user={user} />
    </div>
  );
}

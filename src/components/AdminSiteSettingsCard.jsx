"use client";

import { useEffect, useState } from "react";
import { mutate } from "swr";
import { getNokosServerOptions } from "@/lib/nokos-server";
import { TOPUP_METHODS } from "@/lib/topup-methods";
import { getDefaultSiteSettings } from "@/lib/site-settings";
import { showConfirmAlert, showErrorAlert, showSuccessAlert } from "@/lib/sweetalert";

function toBoolean(value) {
  if (value === true || value === 1) {
    return true;
  }

  const normalized = String(value || "").trim().toLowerCase();
  return normalized === "true" || normalized === "1" || normalized === "yes" || normalized === "on";
}

function normalizeServerStatusMap(value) {
  if (!value || typeof value !== "object" || Array.isArray(value)) {
    return {};
  }

  const normalized = {};
  for (const [key, raw] of Object.entries(value)) {
    normalized[String(key)] = toBoolean(raw);
  }
  return normalized;
}

function createSiteSettingsForm(settings) {
  const fallback = getDefaultSiteSettings();
  const source = settings && typeof settings === "object" ? settings : fallback;

  return {
    language: source.language || fallback.language,
    siteName: source.siteName || fallback.siteName,
    defaultTitle: source.defaultTitle || fallback.defaultTitle,
    titleSuffix: source.titleSuffix || fallback.titleSuffix,
    metaDescription: source.metaDescription || fallback.metaDescription,
    metaKeywords: source.metaKeywords || fallback.metaKeywords,
    metaAuthor: source.metaAuthor || fallback.metaAuthor,
    themeColor: source.themeColor || fallback.themeColor,
    themeRadius: source.themeRadius || fallback.themeRadius,
    themeShadow: source.themeShadow || fallback.themeShadow,
    telegramUsername: source.telegramUsername || "",
    robots: source.robots || fallback.robots,
    faviconUrl: source.faviconUrl || fallback.faviconUrl,
    logoUrl: source.logoUrl || fallback.logoUrl,
    ogImageUrl: source.ogImageUrl || "",
    ogTitle: source.ogTitle || "",
    ogDescription: source.ogDescription || "",
    maintenanceEnabled: toBoolean(source.maintenanceEnabled),
    maintenanceMessage: source.maintenanceMessage || "",
    referralBonusAmount: Math.max(0, Math.floor(Number(source.referralBonusAmount) || 0)),
    nokosServerStatus: normalizeServerStatusMap(source.nokosServerStatus),
    paymentFees:
      source.paymentFees && typeof source.paymentFees === "object" ? source.paymentFees : {},
    aiAssistantPrompt: source.aiAssistantPrompt || fallback.aiAssistantPrompt,
    aiAssistantGreeting: source.aiAssistantGreeting || fallback.aiAssistantGreeting,
    aiAssistantModel: source.aiAssistantModel || fallback.aiAssistantModel,
    aiAssistantThinkingLevel: source.aiAssistantThinkingLevel || fallback.aiAssistantThinkingLevel,
    aiAssistantGoogleSearchEnabled: source.aiAssistantGoogleSearchEnabled === undefined
      ? fallback.aiAssistantGoogleSearchEnabled
      : toBoolean(source.aiAssistantGoogleSearchEnabled),
    telegramNotificationTargets: Array.isArray(source.telegramNotificationTargets) ? source.telegramNotificationTargets.join(", ") : ""
  };
}

export default function AdminSiteSettingsCard({ initialSettings, onSaved }) {
  const [form, setForm] = useState(() => createSiteSettingsForm(initialSettings));
  const [faviconFile, setFaviconFile] = useState(null);
  const [logoFile, setLogoFile] = useState(null);
  const [ogImageFile, setOgImageFile] = useState(null);
  const [faviconPreviewUrl, setFaviconPreviewUrl] = useState("");
  const [logoPreviewUrl, setLogoPreviewUrl] = useState("");
  const [ogImagePreviewUrl, setOgImagePreviewUrl] = useState("");
  const [saving, setSaving] = useState(false);

  useEffect(() => {
    setForm(createSiteSettingsForm(initialSettings));
  }, [initialSettings]);

  useEffect(() => {
    if (!faviconFile) {
      setFaviconPreviewUrl(form.faviconUrl || "");
      return;
    }

    const objectUrl = URL.createObjectURL(faviconFile);
    setFaviconPreviewUrl(objectUrl);

    return () => {
      URL.revokeObjectURL(objectUrl);
    };
  }, [faviconFile, form.faviconUrl]);

  useEffect(() => {
    if (!logoFile) {
      setLogoPreviewUrl(form.logoUrl || "");
      return;
    }
    const objectUrl = URL.createObjectURL(logoFile);
    setLogoPreviewUrl(objectUrl);
    return () => URL.revokeObjectURL(objectUrl);
  }, [form.logoUrl, logoFile]);

  useEffect(() => {
    if (!ogImageFile) {
      setOgImagePreviewUrl(form.ogImageUrl || "");
      return;
    }

    const objectUrl = URL.createObjectURL(ogImageFile);
    setOgImagePreviewUrl(objectUrl);

    return () => {
      URL.revokeObjectURL(objectUrl);
    };
  }, [form.ogImageUrl, ogImageFile]);

  function updateField(name, value) {
    setForm((prev) => ({
      ...prev,
      [name]: value
    }));
  }

  function toggleServerStatus(serverId, isActive) {
    setForm((prev) => ({
      ...prev,
      nokosServerStatus: {
        ...(prev.nokosServerStatus || {}),
        [String(serverId)]: Boolean(isActive)
      }
    }));
  }

  function updatePaymentFee(methodId, value) {
    const amount = Math.floor(Number(value));
    setForm((prev) => ({
      ...prev,
      paymentFees: {
        ...(prev.paymentFees || {}),
        [String(methodId)]: Number.isFinite(amount) && amount >= 0 ? amount : 0
      }
    }));
  }

  async function handleSubmit(event) {
    event.preventDefault();

    const confirmation = await showConfirmAlert({
      title: "Simpan pengaturan website?",
      text: "Perubahan title, favicon, dan metadata akan langsung aktif.",
      confirmButtonText: "Ya, Simpan",
      cancelButtonText: "Batal"
    });
    if (!confirmation?.isConfirmed) {
      return;
    }

    setSaving(true);

    try {
      const formData = new FormData();
      formData.append("language", form.language);
      formData.append("siteName", form.siteName);
      formData.append("defaultTitle", form.defaultTitle);
      formData.append("titleSuffix", form.titleSuffix);
      formData.append("metaDescription", form.metaDescription);
      formData.append("metaKeywords", form.metaKeywords);
      formData.append("metaAuthor", form.metaAuthor);
      formData.append("themeColor", form.themeColor);
      formData.append("themeRadius", form.themeRadius);
      formData.append("themeShadow", form.themeShadow);
      formData.append("telegramUsername", form.telegramUsername);
      formData.append("robots", form.robots);
      formData.append("ogTitle", form.ogTitle);
      formData.append("ogDescription", form.ogDescription);
      formData.append("maintenanceEnabled", form.maintenanceEnabled ? "true" : "false");
      formData.append("maintenanceMessage", form.maintenanceMessage);
      formData.append("referralBonusAmount", String(form.referralBonusAmount || 0));
      formData.append("nokosServerStatus", JSON.stringify(form.nokosServerStatus || {}));
      formData.append("paymentFees", JSON.stringify(form.paymentFees || {}));
      formData.append("aiAssistantPrompt", form.aiAssistantPrompt || "");
      formData.append("aiAssistantGreeting", form.aiAssistantGreeting || "");
      formData.append("aiAssistantModel", form.aiAssistantModel || "");
      formData.append("aiAssistantThinkingLevel", form.aiAssistantThinkingLevel || "");
      formData.append("aiAssistantGoogleSearchEnabled", form.aiAssistantGoogleSearchEnabled ? "true" : "false");
      formData.append("telegramNotificationTargets", form.telegramNotificationTargets || "");

      if (faviconFile) {
        formData.append("favicon", faviconFile);
      }

      if (logoFile) {
        formData.append("logo", logoFile);
      }

      if (ogImageFile) {
        formData.append("ogImage", ogImageFile);
      }

      const response = await fetch("/api/admin/site-settings", {
        method: "POST",
        body: formData
      });

      const data = await response.json();
      if (!response.ok) {
        await showErrorAlert("Pengaturan gagal disimpan", data.message || "Cek form website lalu coba lagi.");
        return;
      }

      const nextSettings = createSiteSettingsForm(data.siteSettings);
      setForm(nextSettings);
      setFaviconFile(null);
      setOgImageFile(null);
      await Promise.all([
        // Trigger revalidation instead of passing partial data which might corrupt the SWR cache structure
        mutate("/api/site-settings"),
        mutate("/api/site-settings?maintenanceCheck=1")
      ]);
      window.dispatchEvent(new Event("site-settings-updated"));
      await showSuccessAlert("Website diperbarui", "Title, favicon, dan metadata website berhasil disimpan.");
      onSaved?.(data.siteSettings);
    } catch {
      await showErrorAlert("Terjadi kesalahan", "Pengaturan website tidak bisa disimpan saat ini.");
    } finally {
      setSaving(false);
    }
  }

  return (
    <div className="kv-card kv-card-popup-admin">
      <div className="kv-card-header">
        <div>
          <div className="kv-card-title">Pengaturan Website</div>
          <div className="kv-card-subtitle">Edit title website, favicon, meta description, keyword, dan Open Graph dari panel admin.</div>
        </div>
      </div>

      <form className="kv-popup-form" onSubmit={handleSubmit}>
        <div className="row g-3">
          <div className="col-12 col-xxl-7">
            <div className="row g-3">
              <div className="col-12">
                <div className="kv-maintenance-box">
                  <div className="kv-form-group">
                    <div className="d-flex align-items-center justify-content-between mb-2">
                      <div>
                        <label className="kv-label mb-1">Maintenance Mode</label>
                        <div className="form-text mt-0">Saat aktif, user umum akan melihat halaman maintenance. <strong>Admin tetap bisa mengakses situs.</strong></div>
                      </div>
                      <div className="form-check form-switch m-0 kv-admin-setting-switch">
                        <input
                          className="form-check-input"
                          type="checkbox"
                          id="maintenanceToggleTop"
                          checked={form.maintenanceEnabled}
                          onChange={(event) => updateField("maintenanceEnabled", event.target.checked)}
                        />
                        <label className="form-check-label" htmlFor="maintenanceToggleTop">
                          {form.maintenanceEnabled ? <span className="text-warning fw-bold">ON</span> : <span className="text-success fw-bold">OFF</span>}
                        </label>
                      </div>
                    </div>
                    {form.maintenanceEnabled && (
                      <textarea
                        className="form-control mt-2"
                        rows="2"
                        value={form.maintenanceMessage}
                        onChange={(event) => updateField("maintenanceMessage", event.target.value)}
                        placeholder="Contoh: Website sedang maintenance sebentar, coba lagi beberapa menit ya."
                      />
                    )}
                  </div>
                </div>
              </div>
              <div className="col-12 col-md-6">
                <label className="form-label">Bahasa Website</label>
                <select className="form-select" value={form.language} onChange={(event) => updateField("language", event.target.value)}>
                  <option value="id">Indonesia</option>
                  <option value="en">English</option>
                </select>
              </div>
              <div className="col-12 col-md-6">
                <label className="form-label">Nama Website</label>
                <input
                  type="text"
                  className="form-control"
                  value={form.siteName}
                  onChange={(event) => updateField("siteName", event.target.value)}
                  placeholder="ARYANOKOS"
                />
              </div>
              <div className="col-12 col-md-6">
                <label className="form-label">Default Title</label>
                <input
                  type="text"
                  className="form-control"
                  value={form.defaultTitle}
                  onChange={(event) => updateField("defaultTitle", event.target.value)}
                  placeholder="ARYANOKOS"
                />
              </div>
              <div className="col-12 col-md-6">
                <label className="form-label">Suffix Title</label>
                <input
                  type="text"
                  className="form-control"
                  value={form.titleSuffix}
                  onChange={(event) => updateField("titleSuffix", event.target.value)}
                  placeholder="ARYANOKOS"
                />
              </div>
              <div className="col-12 col-md-6">
                <label className="form-label">Main Theme Color</label>
                <div className="kv-admin-color-row">
                  <input
                    type="color"
                    className="form-control form-control-color"
                    value={form.themeColor}
                    onChange={(event) => updateField("themeColor", event.target.value)}
                    title="Pilih warna utama"
                  />
                  <input
                    type="text"
                    className="form-control"
                    value={form.themeColor}
                    onChange={(event) => updateField("themeColor", event.target.value)}
                    placeholder="#10b981"
                  />
                </div>
              </div>
              <div className="col-12 col-md-6">
                <label className="form-label">Rounded Corners</label>
                <select className="form-select" value={form.themeRadius} onChange={(event) => updateField("themeRadius", event.target.value)}>
                  <option value="4px">Sharp (4px)</option>
                  <option value="8px">Standard (8px)</option>
                  <option value="14px">Rounded (14px)</option>
                  <option value="20px">Extra Rounded (20px)</option>
                  <option value="30px">Pill (30px)</option>
                </select>
              </div>
              <div className="col-12 col-md-6">
                <label className="form-label">Card Shadow Style</label>
                <select className="form-select" value={form.themeShadow} onChange={(event) => updateField("themeShadow", event.target.value)}>
                  <option value="none">Flat (Tanpa Shadow)</option>
                  <option value="light">Light Shadow</option>
                  <option value="soft">Soft & Modern</option>
                  <option value="strong">Deep & Bold</option>
                </select>
              </div>
              <div className="col-12 col-md-6">
                <label className="form-label">Meta Author</label>
                <input
                  type="text"
                  className="form-control"
                  value={form.metaAuthor}
                  onChange={(event) => updateField("metaAuthor", event.target.value)}
                  placeholder="ARYANOKOS"
                />
              </div>
              <div className="col-12 col-md-6">
                <label className="form-label">Robots SEO</label>
                <input
                  type="text"
                  className="form-control"
                  value={form.robots}
                  onChange={(event) => updateField("robots", event.target.value)}
                  placeholder="index, follow"
                />
              </div>
              <div className="col-12">
                <label className="form-label">Meta Description</label>
                <textarea
                  className="form-control"
                  rows="3"
                  value={form.metaDescription}
                  onChange={(event) => updateField("metaDescription", event.target.value)}
                  placeholder="Deskripsi website untuk browser dan SEO."
                />
              </div>
              <div className="col-12 col-md-6">
                <label className="form-label">Telegram Bot Username</label>
                <div className="input-group">
                  <span className="input-group-text">@</span>
                  <input
                    type="text"
                    className="form-control"
                    value={form.telegramUsername}
                    onChange={(event) => updateField("telegramUsername", event.target.value)}
                    placeholder="aryanokos_bot"
                  />
                </div>
                <small className="form-text text-muted">Untuk fitur login Telegram, daftarkan domain di BotFather.</small>
              </div>
              <div className="col-12 col-md-6">
                <label className="form-label">Admin Telegram Channel/ID</label>
                <input
                  type="text"
                  className="form-control"
                  value={form.telegramNotificationTargets}
                  onChange={(event) => updateField("telegramNotificationTargets", event.target.value)}
                  placeholder="@channel_username atau -100123456789"
                />
                <small className="form-text text-muted">Pisahkan dengan koma jika lebih dari satu. Bot harus jadi admin di channel tersebut.</small>
              </div>
              <div className="col-12">
                <div className="kv-maintenance-box">
                  <div className="kv-admin-setting-head mb-2">
                    <div>
                      <label className="form-label mb-1">Persona AI Assistant</label>
                      <div className="form-text mt-0">Atur AI Assistant harus berperan sebagai siapa saat menjawab user.</div>
                    </div>
                    <div className="form-check form-switch m-0 kv-admin-setting-switch">
                      <input
                        id="aiAssistantGoogleSearchEnabled"
                        type="checkbox"
                        className="form-check-input"
                        checked={form.aiAssistantGoogleSearchEnabled}
                        onChange={(event) => updateField("aiAssistantGoogleSearchEnabled", event.target.checked)}
                      />
                      <label className="form-check-label" htmlFor="aiAssistantGoogleSearchEnabled">
                        Google Search
                      </label>
                    </div>
                  </div>
                  <div className="row g-2 mb-2">
                    <div className="col-12 col-md-6">
                      <label className="form-label">Model AI (Groq)</label>
                      <select
                        className="form-select"
                        value={form.aiAssistantModel}
                        onChange={(event) => updateField("aiAssistantModel", event.target.value)}
                      >
                        <option value="qwen/qwen3-32b">Qwen 3 32B (Default)</option>
                        <option value="qwen-2.5-coder-32b">Qwen 2.5 Coder 32B</option>
                        <option value="llama-3.3-70b-versatile">Llama 3.3 70B Versatile</option>
                        <option value="deepseek-r1-distill-llama-70b">DeepSeek R1 Distill Llama 70B</option>
                        <option value="gemma2-9b-it">Gemma 2 9B IT</option>
                        {form.aiAssistantModel && !["qwen/qwen3-32b", "qwen-2.5-coder-32b", "llama-3.3-70b-versatile", "deepseek-r1-distill-llama-70b", "gemma2-9b-it"].includes(form.aiAssistantModel) && (
                          <option value={form.aiAssistantModel}>{form.aiAssistantModel} (Kustom)</option>
                        )}
                      </select>
                    </div>
                    <div className="col-12 col-md-6">
                      <label className="form-label">Thinking Level</label>
                      <select
                        className="form-select"
                        value={form.aiAssistantThinkingLevel}
                        onChange={(event) => updateField("aiAssistantThinkingLevel", event.target.value)}
                      >
                        <option value="LOW">Low</option>
                        <option value="MEDIUM">Medium</option>
                        <option value="HIGH">High</option>
                      </select>
                    </div>
                  </div>
                  <label className="form-label">Kalimat Pembuka AI</label>
                  <input
                    type="text"
                    className="form-control mb-2"
                    value={form.aiAssistantGreeting}
                    onChange={(event) => updateField("aiAssistantGreeting", event.target.value)}
                    placeholder="Halo! Ada yang bisa saya bantu?"
                  />
                  <label className="form-label">Prompt Persona</label>
                  <textarea
                    className="form-control"
                    rows="6"
                    value={form.aiAssistantPrompt}
                    onChange={(event) => updateField("aiAssistantPrompt", event.target.value)}
                    placeholder="Contoh: Kamu adalah CS ARYANOKOS yang ramah, cepat, dan selalu memberi arahan menu."
                  />
                </div>
              </div>
              <div className="col-12">
                <label className="form-label">Meta Keywords</label>
                <textarea
                  className="form-control"
                  rows="2"
                  value={form.metaKeywords}
                  onChange={(event) => updateField("metaKeywords", event.target.value)}
                  placeholder="nokos, otp, nomor virtual, top up"
                />
              </div>
              <div className="col-12 col-md-6">
                <label className="form-label">Upload Favicon</label>
                <input type="file" accept="image/*,.ico" className="form-control" onChange={(event) => setFaviconFile(event.target.files?.[0] || null)} />
              </div>
              <div className="col-12 col-md-6">
                <label className="form-label">Upload Logo Utama</label>
                <input type="file" accept="image/*" className="form-control" onChange={(event) => setLogoFile(event.target.files?.[0] || null)} />
              </div>
              <div className="col-12 col-md-6">
                <label className="form-label">Upload OG Image (Share)</label>
                <input type="file" accept="image/*" className="form-control" onChange={(event) => setOgImageFile(event.target.files?.[0] || null)} />
              </div>
              <div className="col-12 col-md-6">
                <label className="form-label">OG Title</label>
                <input
                  type="text"
                  className="form-control"
                  value={form.ogTitle}
                  onChange={(event) => updateField("ogTitle", event.target.value)}
                  placeholder="Judul share sosial media"
                />
              </div>
              <div className="col-12 col-md-6">
                <label className="form-label">OG Description</label>
                <input
                  type="text"
                  className="form-control"
                  value={form.ogDescription}
                  onChange={(event) => updateField("ogDescription", event.target.value)}
                  placeholder="Deskripsi share sosial media"
                />
              </div>
              <div className="col-12">
                <div className="kv-maintenance-box">
                  <div className="kv-admin-setting-head mb-2">
                    <div>
                      <label className="form-label mb-1">Bonus Referral</label>
                      <div className="form-text mt-0">Saldo yang diberikan ke pemilik kode referral setiap referralnya melakukan top up sukses.</div>
                    </div>
                  </div>
                  <div className="input-group">
                    <span className="input-group-text">Rp</span>
                    <input
                      type="number"
                      className="form-control"
                      value={form.referralBonusAmount}
                      onChange={(event) => updateField("referralBonusAmount", Math.max(0, Math.floor(Number(event.target.value) || 0)))}
                      min="0"
                    />
                  </div>
                </div>
              </div>

              <div className="col-12">
                <div className="kv-maintenance-box">
                  <div className="kv-admin-setting-head mb-2">
                    <div>
                      <label className="form-label mb-1">Biaya Admin Top Up</label>
                      <div className="form-text mt-0">Set biaya tambahan (admin fee) untuk setiap metode pembayaran saldo.</div>
                    </div>
                  </div>
                  <div className="row g-2">
                    {TOPUP_METHODS.map((method) => (
                      <div key={`admin-fee-${method.id}`} className="col-12 col-md-6">
                        <div className="kv-admin-fee-item border rounded p-2">
                          <div className="kv-admin-fee-info">
                            { }
                            <img src={method.icon} alt={method.id} style={{ width: 24, height: 24, objectFit: "contain" }} />
                            <small className="fw-semibold">{method.label.id}</small>
                          </div>
                          <div className="input-group input-group-sm kv-admin-fee-input">
                            <span className="input-group-text">Rp</span>
                            <input
                              type="number"
                              className="form-control"
                              value={form.paymentFees?.[method.id] ?? 0}
                              onChange={(e) => updatePaymentFee(method.id, e.target.value)}
                              min="0"
                            />
                          </div>
                        </div>
                      </div>
                    ))}
                  </div>
                </div>
              </div>

              <div className="col-12">
                <div className="kv-maintenance-box">
                  <div className="kv-admin-setting-head mb-2">
                    <div>
                      <label className="form-label mb-1">Status Server OTP</label>
                      <div className="form-text mt-0">Nonaktifkan server tertentu agar user tidak bisa memilih server tersebut.</div>
                    </div>
                  </div>
                  <div className="d-flex flex-column gap-2">
                    {getNokosServerOptions(form).map((server) => (
                      <div
                        key={`admin-server-status-${server.id}`}
                        className="kv-admin-server-item border rounded p-2"
                      >
                        <div className="kv-admin-server-copy">
                          <div className="d-flex align-items-center gap-2 flex-wrap">
                            <strong>{server.name}</strong>
                            <span className={`badge ${server.isActive ? "bg-success-subtle text-success-emphasis" : "bg-warning text-dark"}`}>
                              {server.isActive ? "Aktif" : "Sedang dinonaktifkan"}
                            </span>
                          </div>
                          <div className="form-text mt-0">
                            {server.isActive ? "Aktif untuk user" : "Sedang dinonaktifkan"}
                          </div>
                        </div>
                        <div className="form-check form-switch m-0 kv-admin-server-switch">
                          <input
                            id={`server-status-${server.id}`}
                            type="checkbox"
                            className="form-check-input"
                            checked={server.isActive}
                            onChange={(event) => toggleServerStatus(server.id, event.target.checked)}
                          />
                          <label className="form-check-label" htmlFor={`server-status-${server.id}`}>
                            {server.isActive ? "Aktif" : "Nonaktif"}
                          </label>
                        </div>
                      </div>
                    ))}
                  </div>
                </div>
              </div>

            </div>

            <button type="submit" className="btn btn-success mt-3" disabled={saving}>
              {saving ? "Menyimpan..." : "Simpan Pengaturan Website"}
            </button>
          </div>

          <div className="col-12 col-xxl-5">
            <div className="kv-popup-preview kv-site-preview kv-admin-settings-preview">
              <div className="kv-popup-preview-head">
                <strong>Preview Metadata</strong>
                <span className={`badge ${form.maintenanceEnabled ? "bg-warning text-dark" : "bg-success-subtle text-success-emphasis"}`}>
                  {form.maintenanceEnabled ? "Maintenance ON" : "Live"}
                </span>
              </div>

              <div className="kv-site-preview-meta">
                <div className="kv-site-preview-favicon-wrap">
                  {faviconPreviewUrl ? (
                    <>
                      { }
                      <img src={faviconPreviewUrl} alt="Favicon preview" className="kv-site-preview-favicon" />
                    </>
                  ) : (
                    <div className="kv-site-preview-favicon kv-site-preview-favicon-empty">?</div>
                  )}
                  <div>
                    <strong>{form.defaultTitle || form.siteName}</strong>
                    <small>{form.titleSuffix ? `${form.defaultTitle || form.siteName} | ${form.titleSuffix}` : form.defaultTitle || form.siteName}</small>
                  </div>
                </div>
                <p>{form.metaDescription}</p>
                <span className="kv-site-preview-tag">{form.themeColor}</span>
              </div>

              {ogImagePreviewUrl ? (
                <>
                  { }
                  <img src={ogImagePreviewUrl} alt="Open Graph preview" className="kv-popup-preview-image" />
                </>
              ) : (
                <div className="kv-popup-preview-empty">Belum ada gambar Open Graph.</div>
              )}

              <div className="kv-popup-preview-body">
                <h3>{form.ogTitle || form.defaultTitle || form.siteName}</h3>
                <p>{form.ogDescription || form.metaDescription}</p>
                {form.maintenanceEnabled && form.maintenanceMessage ? (
                  <p className="mb-0">{form.maintenanceMessage}</p>
                ) : null}
                <small className="kv-site-preview-keywords">{form.metaKeywords}</small>
              </div>
            </div>
          </div>
        </div>
      </form>
    </div>
  );
}

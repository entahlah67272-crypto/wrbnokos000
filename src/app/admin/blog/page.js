"use client";

import Link from "next/link";
import { useCallback, useEffect, useState } from "react";
import { useRouter } from "next/navigation";
import { formatApiErrorMessage, parseJsonResponse } from "@/lib/api-error";
import { showConfirmAlert, showErrorAlert, showSuccessAlert } from "@/lib/sweetalert";

function createEmptyForm() {
  return {
    title: "",
    description: "",
    content: "",
    keywords: "ARYANOKOS",
    imageUrl: ""
  };
}

function formatDate(value) {
  const parsed = new Date(value);
  if (Number.isNaN(parsed.getTime())) {
    return "-";
  }

  return parsed.toLocaleString("id-ID", {
    dateStyle: "medium",
    timeStyle: "short"
  });
}

export default function AdminBlogPage() {
  const router = useRouter();
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [blogs, setBlogs] = useState([]);
  const [form, setForm] = useState(createEmptyForm);
  const [imageFile, setImageFile] = useState(null);
  const [previewUrl, setPreviewUrl] = useState("");
  const [keywordDrafts, setKeywordDrafts] = useState({});
  const [savingKeywordId, setSavingKeywordId] = useState("");

  const loadData = useCallback(async () => {
    setLoading(true);
    try {
      const meResponse = await fetch("/api/auth/me", { cache: "no-store" });
      if (meResponse.status === 401) {
        router.replace("/401");
        return;
      }

      const mePayload = await parseJsonResponse(meResponse);
      if (!meResponse.ok || !mePayload?.user) {
        await showErrorAlert("Gagal memuat akun", formatApiErrorMessage(mePayload, "Tidak bisa membaca sesi login."));
        return;
      }

      if (mePayload.user.role !== "admin") {
        router.replace("/403");
        return;
      }

      const response = await fetch("/api/admin/blog", { cache: "no-store" });
      if (response.status === 401) {
        router.replace("/401", { scroll: false });
        return;
      }

      if (response.status === 403) {
        router.replace("/403", { scroll: false });
        return;
      }

      const data = await parseJsonResponse(response);
      if (!response.ok) {
        await showErrorAlert("Gagal memuat blog", formatApiErrorMessage(data, "Tidak bisa memuat data blog admin."));
        return;
      }

      const normalizedBlogs = Array.isArray(data?.blogs) ? data.blogs : [];
      setBlogs(normalizedBlogs);
      setKeywordDrafts(
        normalizedBlogs.reduce((acc, blog) => {
          acc[blog.id] = String(blog.keywordText || blog.keywords?.join(", ") || "ARYANOKOS");
          return acc;
        }, {})
      );
    } catch {
      await showErrorAlert("Terjadi kesalahan", "Gagal memuat halaman blog admin.");
    } finally {
      setLoading(false);
    }
  }, [router]);

  useEffect(() => {
    loadData();
  }, [loadData]);

  useEffect(() => {
    if (imageFile) {
      const objectUrl = URL.createObjectURL(imageFile);
      setPreviewUrl(objectUrl);
      return () => URL.revokeObjectURL(objectUrl);
    }

    setPreviewUrl(form.imageUrl || "");
    return undefined;
  }, [imageFile, form.imageUrl]);

  function updateField(name, value) {
    setForm((prev) => ({
      ...prev,
      [name]: value
    }));
  }

  async function handleSubmit(event) {
    event.preventDefault();

    const confirmation = await showConfirmAlert({
      title: "Tambahkan blog sekarang?",
      text: "Artikel akan langsung tampil di halaman /blog dan sitemap akan diperbarui.",
      confirmButtonText: "Ya, Tambahkan",
      cancelButtonText: "Batal"
    });
    if (!confirmation?.isConfirmed) {
      return;
    }

    setSaving(true);
    try {
      const formData = new FormData();
      formData.append("title", form.title);
      formData.append("description", form.description);
      formData.append("content", form.content);
      formData.append("keywords", form.keywords);
      formData.append("imageUrl", form.imageUrl);
      if (imageFile) {
        formData.append("image", imageFile);
      }

      const response = await fetch("/api/admin/blog", {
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
        await showErrorAlert("Tambah blog gagal", formatApiErrorMessage(data, "Artikel tidak dapat disimpan."));
        return;
      }

      setForm(createEmptyForm());
      setImageFile(null);
      await showSuccessAlert("Blog berhasil ditambahkan", data?.message || "Artikel sudah muncul di halaman blog.");
      await loadData();
    } catch {
      await showErrorAlert("Tambah blog gagal", "Terjadi kesalahan saat menyimpan artikel.");
    } finally {
      setSaving(false);
    }
  }

  async function handleSaveKeyword(blogId) {
    const keywordText = String(keywordDrafts[blogId] || "").trim();
    if (!keywordText) {
      await showErrorAlert("Keyword kosong", "Minimal isi satu keyword. Contoh: ARYANOKOS, nokos murah");
      return;
    }

    setSavingKeywordId(blogId);
    try {
      const response = await fetch("/api/admin/blog", {
        method: "PATCH",
        headers: {
          "Content-Type": "application/json"
        },
        body: JSON.stringify({
          blogId,
          keywords: keywordText
        })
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
        await showErrorAlert("Update keyword gagal", formatApiErrorMessage(data, "Keyword blog tidak bisa diperbarui."));
        return;
      }

      setBlogs((prev) =>
        prev.map((item) =>
          item.id === blogId
            ? {
                ...item,
                keywords: data?.blog?.keywords || item.keywords,
                keywordText: data?.blog?.keywordText || item.keywordText
              }
            : item
        )
      );
      setKeywordDrafts((prev) => ({
        ...prev,
        [blogId]: data?.blog?.keywordText || keywordText
      }));
      await showSuccessAlert("Keyword tersimpan", data?.message || "Keyword blog sudah diperbarui.");
    } catch {
      await showErrorAlert("Update keyword gagal", "Terjadi kesalahan saat menyimpan keyword.");
    } finally {
      setSavingKeywordId("");
    }
  }

  if (loading) {
    return (
      <div className="container py-5">
        <div className="text-center py-5">
          <div className="spinner-border text-success" role="status" />
          <p className="mt-3 mb-0 text-muted">Memuat manajemen blog...</p>
        </div>
      </div>
    );
  }

  return (
    <div className="container py-4 py-lg-5">
      <div className="d-flex flex-wrap align-items-center justify-content-between gap-3 mb-4">
        <div>
          <h1 className="h3 mb-1">Kelola Blog</h1>
          <p className="text-muted mb-0">Tambah artikel baru untuk tampil di halaman /blog.</p>
        </div>
        <div className="d-flex gap-2">
          <Link href="/admin" className="btn btn-outline-secondary" scroll={false}>
            <i className="bi bi-arrow-left me-2" />
            Kembali ke Admin
          </Link>
          <Link href="/blog" className="btn btn-success" target="_blank" rel="noreferrer" scroll={false}>
            <i className="bi bi-box-arrow-up-right me-2" />
            Buka Blog
          </Link>
        </div>
      </div>

      <div className="row g-4">
        <div className="col-12 col-lg-6">
          <div className="card shadow-sm h-100">
            <div className="card-body p-4">
              <h2 className="h5 mb-3">Tambah Artikel Baru</h2>
              <form onSubmit={handleSubmit}>
                <div className="mb-3">
                  <label className="form-label">Judul</label>
                  <input
                    type="text"
                    className="form-control"
                    value={form.title}
                    onChange={(event) => updateField("title", event.target.value)}
                    placeholder="Contoh: Tips beli nokos yang aman"
                    required
                  />
                </div>

                <div className="mb-3">
                  <label className="form-label">Deskripsi Singkat</label>
                  <textarea
                    className="form-control"
                    rows="3"
                    value={form.description}
                    onChange={(event) => updateField("description", event.target.value)}
                    placeholder="Deskripsi untuk kartu blog. Kalau panjang, di halaman list akan dipotong ..."
                  />
                </div>

                <div className="mb-3">
                  <label className="form-label">Konten Lengkap</label>
                  <textarea
                    className="form-control"
                    rows="8"
                    value={form.content}
                    onChange={(event) => updateField("content", event.target.value)}
                    placeholder="Isi artikel lengkap yang akan tampil setelah user klik detail."
                    required
                  />
                </div>

                <div className="mb-3">
                  <label className="form-label">Keyword SEO (pisahkan koma)</label>
                  <input
                    type="text"
                    className="form-control"
                    value={form.keywords}
                    onChange={(event) => updateField("keywords", event.target.value)}
                    placeholder="ARYANOKOS, nokos murah, nomor virtual"
                  />
                  <div className="form-text">Keyword ini akan dipakai di meta tag artikel. ARYANOKOS akan selalu ikut.</div>
                </div>

                <div className="mb-3">
                  <label className="form-label">URL Gambar (opsional)</label>
                  <input
                    type="text"
                    className="form-control"
                    value={form.imageUrl}
                    onChange={(event) => updateField("imageUrl", event.target.value)}
                    placeholder="https://... atau /uploads/..."
                  />
                </div>

                <div className="mb-3">
                  <label className="form-label">Upload Gambar (opsional)</label>
                  <input
                    type="file"
                    className="form-control"
                    accept="image/*"
                    onChange={(event) => setImageFile(event.target.files?.[0] || null)}
                  />
                </div>

                <button type="submit" className="btn btn-success" disabled={saving}>
                  {saving ? "Menyimpan..." : "Simpan Blog"}
                </button>
              </form>
            </div>
          </div>
        </div>

        <div className="col-12 col-lg-6">
          <div className="card shadow-sm mb-4">
            <div className="card-body p-4">
              <h2 className="h6 mb-3">Preview Gambar</h2>
              {previewUrl ? (
                <>
                  {/* eslint-disable-next-line @next/next/no-img-element */}
                  <img src={previewUrl} alt="Preview blog" className="img-fluid rounded border" />
                </>
              ) : (
                <div className="text-center py-5 border rounded text-muted">Belum ada gambar dipilih.</div>
              )}
            </div>
          </div>

          <div className="card shadow-sm">
            <div className="card-body p-4">
              <h2 className="h6 mb-3">Daftar Blog ({blogs.length})</h2>
              {blogs.length === 0 ? (
                <p className="text-muted mb-0">Belum ada artikel.</p>
              ) : (
                <div className="list-group">
                  {blogs.map((blog) => (
                    <div key={blog.id} className="list-group-item">
                      <div className="d-flex align-items-start justify-content-between gap-3">
                        <div>
                          <strong className="d-block">{blog.title}</strong>
                          <small className="text-muted d-block mt-1">/{blog.slug}</small>
                          <small className="text-muted d-block">{formatDate(blog.createdAt)}</small>
                          <div className="mt-2">
                            <label className="form-label small mb-1">Keyword</label>
                            <input
                              type="text"
                              className="form-control form-control-sm"
                              value={keywordDrafts[blog.id] || ""}
                              onChange={(event) =>
                                setKeywordDrafts((prev) => ({
                                  ...prev,
                                  [blog.id]: event.target.value
                                }))
                              }
                              placeholder="ARYANOKOS, nokos, otp"
                            />
                          </div>
                        </div>
                        <div className="d-flex flex-column gap-2">
                          <Link href={`/blog/${blog.slug}`} className="btn btn-outline-success btn-sm" target="_blank" rel="noreferrer" scroll={false}>
                            Lihat
                          </Link>
                          <button
                            type="button"
                            className="btn btn-primary btn-sm"
                            onClick={() => handleSaveKeyword(blog.id)}
                            disabled={savingKeywordId === blog.id}
                          >
                            {savingKeywordId === blog.id ? "Menyimpan..." : "Save Keyword"}
                          </button>
                        </div>
                      </div>
                    </div>
                  ))}
                </div>
              )}
            </div>
          </div>
        </div>
      </div>
    </div>
  );
}

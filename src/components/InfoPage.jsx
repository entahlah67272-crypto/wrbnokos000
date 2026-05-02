import Link from "next/link";

export default function InfoPage({ title, lastUpdated, children }) {
  return (
    <div className="kv-user-app container-fluid p-0">
      <div className="kv-dep-header px-4 py-5 shadow-sm border-bottom mb-4">
        <div className="row align-items-center">
          <div className="col-auto">
            <Link href="/" className="btn btn-light rounded-circle shadow-sm" aria-label="Kembali ke beranda">
              <i className="bi bi-arrow-left" />
            </Link>
          </div>
          <div className="col">
            <h1 className="h3 mb-1 fw-bold">{title}</h1>
            <p className="text-white text-opacity-75 small mb-0">Terakhir diperbarui: {lastUpdated}</p>
          </div>
        </div>
      </div>

      <div className="container px-4 pb-5">
        <div className="card shadow-sm border-0 rounded-4 overflow-hidden" style={{ background: 'var(--card)', color: 'var(--text)' }}>
          <div className="card-body p-4 p-md-5 fs-6 lh-lg">
            {children}
          </div>
        </div>
        
        <div className="text-center mt-4">
          <Link href="/" className="btn btn-success rounded-pill px-4 shadow-sm">
            Kembali ke Beranda
          </Link>
        </div>
      </div>
    </div>
  );
}

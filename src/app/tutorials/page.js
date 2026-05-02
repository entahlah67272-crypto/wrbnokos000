"use client";

import Link from "next/link";
import AppBottomNav from "@/components/AppBottomNav";
import StatusPage from "@/components/StatusPage";
import { useCurrentUser } from "@/hooks/useCurrentUser";
import useSiteSettings from "@/hooks/useSiteSettings";
import useMaintenanceStatus from "@/hooks/useMaintenanceStatus";
import { getTutorialContent } from "@/lib/tutorials";
import { getUiCopy } from "@/lib/ui-copy";

export default function TutorialsPage() {
  const siteSettings = useSiteSettings();
  const maintenanceStatus = useMaintenanceStatus();
  const copy = getUiCopy(siteSettings.language);
  const tutorials = getTutorialContent(siteSettings.language);
  const { user } = useCurrentUser();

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
    <div className="kv-user-app kv-has-bottom-nav">
      <div className="kv-dep-header px-3 py-4 shadow-sm border-bottom">
        <div className="d-flex align-items-center gap-3">
          <Link href={user ? "/profile" : "/"} className="btn btn-light rounded-circle shadow-sm" aria-label="Kembali" scroll={false}>
            <i className="bi bi-arrow-left" />
          </Link>
          <div>
            <h1 className="h4 mb-1 fw-bold">{tutorials.title}</h1>
            <p className="text-muted small mb-0">{tutorials.subtitle}</p>
          </div>
        </div>
      </div>

      <div className="container px-3 py-4">
        <div className="row g-3 mb-3">
          {tutorials.items.map((item, index) => (
            <div key={item.id} className="col-12">
              <article className="kv-card kv-card-padded kv-tutorial-card">
                <div className="kv-tutorial-card-head">
                  <div className="kv-tutorial-card-title">
                    <span className="kv-tutorial-icon">
                      <i className={`bi ${item.icon}`} />
                    </span>
                    <div>
                      <div className="kv-tutorial-step">Tutorial {index + 1}</div>
                      <h2>{item.title}</h2>
                    </div>
                  </div>
                  <Link href={item.actionHref} className="kv-btn kv-btn-outline kv-btn-sm" scroll={false}>
                    <i className="bi bi-box-arrow-up-right" />
                    {item.actionLabel}
                  </Link>
                </div>

                <p className="kv-tutorial-summary">{item.summary}</p>

                <div className="kv-tutorial-steps">
                  {item.steps.map((step, stepIndex) => (
                    <div key={`${item.id}-${stepIndex + 1}`} className="kv-tutorial-step-item">
                      <span>{stepIndex + 1}</span>
                      <p>{step}</p>
                    </div>
                  ))}
                </div>
              </article>
            </div>
          ))}
        </div>

        <div className="kv-card kv-card-padded">
          <div className="kv-section-title kv-section-title-compact">
            <i className="bi bi-lightning-charge-fill" />
            <span>{copy.profile_actionsTitle || "Quick Actions"}</span>
          </div>

          <div className="d-grid gap-2">
            <Link href={user ? "/dashboard" : "/login"} className="kv-btn kv-btn-primary kv-btn-full" scroll={false}>
              <i className="bi bi-phone-fill" />
              {copy.profile_openDashboard || "Open Dashboard"}
            </Link>
            <Link href={user ? "/topup" : "/login"} className="kv-btn kv-btn-outline kv-btn-full" scroll={false}>
              <i className="bi bi-wallet2" />
              {copy.profile_openTopup || "Top Up Balance"}
            </Link>
          </div>
        </div>
      </div>

      <AppBottomNav active="/tutorials" user={user} />
    </div>
  );
}

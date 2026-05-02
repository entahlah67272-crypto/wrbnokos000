import Image from "next/image";
import Link from "next/link";
import useSiteSettings from "@/hooks/useSiteSettings";
import { getUiCopy } from "@/lib/ui-copy";

function isExternalUrl(value) {
  const src = String(value || "").trim();
  return src.startsWith("http://") || src.startsWith("https://") || src.startsWith("//");
}

export default function AppBottomNav({ active, user }) {
  const siteSettings = useSiteSettings();
  const copy = getUiCopy(siteSettings.language);
  const items = [{ href: "/", icon: "bi-house-door-fill", label: copy.nav_home }];

  if (user) {
    items.push(
      { href: "/dashboard", icon: "bi-phone-fill", label: copy.nav_nokos },
      { href: "/orders", icon: "bi-clock-history", label: copy.nav_history || copy.dashboard_historyTitle || "Riwayat" },
      { href: "/topup", icon: "bi-wallet2", label: copy.nav_deposit },
      { href: "/profile", icon: "bi-person-circle", label: copy.nav_profile || "Profil" }
    );

    if (user.role === "admin") {
      items.push({ href: "/admin", icon: "bi-grid-1x2-fill", label: copy.nav_admin });
    }
  } else {
    items.push(
      { href: "/login", icon: "bi-box-arrow-in-right", label: copy.nav_login },
      { href: "/register", icon: "bi-person-plus-fill", label: copy.nav_register }
    );
  }
  return (
    <nav
      className="kv-bottom-nav"
      aria-label={copy.nav_quickNavigation || "Navigasi cepat"}
    >
      {items.map((item) => (
        <Link
          key={item.href}
          href={item.href}
          className={`kv-nav-item ${active === item.href ? "active" : ""}`}
          scroll={false}
          aria-label={item.label}
          title={item.label}
        >
          {item.href === "/profile" && user?.avatarUrl ? (
            isExternalUrl(user.avatarUrl) ? (
              <img
                src={user.avatarUrl}
                alt="Avatar"
                className="kv-nav-avatar"
                width={24}
                height={24}
                loading="lazy"
                decoding="async"
                onError={(event) => {
                  event.currentTarget.onerror = null;
                  event.currentTarget.src = "/favicon.png";
                }}
              />
            ) : (
              <Image
                src={user.avatarUrl}
                alt="Avatar"
                className="kv-nav-avatar"
                width={24}
                height={24}
                unoptimized
                onError={(event) => {
                  event.currentTarget.onerror = null;
                  event.currentTarget.src = "/favicon.png";
                }}
              />
            )
          ) : (
            <i className={`bi ${item.icon}`} />
          )}
          <span className="kv-nav-label">{item.label}</span>
        </Link>
      ))}
    </nav>
  );
}

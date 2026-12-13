"use client";

import Link from "next/link";
import { usePathname, useRouter } from "next/navigation";
import { useState } from "react";
import { BrandMark } from "./BrandMark";

export function AppHeader({ supplierCount }: { supplierCount: number | null }) {
  const pathname = usePathname();
  const router = useRouter();
  const [signingOut, setSigningOut] = useState(false);

  async function handleLogout() {
    setSigningOut(true);
    try {
      await fetch("/api/auth/logout", { method: "POST" });
    } finally {
      router.push("/login");
      router.refresh();
    }
  }

  return (
    <header className="header-bar">
      <div className="header-inner">
        <div
          className="nav-links header-brand-stack"
          style={{ gap: "1rem" }}
        >
          <BrandMark />
          <nav aria-label="Primary" className="nav-links">
            <Link
              href="/"
              className="nav-link"
              aria-current={pathname === "/" ? "page" : undefined}
            >
              Import
            </Link>
            <Link
              href="/suppliers"
              className="nav-link"
              aria-current={pathname === "/suppliers" ? "page" : undefined}
            >
              Suppliers{supplierCount !== null ? ` (${supplierCount})` : ""}
            </Link>
          </nav>
        </div>

        <div className="header-actions-stack">
          <button
            type="button"
            className="btn btn-secondary"
            onClick={handleLogout}
            disabled={signingOut}
          >
            {signingOut ? "Signing out..." : "Sign out"}
          </button>
        </div>
      </div>
    </header>
  );
}

"use client";

import type { ReactNode } from "react";
import { AppHeader } from "./AppHeader";
import { LiquidBackdrop } from "./LiquidBackdrop";

export function DashboardFrame({
  supplierCount,
  children,
}: {
  supplierCount: number | null;
  children: ReactNode;
}) {
  return (
    <div className="dash-shell">
      <LiquidBackdrop />
      <div className="dash-content-layer">
        <AppHeader supplierCount={supplierCount} />
        <main className="container">{children}</main>
      </div>
    </div>
  );
}

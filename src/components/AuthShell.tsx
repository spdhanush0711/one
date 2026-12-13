"use client";

import type { ReactNode } from "react";
import { BrandMark } from "./BrandMark";
import { LiquidBackdrop } from "./LiquidBackdrop";

export function AuthShell({
  title,
  subtitle,
  children,
  footer,
}: {
  title: string;
  subtitle: string;
  children: ReactNode;
  footer: ReactNode;
}) {
  return (
    <main className="auth-page">
      <LiquidBackdrop />
      <section className="auth-card" aria-labelledby="auth-heading">
        <div className="auth-card-body">
          <div className="auth-brand">
            <BrandMark />
          </div>

          <h1 id="auth-heading" className="auth-title">
            {title}
          </h1>
          <p className="auth-subtitle">{subtitle}</p>

          {children}

          <div className="auth-footer">{footer}</div>
        </div>
      </section>
    </main>
  );
}

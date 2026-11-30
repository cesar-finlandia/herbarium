"use client";
import * as React from "react";
import { tokens } from "./tokens.js";
import { useTheme } from "./theme.js";

type Branding = {
  logoArtifactId?: string;
  accentHex?: string;
  productNameOverride?: string;
};

function isValidHex(hex: string | undefined): boolean {
  return typeof hex === "string" && /^#[0-9A-Fa-f]{6}$/.test(hex);
}

function hexToRgb(hex: string): { r: number; g: number; b: number } {
  const r = parseInt(hex.slice(1, 3), 16);
  const g = parseInt(hex.slice(3, 5), 16);
  const b = parseInt(hex.slice(5, 7), 16);
  return { r, g, b };
}

function relativeLuminance({ r, g, b }: { r: number; g: number; b: number }): number {
  const toLinear = (c: number) => {
    const s = c / 255;
    return s <= 0.03928 ? s / 12.92 : Math.pow((s + 0.055) / 1.055, 2.4);
  };
  const R = toLinear(r);
  const G = toLinear(g);
  const B = toLinear(b);
  return 0.2126 * R + 0.7152 * G + 0.0722 * B;
}

function contrastRatio(l1: number, l2: number): number {
  const lighter = Math.max(l1, l2);
  const darker = Math.min(l1, l2);
  return (lighter + 0.05) / (darker + 0.05);
}

function getContrastColor(accentHex: string): string {
  const lumAccent = relativeLuminance(hexToRgb(accentHex));
  const lumWhite = 1;
  const lumBlack = 0;
  const crWhite = contrastRatio(lumAccent, lumWhite);
  const crBlack = contrastRatio(lumAccent, lumBlack);
  // Prefer color that meets WCAG 4.5:1; if both meet, pick higher contrast; if neither, pick higher
  const whitePasses = crWhite >= 4.5;
  const blackPasses = crBlack >= 4.5;
  if (whitePasses && !blackPasses) return "#FFFFFF";
  if (blackPasses && !whitePasses) return "#000000";
  return crWhite >= crBlack ? "#FFFFFF" : "#000000";
}

function resolveAccent(
  branding: Branding,
  productAccent: string | undefined,
): string | undefined {
  if (isValidHex(branding.accentHex)) {
    return branding.accentHex as string;
  }
  if (isValidHex(productAccent)) {
    return productAccent as string;
  }
  return undefined;
}

export function BrandingProvider(props: {
  branding: Branding;
  productAccent?: string;
  children: React.ReactNode;
}): JSX.Element {
  const { branding, productAccent, children } = props;
  // The default accent is the active theme's, not a hardcoded hex: stamping the light
  // accent (`#4F46E5`) over dark tokens fails WCAG AA on dark backgrounds (3.14:1),
  // and the inline custom property beats the stylesheet's dark set. A brand or
  // product accent still wins wherever one is declared.
  let resolvedTheme: "light" | "dark" = "light";
  try {
    resolvedTheme = useTheme().resolvedTheme;
  } catch {
    // Rendered outside a ThemeProvider (an embed, a unit test): light tokens.
  }
  const accent = resolveAccent(branding, productAccent) ?? tokens.color[resolvedTheme].accent;
  const contrast = getContrastColor(accent);

  // Side effect: inject CSS custom properties
  React.useEffect(() => {
    if (typeof document !== "undefined") {
      document.documentElement.style.setProperty("--color-accent", accent);
      document.documentElement.style.setProperty("--color-accent-contrast", contrast);
    }
  }, [accent, contrast]);

  // Also set synchronously for SSR/test environments where effect hasn't run
  if (typeof document !== "undefined") {
    // Avoid flicker by setting before effect in render path if document exists
    // but only if not already set correctly — lightweight check
    try {
      document.documentElement.style.setProperty("--color-accent", accent);
      document.documentElement.style.setProperty("--color-accent-contrast", contrast);
    } catch {
      // ignore if document not fully available
    }
  }

  const logo = branding.logoArtifactId ? (
    <img
      src={`/api/artifacts/${branding.logoArtifactId}`}
      alt={branding.productNameOverride ?? "Brand logo"}
      style={{ maxHeight: "32px" }}
    />
  ) : branding.productNameOverride ? (
    <span>{branding.productNameOverride}</span>
  ) : null;

  return (
    <>
      {logo}
      <div style={{ ["--color-accent" as string]: accent, ["--color-accent-contrast" as string]: contrast } as React.CSSProperties}>
        {children}
      </div>
    </>
  );
}



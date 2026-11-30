import type * as React from "react";
import { LANDING_CSS, brandCss } from "@fp/sections";
import { themeInitScript } from "@fp/ui/craft";
import { BRAND } from "@/studio/brand.generated";
import { Header } from "./Header.js";
import { Footer } from "./Footer.js";
import { ShellRegister } from "../web-shell-register.js"; /* F-43-47: register the offline shell (leased from DP-APP-HOST) */
import { AndroidProvider } from "../android/provider.js"; /* DP-ANDROID-NATIVE WU-01: the app detection provider */
import "./public-chrome.css";
import "./public-elements.css";

// Root layout for herbarium: brand-driven chrome from the Studio-managed files.
export const metadata = {
  title: BRAND.name,
  description: BRAND.tagline,
  alternates: { canonical: "/" },
  icons: {
    icon: [{ url: "/brand/favicon-32.png", sizes: "32x32", type: "image/png" }],
    apple: [{ url: "/brand/apple-touch-icon.png", sizes: "180x180", type: "image/png" }],
  },
};

export default function RootLayout({ children }: { children: React.ReactNode }): React.JSX.Element {
  return (
    <html lang="en">
      <head>
        <style dangerouslySetInnerHTML={{ __html: brandCss(BRAND.palette, BRAND.fonts, BRAND.darkPalette) }} />
        <style dangerouslySetInnerHTML={{ __html: LANDING_CSS }} />
        <script dangerouslySetInnerHTML={{ __html: themeInitScript("herbarium.theme") }} />
      </head>
      <body>
        <ShellRegister />
        <AndroidProvider>
          <Header brandName={BRAND.name} />
          <main id="main">{children}</main>
          <Footer />
        </AndroidProvider>
      </body>
    </html>
  );
}

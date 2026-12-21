import Script from "next/script";

/**
 * Privacy-friendly analytics, only when configured: Plausible sets no cookies and stores no personal data.
 * Leave `NEXT_PUBLIC_PLAUSIBLE_DOMAIN` unset (the default) and nothing is loaded.
 */
export function Analytics() {
  const domain = process.env.NEXT_PUBLIC_PLAUSIBLE_DOMAIN;
  if (!domain) return null;
  return <Script defer data-domain={domain} src={process.env.NEXT_PUBLIC_PLAUSIBLE_SRC || "https://plausible.io/js/script.js"} strategy="afterInteractive" />;
}

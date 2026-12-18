import type { Metadata, Viewport } from "next";
import type { ReactNode } from "react";
import "./globals.css";

export const metadata: Metadata = {
  title: { default: "Lambda Chi Alpha", template: "%s | Lambda Chi Alpha" },
  description: "Private chapter portal for Lambda Chi Alpha at Missouri S&T.",
  icons: { icon: "/brand/icon.svg", apple: "/brand/icon-192.png" },
  robots: { index: false, follow: false },
};
export const viewport: Viewport = { themeColor: "#113e31" };

export default function RootLayout({ children }: { children: ReactNode }) {
  return <html lang="en"><body>{children}</body></html>;
}

import type { Metadata, Viewport } from "next";
import { Barlow, Barlow_Condensed } from "next/font/google";
import type { ReactNode } from "react";
import "./globals.css";

const body = Barlow({ subsets: ["latin"], weight: ["400", "500", "600"], variable: "--font-body" });
const sign = Barlow_Condensed({ subsets: ["latin"], weight: ["600", "700"], variable: "--font-sign" });

export const metadata: Metadata = { title: "Volleyball shuffle", robots: { index: false, follow: false } };
export const viewport: Viewport = { width: "device-width", initialScale: 1, themeColor: "#10253f" };

export default function RootLayout({ children }: { children: ReactNode }) {
  return <html lang="en" className={`${body.variable} ${sign.variable}`}><body>{children}</body></html>;
}

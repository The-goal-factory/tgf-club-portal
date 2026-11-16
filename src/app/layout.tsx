import type { Metadata } from "next";
import { Inter, Quantico } from "next/font/google";
import "./globals.css";

const display = Quantico({ subsets: ["latin"], weight: ["400", "700"], variable: "--font-display" });
const body = Inter({ subsets: ["latin"], variable: "--font-body" });

export const metadata: Metadata = {
  title: "TGF Club Portal",
  description: "Team uniform ordering for The Goal Factory clubs and coaches.",
  robots: { index: false, follow: false },
};

export default function RootLayout({ children }: { children: React.ReactNode }) {
  return (
    <html lang="en" className={`${display.variable} ${body.variable}`}>
      <body>{children}</body>
    </html>
  );
}

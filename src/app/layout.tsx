import type { Metadata } from "next";
import "./globals.css";

export const metadata: Metadata = {
  title: "OpenView — Stocks & Crypto Charting",
  description:
    "OpenView is a charting workspace with watchlist, ruler measurement, and drawing tools for stocks and crypto.",
};

export default function RootLayout({ children }: LayoutProps<"/">) {
  return (
    <html lang="en" className="h-full dark antialiased">
      <body className="h-full overflow-hidden bg-[#131722] text-[#d1d4dc] flex flex-col">
        {children}
      </body>
    </html>
  );
}

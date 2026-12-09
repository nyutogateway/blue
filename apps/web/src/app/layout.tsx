import type { Metadata } from "next";
import "@/lib/fonts";
import "./globals.css";

export const metadata: Metadata = {
  title: "Bue Creative Studio",
  description: "制作管理",
};

export default function RootLayout({ children }: Readonly<{ children: React.ReactNode }>) {
  return (
    <html lang="ja">
      <body>{children}</body>
    </html>
  );
}

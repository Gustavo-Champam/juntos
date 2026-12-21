import type { Metadata, Viewport } from "next";
import type { ReactNode } from "react";
import { Manrope, Newsreader } from "next/font/google";
import { ServiceWorkerRegister } from "@/components/service-worker-register";
import "./globals.css";
import "./rotina.css";

const manrope = Manrope({
  variable: "--font-manrope",
  subsets: ["latin"],
});

const newsreader = Newsreader({
  variable: "--font-newsreader",
  subsets: ["latin"],
});

export const metadata: Metadata = {
  title: {
    default: "Juntos",
    template: "%s · Juntos",
  },
  applicationName: "Juntos",
  description: "Agenda, refeições e compras compartilhadas para organizar a vida a dois.",
  manifest: "/manifest.webmanifest",
  appleWebApp: { capable: true, title: "Juntos", statusBarStyle: "default" },
  formatDetection: { telephone: false },
};

export const viewport: Viewport = {
  themeColor: "#f4f1e9",
  colorScheme: "light",
};

export default function RootLayout({ children }: Readonly<{ children: ReactNode }>) {
  return (
    <html lang="pt-BR" className={`${manrope.variable} ${newsreader.variable}`}>
      <body>
        {children}
        <ServiceWorkerRegister />
      </body>
    </html>
  );
}

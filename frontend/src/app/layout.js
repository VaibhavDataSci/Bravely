import { Radio_Canada, Source_Code_Pro } from "next/font/google";
import "./globals.css";

// Drawn for a national radio and TV broadcaster. Three weights are used: 400, 500 and 600.
const radio = Radio_Canada({
  variable: "--font-sans",
  subsets: ["latin"],
});

const code = Source_Code_Pro({
  variable: "--font-mono",
  subsets: ["latin"],
  preload: false,
});

const site = process.env.NEXT_PUBLIC_SITE_URL;

// opengraph-image.jpg next to this file is the picture shown when a link is shared.
export const metadata = {
  ...(site && { metadataBase: new URL(site) }),
  title: { default: "Bravely", template: "%s | Bravely" },
  description: "Practise interviews and speaking out loud, and see what to fix next.",
  openGraph: { type: "website", siteName: "Bravely" },
  twitter: { card: "summary_large_image" },
};

import { AuthProvider } from "@/contexts/AuthContext";
import { KeyScroll } from "@/components/layout/KeyScroll";
import { THEME_BOOT_SCRIPT } from "@/lib/theme";

export default function RootLayout({ children }) {
  return (
    // The boot script sets data-theme before React hydrates, so the attribute may differ from the server's.
    <html lang="en" data-theme="system" suppressHydrationWarning className={`${radio.variable} ${code.variable} h-full antialiased`}>
      <head>
        <script dangerouslySetInnerHTML={{ __html: THEME_BOOT_SCRIPT }} />
      </head>
      <body className="min-h-full flex flex-col font-sans overflow-hidden text-bravely-textPrimary bg-bravely-bgMain">
        <KeyScroll />
        <AuthProvider>
          {children}
        </AuthProvider>
      </body>
    </html>
  );
}

import { Inter, JetBrains_Mono } from "next/font/google";
import "./globals.css";

const inter = Inter({
  variable: "--font-sans",
  subsets: ["latin"],
});

const jetbrainsMono = JetBrains_Mono({
  variable: "--font-mono",
  subsets: ["latin"],
});

export const metadata = {
  title: "Bravely AI Interview Platform",
  description: "AI Interview Platform",
};

import { AuthProvider } from "@/contexts/AuthContext";
import { THEME_BOOT_SCRIPT } from "@/lib/theme";

export default function RootLayout({ children }) {
  return (
    // The boot script sets data-theme before React hydrates, so the attribute may differ from the server's.
    <html lang="en" data-theme="system" suppressHydrationWarning className={`${inter.variable} ${jetbrainsMono.variable} h-full antialiased`}>
      <head>
        <script dangerouslySetInnerHTML={{ __html: THEME_BOOT_SCRIPT }} />
      </head>
      <body className="min-h-full flex flex-col font-sans overflow-hidden text-bravely-textPrimary bg-bravely-bgMain">
        <AuthProvider>
          {children}
        </AuthProvider>
      </body>
    </html>
  );
}

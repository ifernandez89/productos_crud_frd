import type { Metadata, Viewport } from "next";
import { Inter as FontSans } from "next/font/google";
import "./globals.css";
import { cn } from "@/lib/utils";
import RegisterSW from "@/components/RegisterSW";
import InstallPWA from "@/components/InstallPWA";
import OperatorLoginModal from "@/components/auth/OperatorLoginModal";

const fontSans = FontSans({
  variable: "--font-sans",
  subsets: ["latin"],
});

const BASE_PATH = process.env.NEXT_PUBLIC_BASE_PATH ?? "";

export const viewport: Viewport = {
  width: "device-width",
  initialScale: 1,
  themeColor: "#000000",
};

export const metadata: Metadata = {
  title: "JarBees",
  description: "Asistente conversacional con IA",
  manifest: `${BASE_PATH}/manifest.json`,
  icons: {
    icon: `${BASE_PATH}/JarBees_logo.png`,
    apple: `${BASE_PATH}/JarBees_logo.png`,
  },
  appleWebApp: {
    capable: true,
    statusBarStyle: "default",
    title: "JarBees",
  },
};

export default function RootLayout({
  children,
}: Readonly<{
  children: React.ReactNode;
}>) {
  const BASE_PATH = process.env.NEXT_PUBLIC_BASE_PATH ?? "";

  return (
    <html lang="es" className="overflow-x-hidden">
      <body
        className={cn(
          "min-h-screen w-full max-w-full overflow-x-hidden bg-background font-sans antialiased",
          fontSans.variable
        )}
      >
        {children}
        <OperatorLoginModal />
        <RegisterSW />
        <InstallPWA />
        <script
          dangerouslySetInnerHTML={{
            __html: `
              if ('serviceWorker' in navigator) {
                window.addEventListener('load', function() {
                  var swPath = '${BASE_PATH}/sw.js';
                  navigator.serviceWorker.register(swPath, { 
                    scope: '${BASE_PATH}/' 
                  }).catch(function() {});
                });
              }
            `,
          }}
        />
      </body>
    </html>
  );
}

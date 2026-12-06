import type { Metadata } from "next";
import type { ReactNode } from "react";
import "@fontsource-variable/manrope";
import AgGridLicenseProvider from "@/components/grid/AgGridLicenseProvider";
import "./globals.css";
import "./saas.css";
import "./grid.css";
import "./customer-locations.css";
import "./theme.css";

export const metadata: Metadata = {
  title: "SA Portal — Business Workspace",
  description: "Configurable sales, workforce, field and finance operations.",
};

export default function RootLayout({ children }: { children: ReactNode }) {
  return (
    <html lang="en">
      <body>
        <script dangerouslySetInnerHTML={{ __html: 'try{var t=localStorage.getItem("sap_theme");if(t==="dark"){document.documentElement.dataset.theme="dark";}}catch(e){}' }} />
        <AgGridLicenseProvider>{children}</AgGridLicenseProvider>
      </body>
    </html>
  );
}

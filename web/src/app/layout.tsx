import type { Metadata } from "next";
import Link from "next/link";

import "@fontsource/alfa-slab-one";
import "@fontsource/barlow/400.css";
import "@fontsource/barlow/600.css";
import "@fontsource/barlow/700.css";
import "./globals.css";

export const metadata: Metadata = {
  title: { default: "TFAnalytics", template: "%s · TFAnalytics" },
  description: "Explore current and historical Team Fortress 2 guide prices.",
};

export default function RootLayout({ children }: { children: React.ReactNode }) {
  return (
    <html lang="en">
      <body>
        <header>
          <Link href="/" className="brand"><b aria-hidden="true">TF</b> TFAnalytics</Link>
          <nav aria-label="Main navigation"><Link href="/watchlist">Watchlist</Link></nav>
        </header>
        {children}
        <footer>
          <p>Fan-made project, not affiliated with Valve or backpack.tf. Item pictures are served by Steam and show the hat without its effect.</p>
        </footer>
      </body>
    </html>
  );
}

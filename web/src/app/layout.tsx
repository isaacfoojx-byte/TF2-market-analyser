import type { Metadata } from "next";
import Link from "next/link";
import "./globals.css";
export const metadata: Metadata={title:{default:"TFAnalytics",template:"%s · TFAnalytics"},description:"Explore current and historical Team Fortress 2 guide prices."};
export default function RootLayout({children}:{children:React.ReactNode}){return <html lang="en"><body><header><Link href="/" className="brand"><b>TF</b> TFAnalytics</Link><nav aria-label="Main navigation"><Link href="/watchlist">Watchlist</Link></nav></header>{children}</body></html>}

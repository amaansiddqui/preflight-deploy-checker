import localFont from "next/font/local";
import { Navbar } from "./navbar";
import "./globals.css";

const geist = localFont({
  src: "../../node_modules/next/dist/next-devtools/server/font/geist-latin.woff2",
  weight: "100 900", variable: "--geist"
});
const mono = localFont({
  src: "../../node_modules/next/dist/next-devtools/server/font/geist-mono-latin.woff2",
  weight: "100 900", variable: "--geist-mono"
});

export const metadata = {
  title: "Preflight · Deploy checker",
  description: "Check environment keys, proxy ports, migrations and package configuration before deploying."
};

export default function Layout({ children }: { children: React.ReactNode }) {
  return <html lang="en" className={geist.variable + " " + mono.variable}>
    <body><Navbar/>{children}</body>
  </html>;
}

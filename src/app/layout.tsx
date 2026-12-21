import type { Metadata, Viewport } from "next";
import { Geist, Geist_Mono } from "next/font/google";
import "./globals.css";
import { Analytics } from "@/ui/Analytics";

const geistSans = Geist({
  variable: "--font-geist-sans",
  subsets: ["latin"],
});

const geistMono = Geist_Mono({
  variable: "--font-geist-mono",
  subsets: ["latin"],
});

export const metadata: Metadata = {
  title: "RepoFable: walk through any GitHub repository as a cartoon town",
  description: "Paste a public GitHub repository and explore it as a 3D cartoon town: folders are districts, files are houses, functions are rooms.",
  openGraph: {
    title: "RepoFable",
    description: "Turn a public GitHub repo into an explorable 3D cartoon town.",
    type: "website",
  },
};

export const viewport: Viewport = { themeColor: "#bfe6ff", width: "device-width", initialScale: 1 };

export default function RootLayout({ children }: LayoutProps<"/">) {
  return (
    <html
      lang="en"
      className={`${geistSans.variable} ${geistMono.variable} h-full antialiased`}
    >
      <body className="min-h-full flex flex-col">
        {children}
        <Analytics />
      </body>
    </html>
  );
}

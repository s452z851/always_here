import type { Metadata } from "next";
import { Playfair_Display, Inter } from "next/font/google";
import "./globals.css";

const playfair = Playfair_Display({
  variable: "--font-playfair",
  subsets: ["latin"],
  weight: ["400", "500", "600", "700"],
});

const inter = Inter({
  variable: "--font-inter",
  subsets: ["latin"],
});

export const metadata: Metadata = {
  title: "Always Here — It's still here.",
  description:
    "Your beloved pet lives on in a parallel world, happy and free. Upload their photos and let us show you.",
  openGraph: {
    title: "Always Here",
    description: "It's still here.",
  },
};

export default function RootLayout({
  children,
}: Readonly<{
  children: React.ReactNode;
}>) {
  return (
    <html
      lang="en"
      className={`${playfair.variable} ${inter.variable} h-full`}
    >
      <body suppressHydrationWarning className="min-h-full flex flex-col antialiased bg-[#FDFAF7]">
        {children}
      </body>
    </html>
  );
}

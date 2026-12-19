import type { Metadata } from "next";
import "./globals.css";

export const metadata: Metadata = {
  title: "CLIPFORGE AI — AI Video Clipper & Video-to-Animation SaaS",
  description:
    "Turn long-form videos into viral 9:16 clips with word-level Whisper transcripts, LLM moment selection, burned-in captions, and Luma Video-to-Animation.",
};

export default function RootLayout({ children }: { children: React.ReactNode }) {
  return (
    <html lang="en" className="dark">
      <body className="font-sans min-h-screen bg-background text-foreground">
        {children}
      </body>
    </html>
  );
}

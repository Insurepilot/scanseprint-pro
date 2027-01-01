import type { Metadata } from 'next';
import './globals.css';
import { LangProvider } from '@/components/LangContext';
import Navbar from '@/components/Navbar';

export const metadata: Metadata = {
  title: 'ScanSePrint Pro — Free QR Cloud Print & Cyber Café Suite',
  description:
    '₹0/month QR-based document printing platform with AES-256-GCM encryption, direct UPI (0% commission), Windows auto-print agent, live tracking, and free cyber café tools.',
};

export default function RootLayout({
  children,
}: {
  children: React.ReactNode;
}) {
  return (
    <html lang="en">
      <body className="min-h-screen bg-slate-50 text-slate-900">
        <LangProvider>
          <Navbar />
          <main>{children}</main>
        </LangProvider>
      </body>
    </html>
  );
}

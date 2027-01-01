import type { Metadata } from 'next';
import './globals.css';
import { LangProvider } from '@/components/LangContext';
import { AuthProvider } from '@/components/AuthContext';
import Navbar from '@/components/Navbar';

export const metadata: Metadata = {
  title: 'ScanSePrint Pro — Free QR Cloud Print & Cyber Café Suite',
  description:
    '₹0/month QR-based document printing platform with real Supabase Auth, private encrypted storage, direct UPI (0% commission), Windows auto-print agent, and 7 free cyber café tools.',
};

export default function RootLayout({
  children,
}: {
  children: React.ReactNode;
}) {
  return (
    <html lang="en">
      <body className="min-h-screen bg-[#fffdf9] text-slate-900">
        <LangProvider>
          <AuthProvider>
            <Navbar />
            <main>{children}</main>
          </AuthProvider>
        </LangProvider>
      </body>
    </html>
  );
}

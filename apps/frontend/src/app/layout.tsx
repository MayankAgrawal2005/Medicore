import type { Metadata } from 'next';
import { Orbitron, Poppins, Space_Grotesk } from 'next/font/google';
import { Providers } from '../components/Providers';
import './globals.css';

const orbitron = Orbitron({
  subsets: ['latin'],
  weight: ['600', '700', '800'],
  variable: '--font-orbitron',
  display: 'swap'
});

const spaceGrotesk = Space_Grotesk({
  subsets: ['latin'],
  weight: ['500', '600', '700'],
  variable: '--font-space-grotesk',
  display: 'swap'
});

const poppins = Poppins({
  subsets: ['latin'],
  weight: ['400', '500', '600', '700'],
  variable: '--font-poppins',
  display: 'swap'
});

export const metadata: Metadata = {
  title: 'MediCore — Connected Healthcare Operations Platform',
  description:
    'MediCore — Educational healthcare simulation. All patient records, clinical information and transactions are simulated.'
};

export default function RootLayout({
  children
}: Readonly<{
  children: React.ReactNode;
}>) {
  return (
    <html lang="en" className={`${orbitron.variable} ${spaceGrotesk.variable} ${poppins.variable}`}>
      <body className="min-h-screen bg-[#F5F8FC] font-sans text-[#0F172A] antialiased selection:bg-blue-100 selection:text-blue-900">
        <Providers>{children}</Providers>
      </body>
    </html>
  );
}

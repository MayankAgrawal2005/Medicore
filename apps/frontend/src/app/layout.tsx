import type { Metadata } from 'next';
import './globals.css';

export const metadata: Metadata = {
  title: 'MediCore — Educational Healthcare Simulation Platform',
  description:
    'MediCore – Educational Healthcare Simulation Platform. All patient records, clinical information and transactions are synthetic or simulated.'
};

export default function RootLayout({
  children
}: Readonly<{
  children: React.ReactNode;
}>) {
  return (
    <html lang="en">
      <body className="min-h-screen bg-slate-50 text-slate-900 antialiased">{children}</body>
    </html>
  );
}

import type { Metadata, Viewport } from 'next';
import './globals.css';
import { UserProvider } from '@/context/UserContext';
import { Navbar } from '@/components/Navbar';

export const viewport: Viewport = {
  width: 'device-width',
  initialScale: 1,
  maximumScale: 1,
  userScalable: false,
};

export const metadata: Metadata = {
  title: 'ART POP | 온라인 문화 공간',
  description:
    'Next.js와 Supabase로 구현된 ART POP 온라인 문화 공간. 3D 월드맵 탐험과 화이트 큐브 전시 및 작가 후원 시스템.',
};

export default function RootLayout({
  children,
}: Readonly<{
  children: React.ReactNode;
}>) {
  const supabaseOrigin = (() => {
    const raw = process.env.NEXT_PUBLIC_SUPABASE_URL || '';
    try {
      return raw ? new URL(raw).origin : '';
    } catch {
      return '';
    }
  })();

  return (
    <html lang="ko">
      <head>
        {supabaseOrigin ? (
          <>
            <link rel="preconnect" href={supabaseOrigin} crossOrigin="anonymous" />
            <link rel="dns-prefetch" href={supabaseOrigin} />
          </>
        ) : null}
      </head>
      <body className="antialiased min-h-screen bg-[#fbf8f2] text-stone-900 select-none">
        <UserProvider>
          <Navbar />
          {children}
        </UserProvider>
      </body>
    </html>
  );
}

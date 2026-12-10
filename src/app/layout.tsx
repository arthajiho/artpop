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
  title: '온라인 아트 갤러리 | 포근한 가을 코티지 갤러리',
  description:
    'Next.js와 Supabase로 구현된 온라인 아트 갤러리. 포근한 가을 코티지 월드맵 탐험과 화이트 큐브 3D 전시 및 작가 후원 시스템.',
};

export default function RootLayout({
  children,
}: Readonly<{
  children: React.ReactNode;
}>) {
  return (
    <html lang="ko">
      <body className="antialiased min-h-screen bg-[#fbf8f2] text-stone-900 select-none">
        <UserProvider>
          <Navbar />
          {children}
        </UserProvider>
      </body>
    </html>
  );
}

import type { Metadata } from 'next';
import './globals.css';
import { UserProvider } from '@/context/UserContext';
import { Navbar } from '@/components/Navbar';

export const metadata: Metadata = {
  title: '온라인 아트 갤러리 | 2평 화이트 큐브 & RPG 월드',
  description:
    'Next.js와 Supabase로 구현된 온라인 아트 갤러리. RPG 월드맵 탐험과 2평 올 화이트 큐브 3D 전시 및 작가 후원 시스템.',
};

export default function RootLayout({
  children,
}: Readonly<{
  children: React.ReactNode;
}>) {
  return (
    <html lang="ko">
      <body className="antialiased min-h-screen bg-stone-900 text-neutral-900 select-none">
        <UserProvider>
          <Navbar />
          {children}
        </UserProvider>
      </body>
    </html>
  );
}

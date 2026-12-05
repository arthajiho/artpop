-- =========================================================
-- Supabase Schema for ArtPop / Online Art Gallery (온라인 아트 갤러리)
-- =========================================================
-- 실행 방법: Supabase Dashboard -> SQL Editor -> 전체 복사 후 Run

-- 1. 회원 프로필 테이블 (로그인, 회원가입, 게스트, 작가 계정)
CREATE TABLE IF NOT EXISTS public.profiles (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  username TEXT UNIQUE NOT NULL,
  pw TEXT DEFAULT '',
  name TEXT NOT NULL DEFAULT '',
  nickname TEXT NOT NULL,
  email TEXT DEFAULT '',
  phone TEXT DEFAULT '',
  avatar TEXT DEFAULT '🎨',
  coins INTEGER NOT NULL DEFAULT 2000,
  diamonds INTEGER NOT NULL DEFAULT 100,
  is_artist BOOLEAN NOT NULL DEFAULT false,
  is_guest BOOLEAN NOT NULL DEFAULT false,
  artist_id TEXT,
  character_custom JSONB,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT now()
);

-- 기존 profiles 테이블이 이미 존재하는 경우 누락된 컬럼 안전 추가
ALTER TABLE public.profiles ADD COLUMN IF NOT EXISTS username TEXT;
ALTER TABLE public.profiles ADD COLUMN IF NOT EXISTS pw TEXT DEFAULT '';
ALTER TABLE public.profiles ADD COLUMN IF NOT EXISTS name TEXT NOT NULL DEFAULT '';
ALTER TABLE public.profiles ADD COLUMN IF NOT EXISTS email TEXT DEFAULT '';
ALTER TABLE public.profiles ADD COLUMN IF NOT EXISTS phone TEXT DEFAULT '';
ALTER TABLE public.profiles ADD COLUMN IF NOT EXISTS diamonds INTEGER NOT NULL DEFAULT 100;
ALTER TABLE public.profiles ADD COLUMN IF NOT EXISTS is_artist BOOLEAN NOT NULL DEFAULT false;
ALTER TABLE public.profiles ADD COLUMN IF NOT EXISTS is_guest BOOLEAN NOT NULL DEFAULT false;
ALTER TABLE public.profiles ADD COLUMN IF NOT EXISTS artist_id TEXT;
ALTER TABLE public.profiles ADD COLUMN IF NOT EXISTS character_custom JSONB;
ALTER TABLE public.profiles ADD COLUMN IF NOT EXISTS updated_at TIMESTAMPTZ NOT NULL DEFAULT now();

CREATE UNIQUE INDEX IF NOT EXISTS idx_profiles_username ON public.profiles(username);

-- 2. 작가 갤러리 / 유저 큐브 / 카페 / 광장 테이블
CREATE TABLE IF NOT EXISTS public.artists (
  id TEXT PRIMARY KEY,
  name TEXT NOT NULL,
  nickname TEXT NOT NULL,
  avatar TEXT NOT NULL DEFAULT '🎨',
  bio TEXT DEFAULT '',
  statement TEXT DEFAULT '',
  theme_color TEXT DEFAULT '#2b3c53',
  building_type TEXT NOT NULL DEFAULT 'wooden_atelier',
  building_name TEXT NOT NULL,
  is_grand BOOLEAN NOT NULL DEFAULT false,
  is_user_room BOOLEAN NOT NULL DEFAULT false,
  hide_from_world_map BOOLEAN NOT NULL DEFAULT false,
  is_cafe BOOLEAN NOT NULL DEFAULT false,
  is_plaza BOOLEAN NOT NULL DEFAULT false,
  pos_x DOUBLE PRECISION NOT NULL DEFAULT 50,
  pos_y DOUBLE PRECISION NOT NULL DEFAULT 50,
  visitor_count INTEGER NOT NULL DEFAULT 0,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now()
);

ALTER TABLE public.artists ADD COLUMN IF NOT EXISTS is_grand BOOLEAN NOT NULL DEFAULT false;
ALTER TABLE public.artists ADD COLUMN IF NOT EXISTS is_user_room BOOLEAN NOT NULL DEFAULT false;
ALTER TABLE public.artists ADD COLUMN IF NOT EXISTS hide_from_world_map BOOLEAN NOT NULL DEFAULT false;
ALTER TABLE public.artists ADD COLUMN IF NOT EXISTS is_cafe BOOLEAN NOT NULL DEFAULT false;
ALTER TABLE public.artists ADD COLUMN IF NOT EXISTS is_plaza BOOLEAN NOT NULL DEFAULT false;

-- 3. 작품 테이블 (화이트큐브 4방향 벽면 전시)
CREATE TABLE IF NOT EXISTS public.artworks (
  id TEXT PRIMARY KEY,
  artist_id TEXT NOT NULL REFERENCES public.artists(id) ON DELETE CASCADE,
  title TEXT NOT NULL DEFAULT '',
  year TEXT DEFAULT '',
  medium TEXT DEFAULT '',
  dimensions TEXT DEFAULT '',
  description TEXT DEFAULT '',
  image_url TEXT NOT NULL,
  wall TEXT NOT NULL DEFAULT 'north' CHECK (wall IN ('north', 'east', 'south', 'west')),
  wall_position REAL NOT NULL DEFAULT 0,
  width_meter REAL NOT NULL DEFAULT 1.2,
  height_meter REAL NOT NULL DEFAULT 1.5,
  sponsorship_count JSONB NOT NULL DEFAULT '{"bouquet":0,"pot":0,"coffee":0,"paint":0}'::jsonb,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now()
);

ALTER TABLE public.artworks ADD COLUMN IF NOT EXISTS sponsorship_count JSONB NOT NULL DEFAULT '{"bouquet":0,"pot":0,"coffee":0,"paint":0}'::jsonb;
CREATE INDEX IF NOT EXISTS idx_artworks_artist_id ON public.artworks(artist_id);

-- 4. 후원 및 방명록 테이블 (포스트잇, 커피, 꽃다발, 화분, 물감, 화환, 방명록)
CREATE TABLE IF NOT EXISTS public.sponsorships (
  id TEXT PRIMARY KEY DEFAULT gen_random_uuid()::text,
  artist_id TEXT NOT NULL REFERENCES public.artists(id) ON DELETE CASCADE,
  artwork_id TEXT,
  artwork_title TEXT NOT NULL DEFAULT '',
  sender_nickname TEXT NOT NULL,
  item_type TEXT NOT NULL CHECK (item_type IN ('postit', 'bouquet', 'pot', 'coffee', 'paint', 'wreath', 'teddy', 'monstera', 'guestbook')),
  item_emoji TEXT NOT NULL DEFAULT '💐',
  message TEXT DEFAULT '',
  wall TEXT DEFAULT 'north' CHECK (wall IN ('north', 'east', 'south', 'west')),
  wall_pos REAL DEFAULT 0,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now()
);

-- 기존 sponsorships 테이블에 신규 후원 아이템(teddy, monstera) CHECK 제약 안전 갱신
ALTER TABLE public.sponsorships DROP CONSTRAINT IF EXISTS sponsorships_item_type_check;
ALTER TABLE public.sponsorships
  ADD CONSTRAINT sponsorships_item_type_check
  CHECK (item_type IN ('postit', 'bouquet', 'pot', 'coffee', 'paint', 'wreath', 'teddy', 'monstera', 'guestbook'));

ALTER TABLE public.sponsorships ADD COLUMN IF NOT EXISTS wall TEXT DEFAULT 'north';
ALTER TABLE public.sponsorships ADD COLUMN IF NOT EXISTS wall_pos REAL DEFAULT 0;
CREATE INDEX IF NOT EXISTS idx_sponsorships_artist_id ON public.sponsorships(artist_id, created_at DESC);
CREATE INDEX IF NOT EXISTS idx_sponsorships_artwork_id ON public.sponsorships(artwork_id);

-- 5. 신규 작가 입점 신청 테이블 (관리자 검토 후 갤러리 건물 배정)
CREATE TABLE IF NOT EXISTS public.artist_applications (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  artist_name TEXT NOT NULL,
  contact_email TEXT NOT NULL,
  portfolio_url TEXT NOT NULL DEFAULT '',
  bio TEXT NOT NULL DEFAULT '',
  preferred_building TEXT NOT NULL DEFAULT '',
  status TEXT NOT NULL DEFAULT 'pending' CHECK (status IN ('pending', 'approved', 'rejected')),
  created_at TIMESTAMPTZ NOT NULL DEFAULT now()
);

ALTER TABLE public.artist_applications ADD COLUMN IF NOT EXISTS portfolio_url TEXT NOT NULL DEFAULT '';
ALTER TABLE public.artist_applications ADD COLUMN IF NOT EXISTS bio TEXT NOT NULL DEFAULT '';
ALTER TABLE public.artist_applications ADD COLUMN IF NOT EXISTS preferred_building TEXT NOT NULL DEFAULT '';
ALTER TABLE public.artist_applications ADD COLUMN IF NOT EXISTS status TEXT NOT NULL DEFAULT 'pending';

CREATE INDEX IF NOT EXISTS idx_artist_applications_status_created
  ON public.artist_applications(status, created_at DESC);

-- 6. Data API 권한 명시적 부여 (anon, authenticated)
GRANT USAGE ON SCHEMA public TO anon, authenticated;
GRANT SELECT, INSERT, UPDATE, DELETE ON public.profiles, public.artists, public.artworks, public.sponsorships TO anon, authenticated;
GRANT SELECT, INSERT, UPDATE ON public.artist_applications TO anon, authenticated;

-- 7. Row Level Security (RLS) 활성화 및 정책 설정
ALTER TABLE public.profiles ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.artists ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.artworks ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.sponsorships ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.artist_applications ENABLE ROW LEVEL SECURITY;

-- profiles 정책
DROP POLICY IF EXISTS "Allow public read on profiles" ON public.profiles;
DROP POLICY IF EXISTS "Allow public insert on profiles" ON public.profiles;
DROP POLICY IF EXISTS "Allow public update on profiles" ON public.profiles;
CREATE POLICY "Allow public read on profiles" ON public.profiles FOR SELECT TO anon, authenticated USING (true);
CREATE POLICY "Allow public insert on profiles" ON public.profiles FOR INSERT TO anon, authenticated WITH CHECK (true);
CREATE POLICY "Allow public update on profiles" ON public.profiles FOR UPDATE TO anon, authenticated USING (true) WITH CHECK (true);

-- artists 정책
DROP POLICY IF EXISTS "Allow public read on artists" ON public.artists;
DROP POLICY IF EXISTS "Allow public insert on artists" ON public.artists;
DROP POLICY IF EXISTS "Allow public update on artists" ON public.artists;
DROP POLICY IF EXISTS "Allow public delete on artists" ON public.artists;
CREATE POLICY "Allow public read on artists" ON public.artists FOR SELECT TO anon, authenticated USING (true);
CREATE POLICY "Allow public insert on artists" ON public.artists FOR INSERT TO anon, authenticated WITH CHECK (true);
CREATE POLICY "Allow public update on artists" ON public.artists FOR UPDATE TO anon, authenticated USING (true) WITH CHECK (true);
CREATE POLICY "Allow public delete on artists" ON public.artists FOR DELETE TO anon, authenticated USING (true);

-- artworks 정책
DROP POLICY IF EXISTS "Allow public read on artworks" ON public.artworks;
DROP POLICY IF EXISTS "Allow public insert on artworks" ON public.artworks;
DROP POLICY IF EXISTS "Allow public update on artworks" ON public.artworks;
DROP POLICY IF EXISTS "Allow public delete on artworks" ON public.artworks;
CREATE POLICY "Allow public read on artworks" ON public.artworks FOR SELECT TO anon, authenticated USING (true);
CREATE POLICY "Allow public insert on artworks" ON public.artworks FOR INSERT TO anon, authenticated WITH CHECK (true);
CREATE POLICY "Allow public update on artworks" ON public.artworks FOR UPDATE TO anon, authenticated USING (true) WITH CHECK (true);
CREATE POLICY "Allow public delete on artworks" ON public.artworks FOR DELETE TO anon, authenticated USING (true);

-- sponsorships 정책
DROP POLICY IF EXISTS "Allow public read on sponsorships" ON public.sponsorships;
DROP POLICY IF EXISTS "Allow public insert on sponsorships" ON public.sponsorships;
DROP POLICY IF EXISTS "Allow public delete on sponsorships" ON public.sponsorships;
CREATE POLICY "Allow public read on sponsorships" ON public.sponsorships FOR SELECT TO anon, authenticated USING (true);
CREATE POLICY "Allow public insert on sponsorships" ON public.sponsorships FOR INSERT TO anon, authenticated WITH CHECK (true);
CREATE POLICY "Allow public delete on sponsorships" ON public.sponsorships FOR DELETE TO anon, authenticated USING (true);

-- artist_applications 정책
DROP POLICY IF EXISTS "Allow public read on artist_applications" ON public.artist_applications;
DROP POLICY IF EXISTS "Allow public insert on artist_applications" ON public.artist_applications;
CREATE POLICY "Allow public read on artist_applications" ON public.artist_applications FOR SELECT TO anon, authenticated USING (true);
CREATE POLICY "Allow public insert on artist_applications" ON public.artist_applications FOR INSERT TO anon, authenticated WITH CHECK (status = 'pending');

-- 8. Supabase Realtime 실시간 구독 활성화 (profiles, artists, artworks, sponsorships)
DO $$
BEGIN
  IF NOT EXISTS (
    SELECT 1 FROM pg_publication_tables WHERE pubname = 'supabase_realtime' AND schemaname = 'public' AND tablename = 'profiles'
  ) THEN
    ALTER PUBLICATION supabase_realtime ADD TABLE public.profiles;
  END IF;
  IF NOT EXISTS (
    SELECT 1 FROM pg_publication_tables WHERE pubname = 'supabase_realtime' AND schemaname = 'public' AND tablename = 'artists'
  ) THEN
    ALTER PUBLICATION supabase_realtime ADD TABLE public.artists;
  END IF;
  IF NOT EXISTS (
    SELECT 1 FROM pg_publication_tables WHERE pubname = 'supabase_realtime' AND schemaname = 'public' AND tablename = 'artworks'
  ) THEN
    ALTER PUBLICATION supabase_realtime ADD TABLE public.artworks;
  END IF;
  IF NOT EXISTS (
    SELECT 1 FROM pg_publication_tables WHERE pubname = 'supabase_realtime' AND schemaname = 'public' AND tablename = 'sponsorships'
  ) THEN
    ALTER PUBLICATION supabase_realtime ADD TABLE public.sponsorships;
  END IF;
END $$;

-- 9. 기본 관리자 테스트 계정 시드 (admin / 1234)
INSERT INTO public.profiles (username, pw, name, nickname, email, phone, coins, diamonds, is_artist)
VALUES ('admin', '1234', '홍길동', '아트마스터', 'admin@gallery.art', '010-1234-5678', 2500, 100, false)
ON CONFLICT (username) DO NOTHING;

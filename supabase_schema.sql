-- =========================================================
-- Supabase Schema for Online Art Gallery (온라인 아트 갤러리)
-- =========================================================

-- 1. 유저 프로필 테이블 (방문객 및 작가)
CREATE TABLE IF NOT EXISTS public.profiles (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  nickname TEXT NOT NULL,
  avatar TEXT DEFAULT '🎨',
  coins INTEGER DEFAULT 1000,
  created_at TIMESTAMPTZ DEFAULT now()
);

-- 2. 작가 및 갤러리 빌딩 테이블
CREATE TABLE IF NOT EXISTS public.artists (
  id TEXT PRIMARY KEY,
  name TEXT NOT NULL,
  nickname TEXT NOT NULL,
  avatar TEXT NOT NULL,
  bio TEXT,
  statement TEXT,
  theme_color TEXT DEFAULT '#4338ca',
  building_type TEXT NOT NULL DEFAULT 'wooden_atelier',
  building_name TEXT NOT NULL,
  pos_x INTEGER NOT NULL DEFAULT 50,
  pos_y INTEGER NOT NULL DEFAULT 50,
  visitor_count INTEGER DEFAULT 0,
  created_at TIMESTAMPTZ DEFAULT now()
);

-- 3. 작품 테이블 (2평 화이트큐브 벽면 전시)
CREATE TABLE IF NOT EXISTS public.artworks (
  id TEXT PRIMARY KEY,
  artist_id TEXT REFERENCES public.artists(id) ON DELETE CASCADE,
  title TEXT NOT NULL,
  year TEXT,
  medium TEXT,
  dimensions TEXT,
  description TEXT,
  image_url TEXT NOT NULL,
  wall TEXT CHECK (wall IN ('north', 'east', 'west')),
  wall_position REAL DEFAULT 0,
  width_meter REAL DEFAULT 0.8,
  height_meter REAL DEFAULT 1.0,
  created_at TIMESTAMPTZ DEFAULT now()
);

-- 4. 후원 및 방명록 테이블 (꽃다발, 화분, 커피, 물감)
CREATE TABLE IF NOT EXISTS public.sponsorships (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  artist_id TEXT REFERENCES public.artists(id) ON DELETE CASCADE,
  artwork_id TEXT REFERENCES public.artworks(id) ON DELETE CASCADE,
  artwork_title TEXT NOT NULL,
  sender_nickname TEXT NOT NULL,
  item_type TEXT CHECK (item_type IN ('bouquet', 'pot', 'coffee', 'paint')),
  item_emoji TEXT NOT NULL,
  message TEXT,
  created_at TIMESTAMPTZ DEFAULT now()
);

-- Row Level Security (RLS) 활성화 및 공개 읽기/쓰기 허용 (데모 앱 목적)
ALTER TABLE public.profiles ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.artists ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.artworks ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.sponsorships ENABLE ROW LEVEL SECURITY;

CREATE POLICY "Allow public read on profiles" ON public.profiles FOR SELECT USING (true);
CREATE POLICY "Allow public insert on profiles" ON public.profiles FOR INSERT WITH CHECK (true);

CREATE POLICY "Allow public read on artists" ON public.artists FOR SELECT USING (true);
CREATE POLICY "Allow public insert on artists" ON public.artists FOR INSERT WITH CHECK (true);

CREATE POLICY "Allow public read on artworks" ON public.artworks FOR SELECT USING (true);
CREATE POLICY "Allow public insert on artworks" ON public.artworks FOR INSERT WITH CHECK (true);

CREATE POLICY "Allow public read on sponsorships" ON public.sponsorships FOR SELECT USING (true);
CREATE POLICY "Allow public insert on sponsorships" ON public.sponsorships FOR INSERT WITH CHECK (true);

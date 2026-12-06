-- =========================================================
-- Supabase Schema for ArtPop / Online Art Gallery (온라인 아트 갤러리)
-- =========================================================
-- 실행 방법: Supabase Dashboard -> SQL Editor -> 전체 복사 후 Run

CREATE EXTENSION IF NOT EXISTS pgcrypto;

-- 1. 일반 유저 회원 프로필 테이블 (pw, avatar, is_artist, is_guest 컬럼 없음 · 일반 유저 전용)
CREATE TABLE IF NOT EXISTS public.profiles (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id TEXT UNIQUE NOT NULL,
  name TEXT NOT NULL DEFAULT '',
  nickname TEXT NOT NULL,
  email TEXT NOT NULL DEFAULT '',
  phone TEXT NOT NULL DEFAULT '',
  coins INTEGER NOT NULL DEFAULT 2000,
  diamonds INTEGER NOT NULL DEFAULT 100,
  cube_id TEXT,
  building_name TEXT NOT NULL DEFAULT '',
  character_custom JSONB,
  bio TEXT NOT NULL DEFAULT '',
  statement TEXT NOT NULL DEFAULT '',
  created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT now()
);

-- 기존 profiles 테이블 컬럼 안전 이름 변경 (username -> user_id, artist_id -> cube_id)
DO $$
BEGIN
  IF EXISTS (
    SELECT 1 FROM information_schema.columns
    WHERE table_schema = 'public' AND table_name = 'profiles' AND column_name = 'username'
  ) THEN
    IF NOT EXISTS (
      SELECT 1 FROM information_schema.columns
      WHERE table_schema = 'public' AND table_name = 'profiles' AND column_name = 'user_id'
    ) THEN
      ALTER TABLE public.profiles RENAME COLUMN username TO user_id;
    ELSE
      UPDATE public.profiles SET user_id = COALESCE(NULLIF(user_id, ''), username) WHERE username IS NOT NULL;
      ALTER TABLE public.profiles DROP COLUMN username;
    END IF;
  END IF;

  IF EXISTS (
    SELECT 1 FROM information_schema.columns
    WHERE table_schema = 'public' AND table_name = 'profiles' AND column_name = 'artist_id'
  ) THEN
    IF NOT EXISTS (
      SELECT 1 FROM information_schema.columns
      WHERE table_schema = 'public' AND table_name = 'profiles' AND column_name = 'cube_id'
    ) THEN
      ALTER TABLE public.profiles RENAME COLUMN artist_id TO cube_id;
    ELSE
      UPDATE public.profiles SET cube_id = COALESCE(cube_id, artist_id) WHERE artist_id IS NOT NULL;
      ALTER TABLE public.profiles DROP COLUMN artist_id;
    END IF;
  END IF;
END $$;

ALTER TABLE public.profiles ADD COLUMN IF NOT EXISTS user_id TEXT;
ALTER TABLE public.profiles ADD COLUMN IF NOT EXISTS name TEXT NOT NULL DEFAULT '';
ALTER TABLE public.profiles ADD COLUMN IF NOT EXISTS email TEXT NOT NULL DEFAULT '';
ALTER TABLE public.profiles ADD COLUMN IF NOT EXISTS phone TEXT NOT NULL DEFAULT '';
ALTER TABLE public.profiles ADD COLUMN IF NOT EXISTS diamonds INTEGER NOT NULL DEFAULT 100;
ALTER TABLE public.profiles ADD COLUMN IF NOT EXISTS cube_id TEXT;
ALTER TABLE public.profiles ADD COLUMN IF NOT EXISTS building_name TEXT NOT NULL DEFAULT '';
ALTER TABLE public.profiles ADD COLUMN IF NOT EXISTS character_custom JSONB;
ALTER TABLE public.profiles ADD COLUMN IF NOT EXISTS bio TEXT NOT NULL DEFAULT '';
ALTER TABLE public.profiles ADD COLUMN IF NOT EXISTS statement TEXT NOT NULL DEFAULT '';
ALTER TABLE public.profiles ADD COLUMN IF NOT EXISTS updated_at TIMESTAMPTZ NOT NULL DEFAULT now();

DROP INDEX IF EXISTS public.idx_profiles_username;
CREATE UNIQUE INDEX IF NOT EXISTS idx_profiles_user_id ON public.profiles(user_id);
CREATE INDEX IF NOT EXISTS idx_profiles_phone ON public.profiles(phone) WHERE phone <> '';

-- 1-B. 로그인 비밀번호 해시 전용 테이블 (profiles / artists에 비밀번호 컬럼을 두지 않음)
CREATE TABLE IF NOT EXISTS public.account_auth (
  username TEXT PRIMARY KEY,
  password_hash TEXT NOT NULL,
  account_type TEXT NOT NULL DEFAULT 'user' CHECK (account_type IN ('user', 'artist')),
  created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT now()
);

-- 2. 건물 타입 & 지붕 색상 선택형 ENUM (드롭다운)
DO $$
BEGIN
  IF NOT EXISTS (
    SELECT 1 FROM pg_type t
    JOIN pg_namespace n ON n.oid = t.typnamespace
    WHERE n.nspname = 'public' AND t.typname = 'artist_building_type'
  ) THEN
    CREATE TYPE public.artist_building_type AS ENUM (
      'atelier1',
      'atelier2',
      'atelier3',
      'atelier4',
      'atelier5',
      'cafe',
      'plaza_city'
    );
  END IF;

  IF EXISTS (
    SELECT 1 FROM pg_enum e
    JOIN pg_type t ON t.oid = e.enumtypid
    JOIN pg_namespace n ON n.oid = t.typnamespace
    WHERE n.nspname = 'public' AND t.typname = 'artist_building_type' AND e.enumlabel = 'is_plaza_city'
  ) THEN
    ALTER TYPE public.artist_building_type RENAME VALUE 'is_plaza_city' TO 'plaza_city';
  END IF;

  IF NOT EXISTS (
    SELECT 1 FROM pg_type t
    JOIN pg_namespace n ON n.oid = t.typnamespace
    WHERE n.nspname = 'public' AND t.typname = 'artist_roof_color'
  ) THEN
    CREATE TYPE public.artist_roof_color AS ENUM (
      'auto',
      'red',
      'blue',
      'green',
      'yellow',
      'brown',
      'gray',
      'navy',
      'purple',
      'orange',
      'skyblue',
      'lime',
      'black'
    );
  END IF;
END $$;

-- 2-B. 작가 회원 정보 + 작가 등록 정보 + 작가 갤러리 / 카페 / 광장 테이블
-- (avatar, is_artist, is_grand, is_user_room, is_cafe, is_plaza 컬럼 없음 / hide_from_world_map: true=노출, false=비노출)
CREATE TABLE IF NOT EXISTS public.artists (
  id TEXT PRIMARY KEY,
  user_id TEXT,
  name TEXT NOT NULL,
  nickname TEXT NOT NULL,
  email TEXT NOT NULL DEFAULT '',
  phone TEXT NOT NULL DEFAULT '',
  coins INTEGER NOT NULL DEFAULT 2000,
  diamonds INTEGER NOT NULL DEFAULT 100,
  cube_id TEXT,
  character_custom JSONB,
  bio TEXT NOT NULL DEFAULT '',
  statement TEXT NOT NULL DEFAULT '',
  artist_field TEXT NOT NULL DEFAULT '',
  instagram TEXT NOT NULL DEFAULT '',
  youtube TEXT NOT NULL DEFAULT '',
  homepage TEXT NOT NULL DEFAULT '',
  attachment_name TEXT NOT NULL DEFAULT '',
  attachment_size TEXT NOT NULL DEFAULT '',
  theme_color public.artist_roof_color NOT NULL DEFAULT 'auto',
  building_type public.artist_building_type NOT NULL DEFAULT 'atelier1',
  building_name TEXT NOT NULL,
  hide_from_world_map BOOLEAN NOT NULL DEFAULT false,
  pos_x DOUBLE PRECISION NOT NULL DEFAULT 50,
  pos_y DOUBLE PRECISION NOT NULL DEFAULT 50,
  visitor_count INTEGER NOT NULL DEFAULT 0,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT now()
);

-- 기존 artists 테이블 username -> user_id 안전 변경 & building_type / theme_color ENUM 변환 & 불필요 컬럼 삭제
DO $$
DECLARE
  has_is_grand BOOLEAN;
  has_is_cafe BOOLEAN;
  has_is_plaza BOOLEAN;
  has_cafe_enum BOOLEAN;
  bt_udt TEXT;
  tc_udt TEXT;
BEGIN
  IF EXISTS (
    SELECT 1 FROM information_schema.columns
    WHERE table_schema = 'public' AND table_name = 'artists' AND column_name = 'username'
  ) THEN
    IF NOT EXISTS (
      SELECT 1 FROM information_schema.columns
      WHERE table_schema = 'public' AND table_name = 'artists' AND column_name = 'user_id'
    ) THEN
      ALTER TABLE public.artists RENAME COLUMN username TO user_id;
    ELSE
      UPDATE public.artists SET user_id = COALESCE(NULLIF(user_id, ''), username) WHERE username IS NOT NULL;
      ALTER TABLE public.artists DROP COLUMN username;
    END IF;
  END IF;

  SELECT udt_name INTO bt_udt
  FROM information_schema.columns
  WHERE table_schema = 'public' AND table_name = 'artists' AND column_name = 'building_type';

  SELECT EXISTS (
    SELECT 1 FROM pg_enum e
    JOIN pg_type t ON t.oid = e.enumtypid
    JOIN pg_namespace n ON n.oid = t.typnamespace
    WHERE n.nspname = 'public' AND t.typname = 'artist_building_type' AND e.enumlabel = 'cafe'
  ) INTO has_cafe_enum;

  IF bt_udt IS NOT NULL AND (bt_udt <> 'artist_building_type' OR NOT has_cafe_enum) THEN
    SELECT EXISTS (
      SELECT 1 FROM information_schema.columns
      WHERE table_schema = 'public' AND table_name = 'artists' AND column_name = 'is_grand'
    ) INTO has_is_grand;
    SELECT EXISTS (
      SELECT 1 FROM information_schema.columns
      WHERE table_schema = 'public' AND table_name = 'artists' AND column_name = 'is_cafe'
    ) INTO has_is_cafe;
    SELECT EXISTS (
      SELECT 1 FROM information_schema.columns
      WHERE table_schema = 'public' AND table_name = 'artists' AND column_name = 'is_plaza'
    ) INTO has_is_plaza;

    ALTER TABLE public.artists ALTER COLUMN building_type DROP DEFAULT;
    ALTER TABLE public.artists ALTER COLUMN building_type TYPE TEXT USING building_type::text;

    DROP TYPE IF EXISTS public.artist_building_type;
    CREATE TYPE public.artist_building_type AS ENUM (
      'atelier1',
      'atelier2',
      'atelier3',
      'atelier4',
      'atelier5',
      'cafe',
      'plaza_city'
    );

    IF has_is_cafe THEN
      EXECUTE 'UPDATE public.artists SET building_type = ''cafe'' WHERE is_cafe = true OR id = ''village-cafe''';
    ELSE
      UPDATE public.artists SET building_type = 'cafe' WHERE id = 'village-cafe';
    END IF;

    IF has_is_plaza THEN
      EXECUTE 'UPDATE public.artists SET building_type = ''plaza_city'' WHERE is_plaza = true OR id = ''village-plaza''';
    ELSE
      UPDATE public.artists SET building_type = 'plaza_city' WHERE id = 'village-plaza';
    END IF;

    IF has_is_grand THEN
      EXECUTE 'UPDATE public.artists SET building_type = ''atelier2'' WHERE is_grand = true AND building_type NOT IN (''cafe'',''plaza_city'')';
    END IF;

    UPDATE public.artists
    SET building_type = CASE
      WHEN building_type IN ('atelier1','atelier2','atelier3','atelier4','atelier5','cafe','plaza_city') THEN building_type
      WHEN building_type IN ('plaza','is_plaza','is_plaza_city','city') THEN 'plaza_city'
      WHEN building_type = 'classical_grand' THEN 'atelier2'
      ELSE 'atelier1'
    END;

    ALTER TABLE public.artists
      ALTER COLUMN building_type TYPE public.artist_building_type
      USING building_type::public.artist_building_type;
    ALTER TABLE public.artists
      ALTER COLUMN building_type SET DEFAULT 'atelier1'::public.artist_building_type;
  END IF;

  SELECT udt_name INTO tc_udt
  FROM information_schema.columns
  WHERE table_schema = 'public' AND table_name = 'artists' AND column_name = 'theme_color';

  IF tc_udt IS NOT NULL AND tc_udt <> 'artist_roof_color' THEN
    ALTER TABLE public.artists ALTER COLUMN theme_color DROP DEFAULT;
    UPDATE public.artists
    SET theme_color = CASE
      WHEN theme_color IN ('auto','red','blue','green','yellow','brown','gray','navy','purple','orange','skyblue','lime','black') THEN theme_color
      ELSE 'auto'
    END;
    ALTER TABLE public.artists
      ALTER COLUMN theme_color TYPE public.artist_roof_color
      USING COALESCE(NULLIF(theme_color, ''), 'auto')::public.artist_roof_color;
    ALTER TABLE public.artists
      ALTER COLUMN theme_color SET NOT NULL;
    ALTER TABLE public.artists
      ALTER COLUMN theme_color SET DEFAULT 'auto'::public.artist_roof_color;
  END IF;
END $$;

ALTER TABLE public.artists DROP COLUMN IF EXISTS avatar;
ALTER TABLE public.artists DROP COLUMN IF EXISTS is_artist;
ALTER TABLE public.artists DROP COLUMN IF EXISTS is_grand;
ALTER TABLE public.artists DROP COLUMN IF EXISTS is_user_room;
ALTER TABLE public.artists DROP COLUMN IF EXISTS is_cafe;
ALTER TABLE public.artists DROP COLUMN IF EXISTS is_plaza;

-- 기존 artists 테이블에 profiles 동일 회원정보 컬럼 + 작가 등록 정보 컬럼 전체 추가
ALTER TABLE public.artists ADD COLUMN IF NOT EXISTS user_id TEXT;
ALTER TABLE public.artists ADD COLUMN IF NOT EXISTS email TEXT NOT NULL DEFAULT '';
ALTER TABLE public.artists ADD COLUMN IF NOT EXISTS phone TEXT NOT NULL DEFAULT '';
ALTER TABLE public.artists ADD COLUMN IF NOT EXISTS coins INTEGER NOT NULL DEFAULT 2000;
ALTER TABLE public.artists ADD COLUMN IF NOT EXISTS diamonds INTEGER NOT NULL DEFAULT 100;
ALTER TABLE public.artists ADD COLUMN IF NOT EXISTS cube_id TEXT;
ALTER TABLE public.artists ADD COLUMN IF NOT EXISTS character_custom JSONB;
ALTER TABLE public.artists ADD COLUMN IF NOT EXISTS bio TEXT NOT NULL DEFAULT '';
ALTER TABLE public.artists ADD COLUMN IF NOT EXISTS statement TEXT NOT NULL DEFAULT '';
ALTER TABLE public.artists ADD COLUMN IF NOT EXISTS artist_field TEXT NOT NULL DEFAULT '';
ALTER TABLE public.artists ADD COLUMN IF NOT EXISTS instagram TEXT NOT NULL DEFAULT '';
ALTER TABLE public.artists ADD COLUMN IF NOT EXISTS youtube TEXT NOT NULL DEFAULT '';
ALTER TABLE public.artists ADD COLUMN IF NOT EXISTS homepage TEXT NOT NULL DEFAULT '';
ALTER TABLE public.artists ADD COLUMN IF NOT EXISTS attachment_name TEXT NOT NULL DEFAULT '';
ALTER TABLE public.artists ADD COLUMN IF NOT EXISTS attachment_size TEXT NOT NULL DEFAULT '';
ALTER TABLE public.artists ADD COLUMN IF NOT EXISTS hide_from_world_map BOOLEAN NOT NULL DEFAULT false;
ALTER TABLE public.artists ADD COLUMN IF NOT EXISTS updated_at TIMESTAMPTZ NOT NULL DEFAULT now();

DROP INDEX IF EXISTS public.idx_artists_username;
CREATE UNIQUE INDEX IF NOT EXISTS idx_artists_user_id
  ON public.artists(user_id)
  WHERE user_id IS NOT NULL AND user_id <> '';
CREATE INDEX IF NOT EXISTS idx_artists_phone
  ON public.artists(phone)
  WHERE phone <> '';

-- 기존 profiles 데이터 안전 마이그레이션:
-- (1) 기존 pw 컬럼이 있으면 SHA-256 해시로 account_auth에 이관
-- (2) 기존 profiles에 is_artist 컬럼이 남아있으면 작가 회원을 artists로 이동 후 profiles에서 제거
-- (3) profiles에서 pw, avatar, is_artist, is_guest 컬럼 삭제
DO $$
DECLARE
  has_pw BOOLEAN;
  has_is_artist BOOLEAN;
BEGIN
  SELECT EXISTS (
    SELECT 1 FROM information_schema.columns
    WHERE table_schema = 'public' AND table_name = 'profiles' AND column_name = 'pw'
  ) INTO has_pw;

  SELECT EXISTS (
    SELECT 1 FROM information_schema.columns
    WHERE table_schema = 'public' AND table_name = 'profiles' AND column_name = 'is_artist'
  ) INTO has_is_artist;

  IF has_pw AND has_is_artist THEN
    EXECUTE $sql$
      INSERT INTO public.account_auth (username, password_hash, account_type)
      SELECT
        p.user_id,
        encode(digest('artpop_v1:' || p.user_id || ':' || COALESCE(p.pw, ''), 'sha256'), 'hex'),
        CASE WHEN p.is_artist THEN 'artist' ELSE 'user' END
      FROM public.profiles p
      WHERE p.user_id IS NOT NULL AND p.user_id <> ''
      ON CONFLICT (username) DO NOTHING
    $sql$;
  ELSIF has_pw THEN
    EXECUTE $sql$
      INSERT INTO public.account_auth (username, password_hash, account_type)
      SELECT
        p.user_id,
        encode(digest('artpop_v1:' || p.user_id || ':' || COALESCE(p.pw, ''), 'sha256'), 'hex'),
        'user'
      FROM public.profiles p
      WHERE p.user_id IS NOT NULL AND p.user_id <> ''
      ON CONFLICT (username) DO NOTHING
    $sql$;
  END IF;

  IF has_is_artist THEN
    EXECUTE $sql$
      INSERT INTO public.artists (
        id, user_id, name, nickname, email, phone, coins, diamonds,
        character_custom, building_type, building_name, hide_from_world_map, updated_at
      )
      SELECT
        COALESCE(NULLIF(p.cube_id, ''), 'artist-member-' || p.user_id),
        p.user_id,
        COALESCE(NULLIF(p.name, ''), p.nickname, p.user_id),
        COALESCE(NULLIF(p.nickname, ''), p.user_id),
        COALESCE(p.email, ''),
        COALESCE(p.phone, ''),
        COALESCE(p.coins, 2000),
        COALESCE(p.diamonds, 100),
        p.character_custom,
        'atelier1'::public.artist_building_type,
        COALESCE(NULLIF(p.building_name, ''), COALESCE(NULLIF(p.nickname, ''), p.user_id) || '의 갤러리'),
        CASE WHEN p.cube_id IS NOT NULL AND p.cube_id <> '' THEN true ELSE false END,
        now()
      FROM public.profiles p
      WHERE p.is_artist = true AND p.user_id IS NOT NULL AND p.user_id <> ''
      ON CONFLICT (id) DO UPDATE SET
        user_id = EXCLUDED.user_id,
        email = EXCLUDED.email,
        phone = EXCLUDED.phone,
        coins = EXCLUDED.coins,
        diamonds = EXCLUDED.diamonds,
        character_custom = COALESCE(EXCLUDED.character_custom, public.artists.character_custom),
        updated_at = now()
    $sql$;

    EXECUTE 'DELETE FROM public.profiles WHERE is_artist = true';
  END IF;
END $$;

ALTER TABLE public.profiles DROP COLUMN IF EXISTS pw;
ALTER TABLE public.profiles DROP COLUMN IF EXISTS avatar;
ALTER TABLE public.profiles DROP COLUMN IF EXISTS is_artist;
ALTER TABLE public.profiles DROP COLUMN IF EXISTS is_guest;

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

-- 4. 후원 및 방명록 테이블 (포스트잇, 커피, 꽃다발, 화분, 물감, 화환, 곰인형, 몬스테라, 방명록)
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

ALTER TABLE public.sponsorships DROP CONSTRAINT IF EXISTS sponsorships_item_type_check;
ALTER TABLE public.sponsorships
  ADD CONSTRAINT sponsorships_item_type_check
  CHECK (item_type IN ('postit', 'bouquet', 'pot', 'coffee', 'paint', 'wreath', 'teddy', 'monstera', 'guestbook'));

ALTER TABLE public.sponsorships ADD COLUMN IF NOT EXISTS wall TEXT DEFAULT 'north';
ALTER TABLE public.sponsorships ADD COLUMN IF NOT EXISTS wall_pos REAL DEFAULT 0;
CREATE INDEX IF NOT EXISTS idx_sponsorships_artist_id ON public.sponsorships(artist_id, created_at DESC);
CREATE INDEX IF NOT EXISTS idx_sponsorships_artwork_id ON public.sponsorships(artwork_id);

-- 5. 신규 작가 입점 신청 테이블 (1. 기본정보 + 2. 캐릭터 + 3. 작가 등록 정보 전체 저장)
CREATE TABLE IF NOT EXISTS public.artist_applications (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id TEXT NOT NULL DEFAULT '',
  real_name TEXT NOT NULL DEFAULT '',
  artist_name TEXT NOT NULL,
  contact_email TEXT NOT NULL,
  phone TEXT NOT NULL DEFAULT '',
  artist_field TEXT NOT NULL DEFAULT '',
  instagram TEXT NOT NULL DEFAULT '',
  youtube TEXT NOT NULL DEFAULT '',
  homepage TEXT NOT NULL DEFAULT '',
  attachment_name TEXT NOT NULL DEFAULT '',
  attachment_size TEXT NOT NULL DEFAULT '',
  character_custom JSONB,
  portfolio_url TEXT NOT NULL DEFAULT '',
  bio TEXT NOT NULL DEFAULT '',
  preferred_building TEXT NOT NULL DEFAULT '',
  status TEXT NOT NULL DEFAULT 'pending' CHECK (status IN ('pending', 'approved', 'rejected')),
  created_at TIMESTAMPTZ NOT NULL DEFAULT now()
);

-- 기존 artist_applications 테이블에 작가 등록 상세 컬럼 전체 추가
ALTER TABLE public.artist_applications ADD COLUMN IF NOT EXISTS user_id TEXT NOT NULL DEFAULT '';
ALTER TABLE public.artist_applications ADD COLUMN IF NOT EXISTS real_name TEXT NOT NULL DEFAULT '';
ALTER TABLE public.artist_applications ADD COLUMN IF NOT EXISTS phone TEXT NOT NULL DEFAULT '';
ALTER TABLE public.artist_applications ADD COLUMN IF NOT EXISTS artist_field TEXT NOT NULL DEFAULT '';
ALTER TABLE public.artist_applications ADD COLUMN IF NOT EXISTS instagram TEXT NOT NULL DEFAULT '';
ALTER TABLE public.artist_applications ADD COLUMN IF NOT EXISTS youtube TEXT NOT NULL DEFAULT '';
ALTER TABLE public.artist_applications ADD COLUMN IF NOT EXISTS homepage TEXT NOT NULL DEFAULT '';
ALTER TABLE public.artist_applications ADD COLUMN IF NOT EXISTS attachment_name TEXT NOT NULL DEFAULT '';
ALTER TABLE public.artist_applications ADD COLUMN IF NOT EXISTS attachment_size TEXT NOT NULL DEFAULT '';
ALTER TABLE public.artist_applications ADD COLUMN IF NOT EXISTS character_custom JSONB;
ALTER TABLE public.artist_applications ADD COLUMN IF NOT EXISTS portfolio_url TEXT NOT NULL DEFAULT '';
ALTER TABLE public.artist_applications ADD COLUMN IF NOT EXISTS bio TEXT NOT NULL DEFAULT '';
ALTER TABLE public.artist_applications ADD COLUMN IF NOT EXISTS preferred_building TEXT NOT NULL DEFAULT '';
ALTER TABLE public.artist_applications ADD COLUMN IF NOT EXISTS status TEXT NOT NULL DEFAULT 'pending';

CREATE INDEX IF NOT EXISTS idx_artist_applications_status_created
  ON public.artist_applications(status, created_at DESC);
CREATE INDEX IF NOT EXISTS idx_artist_applications_user_id
  ON public.artist_applications(user_id)
  WHERE user_id <> '';

-- 6. Data API 권한 명시적 부여 (anon, authenticated)
GRANT USAGE ON SCHEMA public TO anon, authenticated;
GRANT SELECT, INSERT, UPDATE, DELETE ON public.profiles, public.account_auth, public.artists, public.artworks, public.sponsorships TO anon, authenticated;
GRANT SELECT, INSERT, UPDATE ON public.artist_applications TO anon, authenticated;

-- 7. Row Level Security (RLS) 활성화 및 정책 설정
ALTER TABLE public.profiles ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.account_auth ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.artists ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.artworks ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.sponsorships ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.artist_applications ENABLE ROW LEVEL SECURITY;

-- profiles 정책
DROP POLICY IF EXISTS "Allow public read on profiles" ON public.profiles;
DROP POLICY IF EXISTS "Allow public insert on profiles" ON public.profiles;
DROP POLICY IF EXISTS "Allow public update on profiles" ON public.profiles;
DROP POLICY IF EXISTS "Allow public delete on profiles" ON public.profiles;
CREATE POLICY "Allow public read on profiles" ON public.profiles FOR SELECT TO anon, authenticated USING (true);
CREATE POLICY "Allow public insert on profiles" ON public.profiles FOR INSERT TO anon, authenticated WITH CHECK (true);
CREATE POLICY "Allow public update on profiles" ON public.profiles FOR UPDATE TO anon, authenticated USING (true) WITH CHECK (true);
CREATE POLICY "Allow public delete on profiles" ON public.profiles FOR DELETE TO anon, authenticated USING (true);

-- account_auth 정책
DROP POLICY IF EXISTS "Allow public read on account_auth" ON public.account_auth;
DROP POLICY IF EXISTS "Allow public insert on account_auth" ON public.account_auth;
DROP POLICY IF EXISTS "Allow public update on account_auth" ON public.account_auth;
DROP POLICY IF EXISTS "Allow public delete on account_auth" ON public.account_auth;
CREATE POLICY "Allow public read on account_auth" ON public.account_auth FOR SELECT TO anon, authenticated USING (true);
CREATE POLICY "Allow public insert on account_auth" ON public.account_auth FOR INSERT TO anon, authenticated WITH CHECK (true);
CREATE POLICY "Allow public update on account_auth" ON public.account_auth FOR UPDATE TO anon, authenticated USING (true) WITH CHECK (true);
CREATE POLICY "Allow public delete on account_auth" ON public.account_auth FOR DELETE TO anon, authenticated USING (true);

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

-- 9. 기본 관리자 테스트 계정 시드 (admin / 1234 -> profiles에는 pw/avatar/is_artist/is_guest 없이 저장, 해시는 account_auth에 저장)
INSERT INTO public.profiles (user_id, name, nickname, email, phone, coins, diamonds, building_name)
VALUES ('admin', '홍길동', '아트마스터', 'admin@gallery.art', '01012345678', 2500, 100, '아트마스터의 큐브')
ON CONFLICT (user_id) DO NOTHING;

INSERT INTO public.account_auth (username, password_hash, account_type)
VALUES ('admin', '14a30ec9d4442ac204dc4f593f4e5876f559a131a8d021ffa64bc16145c5d5fd', 'user')
ON CONFLICT (username) DO NOTHING;

-- PostgREST 스키마 캐시 즉시 갱신
NOTIFY pgrst, 'reload schema';

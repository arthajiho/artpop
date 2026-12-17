-- =========================================================
-- Supabase Schema for ArtPop / Online Art Gallery (온라인 아트 갤러리)
-- =========================================================
-- 실행 방법: Supabase Dashboard -> SQL Editor -> 전체 복사 후 Run

CREATE EXTENSION IF NOT EXISTS pgcrypto;

-- 레거시 텍스트 artist ID('artist-1', 'village-cafe' 등) -> 결정적 UUID 변환 헬퍼 (이미 UUID이면 그대로 유지)
CREATE OR REPLACE FUNCTION public.artpop_legacy_id_to_uuid(raw_id TEXT)
RETURNS UUID
LANGUAGE plpgsql
STABLE
AS $$
DECLARE
  trimmed TEXT;
  num_part INTEGER;
  hex32 TEXT;
BEGIN
  IF raw_id IS NULL OR btrim(raw_id) = '' THEN
    RETURN NULL;
  END IF;
  trimmed := btrim(raw_id);
  IF trimmed ~* '^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$' THEN
    RETURN trimmed::uuid;
  END IF;
  IF trimmed = 'village-cafe' THEN
    RETURN '00000000-0000-4000-8002-000000000001'::uuid;
  END IF;
  IF trimmed = 'village-plaza' THEN
    RETURN '00000000-0000-4000-8002-000000000002'::uuid;
  END IF;
  IF trimmed ~ '^artist-[0-9]{1,2}$' THEN
    num_part := substring(trimmed from '^artist-([0-9]+)$')::integer;
    IF num_part BETWEEN 1 AND 99 THEN
      RETURN ('00000000-0000-4000-8000-' || lpad(num_part::text, 12, '0'))::uuid;
    END IF;
  END IF;
  IF trimmed ~ '^user-room-[0-9]{1,2}$' THEN
    num_part := substring(trimmed from '^user-room-([0-9]+)$')::integer;
    IF num_part BETWEEN 1 AND 99 THEN
      RETURN ('00000000-0000-4000-8001-' || lpad(num_part::text, 12, '0'))::uuid;
    END IF;
  END IF;
  hex32 := substring(encode(digest('artpop-id:' || trimmed, 'sha256'), 'hex') from 1 for 32);
  RETURN hex32::uuid;
END;
$$;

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
  cube_id UUID,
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
ALTER TABLE public.profiles ADD COLUMN IF NOT EXISTS cube_id UUID;
ALTER TABLE public.profiles ADD COLUMN IF NOT EXISTS building_name TEXT NOT NULL DEFAULT '';
ALTER TABLE public.profiles ADD COLUMN IF NOT EXISTS character_custom JSONB;
ALTER TABLE public.profiles ADD COLUMN IF NOT EXISTS cube_decor JSONB;
ALTER TABLE public.profiles ADD COLUMN IF NOT EXISTS bio TEXT NOT NULL DEFAULT '';
ALTER TABLE public.profiles ADD COLUMN IF NOT EXISTS statement TEXT NOT NULL DEFAULT '';
ALTER TABLE public.profiles ADD COLUMN IF NOT EXISTS updated_at TIMESTAMPTZ NOT NULL DEFAULT now();

DROP INDEX IF EXISTS public.idx_profiles_username;
DROP INDEX IF EXISTS public.idx_profiles_user_id;
DO $$
BEGIN
  IF EXISTS (
    SELECT 1 FROM pg_constraint
    WHERE conrelid = 'public.profiles'::regclass AND conname = 'profiles_username_key'
  ) AND NOT EXISTS (
    SELECT 1 FROM pg_constraint
    WHERE conrelid = 'public.profiles'::regclass AND conname = 'profiles_user_id_key'
  ) THEN
    ALTER TABLE public.profiles RENAME CONSTRAINT profiles_username_key TO profiles_user_id_key;
  ELSIF EXISTS (
    SELECT 1 FROM pg_indexes
    WHERE schemaname = 'public' AND tablename = 'profiles' AND indexname = 'profiles_username_key'
  ) AND NOT EXISTS (
    SELECT 1 FROM pg_indexes
    WHERE schemaname = 'public' AND tablename = 'profiles' AND indexname = 'profiles_user_id_key'
  ) THEN
    ALTER INDEX public.profiles_username_key RENAME TO profiles_user_id_key;
  END IF;

  IF NOT EXISTS (
    SELECT 1 FROM pg_constraint
    WHERE conrelid = 'public.profiles'::regclass AND conname = 'profiles_user_id_key'
  ) AND NOT EXISTS (
    SELECT 1 FROM pg_indexes
    WHERE schemaname = 'public' AND tablename = 'profiles' AND indexname = 'profiles_user_id_key'
  ) THEN
    ALTER TABLE public.profiles ADD CONSTRAINT profiles_user_id_key UNIQUE (user_id);
  END IF;
END $$;
DROP INDEX IF EXISTS public.idx_profiles_phone;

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
-- (avatar, is_artist, is_grand, is_user_room, is_cafe, is_plaza, cube_id 컬럼 없음 / id: UUID / hide_from_world_map: true=노출, false=비노출)
CREATE TABLE IF NOT EXISTS public.artists (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id TEXT,
  name TEXT NOT NULL DEFAULT '',
  nickname TEXT NOT NULL DEFAULT '',
  email TEXT NOT NULL DEFAULT '',
  phone TEXT NOT NULL DEFAULT '',
  coins INTEGER NOT NULL DEFAULT 2000,
  diamonds INTEGER NOT NULL DEFAULT 100,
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
  building_name TEXT NOT NULL DEFAULT '',
  hide_from_world_map BOOLEAN NOT NULL DEFAULT false,
  plot_code TEXT,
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
      EXECUTE 'UPDATE public.artists SET building_type = ''cafe'' WHERE is_cafe = true OR id::text IN (''village-cafe'', ''00000000-0000-4000-8002-000000000001'')';
    ELSE
      UPDATE public.artists SET building_type = 'cafe' WHERE id::text IN ('village-cafe', '00000000-0000-4000-8002-000000000001');
    END IF;

    IF has_is_plaza THEN
      EXECUTE 'UPDATE public.artists SET building_type = ''plaza_city'' WHERE is_plaza = true OR id::text IN (''village-plaza'', ''00000000-0000-4000-8002-000000000002'')';
    ELSE
      UPDATE public.artists SET building_type = 'plaza_city' WHERE id::text IN ('village-plaza', '00000000-0000-4000-8002-000000000002');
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
ALTER TABLE public.artists DROP COLUMN IF EXISTS cube_id;

-- 기존 artists 테이블에 profiles 동일 회원정보 컬럼 + 작가 등록 정보 컬럼 전체 추가
ALTER TABLE public.artists ADD COLUMN IF NOT EXISTS user_id TEXT;
ALTER TABLE public.artists ADD COLUMN IF NOT EXISTS email TEXT NOT NULL DEFAULT '';
ALTER TABLE public.artists ADD COLUMN IF NOT EXISTS phone TEXT NOT NULL DEFAULT '';
ALTER TABLE public.artists ADD COLUMN IF NOT EXISTS coins INTEGER NOT NULL DEFAULT 2000;
ALTER TABLE public.artists ADD COLUMN IF NOT EXISTS diamonds INTEGER NOT NULL DEFAULT 100;
ALTER TABLE public.artists ADD COLUMN IF NOT EXISTS character_custom JSONB;
ALTER TABLE public.artists ADD COLUMN IF NOT EXISTS cube_decor JSONB;
ALTER TABLE public.artists ADD COLUMN IF NOT EXISTS bio TEXT NOT NULL DEFAULT '';
ALTER TABLE public.artists ADD COLUMN IF NOT EXISTS statement TEXT NOT NULL DEFAULT '';
ALTER TABLE public.artists ADD COLUMN IF NOT EXISTS artist_field TEXT NOT NULL DEFAULT '';
ALTER TABLE public.artists ADD COLUMN IF NOT EXISTS instagram TEXT NOT NULL DEFAULT '';
ALTER TABLE public.artists ADD COLUMN IF NOT EXISTS youtube TEXT NOT NULL DEFAULT '';
ALTER TABLE public.artists ADD COLUMN IF NOT EXISTS homepage TEXT NOT NULL DEFAULT '';
ALTER TABLE public.artists ADD COLUMN IF NOT EXISTS attachment_name TEXT NOT NULL DEFAULT '';
ALTER TABLE public.artists ADD COLUMN IF NOT EXISTS attachment_size TEXT NOT NULL DEFAULT '';
ALTER TABLE public.artists ADD COLUMN IF NOT EXISTS hide_from_world_map BOOLEAN NOT NULL DEFAULT false;
ALTER TABLE public.artists ADD COLUMN IF NOT EXISTS plot_code TEXT;
ALTER TABLE public.artists ADD COLUMN IF NOT EXISTS updated_at TIMESTAMPTZ NOT NULL DEFAULT now();

DROP INDEX IF EXISTS public.idx_artists_username;
CREATE UNIQUE INDEX IF NOT EXISTS idx_artists_user_id
  ON public.artists(user_id)
  WHERE user_id IS NOT NULL AND user_id <> '';
CREATE INDEX IF NOT EXISTS idx_artists_plot_code
  ON public.artists(plot_code)
  WHERE plot_code IS NOT NULL AND btrim(plot_code) <> '';
DROP INDEX IF EXISTS public.idx_artists_phone;

-- 기존 artists.id (TEXT -> UUID) 및 외래키(artworks.artist_id, sponsorships.artist_id, profiles.cube_id) 안전 마이그레이션
DO $$
DECLARE
  artists_id_type TEXT;
  artworks_aid_type TEXT;
  sponsorships_aid_type TEXT;
  fk_rec RECORD;
BEGIN
  SELECT data_type INTO artists_id_type
  FROM information_schema.columns
  WHERE table_schema = 'public' AND table_name = 'artists' AND column_name = 'id';

  SELECT data_type INTO artworks_aid_type
  FROM information_schema.columns
  WHERE table_schema = 'public' AND table_name = 'artworks' AND column_name = 'artist_id';

  SELECT data_type INTO sponsorships_aid_type
  FROM information_schema.columns
  WHERE table_schema = 'public' AND table_name = 'sponsorships' AND column_name = 'artist_id';

  IF artists_id_type IS DISTINCT FROM 'uuid'
     OR (artworks_aid_type IS NOT NULL AND artworks_aid_type IS DISTINCT FROM 'uuid')
     OR (sponsorships_aid_type IS NOT NULL AND sponsorships_aid_type IS DISTINCT FROM 'uuid') THEN

    -- 1) public.artists 를 참조하는 기존 외래키 일시 해제
    FOR fk_rec IN
      SELECT conrelid::regclass AS tbl, conname
      FROM pg_constraint
      WHERE contype = 'f' AND confrelid = 'public.artists'::regclass
    LOOP
      EXECUTE format('ALTER TABLE %s DROP CONSTRAINT IF EXISTS %I', fk_rec.tbl, fk_rec.conname);
    END LOOP;

    -- 2) profiles.cube_id 의 레거시 ID도 동일한 UUID로 안전 변환 (TEXT -> UUID)
    IF EXISTS (
      SELECT 1 FROM information_schema.columns
      WHERE table_schema = 'public' AND table_name = 'profiles' AND column_name = 'cube_id' AND data_type <> 'uuid'
    ) THEN
      UPDATE public.profiles
      SET cube_id = public.artpop_legacy_id_to_uuid(cube_id)::text
      WHERE cube_id IS NOT NULL AND btrim(cube_id) <> ''
        AND cube_id !~* '^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$';
      ALTER TABLE public.profiles
        ALTER COLUMN cube_id TYPE UUID
        USING NULLIF(btrim(cube_id::text), '')::uuid;
    END IF;

    -- 3) artworks.artist_id (TEXT -> UUID)
    IF artworks_aid_type IS NOT NULL AND artworks_aid_type IS DISTINCT FROM 'uuid' THEN
      ALTER TABLE public.artworks
        ALTER COLUMN artist_id TYPE UUID
        USING public.artpop_legacy_id_to_uuid(artist_id);
    END IF;

    -- 4) sponsorships.artist_id (TEXT -> UUID)
    IF sponsorships_aid_type IS NOT NULL AND sponsorships_aid_type IS DISTINCT FROM 'uuid' THEN
      ALTER TABLE public.sponsorships
        ALTER COLUMN artist_id TYPE UUID
        USING public.artpop_legacy_id_to_uuid(artist_id);
    END IF;

    -- 5) artists.id (TEXT -> UUID + DEFAULT gen_random_uuid())
    IF artists_id_type IS DISTINCT FROM 'uuid' THEN
      ALTER TABLE public.artists ALTER COLUMN id DROP DEFAULT;
      ALTER TABLE public.artists
        ALTER COLUMN id TYPE UUID
        USING public.artpop_legacy_id_to_uuid(id);
    END IF;
    ALTER TABLE public.artists ALTER COLUMN id SET DEFAULT gen_random_uuid();

    -- 6) 외래키 재연결 (sponsorships는 작가 artists 및 일반 유저 profiles 큐브 모두 참조 가능하므로 FK 제거 + 삭제 트리거로 정리)
    IF artworks_aid_type IS NOT NULL THEN
      ALTER TABLE public.artworks
        ADD CONSTRAINT artworks_artist_id_fkey
        FOREIGN KEY (artist_id) REFERENCES public.artists(id) ON DELETE CASCADE;
    END IF;
  END IF;
END $$;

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
        public.artpop_legacy_id_to_uuid(COALESCE(NULLIF(p.cube_id, ''), 'artist-member-' || p.user_id)),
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
  artist_id UUID NOT NULL REFERENCES public.artists(id) ON DELETE CASCADE,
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
  sponsorship_count JSONB NOT NULL DEFAULT '{"postit":0,"bouquet":0,"pot":0,"coffee":0,"paint":0,"wreath":0,"teddy":0,"monstera":0,"guestbook":0}'::jsonb,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now()
);

ALTER TABLE public.artworks ADD COLUMN IF NOT EXISTS sponsorship_count JSONB NOT NULL DEFAULT '{"postit":0,"bouquet":0,"pot":0,"coffee":0,"paint":0,"wreath":0,"teddy":0,"monstera":0,"guestbook":0}'::jsonb;
ALTER TABLE public.artworks ALTER COLUMN sponsorship_count SET DEFAULT '{"postit":0,"bouquet":0,"pot":0,"coffee":0,"paint":0,"wreath":0,"teddy":0,"monstera":0,"guestbook":0}'::jsonb;
CREATE INDEX IF NOT EXISTS idx_artworks_artist_id ON public.artworks(artist_id);

-- 4. 후원 및 방명록 테이블 (포스트잇, 커피, 꽃다발, 화분, 물감, 화환, 곰인형, 몬스테라, 방명록)
-- 일반 유저 큐브(profiles.cube_id)와 작가 갤러리(artists.id) 모두 후원/방명록을 받을 수 있도록 artists FK를 두지 않고 삭제 트리거로 연쇄 정리
CREATE TABLE IF NOT EXISTS public.sponsorships (
  id TEXT PRIMARY KEY DEFAULT gen_random_uuid()::text,
  artist_id UUID NOT NULL,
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

ALTER TABLE public.sponsorships DROP CONSTRAINT IF EXISTS sponsorships_artist_id_fkey;
ALTER TABLE public.sponsorships DROP CONSTRAINT IF EXISTS sponsorships_item_type_check;
ALTER TABLE public.sponsorships
  ADD CONSTRAINT sponsorships_item_type_check
  CHECK (item_type IN ('postit', 'bouquet', 'pot', 'coffee', 'paint', 'wreath', 'teddy', 'monstera', 'guestbook'));

ALTER TABLE public.sponsorships ADD COLUMN IF NOT EXISTS wall TEXT DEFAULT 'north';
ALTER TABLE public.sponsorships ADD COLUMN IF NOT EXISTS wall_pos REAL DEFAULT 0;
CREATE INDEX IF NOT EXISTS idx_sponsorships_artist_id ON public.sponsorships(artist_id, created_at DESC);
CREATE INDEX IF NOT EXISTS idx_sponsorships_artwork_id ON public.sponsorships(artwork_id);

-- 작가 또는 일반 유저 삭제 시 해당 갤러리/큐브의 sponsorships 자동 정리 트리거
CREATE OR REPLACE FUNCTION public.artpop_cleanup_sponsorships_on_delete()
RETURNS TRIGGER
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public, extensions
AS $$
DECLARE
  old_json JSONB;
  old_id UUID;
  old_cube_id UUID;
  old_user_id TEXT;
BEGIN
  old_json := to_jsonb(OLD);
  old_id := NULLIF(COALESCE(old_json->>'id', ''), '')::uuid;
  old_cube_id := NULLIF(COALESCE(old_json->>'cube_id', ''), '')::uuid;
  old_user_id := btrim(COALESCE(old_json->>'user_id', ''));
  IF old_id IS NOT NULL THEN
    DELETE FROM public.sponsorships WHERE artist_id = old_id;
  END IF;
  IF old_cube_id IS NOT NULL AND old_cube_id IS DISTINCT FROM old_id THEN
    DELETE FROM public.sponsorships WHERE artist_id = old_cube_id;
  END IF;
  IF to_regclass('public.follows') IS NOT NULL THEN
    IF old_user_id <> '' THEN
      DELETE FROM public.follows WHERE follower_user_id = old_user_id OR target_user_id = old_user_id OR target_id = old_user_id;
    END IF;
    IF old_id IS NOT NULL THEN
      DELETE FROM public.follows WHERE target_id = old_id::text OR follower_space_id = old_id::text;
    END IF;
    IF old_cube_id IS NOT NULL THEN
      DELETE FROM public.follows WHERE target_id = old_cube_id::text OR follower_space_id = old_cube_id::text;
    END IF;
  END IF;
  RETURN OLD;
END;
$$;

DROP TRIGGER IF EXISTS trg_artists_cleanup_sponsorships ON public.artists;
CREATE TRIGGER trg_artists_cleanup_sponsorships
  AFTER DELETE ON public.artists
  FOR EACH ROW
  EXECUTE FUNCTION public.artpop_cleanup_sponsorships_on_delete();

DROP TRIGGER IF EXISTS trg_profiles_cleanup_sponsorships ON public.profiles;
CREATE TRIGGER trg_profiles_cleanup_sponsorships
  AFTER DELETE ON public.profiles
  FOR EACH ROW
  EXECUTE FUNCTION public.artpop_cleanup_sponsorships_on_delete();

-- 5. 신규 작가 입점 신청 테이블 (작가 신청 핵심 정보 + status)
CREATE TABLE IF NOT EXISTS public.artist_applications (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id TEXT,
  name TEXT NOT NULL DEFAULT '',
  nickname TEXT NOT NULL DEFAULT '',
  email TEXT NOT NULL DEFAULT '',
  phone TEXT NOT NULL DEFAULT '',
  artist_field TEXT NOT NULL DEFAULT '',
  instagram TEXT NOT NULL DEFAULT '',
  youtube TEXT NOT NULL DEFAULT '',
  homepage TEXT NOT NULL DEFAULT '',
  attachment_name TEXT NOT NULL DEFAULT '',
  attachment_size TEXT NOT NULL DEFAULT '',
  created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  status TEXT NOT NULL DEFAULT 'pending' CHECK (status IN ('pending', 'approved', 'rejected'))
);

-- 기존 artist_applications 테이블이 구 스키마(real_name/artist_name/contact_email 등)인 경우
-- 기존 신청 데이터를 보존하면서 최신 컬럼 순서 + status 로 재구성
DO $$
DECLARE
  needs_rebuild BOOLEAN;
  has_user_id BOOLEAN;
  has_real_name BOOLEAN;
  has_artist_name BOOLEAN;
  has_name BOOLEAN;
  has_nickname BOOLEAN;
  has_contact_email BOOLEAN;
  has_email BOOLEAN;
  has_phone BOOLEAN;
  has_artist_field BOOLEAN;
  has_instagram BOOLEAN;
  has_youtube BOOLEAN;
  has_homepage BOOLEAN;
  has_portfolio_url BOOLEAN;
  has_attachment_name BOOLEAN;
  has_attachment_size BOOLEAN;
  has_preferred_building BOOLEAN;
  has_created_at BOOLEAN;
  has_updated_at BOOLEAN;
  has_status BOOLEAN;
  expr_user_id TEXT;
  expr_name TEXT;
  expr_nickname TEXT;
  expr_email TEXT;
  expr_artist_field TEXT;
  expr_homepage TEXT;
BEGIN
  SELECT (
    EXISTS (
      SELECT 1 FROM information_schema.columns
      WHERE table_schema = 'public' AND table_name = 'artist_applications'
        AND column_name IN ('real_name', 'artist_name', 'contact_email', 'portfolio_url', 'preferred_building')
    )
    OR NOT EXISTS (
      SELECT 1 FROM information_schema.columns
      WHERE table_schema = 'public' AND table_name = 'artist_applications'
        AND column_name = 'status'
    )
  ) INTO needs_rebuild;

  IF needs_rebuild THEN
    SELECT EXISTS (SELECT 1 FROM information_schema.columns WHERE table_schema='public' AND table_name='artist_applications' AND column_name='user_id') INTO has_user_id;
    SELECT EXISTS (SELECT 1 FROM information_schema.columns WHERE table_schema='public' AND table_name='artist_applications' AND column_name='real_name') INTO has_real_name;
    SELECT EXISTS (SELECT 1 FROM information_schema.columns WHERE table_schema='public' AND table_name='artist_applications' AND column_name='artist_name') INTO has_artist_name;
    SELECT EXISTS (SELECT 1 FROM information_schema.columns WHERE table_schema='public' AND table_name='artist_applications' AND column_name='name') INTO has_name;
    SELECT EXISTS (SELECT 1 FROM information_schema.columns WHERE table_schema='public' AND table_name='artist_applications' AND column_name='nickname') INTO has_nickname;
    SELECT EXISTS (SELECT 1 FROM information_schema.columns WHERE table_schema='public' AND table_name='artist_applications' AND column_name='contact_email') INTO has_contact_email;
    SELECT EXISTS (SELECT 1 FROM information_schema.columns WHERE table_schema='public' AND table_name='artist_applications' AND column_name='email') INTO has_email;
    SELECT EXISTS (SELECT 1 FROM information_schema.columns WHERE table_schema='public' AND table_name='artist_applications' AND column_name='phone') INTO has_phone;
    SELECT EXISTS (SELECT 1 FROM information_schema.columns WHERE table_schema='public' AND table_name='artist_applications' AND column_name='artist_field') INTO has_artist_field;
    SELECT EXISTS (SELECT 1 FROM information_schema.columns WHERE table_schema='public' AND table_name='artist_applications' AND column_name='instagram') INTO has_instagram;
    SELECT EXISTS (SELECT 1 FROM information_schema.columns WHERE table_schema='public' AND table_name='artist_applications' AND column_name='youtube') INTO has_youtube;
    SELECT EXISTS (SELECT 1 FROM information_schema.columns WHERE table_schema='public' AND table_name='artist_applications' AND column_name='homepage') INTO has_homepage;
    SELECT EXISTS (SELECT 1 FROM information_schema.columns WHERE table_schema='public' AND table_name='artist_applications' AND column_name='portfolio_url') INTO has_portfolio_url;
    SELECT EXISTS (SELECT 1 FROM information_schema.columns WHERE table_schema='public' AND table_name='artist_applications' AND column_name='attachment_name') INTO has_attachment_name;
    SELECT EXISTS (SELECT 1 FROM information_schema.columns WHERE table_schema='public' AND table_name='artist_applications' AND column_name='attachment_size') INTO has_attachment_size;
    SELECT EXISTS (SELECT 1 FROM information_schema.columns WHERE table_schema='public' AND table_name='artist_applications' AND column_name='preferred_building') INTO has_preferred_building;
    SELECT EXISTS (SELECT 1 FROM information_schema.columns WHERE table_schema='public' AND table_name='artist_applications' AND column_name='created_at') INTO has_created_at;
    SELECT EXISTS (SELECT 1 FROM information_schema.columns WHERE table_schema='public' AND table_name='artist_applications' AND column_name='updated_at') INTO has_updated_at;
    SELECT EXISTS (SELECT 1 FROM information_schema.columns WHERE table_schema='public' AND table_name='artist_applications' AND column_name='status') INTO has_status;

    DROP INDEX IF EXISTS public.idx_artist_applications_status_created;
    DROP INDEX IF EXISTS public.idx_artist_applications_user_id;
    DROP TABLE IF EXISTS public.artist_applications_legacy_backup;

    ALTER TABLE public.artist_applications RENAME TO artist_applications_legacy_backup;

    CREATE TABLE public.artist_applications (
      id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
      user_id TEXT,
      name TEXT NOT NULL DEFAULT '',
      nickname TEXT NOT NULL DEFAULT '',
      email TEXT NOT NULL DEFAULT '',
      phone TEXT NOT NULL DEFAULT '',
      artist_field TEXT NOT NULL DEFAULT '',
      instagram TEXT NOT NULL DEFAULT '',
      youtube TEXT NOT NULL DEFAULT '',
      homepage TEXT NOT NULL DEFAULT '',
      attachment_name TEXT NOT NULL DEFAULT '',
      attachment_size TEXT NOT NULL DEFAULT '',
      created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
      updated_at TIMESTAMPTZ NOT NULL DEFAULT now(),
      status TEXT NOT NULL DEFAULT 'pending' CHECK (status IN ('pending', 'approved', 'rejected'))
    );

    expr_user_id := CASE WHEN has_user_id THEN 'NULLIF(b.user_id, '''')' ELSE 'NULL' END;
    expr_name := CASE
      WHEN has_name AND has_real_name AND has_artist_name THEN 'COALESCE(NULLIF(b.name, ''''), NULLIF(b.real_name, ''''), NULLIF(b.artist_name, ''''), '''')'
      WHEN has_real_name AND has_artist_name THEN 'COALESCE(NULLIF(b.real_name, ''''), NULLIF(b.artist_name, ''''), '''')'
      WHEN has_name THEN 'COALESCE(b.name, '''')'
      WHEN has_artist_name THEN 'COALESCE(b.artist_name, '''')'
      ELSE ''''''
    END;
    expr_nickname := CASE
      WHEN has_nickname AND has_artist_name THEN 'COALESCE(NULLIF(b.nickname, ''''), NULLIF(b.artist_name, ''''), '''')'
      WHEN has_artist_name AND has_real_name THEN 'COALESCE(NULLIF(b.artist_name, ''''), NULLIF(b.real_name, ''''), '''')'
      WHEN has_nickname THEN 'COALESCE(b.nickname, '''')'
      WHEN has_artist_name THEN 'COALESCE(b.artist_name, '''')'
      ELSE ''''''
    END;
    expr_email := CASE
      WHEN has_email AND has_contact_email THEN 'COALESCE(NULLIF(b.email, ''''), NULLIF(b.contact_email, ''''), '''')'
      WHEN has_contact_email THEN 'COALESCE(b.contact_email, '''')'
      WHEN has_email THEN 'COALESCE(b.email, '''')'
      ELSE ''''''
    END;
    expr_artist_field := CASE
      WHEN has_artist_field AND has_preferred_building THEN 'COALESCE(NULLIF(b.artist_field, ''''), NULLIF(b.preferred_building, ''''), '''')'
      WHEN has_artist_field THEN 'COALESCE(b.artist_field, '''')'
      WHEN has_preferred_building THEN 'COALESCE(b.preferred_building, '''')'
      ELSE ''''''
    END;
    expr_homepage := CASE
      WHEN has_homepage AND has_portfolio_url THEN 'COALESCE(NULLIF(b.homepage, ''''), NULLIF(b.portfolio_url, ''''), '''')'
      WHEN has_homepage THEN 'COALESCE(b.homepage, '''')'
      WHEN has_portfolio_url THEN 'COALESCE(b.portfolio_url, '''')'
      ELSE ''''''
    END;

    EXECUTE format(
      $ins$
      INSERT INTO public.artist_applications (
        id, user_id, name, nickname, email, phone,
        artist_field, instagram, youtube, homepage,
        attachment_name, attachment_size, created_at, updated_at, status
      )
      SELECT
        COALESCE(b.id, gen_random_uuid()),
        %s, %s, %s, %s, %s, %s, %s, %s, %s, %s, %s, %s, %s, %s
      FROM public.artist_applications_legacy_backup b
      $ins$,
      expr_user_id,
      expr_name,
      expr_nickname,
      expr_email,
      CASE WHEN has_phone THEN 'COALESCE(b.phone, '''')' ELSE '''''' END,
      expr_artist_field,
      CASE WHEN has_instagram THEN 'COALESCE(b.instagram, '''')' ELSE '''''' END,
      CASE WHEN has_youtube THEN 'COALESCE(b.youtube, '''')' ELSE '''''' END,
      expr_homepage,
      CASE WHEN has_attachment_name THEN 'COALESCE(b.attachment_name, '''')' ELSE '''''' END,
      CASE WHEN has_attachment_size THEN 'COALESCE(b.attachment_size, '''')' ELSE '''''' END,
      CASE WHEN has_created_at THEN 'COALESCE(b.created_at, now())' ELSE 'now()' END,
      CASE WHEN has_updated_at THEN 'COALESCE(b.updated_at, now())' WHEN has_created_at THEN 'COALESCE(b.created_at, now())' ELSE 'now()' END,
      CASE WHEN has_status THEN 'CASE WHEN b.status IN (''pending'',''approved'',''rejected'') THEN b.status ELSE ''pending'' END' ELSE '''pending''' END
    );

    DROP TABLE public.artist_applications_legacy_backup;
  END IF;
END $$;

ALTER TABLE public.artist_applications DROP COLUMN IF EXISTS coins;
ALTER TABLE public.artist_applications DROP COLUMN IF EXISTS diamonds;
ALTER TABLE public.artist_applications DROP COLUMN IF EXISTS character_custom;
ALTER TABLE public.artist_applications DROP COLUMN IF EXISTS bio;
ALTER TABLE public.artist_applications DROP COLUMN IF EXISTS statement;
ALTER TABLE public.artist_applications DROP COLUMN IF EXISTS theme_color;
ALTER TABLE public.artist_applications DROP COLUMN IF EXISTS building_type;
ALTER TABLE public.artist_applications DROP COLUMN IF EXISTS building_name;
ALTER TABLE public.artist_applications DROP COLUMN IF EXISTS hide_from_world_map;
ALTER TABLE public.artist_applications DROP COLUMN IF EXISTS pos_x;
ALTER TABLE public.artist_applications DROP COLUMN IF EXISTS pos_y;
ALTER TABLE public.artist_applications DROP COLUMN IF EXISTS visitor_count;

DO $$
BEGIN
  IF EXISTS (
    SELECT 1 FROM pg_constraint
    WHERE conrelid = 'public.artist_applications'::regclass AND conname = 'artist_applications_pkey1'
  ) AND NOT EXISTS (
    SELECT 1 FROM pg_constraint
    WHERE conrelid = 'public.artist_applications'::regclass AND conname = 'artist_applications_pkey'
  ) THEN
    ALTER TABLE public.artist_applications RENAME CONSTRAINT artist_applications_pkey1 TO artist_applications_pkey;
  ELSIF EXISTS (
    SELECT 1 FROM pg_indexes
    WHERE schemaname = 'public' AND tablename = 'artist_applications' AND indexname = 'artist_applications_pkey1'
  ) AND NOT EXISTS (
    SELECT 1 FROM pg_indexes
    WHERE schemaname = 'public' AND tablename = 'artist_applications' AND indexname = 'artist_applications_pkey'
  ) THEN
    ALTER INDEX public.artist_applications_pkey1 RENAME TO artist_applications_pkey;
  END IF;
END $$;

CREATE INDEX IF NOT EXISTS idx_artist_applications_status_created
  ON public.artist_applications(status, created_at DESC);
CREATE INDEX IF NOT EXISTS idx_artist_applications_user_id
  ON public.artist_applications(user_id)
  WHERE user_id IS NOT NULL AND user_id <> '';

-- profiles.cube_id 가 아직 TEXT인 경우 UUID로 변환 (artists.id 와 타입 통일)
DO $$
BEGIN
  IF EXISTS (
    SELECT 1 FROM information_schema.columns
    WHERE table_schema = 'public' AND table_name = 'profiles' AND column_name = 'cube_id' AND data_type <> 'uuid'
  ) THEN
    UPDATE public.profiles
    SET cube_id = public.artpop_legacy_id_to_uuid(cube_id)::text
    WHERE cube_id IS NOT NULL AND btrim(cube_id) <> ''
      AND cube_id !~* '^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$';
    ALTER TABLE public.profiles
      ALTER COLUMN cube_id TYPE UUID
      USING NULLIF(btrim(cube_id::text), '')::uuid;
  END IF;
END $$;

CREATE INDEX IF NOT EXISTS idx_profiles_cube_id
  ON public.profiles(cube_id)
  WHERE cube_id IS NOT NULL;

-- 기존에 artists 시트에 중복 저장되어 있던 일반 유저 큐브 정보를 profiles로 이관 후 artists에서 제거
UPDATE public.profiles p
SET
  building_name = COALESCE(NULLIF(p.building_name, ''), a.building_name),
  bio = COALESCE(NULLIF(p.bio, ''), a.bio),
  statement = COALESCE(NULLIF(p.statement, ''), a.statement),
  updated_at = now()
FROM public.artists a
WHERE p.cube_id IS NOT NULL
  AND a.id = p.cube_id
  AND (a.user_id IS NULL OR btrim(a.user_id) = '')
  AND a.building_type NOT IN ('cafe', 'plaza_city');

DELETE FROM public.artists a
WHERE a.building_type NOT IN ('cafe', 'plaza_city')
  AND (
    ((a.user_id IS NULL OR btrim(a.user_id) = '') AND (
      EXISTS (SELECT 1 FROM public.profiles p WHERE p.cube_id = a.id)
      OR (a.hide_from_world_map = false AND (a.building_name LIKE '%큐브%' OR a.building_name LIKE '%취향의 방%'))
    ))
    OR (a.user_id IS NOT NULL AND btrim(a.user_id) <> '' AND EXISTS (
      SELECT 1 FROM public.profiles p WHERE lower(btrim(p.user_id)) = lower(btrim(a.user_id))
    ))
  );

-- 5-B. 보안 로그인/인증 전용 RPC 함수 (SECURITY DEFINER · 브라우저의 account_auth 직접 접근 차단)
CREATE OR REPLACE FUNCTION public.artpop_verify_login(p_username TEXT, p_password_hash TEXT)
RETURNS TABLE(ok BOOLEAN, account_type TEXT)
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public, extensions
AS $$
DECLARE
  found_type TEXT;
BEGIN
  IF p_username IS NULL OR btrim(p_username) = '' OR p_password_hash IS NULL OR btrim(p_password_hash) = '' THEN
    RETURN QUERY SELECT false, NULL::TEXT;
    RETURN;
  END IF;
  SELECT a.account_type INTO found_type
  FROM public.account_auth a
  WHERE a.username = p_username AND a.password_hash = p_password_hash
  LIMIT 1;
  IF found_type IS NOT NULL THEN
    RETURN QUERY SELECT true, found_type;
  ELSE
    RETURN QUERY SELECT false, NULL::TEXT;
  END IF;
END;
$$;

CREATE OR REPLACE FUNCTION public.artpop_register_auth(
  p_username TEXT,
  p_password_hash TEXT,
  p_account_type TEXT DEFAULT 'user'
)
RETURNS BOOLEAN
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public, extensions
AS $$
DECLARE
  clean_type TEXT;
  inserted_count INTEGER;
BEGIN
  IF p_username IS NULL OR btrim(p_username) = '' OR p_password_hash IS NULL OR btrim(p_password_hash) = '' THEN
    RETURN false;
  END IF;
  clean_type := CASE WHEN p_account_type = 'artist' THEN 'artist' ELSE 'user' END;
  INSERT INTO public.account_auth (username, password_hash, account_type, updated_at)
  VALUES (btrim(p_username), p_password_hash, clean_type, now())
  ON CONFLICT (username) DO NOTHING;
  GET DIAGNOSTICS inserted_count = ROW_COUNT;
  RETURN inserted_count > 0;
END;
$$;

CREATE OR REPLACE FUNCTION public.artpop_change_password(
  p_username TEXT,
  p_current_hash TEXT,
  p_new_hash TEXT
)
RETURNS BOOLEAN
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public, extensions
AS $$
DECLARE
  updated_count INTEGER;
BEGIN
  IF p_username IS NULL OR btrim(p_username) = '' OR p_current_hash IS NULL OR p_new_hash IS NULL OR btrim(p_new_hash) = '' THEN
    RETURN false;
  END IF;
  UPDATE public.account_auth
  SET password_hash = p_new_hash, updated_at = now()
  WHERE username = p_username AND password_hash = p_current_hash;
  GET DIAGNOSTICS updated_count = ROW_COUNT;
  RETURN updated_count > 0;
END;
$$;

-- 비밀번호 찾기(재설정): 아이디·이름·핸드폰번호 본인 확인 후 account_auth 비밀번호 해시 갱신
CREATE OR REPLACE FUNCTION public.artpop_reset_password(
  p_username TEXT,
  p_name TEXT,
  p_phone TEXT,
  p_new_hash TEXT
)
RETURNS BOOLEAN
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public, extensions
AS $$
DECLARE
  norm_uid TEXT;
  norm_name TEXT;
  norm_phone TEXT;
  matched_type TEXT;
  exact_uid TEXT;
BEGIN
  norm_uid := lower(btrim(COALESCE(p_username, '')));
  norm_name := lower(btrim(COALESCE(p_name, '')));
  norm_phone := regexp_replace(COALESCE(p_phone, ''), '[^0-9]', '', 'g');

  IF norm_uid = '' OR norm_name = '' OR norm_phone = '' OR p_new_hash IS NULL OR btrim(p_new_hash) = '' THEN
    RETURN false;
  END IF;

  SELECT p.user_id, 'user'::TEXT INTO exact_uid, matched_type
  FROM public.profiles p
  WHERE lower(btrim(p.user_id)) = norm_uid
    AND lower(btrim(p.name)) = norm_name
    AND regexp_replace(COALESCE(p.phone, ''), '[^0-9]', '', 'g') = norm_phone
  LIMIT 1;

  IF exact_uid IS NULL THEN
    SELECT a.user_id, 'artist'::TEXT INTO exact_uid, matched_type
    FROM public.artists a
    WHERE a.user_id IS NOT NULL
      AND lower(btrim(a.user_id)) = norm_uid
      AND lower(btrim(a.name)) = norm_name
      AND regexp_replace(COALESCE(a.phone, ''), '[^0-9]', '', 'g') = norm_phone
    LIMIT 1;
  END IF;

  IF exact_uid IS NULL THEN
    RETURN false;
  END IF;

  INSERT INTO public.account_auth (username, password_hash, account_type, updated_at)
  VALUES (exact_uid, p_new_hash, matched_type, now())
  ON CONFLICT (username) DO UPDATE SET
    password_hash = EXCLUDED.password_hash,
    updated_at = now();

  RETURN true;
END;
$$;

CREATE OR REPLACE FUNCTION public.artpop_delete_auth(
  p_username TEXT,
  p_password_hash TEXT
)
RETURNS BOOLEAN
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public, extensions
AS $$
DECLARE
  deleted_count INTEGER;
BEGIN
  IF p_username IS NULL OR btrim(p_username) = '' OR p_password_hash IS NULL OR btrim(p_password_hash) = '' THEN
    RETURN false;
  END IF;
  DELETE FROM public.account_auth
  WHERE username = p_username AND password_hash = p_password_hash;
  GET DIAGNOSTICS deleted_count = ROW_COUNT;
  RETURN deleted_count > 0;
END;
$$;

-- 보안·최적화 중복검사 RPC (전체 회원 테이블 다운로드 없이 인덱스 스캔으로 아이디/닉네임/핸드폰 중복 여부만 반환)
CREATE OR REPLACE FUNCTION public.artpop_check_member_duplicates(
  p_user_id TEXT DEFAULT NULL,
  p_nickname TEXT DEFAULT NULL,
  p_phone TEXT DEFAULT NULL,
  p_is_artist BOOLEAN DEFAULT false,
  p_exclude_user_id TEXT DEFAULT NULL,
  p_exclude_artist_id UUID DEFAULT NULL
)
RETURNS TABLE(dup_field TEXT, message TEXT)
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public, extensions
AS $$
DECLARE
  norm_uid TEXT;
  norm_nick TEXT;
  norm_phone TEXT;
  norm_excl_uid TEXT;
  own_cube_id UUID;
BEGIN
  norm_uid := lower(btrim(COALESCE(p_user_id, '')));
  norm_nick := lower(btrim(COALESCE(p_nickname, '')));
  norm_phone := regexp_replace(COALESCE(p_phone, ''), '[^0-9]', '', 'g');
  norm_excl_uid := lower(btrim(COALESCE(p_exclude_user_id, '')));
  own_cube_id := p_exclude_artist_id;

  IF own_cube_id IS NULL AND norm_excl_uid <> '' THEN
    SELECT p.cube_id INTO own_cube_id
    FROM public.profiles p
    WHERE btrim(p.user_id) <> '' AND lower(btrim(p.user_id)) = norm_excl_uid
    LIMIT 1;
  END IF;

  -- 1) 가입 아이디(user_id): 일반 유저(profiles) + 작가(artists) 전체 통합 중복 검사
  IF norm_uid <> '' THEN
    IF EXISTS (
      SELECT 1 FROM public.profiles p
      WHERE btrim(p.user_id) <> ''
        AND lower(btrim(p.user_id)) = norm_uid
        AND (norm_excl_uid = '' OR lower(btrim(p.user_id)) <> norm_excl_uid)
    ) OR EXISTS (
      SELECT 1 FROM public.artists a
      WHERE a.user_id IS NOT NULL AND btrim(a.user_id) <> ''
        AND lower(btrim(a.user_id)) = norm_uid
        AND (norm_excl_uid = '' OR lower(btrim(a.user_id)) <> norm_excl_uid)
        AND (p_exclude_artist_id IS NULL OR a.id IS DISTINCT FROM p_exclude_artist_id)
    ) THEN
      RETURN QUERY SELECT 'user_id'::TEXT, '이미 사용 중인 아이디입니다. 다른 아이디를 입력해주세요.'::TEXT;
      RETURN;
    END IF;
  END IF;

  -- 2) 활동 닉네임(nickname): 일반 유저(profiles) + 작가(artists) 전체 통합 중복 검사 (카페/광장 및 본인 큐브 제외)
  IF norm_nick <> '' THEN
    IF EXISTS (
      SELECT 1 FROM public.profiles p
      WHERE btrim(p.nickname) <> ''
        AND lower(btrim(p.nickname)) = norm_nick
        AND (norm_excl_uid = '' OR lower(btrim(p.user_id)) <> norm_excl_uid)
        AND (own_cube_id IS NULL OR p.cube_id IS DISTINCT FROM own_cube_id)
    ) OR EXISTS (
      SELECT 1 FROM public.artists a
      WHERE btrim(a.nickname) <> ''
        AND a.building_type NOT IN ('cafe', 'plaza_city')
        AND lower(btrim(a.nickname)) = norm_nick
        AND (norm_excl_uid = '' OR a.user_id IS NULL OR lower(btrim(a.user_id)) <> norm_excl_uid)
        AND (own_cube_id IS NULL OR a.id IS DISTINCT FROM own_cube_id)
    ) THEN
      RETURN QUERY SELECT 'nickname'::TEXT, '이미 사용 중인 활동 닉네임입니다. 다른 활동 닉네임을 입력해주세요.'::TEXT;
      RETURN;
    END IF;
  END IF;

  -- 3) 핸드폰 번호(phone): 일반 유저는 profiles 내에서만, 작가는 artists 내에서만 중복 검사
  IF norm_phone <> '' THEN
    IF COALESCE(p_is_artist, false) THEN
      IF EXISTS (
        SELECT 1 FROM public.artists a
        WHERE a.building_type NOT IN ('cafe', 'plaza_city')
          AND regexp_replace(a.phone, '[^0-9]', '', 'g') <> ''
          AND regexp_replace(a.phone, '[^0-9]', '', 'g') = norm_phone
          AND (norm_excl_uid = '' OR a.user_id IS NULL OR lower(btrim(a.user_id)) <> norm_excl_uid)
          AND (p_exclude_artist_id IS NULL OR a.id IS DISTINCT FROM p_exclude_artist_id)
      ) THEN
        RETURN QUERY SELECT 'phone_artist'::TEXT, '이미 작가 회원으로 가입된 핸드폰번호입니다.'::TEXT;
        RETURN;
      END IF;
    ELSE
      IF EXISTS (
        SELECT 1 FROM public.profiles p
        WHERE regexp_replace(p.phone, '[^0-9]', '', 'g') <> ''
          AND regexp_replace(p.phone, '[^0-9]', '', 'g') = norm_phone
          AND (norm_excl_uid = '' OR lower(btrim(p.user_id)) <> norm_excl_uid)
      ) THEN
        RETURN QUERY SELECT 'phone_user'::TEXT, '이미 일반 회원으로 가입된 핸드폰번호입니다.'::TEXT;
        RETURN;
      END IF;
    END IF;
  END IF;

  RETURN QUERY SELECT 'ok'::TEXT, ''::TEXT;
END;
$$;

-- 5-C. 아이디(전체 통합) · 활동 닉네임(전체 통합) · 핸드폰번호(일반 유저 내 / 작가 내 각각) 중복 방지 트리거
CREATE INDEX IF NOT EXISTS idx_profiles_user_id_norm
  ON public.profiles (lower(btrim(user_id)))
  WHERE btrim(user_id) <> '';
CREATE INDEX IF NOT EXISTS idx_artists_user_id_norm
  ON public.artists (lower(btrim(user_id)))
  WHERE user_id IS NOT NULL AND btrim(user_id) <> '';
CREATE INDEX IF NOT EXISTS idx_profiles_nickname_norm
  ON public.profiles (lower(btrim(nickname)))
  WHERE btrim(nickname) <> '';
CREATE INDEX IF NOT EXISTS idx_artists_nickname_norm
  ON public.artists (lower(btrim(nickname)))
  WHERE btrim(nickname) <> '' AND building_type NOT IN ('cafe', 'plaza_city');
CREATE INDEX IF NOT EXISTS idx_profiles_phone_digits
  ON public.profiles (regexp_replace(phone, '[^0-9]', '', 'g'))
  WHERE regexp_replace(phone, '[^0-9]', '', 'g') <> '';
CREATE INDEX IF NOT EXISTS idx_artists_phone_digits
  ON public.artists (regexp_replace(phone, '[^0-9]', '', 'g'))
  WHERE regexp_replace(phone, '[^0-9]', '', 'g') <> '' AND building_type NOT IN ('cafe', 'plaza_city');

DROP TRIGGER IF EXISTS trg_profiles_unique_nickname ON public.profiles;
DROP TRIGGER IF EXISTS trg_artists_unique_nickname ON public.artists;
DROP FUNCTION IF EXISTS public.artpop_enforce_unique_nickname();

CREATE OR REPLACE FUNCTION public.artpop_enforce_member_uniqueness()
RETURNS TRIGGER
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public, extensions
AS $$
DECLARE
  row_json JSONB;
  old_json JSONB;
  row_id UUID;
  row_cube_id UUID;
  row_building_type TEXT;
  row_hide_map BOOLEAN;
  norm_uid TEXT;
  old_uid TEXT;
  norm_nick TEXT;
  old_nick TEXT;
  norm_phone TEXT;
  old_phone TEXT;
BEGIN
  -- profiles / artists 간 컬럼 차이(building_type, hide_from_world_map, cube_id)로 인한
  -- PostgreSQL "record new has no field" 오류를 원천 차단하기 위해 JSONB로 안전 추출
  row_json := to_jsonb(NEW);
  row_id := NULLIF(COALESCE(row_json->>'id', ''), '')::uuid;
  row_cube_id := NULLIF(COALESCE(row_json->>'cube_id', ''), '')::uuid;
  row_building_type := COALESCE(row_json->>'building_type', '');
  row_hide_map := COALESCE((row_json->>'hide_from_world_map')::boolean, false);

  norm_uid := lower(btrim(COALESCE(row_json->>'user_id', '')));
  norm_nick := lower(btrim(COALESCE(row_json->>'nickname', '')));
  norm_phone := regexp_replace(COALESCE(row_json->>'phone', ''), '[^0-9]', '', 'g');

  IF TG_OP = 'UPDATE' THEN
    old_json := to_jsonb(OLD);
    old_uid := lower(btrim(COALESCE(old_json->>'user_id', '')));
    old_nick := lower(btrim(COALESCE(old_json->>'nickname', '')));
    old_phone := regexp_replace(COALESCE(old_json->>'phone', ''), '[^0-9]', '', 'g');
  ELSE
    old_uid := '';
    old_nick := '';
    old_phone := '';
  END IF;

  -- 카페/광장 시설은 작가 회원 중복 검사 대상에서 제외하되, 일반 유저(profiles)가 artists 시트에 중복 저장되는 것은 원천 차단
  IF TG_TABLE_NAME = 'artists' THEN
    IF row_building_type IN ('cafe', 'plaza_city') THEN
      RETURN NEW;
    END IF;
    IF EXISTS (
      SELECT 1 FROM public.profiles p
      WHERE (row_id IS NOT NULL AND p.cube_id = row_id)
         OR (norm_uid <> '' AND btrim(p.user_id) <> '' AND lower(btrim(p.user_id)) = norm_uid)
    ) THEN
      RAISE EXCEPTION '일반 유저 정보는 profiles 테이블에만 저장할 수 있습니다.' USING ERRCODE = '23514';
    END IF;
    IF norm_uid = '' AND row_hide_map = false THEN
      RETURN NEW;
    END IF;
  END IF;

  -- 1) 가입 아이디(user_id): 일반 유저(profiles) + 작가(artists) 전체 중복 불가
  IF norm_uid <> '' AND (TG_OP = 'INSERT' OR norm_uid <> old_uid) THEN
    IF TG_TABLE_NAME = 'profiles' THEN
      IF EXISTS (
        SELECT 1 FROM public.profiles p
        WHERE btrim(p.user_id) <> '' AND lower(btrim(p.user_id)) = norm_uid AND p.id IS DISTINCT FROM row_id
      ) OR EXISTS (
        SELECT 1 FROM public.artists a
        WHERE a.user_id IS NOT NULL AND btrim(a.user_id) <> '' AND lower(btrim(a.user_id)) = norm_uid
      ) THEN
        RAISE EXCEPTION '이미 사용 중인 아이디입니다. 다른 아이디를 입력해주세요.' USING ERRCODE = '23505';
      END IF;
    ELSIF TG_TABLE_NAME = 'artists' THEN
      IF EXISTS (
        SELECT 1 FROM public.artists a
        WHERE a.user_id IS NOT NULL AND btrim(a.user_id) <> '' AND lower(btrim(a.user_id)) = norm_uid AND a.id IS DISTINCT FROM row_id
      ) OR EXISTS (
        SELECT 1 FROM public.profiles p
        WHERE btrim(p.user_id) <> '' AND lower(btrim(p.user_id)) = norm_uid
      ) THEN
        RAISE EXCEPTION '이미 사용 중인 아이디입니다. 다른 아이디를 입력해주세요.' USING ERRCODE = '23505';
      END IF;
    END IF;
  END IF;

  -- 2) 활동 닉네임(nickname): 일반 유저(profiles) + 작가(artists) 전체 중복 불가 (일반 유저 본인 개인 큐브 행 제외)
  IF norm_nick <> '' AND (TG_OP = 'INSERT' OR norm_nick <> old_nick) THEN
    IF TG_TABLE_NAME = 'profiles' THEN
      IF EXISTS (
        SELECT 1 FROM public.profiles p
        WHERE btrim(p.nickname) <> '' AND lower(btrim(p.nickname)) = norm_nick AND p.id IS DISTINCT FROM row_id
      ) OR EXISTS (
        SELECT 1 FROM public.artists a
        WHERE btrim(a.nickname) <> ''
          AND a.building_type NOT IN ('cafe', 'plaza_city')
          AND a.id IS DISTINCT FROM row_cube_id
          AND lower(btrim(a.nickname)) = norm_nick
      ) THEN
        RAISE EXCEPTION '이미 사용 중인 활동 닉네임입니다. 다른 활동 닉네임을 입력해주세요.' USING ERRCODE = '23505';
      END IF;
    ELSIF TG_TABLE_NAME = 'artists' THEN
      IF EXISTS (
        SELECT 1 FROM public.artists a
        WHERE btrim(a.nickname) <> ''
          AND a.building_type NOT IN ('cafe', 'plaza_city')
          AND lower(btrim(a.nickname)) = norm_nick
          AND a.id IS DISTINCT FROM row_id
      ) OR EXISTS (
        SELECT 1 FROM public.profiles p
        WHERE btrim(p.nickname) <> ''
          AND lower(btrim(p.nickname)) = norm_nick
          AND p.cube_id IS DISTINCT FROM row_id
      ) THEN
        RAISE EXCEPTION '이미 사용 중인 활동 닉네임입니다. 다른 활동 닉네임을 입력해주세요.' USING ERRCODE = '23505';
      END IF;
    END IF;
  END IF;

  -- 3) 핸드폰 번호(phone): 일반 유저는 profiles 내에서만, 작가는 artists 내에서만 중복 불가
  IF norm_phone <> '' AND (TG_OP = 'INSERT' OR norm_phone <> old_phone) THEN
    IF TG_TABLE_NAME = 'profiles' THEN
      IF EXISTS (
        SELECT 1 FROM public.profiles p
        WHERE regexp_replace(p.phone, '[^0-9]', '', 'g') <> ''
          AND regexp_replace(p.phone, '[^0-9]', '', 'g') = norm_phone
          AND p.id IS DISTINCT FROM row_id
      ) THEN
        RAISE EXCEPTION '이미 일반 회원으로 가입된 핸드폰번호입니다.' USING ERRCODE = '23505';
      END IF;
    ELSIF TG_TABLE_NAME = 'artists' THEN
      IF EXISTS (
        SELECT 1 FROM public.artists a
        WHERE a.building_type NOT IN ('cafe', 'plaza_city')
          AND regexp_replace(a.phone, '[^0-9]', '', 'g') <> ''
          AND regexp_replace(a.phone, '[^0-9]', '', 'g') = norm_phone
          AND a.id IS DISTINCT FROM row_id
      ) THEN
        RAISE EXCEPTION '이미 작가 회원으로 가입된 핸드폰번호입니다.' USING ERRCODE = '23505';
      END IF;
    END IF;
  END IF;

  RETURN NEW;
END;
$$;

DROP TRIGGER IF EXISTS trg_profiles_member_uniqueness ON public.profiles;
CREATE TRIGGER trg_profiles_member_uniqueness
  BEFORE INSERT OR UPDATE OF user_id, nickname, phone ON public.profiles
  FOR EACH ROW
  EXECUTE FUNCTION public.artpop_enforce_member_uniqueness();

DROP TRIGGER IF EXISTS trg_artists_member_uniqueness ON public.artists;
CREATE TRIGGER trg_artists_member_uniqueness
  BEFORE INSERT OR UPDATE OF user_id, nickname, phone ON public.artists
  FOR EACH ROW
  EXECUTE FUNCTION public.artpop_enforce_member_uniqueness();

-- 4-B. 팔로우 / 친구목록 테이블 (일반 유저·작가 간 팔로우/팔로워 실시간 동기화)
CREATE TABLE IF NOT EXISTS public.follows (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  follower_user_id TEXT NOT NULL,
  follower_space_id TEXT NOT NULL DEFAULT '',
  follower_nickname TEXT NOT NULL DEFAULT '',
  follower_building_name TEXT NOT NULL DEFAULT '',
  follower_is_user_room BOOLEAN NOT NULL DEFAULT true,
  target_id TEXT NOT NULL,
  target_user_id TEXT NOT NULL DEFAULT '',
  target_nickname TEXT NOT NULL DEFAULT '',
  target_building_name TEXT NOT NULL DEFAULT '',
  target_is_user_room BOOLEAN NOT NULL DEFAULT false,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  CONSTRAINT follows_unique_pair UNIQUE (follower_user_id, target_id)
);

CREATE INDEX IF NOT EXISTS idx_follows_follower_user_id
  ON public.follows (follower_user_id, created_at DESC);
CREATE INDEX IF NOT EXISTS idx_follows_target_id
  ON public.follows (target_id, created_at DESC);
CREATE INDEX IF NOT EXISTS idx_follows_target_user_id
  ON public.follows (target_user_id, created_at DESC)
  WHERE target_user_id <> '';

-- 6. Data API 권한 명시적 부여 (보안 강화: account_auth 직접 접근 차단, artist_applications는 INSERT 전용)
GRANT USAGE ON SCHEMA public TO anon, authenticated;
GRANT SELECT, INSERT, UPDATE, DELETE ON public.profiles, public.artists, public.artworks, public.sponsorships, public.follows TO anon, authenticated;
REVOKE ALL ON public.account_auth FROM anon, authenticated;
REVOKE ALL ON public.artist_applications FROM anon, authenticated;
GRANT INSERT ON public.artist_applications TO anon, authenticated;
GRANT EXECUTE ON FUNCTION public.artpop_verify_login(TEXT, TEXT) TO anon, authenticated;
GRANT EXECUTE ON FUNCTION public.artpop_register_auth(TEXT, TEXT, TEXT) TO anon, authenticated;
GRANT EXECUTE ON FUNCTION public.artpop_change_password(TEXT, TEXT, TEXT) TO anon, authenticated;
GRANT EXECUTE ON FUNCTION public.artpop_reset_password(TEXT, TEXT, TEXT, TEXT) TO anon, authenticated;
GRANT EXECUTE ON FUNCTION public.artpop_delete_auth(TEXT, TEXT) TO anon, authenticated;
GRANT EXECUTE ON FUNCTION public.artpop_check_member_duplicates(TEXT, TEXT, TEXT, BOOLEAN, TEXT, UUID) TO anon, authenticated;

-- 7. Row Level Security (RLS) 활성화 및 정책 설정
ALTER TABLE public.profiles ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.account_auth ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.artists ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.artworks ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.sponsorships ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.follows ENABLE ROW LEVEL SECURITY;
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

-- account_auth 정책 (보안: 공개 정책 전부 삭제 -> 브라우저 직접 접근 차단, RPC로만 인증)
DROP POLICY IF EXISTS "Allow public read on account_auth" ON public.account_auth;
DROP POLICY IF EXISTS "Allow public insert on account_auth" ON public.account_auth;
DROP POLICY IF EXISTS "Allow public update on account_auth" ON public.account_auth;
DROP POLICY IF EXISTS "Allow public delete on account_auth" ON public.account_auth;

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

-- follows 정책
DROP POLICY IF EXISTS "Allow public read on follows" ON public.follows;
DROP POLICY IF EXISTS "Allow public insert on follows" ON public.follows;
DROP POLICY IF EXISTS "Allow public update on follows" ON public.follows;
DROP POLICY IF EXISTS "Allow public delete on follows" ON public.follows;
CREATE POLICY "Allow public read on follows" ON public.follows FOR SELECT TO anon, authenticated USING (true);
CREATE POLICY "Allow public insert on follows" ON public.follows FOR INSERT TO anon, authenticated WITH CHECK (true);
CREATE POLICY "Allow public update on follows" ON public.follows FOR UPDATE TO anon, authenticated USING (true) WITH CHECK (true);
CREATE POLICY "Allow public delete on follows" ON public.follows FOR DELETE TO anon, authenticated USING (true);

-- artist_applications 정책 (보안: 신청 INSERT 전용 · 조회/수정/삭제는 관리자 대시보드에서만 가능)
DROP POLICY IF EXISTS "Allow public read on artist_applications" ON public.artist_applications;
DROP POLICY IF EXISTS "Allow public insert on artist_applications" ON public.artist_applications;
DROP POLICY IF EXISTS "Allow public update on artist_applications" ON public.artist_applications;
DROP POLICY IF EXISTS "Allow public delete on artist_applications" ON public.artist_applications;
CREATE POLICY "Allow public insert on artist_applications" ON public.artist_applications FOR INSERT TO anon, authenticated WITH CHECK (status = 'pending');

-- 7-B. Supabase Storage 버킷 ('artworks') 및 객체 RLS 정책 (작품 WebP 이미지 업로드·교체·삭제)
INSERT INTO storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
VALUES ('artworks', 'artworks', true, 2097152, ARRAY['image/webp'])
ON CONFLICT (id) DO UPDATE SET
  public = true,
  file_size_limit = 2097152,
  allowed_mime_types = ARRAY['image/webp'];

DROP POLICY IF EXISTS "Allow public read on artworks bucket" ON storage.objects;
DROP POLICY IF EXISTS "Allow public insert on artworks bucket" ON storage.objects;
DROP POLICY IF EXISTS "Allow public update on artworks bucket" ON storage.objects;
DROP POLICY IF EXISTS "Allow public delete on artworks bucket" ON storage.objects;

CREATE POLICY "Allow public read on artworks bucket"
  ON storage.objects FOR SELECT TO anon, authenticated
  USING (bucket_id = 'artworks');
CREATE POLICY "Allow public insert on artworks bucket"
  ON storage.objects FOR INSERT TO anon, authenticated
  WITH CHECK (bucket_id = 'artworks');
CREATE POLICY "Allow public update on artworks bucket"
  ON storage.objects FOR UPDATE TO anon, authenticated
  USING (bucket_id = 'artworks')
  WITH CHECK (bucket_id = 'artworks');
CREATE POLICY "Allow public delete on artworks bucket"
  ON storage.objects FOR DELETE TO anon, authenticated
  USING (bucket_id = 'artworks');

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
  IF NOT EXISTS (
    SELECT 1 FROM pg_publication_tables WHERE pubname = 'supabase_realtime' AND schemaname = 'public' AND tablename = 'follows'
  ) THEN
    ALTER PUBLICATION supabase_realtime ADD TABLE public.follows;
  END IF;
END $$;

-- DELETE 실시간 이벤트에서도 user_id/artist_id/cube_id가 누락되지 않도록 REPLICA IDENTITY FULL 활성화
ALTER TABLE public.profiles REPLICA IDENTITY FULL;
ALTER TABLE public.artists REPLICA IDENTITY FULL;
ALTER TABLE public.artworks REPLICA IDENTITY FULL;
ALTER TABLE public.sponsorships REPLICA IDENTITY FULL;
ALTER TABLE public.follows REPLICA IDENTITY FULL;

-- 1회성 마이그레이션 헬퍼 함수 정리
DROP FUNCTION IF EXISTS public.artpop_legacy_id_to_uuid(TEXT);

-- PostgREST 스키마 캐시 즉시 갱신
NOTIFY pgrst, 'reload schema';

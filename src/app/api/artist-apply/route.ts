import { randomUUID } from 'crypto';
import { NextRequest, NextResponse } from 'next/server';
import nodemailer from 'nodemailer';
import { createClient } from '@supabase/supabase-js';

export const runtime = 'nodejs';

interface ArtistApplyPayload {
  // 1. 기본정보
  user_id?: string;
  real_name?: string;
  artist_name?: string;
  contact_email?: string;
  phone?: string;
  // 3. 작가 등록 정보
  artist_field?: string;
  instagram?: string;
  youtube?: string;
  homepage?: string;
  attachment_name?: string;
  attachment_size?: string;
  attachment_base64?: string;
  attachment_mime?: string;
  character_custom?: Record<string, unknown> | null;
  // 호환 필드
  portfolio_url?: string;
  bio?: string;
  preferred_building?: string;
}

const MAX_INLINE_ATTACHMENT_BYTES = 3 * 1024 * 1024; // 3MB (Vercel 4.5MB payload limit safe margin)

function sanitizeEnv(value?: string): string {
  return (value || '').trim().replace(/^\[|\]$/g, '');
}

function sanitizeHeaderText(value: string): string {
  return value.replace(/[\r\n]+/g, ' ').trim();
}

function escapeHtml(value: string): string {
  return value
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#39;');
}

function formatTextCell(value?: string, fallback = '미입력'): string {
  const trimmed = (value || '').trim();
  if (!trimmed) return `<span style="color:#9a8c7e;">${fallback}</span>`;
  return escapeHtml(trimmed);
}

function formatMultilineHtml(value?: string, fallback = '미입력'): string {
  const trimmed = (value || '').trim();
  if (!trimmed) return `<span style="color:#9a8c7e;">${fallback}</span>`;
  return escapeHtml(trimmed).replace(/\r?\n/g, '<br />');
}

function toSafeHttpUrl(raw: string, isInstagram = false): string | null {
  const trimmed = raw.trim();
  if (!trimmed) return null;
  if (/^https?:\/\//i.test(trimmed)) {
    try {
      const parsed = new URL(trimmed);
      if (parsed.protocol === 'http:' || parsed.protocol === 'https:') {
        return parsed.toString();
      }
    } catch {
      return null;
    }
  }
  if (isInstagram) {
    const handle = trimmed.replace(/^@/, '').replace(/[^a-zA-Z0-9._]/g, '');
    if (handle) return `https://www.instagram.com/${handle}/`;
  }
  if (/^[a-zA-Z0-9.-]+\.[a-zA-Z]{2,}(\/.*)?$/.test(trimmed)) {
    try {
      const parsed = new URL(`https://${trimmed}`);
      return parsed.toString();
    } catch {
      return null;
    }
  }
  return null;
}

function formatLinkCell(raw?: string, isInstagram = false): string {
  const trimmed = (raw || '').trim();
  if (!trimmed) return '<span style="color:#9a8c7e;">미입력</span>';
  const href = toSafeHttpUrl(trimmed, isInstagram);
  if (href) {
    return `<a href="${escapeHtml(href)}" target="_blank" rel="noopener noreferrer" style="color:#7c4f24;text-decoration:underline;word-break:break-all;">${escapeHtml(trimmed)}</a>`;
  }
  return `<span style="word-break:break-all;">${escapeHtml(trimmed)}</span>`;
}

function formatContactCell(raw: string): string {
  const trimmed = raw.trim();
  if (!trimmed) return '<span style="color:#9a8c7e;">미입력</span>';
  if (/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(trimmed)) {
    return `<a href="mailto:${escapeHtml(trimmed)}" style="color:#7c4f24;text-decoration:underline;">${escapeHtml(trimmed)}</a>`;
  }
  return escapeHtml(trimmed);
}

function formatKoreanTimestamp(): string {
  try {
    return new Intl.DateTimeFormat('ko-KR', {
      timeZone: 'Asia/Seoul',
      year: 'numeric',
      month: '2-digit',
      day: '2-digit',
      hour: '2-digit',
      minute: '2-digit',
      second: '2-digit',
      hour12: false,
    }).format(new Date());
  } catch {
    return new Date().toISOString();
  }
}

function buildRow(label: string, valueHtml: string): string {
  return `
    <tr>
      <th scope="row" style="width:165px;padding:11px 14px;background-color:#faf6f0;color:#5c4330;font-size:13px;font-weight:700;text-align:left;vertical-align:top;border-bottom:1px solid #eadfd0;">
        ${escapeHtml(label)}
      </th>
      <td style="padding:11px 14px;background-color:#ffffff;color:#292524;font-size:13px;line-height:1.55;vertical-align:top;border-bottom:1px solid #eadfd0;word-break:break-word;">
        ${valueHtml}
      </td>
    </tr>
  `;
}

function buildApplicationEmailHtml(params: {
  userId: string;
  realName: string;
  artistName: string;
  contactEmail: string;
  phone: string;
  artistField: string;
  instagram: string;
  youtube: string;
  homepage: string;
  attachmentLabel: string;
  attachmentIncluded: boolean;
  portfolioUrl: string;
  bio: string;
  preferredBuilding: string;
  applicationId: string | null;
}): string {
  const submittedAt = formatKoreanTimestamp();

  const basicInfoRows = [
    ...(params.userId ? [buildRow('아이디', `<code>${escapeHtml(params.userId)}</code>`)] : []),
    ...(params.realName ? [buildRow('성명 (이름)', formatTextCell(params.realName))] : []),
    buildRow('작가 활동명 (닉네임)', `<strong>${escapeHtml(params.artistName)}</strong>`),
    buildRow('이메일 주소', formatContactCell(params.contactEmail)),
    ...(params.phone ? [buildRow('핸드폰번호', formatTextCell(params.phone))] : []),
  ].join('');

  const artistRegRows = [
    buildRow('활동분야', formatTextCell(params.artistField || params.preferredBuilding)),
    buildRow('인스타 아이디', formatLinkCell(params.instagram, true)),
    buildRow('유튜브 URL', formatLinkCell(params.youtube)),
    buildRow('홈페이지', formatLinkCell(params.homepage || params.portfolioUrl)),
    buildRow(
      '작가활동 인증 첨부파일',
      params.attachmentLabel
        ? `${escapeHtml(params.attachmentLabel)}${
            params.attachmentIncluded
              ? ' <span style="color:#15803d;font-weight:700;">(메일 첨부됨)</span>'
              : ' <span style="color:#9a8c7e;">(파일명 기록됨)</span>'
          }`
        : '<span style="color:#9a8c7e;">첨부파일 없음</span>'
    ),
    ...(params.bio ? [buildRow('작가 소개', formatMultilineHtml(params.bio))] : []),
    buildRow(
      '심사 상태',
      '<span style="display:inline-block;padding:2px 8px;border-radius:999px;background-color:#fef3c7;color:#92400e;font-weight:700;font-size:12px;">pending (검토 대기)</span>'
    ),
    ...(params.applicationId
      ? [
          buildRow(
            '신청 번호 (DB)',
            `<code style="font-family:monospace;font-size:12px;color:#57534e;">${escapeHtml(params.applicationId)}</code>`
          ),
        ]
      : []),
  ].join('');

  return `
<!DOCTYPE html>
<html lang="ko">
<head>
  <meta charset="UTF-8" />
  <meta name="viewport" content="width=device-width, initial-scale=1.0" />
  <title>[아트팝] 신규 작가 입점 신청 - ${escapeHtml(params.artistName)}</title>
</head>
<body style="margin:0;padding:24px 12px;background-color:#f7f2ea;font-family:-apple-system,BlinkMacSystemFont,'Apple SD Gothic Neo','Malgun Gothic','Segoe UI',sans-serif;color:#292524;">
  <table role="presentation" cellpadding="0" cellspacing="0" width="100%" style="max-width:640px;margin:0 auto;background-color:#ffffff;border:1px solid #e3d2b9;border-radius:16px;overflow:hidden;box-shadow:0 4px 16px rgba(74,53,37,0.08);">
    <tr>
      <td style="padding:24px 28px;background-color:#7c4f24;color:#fff9e6;">
        <div style="font-size:11px;font-weight:700;letter-spacing:0.08em;text-transform:uppercase;color:#f5d8a8;margin-bottom:6px;">
          ARTPOP GALLERY ARTIST APPLICATION
        </div>
        <h1 style="margin:0;font-size:20px;font-weight:800;line-height:1.35;color:#ffffff;">
          신규 작가 입점 신청이 접수되었습니다
        </h1>
        <p style="margin:8px 0 0 0;font-size:12px;color:#f7ead6;">
          접수 일시 (KST): ${escapeHtml(submittedAt)}
        </p>
      </td>
    </tr>

    <tr>
      <td style="padding:26px 28px;">
        <div>
          <h2 style="margin:0 0 10px 0;font-size:15px;font-weight:700;color:#4a3525;border-left:4px solid #7c4f24;padding-left:10px;">
            1. 기본정보
          </h2>
          <table role="presentation" cellpadding="0" cellspacing="0" width="100%" style="border-collapse:collapse;border:1px solid #e3d2b9;border-radius:8px;overflow:hidden;">
            <tbody>
              ${basicInfoRows}
            </tbody>
          </table>
        </div>

        <div style="margin-top:24px;">
          <h2 style="margin:0 0 10px 0;font-size:15px;font-weight:700;color:#4a3525;border-left:4px solid #7c4f24;padding-left:10px;">
            3. 작가 등록 정보
          </h2>
          <table role="presentation" cellpadding="0" cellspacing="0" width="100%" style="border-collapse:collapse;border:1px solid #e3d2b9;border-radius:8px;overflow:hidden;">
            <tbody>
              ${artistRegRows}
            </tbody>
          </table>
        </div>
      </td>
    </tr>

    <tr>
      <td style="padding:16px 28px;background-color:#faf6f0;border-top:1px solid #eadfd0;text-align:center;font-size:11px;color:#8c735e;">
        본 메일은 ArtPop 온라인 갤러리 작가 등록 신청 시스템에서 자동 발송되었습니다.
      </td>
    </tr>
  </table>
</body>
</html>
  `.trim();
}

function getServerSupabaseClient() {
  const rawUrl = sanitizeEnv(process.env.NEXT_PUBLIC_SUPABASE_URL)
    .replace(/\/rest\/v1\/?$/i, '')
    .replace(/\/+$/, '');
  const rawKey = sanitizeEnv(
    process.env.SUPABASE_SERVICE_ROLE_KEY || process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY
  );
  if (!rawUrl || !rawKey) return null;
  return createClient(rawUrl, rawKey, {
    auth: { persistSession: false, autoRefreshToken: false },
  });
}

const RATE_LIMIT_WINDOW_MS = 10 * 60 * 1000;
const RATE_LIMIT_MAX_REQUESTS = 10;
const artistApplyRateMap = new Map<string, number[]>();

function checkApplyRateLimit(ip: string): boolean {
  const now = Date.now();
  if (artistApplyRateMap.size > 500) {
    artistApplyRateMap.forEach((timestamps, key) => {
      const fresh = timestamps.filter((t) => now - t < RATE_LIMIT_WINDOW_MS);
      if (fresh.length === 0) artistApplyRateMap.delete(key);
      else artistApplyRateMap.set(key, fresh);
    });
  }
  const existing = (artistApplyRateMap.get(ip) || []).filter((t) => now - t < RATE_LIMIT_WINDOW_MS);
  if (existing.length >= RATE_LIMIT_MAX_REQUESTS) {
    artistApplyRateMap.set(ip, existing);
    return false;
  }
  existing.push(now);
  artistApplyRateMap.set(ip, existing);
  return true;
}

function asTrimmedString(value: unknown, maxLen = 500): string {
  if (typeof value !== 'string') return '';
  return value.trim().slice(0, maxLen);
}

const ALLOWED_ATTACHMENT_MIME_REGEX = /^(application\/pdf|image\/(jpeg|png|webp|gif)|application\/(zip|x-zip-compressed|msword|vnd\.openxmlformats-officedocument\.wordprocessingml\.document))$/i;
const SIMPLE_EMAIL_REGEX = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;

export async function POST(request: NextRequest) {
  try {
    const clientIp =
      request.headers.get('x-forwarded-for')?.split(',')[0]?.trim() ||
      request.headers.get('x-real-ip')?.trim() ||
      'unknown';
    if (!checkApplyRateLimit(clientIp)) {
      return NextResponse.json(
        { ok: false, error: '요청이 너무 많습니다. 잠시 후 다시 시도해주세요.' },
        { status: 429 }
      );
    }

    const body = (await request.json().catch(() => null)) as ArtistApplyPayload | null;
    if (!body || typeof body !== 'object' || Array.isArray(body)) {
      return NextResponse.json(
        { ok: false, error: '잘못된 요청 형식입니다.' },
        { status: 400 }
      );
    }

    const userId = asTrimmedString(body.user_id, 100);
    const realName = asTrimmedString(body.real_name, 100);
    const artistName = asTrimmedString(body.artist_name, 100) || realName;
    const contactEmail = asTrimmedString(body.contact_email, 200);
    const phone = asTrimmedString(body.phone, 40);
    const artistField = asTrimmedString(body.artist_field, 100);
    const instagram = asTrimmedString(body.instagram, 300);
    const youtube = asTrimmedString(body.youtube, 300);
    const homepage = asTrimmedString(body.homepage, 300);
    const portfolioUrl = asTrimmedString(body.portfolio_url, 300);
    const attachmentName = asTrimmedString(body.attachment_name, 200);
    const attachmentSize = asTrimmedString(body.attachment_size, 50);
    const attachmentLabel = attachmentName
      ? attachmentSize
        ? `${attachmentName} (${attachmentSize})`
        : attachmentName
      : '';
    const rawBio = asTrimmedString(body.bio, 2000);
    const preferredBuilding = asTrimmedString(body.preferred_building, 100) || artistField;

    if (!artistName) {
      return NextResponse.json(
        { ok: false, error: '작가 활동명을 입력해주세요.' },
        { status: 400 }
      );
    }
    if (!contactEmail || !SIMPLE_EMAIL_REGEX.test(contactEmail)) {
      return NextResponse.json(
        { ok: false, error: '올바른 이메일 주소를 입력해주세요.' },
        { status: 400 }
      );
    }

    // SMTP 환경변수를 DB INSERT 이전에 먼저 검증하여 실패 시 고아 pending 행 누적 방지
    const naverEmail = sanitizeEnv(process.env.NAVER_EMAIL);
    const naverAppPassword = sanitizeEnv(process.env.NAVER_APP_PASSWORD);
    const adminEmail = sanitizeEnv(process.env.ADMIN_EMAIL);

    if (!naverEmail || !naverAppPassword || !adminEmail) {
      console.error('[artist-apply] Missing Naver SMTP environment variables.');
      return NextResponse.json(
        {
          ok: false,
          dbSaved: false,
          applicationId: null,
          error: '관리자 메일 발송 설정이 완료되지 않았습니다. 운영팀에 문의해주세요.',
        },
        { status: 500 }
      );
    }

    // 1. Supabase artist_applications 테이블 저장 (작가 신청 핵심 정보 + status)
    let dbSaved = false;
    let applicationId: string | null = null;

    const serverSupabase = getServerSupabaseClient();
    if (serverSupabase) {
      const generatedAppId = randomUUID();
      const fullInsertPayload = {
        id: generatedAppId,
        user_id: userId || null,
        name: realName || artistName,
        nickname: artistName,
        email: contactEmail,
        phone,
        artist_field: artistField,
        instagram,
        youtube,
        homepage: homepage || portfolioUrl,
        attachment_name: attachmentName,
        attachment_size: attachmentSize,
        status: 'pending',
      };
      // INSERT 전용 RLS 정책 호환: .select() 없이 클라이언트 생성 UUID로 저장
      const { error } = await serverSupabase
        .from('artist_applications')
        .insert([fullInsertPayload]);

      if (error) {
        console.error('[artist-apply] Supabase insert error:', error.message);
      } else {
        dbSaved = true;
        applicationId = generatedAppId;
      }
    } else {
      console.warn('[artist-apply] Supabase environment variables are not configured.');
    }

    // 2. 네이버 SMTP 관리자 알림 메일 발송 (Base64 디코딩 전 길이 상한 검증으로 메모리 급증 차단)
    const attachments: Array<{ filename: string; content: Buffer; contentType?: string }> = [];
    const maxBase64Chars = Math.ceil((MAX_INLINE_ATTACHMENT_BYTES * 4) / 3) + 256;
    if (attachmentName && typeof body.attachment_base64 === 'string' && body.attachment_base64.length > 0) {
      try {
        const cleanBase64 = body.attachment_base64.replace(/^data:[^;]+;base64,/, '');
        if (cleanBase64.length <= maxBase64Chars) {
          const buf = Buffer.from(cleanBase64, 'base64');
          if (buf.length > 0 && buf.length <= MAX_INLINE_ATTACHMENT_BYTES) {
            const rawMime = sanitizeHeaderText(asTrimmedString(body.attachment_mime, 120));
            const safeMime = ALLOWED_ATTACHMENT_MIME_REGEX.test(rawMime)
              ? rawMime
              : 'application/octet-stream';
            attachments.push({
              filename: sanitizeHeaderText(attachmentName),
              content: buf,
              contentType: safeMime,
            });
          }
        }
      } catch {
        // Ignore malformed optional attachment
      }
    }

    const safeArtistNameHeader = sanitizeHeaderText(artistName);
    const subject = `[아트팝] 신규 작가 입점 신청 - ${safeArtistNameHeader}`;
    const html = buildApplicationEmailHtml({
      userId,
      realName,
      artistName,
      contactEmail,
      phone,
      artistField,
      instagram,
      youtube,
      homepage,
      attachmentLabel,
      attachmentIncluded: attachments.length > 0,
      portfolioUrl,
      bio: rawBio,
      preferredBuilding,
      applicationId,
    });

    const transporter = nodemailer.createTransport({
      host: 'smtp.naver.com',
      port: 465,
      secure: true,
      auth: {
        user: naverEmail,
        pass: naverAppPassword,
      },
      connectionTimeout: 10000,
      greetingTimeout: 10000,
      socketTimeout: 15000,
    });

    const info = await transporter.sendMail({
      from: `"ArtPop 갤러리" <${naverEmail}>`,
      to: adminEmail,
      subject,
      html,
      attachments: attachments.length > 0 ? attachments : undefined,
    });

    return NextResponse.json({
      ok: true,
      dbSaved,
      applicationId,
      messageId: info.messageId,
      message: '작가 입점 신청이 접수되었습니다. 운영팀 확인 후 갤러리 위치는 로드맵에 랜덤으로 지정되어 나타납니다. (1~2일 소요)',
    });
  } catch (error) {
    console.error('[artist-apply] Failed to process artist application:', error);
    return NextResponse.json(
      { ok: false, error: '신청 처리 중 오류가 발생했습니다. 잠시 후 다시 시도해주세요.' },
      { status: 500 }
    );
  }
}

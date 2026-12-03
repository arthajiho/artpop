import { NextRequest, NextResponse } from 'next/server';
import nodemailer from 'nodemailer';
import { createClient } from '@supabase/supabase-js';

export const runtime = 'nodejs';

interface ArtistApplyPayload {
  artist_name?: string;
  contact_email?: string;
  portfolio_url?: string;
  bio?: string;
  preferred_building?: string;
}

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

function toSafeHttpUrl(raw: string): string | null {
  const trimmed = raw.trim();
  if (!trimmed) return null;
  const candidate = /^https?:\/\//i.test(trimmed)
    ? trimmed
    : /^[a-zA-Z0-9.-]+\.[a-zA-Z]{2,}(\/.*)?$/.test(trimmed)
    ? `https://${trimmed}`
    : null;
  if (!candidate) return null;
  try {
    const parsed = new URL(candidate);
    if (parsed.protocol === 'http:' || parsed.protocol === 'https:') {
      return parsed.toString();
    }
  } catch {
    return null;
  }
  return null;
}

function formatPortfolioCell(raw?: string): string {
  const trimmed = (raw || '').trim();
  if (!trimmed) return '<span style="color:#9a8c7e;">미입력</span>';
  const href = toSafeHttpUrl(trimmed);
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
  artistName: string;
  contactEmail: string;
  portfolioUrl: string;
  bio: string;
  preferredBuilding: string;
  applicationId: string | null;
}): string {
  const submittedAt = formatKoreanTimestamp();

  const rows = [
    buildRow('작가 활동명', `<strong>${escapeHtml(params.artistName)}</strong>`),
    buildRow('연락처 / 이메일', formatContactCell(params.contactEmail)),
    buildRow('포트폴리오 / SNS', formatPortfolioCell(params.portfolioUrl)),
    buildRow('희망 갤러리 건물', formatTextCell(params.preferredBuilding)),
    buildRow('작가 소개', formatMultilineHtml(params.bio)),
    buildRow('심사 상태', '<span style="display:inline-block;padding:2px 8px;border-radius:999px;background-color:#fef3c7;color:#92400e;font-weight:700;font-size:12px;">pending (검토 대기)</span>'),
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
        <h2 style="margin:0 0 10px 0;font-size:15px;font-weight:700;color:#4a3525;border-left:4px solid #7c4f24;padding-left:10px;">
          신청 작가 정보
        </h2>
        <table role="presentation" cellpadding="0" cellspacing="0" width="100%" style="border-collapse:collapse;border:1px solid #e3d2b9;border-radius:8px;overflow:hidden;">
          <tbody>
            ${rows}
          </tbody>
        </table>
      </td>
    </tr>

    <tr>
      <td style="padding:16px 28px;background-color:#faf6f0;border-top:1px solid #eadfd0;text-align:center;font-size:11px;color:#8c735e;">
        본 메일은 ArtPop 온라인 갤러리 작가 입점 신청 시스템에서 자동 발송되었습니다.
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

export async function POST(request: NextRequest) {
  try {
    const body = (await request.json().catch(() => null)) as ArtistApplyPayload | null;
    if (!body || typeof body !== 'object') {
      return NextResponse.json(
        { ok: false, error: '잘못된 요청 형식입니다.' },
        { status: 400 }
      );
    }

    const artistName = (body.artist_name || '').trim();
    const contactEmail = (body.contact_email || '').trim();
    const portfolioUrl = (body.portfolio_url || '').trim();
    const bio = (body.bio || '').trim();
    const preferredBuilding = (body.preferred_building || '').trim();

    if (!artistName) {
      return NextResponse.json(
        { ok: false, error: '작가 활동명을 입력해주세요.' },
        { status: 400 }
      );
    }
    if (!contactEmail) {
      return NextResponse.json(
        { ok: false, error: '연락처 또는 이메일을 입력해주세요.' },
        { status: 400 }
      );
    }

    // 1. Supabase artist_applications 테이블 저장
    let dbSaved = false;
    let applicationId: string | null = null;
    let dbError: string | null = null;

    const serverSupabase = getServerSupabaseClient();
    if (serverSupabase) {
      const { data, error } = await serverSupabase
        .from('artist_applications')
        .insert([
          {
            artist_name: artistName,
            contact_email: contactEmail,
            portfolio_url: portfolioUrl,
            bio,
            preferred_building: preferredBuilding,
            status: 'pending',
          },
        ])
        .select('id')
        .single();

      if (error) {
        dbError = error.message;
        console.error('[artist-apply] Supabase insert error:', error.message);
      } else {
        dbSaved = true;
        applicationId = data?.id ? String(data.id) : null;
      }
    } else {
      dbError = 'Supabase environment variables are not configured.';
      console.warn('[artist-apply]', dbError);
    }

    // 2. 네이버 SMTP 관리자 알림 메일 발송
    const naverEmail = sanitizeEnv(process.env.NAVER_EMAIL);
    const naverAppPassword = sanitizeEnv(process.env.NAVER_APP_PASSWORD);
    const adminEmail = sanitizeEnv(process.env.ADMIN_EMAIL);

    if (!naverEmail || !naverAppPassword || !adminEmail) {
      console.error('[artist-apply] Missing Naver SMTP environment variables.');
      return NextResponse.json(
        {
          ok: false,
          dbSaved,
          applicationId,
          error: '네이버 SMTP 환경변수(NAVER_EMAIL, NAVER_APP_PASSWORD, ADMIN_EMAIL)가 설정되지 않았습니다.',
        },
        { status: 500 }
      );
    }

    const safeArtistNameHeader = sanitizeHeaderText(artistName);
    const subject = `[아트팝] 신규 작가 입점 신청 - ${safeArtistNameHeader}`;
    const html = buildApplicationEmailHtml({
      artistName,
      contactEmail,
      portfolioUrl,
      bio,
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
    });

    return NextResponse.json({
      ok: true,
      dbSaved,
      applicationId,
      dbError: dbSaved ? undefined : dbError,
      messageId: info.messageId,
      message: '작가 입점 신청이 접수되었습니다. 관리자 확인 후 갤러리 건물이 배정됩니다.',
    });
  } catch (error) {
    console.error('[artist-apply] Failed to process artist application:', error);
    return NextResponse.json(
      { ok: false, error: '신청 처리 중 오류가 발생했습니다. 잠시 후 다시 시도해주세요.' },
      { status: 500 }
    );
  }
}

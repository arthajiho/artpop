import { NextRequest, NextResponse } from 'next/server';
import nodemailer from 'nodemailer';

export const runtime = 'nodejs';

interface NotifyArtworkPayload {
  member?: {
    nickname?: string;
    email?: string;
    userId?: string;
    name?: string;
    phone?: string;
  };
  artist?: {
    artistId?: string;
    stageName?: string;
    galleryName?: string;
    field?: string;
    snsPortfolioLinks?: string[];
    instagram?: string;
    youtube?: string;
    homepage?: string;
    portfolioUrl?: string;
    bio?: string;
    statement?: string;
  };
  artwork?: {
    id?: string;
    title?: string;
    year?: string;
    medium?: string;
    dimensions?: string;
    wall?: string;
    description?: string;
  };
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

function formatMultilineHtml(value?: string, fallback = '미등록'): string {
  const trimmed = (value || '').trim();
  if (!trimmed) return `<span style="color:#9a8c7e;">${fallback}</span>`;
  return escapeHtml(trimmed).replace(/\r?\n/g, '<br />');
}

function formatTextCell(value?: string, fallback = '미등록'): string {
  const trimmed = (value || '').trim();
  if (!trimmed) return `<span style="color:#9a8c7e;">${fallback}</span>`;
  return escapeHtml(trimmed);
}

function toSafeHttpUrl(raw: string): string | null {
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
  return null;
}

function renderSnsLinksHtml(artist?: NotifyArtworkPayload['artist']): string {
  const items: Array<{ label: string; value: string; href: string | null }> = [];
  const seen = new Set<string>();

  const pushEntry = (label: string, rawVal?: string, isInstagram = false) => {
    const val = (rawVal || '').trim();
    if (!val) return;
    const dedupeKey = `${label}:${val.toLowerCase()}`;
    if (seen.has(dedupeKey)) return;
    seen.add(dedupeKey);

    let href = toSafeHttpUrl(val);
    if (!href && isInstagram) {
      const handle = val.replace(/^@/, '').replace(/[^a-zA-Z0-9._]/g, '');
      if (handle) {
        href = `https://www.instagram.com/${handle}/`;
      }
    } else if (!href && /^[a-zA-Z0-9.-]+\.[a-zA-Z]{2,}(\/.*)?$/.test(val)) {
      href = toSafeHttpUrl(`https://${val}`);
    }

    items.push({ label, value: val, href });
  };

  pushEntry('Instagram', artist?.instagram, true);
  pushEntry('YouTube', artist?.youtube);
  pushEntry('Homepage', artist?.homepage);
  pushEntry('Portfolio / SNS', artist?.portfolioUrl);

  if (Array.isArray(artist?.snsPortfolioLinks)) {
    artist.snsPortfolioLinks.slice(0, 10).forEach((raw) => {
      const val = typeof raw === 'string' ? raw.trim().slice(0, 300) : '';
      if (!val) return;
      if (seen.has(`링크:${val.toLowerCase()}`)) return;
      const alreadyPresent = items.some((it) => it.value.toLowerCase() === val.toLowerCase());
      if (!alreadyPresent) {
        pushEntry('링크', val);
      }
    });
  }

  if (items.length === 0) {
    return '<span style="color:#9a8c7e;">미등록</span>';
  }

  return items
    .map((item) => {
      const safeLabel = escapeHtml(item.label);
      const safeValue = escapeHtml(item.value);
      const valueMarkup = item.href
        ? `<a href="${escapeHtml(item.href)}" target="_blank" rel="noopener noreferrer" style="color:#7c4f24;text-decoration:underline;word-break:break-all;">${safeValue}</a>`
        : `<span style="word-break:break-all;">${safeValue}</span>`;
      return `<div style="margin-bottom:4px;"><strong style="color:#5c4330;">${safeLabel}:</strong> ${valueMarkup}</div>`;
    })
    .join('');
}

function getWallLabel(wall?: string): string {
  switch (wall) {
    case 'north':
      return '북쪽 벽 (정면)';
    case 'south':
      return '남쪽 벽 (후면)';
    case 'west':
      return '서쪽 벽 (좌측)';
    case 'east':
      return '동쪽 벽 (우측)';
    default:
      return wall ? escapeHtml(wall) : '-';
  }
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
      <th scope="row" style="width:160px;padding:11px 14px;background-color:#faf6f0;color:#5c4330;font-size:13px;font-weight:700;text-align:left;vertical-align:top;border-bottom:1px solid #eadfd0;">
        ${escapeHtml(label)}
      </th>
      <td style="padding:11px 14px;background-color:#ffffff;color:#292524;font-size:13px;line-height:1.55;vertical-align:top;border-bottom:1px solid #eadfd0;word-break:break-word;">
        ${valueHtml}
      </td>
    </tr>
  `;
}

function buildEmailHtml(payload: NotifyArtworkPayload, artistStageName: string): string {
  const member = payload.member || {};
  const artist = payload.artist || {};
  const artwork = payload.artwork || {};
  const registeredAt = formatKoreanTimestamp();

  const memberEmailRaw = typeof member.email === 'string' ? member.email.trim().slice(0, 200) : '';
  const isValidEmail = /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(memberEmailRaw);
  const memberEmailHtml = memberEmailRaw
    ? isValidEmail
      ? `<a href="mailto:${escapeHtml(memberEmailRaw)}" style="color:#7c4f24;text-decoration:underline;">${escapeHtml(memberEmailRaw)}</a>`
      : escapeHtml(memberEmailRaw)
    : '<span style="color:#9a8c7e;">미등록</span>';

  const memberRows = [
    buildRow('닉네임', formatTextCell(member.nickname)),
    buildRow('가입 이메일', memberEmailHtml),
    buildRow('유저 ID', formatTextCell(member.userId)),
    ...(typeof member.name === 'string' && member.name.trim() ? [buildRow('성명', formatTextCell(member.name))] : []),
  ].join('');

  const artistRows = [
    buildRow('작가 활동명', `<strong>${escapeHtml(artistStageName)}</strong>`),
    ...(typeof artist.galleryName === 'string' && artist.galleryName.trim() ? [buildRow('갤러리 명칭', formatTextCell(artist.galleryName))] : []),
    ...(typeof artist.field === 'string' && artist.field.trim() ? [buildRow('활동 분야', formatTextCell(artist.field))] : []),
    buildRow('SNS / 포트폴리오 링크', renderSnsLinksHtml(artist)),
    buildRow('작가 소개', formatMultilineHtml(artist.bio)),
    ...(typeof artist.statement === 'string' && artist.statement.trim() ? [buildRow('전시 서문', formatMultilineHtml(artist.statement))] : []),
  ].join('');

  const hasArtworkInfo = Boolean(
    artwork.id || artwork.title || artwork.medium || artwork.year || artwork.dimensions || artwork.wall || artwork.description
  );

  const artworkSection = hasArtworkInfo
    ? `
      <div style="margin-top:24px;">
        <h2 style="margin:0 0 10px 0;font-size:15px;font-weight:700;color:#4a3525;border-left:4px solid #7c4f24;padding-left:10px;">
          등록 작품정보
        </h2>
        <table role="presentation" cellpadding="0" cellspacing="0" width="100%" style="border-collapse:collapse;border:1px solid #e3d2b9;border-radius:8px;overflow:hidden;">
          <tbody>
            ${buildRow('작품 제목', formatTextCell(artwork.title, '무제'))}
            ${buildRow('재료 / 기법', formatTextCell(artwork.medium, '-'))}
            ${buildRow('제작연도', formatTextCell(artwork.year, '-'))}
            ${buildRow('작품 크기', formatTextCell(artwork.dimensions, '-'))}
            ${buildRow('전시 벽면', getWallLabel(artwork.wall))}
            ${buildRow('작품 설명', formatMultilineHtml(artwork.description, '-'))}
            ${artwork.id ? buildRow('작품 ID', `<code style="font-family:monospace;font-size:12px;color:#57534e;">${escapeHtml(artwork.id)}</code>`) : ''}
          </tbody>
        </table>
      </div>
    `
    : '';

  return `
<!DOCTYPE html>
<html lang="ko">
<head>
  <meta charset="UTF-8" />
  <meta name="viewport" content="width=device-width, initial-scale=1.0" />
  <title>[artpop 신규 작품 등록 / ${escapeHtml(artistStageName)}]</title>
</head>
<body style="margin:0;padding:24px 12px;background-color:#f7f2ea;font-family:-apple-system,BlinkMacSystemFont,'Apple SD Gothic Neo','Malgun Gothic','Segoe UI',sans-serif;color:#292524;">
  <table role="presentation" cellpadding="0" cellspacing="0" width="100%" style="max-width:640px;margin:0 auto;background-color:#ffffff;border:1px solid #e3d2b9;border-radius:16px;overflow:hidden;box-shadow:0 4px 16px rgba(74,53,37,0.08);">
    <tr>
      <td style="padding:24px 28px;background-color:#7c4f24;color:#fff9e6;">
        <div style="font-size:11px;font-weight:700;letter-spacing:0.08em;text-transform:uppercase;color:#f5d8a8;margin-bottom:6px;">
          ARTPOP GALLERY ADMIN NOTIFICATION
        </div>
        <h1 style="margin:0;font-size:20px;font-weight:800;line-height:1.35;color:#ffffff;">
          신규 작품이 갤러리에 등록되었습니다
        </h1>
        <p style="margin:8px 0 0 0;font-size:12px;color:#f7ead6;">
          등록 일시 (KST): ${escapeHtml(registeredAt)}
        </p>
      </td>
    </tr>

    <tr>
      <td style="padding:26px 28px;">
        <div>
          <h2 style="margin:0 0 10px 0;font-size:15px;font-weight:700;color:#4a3525;border-left:4px solid #7c4f24;padding-left:10px;">
            회원정보
          </h2>
          <table role="presentation" cellpadding="0" cellspacing="0" width="100%" style="border-collapse:collapse;border:1px solid #e3d2b9;border-radius:8px;overflow:hidden;">
            <tbody>
              ${memberRows}
            </tbody>
          </table>
        </div>

        <div style="margin-top:24px;">
          <h2 style="margin:0 0 10px 0;font-size:15px;font-weight:700;color:#4a3525;border-left:4px solid #7c4f24;padding-left:10px;">
            작가정보
          </h2>
          <table role="presentation" cellpadding="0" cellspacing="0" width="100%" style="border-collapse:collapse;border:1px solid #e3d2b9;border-radius:8px;overflow:hidden;">
            <tbody>
              ${artistRows}
            </tbody>
          </table>
        </div>

        ${artworkSection}
      </td>
    </tr>

    <tr>
      <td style="padding:16px 28px;background-color:#faf6f0;border-top:1px solid #eadfd0;text-align:center;font-size:11px;color:#8c735e;">
        본 메일은 ArtPop 온라인 갤러리 작품 등록 알림 시스템에서 자동 발송되었습니다.
      </td>
    </tr>
  </table>
</body>
</html>
  `.trim();
}

const NOTIFY_RATE_WINDOW_MS = 10 * 60 * 1000;
const NOTIFY_RATE_MAX = 20;
const notifyRateMap = new Map<string, number[]>();

function checkNotifyRateLimit(ip: string): boolean {
  const now = Date.now();
  if (notifyRateMap.size > 500) {
    notifyRateMap.forEach((ts, k) => {
      const fresh = ts.filter((t) => now - t < NOTIFY_RATE_WINDOW_MS);
      if (fresh.length === 0) notifyRateMap.delete(k);
      else notifyRateMap.set(k, fresh);
    });
  }
  const existing = (notifyRateMap.get(ip) || []).filter((t) => now - t < NOTIFY_RATE_WINDOW_MS);
  if (existing.length >= NOTIFY_RATE_MAX) {
    notifyRateMap.set(ip, existing);
    return false;
  }
  existing.push(now);
  notifyRateMap.set(ip, existing);
  return true;
}

export async function POST(request: NextRequest) {
  try {
    const clientIp =
      request.headers.get('x-forwarded-for')?.split(',')[0]?.trim() ||
      request.headers.get('x-real-ip')?.trim() ||
      'unknown';
    if (!checkNotifyRateLimit(clientIp)) {
      return NextResponse.json(
        { ok: false, error: 'Too many requests.' },
        { status: 429 }
      );
    }

    const naverEmail = sanitizeEnv(process.env.NAVER_EMAIL);
    const naverAppPassword = sanitizeEnv(process.env.NAVER_APP_PASSWORD);
    const adminEmail = sanitizeEnv(process.env.ADMIN_EMAIL);

    if (!naverEmail || !naverAppPassword || !adminEmail) {
      console.error('[notify-artwork] Missing Naver SMTP environment variables.');
      return NextResponse.json(
        { ok: false, error: 'SMTP environment variables are not configured.' },
        { status: 500 }
      );
    }

    const body = (await request.json().catch(() => null)) as NotifyArtworkPayload | null;
    if (!body || typeof body !== 'object' || Array.isArray(body)) {
      return NextResponse.json(
        { ok: false, error: 'Invalid request payload.' },
        { status: 400 }
      );
    }

    const hasValidTarget = Boolean(
      (typeof body.artwork?.id === 'string' && body.artwork.id.trim()) ||
        (typeof body.artwork?.title === 'string' && body.artwork.title.trim())
    );
    const rawStage =
      (typeof body.artist?.stageName === 'string' && body.artist.stageName.trim()) ||
      (typeof body.member?.nickname === 'string' && body.member.nickname.trim()) ||
      '';
    if (!hasValidTarget || !rawStage) {
      return NextResponse.json(
        { ok: false, error: 'Missing required artwork or artist information.' },
        { status: 400 }
      );
    }

    const artistStageName = sanitizeHeaderText(rawStage.slice(0, 100));
    const subject = `[artpop 신규 작품 등록 / ${artistStageName}]`;
    const html = buildEmailHtml(body, artistStageName);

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
      messageId: info.messageId,
    });
  } catch (error) {
    console.error('[notify-artwork] Failed to send artwork notification email:', error);
    return NextResponse.json(
      { ok: false, error: 'Failed to send notification email.' },
      { status: 500 }
    );
  }
}

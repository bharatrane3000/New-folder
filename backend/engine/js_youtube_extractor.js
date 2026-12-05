/**
 * Pure Node.js YouTube metadata & caption extractor (used on Vercel / environments without Python).
 */

const USER_AGENT =
  'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0.0.0 Safari/537.36';

const HEADERS = {
  'User-Agent': USER_AGENT,
  'Accept-Language': 'en-US,en;q=0.9',
};

function decodeHtmlEntities(str) {
  return String(str || '')
    .replace(/&amp;/g, '&')
    .replace(/&lt;/g, '<')
    .replace(/&gt;/g, '>')
    .replace(/&quot;/g, '"')
    .replace(/&#39;|&apos;/g, "'")
    .replace(/&#(\d+);/g, (_, n) => String.fromCharCode(Number(n)))
    .replace(/&#x([0-9a-f]+);/gi, (_, h) => String.fromCharCode(parseInt(h, 16)));
}

function cleanCaption(str) {
  return decodeHtmlEntities(str).replace(/[\r\n]+/g, ' ').replace(/\s+/g, ' ').trim();
}

export function extractVideoIdJs(rawUrl) {
  if (!rawUrl || typeof rawUrl !== 'string') {
    throw new Error('Please enter a valid YouTube URL.');
  }
  let candidate = rawUrl.trim();
  if (/^[A-Za-z0-9_-]{11}$/.test(candidate)) return candidate;
  if (!/^https?:\/\//i.test(candidate)) candidate = `https://${candidate}`;

  let parsed;
  try {
    parsed = new URL(candidate);
  } catch {
    throw new Error('Invalid YouTube URL format.');
  }

  let host = parsed.hostname.toLowerCase().replace(/^www\./, '').replace(/^m\./, '');
  if (!['youtube.com', 'youtube-nocookie.com', 'youtu.be', 'music.youtube.com'].includes(host)) {
    throw new Error('URL must be a valid YouTube link (youtube.com or youtu.be).');
  }

  const parts = parsed.pathname.split('/').filter(Boolean);
  if (host === 'youtu.be' && parts[0] && /^[A-Za-z0-9_-]{11}$/.test(parts[0])) {
    return parts[0];
  }

  const v = parsed.searchParams.get('v');
  if (v && /^[A-Za-z0-9_-]{11}$/.test(v)) return v;

  if (parts.length >= 2 && ['shorts', 'embed', 'live', 'v'].includes(parts[0])) {
    if (/^[A-Za-z0-9_-]{11}$/.test(parts[1])) return parts[1];
  }

  throw new Error('Could not extract a valid 11-character YouTube video ID.');
}

function formatTs(seconds) {
  const total = Math.max(0, Math.floor(seconds));
  const hrs = Math.floor(total / 3600);
  const mins = Math.floor((total % 3600) / 60);
  const secs = total % 60;
  const pad = (n) => String(n).padStart(2, '0');
  return hrs > 0 ? `${hrs}:${pad(mins)}:${pad(secs)}` : `${pad(mins)}:${pad(secs)}`;
}

export function groupCuesIntoSegmentsJs(cues, segmentSeconds = 45) {
  if (!cues.length) return [];
  const segments = [];
  let bucketStart = cues[0].start || 0;
  let texts = [];

  for (const cue of cues) {
    const start = Number(cue.start || 0);
    const text = cleanCaption(cue.text);
    if (!text) continue;
    if (texts.length && start - bucketStart >= segmentSeconds) {
      segments.push({ label: formatTs(bucketStart), text: texts.join(' ') });
      bucketStart = start;
      texts = [text];
    } else {
      if (!texts.length) bucketStart = start;
      texts.push(text);
    }
  }
  if (texts.length) {
    segments.push({ label: formatTs(bucketStart), text: texts.join(' ') });
  }
  return segments;
}

function pickTrack(tracks = []) {
  if (!tracks.length) return null;
  const score = (t) => {
    const lang = String(t.languageCode || '').toLowerCase();
    const isAsr = String(t.kind || '').toLowerCase() === 'asr';
    const isEn = lang === 'en' || lang.startsWith('en-');
    if (isEn && !isAsr) return 0;
    if (isEn && isAsr) return 1;
    if (!isAsr) return 2;
    return 3;
  };
  return [...tracks].sort((a, b) => score(a) - score(b))[0];
}

function parseJson3(body) {
  const data = JSON.parse(body);
  const cues = [];
  for (const ev of data.events || []) {
    if (!ev.segs) continue;
    const text = cleanCaption(ev.segs.map((s) => s.utf8 || '').join(''));
    if (!text) continue;
    cues.push({
      start: Number(ev.tStartMs || 0) / 1000,
      text,
    });
  }
  return cues;
}

function parseXmlCaptions(body) {
  const cues = [];
  const textRe = /<text\b[^>]*start="([^"]+)"[^>]*>([\s\S]*?)<\/text>/gi;
  let m;
  while ((m = textRe.exec(body)) !== null) {
    const text = cleanCaption(m[2].replace(/<[^>]+>/g, ' '));
    if (text) cues.push({ start: parseFloat(m[1]) || 0, text });
  }
  if (cues.length) return cues;

  const pRe = /<p\b[^>]*t="([^"]+)"[^>]*>([\s\S]*?)<\/p>/gi;
  while ((m = pRe.exec(body)) !== null) {
    const text = cleanCaption(m[2].replace(/<[^>]+>/g, ' '));
    if (text) cues.push({ start: (parseFloat(m[1]) || 0) / 1000, text });
  }
  return cues;
}

async function downloadCaptions(baseUrl) {
  const nocookieUrl = baseUrl.replace('https://www.youtube.com/', 'https://www.youtube-nocookie.com/');
  const candidates = [];
  for (const u of [nocookieUrl, baseUrl]) {
    if (!u.includes('fmt=')) {
      candidates.push(`${u}${u.includes('?') ? '&' : '?'}fmt=json3`);
    }
    candidates.push(u);
  }

  for (const url of candidates) {
    try {
      const resp = await fetch(url, { headers: HEADERS, signal: AbortSignal.timeout(12000) });
      if (!resp.ok) continue;
      const text = (await resp.text()).trim();
      if (text.startsWith('{')) {
        const cues = parseJson3(text);
        if (cues.length) return cues;
      } else if (text.startsWith('<')) {
        const cues = parseXmlCaptions(text);
        if (cues.length) return cues;
      }
    } catch {
      // Try next URL
    }
  }
  return [];
}

export async function extractYoutubeMaterialJs(url) {
  const videoId = extractVideoIdJs(url);
  const canonicalUrl = `https://www.youtube.com/watch?v=${videoId}`;

  let title = null;
  let cues = [];

  // 1. youtube-nocookie embed -> Innertube ANDROID / IOS player
  try {
    const embedResp = await fetch(`https://www.youtube-nocookie.com/embed/${videoId}`, {
      headers: HEADERS,
      signal: AbortSignal.timeout(12000),
    });
    const embedHtml = embedResp.ok ? await embedResp.text() : '';
    const apiKeyMatch = embedHtml.match(/"INNERTUBE_API_KEY"\s*:\s*"([^"]+)"/);
    const titleMatch = embedHtml.match(/<title>([\s\S]*?)<\/title>/i);
    if (titleMatch) {
      title = decodeHtmlEntities(titleMatch[1]).replace(/\s*-\s*YouTube$/i, '').trim();
    }

    if (apiKeyMatch) {
      const apiKey = apiKeyMatch[1];
      const clients = [
        { clientName: 'ANDROID', clientVersion: '20.10.38', androidSdkVersion: 34, hl: 'en', gl: 'US' },
        { clientName: 'IOS', clientVersion: '20.10.4', deviceMake: 'Apple', deviceModel: 'iPhone16,2', hl: 'en', gl: 'US' },
      ];
      const endpoints = [
        `https://www.youtube-nocookie.com/youtubei/v1/player?key=${apiKey}`,
        `https://youtubei.googleapis.com/youtubei/v1/player?key=${apiKey}`,
      ];

      outer: for (const clientCtx of clients) {
        for (const ep of endpoints) {
          try {
            const pResp = await fetch(ep, {
              method: 'POST',
              headers: { ...HEADERS, 'Content-Type': 'application/json' },
              body: JSON.stringify({ videoId, context: { client: clientCtx } }),
              signal: AbortSignal.timeout(12000),
            });
            if (!pResp.ok) continue;
            const pJson = await pResp.json();
            if (pJson?.videoDetails?.title) title = String(pJson.videoDetails.title).trim();
            const tracks = pJson?.captions?.playerCaptionsTracklistRenderer?.captionTracks || [];
            const selected = pickTrack(tracks);
            if (selected?.baseUrl) {
              cues = await downloadCaptions(selected.baseUrl);
              if (cues.length) break outer;
            }
          } catch {
            // Try next endpoint
          }
        }
      }
    }
  } catch {
    // Fall back to watch HTML
  }

  // 2. Fallback: youtube.com/watch HTML
  if (!cues.length) {
    try {
      const wResp = await fetch(`https://www.youtube.com/watch?v=${videoId}&hl=en`, {
        headers: HEADERS,
        signal: AbortSignal.timeout(12000),
      });
      if (wResp.ok) {
        const html = await wResp.text();
        const m = html.match(/ytInitialPlayerResponse\s*=\s*(\{.+?\});/);
        if (m) {
          const data = JSON.parse(m[1]);
          if (data?.videoDetails?.title) title = String(data.videoDetails.title).trim();
          const tracks = data?.captions?.playerCaptionsTracklistRenderer?.captionTracks || [];
          const selected = pickTrack(tracks);
          if (selected?.baseUrl) cues = await downloadCaptions(selected.baseUrl);
        }
      }
    } catch {
      // Ignore
    }
  }

  if (!cues.length) {
    throw new Error(
      `Could not extract captions for YouTube video '${videoId}'. The video may lack captions or block automated requests.`
    );
  }

  if (!title || /^youtube$/i.test(title)) {
    try {
      const oe = await fetch(
        `https://www.youtube.com/oembed?url=${encodeURIComponent(canonicalUrl)}&format=json`,
        { signal: AbortSignal.timeout(6000) }
      );
      if (oe.ok) {
        const oeJson = await oe.json();
        if (oeJson?.title) title = String(oeJson.title).trim();
      }
    } catch {
      // Ignore
    }
  }

  const segments = groupCuesIntoSegmentsJs(cues, 45);
  if (!segments.length) {
    throw new Error('Transcript was empty after cleaning caption segments.');
  }

  const fullText = segments.map((s) => `[${s.label}]\n${s.text}`).join('\n\n');
  const wordCount = segments
    .map((s) => s.text)
    .join(' ')
    .trim()
    .split(/\s+/)
    .filter(Boolean).length;

  return {
    id: `mat-${Date.now()}`,
    sourceType: 'youtube',
    title: title || `YouTube Lecture (${videoId})`,
    url: canonicalUrl,
    sections: segments,
    text: fullText,
    wordCount,
    charCount: fullText.length,
  };
}

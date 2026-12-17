const VIDEO_ID_REGEX = /^[a-zA-Z0-9_-]{11}$/;

const YOUTUBE_HOSTS = new Set([
  'youtube.com',
  'www.youtube.com',
  'm.youtube.com',
  'music.youtube.com',
  'youtu.be',
  'www.youtu.be',
  'youtube-nocookie.com',
  'www.youtube-nocookie.com',
]);

/**
 * Extracts an 11-character YouTube video ID from a URL or raw ID string.
 * @param {string} input
 * @returns {string | null}
 */
export function extractVideoId(input) {
  if (typeof input !== 'string') return null;
  const trimmed = input.trim();
  if (!trimmed) return null;

  if (VIDEO_ID_REGEX.test(trimmed)) {
    return trimmed;
  }

  let url;
  try {
    url = new URL(trimmed.startsWith('http') ? trimmed : `https://${trimmed}`);
  } catch {
    return null;
  }

  const host = url.hostname.toLowerCase();
  if (!YOUTUBE_HOSTS.has(host)) {
    return null;
  }

  if (host === 'youtu.be' || host === 'www.youtu.be') {
    const candidate = url.pathname.split('/').filter(Boolean)[0];
    return candidate && VIDEO_ID_REGEX.test(candidate) ? candidate : null;
  }

  const vParam = url.searchParams.get('v');
  if (vParam && VIDEO_ID_REGEX.test(vParam)) {
    return vParam;
  }

  const parts = url.pathname.split('/').filter(Boolean);
  if (parts.length >= 2 && ['shorts', 'embed', 'live', 'v'].includes(parts[0])) {
    return VIDEO_ID_REGEX.test(parts[1]) ? parts[1] : null;
  }

  return null;
}

/**
 * Decodes common HTML/XML entities in caption text.
 * @param {string} text
 * @returns {string}
 */
export function decodeHtmlEntities(text) {
  if (!text) return '';
  const named = {
    '&amp;': '&',
    '&lt;': '<',
    '&gt;': '>',
    '&quot;': '"',
    '&#39;': "'",
    '&apos;': "'",
    '&nbsp;': ' ',
  };

  return text
    .replace(/&(?:amp|lt|gt|quot|apos|nbsp|#39);/g, (match) => named[match] ?? match)
    .replace(/&#(\d+);/g, (_, dec) => String.fromCodePoint(Number.parseInt(dec, 10)))
    .replace(/&#x([0-9a-fA-F]+);/g, (_, hex) => String.fromCodePoint(Number.parseInt(hex, 16)));
}

/**
 * Parses YouTube json3 caption payload into clean text segments.
 * @param {object} data
 * @returns {Array<{ text: string, startMs: number, durationMs: number }>}
 */
export function parseJson3Captions(data) {
  if (!data || !Array.isArray(data.events)) return [];

  const segments = [];
  for (const event of data.events) {
    if (!Array.isArray(event.segs)) continue;
    const raw = event.segs.map((seg) => seg.utf8 ?? '').join('');
    const cleaned = decodeHtmlEntities(raw).replace(/\s+/g, ' ').trim();
    if (!cleaned) continue;

    segments.push({
      text: cleaned,
      startMs: typeof event.tStartMs === 'number' ? event.tStartMs : 0,
      durationMs: typeof event.dDurationMs === 'number' ? event.dDurationMs : 0,
    });
  }
  return segments;
}

/**
 * Parses YouTube XML (<text> or <p>) caption payload into clean text segments.
 * @param {string} xml
 * @returns {Array<{ text: string, startMs: number, durationMs: number }>}
 */
export function parseXmlCaptions(xml) {
  if (typeof xml !== 'string' || !xml.trim()) return [];

  const segments = [];
  const textTagRegex = /<text\b([^>]*)>([\s\S]*?)<\/text>/g;
  let match;

  while ((match = textTagRegex.exec(xml)) !== null) {
    const attrs = match[1];
    const body = match[2].replace(/<[^>]+>/g, '');
    const cleaned = decodeHtmlEntities(body).replace(/\s+/g, ' ').trim();
    if (!cleaned) continue;

    const startMatch = /\bstart="([\d.]+)"/.exec(attrs);
    const durMatch = /\bdur="([\d.]+)"/.exec(attrs);
    segments.push({
      text: cleaned,
      startMs: startMatch ? Math.round(Number.parseFloat(startMatch[1]) * 1000) : 0,
      durationMs: durMatch ? Math.round(Number.parseFloat(durMatch[1]) * 1000) : 0,
    });
  }

  if (segments.length > 0) return segments;

  const pTagRegex = /<p\b([^>]*)>([\s\S]*?)<\/p>/g;
  while ((match = pTagRegex.exec(xml)) !== null) {
    const attrs = match[1];
    const body = match[2].replace(/<[^>]+>/g, '');
    const cleaned = decodeHtmlEntities(body).replace(/\s+/g, ' ').trim();
    if (!cleaned) continue;

    const tMatch = /\bt="(\d+)"/.exec(attrs);
    const dMatch = /\bd="(\d+)"/.exec(attrs);
    segments.push({
      text: cleaned,
      startMs: tMatch ? Number.parseInt(tMatch[1], 10) : 0,
      durationMs: dMatch ? Number.parseInt(dMatch[1], 10) : 0,
    });
  }

  return segments;
}

/**
 * Selects the best caption track (preferring manual English, then auto English, then first available).
 * @param {Array<object>} tracks
 * @returns {object | null}
 */
export function selectCaptionTrack(tracks) {
  if (!Array.isArray(tracks) || tracks.length === 0) return null;

  const manualEn = tracks.find(
    (t) => t.languageCode === 'en' && t.kind !== 'asr'
  );
  if (manualEn) return manualEn;

  const autoEn = tracks.find((t) => t.languageCode === 'en');
  if (autoEn) return autoEn;

  const anyEn = tracks.find(
    (t) => typeof t.languageCode === 'string' && t.languageCode.startsWith('en')
  );
  if (anyEn) return anyEn;

  const manualAny = tracks.find((t) => t.kind !== 'asr');
  return manualAny ?? tracks[0];
}

/**
 * Joins caption segments into a complete, readable transcript string.
 * @param {Array<{ text: string }>} segments
 * @returns {string}
 */
export function buildFullTranscript(segments) {
  if (!Array.isArray(segments) || segments.length === 0) return '';
  return segments
    .map((s) => s.text.trim())
    .filter(Boolean)
    .join(' ')
    .replace(/\s+/g, ' ')
    .trim();
}

/**
 * Extracts a balanced JSON object starting after a marker in HTML.
 * @param {string} html
 * @param {string} marker
 * @returns {object | null}
 */
function extractJsonObject(html, marker) {
  const idx = html.indexOf(marker);
  if (idx === -1) return null;

  const start = html.indexOf('{', idx + marker.length);
  if (start === -1) return null;

  let depth = 0;
  let inString = false;
  let escaped = false;

  for (let i = start; i < html.length; i += 1) {
    const ch = html[i];
    if (inString) {
      if (escaped) {
        escaped = false;
      } else if (ch === '\\') {
        escaped = true;
      } else if (ch === '"') {
        inString = false;
      }
      continue;
    }

    if (ch === '"') {
      inString = true;
    } else if (ch === '{') {
      depth += 1;
    } else if (ch === '}') {
      depth -= 1;
      if (depth === 0) {
        try {
          return JSON.parse(html.slice(start, i + 1));
        } catch {
          return null;
        }
      }
    }
  }
  return null;
}

async function fetchPlayerFromWatchPage(videoId, fetchImpl) {
  const url = `https://www.youtube.com/watch?v=${encodeURIComponent(videoId)}&hl=en`;
  const response = await fetchImpl(url, {
    headers: {
      'User-Agent':
        'Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0.0.0 Safari/537.36',
      'Accept-Language': 'en-US,en;q=0.9',
    },
  });

  if (!response.ok) {
    throw new Error(`YouTube watch page returned HTTP ${response.status}`);
  }

  const html = await response.text();
  return (
    extractJsonObject(html, 'var ytInitialPlayerResponse =') ??
    extractJsonObject(html, 'ytInitialPlayerResponse =')
  );
}

async function fetchPlayerFromInnerTube(videoId, fetchImpl) {
  const response = await fetchImpl('https://www.youtube.com/youtubei/v1/player?prettyPrint=false', {
    method: 'POST',
    headers: {
      'Content-Type': 'application/json',
      'User-Agent': 'com.google.android.youtube/20.10.38 (Linux; U; Android 14)',
    },
    body: JSON.stringify({
      context: {
        client: {
          clientName: 'ANDROID',
          clientVersion: '20.10.38',
          hl: 'en',
          gl: 'US',
        },
      },
      videoId,
    }),
  });

  if (!response.ok) {
    throw new Error(`YouTube InnerTube API returned HTTP ${response.status}`);
  }

  return response.json();
}

/**
 * Fetches the complete transcript for a YouTube video URL or ID.
 * @param {string} videoInput
 * @param {typeof fetch} [fetchImpl]
 * @returns {Promise<{ videoId: string, title: string, language: string, transcript: string, segmentCount: number }>}
 */
export async function fetchYouTubeTranscript(videoInput, fetchImpl = fetch) {
  const videoId = extractVideoId(videoInput);
  if (!videoId) {
    const err = new Error('Please enter a valid YouTube video URL.');
    err.statusCode = 400;
    throw err;
  }

  let player = null;
  try {
    player = await fetchPlayerFromInnerTube(videoId, fetchImpl);
  } catch {
    player = null;
  }

  let tracks = player?.captions?.playerCaptionsTracklistRenderer?.captionTracks;
  if (!Array.isArray(tracks) || tracks.length === 0) {
    player = await fetchPlayerFromWatchPage(videoId, fetchImpl);
    tracks = player?.captions?.playerCaptionsTracklistRenderer?.captionTracks;
  }

  const playabilityStatus = player?.playabilityStatus?.status;
  if (playabilityStatus && playabilityStatus !== 'OK' && (!Array.isArray(tracks) || tracks.length === 0)) {
    const reason = player?.playabilityStatus?.reason || 'Video is unavailable.';
    const err = new Error(reason);
    err.statusCode = 404;
    throw err;
  }

  const selectedTrack = selectCaptionTrack(tracks);
  if (!selectedTrack || !selectedTrack.baseUrl) {
    const err = new Error('No transcript or captions are available for this video.');
    err.statusCode = 404;
    throw err;
  }

  const captionUrl = new URL(selectedTrack.baseUrl);
  captionUrl.searchParams.set('fmt', 'json3');

  let segments = [];
  const jsonRes = await fetchImpl(captionUrl.toString());
  if (jsonRes.ok) {
    const bodyText = await jsonRes.text();
    if (bodyText.trim().startsWith('{')) {
      segments = parseJson3Captions(JSON.parse(bodyText));
    } else {
      segments = parseXmlCaptions(bodyText);
    }
  }

  if (segments.length === 0) {
    const xmlRes = await fetchImpl(selectedTrack.baseUrl);
    if (!xmlRes.ok) {
      throw new Error(`Failed to download captions (HTTP ${xmlRes.status}).`);
    }
    const xmlText = await xmlRes.text();
    segments = parseXmlCaptions(xmlText);
  }

  const transcript = buildFullTranscript(segments);
  if (!transcript) {
    const err = new Error('The transcript for this video is empty.');
    err.statusCode = 404;
    throw err;
  }

  return {
    videoId,
    title: player?.videoDetails?.title || `YouTube Video (${videoId})`,
    language: selectedTrack.name?.simpleText || selectedTrack.languageCode || 'Unknown',
    transcript,
    segmentCount: segments.length,
  };
}

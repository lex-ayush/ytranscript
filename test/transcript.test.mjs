import test from 'node:test';
import assert from 'node:assert/strict';
import {
  extractVideoId,
  decodeHtmlEntities,
  parseJson3Captions,
  parseXmlCaptions,
  selectCaptionTrack,
  buildFullTranscript,
  fetchYouTubeTranscript,
} from '../lib/transcript.mjs';
import { createAppServer } from '../server.mjs';

test('extractVideoId parses supported YouTube URL formats and rejects invalid inputs', () => {
  assert.equal(extractVideoId('https://www.youtube.com/watch?v=dQw4w9WgXcQ'), 'dQw4w9WgXcQ');
  assert.equal(extractVideoId('https://youtu.be/dQw4w9WgXcQ?t=42'), 'dQw4w9WgXcQ');
  assert.equal(extractVideoId('https://www.youtube.com/shorts/abc123XYZ_-'), 'abc123XYZ_-');
  assert.equal(extractVideoId('https://www.youtube.com/live/abc123XYZ_-?feature=share'), 'abc123XYZ_-');
  assert.equal(extractVideoId('https://www.youtube.com/embed/abc123XYZ_-'), 'abc123XYZ_-');
  assert.equal(extractVideoId('dQw4w9WgXcQ'), 'dQw4w9WgXcQ');

  assert.equal(extractVideoId('https://vimeo.com/123456'), null);
  assert.equal(extractVideoId('not a url'), null);
  assert.equal(extractVideoId(''), null);
});

test('decodeHtmlEntities decodes named and numeric entities', () => {
  assert.equal(decodeHtmlEntities('Tom &amp; Jerry&#39;s &quot;Show&quot; &#x21; &#65;'), 'Tom & Jerry\'s "Show" ! A');
});

test('parseJson3Captions extracts and normalizes segments', () => {
  const payload = {
    events: [
      { tStartMs: 1000, dDurationMs: 2000, segs: [{ utf8: 'Hello ' }, { utf8: 'world&#39;s\n' }] },
      { tStartMs: 3000, dDurationMs: 1000, segs: [{ utf8: '   ' }] },
      { tStartMs: 4000, dDurationMs: 1500, segs: [{ utf8: 'next line' }] },
    ],
  };

  const segments = parseJson3Captions(payload);
  assert.equal(segments.length, 2);
  assert.equal(segments[0].text, "Hello world's");
  assert.equal(segments[1].text, 'next line');
  assert.equal(buildFullTranscript(segments), "Hello world's next line");
});

test('parseXmlCaptions parses <text> and <p> caption formats', () => {
  const xmlText = '<transcript><text start="0.5" dur="1.2">First &amp; foremost</text><text start="2.0" dur="1.0">Second</text></transcript>';
  const segments = parseXmlCaptions(xmlText);
  assert.deepEqual(
    segments.map((s) => s.text),
    ['First & foremost', 'Second']
  );

  const xmlP = '<body><p t="100" d="500">Alpha</p><p t="700" d="500">Beta</p></body>';
  const pSegments = parseXmlCaptions(xmlP);
  assert.deepEqual(
    pSegments.map((s) => s.text),
    ['Alpha', 'Beta']
  );
});

test('selectCaptionTrack prefers manual English over auto English and other languages', () => {
  const tracks = [
    { languageCode: 'es', kind: 'asr', baseUrl: 'https://example.com/es' },
    { languageCode: 'en', kind: 'asr', baseUrl: 'https://example.com/en-asr' },
    { languageCode: 'en', baseUrl: 'https://example.com/en-manual' },
  ];
  assert.equal(selectCaptionTrack(tracks)?.baseUrl, 'https://example.com/en-manual');
  assert.equal(selectCaptionTrack(tracks.slice(0, 2))?.baseUrl, 'https://example.com/en-asr');
  assert.equal(selectCaptionTrack([]), null);
});

test('fetchYouTubeTranscript fetches captions via InnerTube mock', async () => {
  const mockFetch = async (url) => {
    if (String(url).includes('/youtubei/v1/player')) {
      return new Response(
        JSON.stringify({
          playabilityStatus: { status: 'OK' },
          videoDetails: { title: 'Sample Video' },
          captions: {
            playerCaptionsTracklistRenderer: {
              captionTracks: [
                {
                  languageCode: 'en',
                  name: { simpleText: 'English' },
                  baseUrl: 'https://www.youtube.com/api/timedtext?v=dQw4w9WgXcQ&lang=en',
                },
              ],
            },
          },
        }),
        { status: 200 }
      );
    }

    return new Response(
      JSON.stringify({
        events: [
          { tStartMs: 0, dDurationMs: 1000, segs: [{ utf8: 'Complete' }] },
          { tStartMs: 1000, dDurationMs: 1000, segs: [{ utf8: 'transcript here.' }] },
        ],
      }),
      { status: 200 }
    );
  };

  const result = await fetchYouTubeTranscript('https://www.youtube.com/watch?v=dQw4w9WgXcQ', mockFetch);
  assert.equal(result.videoId, 'dQw4w9WgXcQ');
  assert.equal(result.title, 'Sample Video');
  assert.equal(result.language, 'English');
  assert.equal(result.transcript, 'Complete transcript here.');
  assert.equal(result.segmentCount, 2);
});

test('POST /api/transcript returns transcript JSON and handles errors', async () => {
  const server = createAppServer({
    transcriptFetcher: async (url) => {
      if (!url || !url.includes('youtube.com')) {
        const err = new Error('Invalid URL');
        err.statusCode = 400;
        throw err;
      }
      return {
        videoId: 'dQw4w9WgXcQ',
        title: 'Mock Title',
        language: 'English',
        transcript: 'Hello from API',
        segmentCount: 1,
      };
    },
  });

  await new Promise((resolve) => server.listen(0, '127.0.0.1', resolve));
  const { port } = server.address();
  const baseUrl = `http://127.0.0.1:${port}`;

  try {
    const okRes = await fetch(`${baseUrl}/api/transcript`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ url: 'https://www.youtube.com/watch?v=dQw4w9WgXcQ' }),
    });
    assert.equal(okRes.status, 200);
    const okBody = await okRes.json();
    assert.equal(okBody.transcript, 'Hello from API');

    const badRes = await fetch(`${baseUrl}/api/transcript`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ url: 'bad' }),
    });
    assert.equal(badRes.status, 400);
    const badBody = await badRes.json();
    assert.equal(badBody.error, 'Invalid URL');
  } finally {
    await new Promise((resolve) => server.close(resolve));
  }
});

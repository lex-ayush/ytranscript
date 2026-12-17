import { fetchYouTubeTranscript } from '../lib/transcript.mjs';

export default async function handler(req, res) {
  if (req.method !== 'POST') {
    res.setHeader('Allow', 'POST');
    return res.status(405).json({ error: 'Method not allowed' });
  }

  try {
    const body = typeof req.body === 'string' ? JSON.parse(req.body || '{}') : req.body || {};
    const result = await fetchYouTubeTranscript(body?.url);
    return res.status(200).json(result);
  } catch (err) {
    const status = err?.statusCode || 500;
    return res.status(status).json({
      error: err?.message || 'Unable to fetch transcript for this video.',
    });
  }
}

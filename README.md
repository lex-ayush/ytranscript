# YTranscript

A lightweight web app that takes a YouTube link, includes a one-click **Paste** button, and pulls the complete transcript of the video.

After fetching, the UI shows **only** the **Copy** and **Show Transcript** buttons—keeping the full transcript hidden until you choose to reveal it.

## Features

- **Paste button**: Reads a YouTube URL directly from your clipboard into the input field.
- **Supports all standard YouTube URL formats**: `youtube.com/watch?v=...`, `youtu.be/...`, `/shorts/...`, `/live/...`, `/embed/...`, and raw 11-character video IDs.
- **Clean two-button result state**: Shows **Copy** and **Show Transcript** first; the transcript itself stays hidden until **Show Transcript** is clicked.
- **One-click Copy**: Copies the complete transcript to your clipboard with instant visual confirmation.
- **Zero external npm dependencies**: Built on native Node.js `fetch` and `node:http` for local development, with a Vercel Serverless Function in `api/transcript.mjs` for production deployment.

## Project Structure

```text
├── api/
│   └── transcript.mjs   # Vercel Serverless Function for POST /api/transcript
├── lib/
│   └── transcript.mjs   # YouTube ID parser, InnerTube/watch-page caption fetcher
├── public/
│   ├── index.html       # Frontend markup
│   ├── styles.css       # Responsive light/dark styles
│   └── app.js           # Paste, fetch, copy, and show/hide transcript logic
├── test/
│   └── transcript.test.mjs
├── server.mjs           # Local Node.js dev server
└── package.json
```

## Local Development

Requires Node.js 20 or later.

```bash
npm start
```

Open [http://127.0.0.1:3000](http://127.0.0.1:3000).

## Running Tests

```bash
npm test
```

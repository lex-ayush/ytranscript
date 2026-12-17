const form = document.getElementById('transcript-form');
const urlInput = document.getElementById('youtube-url');
const pasteBtn = document.getElementById('paste-btn');
const fetchBtn = document.getElementById('fetch-btn');
const fetchBtnLabel = fetchBtn.querySelector('.btn-label');
const statusMessage = document.getElementById('status-message');

const actionsBar = document.getElementById('actions-bar');
const copyBtn = document.getElementById('copy-btn');
const copyBtnLabel = document.getElementById('copy-btn-label');
const toggleTranscriptBtn = document.getElementById('toggle-transcript-btn');
const toggleTranscriptLabel = document.getElementById('toggle-transcript-label');

const transcriptPanel = document.getElementById('transcript-panel');
const videoTitleEl = document.getElementById('video-title');
const transcriptStatsEl = document.getElementById('transcript-stats');
const transcriptContentEl = document.getElementById('transcript-content');

let currentTranscript = '';
let copyFeedbackTimer = null;

function setStatus(message, type = 'info') {
  if (!message) {
    statusMessage.hidden = true;
    statusMessage.textContent = '';
    statusMessage.className = 'status-message';
    return;
  }
  statusMessage.hidden = false;
  statusMessage.textContent = message;
  statusMessage.className = `status-message is-${type}`;
}

function setLoading(isLoading) {
  fetchBtn.disabled = isLoading;
  pasteBtn.disabled = isLoading;
  urlInput.disabled = isLoading;
  fetchBtn.classList.toggle('is-loading', isLoading);
  fetchBtnLabel.textContent = isLoading ? 'Pulling Transcript...' : 'Get Transcript';
}

function resetTranscriptView() {
  currentTranscript = '';
  actionsBar.hidden = true;
  transcriptPanel.hidden = true;
  toggleTranscriptBtn.setAttribute('aria-expanded', 'false');
  toggleTranscriptLabel.textContent = 'Show Transcript';
  transcriptContentEl.textContent = '';
  videoTitleEl.textContent = '';
  transcriptStatsEl.textContent = '';
}

function showReadyActions(data) {
  currentTranscript = data.transcript;
  videoTitleEl.textContent = data.title || 'YouTube Video';
  const wordCount = data.transcript.split(/\s+/).filter(Boolean).length;
  transcriptStatsEl.textContent = `${data.language} · ${wordCount.toLocaleString()} words`;
  transcriptContentEl.textContent = data.transcript;

  // Keep transcript hidden until the user clicks "Show Transcript"
  transcriptPanel.hidden = true;
  toggleTranscriptBtn.setAttribute('aria-expanded', 'false');
  toggleTranscriptLabel.textContent = 'Show Transcript';
  actionsBar.hidden = false;
}

pasteBtn.addEventListener('click', async () => {
  setStatus('');
  if (!navigator.clipboard || !navigator.clipboard.readText) {
    setStatus('Clipboard access is unavailable in this browser. Paste manually with Ctrl/Cmd+V.', 'error');
    urlInput.focus();
    return;
  }

  try {
    const text = await navigator.clipboard.readText();
    if (!text.trim()) {
      setStatus('Clipboard is empty.', 'info');
      urlInput.focus();
      return;
    }
    urlInput.value = text.trim();
    urlInput.focus();
  } catch {
    setStatus('Clipboard permission denied. Please paste the link manually.', 'error');
    urlInput.focus();
  }
});

form.addEventListener('submit', async (event) => {
  event.preventDefault();
  const url = urlInput.value.trim();

  if (!url) {
    setStatus('Please paste or enter a YouTube link.', 'error');
    urlInput.focus();
    return;
  }

  setStatus('');
  resetTranscriptView();
  setLoading(true);

  try {
    const response = await fetch('/api/transcript', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ url }),
    });

    const data = await response.json();
    if (!response.ok) {
      throw new Error(data.error || 'Failed to pull transcript.');
    }

    showReadyActions(data);
  } catch (err) {
    setStatus(err.message || 'Something went wrong while fetching the transcript.', 'error');
  } finally {
    setLoading(false);
  }
});

toggleTranscriptBtn.addEventListener('click', () => {
  const isHidden = transcriptPanel.hidden;
  transcriptPanel.hidden = !isHidden;
  toggleTranscriptBtn.setAttribute('aria-expanded', String(isHidden));
  toggleTranscriptLabel.textContent = isHidden ? 'Hide Transcript' : 'Show Transcript';
});

copyBtn.addEventListener('click', async () => {
  if (!currentTranscript) return;

  try {
    await navigator.clipboard.writeText(currentTranscript);
    copyBtn.classList.add('is-copied');
    copyBtnLabel.textContent = 'Copied!';

    if (copyFeedbackTimer) {
      clearTimeout(copyFeedbackTimer);
    }
    copyFeedbackTimer = setTimeout(() => {
      copyBtn.classList.remove('is-copied');
      copyBtnLabel.textContent = 'Copy';
    }, 2000);
  } catch {
    setStatus('Unable to copy to clipboard. You can show the transcript and copy it manually.', 'error');
  }
});

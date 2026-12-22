// Single source of truth for all 5 ad duration options and English speaking-rate targets.
export const DURATION_OPTIONS = [
  { seconds: 10, label: "10s", minWords: 20, maxWords: 25 },
  { seconds: 15, label: "15s", minWords: 30, maxWords: 38 },
  { seconds: 30, label: "30s", minWords: 65, maxWords: 75 },
  { seconds: 45, label: "45s", minWords: 100, maxWords: 110 },
  { seconds: 60, label: "60s (1m)", minWords: 135, maxWords: 150 },
];

export function countWords(text) {
  const clean = (text || "").trim();
  return clean ? clean.split(/\s+/).length : 0;
}

// Average English ad voiceover pace is ~2.4 words per second (~144 WPM).
export function estimateSeconds(words) {
  return words ? Math.max(1, Math.round(words / 2.4)) : 0;
}

export function getDurationMeta(seconds) {
  return DURATION_OPTIONS.find((d) => d.seconds === Number(seconds)) || DURATION_OPTIONS[1];
}

export function getLengthWarning(words, targetSeconds) {
  if (!words) return "";
  const meta = getDurationMeta(targetSeconds);
  if (words < meta.minWords - 4) {
    return `Script is short (${words} words). Aim for ${meta.minWords}–${meta.maxWords} words to fill ${meta.seconds}s naturally.`;
  }
  if (words > meta.maxWords + 8) {
    return `Script is long (${words} words). Aim for ${meta.minWords}–${meta.maxWords} words so it fits ${meta.seconds}s without rushing.`;
  }
  return "";
}

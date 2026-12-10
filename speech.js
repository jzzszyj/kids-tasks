let voicesLoaded = false;

export function speechSupported() {
  return 'speechSynthesis' in window && 'SpeechSynthesisUtterance' in window;
}

export function primeSpeech() {
  if (!speechSupported() || voicesLoaded) return;
  try {
    const voices = window.speechSynthesis.getVoices();
    if (!voices.length) {
      window.speechSynthesis.addEventListener('voiceschanged', () => {
        window.speechSynthesis.getVoices();
      }, { once: true });
    }
    voicesLoaded = true;
  } catch (_) {}
}

function pickVoice() {
  try {
    const voices = window.speechSynthesis.getVoices();
    return voices.find((v) => /^zh[-_]?CN/i.test(v.lang))
      || voices.find((v) => /^zh/i.test(v.lang))
      || null;
  } catch (_) { return null; }
}

export function speak(text, onEnd) {
  if (!speechSupported()) return false;
  try {
    window.speechSynthesis.cancel();
    const utterance = new SpeechSynthesisUtterance(text);
    utterance.lang = 'zh-CN';
    utterance.rate = 0.88;
    utterance.pitch = 1.05;
    const voice = pickVoice();
    if (voice) utterance.voice = voice;
    utterance.onend = () => { if (onEnd) onEnd(); };
    utterance.onerror = () => { if (onEnd) onEnd(); };
    window.speechSynthesis.speak(utterance);
    return true;
  } catch (_) {
    if (onEnd) onEnd();
    return false;
  }
}

export function speakQueue(lines, onItem, onDone) {
  let index = 0;
  const next = () => {
    if (index >= lines.length) { if (onDone) onDone(); return; }
    const current = index;
    if (onItem) onItem(current, lines[current]);
    const finished = speak(lines[current], () => {
      index += 1;
      setTimeout(next, 350);
    });
    if (!finished) { index += 1; setTimeout(next, 350); }
  };
  next();
}

export function stopSpeech() {
  if (!speechSupported()) return;
  try { window.speechSynthesis.cancel(); } catch (_) {}
}

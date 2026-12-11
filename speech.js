let voicesLoaded = false;

/**
 * iOS 中文 TTS 不认多音字语境：「写两行」的「行」常被读成 xíng，正确应读 háng。
 * Web Speech API 不支持 SSML / 拼音注音，没法直接标读音，所以朗读前把易错词
 * 换成同音字（读音完全一样，孩子听到的是对的音）；页面显示仍是原来的任务文字。
 * 以后遇到别的读错的字，在下面加一条 [匹配规则, 替换文本] 即可。
 */
const PRONUNCIATION_FIXES = [
  // 量词「行」(háng)：两行 / 一行 / 三行 / 50行 / 每行 …
  [/([一二三四五六七八九十百千两几每这那\d]+)行/g, '$1航']
];

export function fixPronunciation(text) {
  return PRONUNCIATION_FIXES.reduce(
    (out, [pattern, replacement]) => out.replace(pattern, replacement),
    String(text || '')
  );
}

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
    const utterance = new SpeechSynthesisUtterance(fixPronunciation(text));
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

export function stopSpeech() {
  if (!speechSupported()) return;
  try { window.speechSynthesis.cancel(); } catch (_) {}
}

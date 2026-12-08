// Little sounds made in code. iOS only allows audio after a touch, so unlockAudio()
// must be called from a touch handler first.

let ac = null;
let lastPickup = 0;
let speechPrimed = false;

export const HELP_TEXT = 'No route to destination. Please help';
export const LOW_BATTERY_TEXT = 'Battery low. Returning to charge';

function speech() {
  return typeof window !== 'undefined' && window.speechSynthesis && window.SpeechSynthesisUtterance
    ? window.speechSynthesis
    : null;
}

export function unlockAudio() {
  if (!ac) {
    const AC = window.AudioContext || window.webkitAudioContext;
    if (!AC) return;
    ac = new AC();
  }
  if (ac.state !== 'running') ac.resume(); // iOS uses 'interrupted' after backgrounding
  // iOS only lets a page speak after it has spoken once during a touch.
  const sp = speech();
  if (sp && !speechPrimed) {
    speechPrimed = true;
    sp.speak(new window.SpeechSynthesisUtterance(''));
  }
}

function tone(freq, start, length, volume, type = 'sine') {
  if (!ac) return;
  const t0 = ac.currentTime + start;
  const osc = ac.createOscillator();
  const gain = ac.createGain();
  osc.type = type;
  osc.frequency.setValueAtTime(freq, t0);
  gain.gain.setValueAtTime(0.0001, t0);
  gain.gain.exponentialRampToValueAtTime(volume, t0 + 0.01);
  gain.gain.exponentialRampToValueAtTime(0.0001, t0 + length);
  osc.connect(gain).connect(ac.destination);
  osc.start(t0);
  osc.stop(t0 + length + 0.02);
}

export function playPickup() {
  const now = performance.now();
  if (now - lastPickup < 70) return;
  lastPickup = now;
  tone(900 + Math.random() * 500, 0, 0.05, 0.05);
}

export function playTap() {
  tone(620, 0, 0.08, 0.08, 'triangle');
}

export function playChime() {
  [523.25, 659.25, 783.99, 1046.5].forEach((f, i) => tone(f, i * 0.14, 0.45, 0.12, 'triangle'));
}

// "That won't fit": a soft low two-note step down.
export function playBoop() {
  tone(330, 0, 0.12, 0.09, 'sine');
  tone(247, 0.1, 0.16, 0.09, 'sine');
}

// "Uh-oh": two notes, the second lower.
export function playUhOh() {
  tone(523.25, 0, 0.18, 0.1, 'triangle');
  tone(392, 0.22, 0.3, 0.1, 'triangle');
}

// A door closing or opening: a short low knock.
export function playThunk() {
  tone(140, 0, 0.12, 0.16, 'square');
  tone(95, 0.03, 0.16, 0.12, 'sine');
}

// Say something out loud, where the device can speak.
function say(text) {
  const sp = speech();
  if (!sp) return;
  sp.cancel();
  const u = new window.SpeechSynthesisUtterance(text);
  u.rate = 0.95;
  sp.speak(u);
}

export function speakHelp() {
  say(HELP_TEXT);
}

export function speakLowBattery() {
  say(LOW_BATTERY_TEXT);
}

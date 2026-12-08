// Little sounds made in code. iOS only allows audio after a touch, so unlockAudio()
// must be called from a touch handler first.

let ac = null;
let lastPickup = 0;

export function unlockAudio() {
  if (!ac) {
    const AC = window.AudioContext || window.webkitAudioContext;
    if (!AC) return;
    ac = new AC();
  }
  if (ac.state !== 'running') ac.resume(); // iOS uses 'interrupted' after backgrounding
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

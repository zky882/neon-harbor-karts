// Neon Harbor Karts — all sound is synthesised WebAudio: engine hum that
// tracks speed, item chimes, boost whoosh, ink splat, countdown and fanfare.
'use strict';

const Sound = (() => {
  let ctx = null, engineOsc = null, engineGain = null, muted = false;
  function ensure() {
    if (ctx) { if (ctx.state === 'suspended') ctx.resume(); return true; }
    try {
      ctx = new (window.AudioContext || window.webkitAudioContext)();
      engineOsc = ctx.createOscillator();
      engineOsc.type = 'sawtooth';
      const filter = ctx.createBiquadFilter();
      filter.type = 'lowpass'; filter.frequency.value = 620;
      engineGain = ctx.createGain(); engineGain.gain.value = 0;
      engineOsc.connect(filter).connect(engineGain).connect(ctx.destination);
      engineOsc.start();
      return true;
    } catch (e) { return false; }
  }
  function tone(freq, dur, type = 'sine', vol = 0.16, slideTo = null, delay = 0) {
    if (!ensure() || muted) return;
    const t = ctx.currentTime + delay;
    const o = ctx.createOscillator(), g = ctx.createGain();
    o.type = type; o.frequency.setValueAtTime(freq, t);
    if (slideTo) o.frequency.exponentialRampToValueAtTime(Math.max(30, slideTo), t + dur);
    g.gain.setValueAtTime(vol, t);
    g.gain.exponentialRampToValueAtTime(0.001, t + dur);
    o.connect(g).connect(ctx.destination);
    o.start(t); o.stop(t + dur + 0.02);
  }
  function noise(dur, vol = 0.2, freq = 900, delay = 0) {
    if (!ensure() || muted) return;
    const t = ctx.currentTime + delay;
    const len = Math.floor(ctx.sampleRate * dur);
    const buf = ctx.createBuffer(1, len, ctx.sampleRate);
    const data = buf.getChannelData(0);
    for (let i = 0; i < len; i++) data[i] = (Math.random() * 2 - 1) * (1 - i / len);
    const src = ctx.createBufferSource(); src.buffer = buf;
    const f = ctx.createBiquadFilter(); f.type = 'bandpass'; f.frequency.value = freq;
    const g = ctx.createGain(); g.gain.value = vol;
    src.connect(f).connect(g).connect(ctx.destination);
    src.start(t);
  }
  return {
    unlock() { ensure(); },
    toggleMute() { muted = !muted; if (engineGain) engineGain.gain.value = 0; return muted; },
    get muted() { return muted; },
    engine(speedRatio, boosting) {
      if (!ctx || muted || !engineOsc) return;
      const target = 55 + speedRatio * 165 + (boosting ? 40 : 0);
      engineOsc.frequency.setTargetAtTime(target, ctx.currentTime, 0.06);
      engineGain.gain.setTargetAtTime(speedRatio > 0.01 ? 0.028 + speedRatio * 0.03 : 0, ctx.currentTime, 0.09);
    },
    count(final) { tone(final ? 880 : 440, final ? 0.5 : 0.22, 'square', 0.12); },
    pickup() { tone(880, 0.12, 'sine', 0.16); tone(1318, 0.18, 'sine', 0.16, null, 0.09); },
    shell() { tone(1568, 0.09, 'triangle', 0.12, 2093); },
    boost() { noise(0.7, 0.22, 1400); tone(220, 0.65, 'sawtooth', 0.07, 880); },
    shield() { tone(523, 0.3, 'sine', 0.14, 1046); },
    ink() { noise(0.35, 0.25, 500); tone(300, 0.3, 'sine', 0.14, 90); },
    bump() { noise(0.15, 0.28, 300); tone(120, 0.18, 'square', 0.12, 60); },
    spin() { tone(700, 0.6, 'triangle', 0.14, 140); },
    drift() { noise(0.25, 0.05, 2400); },
    lap(final) { [659, 880, final ? 1318 : 1046].forEach((f, i) => tone(f, 0.22, 'triangle', 0.16, null, i * 0.12)); },
    fanfare(win) {
      const notes = win ? [523, 659, 784, 1046, 784, 1046] : [392, 370, 349, 311];
      notes.forEach((f, i) => tone(f, 0.34, 'triangle', 0.18, null, i * 0.17));
    },
  };
})();

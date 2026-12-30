/**
 * Ultra-Calm Deep-Focus Ambient Music & Cozy Cabin Rain Soundscape (Web Audio API).
 * Zero harsh arpeggios, zero kick drums, zero shrill frequencies —
 * just slow-breathing warm felt-pad chords, sparse soft Rhodes notes, and gentle distant rain.
 */
export function createSoundEngine() {
  let ctx = null;
  let masterGain = null;
  let musicGain = null;
  let rainGain = null;
  let ambientGain = null;
  let isPlaying = false;
  let userMuted = false;
  let chordTimer = null;
  let noteTimer = null;
  let chordIndex = 0;

  // Warm, peaceful low-register deep-focus chord voicings (Dmaj9 -> Bm9 -> Gmaj9 -> Asus2)
  const CHORDS = [
    [146.83, 185.0, 220.0, 277.18, 329.63],   // Dmaj9
    [123.47, 146.83, 185.0, 220.0, 277.18],   // Bm9
    [98.0, 146.83, 185.0, 196.0, 246.94],     // Gmaj9
    [110.0, 146.83, 164.81, 220.0, 277.18],   // A6sus4
  ];

  // Gentle pentatonic felt-piano accent notes (low/mid register, never shrill)
  const SOFT_NOTES = [293.66, 329.63, 369.99, 440.0, 493.88, 554.37];

  function createWarmBrownNoise(audioCtx, seconds = 4) {
    const len = audioCtx.sampleRate * seconds;
    const buffer = audioCtx.createBuffer(1, len, audioCtx.sampleRate);
    const data = buffer.getChannelData(0);
    // Deep, velvety brown noise (ultra-calming for focus & studying)
    let last = 0;
    for (let i = 0; i < len; i++) {
      const white = Math.random() * 2 - 1;
      last = (last + 0.018 * white) / 1.018;
      data[i] = last * 2.8;
    }
    return buffer;
  }

  function initGraph() {
    if (ctx) return;
    const AudioCtx = window.AudioContext || window.webkitAudioContext;
    ctx = new AudioCtx();

    masterGain = ctx.createGain();
    masterGain.gain.value = 0.0001;
    masterGain.connect(ctx.destination);

    // Silky lowpass warmth filter (cuts all harshness above 720 Hz!)
    const warmFilter = ctx.createBiquadFilter();
    warmFilter.type = 'lowpass';
    warmFilter.frequency.value = 720;
    warmFilter.Q.value = 0.4;
    warmFilter.connect(masterGain);

    // Subtle stereo-like delay for lush ambient space
    const delay = ctx.createDelay(1.0);
    delay.delayTime.value = 0.42;
    const delayFb = ctx.createGain();
    delayFb.gain.value = 0.34;
    const delayWet = ctx.createGain();
    delayWet.gain.value = 0.28;

    musicGain = ctx.createGain();
    musicGain.gain.value = 0.52;
    musicGain.connect(warmFilter);
    musicGain.connect(delay);
    delay.connect(delayFb);
    delayFb.connect(delay);
    delay.connect(delayWet);
    delayWet.connect(warmFilter);

    // Cozy warm cabin / distant rain brown-noise bed
    const noiseSrc = ctx.createBufferSource();
    noiseSrc.buffer = createWarmBrownNoise(ctx, 4);
    noiseSrc.loop = true;

    const cozyFilter = ctx.createBiquadFilter();
    cozyFilter.type = 'lowpass';
    cozyFilter.frequency.value = 460;

    ambientGain = ctx.createGain();
    ambientGain.gain.value = 0.09; // Gentle continuous cozy air/road whisper

    noiseSrc.connect(cozyFilter);
    cozyFilter.connect(ambientGain);
    ambientGain.connect(masterGain);

    // Extra gentle rain texture layer during rainstorm
    const rainFilter = ctx.createBiquadFilter();
    rainFilter.type = 'bandpass';
    rainFilter.frequency.value = 820;
    rainFilter.Q.value = 0.45;

    rainGain = ctx.createGain();
    rainGain.gain.value = 0.0;

    noiseSrc.connect(rainFilter);
    rainFilter.connect(rainGain);
    rainGain.connect(masterGain);

    noiseSrc.start();
  }

  // Slow-breathing 9.5-second warm ambient pad chord
  function playCalmChord() {
    if (!ctx || !isPlaying) return;
    const now = ctx.currentTime + 0.05;
    const chord = CHORDS[chordIndex % CHORDS.length];
    chordIndex++;

    const dur = 9.5;
    for (let i = 0; i < chord.length; i++) {
      const freq = chord[i];
      const osc = ctx.createOscillator();
      const g = ctx.createGain();

      // Pure warm sine for bass & upper voices, silky triangle for middle warmth
      osc.type = i === 1 || i === 2 ? 'triangle' : 'sine';
      osc.frequency.setValueAtTime(freq, now);
      osc.detune.setValueAtTime((i - 2) * 3.5, now);

      const peak = i === 0 ? 0.095 : 0.038;
      g.gain.setValueAtTime(0.0001, now);
      g.gain.linearRampToValueAtTime(peak, now + 3.2); // slow dreamy swell
      g.gain.setValueAtTime(peak, now + 5.2);
      g.gain.exponentialRampToValueAtTime(0.0005, now + dur); // smooth crossfade tail

      osc.connect(g);
      g.connect(musicGain);
      osc.start(now);
      osc.stop(now + dur + 0.15);
    }
  }

  // Sparse, delicate felt-piano note every few seconds
  function playGentleAccentNote() {
    if (!ctx || !isPlaying) return;
    if (Math.random() < 0.32) return; // natural breathing silence

    const now = ctx.currentTime + 0.05;
    const freq = SOFT_NOTES[Math.floor(Math.random() * SOFT_NOTES.length)];

    const osc = ctx.createOscillator();
    const g = ctx.createGain();
    osc.type = 'sine';
    osc.frequency.setValueAtTime(freq, now);

    g.gain.setValueAtTime(0.0001, now);
    g.gain.linearRampToValueAtTime(0.026, now + 0.14);
    g.gain.exponentialRampToValueAtTime(0.0004, now + 3.4);

    osc.connect(g);
    g.connect(musicGain);
    osc.start(now);
    osc.stop(now + 3.5);
  }

  function start() {
    initGraph();
    if (ctx.state === 'suspended') {
      ctx.resume().catch(() => {});
    }
    isPlaying = true;
    userMuted = false;

    const now = ctx.currentTime;
    masterGain.gain.cancelScheduledValues(now);
    masterGain.gain.setTargetAtTime(0.55, now, 0.8);

    if (!chordTimer) {
      playCalmChord();
      chordTimer = setInterval(playCalmChord, 7800); // overlaps softly every 7.8s
    }
    if (!noteTimer) {
      noteTimer = setInterval(playGentleAccentNote, 2900);
    }
    return ctx.state === 'running';
  }

  function tryAutoStart(onRunning) {
    try {
      initGraph();
      ctx.onstatechange = () => {
        if (ctx && ctx.state === 'running' && isPlaying && onRunning) {
          onRunning(true);
        }
      };
      start();
      if (ctx.state === 'running' && onRunning) {
        onRunning(true);
      } else {
        ctx
          .resume()
          .then(() => {
            if (ctx && ctx.state === 'running' && isPlaying && onRunning) {
              onRunning(true);
            }
          })
          .catch(() => {});
      }
    } catch {
      // Autoplay blocked until first gesture
    }
  }

  function stop() {
    isPlaying = false;
    userMuted = true;
    if (chordTimer) {
      clearInterval(chordTimer);
      chordTimer = null;
    }
    if (noteTimer) {
      clearInterval(noteTimer);
      noteTimer = null;
    }
    if (ctx && masterGain) {
      const now = ctx.currentTime;
      masterGain.gain.cancelScheduledValues(now);
      masterGain.gain.setTargetAtTime(0.0001, now, 0.25);
    }
  }

  function toggle() {
    if (isPlaying) {
      stop();
      return false;
    }
    start();
    return true;
  }

  function update({ rainOpacity = 0 }) {
    if (!ctx || !isPlaying) return;
    const now = ctx.currentTime;
    if (rainGain) {
      rainGain.gain.setTargetAtTime(rainOpacity * 0.16, now, 0.4);
    }
  }

  function isActive() {
    return isPlaying;
  }

  function wasUserMuted() {
    return userMuted;
  }

  return { start, tryAutoStart, stop, toggle, update, isActive, wasUserMuted };
}

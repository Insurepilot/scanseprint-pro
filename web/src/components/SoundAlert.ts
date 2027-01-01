/**
 * PrintPay Web Audio Sound Engine (100% synthesized — zero MP3 downloads!)
 *  - playNewOrderChime(): gentle two-tone chime when a new customer order arrives
 *  - playPrinterStartSound(): realistic servo whir + paper-feed stepper tick
 *  - playPrintDoneSound(): crisp 3-note triumph chime when printing finishes
 */

function getCtx(): AudioContext | null {
  try {
    const AudioCtx =
      window.AudioContext ||
      (window as unknown as { webkitAudioContext: typeof AudioContext })
        .webkitAudioContext;
    if (!AudioCtx) return null;
    return new AudioCtx();
  } catch {
    return null;
  }
}

export function playNewOrderChime() {
  const ctx = getCtx();
  if (!ctx) return;
  try {
    const now = ctx.currentTime;
    [659.25, 880].forEach((freq, idx) => {
      const osc = ctx.createOscillator();
      const gain = ctx.createGain();
      osc.type = 'sine';
      osc.frequency.setValueAtTime(freq, now + idx * 0.14);
      gain.gain.setValueAtTime(0.001, now + idx * 0.14);
      gain.gain.exponentialRampToValueAtTime(0.18, now + idx * 0.14 + 0.02);
      gain.gain.exponentialRampToValueAtTime(0.001, now + idx * 0.14 + 0.35);
      osc.connect(gain);
      gain.connect(ctx.destination);
      osc.start(now + idx * 0.14);
      osc.stop(now + idx * 0.14 + 0.36);
    });
  } catch {
    // ignore autoplay restriction
  }
}

export function playPrinterStartSound() {
  const ctx = getCtx();
  if (!ctx) return;
  try {
    const now = ctx.currentTime;

    // 1. Soft servo whir ramp up (like inkjet/laser warming & pulling paper)
    const servo = ctx.createOscillator();
    const servoGain = ctx.createGain();
    servo.type = 'sawtooth';
    servo.frequency.setValueAtTime(110, now);
    servo.frequency.exponentialRampToValueAtTime(240, now + 0.25);
    servo.frequency.exponentialRampToValueAtTime(180, now + 0.55);

    const filter = ctx.createBiquadFilter();
    filter.type = 'bandpass';
    filter.frequency.setValueAtTime(320, now);
    filter.Q.setValueAtTime(2.5, now);

    servoGain.gain.setValueAtTime(0.001, now);
    servoGain.gain.exponentialRampToValueAtTime(0.08, now + 0.05);
    servoGain.gain.exponentialRampToValueAtTime(0.05, now + 0.45);
    servoGain.gain.exponentialRampToValueAtTime(0.001, now + 0.6);

    servo.connect(filter);
    filter.connect(servoGain);
    servoGain.connect(ctx.destination);
    servo.start(now);
    servo.stop(now + 0.62);

    // 2. Two crisp carriage stepper ticks
    [0.2, 0.36].forEach((offset) => {
      const tick = ctx.createOscillator();
      const tickGain = ctx.createGain();
      tick.type = 'square';
      tick.frequency.setValueAtTime(620, now + offset);
      tick.frequency.exponentialRampToValueAtTime(260, now + offset + 0.04);
      tickGain.gain.setValueAtTime(0.05, now + offset);
      tickGain.gain.exponentialRampToValueAtTime(0.001, now + offset + 0.045);
      tick.connect(tickGain);
      tickGain.connect(ctx.destination);
      tick.start(now + offset);
      tick.stop(now + offset + 0.05);
    });
  } catch {
    // ignore autoplay restriction
  }
}

export function playPrintDoneSound() {
  const ctx = getCtx();
  if (!ctx) return;
  try {
    const now = ctx.currentTime;
    [523.25, 659.25, 783.99, 1046.5].forEach((freq, i) => {
      const osc = ctx.createOscillator();
      const gain = ctx.createGain();
      osc.type = 'triangle';
      osc.frequency.setValueAtTime(freq, now + i * 0.09);
      gain.gain.setValueAtTime(0.001, now + i * 0.09);
      gain.gain.exponentialRampToValueAtTime(0.16, now + i * 0.09 + 0.02);
      gain.gain.exponentialRampToValueAtTime(0.001, now + i * 0.09 + 0.32);
      osc.connect(gain);
      gain.connect(ctx.destination);
      osc.start(now + i * 0.09);
      osc.stop(now + i * 0.09 + 0.35);
    });
  } catch {
    // ignore autoplay restriction
  }
}

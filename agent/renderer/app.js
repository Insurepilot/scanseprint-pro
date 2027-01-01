const el = (id) => document.getElementById(id);

function renderLogs(logs) {
  const box = el('logBox');
  box.innerHTML = (logs || [])
    .map((l) => `<div class="log-line ${l.level}">[${l.time}] ${l.message}</div>`)
    .join('');
}

function playPrinterStartSound() {
  try {
    const Ctx = window.AudioContext || window.webkitAudioContext;
    if (!Ctx) return;
    const ctx = new Ctx();
    const now = ctx.currentTime;
    const servo = ctx.createOscillator();
    const filter = ctx.createBiquadFilter();
    const g = ctx.createGain();
    servo.type = 'sawtooth';
    servo.frequency.setValueAtTime(110, now);
    servo.frequency.exponentialRampToValueAtTime(240, now + 0.25);
    servo.frequency.exponentialRampToValueAtTime(180, now + 0.55);
    filter.type = 'bandpass';
    filter.frequency.setValueAtTime(320, now);
    filter.Q.setValueAtTime(2.5, now);
    g.gain.setValueAtTime(0.001, now);
    g.gain.exponentialRampToValueAtTime(0.11, now + 0.05);
    g.gain.exponentialRampToValueAtTime(0.06, now + 0.45);
    g.gain.exponentialRampToValueAtTime(0.001, now + 0.62);
    servo.connect(filter);
    filter.connect(g);
    g.connect(ctx.destination);
    servo.start(now);
    servo.stop(now + 0.64);
    [0.2, 0.36].forEach((offset) => {
      const t = ctx.createOscillator();
      const tg = ctx.createGain();
      t.type = 'square';
      t.frequency.setValueAtTime(620, now + offset);
      t.frequency.exponentialRampToValueAtTime(260, now + offset + 0.04);
      tg.gain.setValueAtTime(0.06, now + offset);
      tg.gain.exponentialRampToValueAtTime(0.001, now + offset + 0.045);
      t.connect(tg);
      tg.connect(ctx.destination);
      t.start(now + offset);
      t.stop(now + offset + 0.05);
    });
  } catch {}
}

function playDoneChime() {
  try {
    const Ctx = window.AudioContext || window.webkitAudioContext;
    if (!Ctx) return;
    const ctx = new Ctx();
    const now = ctx.currentTime;
    [523.25, 659.25, 783.99, 1046.5].forEach((freq, i) => {
      const osc = ctx.createOscillator();
      const g = ctx.createGain();
      osc.type = 'triangle';
      osc.frequency.setValueAtTime(freq, now + i * 0.09);
      g.gain.setValueAtTime(0.001, now + i * 0.09);
      g.gain.exponentialRampToValueAtTime(0.16, now + i * 0.09 + 0.02);
      g.gain.exponentialRampToValueAtTime(0.001, now + i * 0.09 + 0.32);
      osc.connect(g);
      g.connect(ctx.destination);
      osc.start(now + i * 0.09);
      osc.stop(now + i * 0.09 + 0.35);
    });
  } catch {}
}

let prevPrintStatus = 'idle';

function renderPrintState(st) {
  if (!st) return;
  const stage = el('printerStage');
  stage.className = `printer-stage ${st.status || 'idle'}`;
  el('stageOrderTag').textContent = st.orderNo || '---';
  el('stageLcdState').textContent =
    st.status === 'printing' ? '●RUN' : st.status === 'printed' ? '✓OK' : 'RDY';
  el('stageLabel').textContent = st.label || 'Ready';
  el('stageProgress').style.width = `${st.progress || 0}%`;
  el('printedCount').textContent = String(st.printedCount || 0);
  el('stageKicker').textContent =
    st.status === 'printing'
      ? '⚡ 3D PRINTING LIVE'
      : st.status === 'printed'
      ? '✓ SHEET SAVED & READY'
      : '3D PRINT ENGINE READY';
  const pill = el('stageStepPill');
  if (pill) {
    const p = Number(st.progress || 0);
    pill.textContent =
      st.status === 'printed'
        ? 'DONE'
        : st.status !== 'printing'
        ? 'IDLE'
        : p < 30
        ? 'SPOOLING'
        : p < 65
        ? 'LASER PASS'
        : 'FEED OUT';
  }

  if (prevPrintStatus !== 'printing' && st.status === 'printing') {
    playPrinterStartSound();
  } else if (prevPrintStatus === 'printing' && st.status === 'printed') {
    playDoneChime();
  }
  prevPrintStatus = st.status || 'idle';
}

function populateSelect(selectEl, printers, selectedValue) {
  const opts = (printers || []).map(
    (p) => `<option value="${p}" ${p === selectedValue ? 'selected' : ''}>${p}</option>`
  );
  selectEl.innerHTML = opts.join('');
}

function renderState(state) {
  const { config, printers, logs, paired, printState } = state;
  renderLogs(logs);
  if (printState) renderPrintState(printState);

  const dot = el('statusDot');
  if (!paired) {
    dot.className = 'dot offline';
    el('statusSubtitle').textContent = 'Not paired yet (Demo Print still works!)';
    el('pairSection').classList.remove('hidden');
    el('connectedSection').classList.add('hidden');
    el('serverUrl').value = config.serverUrl || 'https://scanseprint-pro.vercel.app';
    el('deviceName').value = config.deviceName || 'Counter PC';
  } else {
    dot.className = config.paused ? 'dot paused' : 'dot online';
    el('statusSubtitle').textContent = config.paused ? 'Paused' : 'Live sync every 3s';
    el('pairSection').classList.add('hidden');
    el('connectedSection').classList.remove('hidden');
    el('shopTitle').textContent = config.shopName || 'Connected Shop';
    el('serverHint').textContent = config.serverUrl;
    el('pauseBtn').textContent = config.paused ? 'Resume' : 'Pause';
    el('autoPrintCheck').checked = config.autoPrintEnabled !== false;
    el('startupCheck').checked = Boolean(config.launchOnStartup);

    populateSelect(el('mapBw'), printers, config.printerMap?.bw);
    populateSelect(el('mapColor'), printers, config.printerMap?.color);
    populateSelect(el('mapA3'), printers, config.printerMap?.a3);
  }
}

window.agentApi.onState(renderState);
window.agentApi.onLog(renderLogs);
window.agentApi.onPrintState(renderPrintState);

window.agentApi.getState().then(renderState);

el('demoPrintBtn').addEventListener('click', () => window.agentApi.demoPrint());
el('openFolderBtn').addEventListener('click', () => window.agentApi.openOutputFolder());
el('lastFileBtn').addEventListener('click', () => window.agentApi.openLastOutput());

el('pairBtn').addEventListener('click', async () => {
  el('pairError').textContent = '';
  try {
    await window.agentApi.pair({
      serverUrl: el('serverUrl').value.trim(),
      deviceName: el('deviceName').value.trim(),
      code: el('pairCode').value.trim(),
    });
  } catch (err) {
    el('pairError').textContent = err.message || 'Pairing failed';
  }
});

el('pauseBtn').addEventListener('click', async () => {
  const st = await window.agentApi.getState();
  await window.agentApi.saveSettings({ paused: !st.config.paused });
});

el('pollBtn').addEventListener('click', () => window.agentApi.pollNow());
el('refreshPrintersBtn').addEventListener('click', () => window.agentApi.refreshPrinters());
el('unpairBtn').addEventListener('click', () => window.agentApi.unpair());

el('saveMapBtn').addEventListener('click', async () => {
  await window.agentApi.saveSettings({
    printerMap: {
      bw: el('mapBw').value,
      color: el('mapColor').value,
      a3: el('mapA3').value,
    },
    autoPrintEnabled: el('autoPrintCheck').checked,
    launchOnStartup: el('startupCheck').checked,
  });
});

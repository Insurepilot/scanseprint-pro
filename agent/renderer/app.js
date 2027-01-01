const el = (id) => document.getElementById(id);

function renderLogs(logs) {
  const box = el('logBox');
  box.innerHTML = (logs || [])
    .map((l) => `<div class="log-line ${l.level}">[${l.time}] ${l.message}</div>`)
    .join('');
}

function renderPrintState(st) {
  if (!st) return;
  const stage = el('printerStage');
  stage.className = `printer-stage ${st.status || 'idle'}`;
  el('stageOrderTag').textContent = st.orderNo || 'STANDBY';
  el('stageLabel').textContent = st.label || 'Ready';
  el('stageProgress').style.width = `${st.progress || 0}%`;
  el('printedCount').textContent = String(st.printedCount || 0);
  el('stageKicker').textContent =
    st.status === 'printing'
      ? '⚡ PRINTING LIVE'
      : st.status === 'printed'
      ? '✓ PRINT COMPLETE'
      : '3D VIRTUAL ENGINE READY';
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

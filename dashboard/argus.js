/* ARGUS v0 — mock PE chatter + tracking supervisor UI */
(function () {
  const $ = (id) => document.getElementById(id);
  const api = window.argusAPI || window.electronAPI || {};

  const state = {
    connected: false,
    bridge: 'mock',
    lastAnomalies: [],
    lastBaselineStamp: '',
    tick: 0,
    pes: [
      { tag: 'PE55_P', area: 'MERGE5', role: 'exit+jam', chatter: 0.12, clear: true },
      { tag: 'PE66_P', area: 'MERGE5', role: 'exit', chatter: 0.08, clear: true },
      { tag: 'EZPE56_F', area: 'MERGE5', role: 'full', chatter: 0.41, clear: false },
      { tag: 'PE87_P', area: 'MERGE5', role: 'exit', chatter: 0.05, clear: true },
      { tag: 'PE708_F', area: 'MERGE5', role: 'full', chatter: 0.62, clear: false },
    ],
    track: {
      lagMs: 12,
      divertScore: 0.94,
      nearMissJams: 1,
      encOk: true,
    },
    advisories: [],
  };

  function logAdvisory(level, msg) {
    const ts = new Date().toLocaleTimeString();
    state.advisories.unshift({ ts, level, msg });
    state.advisories = state.advisories.slice(0, 40);
    renderAdvisories();
  }

  function renderPes() {
    const host = $('pe-list');
    if (!host) return;
    host.innerHTML = state.pes
      .map((p) => {
        const pct = Math.round(Math.min(1, p.chatter) * 100);
        const hot = p.chatter >= 0.35;
        return `<div class="rounded-lg border ${hot ? 'border-amber-800/60 bg-amber-950/20' : 'border-slate-800'} px-2.5 py-2">
          <div class="flex items-center gap-2 text-[11px]">
            <span class="mono ${hot ? 'text-amber-300' : 'text-cyan-300'}">${escapeHtml(p.tag)}</span>
            <span class="text-slate-600">${escapeHtml(p.area)}</span>
            <span class="ml-auto text-[9px] text-slate-500">${escapeHtml(p.role)}</span>
            <span class="mono text-[10px] ${p.clear ? 'text-emerald-400' : 'text-rose-400'}">${p.clear ? 'CLEAR' : 'BLOCK'}</span>
          </div>
          <div class="mt-1.5 flex items-center gap-2">
            <div class="chatter-bar flex-1"><span style="width:${pct}%"></span></div>
            <span class="mono text-[10px] text-slate-500 w-10 text-right">${pct}%</span>
          </div>
        </div>`;
      })
      .join('');
    const hotN = state.pes.filter((p) => p.chatter >= 0.35).length;
    if ($('chatter-summary')) {
      $('chatter-summary').textContent = hotN ? `${hotN} eye(s) chattering` : 'stable';
    }
  }

  function renderTrack() {
    const host = $('track-stats');
    if (!host) return;
    const t = state.track;
    const cells = [
      ['Lag', `${t.lagMs} ms`, t.lagMs > 40 ? 'text-amber-300' : 'text-emerald-300'],
      ['Divert score', t.divertScore.toFixed(2), t.divertScore < 0.85 ? 'text-amber-300' : 'text-emerald-300'],
      ['Near-miss jam', String(t.nearMissJams), t.nearMissJams > 0 ? 'text-amber-300' : 'text-slate-300'],
      ['Encoder', t.encOk ? 'OK' : 'FAULT', t.encOk ? 'text-emerald-300' : 'text-rose-400'],
    ];
    host.innerHTML = cells
      .map(
        ([k, v, cls]) => `
      <div class="bg-[#070b12] border border-slate-800 rounded-lg px-2 py-2">
        <div class="text-[9px] text-slate-500">${k}</div>
        <div class="text-sm font-semibold mono ${cls}">${v}</div>
      </div>`
      )
      .join('');
  }

  function renderAdvisories() {
    const host = $('advisory-log');
    if (!host) return;
    if (!state.advisories.length) {
      host.innerHTML = `<div class="text-slate-600">No advisories yet — Connect or Sim tick.</div>`;
      return;
    }
    host.innerHTML = state.advisories
      .map((a) => {
        const color =
          a.level === 'warn' ? 'text-amber-400' : a.level === 'ok' ? 'text-emerald-400' : 'text-cyan-400';
        return `<div class="border border-slate-800/80 rounded-lg px-2 py-1.5">
          <span class="mono text-slate-600">${escapeHtml(a.ts)}</span>
          <span class="${color} ml-1">${escapeHtml(a.level)}</span>
          <div class="text-slate-400">${escapeHtml(a.msg)}</div>
        </div>`;
      })
      .join('');
  }

  function escapeHtml(s) {
    return String(s ?? '')
      .replace(/&/g, '&amp;')
      .replace(/</g, '&lt;')
      .replace(/>/g, '&gt;')
      .replace(/"/g, '&quot;');
  }

  function simTick() {
    state.tick += 1;
    state.pes.forEach((p) => {
      const jitter = (Math.random() - 0.45) * 0.08;
      p.chatter = Math.max(0.02, Math.min(0.95, p.chatter + jitter));
      if (Math.random() < p.chatter * 0.15) p.clear = !p.clear;
    });
    state.track.lagMs = Math.max(4, Math.round(state.track.lagMs + (Math.random() - 0.5) * 6));
    state.track.divertScore = Math.max(
      0.7,
      Math.min(0.99, state.track.divertScore + (Math.random() - 0.5) * 0.02)
    );
    if (Math.random() < 0.12) state.track.nearMissJams += 1;

    const hot = state.pes.filter((p) => p.chatter >= 0.45);
    hot.forEach((p) => {
      logAdvisory(
        'warn',
        `${p.tag} chatter ${(p.chatter * 100).toFixed(0)}% — check alignment / cable / Full vs Product role`
      );
    });
    if (state.track.lagMs > 35) {
      logAdvisory('warn', `Tracking lag ${state.track.lagMs} ms — review encoder / divert timing`);
    }
    renderPes();
    renderTrack();
  }

  function setConnected(on, label) {
    state.connected = on;
    const pill = $('mode-pill');
    const bridge = state.bridge || 'mock';
    if (pill) {
      pill.textContent = on ? `${bridge.toUpperCase()} · connected` : `${bridge.toUpperCase()} · offline`;
      pill.classList.toggle('live', on);
      pill.classList.toggle('mock', !on || bridge === 'mock');
    }
    if (on) logAdvisory('ok', label || `Connected ${bridge} · site ${$('conn-site')?.value || '—'}`);
  }

  function bridgeOpts() {
    const bridge = $('conn-bridge')?.value || 'mock';
    state.bridge = bridge;
    return {
      bridge,
      site: $('conn-site')?.value || '',
      statusPath: $('conn-status-path')?.value || '',
      mode: 'perfect',
    };
  }

  $('conn-bridge')?.addEventListener('change', () => {
    const b = $('conn-bridge')?.value || 'mock';
    state.bridge = b;
    const wrap = $('fio-path-wrap');
    if (wrap) wrap.classList.toggle('hidden', b !== 'fio' && b !== 'file');
  });

  $('btn-min')?.addEventListener('click', () => api.minimize?.());
  $('btn-max')?.addEventListener('click', () => api.maximize?.());
  $('btn-close')?.addEventListener('click', () => api.close?.());
  $('btn-connect')?.addEventListener('click', async () => {
    const opts = bridgeOpts();
    if (typeof api.bridgeConnect !== 'function') {
      setConnected(true, 'UI-only connect (restart ARGUS for bridge IPC)');
      return;
    }
    const res = await api.bridgeConnect(opts);
    if (!res?.ok) {
      logAdvisory('warn', res?.error || res?.message || 'Connect failed');
      return;
    }
    setConnected(true, res.message || `Connected ${opts.bridge}`);
  });
  $('btn-sim-tick')?.addEventListener('click', () => {
    if (!state.connected) setConnected(true);
    simTick();
  });
  $('btn-open-siteforge')?.addEventListener('click', () => api.openSister?.('siteforge'));
  $('btn-open-prism')?.addEventListener('click', () => api.openSister?.('prism'));

  async function refreshBaselines() {
    if (typeof api.baselineList !== 'function') return;
    const site = $('conn-site')?.value || '';
    const res = await api.baselineList({ site });
    const host = $('baseline-list');
    if (!res?.ok) {
      if ($('baseline-status')) $('baseline-status').textContent = res?.error || 'List failed';
      return;
    }
    const items = res.baselines || [];
    if ($('baseline-status')) {
      $('baseline-status').textContent = items.length
        ? `Latest: ${items[0].site} · ${items[0].stamp} · ${items[0].metric_count} metrics`
        : 'No baseline yet — run assessment under perfect conditions.';
    }
    if (host) {
      host.innerHTML = items.slice(0, 6).map((b) =>
        `<div class="border border-slate-800 rounded px-1.5 py-1">
          <span class="text-cyan-500">${escapeHtml(b.stamp || '')}</span>
          <span class="text-slate-600"> · ${escapeHtml(b.label || '')} · ${b.metric_count || 0} metrics</span>
        </div>`
      ).join('') || '';
    }
  }

  function applyAnomalyResults(res, title) {
    const n = res.anomaly_count || 0;
    state.lastAnomalies = res.anomalies || [];
    state.lastBaselineStamp = res.baseline_stamp || state.lastBaselineStamp;
    if ($('btn-explain')) $('btn-explain').disabled = !state.lastAnomalies.length;
    logAdvisory(n ? 'warn' : 'ok', `${title}: ${n} abnormalit(ies) vs ${res.baseline_stamp || 'baseline'}`);
    state.lastAnomalies.slice(0, 8).forEach((a) => logAdvisory('warn', `${a.tag}: ${a.message}`));
    if ($('baseline-status')) {
      $('baseline-status').textContent = `${title} · ${n} anomalies vs ${res.baseline_stamp || '—'}`;
    }
    const peHit = state.lastAnomalies.find((a) => (a.domain || '') === 'photoeye');
    if (peHit) {
      const peName = String(peHit.tag || '').split('.')[0];
      state.pes.forEach((p) => {
        if (p.tag === peName || String(peHit.tag).includes(p.tag)) p.chatter = Math.max(p.chatter, 0.55);
      });
      renderPes();
    }
  }

  $('btn-assess')?.addEventListener('click', async () => {
    const opts = bridgeOpts();
    const useBridge = typeof api.bridgeCaptureFreeze === 'function';
    if ($('baseline-status')) {
      $('baseline-status').textContent = `Capturing assessment via ${opts.bridge}…`;
    }
    logAdvisory('info', `Assessment capture (${opts.bridge}) for ${opts.site || 'site'} — freeze baseline`);
    let res;
    if (useBridge) {
      res = await api.bridgeCaptureFreeze({
        ...opts,
        seconds: opts.bridge === 'mock' ? 8 : 20,
        hz: 5,
        label: 'commissioning',
      });
    } else if (typeof api.baselineAssess === 'function') {
      res = await api.baselineAssess({ site: opts.site, label: 'commissioning' });
    } else {
      logAdvisory('warn', 'Bridge API missing — restart ARGUS');
      return;
    }
    if (!res?.ok) {
      logAdvisory('warn', res?.error || res?.message || 'Assessment failed');
      if ($('baseline-status')) $('baseline-status').textContent = res?.error || 'Failed';
      return;
    }
    const b = res.baseline || {};
    state.lastBaselineStamp = b.stamp || '';
    logAdvisory('ok', res.message || `Baseline frozen · ${b.metric_count || 0} metrics`);
    if ($('baseline-status')) {
      $('baseline-status').textContent =
        `Frozen ${b.stamp} · ${b.metric_count} metrics · bridge ${opts.bridge}`;
    }
    setConnected(true, res.bridge?.message);
    refreshBaselines();
  });

  $('btn-observe')?.addEventListener('click', async () => {
    if (typeof api.baselineCompare !== 'function') {
      logAdvisory('warn', 'Observe needs baseline compare API — restart ARGUS');
      return;
    }
    const site = $('conn-site')?.value || '';
    // For now observe uses compare without forced drift (mock perfect) —
    // FIO live compare will use capture window in next iteration.
    if ($('baseline-status')) $('baseline-status').textContent = 'Observe cycle vs baseline…';
    const res = await api.baselineCompare({ site, drift: false });
    if (!res?.ok) {
      logAdvisory('warn', res?.error || 'Observe failed — freeze a baseline first');
      return;
    }
    applyAnomalyResults(res, 'Observe');
  });

  $('btn-compare-drift')?.addEventListener('click', async () => {
    if (typeof api.baselineCompare !== 'function') {
      logAdvisory('warn', 'Compare API missing — restart ARGUS');
      return;
    }
    const site = $('conn-site')?.value || '';
    if ($('baseline-status')) $('baseline-status').textContent = 'Comparing vs baseline (demo drift)…';
    const res = await api.baselineCompare({ site, drift: true });
    if (!res?.ok) {
      logAdvisory('warn', res?.error || 'Compare failed — run assessment first');
      return;
    }
    applyAnomalyResults(res, 'Drift demo');
  });

  $('btn-explain')?.addEventListener('click', async () => {
    if (typeof api.adviseExplain !== 'function') {
      logAdvisory('warn', 'Advise API missing — restart ARGUS');
      return;
    }
    if (!state.lastAnomalies.length) {
      logAdvisory('warn', 'No anomalies yet — Observe or Drift demo first');
      return;
    }
    logAdvisory('info', 'Asking SpaceXAI to explain anomalies (coach only — no PLC writes)…');
    const res = await api.adviseExplain({
      anomalies: state.lastAnomalies,
      site: $('conn-site')?.value || '',
      baselineStamp: state.lastBaselineStamp,
    });
    if (!res?.ok) {
      logAdvisory('warn', res?.error || 'Explain failed');
      return;
    }
    logAdvisory('ok', `Advisories via ${res.mode || '?'}${res.note ? ` — ${res.note}` : ''}`);
    (res.advisories || []).forEach((a) => {
      const checks = (a.checks || []).slice(0, 3).join('; ');
      logAdvisory(
        a.severity === 'warn' ? 'warn' : 'info',
        `${a.tag || ''}: ${a.summary || ''}${checks ? ` · checks: ${checks}` : ''}`
      );
    });
  });

  function tickClock() {
    if ($('clock')) $('clock').textContent = new Date().toLocaleString();
  }
  setInterval(tickClock, 1000);
  tickClock();
  renderPes();
  renderTrack();
  renderAdvisories();
  refreshBaselines();
  logAdvisory(
    'info',
    'ARGUS Phase 1: Run assessment under perfect conditions → freeze baseline → Compare finds abnormalities.'
  );
})();

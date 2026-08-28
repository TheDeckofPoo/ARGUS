/* ARGUS v0 — mock PE chatter + tracking supervisor UI */
(function () {
  const $ = (id) => document.getElementById(id);
  const api = window.argusAPI || window.electronAPI || {};

  const state = {
    connected: false,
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

  function setConnected(on) {
    state.connected = on;
    const pill = $('mode-pill');
    if (pill) {
      pill.textContent = on ? 'MOCK · connected' : 'MOCK · offline';
      pill.classList.toggle('live', on);
      pill.classList.toggle('mock', !on);
    }
    if (on) logAdvisory('ok', `Connected mock bridge · site ${$('conn-site')?.value || '—'}`);
  }

  $('btn-min')?.addEventListener('click', () => api.minimize?.());
  $('btn-max')?.addEventListener('click', () => api.maximize?.());
  $('btn-close')?.addEventListener('click', () => api.close?.());
  $('btn-connect')?.addEventListener('click', () => setConnected(true));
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

  $('btn-assess')?.addEventListener('click', async () => {
    if (typeof api.baselineAssess !== 'function') {
      logAdvisory('warn', 'Baseline API missing — restart ARGUS desktop app');
      return;
    }
    const site = $('conn-site')?.value || 'MSCRENO_MSCRENOSHIP';
    if ($('baseline-status')) $('baseline-status').textContent = 'Running assessment (mock perfect conditions)…';
    logAdvisory('info', `Assessment started for ${site} — perfect-condition baseline capture`);
    const res = await api.baselineAssess({ site, label: 'commissioning' });
    if (!res?.ok) {
      logAdvisory('warn', res?.error || 'Assessment failed');
      if ($('baseline-status')) $('baseline-status').textContent = res?.error || 'Failed';
      return;
    }
    const b = res.baseline || {};
    logAdvisory(
      'ok',
      res.message || `Baseline frozen · ${b.metric_count || 0} metrics · ${b.stamp || ''}`
    );
    if ($('baseline-status')) {
      $('baseline-status').textContent =
        `Frozen ${b.stamp} · ${b.metric_count} metrics · ${(res.watchlist || {}).tag_count || '?'} tags watched`;
    }
    setConnected(true);
    refreshBaselines();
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
    const n = res.anomaly_count || 0;
    logAdvisory(n ? 'warn' : 'ok', `Vs baseline ${res.baseline_stamp}: ${n} abnormalit(ies)`);
    (res.anomalies || []).slice(0, 8).forEach((a) => {
      logAdvisory('warn', `${a.tag}: ${a.message}`);
    });
    if ($('baseline-status')) {
      $('baseline-status').textContent = `Compare done · ${n} anomalies vs ${res.baseline_stamp}`;
    }
    // Reflect a hot PE in the sample panel when anomalies mention PE
    const peHit = (res.anomalies || []).find((a) => (a.domain || '') === 'photoeye');
    if (peHit) {
      const peName = String(peHit.tag || '').split('.')[0];
      state.pes.forEach((p) => {
        if (p.tag === peName || peHit.tag.includes(p.tag)) p.chatter = Math.max(p.chatter, 0.55);
      });
      renderPes();
    }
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

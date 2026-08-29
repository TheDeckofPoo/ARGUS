/* ARGUS v0 — mock PE chatter + tracking supervisor UI */
(function () {
  const $ = (id) => document.getElementById(id);
  const api = window.argusAPI || window.electronAPI || {};

  const state = {
    connected: false,
    bridge: 'mock',
    lastAnomalies: [],
    lastBaselineStamp: '',
    lastCompareCount: 0,
    tick: 0,
    // Empty until a real compare — old hardcoded PEs looked like "activity" but meant nothing
    pes: [],
    track: {
      lagMs: 0,
      divertScore: 1,
      nearMissJams: 0,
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
    if (!state.pes.length) {
      host.innerHTML = `<div class="rounded-lg border border-zinc-800 px-3 py-4 text-[11px] text-zinc-500 leading-relaxed">
        No live residuals yet.<br><br>
        <span class="text-zinc-400">1)</span> Capture assessment · freeze baseline<br>
        <span class="text-zinc-400">2)</span> Click <span class="text-orange-300">Demo drift compare</span> to see abnormalities<br>
        <span class="text-zinc-400">3)</span> Then <span class="text-sky-300">Explain anomalies</span>
      </div>`;
      if ($('chatter-summary')) $('chatter-summary').textContent = 'waiting';
      return;
    }
    host.innerHTML = state.pes
      .map((p) => {
        const pct = Math.round(Math.min(1, p.chatter) * 100);
        const hot = p.chatter >= 0.35 || p.status === 'anomaly';
        return `<div class="rounded-lg border ${hot ? 'border-orange-700/60 bg-orange-950/25' : 'border-emerald-800/50 bg-emerald-950/20'} px-2.5 py-2">
          <div class="flex items-center gap-2 text-[11px]">
            <span class="mono ${hot ? 'text-orange-300' : 'text-emerald-300'}">${escapeHtml(p.tag)}</span>
            <span class="text-zinc-600">${escapeHtml(p.domain || p.area || '')}</span>
            <span class="ml-auto text-[9px] ${hot ? 'text-orange-400' : 'text-emerald-400'}">${hot ? 'ANOMALY' : 'OK'}</span>
          </div>
          <div class="mt-1 text-[9px] text-zinc-500 truncate" title="${escapeHtml(p.detail || '')}">${escapeHtml(p.detail || p.role || '')}</div>
          <div class="mt-1.5 flex items-center gap-2">
            <div class="chatter-bar flex-1"><span style="width:${pct}%"></span></div>
            <span class="mono text-[10px] text-zinc-500 w-10 text-right">${pct}%</span>
          </div>
        </div>`;
      })
      .join('');
    const hotN = state.pes.filter((p) => p.chatter >= 0.35 || p.status === 'anomaly').length;
    if ($('chatter-summary')) {
      $('chatter-summary').textContent = hotN ? `${hotN} abnormal` : `${state.pes.length} OK vs baseline`;
    }
  }

  function renderTrack() {
    const host = $('track-stats');
    if (!host) return;
    const t = state.track;
    const cells = [
      ['Lag', `${t.lagMs} ms`, t.lagMs > 40 ? 'text-orange-300' : 'text-emerald-300'],
      ['Divert score', t.divertScore.toFixed(2), t.divertScore < 0.85 ? 'text-orange-300' : 'text-emerald-300'],
      ['Near-miss jam', String(t.nearMissJams), t.nearMissJams > 0 ? 'text-orange-300' : 'text-zinc-300'],
      ['Encoder', t.encOk ? 'OK' : 'FAULT', t.encOk ? 'text-emerald-300' : 'text-rose-400'],
    ];
    host.innerHTML = cells
      .map(
        ([k, v, cls]) => `
      <div class="bg-zinc-950 border border-zinc-800 rounded-lg px-2 py-2">
        <div class="text-[9px] text-zinc-500">${k}</div>
        <div class="text-sm font-semibold mono ${cls}">${v}</div>
      </div>`
      )
      .join('');
  }

  function renderAdvisories() {
    const host = $('advisory-log');
    if (!host) return;
    if (!state.advisories.length) {
      host.innerHTML = `<div class="text-zinc-600">No advisories yet — Connect or Demo drift.</div>`;
      return;
    }
    host.innerHTML = state.advisories
      .map((a) => {
        const color =
          a.level === 'warn' ? 'text-orange-400' : a.level === 'ok' ? 'text-emerald-400' : 'text-sky-400';
        return `<div class="border border-zinc-800/80 rounded-lg px-2 py-1.5">
          <span class="mono text-zinc-600">${escapeHtml(a.ts)}</span>
          <span class="${color} ml-1">${escapeHtml(a.level)}</span>
          <div class="text-zinc-400">${escapeHtml(a.msg)}</div>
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
        `<div class="border border-zinc-800 rounded px-1.5 py-1">
          <span class="text-orange-400">${escapeHtml(b.stamp || '')}</span>
          <span class="text-zinc-600"> · ${escapeHtml(b.label || '')} · ${b.metric_count || 0} metrics</span>
        </div>`
      ).join('') || '';
    }
  }

  function setExplainReady(ready, count = 0) {
    const btn = $('btn-explain');
    if (!btn) return;
    btn.disabled = !ready;
    btn.classList.toggle('opacity-40', !ready);
    btn.classList.toggle('ring-2', !!ready);
    btn.classList.toggle('ring-sky-400', !!ready);
    btn.classList.toggle('bg-sky-950/50', !!ready);
    btn.classList.toggle('border-sky-500', !!ready);
    btn.innerHTML = ready
      ? `<i class="fa-solid fa-brain mr-1"></i>Explain ${count} anomal${count === 1 ? 'y' : 'ies'} (SpaceXAI) — click now`
      : `<i class="fa-solid fa-brain mr-1"></i>Explain anomalies (SpaceXAI)`;
  }

  function applyAnomalyResults(res, title) {
    const n = res.anomaly_count || 0;
    const comps = res.comparisons || [];
    state.lastAnomalies = res.anomalies || [];
    state.lastBaselineStamp = res.baseline_stamp || state.lastBaselineStamp;
    state.lastCompareCount = comps.length || n;
    setExplainReady(state.lastAnomalies.length > 0, state.lastAnomalies.length);

    // Drive the center panel from real compare results (not fake sample PEs)
    const anomalyTags = new Set(state.lastAnomalies.map((a) => a.tag));
    if (comps.length) {
      state.pes = comps.slice(0, 40).map((c) => {
        const hot = c.status === 'anomaly' || anomalyTags.has(c.tag);
        const chatter = c.domain === 'photoeye'
          ? Number(c.chatter_index || (hot ? 0.55 : 0.05))
          : (hot ? 0.6 : 0.08);
        return {
          tag: c.tag,
          domain: c.domain || '',
          area: c.domain || '',
          role: c.detail || '',
          detail: c.detail || (hot ? 'Outside baseline band' : 'Within baseline'),
          status: hot ? 'anomaly' : 'ok',
          chatter,
          clear: !hot,
        };
      });
    } else if (state.lastAnomalies.length) {
      state.pes = state.lastAnomalies.slice(0, 40).map((a) => ({
        tag: a.tag,
        domain: a.domain || '',
        area: a.domain || '',
        detail: a.message || '',
        status: 'anomaly',
        chatter: 0.6,
        clear: false,
      }));
    }

    const hotN = state.pes.filter((p) => p.status === 'anomaly').length;
    state.track = {
      lagMs: hotN ? 48 : 8,
      divertScore: hotN ? 0.78 : 0.98,
      nearMissJams: hotN,
      encOk: true,
    };
    renderPes();
    renderTrack();

    if (n === 0) {
      logAdvisory(
        'ok',
        `${title}: HEALTHY — ${comps.length || 'all'} metric(s) within baseline ${res.baseline_stamp || ''}`
      );
      logAdvisory(
        'info',
        'That is expected on Mock after a perfect assessment. Next: click “Demo drift compare” to simulate problems, then Explain.'
      );
      if ($('baseline-status')) {
        $('baseline-status').textContent =
          `Healthy · 0 anomalies · ${comps.length || '?'} metrics checked · next: Demo drift compare`;
      }
    } else {
      logAdvisory('warn', `${title}: ${n} abnormalit(ies) vs baseline ${res.baseline_stamp || ''}`);
      state.lastAnomalies.slice(0, 8).forEach((a) => logAdvisory('warn', `${a.tag}: ${a.message}`));
      logAdvisory('info', 'Click “Explain anomalies” for coach suggestions (no PLC writes).');
      if ($('baseline-status')) {
        $('baseline-status').textContent = `${title} · ${n} anomalies · Explain is ready`;
      }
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
    state.lastAnomalies = [];
    state.pes = [];
    renderPes();
    setExplainReady(false);
    logAdvisory('ok', res.message || `Baseline frozen · ${b.metric_count || 0} metrics`);
    logAdvisory(
      'info',
      'Baseline saved. Observe should report HEALTHY (0 anomalies). Then use Demo drift compare to see ARGUS react.'
    );
    if ($('baseline-status')) {
      $('baseline-status').textContent =
        `Frozen ${b.stamp} · ${b.metric_count} metrics · next: Observe (expect 0) or Demo drift`;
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
    logAdvisory('info', 'Demo drift running (should finish in ~1 second)…');
    const res = await api.baselineCompare({ site, drift: true });
    if (!res?.ok) {
      logAdvisory('warn', res?.error || 'Compare failed — run assessment first');
      setExplainReady(false);
      return;
    }
    applyAnomalyResults(res, 'Drift demo');
    if (state.lastAnomalies.length) {
      logAdvisory(
        'ok',
        `Explain button is READY (${state.lastAnomalies.length}). Click it — SpaceXAI takes ~15–25 seconds, then advisories appear.`
      );
    }
  });

  $('btn-explain')?.addEventListener('click', async () => {
    if (typeof api.adviseExplain !== 'function') {
      logAdvisory('warn', 'Advise API missing — restart ARGUS');
      return;
    }
    if (!state.lastAnomalies.length) {
      logAdvisory('warn', 'No anomalies yet — run Demo drift compare first (Observe alone is often healthy)');
      return;
    }
    const btn = $('btn-explain');
    const n = state.lastAnomalies.length;
    if (btn) {
      btn.disabled = true;
      btn.innerHTML = `<i class="fa-solid fa-spinner fa-spin mr-1"></i>Calling SpaceXAI (~20s) for ${n}…`;
    }
    if ($('baseline-status')) {
      $('baseline-status').textContent = `SpaceXAI explaining ${n} anomalies — wait ~15–25 seconds…`;
    }
    logAdvisory(
      'info',
      `Calling SpaceXAI for ${n} anomal${n === 1 ? 'y' : 'ies'} — usually 15–25 seconds (not minutes). Advisories will appear below.`
    );
    try {
      const res = await api.adviseExplain({
        anomalies: state.lastAnomalies,
        site: $('conn-site')?.value || '',
        baselineStamp: state.lastBaselineStamp,
      });
      if (!res?.ok) {
        logAdvisory('warn', res?.error || 'Explain failed');
        return;
      }
      const advisories = res.advisories || [];
      if (!advisories.length) {
        logAdvisory(
          'warn',
          res.message ||
            `Explain returned mode=${res.mode || '?'} with 0 advisories — check advise script / XAI_API_KEY`
        );
        return;
      }
      logAdvisory(
        'ok',
        `${advisories.length} advisor${advisories.length === 1 ? 'y' : 'ies'} via ${res.mode || '?'}${res.note ? ` — ${res.note}` : ''}`
      );
      advisories.forEach((a) => {
        const checks = (a.checks || []).slice(0, 3).join('; ');
        logAdvisory(
          a.severity === 'warn' ? 'warn' : 'info',
          `${a.tag || ''}: ${a.summary || ''}${checks ? ` · checks: ${checks}` : ''}`
        );
      });
      if ($('baseline-status')) {
        $('baseline-status').textContent = `Explain done · ${advisories.length} advisories via ${res.mode || '?'}`;
      }
    } catch (err) {
      logAdvisory('warn', `Explain crashed: ${err?.message || err}`);
    } finally {
      setExplainReady(state.lastAnomalies.length > 0, state.lastAnomalies.length);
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
    'Start here: Capture assessment → Observe (expect HEALTHY / 0) → Demo drift compare (see problems) → Explain.'
  );
  renderPes();

  (async () => {
    const el = $('spacexai-status');
    try {
      const paths = typeof api.getAiStatus === 'function'
        ? await api.getAiStatus()
        : (typeof api.getPaths === 'function' ? await api.getPaths() : null);
      if (!paths) {
        if (el) el.textContent = 'SpaceXAI: status unknown — relaunch ARGUS';
        return;
      }
      if (paths.hasXaiKey) {
        if (el) {
          el.textContent = `SpaceXAI: key loaded · model ${paths.xaiModel || 'grok-4.5'}`;
          el.className = 'text-[9px] mono text-emerald-400/90 leading-relaxed';
        }
        logAdvisory('ok', `SpaceXAI key loaded (${paths.xaiModel || 'grok-4.5'}) — Explain will use AI wording`);
      } else {
        if (el) {
          el.textContent = 'SpaceXAI: no key — put XAI_API_KEY in ARGUS\\.env then relaunch (Explain still works with heuristics)';
          el.className = 'text-[9px] mono text-orange-400/90 leading-relaxed';
        }
        logAdvisory(
          'warn',
          `No XAI_API_KEY yet. Run: C:\\dev\\worktree\\ARGUS\\desktop\\Set-XaiKey.ps1  (or edit ${paths.envPath || 'ARGUS\\.env'}) then restart ARGUS.`
        );
      }
    } catch (_) {
      if (el) el.textContent = 'SpaceXAI: could not read status';
    }
  })();
})();

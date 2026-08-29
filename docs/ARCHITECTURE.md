# ARGUS architecture

## Why ARGUS

Site Forge emits sealed-AOI call sites (Fast_Conv, Slow_Jam, PE_Logic, Merge, IO_MAP, …).  
ARGUS does **not** only watch photoeyes — it supervises the **whole running PLC program** (areas, PE, jam/flt, merges, tracking, comms, IO health) against a site-specific baseline.

### Commissioning → baseline → anomalies (core model)

```
1. INITIAL COMMISSIONING (perfect / known-good conditions)
        │
        ▼
   Assessment test run  ──►  capture tag streams + program health metrics
        │
        ▼
   BASELINE profile for this site/PLC  (frozen, versioned)
        │
        ▼
2. PRODUCTION / DAILY RUN
        │
        ▼
   Live (or replay) observation  ──►  compare to baseline
        │
        ▼
   ABNORMALITIES  (drift, chatter, near-miss jams, comm loss spikes, …)
        │
        ▼
   Advisories (engineer gated)  ·  optional later: gated adjust
```

That matches how you commission a line: establish “what good looks like” once, then hunt deviations — not re-guess thresholds every day.

Examples of what “whole program” includes (not PE-only):

| Domain | Baseline signals | Abnormality examples |
|--------|------------------|----------------------|
| Photoeyes | Clear duty, transition rate, jam/full pairing | Chatter, stuck Clear/Blocked, role mismatch |
| Jam PEs | Trip rate vs throughput | Rising jam frequency at same volume |
| Conveyors | Run/flt/jam cadence per P### | New Slow_Flt storms, jam near-misses |
| Tracking / zones | Slot occupancy, zone transit times | Drift after mechanical change |
| Sorter / divert | Divert score, induct-to-divert time | Mis-sorts, late shoes / popups |
| Scanners | Read rate, no-reads, code quality | Rising no-reads, bad codes |
| Power supplies | OK / fault / voltage if available | PWS brownouts / faults |
| VFDs | Amp, heat, speed feedback | Rising amp/heat → belt / bearing fail |
| Merges / sawtooth | Hold/release, reservation health | Hold stuck, lane starve |
| Comm / RIO | AOI_CommDiag / CIP timeouts | New adapter flaps vs baseline |

### Package-path baseline (sorter example)

A practical commissioning recipe: run **~15 packages** end-to-end through the sorter under perfect conditions. Capture transit times, PE events, divert outcomes, scanner reads, and VFD load. That freeze becomes the site baseline. Later shifts only look for **strange or emerging** behavior vs that run — not absolute “textbook” thresholds.

### Bridge vs SQL (speed)

| Path | Speed | Role |
|------|-------|------|
| **Live bridge** (FIO / OPC UA / CIP read) | Scan / sub-second | Real-time residuals vs baseline |
| **SQL / historian** | Minutes–hours | Store samples for later compare, trends, reports |

SQL alone is too slow for chatter / jam onset. Use the bridge for now; archive to SQL after the fact for long-window analysis (“compare this afternoon to this morning’s baseline”).

## Mental model

```
Live PLC (whole program tags)  or  Assessment replay
        │
        ▼
┌───────────────────┐
│  Tag bridge       │  Areas · PE · Conv · Merge · Track · Comm · IO
└─────────┬─────────┘
          │
     ┌────┴────┐
     ▼         ▼
┌─────────┐ ┌──────────────────┐
│ Assess  │ │ Live observe     │
│ (base-  │ │ vs frozen        │
│  line)  │ │ baseline         │
└────┬────┘ └────────┬─────────┘
     │               │
     ▼               ▼
 baseline.json    features + residuals
     │               │
     └──────┬────────┘
            ▼
┌───────────────────┐
│ Anomaly engine    │  Deterministic scores vs baseline bands
└─────────┬─────────┘
     ┌────┴────┐
     ▼         ▼
┌─────────┐ ┌──────────────┐
│ Rules   │ │ SpaceXAI     │  Explain + cite PRISM / twin
│         │ │ (advisory)   │  Never silent write to PLC in v1
└────┬────┘ └──────┬───────┘
     │             │
     └──────┬──────┘
            ▼
     Advisories / journal / optional gated write
            ▼
        Engineer decides
```

## Same rule as Site Twin

| Layer | Writes PLC? |
|-------|-------------|
| Deterministic detectors | No (v1) — alerts only |
| SpaceXAI | **Never** direct — proposals only |
| Engineer Approve | Optional future write-back (HMI / MSG / online edit policy TBD) |

## Phased build

### Phase 0 — Scaffold (now)
- Electron dashboard, desktop icon, README
- Mock panels (PE + tracking as *examples* of wider program watch)
- Architecture locked to **assessment baseline → anomaly**

### Phase 1 — Assessment + baseline (done in scaffold)
- Recipe: `tools/recipes/assessment_perfect.json`
- Engine: `tools/scripts/argus_baseline.py` (`assess-mock`, `list`, `compare`)
- Watchlist from Site Forge workbook (whole program tags)
- Freeze `workspace/baselines/<site>/<stamp>/baseline.json`
- UI: **Run assessment · freeze baseline** + drift compare demo
- Next: replace mock perfect stream with live/replay capture during assessment

### Phase 2a — Bridge + observe + explain (now)
- `argus_bridge.py`: **mock** | **fio** (`fio_live_status.json` from Rockwell FIO Bridge) | **file**
- Assessment **captures** from bridge → freeze baseline (not RNG-only)
- Observe / drift compare → anomaly list
- `argus_advise.py`: SpaceXAI explains (+ PRISM cites); human gate; **no PLC writes**
- Decision rule: **baseline residuals decide**; LLM coaches

### Phase 2b — Deeper FIO / Emulate3D
- Map Site Forge watchlist ↔ `fio_driver_bindings.csv` PlcTag
- Rolling observe loop (multi-cycle journal under `exports/`)

### Phase 3 — Live plant read
- OPC UA / CIP read-only using same watchlist

### Phase 4 — Gated adjust (optional)
- Propose tracking trim / jam timer nudge / PE maintenance
- Human Approve → write path (strict audit log)

## Interfaces to sister apps

| From | ARGUS uses |
|------|------------|
| Site Forge | `autogen_workbook.json`, last L5X tag list, Transport graph |
| PRISM | `twin/gaps.json`, search for PE / tracking patterns |
| SpaceXAI | `XAI_API_KEY` — same provider as Site Twin propose |

## Tag classes to watch first

1. `*.I.PE_Clear` / jam / full eyes on Transport areas  
2. `*_Conv.PI.*` tracking / stop-next  
3. Divert / sorter track (when Sorter pack present)  
4. Merge hold BOOLs (`*_RunHold`)

## Non-goals (v0–v1)

- Replacing Studio online edits as primary workflow  
- Auto-tuning sealed AOI internals  
- Unsupervised writes to production PLC

# ARGUS — Live PLC AI Supervisor

**ARGUS** watches the **whole running PLC program** — not just photoeyes.

1. **Commissioning assessment** under perfect / known-good conditions → freeze a **baseline**  
2. Later runs → detect **abnormalities** vs that baseline  
3. Advisories (and later gated adjustments) with engineer approval  

PE chatter and tracking drift are early detectors inside that model, not the whole product.

> Site Forge **builds** the PLC. PRISM **remembers** sites. ARGUS **supervises** the live controller against its own baseline.

## Location

`C:\dev\worktree\ARGUS`

## Launch

- Desktop shortcut: **ARGUS**
- Or: `C:\dev\worktree\Launch-ARGUS.bat`
- Or: `cd desktop && npm start`

## Suite map

| App | Role |
|-----|------|
| **Site Forge** (`FortnaPlus`) | Build L5X from RUN + Transport + Autogen |
| **PRISM** | Vector knowledge (prints, gold L5X, twin gaps) |
| **ARGUS** | Runtime supervision (PE chatter, tracking, advisories) |

## Status

### Phase 0 — Scaffold
- Electron shell + desktop icon
- Mock PE / tracking sample panels

### Phase 1 — Assessment + baseline (now)
- **Run assessment · freeze baseline** (perfect-condition mock stream)
- Watchlist pulled from Site Forge `autogen_workbook.json` when present
- Baselines: `workspace/baselines/<site>/<stamp>/baseline.json`
- **Compare vs baseline (inject drift demo)** to prove anomaly detection

**Not yet:** live Logix/OPC capture during assessment, write-backs, SpaceXAI coach.

## Layout

| Path | Purpose |
|------|---------|
| `dashboard/` | UI (`argus.html` + `argus.js`) |
| `desktop/` | Electron launcher |
| `docs/` | Architecture + phased build |
| `tools/scripts/` | Future: chatter detectors, tag bridges |
| `exports/` | Session logs / advisories |
| `workspace/` | Active site connection config |

## Requirements

- Windows, Node.js (Electron), Python 3.x (future detectors)
- Optional: `XAI_API_KEY` for SpaceXAI explanations (same as Site Forge twin propose)
- Optional: PRISM at `C:\dev\worktree\PRISM` for cite-backed advisories

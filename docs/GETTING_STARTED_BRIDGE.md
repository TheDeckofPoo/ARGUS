# ARGUS — Getting started with the bridge (walkthrough)

## Big picture (one sentence)
ARGUS reads live tag values through a **bridge**, compares them to your **commissioning baseline**, and only then asks AI to **explain** problems — it does not write to the PLC by itself.

## What we already have
1. Assessment → freeze baseline (Phase 1)
2. Bridge types: Mock (safe fake data) and Factory I/O file (`fio_live_status.json`)
3. Observe / Explain buttons in the UI

## What "build the bridge" means next
We connect ARGUS to **Factory I/O** first (a simulator), not the plant PLC.
That lets you practice: perfect run → baseline → make something weird → see ARGUS notice.

### Your checklist (do these in order)

**A. Open ARGUS**
- Desktop shortcut **ARGUS** (should show **AG**)
- Or `C:\dev\worktree\Launch-ARGUS.bat`

**B. Practice with Mock (no Factory I/O needed)**
1. Bridge = **Mock**
2. Click **Connect bridge**
3. Click **Capture assessment · freeze baseline**
4. Click **Demo drift compare**
5. Click **Explain anomalies** (works better if `XAI_API_KEY` is set)

**C. When ready for Factory I/O (real sim bridge)**
1. In Rockwell Intake / Site Forge path, have a FIO scene + `fio_driver_bindings.csv`
2. Open Factory I/O, load scene, press **RUN** (green play)
3. Run: `C:\dev\worktree\Rockwell_GitHub\tools\factoryio-bridge\Launch-FioBridge.ps1 -System <yourSite>`
4. Confirm file updates: `intake-outputs\<site>\exports\emulation\fio_live_status.json`
5. In ARGUS: Bridge = **Factory I/O**, paste that JSON path, **Connect**, then **Capture assessment**

## How decisions work (remember this)
| Piece | Job |
|-------|-----|
| Baseline math | Decides "this looks abnormal" |
| SpaceXAI | Explains / suggests checks |
| You | Approve any real change |

SQL/historian = slow storage for later reports, not the live brain.

## Next build step (engineering)
Wire a guided "15 package sorter baseline" recipe and a continuous Observe loop while FIO is running.

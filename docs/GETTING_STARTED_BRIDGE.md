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
4. Click **Demo drift compare** (Observe alone often shows HEALTHY / 0 — that is success)
5. Click **Explain anomalies** — advisories should appear in the Advisories panel within a few seconds

**C. Optional — full SpaceXAI wording (instead of heuristic coach text)**
1. Create / rotate a key at https://console.x.ai (revoke any key you pasted into chat)
2. Easiest: right-click → Run with PowerShell:  
   `C:\dev\worktree\ARGUS\desktop\Set-XaiKey.ps1`  
   (paste the new key when prompted — it writes `ARGUS\.env` as UTF-8)
3. Or manually: edit `C:\dev\worktree\ARGUS\.env` so it has exactly:  
   `XAI_API_KEY=xai-your-new-key`  
   (file name must be `.env` not `.env.txt`; Notepad “UTF-8” is fine)
4. Fully quit ARGUS, then launch **`C:\dev\worktree\Launch-ARGUS.bat`**  
   Sidebar should show **SpaceXAI: key loaded**. If it still says “no key”, the `.env` path/name is wrong.

**PowerShell one-shot (order matters — `cd` first):**
```powershell
cd C:\dev\worktree\ARGUS\desktop
.\Set-XaiKey.ps1
# then:
cd C:\dev\worktree
.\Launch-ARGUS.bat
```

**D. When ready for Factory I/O (real sim bridge)**
1. In Rockwell Intake / Site Forge path, have a FIO scene + `fio_driver_bindings.csv`
2. Open Factory I/O, load scene, press **RUN** (green play)
3. Run: `C:\dev\worktree\Rockwell_GitHub\tools\factoryio-bridge\Launch-FioBridge.ps1 -System <yourSite>`
4. Confirm file updates: `intake-outputs\<site>\exports\emulation\fio_live_status.json`
5. In ARGUS: Bridge = **Factory I/O**, paste that JSON path, **Connect**, then **Capture assessment**

## How decisions work (remember this)
| Piece | Job |
|-------|-----|
| Baseline math | Decides "this looks abnormal" vs the frozen healthy run |
| SpaceXAI / heuristics | Explains likely causes and suggests **checks** / tags to inspect |
| You | Approve any real change — ARGUS does **not** write PLC values |

### Example: tracking pointer drifting off center
1. **Baseline** freezes healthy metrics (e.g. tracking pointer mean near center, PE rates, conveyor speeds).
2. **Observe / compare** computes residuals — if pointer mean leaves the baseline band, that becomes an anomaly.
3. **Explain** turns that into coach text: likely causes (belt walk, PE mount, encoder slip) and tags/parameters to *inspect* (not auto-written numbers).
4. **You** decide the fix in Studio 5000 / the field. ARGUS stays advisory until a later gated “propose write” feature exists.

SQL/historian = slow storage for later reports, not the live brain.

## Where does `fio_live_status.json` come from?

**It is not a starter file.** ARGUS ships with an empty path on purpose (start from nothing).
An old example path like `…\MGE9_MCP05\…\fio_live_status.json` was only leftover sample text — delete/ignore it unless you intentionally open that site.

```
Factory I/O (YOUR new scene running)
        │  driver tags via bindings CSV
        ▼
Rockwell FIO Bridge  (Launch-FioBridge.ps1 -System <YourSite>)
        │  creates/updates the JSON
        ▼
intake-outputs\<YourSite>\exports\emulation\fio_live_status.json
        │  paste that path into ARGUS → Bridge = Factory I/O
        ▼
ARGUS Observe / baseline / Explain
```

- **Generator:** `C:\dev\worktree\Rockwell_GitHub\tools\factoryio-bridge\Launch-FioBridge.ps1`
- **Not** written by ARGUS or Site Forge — those produce L5X / workbooks.
- Until you run FIO Bridge for a site you choose, there is nothing to point at (use **Mock** in ARGUS).

## Next build step (engineering)
1. Pick a site scene in Factory I/O + `fio_driver_bindings.csv`
2. Run FIO Bridge → confirm `fio_live_status.json` timestamps update
3. ARGUS → Bridge = Factory I/O → Connect → Capture assessment on a clean run
4. Break something in FIO → Observe → Explain
5. Parallel: Site Forge Export L5X for the same site so the PLC program matches the scene

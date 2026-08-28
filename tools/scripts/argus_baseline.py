#!/usr/bin/env python3
"""
ARGUS Phase 1 — Assessment + baseline freeze.

Commands:
  watchlist   Build whole-program tag watchlist from Site Forge workbook / twin
  assess-mock Run a mock perfect-condition assessment → sample stream
  freeze      Freeze a baseline.json from an assessment stream (+ recipe)
  list        List frozen baselines for a site
  compare     Compare a stream (or mock drift) against a frozen baseline

Baselines live under workspace/baselines/<site>/<stamp>/
"""
from __future__ import annotations

import argparse
import json
import math
import random
import statistics
import sys
from datetime import datetime, timezone
from pathlib import Path

SCRIPT_DIR = Path(__file__).resolve().parent
REPO_ROOT = SCRIPT_DIR.parent.parent
WORKTREE = REPO_ROOT.parent
BASELINES_ROOT = REPO_ROOT / "workspace" / "baselines"
DEFAULT_RECIPE = REPO_ROOT / "tools" / "recipes" / "assessment_perfect.json"
SITEFORGE_WB = WORKTREE / "FortnaPlus" / "workspace" / "autogen_workbook.json"


def _utc() -> str:
    return datetime.now(timezone.utc).strftime("%Y-%m-%dT%H:%M:%SZ")


def _stamp() -> str:
    return datetime.now().strftime("%Y%m%d-%H%M%S")


def _safe_site(name: str) -> str:
    s = "".join(c if c.isalnum() or c in "-_" else "_" for c in (name or "site").strip())
    return s[:80] or "site"


def load_recipe(path: Path | None = None) -> dict:
    p = Path(path) if path else DEFAULT_RECIPE
    if not p.is_file():
        return {
            "name": "perfect_conditions_default",
            "duration_sec": 120,
            "sample_hz": 5,
            "checklist": [
                "Line clear of product (or controlled known flow)",
                "All ES zones healthy / reset",
                "No forced PE bits",
                "Merges in normal hold mode",
                "Tracking / divert enabled as designed",
            ],
            "domains": ["photoeye", "conveyor", "merge", "tracking", "comm"],
        }
    return json.loads(p.read_text(encoding="utf-8"))


def build_watchlist(*, site: str = "", workbook: Path | None = None) -> dict:
    """Whole-program tags ARGUS should watch — from Site Forge workbook when present."""
    wb_path = Path(workbook) if workbook else SITEFORGE_WB
    site_name = _safe_site(site or "MSCRENO_MSCRENOSHIP")
    tags: list[dict] = []

    wb = None
    if wb_path.is_file():
        try:
            wb = json.loads(wb_path.read_text(encoding="utf-8"))
        except (OSError, json.JSONDecodeError):
            wb = None

    if wb:
        site_name = _safe_site(
            site
            or wb.get("project_name")
            or wb.get("machine")
            or site_name
        )
        for row in wb.get("conveyors") or []:
            if row.get("include") in (False, 0, "0", "false"):
                continue
            conv = (row.get("conveyor") or "").strip()
            if not conv:
                continue
            area = (row.get("main_area") or "").strip()
            tags.append(
                {
                    "tag": f"{conv}_Conv",
                    "domain": "conveyor",
                    "metric": "run_health",
                    "area": area,
                    "conveyor": conv,
                }
            )
            pes = []
            for k in ("exit_pe_tag", "add_pe_tag"):
                t = (row.get(k) or "").strip()
                if t and t.upper() not in ("NO_PE", "NONE", "-"):
                    pes.append(t)
            for key in ("jam_pe_tags", "full_pe_tags", "product_pe_tags", "all_pe_tags"):
                for t in row.get(key) or []:
                    if str(t).strip():
                        pes.append(str(t).strip())
            for pe in dict.fromkeys(pes):
                tags.append(
                    {
                        "tag": f"{pe}.I.PE_Clear",
                        "domain": "photoeye",
                        "metric": "clear_bit",
                        "area": area,
                        "conveyor": conv,
                        "pe": pe,
                    }
                )
        for m in wb.get("merges_2to1") or []:
            name = (m.get("name") or m.get("discharge") or "").strip()
            if not name:
                continue
            merge_tag = name if name.endswith("_Merge") else f"{name}_Merge"
            tags.append(
                {
                    "tag": merge_tag,
                    "domain": "merge",
                    "metric": "merge_health",
                    "area": (m.get("area") or "").strip(),
                    "merge": name,
                }
            )
        for a in wb.get("areas") or []:
            an = (a.get("name") if isinstance(a, dict) else str(a) or "").strip()
            if an:
                tags.append(
                    {
                        "tag": an,
                        "domain": "area",
                        "metric": "area_udt",
                        "area": an,
                    }
                )

    if not tags:
        # Fallback sample set so Phase 1 works without Site Forge workbook
        site_name = _safe_site(site or "DEMO_SITE")
        for pe, role in (
            ("PE55_P", "exit"),
            ("PE66_P", "exit"),
            ("EZPE56_F", "full"),
            ("PE87_P", "exit"),
        ):
            tags.append(
                {
                    "tag": f"{pe}.I.PE_Clear",
                    "domain": "photoeye",
                    "metric": "clear_bit",
                    "area": "MERGE5",
                    "pe": pe,
                    "role": role,
                }
            )
        for conv in ("P55", "P66", "P400"):
            tags.append(
                {
                    "tag": f"{conv}_Conv",
                    "domain": "conveyor",
                    "metric": "run_health",
                    "area": "MERGE5",
                    "conveyor": conv,
                }
            )

    return {
        "ok": True,
        "site": site_name,
        "generated_utc": _utc(),
        "workbook": str(wb_path) if wb_path.is_file() else "",
        "tag_count": len(tags),
        "tags": tags,
        "note": "Whole-program watchlist for assessment / live observe",
    }


def _simulate_perfect_stream(watch: dict, recipe: dict) -> dict:
    """Mock perfect-condition samples — low chatter, stable clear duty."""
    hz = float(recipe.get("sample_hz") or 5)
    dur = float(recipe.get("duration_sec") or 60)
    n = max(10, int(hz * dur))
    series: dict[str, list] = {}
    rng = random.Random(42)  # reproducible "perfect" run

    for t in watch.get("tags") or []:
        tag = t["tag"]
        domain = t.get("domain")
        samples = []
        if domain == "photoeye":
            # Mostly clear (1), rare single-sample blocks — not chatter
            for i in range(n):
                v = 1
                if rng.random() < 0.01:
                    v = 0
                samples.append(v)
        elif domain == "conveyor":
            # Healthy run score ~0.95–0.99
            samples = [round(0.97 + rng.uniform(-0.02, 0.02), 4) for _ in range(n)]
        elif domain == "merge":
            samples = [round(0.98 + rng.uniform(-0.01, 0.01), 4) for _ in range(n)]
        else:
            samples = [1 for _ in range(n)]
        series[tag] = samples

    return {
        "kind": "argus_assessment_stream",
        "mode": "perfect_mock",
        "site": watch.get("site"),
        "recipe": recipe.get("name"),
        "sample_hz": hz,
        "duration_sec": dur,
        "sample_count": n,
        "generated_utc": _utc(),
        "series": series,
        "tags": watch.get("tags") or [],
    }


def _metrics_from_series(tag: str, domain: str, samples: list) -> dict:
    if not samples:
        return {"tag": tag, "domain": domain, "error": "empty"}
    if domain == "photoeye":
        # Treat as boolean clear bits
        vals = [1 if x else 0 for x in samples]
        transitions = sum(1 for i in range(1, len(vals)) if vals[i] != vals[i - 1])
        duty = sum(vals) / len(vals)
        # chatter index: transitions per second proxy (normalized by length)
        chatter = transitions / max(1, len(vals) - 1)
        return {
            "tag": tag,
            "domain": domain,
            "n": len(vals),
            "clear_duty": round(duty, 4),
            "transitions": transitions,
            "chatter_index": round(chatter, 4),
            "mean": round(duty, 4),
            "stdev": round(statistics.pstdev(vals) if len(vals) > 1 else 0.0, 4),
        }
    vals = [float(x) for x in samples]
    return {
        "tag": tag,
        "domain": domain,
        "n": len(vals),
        "mean": round(statistics.fmean(vals), 4),
        "stdev": round(statistics.pstdev(vals) if len(vals) > 1 else 0.0, 4),
        "min": round(min(vals), 4),
        "max": round(max(vals), 4),
    }


def freeze_baseline(
    *,
    stream: dict,
    recipe: dict,
    site: str = "",
    label: str = "commissioning",
) -> dict:
    site_name = _safe_site(site or stream.get("site") or "site")
    stamp = _stamp()
    out_dir = BASELINES_ROOT / site_name / stamp
    out_dir.mkdir(parents=True, exist_ok=True)

    tag_meta = {t["tag"]: t for t in (stream.get("tags") or [])}
    metrics = []
    for tag, samples in (stream.get("series") or {}).items():
        domain = (tag_meta.get(tag) or {}).get("domain") or "unknown"
        m = _metrics_from_series(tag, domain, samples)
        # Baseline bands: mean ± k*stdev (floor width)
        mean = float(m.get("mean") or 0)
        sd = float(m.get("stdev") or 0)
        if domain == "photoeye":
            m["band_low"] = 0.0
            m["band_high"] = round(min(1.0, max(0.15, (m.get("chatter_index") or 0) * 3 + 0.05)), 4)
            m["baseline_chatter_max"] = m["band_high"]
            m["baseline_clear_duty"] = m.get("clear_duty")
        else:
            pad = max(0.03, sd * 3)
            m["band_low"] = round(max(0.0, mean - pad), 4)
            m["band_high"] = round(min(1.5, mean + pad), 4)
        metrics.append(m)

    baseline = {
        "kind": "argus_baseline",
        "version": 1,
        "site": site_name,
        "label": label,
        "stamp": stamp,
        "frozen_utc": _utc(),
        "recipe": recipe,
        "assessment": {
            "mode": stream.get("mode"),
            "sample_hz": stream.get("sample_hz"),
            "duration_sec": stream.get("duration_sec"),
            "sample_count": stream.get("sample_count"),
        },
        "metric_count": len(metrics),
        "metrics": metrics,
        "note": (
            "Frozen under assessment / perfect conditions. "
            "Later runs compare residuals to these bands."
        ),
    }

    (out_dir / "baseline.json").write_text(json.dumps(baseline, indent=2), encoding="utf-8")
    (out_dir / "assessment_stream.json").write_text(
        json.dumps(stream, indent=2), encoding="utf-8"
    )
    (out_dir / "recipe.json").write_text(json.dumps(recipe, indent=2), encoding="utf-8")
    # Pointer to latest
    latest = BASELINES_ROOT / site_name / "LATEST.txt"
    latest.parent.mkdir(parents=True, exist_ok=True)
    latest.write_text(stamp, encoding="utf-8")

    return {
        "ok": True,
        "site": site_name,
        "stamp": stamp,
        "path": str(out_dir / "baseline.json"),
        "dir": str(out_dir),
        "metric_count": len(metrics),
        "baseline": baseline,
    }


def list_baselines(site: str = "") -> dict:
    root = BASELINES_ROOT
    if site:
        root = BASELINES_ROOT / _safe_site(site)
    items = []
    if root.is_dir():
        for p in sorted(root.rglob("baseline.json"), reverse=True):
            try:
                b = json.loads(p.read_text(encoding="utf-8"))
            except (OSError, json.JSONDecodeError):
                continue
            items.append(
                {
                    "site": b.get("site"),
                    "stamp": b.get("stamp"),
                    "label": b.get("label"),
                    "frozen_utc": b.get("frozen_utc"),
                    "metric_count": b.get("metric_count"),
                    "path": str(p),
                }
            )
    return {"ok": True, "count": len(items), "baselines": items}


def _load_baseline(path: str = "", site: str = "") -> dict:
    if path:
        p = Path(path)
        return json.loads(p.read_text(encoding="utf-8"))
    site_name = _safe_site(site or "MSCRENO_MSCRENOSHIP")
    latest = BASELINES_ROOT / site_name / "LATEST.txt"
    if latest.is_file():
        stamp = latest.read_text(encoding="utf-8").strip()
        p = BASELINES_ROOT / site_name / stamp / "baseline.json"
        if p.is_file():
            return json.loads(p.read_text(encoding="utf-8"))
    raise FileNotFoundError(f"No baseline for site {site_name}")


def compare_to_baseline(
    *,
    baseline: dict,
    stream: dict | None = None,
    inject_drift: bool = False,
) -> dict:
    """Compare stream metrics to baseline bands. Optional inject_drift for demo."""
    if stream is None:
        # Re-derive a stream shaped like assessment but with optional drift
        recipe = baseline.get("recipe") or load_recipe()
        watch = {
            "site": baseline.get("site"),
            "tags": [
                {"tag": m["tag"], "domain": m.get("domain") or "unknown"}
                for m in baseline.get("metrics") or []
            ],
        }
        stream = _simulate_perfect_stream(watch, recipe)
        if inject_drift:
            rng = random.Random(7)
            for tag, samples in stream["series"].items():
                if ".PE_Clear" in tag or tag.endswith("PE_Clear"):
                    # Force chatter on one eye
                    if "EZPE56" in tag or rng.random() < 0.25:
                        stream["series"][tag] = [rng.randint(0, 1) for _ in samples]
                elif tag.endswith("_Conv"):
                    stream["series"][tag] = [round(x * 0.85, 4) for x in samples]

    tag_meta = {t["tag"]: t for t in (stream.get("tags") or [])}
    base_by_tag = {m["tag"]: m for m in baseline.get("metrics") or []}
    anomalies = []
    comparisons = []

    for tag, samples in (stream.get("series") or {}).items():
        domain = (tag_meta.get(tag) or base_by_tag.get(tag) or {}).get("domain") or "unknown"
        live = _metrics_from_series(tag, domain, samples)
        base = base_by_tag.get(tag)
        if not base:
            comparisons.append({**live, "status": "no_baseline"})
            continue
        status = "ok"
        detail = ""
        if domain == "photoeye":
            chatter = float(live.get("chatter_index") or 0)
            limit = float(base.get("baseline_chatter_max") or base.get("band_high") or 0.15)
            if chatter > limit:
                status = "anomaly"
                detail = f"chatter {chatter:.3f} > baseline max {limit:.3f}"
                anomalies.append(
                    {
                        "tag": tag,
                        "domain": domain,
                        "severity": "warn",
                        "message": detail,
                        "live": chatter,
                        "limit": limit,
                    }
                )
        else:
            mean = float(live.get("mean") or 0)
            lo = float(base.get("band_low") or 0)
            hi = float(base.get("band_high") or 1)
            if mean < lo or mean > hi:
                status = "anomaly"
                detail = f"mean {mean:.3f} outside [{lo:.3f}, {hi:.3f}]"
                anomalies.append(
                    {
                        "tag": tag,
                        "domain": domain,
                        "severity": "warn",
                        "message": detail,
                        "live": mean,
                        "band": [lo, hi],
                    }
                )
        comparisons.append({**live, "status": status, "detail": detail, "baseline": base})

    return {
        "ok": True,
        "site": baseline.get("site"),
        "baseline_stamp": baseline.get("stamp"),
        "anomaly_count": len(anomalies),
        "anomalies": anomalies,
        "comparisons": comparisons,
        "inject_drift": inject_drift,
        "generated_utc": _utc(),
    }


def run_assess_and_freeze(
    *,
    site: str = "",
    workbook: str = "",
    label: str = "commissioning",
) -> dict:
    recipe = load_recipe()
    watch = build_watchlist(site=site, workbook=Path(workbook) if workbook else None)
    stream = _simulate_perfect_stream(watch, recipe)
    frozen = freeze_baseline(stream=stream, recipe=recipe, site=watch["site"], label=label)
    return {
        "ok": True,
        "watchlist": {"tag_count": watch["tag_count"], "site": watch["site"]},
        "assessment": {
            "sample_count": stream["sample_count"],
            "duration_sec": stream["duration_sec"],
            "mode": stream["mode"],
        },
        "baseline": {
            "path": frozen["path"],
            "stamp": frozen["stamp"],
            "metric_count": frozen["metric_count"],
        },
        "message": (
            f"Assessment complete — baseline frozen for {frozen['site']} "
            f"({frozen['metric_count']} metrics) at {frozen['stamp']}"
        ),
    }


def main() -> int:
    ap = argparse.ArgumentParser(description=__doc__)
    sub = ap.add_subparsers(dest="cmd", required=True)

    p1 = sub.add_parser("watchlist")
    p1.add_argument("--site", default="")
    p1.add_argument("--workbook", default="")

    p2 = sub.add_parser("assess-mock", help="Mock perfect assessment + freeze baseline")
    p2.add_argument("--site", default="")
    p2.add_argument("--workbook", default="")
    p2.add_argument("--label", default="commissioning")

    p3 = sub.add_parser("list")
    p3.add_argument("--site", default="")

    p4 = sub.add_parser("compare", help="Compare against latest (or --baseline) with optional drift")
    p4.add_argument("--site", default="")
    p4.add_argument("--baseline", default="")
    p4.add_argument("--drift", action="store_true", help="Inject mock abnormalities")

    args = ap.parse_args()
    if args.cmd == "watchlist":
        print(json.dumps(build_watchlist(site=args.site, workbook=Path(args.workbook) if args.workbook else None), indent=2))
        return 0
    if args.cmd == "assess-mock":
        print(json.dumps(run_assess_and_freeze(site=args.site, workbook=args.workbook, label=args.label), indent=2))
        return 0
    if args.cmd == "list":
        print(json.dumps(list_baselines(args.site), indent=2))
        return 0
    if args.cmd == "compare":
        try:
            base = _load_baseline(path=args.baseline, site=args.site)
        except Exception as exc:
            print(json.dumps({"ok": False, "error": str(exc)}))
            return 1
        print(json.dumps(compare_to_baseline(baseline=base, inject_drift=bool(args.drift)), indent=2))
        return 0
    return 1


if __name__ == "__main__":
    raise SystemExit(main())

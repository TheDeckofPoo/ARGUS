#!/usr/bin/env python3
"""
ARGUS tag bridges — one watchlist, swap sensors.

  mock     — synthetic perfect / drift samples (Phase 1)
  fio      — poll Factory I/O bridge JSON (fio_live_status.json)
  file     — poll any ARGUS snapshot JSON ring file

CLI:
  connect --bridge mock|fio|file [--status PATH]
  snapshot --bridge ... --watchlist PATH|from-workbook
  capture  --bridge ... --seconds N --hz Hz  → assessment stream JSON
"""
from __future__ import annotations

import argparse
import json
import random
import sys
import time
from abc import ABC, abstractmethod
from datetime import datetime, timezone
from pathlib import Path

SCRIPT_DIR = Path(__file__).resolve().parent
REPO_ROOT = SCRIPT_DIR.parent.parent
sys.path.insert(0, str(SCRIPT_DIR))

from argus_baseline import build_watchlist, freeze_baseline, load_recipe  # noqa: E402

DEFAULT_FIO_STATUS = (
    Path(r"C:\dev\worktree\Rockwell_GitHub")
    / "intake-outputs"
    / "MGE9_MCP05"
    / "exports"
    / "emulation"
    / "fio_live_status.json"
)


def _utc() -> str:
    return datetime.now(timezone.utc).strftime("%Y-%m-%dT%H:%M:%SZ")


class Bridge(ABC):
    name = "base"

    @abstractmethod
    def connect(self, config: dict | None = None) -> dict:
        ...

    @abstractmethod
    def read_snapshot(self, watch_tags: list[dict]) -> dict:
        """Return {ok, ts, values: {tag: number|bool}, missing: [tag]}"""
        ...

    def close(self) -> None:
        return None


class MockBridge(Bridge):
    name = "mock"

    def __init__(self) -> None:
        self._connected = False
        self._rng = random.Random(42)
        self._mode = "perfect"  # or drift

    def connect(self, config: dict | None = None) -> dict:
        cfg = config or {}
        self._mode = str(cfg.get("mode") or "perfect")
        self._connected = True
        return {"ok": True, "bridge": self.name, "mode": self._mode, "message": "Mock bridge connected"}

    def read_snapshot(self, watch_tags: list[dict]) -> dict:
        if not self._connected:
            return {"ok": False, "error": "not_connected"}
        values: dict = {}
        for t in watch_tags:
            tag = t.get("tag") or ""
            domain = t.get("domain") or ""
            if domain == "photoeye":
                if self._mode == "drift" and ("EZPE56" in tag or self._rng.random() < 0.2):
                    values[tag] = self._rng.randint(0, 1)
                else:
                    values[tag] = 0 if self._rng.random() < 0.01 else 1
            elif domain in ("conveyor", "merge"):
                base = 0.85 if self._mode == "drift" else 0.97
                values[tag] = round(base + self._rng.uniform(-0.02, 0.02), 4)
            else:
                values[tag] = 1
        return {"ok": True, "ts": _utc(), "bridge": self.name, "values": values, "missing": []}


class FioFileBridge(Bridge):
    """Poll RockwellFioBridge output: fio_live_status.json."""

    name = "fio"

    def __init__(self) -> None:
        self._path: Path | None = None
        self._connected = False

    def connect(self, config: dict | None = None) -> dict:
        cfg = config or {}
        path = Path(cfg.get("status_path") or DEFAULT_FIO_STATUS)
        self._path = path
        if not path.is_file():
            # Still "connect" — capture will wait / report missing until FIO bridge runs
            self._connected = True
            return {
                "ok": True,
                "bridge": self.name,
                "status_path": str(path),
                "exists": False,
                "message": (
                    f"FIO status file not found yet: {path}. "
                    "Start Factory I/O + Launch-FioBridge.ps1, then capture."
                ),
            }
        self._connected = True
        return {
            "ok": True,
            "bridge": self.name,
            "status_path": str(path),
            "exists": True,
            "message": f"FIO file bridge → {path}",
        }

    def _load_status(self) -> dict | None:
        if not self._path or not self._path.is_file():
            return None
        try:
            return json.loads(self._path.read_text(encoding="utf-8"))
        except (OSError, json.JSONDecodeError):
            return None

    def read_snapshot(self, watch_tags: list[dict]) -> dict:
        if not self._connected:
            return {"ok": False, "error": "not_connected"}
        status = self._load_status()
        if not status:
            return {
                "ok": False,
                "error": "fio_status_missing",
                "status_path": str(self._path) if self._path else "",
                "values": {},
                "missing": [t.get("tag") for t in watch_tags],
            }

        by_plc: dict[str, object] = {}
        by_fio: dict[str, object] = {}
        for pt in status.get("Points") or status.get("points") or []:
            plc = str(pt.get("PlcTag") or pt.get("plcTag") or "").strip()
            fio = str(pt.get("FioTag") or pt.get("fioTag") or "").strip()
            kind = str(pt.get("ValueKind") or pt.get("valueKind") or "bool").lower()
            if kind == "float":
                val = pt.get("FloatValue", pt.get("floatValue", 0.0))
            else:
                val = pt.get("Value", pt.get("value", False))
                if isinstance(val, bool):
                    val = 1 if val else 0
            if plc:
                by_plc[plc.upper()] = val
                # Also map bare PE name and .I.PE_Clear forms
                by_plc[plc.split(".")[0].upper()] = val
            if fio:
                by_fio[fio.upper()] = val

        values: dict = {}
        missing: list[str] = []
        for t in watch_tags:
            tag = str(t.get("tag") or "").strip()
            if not tag:
                continue
            u = tag.upper()
            bare = u.split(".")[0]
            if u in by_plc:
                values[tag] = by_plc[u]
            elif bare in by_plc:
                values[tag] = by_plc[bare]
            elif bare in by_fio:
                values[tag] = by_fio[bare]
            elif u in by_fio:
                values[tag] = by_fio[u]
            else:
                missing.append(tag)

        return {
            "ok": True,
            "ts": status.get("Timestamp") or _utc(),
            "bridge": self.name,
            "values": values,
            "missing": missing,
            "fio_point_count": len(status.get("Points") or status.get("points") or []),
        }


class FileSnapshotBridge(Bridge):
    """Generic: read {values:{tag:val}} or Points[] from a JSON file."""

    name = "file"

    def __init__(self) -> None:
        self._path: Path | None = None
        self._connected = False

    def connect(self, config: dict | None = None) -> dict:
        path = Path((config or {}).get("status_path") or "")
        self._path = path
        self._connected = True
        return {
            "ok": True,
            "bridge": self.name,
            "status_path": str(path),
            "exists": path.is_file(),
        }

    def read_snapshot(self, watch_tags: list[dict]) -> dict:
        if not self._path or not self._path.is_file():
            return {"ok": False, "error": "file_missing", "values": {}, "missing": []}
        data = json.loads(self._path.read_text(encoding="utf-8"))
        raw = data.get("values") or {}
        values = {}
        missing = []
        for t in watch_tags:
            tag = t.get("tag") or ""
            if tag in raw:
                values[tag] = raw[tag]
            else:
                missing.append(tag)
        return {"ok": True, "ts": data.get("ts") or _utc(), "bridge": self.name, "values": values, "missing": missing}


def make_bridge(kind: str) -> Bridge:
    k = (kind or "mock").strip().lower()
    if k == "fio":
        return FioFileBridge()
    if k == "file":
        return FileSnapshotBridge()
    return MockBridge()


def capture_stream(
    bridge: Bridge,
    watch_tags: list[dict],
    *,
    seconds: float = 30,
    hz: float = 5,
) -> dict:
    """Poll bridge for N seconds → assessment-shaped series dict."""
    n = max(5, int(float(seconds) * float(hz)))
    period = 1.0 / max(0.5, float(hz))
    series: dict[str, list] = {t["tag"]: [] for t in watch_tags if t.get("tag")}
    errors = []
    for i in range(n):
        snap = bridge.read_snapshot(watch_tags)
        if not snap.get("ok"):
            errors.append(snap.get("error") or "read_failed")
            # pad with last or zero
            for tag, samples in series.items():
                samples.append(samples[-1] if samples else 0)
        else:
            vals = snap.get("values") or {}
            for tag, samples in series.items():
                if tag in vals:
                    v = vals[tag]
                    samples.append(1 if v is True else (0 if v is False else float(v)))
                else:
                    samples.append(samples[-1] if samples else 0)
        if i < n - 1:
            time.sleep(period)

    return {
        "kind": "argus_assessment_stream",
        "mode": f"capture_{bridge.name}",
        "sample_hz": hz,
        "duration_sec": seconds,
        "sample_count": n,
        "generated_utc": _utc(),
        "series": series,
        "tags": watch_tags,
        "errors": errors[-5:],
        "error_count": len(errors),
    }


def capture_and_freeze(
    *,
    bridge_kind: str = "mock",
    site: str = "",
    seconds: float = 30,
    hz: float = 5,
    status_path: str = "",
    label: str = "commissioning",
    mode: str = "perfect",
) -> dict:
    watch = build_watchlist(site=site)
    recipe = load_recipe()
    recipe = dict(recipe)
    recipe["duration_sec"] = seconds
    recipe["sample_hz"] = hz

    bridge = make_bridge(bridge_kind)
    cfg: dict = {}
    if status_path:
        cfg["status_path"] = status_path
    if bridge_kind == "mock":
        cfg["mode"] = mode
    conn = bridge.connect(cfg)
    if not conn.get("ok"):
        return conn

    stream = capture_stream(bridge, watch.get("tags") or [], seconds=seconds, hz=hz)
    stream["site"] = watch.get("site")
    frozen = freeze_baseline(
        stream=stream,
        recipe=recipe,
        site=watch.get("site") or site,
        label=label,
    )
    return {
        "ok": True,
        "bridge": conn,
        "watchlist": {"tag_count": watch.get("tag_count"), "site": watch.get("site")},
        "assessment": {
            "sample_count": stream.get("sample_count"),
            "duration_sec": seconds,
            "mode": stream.get("mode"),
            "error_count": stream.get("error_count"),
        },
        "baseline": {
            "path": frozen.get("path"),
            "stamp": frozen.get("stamp"),
            "metric_count": frozen.get("metric_count"),
        },
        "message": (
            f"Captured {stream.get('sample_count')} samples via {bridge_kind} — "
            f"baseline {frozen.get('stamp')} ({frozen.get('metric_count')} metrics)"
        ),
    }


def main() -> int:
    ap = argparse.ArgumentParser(description=__doc__)
    sub = ap.add_subparsers(dest="cmd", required=True)

    p1 = sub.add_parser("connect")
    p1.add_argument("--bridge", default="mock")
    p1.add_argument("--status-path", default="")
    p1.add_argument("--mode", default="perfect")

    p2 = sub.add_parser("snapshot")
    p2.add_argument("--bridge", default="mock")
    p2.add_argument("--site", default="")
    p2.add_argument("--status-path", default="")
    p2.add_argument("--mode", default="perfect")

    p3 = sub.add_parser("capture-freeze")
    p3.add_argument("--bridge", default="mock")
    p3.add_argument("--site", default="")
    p3.add_argument("--seconds", type=float, default=20)
    p3.add_argument("--hz", type=float, default=5)
    p3.add_argument("--status-path", default="")
    p3.add_argument("--label", default="commissioning")
    p3.add_argument("--mode", default="perfect", help="mock only: perfect|drift")

    args = ap.parse_args()
    if args.cmd == "connect":
        b = make_bridge(args.bridge)
        print(json.dumps(b.connect({"status_path": args.status_path, "mode": args.mode}), indent=2))
        return 0
    if args.cmd == "snapshot":
        watch = build_watchlist(site=args.site)
        b = make_bridge(args.bridge)
        b.connect({"status_path": args.status_path, "mode": args.mode})
        print(json.dumps(b.read_snapshot(watch.get("tags") or []), indent=2))
        return 0
    if args.cmd == "capture-freeze":
        print(
            json.dumps(
                capture_and_freeze(
                    bridge_kind=args.bridge,
                    site=args.site,
                    seconds=args.seconds,
                    hz=args.hz,
                    status_path=args.status_path,
                    label=args.label,
                    mode=args.mode,
                ),
                indent=2,
            )
        )
        return 0
    return 1


if __name__ == "__main__":
    raise SystemExit(main())

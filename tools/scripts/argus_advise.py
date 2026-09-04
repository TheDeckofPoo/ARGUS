#!/usr/bin/env python3
"""
ARGUS advisories — deterministic anomalies in; SpaceXAI (+ optional PRISM) explains.

  explain --anomalies JSON|--file PATH [--site SITE]

Never writes to PLC. Human gate stays in the UI.
"""
from __future__ import annotations

import argparse
import json
import os
import re
import subprocess
import sys
import urllib.error
import urllib.request
from datetime import datetime, timezone
from pathlib import Path

SCRIPT_DIR = Path(__file__).resolve().parent
REPO_ROOT = SCRIPT_DIR.parent.parent
WORKTREE = REPO_ROOT.parent
PRISM_ROOT = Path(os.environ.get("FORTNA_PRISM_ROOT") or (WORKTREE / "PRISM"))

XAI_BASE = "https://api.x.ai/v1"
XAI_MODEL = os.environ.get("XAI_MODEL", "grok-4.5").strip() or "grok-4.5"


def _utc() -> str:
    return datetime.now(timezone.utc).strftime("%Y-%m-%dT%H:%M:%SZ")


def _xai_key() -> str:
    return (os.environ.get("XAI_API_KEY") or "").strip()


def _prism_enabled() -> bool:
    # Off by default — PRISM search can hang Explain for minutes with no UI feedback.
    return (os.environ.get("ARGUS_PRISM_CITES") or "").strip().lower() in ("1", "true", "yes", "on")


def _prism_search(query: str, limit: int = 4) -> list[dict]:
    if not _prism_enabled():
        return []
    entry = PRISM_ROOT / "Rockwell-Vector-Database.py"
    if not entry.is_file():
        return []
    try:
        r = subprocess.run(
            [
                sys.executable,
                str(entry),
                "search",
                query,
                "--limit",
                str(limit),
                "--json",
                "--status",
                "production",
            ],
            cwd=str(PRISM_ROOT),
            capture_output=True,
            text=True,
            encoding="utf-8",
            errors="replace",
            timeout=12,
        )
        out = (r.stdout or "").strip()
        start = out.find("[")
        hits = json.loads(out[start:] if start >= 0 else out) if out else []
    except Exception:
        return []
    slim = []
    for h in hits if isinstance(hits, list) else []:
        meta = h.get("metadata") or {}
        slim.append(
            {
                "score": h.get("score"),
                "snippet": (h.get("text") or "")[:400],
                "path": meta.get("path") or "",
                "system": meta.get("system") or "",
            }
        )
    return slim


def _call_spacexai(system: str, user: str) -> dict:
    key = _xai_key()
    if not key:
        return {"ok": False, "error": "missing_xai_api_key"}
    body = {
        "model": XAI_MODEL,
        "temperature": 0.2,
        "messages": [
            {"role": "system", "content": system},
            {"role": "user", "content": user},
        ],
    }
    req = urllib.request.Request(
        f"{XAI_BASE}/chat/completions",
        data=json.dumps(body).encode("utf-8"),
        headers={
            "Authorization": f"Bearer {key}",
            "Content-Type": "application/json",
        },
        method="POST",
    )
    try:
        with urllib.request.urlopen(req, timeout=45) as resp:
            raw = json.loads(resp.read().decode("utf-8"))
        text = raw["choices"][0]["message"]["content"]
        return {"ok": True, "text": text, "model": XAI_MODEL}
    except Exception as exc:
        return {"ok": False, "error": str(exc)}


def _extract_json(text: str):
    if not text:
        return None
    m = re.search(r"```(?:json)?\s*([\s\S]*?)```", text)
    if m:
        text = m.group(1).strip()
    try:
        return json.loads(text)
    except json.JSONDecodeError:
        pass
    a, b = text.find("{"), text.rfind("}")
    if a >= 0 and b > a:
        try:
            return json.loads(text[a : b + 1])
        except json.JSONDecodeError:
            return None
    return None


def explain(
    anomalies: list[dict],
    *,
    site: str = "",
    baseline_stamp: str = "",
    use_prism: bool | None = None,
) -> dict:
    if not anomalies:
        return {
            "ok": True,
            "mode": "none",
            "advisories": [],
            "message": "No anomalies to explain",
        }

    # PRISM cites are opt-in (ARGUS_PRISM_CITES=1 or --prism). Default off so Explain is fast.
    cites = []
    if use_prism if use_prism is not None else _prism_enabled():
        for a in anomalies[:3]:
            q = " ".join(
                str(x)
                for x in (
                    a.get("domain"),
                    a.get("tag"),
                    a.get("message"),
                    "Fortna photoeye jam conveyor tracking",
                )
                if x
            )
            cites.append({"anomaly_tag": a.get("tag"), "hits": _prism_search(q, limit=3)})

    system = (
        "You are ARGUS, a Fortna PLC runtime coach. "
        "Anomalies were detected by comparing live metrics to a frozen commissioning baseline. "
        "Explain likely mechanical/electrical/controls causes and recommend checks an engineer can do. "
        "Suggest candidate tag/parameter NAMES to inspect when relevant, but NEVER invent numeric writes "
        "or claim you changed the controller. Human gate only. "
        "Return JSON: {\"advisories\":[{\"tag\",\"severity\",\"summary\",\"checks\":[...],"
        "\"inspect_tags\":[...],\"cite\"}]}."
    )
    user = json.dumps(
        {
            "site": site,
            "baseline_stamp": baseline_stamp,
            "anomalies": anomalies[:12],
            "prism_cites": cites,
        },
        indent=2,
    )[:100000]

    ai = _call_spacexai(system, user)
    if not ai.get("ok"):
        # Heuristic fallback
        advisories = []
        for a in anomalies[:8]:
            advisories.append(
                {
                    "tag": a.get("tag"),
                    "severity": a.get("severity") or "warn",
                    "summary": a.get("message") or "Abnormal vs baseline",
                    "checks": [
                        "Verify sensor mounting / beam alignment",
                        "Confirm no forced bits / overrides",
                        "Compare to commissioning baseline conditions",
                        "Review recent mechanical or program changes",
                    ],
                    "cite": (cites[0]["hits"][0]["path"] if cites and cites[0].get("hits") else ""),
                    "source": "heuristic",
                }
            )
        return {
            "ok": True,
            "mode": "heuristic",
            "advisories": advisories,
            "note": ai.get("error") or "SpaceXAI unavailable — heuristic advisories",
            "generated_utc": _utc(),
        }

    parsed = _extract_json(ai.get("text") or "")
    advisories = []
    if isinstance(parsed, dict):
        advisories = parsed.get("advisories") or []
    if not advisories:
        advisories = [
            {
                "tag": anomalies[0].get("tag"),
                "severity": "warn",
                "summary": (ai.get("text") or "")[:500],
                "checks": [],
                "source": "spacexai_text",
            }
        ]
    for adv in advisories:
        if isinstance(adv, dict):
            adv.setdefault("source", "spacexai")

    return {
        "ok": True,
        "mode": "spacexai",
        "model": XAI_MODEL,
        "advisories": advisories,
        "generated_utc": _utc(),
        "note": "Advisories only — no PLC writes",
    }


def main() -> int:
    ap = argparse.ArgumentParser(description=__doc__)
    ap.add_argument("cmd", choices=["explain"])
    ap.add_argument("--file", default="", help="JSON with anomalies[]")
    ap.add_argument("--anomalies", default="", help="Inline JSON array")
    ap.add_argument("--site", default="")
    ap.add_argument("--baseline-stamp", default="")
    ap.add_argument(
        "--prism",
        action="store_true",
        help="Opt-in PRISM cites (slow). Or set ARGUS_PRISM_CITES=1.",
    )
    args = ap.parse_args()

    anomalies = []
    if args.file:
        payload = json.loads(Path(args.file).read_text(encoding="utf-8-sig"))
        # Electron writes {"anomalies":[...]}; CLI may also pass a bare list.
        # Precedence bug: `a or b if cond else []` evaluated as `(a or b) if cond else []`
        # and always returned [] for dict payloads — Explain never saw anomalies.
        if isinstance(payload, list):
            anomalies = payload
        elif isinstance(payload, dict):
            raw = payload.get("anomalies", [])
            anomalies = raw if isinstance(raw, list) else []
        else:
            anomalies = []
    elif args.anomalies:
        parsed = json.loads(args.anomalies)
        if isinstance(parsed, list):
            anomalies = parsed
        elif isinstance(parsed, dict):
            raw = parsed.get("anomalies", [])
            anomalies = raw if isinstance(raw, list) else []
    print(
        json.dumps(
            explain(
                anomalies,
                site=args.site,
                baseline_stamp=args.baseline_stamp,
                use_prism=True if args.prism else None,
            ),
            indent=2,
        )
    )
    return 0


if __name__ == "__main__":
    raise SystemExit(main())

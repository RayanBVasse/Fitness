#!/usr/bin/env python3
"""Fitness Observatory weekly coach bridge (Windows, Python 3.10+).

Three stages:
  1) Check the authenticated week-facts endpoint.
  2) Verify the report-writing endpoint with an unpublished draft.
  3) Generate/publish real weekly reviews and optionally schedule this script
     for Sundays at 19:00 using Windows Task Scheduler.

Dependencies: pip install keyring tzdata
Secrets: Windows Credential Manager via keyring, never hard-coded or printed.

IMPORTANT:
- This optional Windows scheduler is NOT the existing ChatGPT Sunday task or
  an always-on Vercel cron. The computer must be awake for the task to run.
- If you want server-only scheduling, Kodac must wire the same generation and
  publication flow into a Vercel server job. The app's two API endpoints alone
  do not generate prose.
- The read and submit endpoints are provided by RayanBVasse/Fitness.
"""

from __future__ import annotations

import argparse
import getpass
import json
import os
import re
import subprocess
import sys
from contextlib import redirect_stderr, redirect_stdout
from datetime import date, datetime, timedelta, timezone
from pathlib import Path
from urllib import error, parse, request
from zoneinfo import ZoneInfo, ZoneInfoNotFoundError

APP_URL = "https://fitness.living-literature.org"
ANTHROPIC_URL = "https://api.anthropic.com/v1/messages"
ANTHROPIC_VERSION = "2023-06-01"
# This is the model used by the app's existing Coach route at the time of writing.
MODEL = os.getenv("FITNESS_COACH_MODEL", "claude-opus-5-5")
SERVICE = "FitnessObservatoryCoachBridge"
TASK_NAME = "Fitness Observatory Weekly Coach Publisher"
STATE_DIR = Path.home() / ".fitness_coach_bridge"
STATE_FILE = STATE_DIR / "published.json"
LOG_FILE = STATE_DIR / "run.log"
TIMEOUT_S = 40


class BridgeError(RuntimeError):
    pass


def secret_store():
    try:
        import keyring  # type: ignore
        return keyring
    except ImportError as exc:
        raise BridgeError("Missing keyring. Run: py -m pip install keyring tzdata") from exc


def get_secret(name: str, required: bool = True) -> str | None:
    value = secret_store().get_password(SERVICE, name)
    if not value and required:
        raise BridgeError(f"{name} not in Windows Credential Manager. Run: py fitness_coach_bridge.py setup")
    return value


def setup() -> None:
    store = secret_store()
    print("Store the values locally in Windows Credential Manager. They will not be displayed.")
    print("The Coach token must match COACH_API_TOKEN configured in Vercel.")
    token = getpass.getpass("COACH_API_TOKEN value: ").strip()
    if len(token) < 32:
        raise BridgeError("COACH_API_TOKEN must be 32 or more characters (the app enforces this).")
    store.set_password(SERVICE, "COACH_API_TOKEN", token)
    del token
    print("Coach token stored.")
    print("For automatic report generation, an Anthropic API key is also required locally.")
    print("Press Enter to leave the existing Anthropic key unchanged, if any.")
    ai_key = getpass.getpass("ANTHROPIC_API_KEY (optional for connection test): ").strip()
    if ai_key:
        store.set_password(SERVICE, "ANTHROPIC_API_KEY", ai_key)
        print("Anthropic key stored.")
    print("Setup complete. Run: py fitness_coach_bridge.py check --draft")


def london_now() -> datetime:
    try:
        return datetime.now(ZoneInfo("Europe/London"))
    except ZoneInfoNotFoundError as exc:
        raise BridgeError("Timezone database missing. Run: py -m pip install tzdata") from exc


def monday_for(value: date) -> date:
    return value - timedelta(days=value.weekday())


def week_to_read(specified: str | None, *, current_sunday_evening: bool = True) -> str:
    if specified:
        try:
            d = date.fromisoformat(specified)
        except ValueError as exc:
            raise BridgeError("--week must be YYYY-MM-DD and be a Monday.") from exc
        if d.weekday() != 0:
            raise BridgeError("--week must be a Monday.")
        if d + timedelta(days=6) > london_now().date():
            raise BridgeError("The app cannot publish a week whose Sunday is in the future.")
        return d.isoformat()
    now = london_now()
    current = monday_for(now.date())
    if current_sunday_evening and now.weekday() == 6 and now.hour >= 19:
        return current.isoformat()
    return (current - timedelta(days=7)).isoformat()


def http_json(method: str, url: str, *, token: str | None = None,
              payload: dict | None = None, extra_headers: dict | None = None,
              timeout: int = TIMEOUT_S) -> dict:
    headers = {"Accept": "application/json", "User-Agent": "FitnessCoachBridge/1.0"}
    if token:
        headers["x-coach-token"] = token
    if extra_headers:
        headers.update(extra_headers)
    body = None
    if payload is not None:
        body = json.dumps(payload, ensure_ascii=False).encode("utf-8")
        headers["Content-Type"] = "application/json"
    req = request.Request(url, data=body, headers=headers, method=method)
    try:
        with request.urlopen(req, timeout=timeout) as response:
            text = response.read().decode("utf-8")
            return json.loads(text)
    except error.HTTPError as exc:
        detail = exc.read(2500).decode("utf-8", errors="replace")
        if exc.code in (401, 403):
            raise BridgeError(
                f"HTTP {exc.code}: token rejected. Check the original token, its "
                "production Vercel setting, and whether the deployment is current. "
                f"Server response: {detail[:350]}"
            ) from exc
        raise BridgeError(f"HTTP {exc.code} from {parse.urlparse(url).path}: {detail[:1400]}") from exc
    except error.URLError as exc:
        raise BridgeError(f"Cannot reach {parse.urlparse(url).hostname}: {exc.reason}") from exc
    except json.JSONDecodeError as exc:
        raise BridgeError("Expected JSON but received a non-JSON response. Check deployment/URL.") from exc


def read_week(week_start: str) -> dict:
    token = get_secret("COACH_API_TOKEN")
    url = APP_URL + "/api/coach/week-facts?" + parse.urlencode({"week": week_start})
    facts = http_json("GET", url, token=token)
    if facts.get("ok") is not True:
        raise BridgeError(f"Week-facts API failed: {facts.get('error') or facts}")
    if facts.get("week_start") != week_start:
        raise BridgeError("API returned a different week than requested.")
    return facts


def connection_check(week: str, *, draft: bool) -> None:
    print(f"[STEP 1] Reading official week facts for {week} ...")
    facts = read_week(week)
    print("  Authenticated GET: PASS")
    print("  Week:", facts.get("week_start"), "to", facts.get("week_end"))
    print("  Analysis version:", facts.get("analysis_version", "not supplied"))
    print("  Week complete:", bool(facts.get("week_complete")))
    print("  Official analysis present:", isinstance(facts.get("analysis"), dict))

    if not draft:
        print("[STEP 2] Skipped. Add --draft to test a real (unpublished) database write.")
        return

    print("[STEP 2] Submitting a harmless, unpublished draft ...")
    body = {
        "week_start": week,
        "report_markdown": "[CONNECTION TEST] Unpublished connectivity draft. No athletic assessment.",
        "performance_assessment": [],
        "previous_plan_evaluation": [],
        "next_week_priorities": [],
        "warnings": [],
        "publish": False,
    }
    result = http_json("POST", APP_URL + "/api/coach/weekly-report",
                       token=get_secret("COACH_API_TOKEN"), payload=body)
    report = result.get("report") or {}
    if not (result.get("ok") is True and result.get("published") is False
            and report.get("status") == "draft"
            and (result.get("verifier") or {}).get("status") == "passed"):
        raise BridgeError(f"Unpublished write did not pass verification: {result}")
    print("  Authenticated POST: PASS")
    print("  Verification: PASS; status: draft (not visible as published)")
    print("  Test draft ID:", report.get("id", "not returned"))
    print("  NOTE: The app has no draft-deletion API. The test draft remains in Supabase")
    print("  until removed by an authorised database administrator.")


SYSTEM_PROMPT = """You are the Fitness Observatory's weekly training coach, preparing one
scientifically cautious, evidence-grounded report to be saved to the athlete's app.
Use only the supplied official app analysis, training brief and previous plan.
Never diagnose or infer injury causes, muscle loss, CNS changes or calorie deficit.
Do not classify reduced frequency as demonstrated strength decline; recognise
maintenance and deliberate recovery as genuine successes.
Assess snatch, calisthenics and major hypertrophy groups where evidence permits.
Use improved / maintained / declined / insufficient; when unmatched setup or
missing data prevents comparison, return insufficient. For catches without stands,
never claim they were deliberate unless notes establish it. Distinguish load,
technique, volume, exposure and outcomes. Account for load-sensitive knee reports
and other recovery constraints. The next week's three or fewer priorities must
be modest, measurable, evidence-based and permit recovery-related deferral.
Evaluate last week's priorities separately for adherence versus performance.

Return ONLY one valid JSON object with EXACTLY these top-level keys:
{
 "report_markdown": "Detailed concise WhatsApp-spacing weekly narrative, no invented measurements",
 "performance_assessment": [
  {"area":"snatch", "scope":"workstream", "verdict":"insufficient",
   "statement":"Explanation", "evidence":["Sourced recorded observation"]}
 ],
 "previous_plan_evaluation": [
  {"experiment_id":null,"statement":"Previous target",
   "adherence":"unverified", "outcome":"What occurred or uncertain", "note":"Basis"}
 ],
 "next_week_priorities": [
  {"rank":1,"experiment_id":null,"workstream":"hypertrophy","target":"Triceps",
   "observation":"Sourced observation","recommendation":"Modest actionable focus",
   "measurement":"How next week will assess it","limit":"Recovery boundary or null",
   "level":"medium"}
 ],
 "warnings": ["Gaps in the records and other caveats"]
}

Maximum three priorities. Maximum ten previous-plan evaluations.
'area' should be one of snatch, calisthenics, or a muscle group slug
from official analysis. 'scope' is workstream or muscle_group.
Each verdict must be explained using the official figures or marked insufficient.
IMPORTANT: the app checks ALL Arabic numerals in the narrative, evidence,
recommendation text, warnings and targets against numbers present in its saved
source snapshot. Use a numeral only if it occurs in the input evidence.
Spell out any new proposed future set counts instead of writing an unsupported
number. Do not invent additional figures, percentages, weight values or dates.
Do not output any explanations or code fences outside the JSON object.
"""


def ask_anthropic(facts: dict, *, repair: str | None = None) -> dict:
    key = get_secret("ANTHROPIC_API_KEY")
    selected = {
        "week_start": facts.get("week_start"),
        "week_end": facts.get("week_end"),
        "week_complete": facts.get("week_complete"),
        "reading_note": facts.get("reading_note"),
        "analysis_version": facts.get("analysis_version"),
        "provenance": facts.get("provenance"),
        "analysis": facts.get("analysis"),
        "brief_markdown": facts.get("brief_markdown"),
        "previous_report": facts.get("previous_report"),
    }
    message = "Official app evidence bundle:\n" + json.dumps(selected, ensure_ascii=False)
    if len(message) > 190_000:
        raise BridgeError("Evidence bundle unusually large; aborting rather than silently truncating it.")
    if repair:
        message += "\nPrevious publication was rejected. Correct this precisely:\n" + repair
    response = http_json(
        "POST", ANTHROPIC_URL,
        payload={
            "model": MODEL,
            "max_tokens": 6500,
            "system": SYSTEM_PROMPT,
            "messages": [{"role": "user", "content": message}],
        },
        extra_headers={
            "x-api-key": key,
            "anthropic-version": ANTHROPIC_VERSION,
        },
        timeout=150,
    )
    blocks = response.get("content") or []
    output = "".join(b.get("text", "") for b in blocks if b.get("type") == "text").strip()
    if output.startswith("```"):
        output = re.sub(r"^```(?:json)?\s*|\s*```$", "", output, flags=re.IGNORECASE).strip()
    try:
        obj = json.loads(output)
    except json.JSONDecodeError as exc:
        raise BridgeError("AI did not return valid JSON. Nothing was published.") from exc
    if not isinstance(obj, dict):
        raise BridgeError("AI returned JSON, but not a report object.")
    required = {"report_markdown", "performance_assessment", "previous_plan_evaluation",
                "next_week_priorities", "warnings"}
    missing = required.difference(obj)
    if missing:
        raise BridgeError(f"Report missing fields: {', '.join(sorted(missing))}")
    if not isinstance(obj["report_markdown"], str) or not obj["report_markdown"].strip():
        raise BridgeError("Empty report_markdown. Nothing was published.")
    for field in ("performance_assessment", "previous_plan_evaluation", "next_week_priorities", "warnings"):
        if not isinstance(obj[field], list):
            raise BridgeError(f"Invalid list in generated report: {field}")
    if len(obj["next_week_priorities"]) > 3:
        raise BridgeError("Generated too many next-week priorities.")
    return {k: obj[k] for k in required}


def state_load() -> dict:
    if not STATE_FILE.is_file():
        return {}
    try:
        data = json.loads(STATE_FILE.read_text(encoding="utf-8"))
        return data if isinstance(data, dict) else {}
    except (OSError, json.JSONDecodeError):
        return {}


def state_save(data: dict) -> None:
    STATE_DIR.mkdir(parents=True, exist_ok=True)
    temp = STATE_FILE.with_suffix(".tmp")
    temp.write_text(json.dumps(data, indent=2), encoding="utf-8")
    temp.replace(STATE_FILE)


def generate_or_publish(week: str, *, preview: bool, force: bool = False) -> None:
    state = state_load()
    if not preview and week in state and not force:
        print(f"Already published on this computer for {week}: {state[week]}. Skipping.")
        print("Use --force only if a corrected report is genuinely intended.")
        return

    print(f"Reading official week analysis for {week} ...")
    facts = read_week(week)
    print("Generating a structured weekly coaching report using Anthropic...")
    report = ask_anthropic(facts)
    body = {"week_start": week, **report, "publish": not preview, "force": force}

    if preview:
        print("\n[STEP 3: PREVIEW ONLY] This has NOT been published:\n")
        print(json.dumps(body, indent=2, ensure_ascii=False))
        return

    print("Submitting through the app's numerical verifier and publish endpoint...")
    result = http_json("POST", APP_URL + "/api/coach/weekly-report",
                       token=get_secret("COACH_API_TOKEN"), payload=body)
    if not (result.get("ok") is True and result.get("published") is True
            and (result.get("verifier") or {}).get("status") == "passed"):
        unsourced = (result.get("verifier") or {}).get("unsourced") or []
        raise BridgeError(
            "Not published. The app rejected or kept the report as a draft. "
            f"Unsourced numeric claims: {unsourced}. "
            f"App response: {result.get('message') or result.get('error') or result}"
        )
    receipt = result.get("report") or {}
    print("PUBLISHED SUCCESSFULLY:", receipt.get("week_start"),
          "version", receipt.get("report_version"), "ID", receipt.get("id"))
    print("Open the Fitness Observatory Coach page to see the published review.")
    state[week] = {
        "report_id": receipt.get("id"),
        "version": receipt.get("report_version"),
        "published_utc": datetime.now(timezone.utc).isoformat(),
    }
    state_save(state)


def schedule_windows() -> None:
    if os.name != "nt":
        raise BridgeError("This scheduler setup supports Windows only. Use the OS scheduler elsewhere.")
    get_secret("COACH_API_TOKEN")
    get_secret("ANTHROPIC_API_KEY")
    python = sys.executable
    source = str(Path(__file__).resolve())
    task_run = subprocess.list2cmdline([python, source, "publish", "--scheduled"])
    cmd = ["schtasks", "/Create", "/SC", "WEEKLY", "/D", "SUN", "/ST", "19:00",
           "/TN", TASK_NAME, "/TR", task_run, "/F"]
    print("[STEP 3] Creating an OS-level weekly task for Sundays at 19:00 LOCAL Windows time.")
    print("  Your PC must be powered on and able to run scheduled tasks.")
    print("  Confirm the Windows clock is set to the UK timezone.")
    result = subprocess.run(cmd, capture_output=True, text=True)
    if result.returncode != 0:
        raise BridgeError("Windows Task Scheduler registration failed: " + (result.stderr or result.stdout))
    print("  Task installed:", TASK_NAME)
    print("  Scheduler response:", result.stdout.strip())
    print("  Log file:", LOG_FILE)
    print("  This is a LOCAL alternative, not a Vercel cron and not the ChatGPT automation.")


def scheduled_main() -> None:
    STATE_DIR.mkdir(parents=True, exist_ok=True)
    with LOG_FILE.open("a", encoding="utf-8") as fh:
        with redirect_stdout(fh), redirect_stderr(fh):
            print(f"\n[{datetime.now().isoformat(timespec='seconds')}] Scheduled run started")
            try:
                week = week_to_read(None)
                generate_or_publish(week, preview=False)
                print("Scheduled run completed without an exception.")
            except Exception as exc:
                print(f"FAILED: {type(exc).__name__}: {exc}")
                raise


def main() -> int:
    parser = argparse.ArgumentParser(description="Fitness Observatory weekly coaching API bridge")
    cmds = parser.add_subparsers(dest="command", required=True)
    cmds.add_parser("setup", help="Store token and optional Anthropic key in Windows Credential Manager")
    c = cmds.add_parser("check", help="Read week facts and optionally submit a harmless draft")
    c.add_argument("--week", help="Monday YYYY-MM-DD; default last finished week")
    c.add_argument("--draft", action="store_true", help="POST an unpublished test draft")
    prev = cmds.add_parser("preview", help="Generate a real weekly report without publishing")
    prev.add_argument("--week", help="Monday YYYY-MM-DD; default last finished week")
    pub = cmds.add_parser("publish", help="Generate, verify and publish a real weekly report")
    pub.add_argument("--week", help="Monday YYYY-MM-DD; default last finished week")
    pub.add_argument("--force", action="store_true", help="Explicitly supersede an existing weekly reading")
    pub.add_argument("--scheduled", action="store_true", help=argparse.SUPPRESS)
    cmds.add_parser("schedule", help="Install Sunday 19:00 Windows scheduled task")
    args = parser.parse_args()
    try:
        if args.command == "setup":
            setup()
        elif args.command == "check":
            connection_check(week_to_read(args.week), draft=args.draft)
        elif args.command == "preview":
            generate_or_publish(week_to_read(args.week), preview=True)
        elif args.command == "publish":
            if args.scheduled:
                scheduled_main()
            else:
                generate_or_publish(week_to_read(args.week), preview=False, force=args.force)
        elif args.command == "schedule":
            schedule_windows()
        return 0
    except BridgeError as exc:
        print("ERROR:", exc, file=sys.stderr)
        return 1
    except Exception as exc:
        print("UNEXPECTED ERROR:", type(exc).__name__, str(exc), file=sys.stderr)
        return 2


if __name__ == "__main__":
    raise SystemExit(main())

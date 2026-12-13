"""Release test report: reads the JUnit results of the server tests and the screen tests, writes the run summary and
emails it (owner, 13 Dec 2026): every release run sends one email, passed or failed, with QA or PRODUCTION in the
subject so a QA failure is never mistaken for a production one.

    python test_report.py <results folder>
Environment: ENV_LABEL (QA / PRODUCTION), COMMIT, COMMIT_TITLE, RUN_URL, OVERRIDE_REASON (a "release anyway" run),
REPORT_EMAIL (sender and recipient; repository variable), GMAIL_APP_PASSWORD (secret). Without the last two it only
writes the summary. Always exits 0: the deploy job decides from the test jobs' results, not from this report.
"""
import os
import re
import smtplib
import sys
import xml.etree.ElementTree as ET
from collections import defaultdict
from email.message import EmailMessage
from pathlib import Path

LAYERS = {"server.xml": "Server tests", "screens.xml": "Screen tests"}
AREAS = {"AUTH": "Sign up and login", "BILL": "Bills", "CREDIT": "Credit", "QUOTE": "Quotes", "ADMIN": "App overview"}


def read(folder: Path):
    """Every test case as (layer, area, name, status, message); and the layers whose results are missing."""
    cases, missing = [], []
    for file, layer in LAYERS.items():
        found = list(folder.rglob(file))
        if not found:
            missing.append(layer)
            continue
        for case in ET.parse(found[0]).getroot().iter("testcase"):
            name, cls = case.get("name", ""), case.get("classname", "")
            bad = case.find("failure") if case.find("failure") is not None else case.find("error")
            status = "failed" if bad is not None else "skipped" if case.find("skipped") is not None else "passed"
            message = ((bad.get("message") or bad.text or "") if bad is not None else "").strip().splitlines()
            if layer == "Server tests":
                area = cls.rsplit(".", 1)[-1].removeprefix("test_").replace("_", " ").capitalize() or "Other"
            else:
                m = re.match(r"([A-Z]+)-\d+", name)
                area = AREAS.get(m.group(1), m.group(1)) if m else "Other"
            cases.append((layer, area, name, status, message[0][:300] if message else ""))
    return cases, missing


def build(cases, missing):
    env = os.environ.get("ENV_LABEL", "QA").upper()
    commit = os.environ.get("COMMIT", "")[:7]
    title = os.environ.get("COMMIT_TITLE", "").splitlines()[0][:120] if os.environ.get("COMMIT_TITLE") else ""
    run = os.environ.get("RUN_URL", "")
    override = os.environ.get("OVERRIDE_REASON", "").strip()
    counted = [c for c in cases if c[3] != "skipped"]
    failed = [c for c in counted if c[3] == "failed"]
    total = len(counted)
    ok = not failed and not missing

    if ok:
        subject = f"[Hara Hisaab] {env} tests passed: all {total} of {total}"
    elif override:
        subject = f"[Hara Hisaab] {env} released anyway: {len(failed)} of {total} tests failed"
    else:
        subject = f"[Hara Hisaab] {env} release blocked: {len(failed)} of {total} tests failed"
    if missing and not failed:
        subject = subject.replace(f"{len(failed)} of {total} tests failed", f"{' and '.join(missing).lower()} did not run")

    lines = [f"Environment: {env}", f"Version: {commit} {title}".rstrip(), ""]
    if override:
        lines += [f"Released anyway by the person releasing. Reason: {override}", ""]
    if missing:
        lines += [f"Did not run (the job stopped before its tests): {', '.join(missing)}", ""]
    if failed:
        lines += [f"FAILED ({len(failed)} of {total}):"]
        lines += [f"  - [{layer}] {name}\n      {msg}" if msg else f"  - [{layer}] {name}" for layer, _a, name, _s, msg in failed]
        lines += [""]
    lines += [("All tests passed." if ok else "Results by area:"), ""]
    by = defaultdict(lambda: [0, 0])
    for layer, area, _n, status, _m in counted:
        by[(layer, area)][0] += status == "passed"
        by[(layer, area)][1] += 1
    for layer in LAYERS.values():
        rows = sorted((a, p, t) for (lay, a), (p, t) in by.items() if lay == layer)
        if rows:
            passed = sum(p for _a, p, _t in rows)
            lines += [f"{layer}: {passed} of {sum(t for _a, _p, t in rows)} passed"]
            lines += [f"  {a}: {p}/{t}" + ("" if p == t else "  <-- failures") for a, p, t in rows]
            lines += [""]
    screens = [c for c in counted if c[0] == "Screen tests"]
    if screens:
        lines += ["Screen tests:"] + [f"  {'PASS' if s == 'passed' else 'FAIL'}  {n}" for _l, _a, n, s, _m in screens] + [""]
    if run:
        lines += [f"Full report, logs and screenshots of failing screens: {run}"]
    return subject, "\n".join(lines), ok


def send(subject: str, body: str):
    to, password = os.environ.get("REPORT_EMAIL", "").strip(), os.environ.get("GMAIL_APP_PASSWORD", "").replace(" ", "")
    if not to or not password:
        print("no REPORT_EMAIL or GMAIL_APP_PASSWORD: the report is not emailed")
        return
    msg = EmailMessage()
    msg["Subject"], msg["From"], msg["To"] = subject, f"Hara Hisaab releases <{to}>", to
    msg.set_content(body)
    try:
        with smtplib.SMTP_SSL("smtp.gmail.com", 465, timeout=30) as smtp:
            smtp.login(to, password)
            smtp.send_message(msg)
        print("report emailed")
    except Exception as e:  # the email is a courtesy: the run's own result still stands
        print(f"could not email the report: {type(e).__name__}: {e}")


def main():
    cases, missing = read(Path(sys.argv[1] if len(sys.argv) > 1 else "."))
    subject, body, _ok = build(cases, missing)
    print(subject + "\n\n" + body)
    if summary := os.environ.get("GITHUB_STEP_SUMMARY"):
        with open(summary, "a", encoding="utf-8") as f:
            f.write(f"## {subject}\n\n```\n{body}\n```\n")
    send(subject, body)


if __name__ == "__main__":
    main()

#!/usr/bin/env python3
"""wiki_check.py - keep a project's business wiki honest. Standard library only.

Usage (run from anywhere; --root defaults to the current directory):

  python wiki_check.py lint      # structure, front matter, links, tone problems
  python wiki_check.py coverage  # source files no wiki page claims
  python wiki_check.py scenarios # check BDD definitions and source review evidence
  python wiki_check.py drift     # pages whose source code changed after the page did
  python wiki_check.py review wiki/billing/invoices.md ...   # mark pages as re-verified today
  python wiki_check.py for src/billing/refunds.py ...        # which wiki pages describe this code?

Options: --root DIR (project root), --wiki NAME (wiki folder, default "wiki"), --strict
(exit 1 on warnings that CI should block: stale pages for `drift`, uncovered files for
`coverage`, any warning for `lint`).

Wiki pages declare the code they describe in YAML-ish front matter:

  ---
  title: Invoicing
  type: capability        # capability (default) | index | glossary | conventions
  status: draft           # draft = generated from code, unconfirmed | reviewed
  sources:
    - src/billing/invoices/
  last_reviewed: 2026-11-23
  ---

Paths that are legitimately technical (no business meaning) can be listed, one glob per
line, in <wiki>/.coverage-ignore so `coverage` stops reporting them.
"""
import argparse
import hashlib
import json
import datetime as dt
import fnmatch
import os
import re
import subprocess
import sys
import time
from collections import defaultdict
from pathlib import Path

CODE_EXT = {
    ".py", ".js", ".jsx", ".ts", ".tsx", ".mjs", ".cjs", ".java", ".kt", ".kts", ".scala",
    ".go", ".rs", ".rb", ".php", ".cs", ".fs", ".swift", ".m", ".c", ".cc", ".cpp", ".h",
    ".hpp", ".sql", ".vue", ".svelte", ".dart", ".ex", ".exs", ".clj", ".lua", ".r", ".sh",
}
SKIP_DIRS = {
    ".git", "node_modules", "vendor", "dist", "build", "target", "out", "__pycache__",
    ".venv", "venv", "env", ".tox", ".idea", ".vscode", ".next", "coverage", "bin", "obj",
    "tests", "test", "__tests__", "spec", "specs", "e2e", "fixtures", "mocks", "migrations",
    "generated", ".gradle",
}
SKIP_FILE_PATTERNS = ["*.test.*", "*.spec.*", "*_test.*", "test_*.py", "conftest.py",
                      "*.min.js", "*.d.ts", "setup.py", "*.config.js", "*.config.ts"]
EXEMPT_NAMES = {"index.md", "glossary.md", "conventions.md", "readme.md"}


# ---------------------------------------------------------------- helpers
def git(root, *args):
    return subprocess.run(["git", "-C", str(root), *args], capture_output=True, text=True)


def in_git(root):
    try:
        return git(root, "rev-parse", "--is-inside-work-tree").stdout.strip() == "true"
    except FileNotFoundError:
        return False


def list_files(root):
    """Project files as posix paths relative to root (tracked + untracked-not-ignored)."""
    if in_git(root):
        r = git(root, "ls-files", "-co", "--exclude-standard")
        if r.returncode == 0:
            return sorted({p for p in r.stdout.splitlines() if p})
    out = []
    for dirpath, dirnames, filenames in os.walk(root):
        dirnames[:] = [d for d in dirnames if d not in {".git", "node_modules", "__pycache__",
                                                         ".venv", "venv", "dist", "build"}]
        for f in filenames:
            out.append(os.path.relpath(os.path.join(dirpath, f), root).replace(os.sep, "/"))
    return sorted(out)


def strip_comment(v):
    return re.sub(r"\s+#.*$", "", v).strip()


def parse_front_matter(text):
    m = re.match(r"^---\s*\n(.*?)\n---\s*(\n|$)", text, re.S)
    if not m:
        return None, text
    data, key = {}, None
    for line in m.group(1).splitlines():
        if not line.strip() or line.lstrip().startswith("#"):
            continue
        item = re.match(r"^\s+-\s+(.*)$", line)
        if item and key is not None:
            if not isinstance(data.get(key), list):
                data[key] = []
            data[key].append(strip_comment(item.group(1)).strip("\"'"))
            continue
        k, _, v = line.partition(":")
        key, v = k.strip(), strip_comment(v)
        if v.startswith("[") and v.endswith("]"):
            data[key] = [s.strip().strip("\"'") for s in v[1:-1].split(",") if s.strip()]
        elif v == "":
            data[key] = []
        else:
            data[key] = v.strip("\"'")
    return data, text[m.end():]


def matches(entry, path):
    e = entry.strip()
    while e.startswith("./"):
        e = e[2:]
    if any(c in e for c in "*?["):
        variants = {e, e.replace("**/", "")}
        return any(fnmatch.fnmatch(path, v) or fnmatch.fnmatch(path, v.rstrip("/") + "/*")
                   for v in variants)
    e = e.rstrip("/")
    return path == e or path.startswith(e + "/")


def is_technical(path):
    parts = path.split("/")
    if any(p in SKIP_DIRS for p in parts[:-1]):
        return True
    name = parts[-1]
    return any(fnmatch.fnmatch(name, pat) for pat in SKIP_FILE_PATTERNS)


class Wiki:
    def __init__(self, root, wiki_name):
        self.root = Path(root).resolve()
        self.dir = self.root / wiki_name
        self.name = wiki_name
        self.pages = []  # (relpath-to-root posix, front matter or None, body)
        if self.dir.is_dir():
            for p in sorted(self.dir.rglob("*.md")):
                rel = p.relative_to(self.root).as_posix()
                if "/tools/" in rel or "/." in rel:
                    continue
                fm, body = parse_front_matter(p.read_text(encoding="utf-8", errors="replace"))
                self.pages.append((rel, fm, body))

    def ignore_globs(self):
        f = self.dir / ".coverage-ignore"
        if not f.exists():
            return []
        return [l.strip() for l in f.read_text().splitlines()
                if l.strip() and not l.strip().startswith("#")]


def claims_code(rel):
    """Only capability pages claim source code; index/glossary/conventions pages are navigation."""
    return Path(rel).name.lower() not in EXEMPT_NAMES


def need_wiki(w):
    if not w.pages:
        print(f"No wiki pages found under {w.dir}. Nothing to check.")
        sys.exit(2)


# ---------------------------------------------------------------- lint
LINK = re.compile(r"(?<!!)\[[^\]]*\]\(([^)\s]+)(?:\s+\"[^\"]*\")?\)")
FENCE = re.compile(r"```.*?```", re.S)
IDENT = re.compile(r"`(?:[A-Za-z_][\w.]*\(\)|[a-z]+[A-Z]\w*|[a-z]+_[a-z_0-9]+|[\w./-]+\.\w{1,5})`")


def cmd_lint(w, files, strict):
    need_wiki(w)
    errors, warns = [], []
    page_set = {rel for rel, _, _ in w.pages}
    linked = set()
    for rel, fm, body in w.pages:
        name = Path(rel).name.lower()
        exempt = name in EXEMPT_NAMES
        if fm is None:
            if name not in {"conventions.md", "readme.md"}:
                errors.append(f"{rel}: missing front matter (--- block with title, sources, last_reviewed)")
            fm = {}
        else:
            if not fm.get("title"):
                errors.append(f"{rel}: front matter has no title")
            lr = fm.get("last_reviewed", "")
            if not re.match(r"^\d{4}-\d{2}-\d{2}$", str(lr)):
                (warns if exempt else errors).append(f"{rel}: last_reviewed missing or not YYYY-MM-DD")
        ptype = fm.get("type", "index" if exempt else "capability")
        sources = fm.get("sources", [])
        if ptype == "capability" and not exempt and not sources:
            errors.append(f"{rel}: capability page lists no sources (which code does it describe?)")
        if isinstance(sources, list):
            for s in sources:
                if not any(matches(s, f) for f in files) and not (w.root / s).exists():
                    errors.append(f"{rel}: source '{s}' matches no file or directory")
        text = FENCE.sub("", body)
        for target in dict.fromkeys(LINK.findall(text)):
            if re.match(r"^(https?:|mailto:|#)", target):
                continue
            tpath = target.split("#")[0]
            if not tpath:
                continue
            resolved = (w.root / rel).parent.joinpath(tpath).resolve()
            if not resolved.exists():
                errors.append(f"{rel}: broken link -> {target}")
                continue
            try:
                rr = resolved.relative_to(w.root).as_posix()
            except ValueError:
                continue
            linked.add(rr + "/index.md" if resolved.is_dir() else rr)
        if FENCE.search(body) and name != "conventions.md":
            warns.append(f"{rel}: contains a fenced code block - wiki pages describe business behaviour, not code")
        n_ident = len(IDENT.findall(text))
        if n_ident > 5 and name != "conventions.md":
            warns.append(f"{rel}: {n_ident} code-like identifiers in backticks - is this page too technical?")
        if body.count("\n") > 400:
            warns.append(f"{rel}: over 400 lines - consider splitting into smaller capability pages")
    top_index = f"{w.name}/index.md"
    if top_index not in page_set:
        errors.append(f"{top_index}: missing - the wiki needs an entry point")
    for rel in sorted(page_set):
        if rel != top_index and rel not in linked:
            warns.append(f"{rel}: not linked from any other wiki page (orphan)")
    for d in sorted({Path(r).parent.as_posix() for r in page_set}):
        if f"{d}/index.md" not in page_set and d != w.name:
            warns.append(f"{d}/: directory has no index.md")
    drafts = [r for r, fm, _ in w.pages if fm and fm.get("status") == "draft"]
    for e in errors:
        print("ERROR", e)
    for x in warns:
        print("WARN ", x)
    print(f"\n{len(w.pages)} pages, {len(errors)} errors, {len(warns)} warnings; "
          f"{len(drafts)} pages still status: draft (not yet confirmed by a person)")
    return 1 if errors or (strict and warns) else 0


# ---------------------------------------------------------------- coverage
def cmd_coverage(w, files, strict):
    need_wiki(w)
    entries = [s for rel, fm, _ in w.pages if fm and claims_code(rel) for s in (fm.get("sources") or [])]
    ignore = w.ignore_globs()
    code = [f for f in files
            if Path(f).suffix.lower() in CODE_EXT
            and not f.startswith(w.name + "/")
            and not is_technical(f)
            and not any(matches(g, f) for g in ignore)]
    uncovered = [f for f in code if not any(matches(e, f) for e in entries)]
    covered = len(code) - len(uncovered)
    pct = 100 * covered / len(code) if code else 100
    print(f"Coverage: {covered}/{len(code)} source files claimed by a wiki page ({pct:.0f}%)")
    if uncovered:
        groups = defaultdict(list)
        for f in uncovered:
            groups[Path(f).parent.as_posix()].append(f)
        print("\nNot described by any page (add a page, extend `sources`, or list purely technical "
              f"paths in {w.name}/.coverage-ignore):")
        for d in sorted(groups):
            names = ", ".join(Path(x).name for x in groups[d][:4])
            more = f" +{len(groups[d]) - 4} more" if len(groups[d]) > 4 else ""
            print(f"  {d}/  ({len(groups[d])} files: {names}{more})")
    return 1 if strict and uncovered else 0


# ---------------------------------------------------------------- drift
def last_commit_times(root):
    """{path: unix time of the newest commit touching it}, including deleted paths."""
    r = git(root, "log", "--name-only", "--no-renames", "--format=@@%ct")
    times, cur = {}, None
    for line in r.stdout.splitlines():
        if line.startswith("@@"):
            cur = int(line[2:])
        elif line and cur is not None and line not in times:
            times[line] = cur
    return times


def dirty_paths(root):
    r = git(root, "status", "--porcelain", "--untracked-files=all")
    out = set()
    for line in r.stdout.splitlines():
        out.add(line[3:].split(" -> ")[-1].strip().strip('"'))
    return out


def cmd_drift(w, files, strict):
    need_wiki(w)
    if not in_git(w.root):
        print("drift needs a git repository (it compares commit times of pages and their sources).")
        return 2
    times, dirty, now = last_commit_times(w.root), dirty_paths(w.root), int(time.time())
    stale = []
    for rel, fm, _ in w.pages:
        sources = (fm or {}).get("sources") or []
        if not sources or not claims_code(rel):
            continue
        page_ts = now if rel in dirty else times.get(rel)
        if page_ts is None:  # page never committed and not modified: nothing to compare against
            continue
        changed = []
        for path in set(times) | dirty:
            if path.startswith(w.name + "/") or not any(matches(s, path) for s in sources):
                continue
            ts = now if path in dirty else times[path]
            if ts > page_ts:
                changed.append((ts, path, path in dirty))
        if changed:
            changed.sort(reverse=True)
            stale.append((rel, changed))
    if not stale:
        print("No drift: every page was updated at or after the latest change to its sources.")
        return 0
    print(f"{len(stale)} page(s) may be out of date (source code changed after the page did):\n")
    for rel, changed in stale:
        ts, path, is_dirty = changed[0]
        when = "uncommitted" if is_dirty else dt.datetime.fromtimestamp(ts).strftime("%Y-%m-%d")
        print(f"  {rel}\n    {len(changed)} changed source file(s); newest: {path} ({when})")
    print("\nFor each page: re-read it against the changed code. Update it if business behaviour "
          "changed; if it is still accurate, run `review <page>` to record that.")
    return 1 if strict else 0


# ---------------------------------------------------------------- for
def inside(entry, path):
    """True when a (non-glob) source entry lies inside the directory `path`."""
    if path in ("", "."):
        return True
    e = entry.strip()
    while e.startswith("./"):
        e = e[2:]
    return not any(c in e for c in "*?[") and e.rstrip("/").startswith(path + "/")


def cmd_for(w, targets):
    """Reverse lookup: given code paths, print the wiki pages an implementer should read first."""
    need_wiki(w)
    rc, found = 0, False
    for t in targets:
        p = Path(t)
        if p.is_absolute():
            try:
                p = p.resolve().relative_to(w.root)
            except ValueError:
                print(f"{t}: outside the project root\n")
                rc = 1
                continue
        path = p.as_posix()
        while path.startswith("./"):
            path = path[2:]
        path = path.rstrip("/")
        hits = []
        for rel, fm, body in w.pages:
            sources = (fm or {}).get("sources") or []
            if sources and claims_code(rel) and any(matches(s, path) or inside(s, path) for s in sources):
                hits.append((rel, fm, body))
        print(path or ".")
        if not hits:
            hint = ("it looks purely technical (utilities, tests, build); no page is expected"
                    if is_technical(path) else
                    "if it carries business behaviour this is a wiki gap: add a page or extend a "
                    "page's `sources`; if it is technical, add it to "
                    f"{w.name}/.coverage-ignore")
            print(f"  no wiki page claims this path; {hint}\n")
            continue
        found = True
        for rel, fm, body in hits:
            summary = re.search(r"\*\*In one sentence:\*\*\s*(.+)", body)
            rules = re.findall(r"^\|\s*(R\d+)\s*\|", body, re.M)
            print(f"  {rel}  [{fm.get('status', '?')}, reviewed {fm.get('last_reviewed', '?')}]")
            print(f"    {fm.get('title', '(untitled)')}"
                  + (f": {summary.group(1).strip()}" if summary else ""))
            if rules:
                print(f"    rules: {', '.join(rules)}")
        print()
    if found:
        print("Read these pages before changing the code, state the business intent you take "
              "from them, and update them in the same change if business behaviour changes.")
    return rc


# ---------------------------------------------------------------- review
def cmd_review(w, pages):
    today = dt.date.today().isoformat()
    rc = 0
    for p in pages:
        path = Path(p)
        if not path.is_absolute():
            path = Path.cwd() / p
        if not path.exists():
            print(f"not found: {p}")
            rc = 1
            continue
        text = path.read_text(encoding="utf-8")
        if re.search(r"^last_reviewed:.*$", text, re.M):
            new = re.sub(r"^last_reviewed:.*$", f"last_reviewed: {today}", text, count=1, flags=re.M)
        elif text.startswith("---"):
            new = text.replace("\n---", f"\nlast_reviewed: {today}\n---", 1)
        else:
            print(f"{p}: no front matter, cannot record review")
            rc = 1
            continue
        path.write_text(new, encoding="utf-8")
        print(f"{p}: last_reviewed -> {today}")
    return rc


def cmd_scenarios(w, files, strict):
    """Check the source review without executing the product or its tests."""
    need_wiki(w)
    issues = []
    count = 0
    for rel, fm, body in w.pages:
        if not claims_code(rel) or not fm or fm.get("type", "capability") != "capability":
            continue
        count += 1
        rules = set(re.findall(r"(?m)^\|\s*(R\d+)\s*\|", body))
        covered = set()
        ids = {}
        sections = re.split(r"(?m)^## Acceptance scenarios[ \t]*$", body)
        if len(sections) != 2:
            issues.append(f"{rel}: expected one Acceptance scenarios section")
            continue
        section = re.split(r"(?m)^## ", sections[1])[0]
        cases = re.split(r"(?m)^### ", section)[1:]
        if not cases:
            issues.append(f"{rel}: missing scenarios")
        for case in cases:
            title, _, steps = case.partition("\n")
            heading = re.fullmatch(r"(S[1-9]\d*)\s+[-–—]\s+(.+)", title.strip())
            if not heading or "<" in case:
                issues.append(f"{rel}: invalid scenario or placeholder: {title}")
                continue
            sid = heading[1]
            if sid in ids:
                issues.append(f"{rel}: duplicate {sid}")
            refs = set(re.findall(r"\bR\d+\b", title))
            covered.update(refs)
            if (rules and not refs) or refs - rules:
                issues.append(f"{rel} {sid}: missing or unknown rule reference")
            lines = [line.strip() for line in steps.splitlines() if line.strip()]
            ids[sid] = " ".join(" ".join(lines).partition("Then ")[2].split())
            keywords = [line.split()[0] for line in lines]
            if not re.fullmatch(r"Given( And)* When( And)* Then( And)*", " ".join(keywords)) or any(len(line.split()) < 2 for line in lines):
                issues.append(f"{rel} {sid}: expected complete Given, When, Then steps")
        for rule in sorted(rules - covered):
            issues.append(f"{rel}: {rule} has no scenario")

        # Bind the review to both sides, independent of commit dates or review stamps.
        sources = sorted(path for path in files if not path.startswith(w.name + "/")
                         and any(matches(entry, path) for entry in (fm.get("sources") or []))
                         and (w.root / path).is_file())
        if not sources:
            issues.append(f"{rel}: no matching sources to review")
            continue
        digest = hashlib.sha256()
        for path in [rel, *sources]:
            content = (w.root / path).read_bytes().replace(b"\r\n", b"\n")
            digest.update(path.encode() + b"\0" + hashlib.sha256(content).digest())
        fingerprint = digest.hexdigest()
        record = (w.root / rel).with_suffix(".review.json")
        print(f"{rel} {fingerprint}")
        try:
            review = json.loads(record.read_text(encoding="utf-8"))
        except (OSError, ValueError) as error:
            issues.append(f"{rel}: source review unavailable: {error}")
            continue
        if not isinstance(review, dict) or review.get("fingerprint") != fingerprint:
            issues.append(f"{rel}: stale or invalid source review")
        outcomes = review.get("outcomes") if isinstance(review, dict) else None
        if not isinstance(outcomes, list) or not outcomes:
            issues.append(f"{rel}: missing outcome inventory")
            continue
        verified = set()
        for i, item in enumerate(outcomes, 1):
            label = f"{rel} outcome {i}"
            if not isinstance(item, dict) or not all(isinstance(item.get(k), str) and item[k].strip()
                                                     for k in ("source", "scenario", "observed", "status", "evidence")):
                issues.append(f"{label}: incomplete evidence")
                continue
            sid = item["scenario"]
            if item["source"] not in sources or sid not in ids or item["status"] != "match":
                issues.append(f"{label}: {item['source']} {sid} {item['status']} — {item['observed']}")
            else:
                if " ".join(item["observed"].split()) != ids[sid]:
                    issues.append(f"{label} {sid}: expected {ids[sid]} / observed {item['observed']}")
                else:
                    verified.add(sid)
        for sid in sorted(ids.keys() - verified):
            issues.append(f"{rel} {sid}: no confirmed source outcome")
    for issue in issues:
        print(issue)
    print(f"{count} capabilities, {len(issues)} scenario review issues")
    return int(bool(issues))


def main():
    common = argparse.ArgumentParser(add_help=False)
    common.add_argument("--root", default=".", help="project root (default: current directory)")
    common.add_argument("--wiki", default="wiki", help="wiki folder name under the root")
    common.add_argument("--strict", action="store_true", help="exit 1 on warnings too")
    ap = argparse.ArgumentParser(description=__doc__, formatter_class=argparse.RawDescriptionHelpFormatter)
    sub = ap.add_subparsers(dest="cmd", required=True)
    for name in ("lint", "coverage", "drift", "scenarios"):
        sub.add_parser(name, parents=[common])
    rv = sub.add_parser("review", parents=[common])
    rv.add_argument("pages", nargs="+")
    fr = sub.add_parser("for", parents=[common], help="find the wiki pages that describe given code paths")
    fr.add_argument("targets", nargs="+", metavar="path")
    a = ap.parse_args()
    w = Wiki(a.root, a.wiki)
    if a.cmd == "for":
        sys.exit(cmd_for(w, a.targets))
    if a.cmd == "review":
        sys.exit(cmd_review(w, a.pages))
    files = list_files(w.root)
    sys.exit({"scenarios": cmd_scenarios, "lint": cmd_lint, "coverage": cmd_coverage, "drift": cmd_drift}[a.cmd](w, files, a.strict))


if __name__ == "__main__":
    main()

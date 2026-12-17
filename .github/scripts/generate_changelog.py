#!/usr/bin/env python3
"""Generate release-notes.md from commits compared against the latest GitHub release."""

from __future__ import annotations

import json
import os
import subprocess
import sys
from pathlib import Path


def run(cmd: list[str], check: bool = True) -> subprocess.CompletedProcess[str]:
    return subprocess.run(cmd, text=True, capture_output=True, check=check)


def get_latest_release_tag(current_tag: str) -> str:
    # 1. Try latest published GitHub release via gh CLI
    res = run(
        ["gh", "release", "list", "--limit", "5", "--json", "tagName"],
        check=False,
    )
    if res.returncode == 0 and res.stdout.strip():
        try:
            releases = json.loads(res.stdout)
            for item in releases:
                tag = (item.get("tagName") or "").strip()
                if tag and tag != current_tag:
                    return tag
        except json.JSONDecodeError:
            pass

    # 2. Fallback to previous semver git tag
    tags_res = run(["git", "tag", "--sort=-v:refname"], check=False)
    if tags_res.returncode == 0:
        for line in tags_res.stdout.splitlines():
            tag = line.strip()
            if tag and tag != current_tag:
                return tag

    return ""


def main() -> int:
    current_tag = (
        sys.argv[1] if len(sys.argv) > 1 else os.environ.get("CURRENT_TAG", "")
    ).strip()
    if not current_tag:
        print("Error: CURRENT_TAG argument or env var is required.", file=sys.stderr)
        return 1

    repo = os.environ.get("GITHUB_REPOSITORY", "").strip()
    prev_tag = get_latest_release_tag(current_tag)

    lines: list[str] = ["## What's Changed", ""]

    rev_range = f"{prev_tag}..{current_tag}" if prev_tag else current_tag
    log_res = run(
        ["git", "log", rev_range, "--no-merges", "--pretty=format:- %s (%h)"],
        check=False,
    )
    commits = log_res.stdout.strip()
    if commits:
        lines.append(commits)
    else:
        lines.append("- No changes recorded.")

    if prev_tag and repo:
        lines.extend(
            [
                "",
                f"**Full Changelog**: https://github.com/{repo}/compare/{prev_tag}...{current_tag}",
            ]
        )

    output = "\n".join(lines) + "\n"
    Path("release-notes.md").write_text(output, encoding="utf-8")
    print(output)
    return 0


if __name__ == "__main__":
    raise SystemExit(main())

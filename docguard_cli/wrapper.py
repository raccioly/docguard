#!/usr/bin/env python3
"""
DocGuard CLI — Python wrapper

Runs the Node.js DocGuard CLI via `npx` or a local installation.
This allows Python developers to use DocGuard without manually
installing npm. Node.js 18+ is required.

Usage:
    pip install docguard-cli
    docguard guard
    docguard diagnose
    docguard score
"""
# @implements docguard.trust-and-safety-fixes#FR-004

from importlib.metadata import PackageNotFoundError, version as pkg_version
import os
import shutil
import subprocess
import sys


def _package_version():
    """Return the installed docguard-cli PyPI version, or 'latest' if unavailable."""
    try:
        return pkg_version("docguard-cli")
    except PackageNotFoundError:
        return "latest"


def find_node():
    """Find a usable Node.js binary (>= 18)."""
    for cmd in ("node", "node18", "node20", "node22"):
        path = shutil.which(cmd)
        if path:
            try:
                version = subprocess.check_output(
                    [path, "--version"], text=True, stderr=subprocess.DEVNULL
                ).strip()
                major = int(version.lstrip("v").split(".")[0])
                if major >= 18:
                    return path
            except (subprocess.CalledProcessError, ValueError, OSError):
                continue
    return None


def find_npx():
    """Find npx binary."""
    return shutil.which("npx")


def find_local_cli():
    """Resolve a locally installed DocGuard CLI entry script.

    Checked BEFORE npx (see main) so a project that pins `docguard-cli` runs the
    PINNED version — offline-friendly and reproducible — instead of npx fetching
    from the network. Walks up from cwd only within the current repository/package
    boundary (stopping once `.git` or `package.json` is reached) and verifies that
    symlinks stay inside that directory.
    """
    directory = os.getcwd()
    while True:
        real_dir = os.path.realpath(directory)
        entry = os.path.join(
            directory, "node_modules", "docguard-cli", "cli", "docguard.mjs"
        )
        if os.path.isfile(entry):
            real_entry = os.path.realpath(entry)
            try:
                if os.path.commonpath([real_dir, real_entry]) == real_dir:
                    return real_entry
            except ValueError:
                pass
        if os.path.exists(os.path.join(directory, ".git")) or os.path.isfile(
            os.path.join(directory, "package.json")
        ):
            return None
        parent = os.path.dirname(directory)
        if parent == directory:
            return None
        directory = parent


def main():
    """Entry point for the `docguard` command."""
    args = sys.argv[1:]

    node = find_node()
    if not node:
        print(
            "Error: Node.js 18+ is required but not found.\n"
            "Install from: https://nodejs.org/\n"
            "Or via nvm:   nvm install 20",
            file=sys.stderr,
        )
        sys.exit(1)

    npx = find_npx()
    local_cli = find_local_cli()

    if local_cli:
        # Use locally installed DocGuard
        cmd = [node, local_cli] + args
    elif npx:
        # Pin npx to the matching PyPI package version rather than @latest.
        cmd = [npx, "-y", f"docguard-cli@{_package_version()}"] + args
    else:
        print(
            "Error: npx not found. Install Node.js 18+ which includes npm/npx.\n"
            "Install from: https://nodejs.org/",
            file=sys.stderr,
        )
        sys.exit(1)

    try:
        result = subprocess.run(cmd, check=False)
        sys.exit(result.returncode)
    except FileNotFoundError:
        print(f"Error: Could not execute: {' '.join(cmd)}", file=sys.stderr)
        sys.exit(1)
    except KeyboardInterrupt:
        sys.exit(130)


if __name__ == "__main__":
    main()

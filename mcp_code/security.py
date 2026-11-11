"""Path and content policy shared by all entry points."""
from __future__ import annotations

import os
import re
import stat
from pathlib import Path, PurePath


class PolicyError(ValueError):
    pass


SECRET_NAMES = {
    ".env", ".env.local", ".env.production", "id_rsa", "id_ed25519",
    "credentials.json", "secrets.json", "secrets.toml", ".npmrc", ".pypirc",
    "application-default-credentials.json", "kubeconfig",
}
SECRET_SUFFIXES = {".pem", ".key", ".p12", ".pfx", ".jks", ".keystore"}
HIDDEN_DIRS = {".git", ".venv", "venv", "node_modules", "target", "build", "dist"}
MAX_TEXT_BYTES = 2_000_000


def is_secret(path: Path) -> bool:
    name = path.name.lower()
    return name in SECRET_NAMES or name.startswith(".env.") or path.suffix.lower() in SECRET_SUFFIXES


def _is_link(path: Path) -> bool:
    try:
        info = path.lstat()
    except FileNotFoundError:
        return False
    return stat.S_ISLNK(info.st_mode) or bool(getattr(info, "st_file_attributes", 0) & 0x400)


def validate_root(root: str | Path) -> Path:
    candidate = Path(root).expanduser().absolute()
    if not candidate.is_dir() or _is_link(candidate):
        raise PolicyError("Project root must be an existing physical directory")
    return candidate.resolve(strict=True)


def project_path(root: Path, relative: str, *, allow_root: bool = False) -> Path:
    if not isinstance(relative, str) or "\x00" in relative:
        raise PolicyError("Invalid path")
    clean = relative.replace("\\", "/")
    parts = clean.split("/")
    if clean in ("", "."):
        if allow_root:
            return root
        raise PolicyError("Project root cannot be modified")
    if clean.startswith("/") or re.match(r"^[A-Za-z]:", clean) or any(p in ("", ".", "..") for p in parts):
        raise PolicyError("Absolute and traversal paths are forbidden")
    if any(p.lower() in HIDDEN_DIRS for p in parts):
        raise PolicyError("Internal and dependency directories are blocked")
    base = root.resolve(strict=True)
    if _is_link(root):
        raise PolicyError("Project root is a link")
    current = root
    for part in parts:
        current = current / part
        if _is_link(current):
            raise PolicyError("Links and junction points are forbidden")
    resolved = current.resolve(strict=False)
    if os.path.commonpath((str(base), str(resolved))) != str(base):
        raise PolicyError("Path escapes the project")
    return current


def check_readable(path: Path, *, allow_secret: bool = False) -> None:
    if is_secret(path) and not allow_secret:
        raise PolicyError("Secret file access is blocked")
    if not path.is_file():
        raise PolicyError("File does not exist")
    if path.stat().st_size > MAX_TEXT_BYTES:
        raise PolicyError("File exceeds the text size limit")


def safe_text(path: Path, *, allow_secret: bool = False) -> str:
    check_readable(path, allow_secret=allow_secret)
    try:
        return path.read_text(encoding="utf-8")
    except (UnicodeError, OSError) as exc:
        raise PolicyError(f"Cannot read UTF-8 text: {exc}") from exc

"""wand-sdk for Python — the wandtools.com text pipeline primitives, ported.

Same block IDs, manifest format, recipe encoding and AES-GCM token format as
the JavaScript wand-sdk (MIT), so pipelines and share links interoperate.

    >>> from wand_sdk import run_text
    >>> run_text([{"id": "trim"}, {"id": "dedupe"}, {"id": "sort-az"}], " b\\na\\nb ")
    'a\\nb'

AES blocks need the optional extra:  pip install "wand-sdk[crypto]"
"""

from __future__ import annotations

import base64
import gzip
import hashlib
import hmac as _hmac
import html
import json
import os
import re
import unicodedata
import urllib.parse

__version__ = "0.4.0"
__all__ = ["TEXT_BLOCKS", "run_text", "validate_manifest",
           "encode_recipe", "decode_recipe", "encrypt_aes_gcm", "decrypt_aes_gcm"]


def _b64enc(t: str) -> str:
    return base64.b64encode(t.encode()).decode()


def _b64dec(t: str) -> str:
    return base64.b64decode(t).decode()


def _b64url(data: bytes) -> str:
    return base64.urlsafe_b64encode(data).decode().rstrip("=")


def _unb64url(s: str) -> bytes:
    return base64.urlsafe_b64decode(s + "=" * (-len(s) % 4))


_INVISIBLE = re.compile(
    "[\u200b-\u200f\u202a-\u202e\u2060-\u2064\ufeff\u00ad]")


def _slug_line(line: str) -> str:
    s = unicodedata.normalize("NFKD", line)
    s = "".join(c for c in s if not unicodedata.combining(c))
    s = re.sub(r"[^a-z0-9\u4e00-\u9fff]+", "-", s.lower())
    return s.strip("-")


def _jsonpath(data, expr: str):
    """Subset of the JS JSONPath-lite: $, $.a.b, $.a[*].b, $..key."""
    expr = (expr or "$").strip()
    if expr in ("", "$"):
        return data
    if expr.startswith("$.."):
        key = expr[3:]
        out = []

        def walk(v):
            if isinstance(v, dict):
                if key in v:
                    out.append(v[key])
                for x in v.values():
                    walk(x)
            elif isinstance(v, list):
                for x in v:
                    walk(x)

        walk(data)
        return out
    cur = [data]
    for part in re.findall(r"\.([\w-]+)|\[(\*|\d+)\]", expr[1:]):
        name, idx = part
        nxt = []
        for v in cur:
            if name and isinstance(v, dict) and name in v:
                nxt.append(v[name])
            elif idx == "*" and isinstance(v, list):
                nxt.extend(v)
            elif idx.isdigit() and isinstance(v, list) and int(idx) < len(v):
                nxt.append(v[int(idx)])
        cur = nxt
    return cur[0] if len(cur) == 1 else cur


def encrypt_aes_gcm(plaintext: str, password: str) -> str:
    """AES-256-GCM, PBKDF2-SHA256 100k — same v1.salt.iv.ct token as the JS SDK."""
    if not password:
        raise ValueError("Password is required for AES-GCM encryption")
    try:
        from cryptography.hazmat.primitives.ciphers.aead import AESGCM
    except ImportError as e:
        raise ImportError('AES blocks need: pip install "wand-sdk[crypto]"') from e
    salt, iv = os.urandom(16), os.urandom(12)
    key = hashlib.pbkdf2_hmac("sha256", password.encode(), salt, 100_000, 32)
    ct = AESGCM(key).encrypt(iv, plaintext.encode(), None)
    return f"v1.{_b64url(salt)}.{_b64url(iv)}.{_b64url(ct)}"


def decrypt_aes_gcm(token: str, password: str) -> str:
    if not password:
        raise ValueError("Password is required for AES-GCM decryption")
    try:
        from cryptography.hazmat.primitives.ciphers.aead import AESGCM
    except ImportError as e:
        raise ImportError('AES blocks need: pip install "wand-sdk[crypto]"') from e
    parts = token.strip().split(".")
    if len(parts) != 4 or parts[0] != "v1":
        raise ValueError("Expected v1.<salt>.<iv>.<ciphertext> token")
    salt, iv, ct = (_unb64url(p) for p in parts[1:])
    key = hashlib.pbkdf2_hmac("sha256", password.encode(), salt, 100_000, 32)
    try:
        return AESGCM(key).decrypt(iv, ct, None).decode()
    except Exception as e:
        raise ValueError("Decryption failed — wrong password or corrupted ciphertext") from e


def _grep(t: str, p: str) -> str:
    if not p:
        return t
    m = re.match(r"^/(.+)/([a-z]*)$", p, re.S)
    if m:
        flags = re.I if "i" in m.group(2) else 0
        rx = re.compile(m.group(1), flags)
        return "\n".join(l for l in t.split("\n") if rx.search(l))
    return "\n".join(l for l in t.split("\n") if p in l)


def _find_replace(t: str, p: str) -> str:
    if "=>" not in p:
        raise ValueError("Use format: find => replace")
    find, repl = p.split("=>", 1)
    return t.replace(find.strip(), repl.strip())


def _jwt_payload(t: str) -> str:
    parts = t.strip().split(".")
    if len(parts) < 2:
        raise ValueError("Expected a JWT with at least 2 dot-separated segments")
    return json.dumps(json.loads(_unb64url(parts[1])), indent=2, ensure_ascii=False)


def _word_count(t: str) -> str:
    words = len(re.findall(r"[^\W_]+", t, re.UNICODE))
    return f"Words: {words}\nCharacters: {len(t)}\nLines: {len(t.splitlines()) or 1}"


# id -> (display name, fn(text, param) -> str, default param or None)
TEXT_BLOCKS = {
    "trim": ("Trim lines", lambda t, p: "\n".join(l.strip() for l in t.split("\n")), None),
    "remove-empty": ("Remove empty lines", lambda t, p: "\n".join(l for l in t.split("\n") if l.strip()), None),
    "dedupe": ("Remove duplicate lines", lambda t, p: "\n".join(dict.fromkeys(t.split("\n"))), None),
    "sort-az": ("Sort lines A-Z", lambda t, p: "\n".join(sorted(t.split("\n"))), None),
    "sort-za": ("Sort lines Z-A", lambda t, p: "\n".join(sorted(t.split("\n"), reverse=True)), None),
    "reverse-lines": ("Reverse line order", lambda t, p: "\n".join(reversed(t.split("\n"))), None),
    "upper": ("UPPERCASE", lambda t, p: t.upper(), None),
    "lower": ("lowercase", lambda t, p: t.lower(), None),
    "title": ("Title Case", lambda t, p: re.sub(r"\b\w", lambda m: m.group(0).upper(), t.lower()), None),
    "slug-lines": ("Slugify each line", lambda t, p: "\n".join(_slug_line(l) for l in t.split("\n")), None),
    "strip-invisible": ("Strip invisible/zero-width chars", lambda t, p: _INVISIBLE.sub("", t), None),
    "base64-enc": ("Base64 encode", lambda t, p: _b64enc(t), None),
    "base64-dec": ("Base64 decode", lambda t, p: _b64dec(t.strip()), None),
    "gzip-b64": ("Gzip -> Base64", lambda t, p: base64.b64encode(gzip.compress(t.encode())).decode(), None),
    "gunzip-b64": ("Base64 -> Gunzip", lambda t, p: gzip.decompress(base64.b64decode(t)).decode(), None),
    "aes-encrypt": ("AES-256-GCM encrypt", lambda t, p: encrypt_aes_gcm(t, p), "my-secret-pass"),
    "aes-decrypt": ("AES-256-GCM decrypt", lambda t, p: decrypt_aes_gcm(t, p), "my-secret-pass"),
    "url-enc": ("URL encode", lambda t, p: urllib.parse.quote(t, safe=""), None),
    "url-dec": ("URL decode", lambda t, p: urllib.parse.unquote_plus(t), None),
    "json-format": ("JSON format", lambda t, p: json.dumps(json.loads(t), indent=2, ensure_ascii=False), None),
    "json-minify": ("JSON minify", lambda t, p: json.dumps(json.loads(t), separators=(",", ":"), ensure_ascii=False), None),
    "jsonpath": ("JSONPath query",
                 lambda t, p: (lambda r: r if isinstance(r, str) else json.dumps(r, indent=2, ensure_ascii=False))(_jsonpath(json.loads(t), p or "$")),
                 "$..email"),
    "jwt-payload": ("JWT decode payload", lambda t, p: _jwt_payload(t), None),
    "html-escape": ("HTML escape", lambda t, p: html.escape(t, quote=True), None),
    "rot13": ("ROT13", lambda t, p: t.translate(str.maketrans(
        "ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz",
        "NOPQRSTUVWXYZABCDEFGHIJKLMnopqrstuvwxyzabcdefghijklm")), None),
    "reverse-text": ("Reverse text", lambda t, p: t[::-1], None),
    "extract-emails": ("Extract emails", lambda t, p: "\n".join(re.findall(r"[\w.+-]+@[\w-]+\.[\w.]+", t)), None),
    "extract-urls": ("Extract URLs", lambda t, p: "\n".join(re.findall(r"https?://[^\s\"'<>]+", t)), None),
    "extract-ips": ("Extract IPv4s", lambda t, p: "\n".join(
        re.findall(r"\b(?:(?:25[0-5]|2[0-4]\d|[01]?\d?\d)\.){3}(?:25[0-5]|2[0-4]\d|[01]?\d?\d)\b", t)), None),
    "extract-numbers": ("Extract numbers", lambda t, p: "\n".join(re.findall(r"-?\d[\d,]*(?:\.\d+)?", t)), None),
    "grep": ("Filter lines (contains)", _grep, "ERROR"),
    "find-replace": ("Find & replace", _find_replace, "foo => bar"),
    "prefix-suffix": ("Wrap each line",
                      lambda t, p: "\n".join((p.split("|") + [""])[0] + l + (p.split("|") + ["", ""])[1] for l in t.split("\n")),
                      "- |"),
    "sha256": ("SHA-256 hash", lambda t, p: hashlib.sha256(t.encode()).hexdigest(), None),
    "hmac-sha256": ("HMAC-SHA256 sign",
                    lambda t, p: _hmac.new((p or "").encode(), t.encode(), hashlib.sha256).hexdigest(),
                    "whsec_example"),
    "word-count": ("Word count summary", lambda t, p: _word_count(t), None),
}


def run_text(chain, text: str) -> str:
    """Run a pipeline chain: [{"id": "trim"}, {"id": "grep", "param": "ERROR"}]."""
    out = str(text)
    for step in chain:
        block_id = step["id"] if isinstance(step, dict) else str(step)
        if block_id not in TEXT_BLOCKS:
            raise ValueError(f"unknown text block: {block_id}")
        _, fn, default = TEXT_BLOCKS[block_id]
        param = step.get("param", default) if isinstance(step, dict) else default
        out = fn(out, param)
    return out


IO_TYPES = ["text", "image", "json", "bytes"]


def validate_manifest(m) -> list:
    """Same checks as the JS SDK (text blocks only on the Python side)."""
    errors = []
    if not isinstance(m, dict):
        return ["manifest must be an object"]
    if m.get("manifestVersion") != 1:
        errors.append("manifestVersion must be 1")
    if not isinstance(m.get("name"), str) or not m["name"]:
        errors.append("name is required")
    if m.get("inputType") not in IO_TYPES:
        errors.append("inputType must be one of: " + ", ".join(IO_TYPES))
    if m.get("outputType") not in IO_TYPES:
        errors.append("outputType must be one of: " + ", ".join(IO_TYPES))
    blocks = m.get("blocks")
    has_blocks = isinstance(blocks, list) and len(blocks) > 0
    has_code = isinstance(m.get("code"), str) and bool(m["code"].strip())
    if not has_blocks and not has_code:
        errors.append("manifest must include non-empty blocks[] or code")
    if has_blocks:
        for b in blocks:
            if not isinstance(b, dict) or not isinstance(b.get("id"), str):
                errors.append("every block needs a string id")
            elif b["id"] != "custom-js" and b["id"] not in TEXT_BLOCKS:
                errors.append("unknown block for text: " + b["id"])
    return errors


def encode_recipe(recipe) -> str:
    """Base64url JSON — identical encoding to the JS SDK share links."""
    return _b64url(json.dumps(recipe, separators=(",", ":"), ensure_ascii=False).encode())


def decode_recipe(encoded: str):
    return json.loads(_unb64url(encoded))

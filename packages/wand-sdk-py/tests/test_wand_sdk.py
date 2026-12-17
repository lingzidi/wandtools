import sys
from pathlib import Path

sys.path.insert(0, str(Path(__file__).parent.parent / "src"))

from wand_sdk import (TEXT_BLOCKS, decode_recipe, encode_recipe, run_text,
                      validate_manifest)


def test_pipeline():
    assert run_text([{"id": "trim"}, {"id": "dedupe"}, {"id": "sort-az"}],
                    " b\na\nb ") == "a\nb"
    assert run_text(["extract-emails", "lower", "dedupe"],
                    "Mail A@x.com or a@x.com") == "a@x.com"


def test_roundtrips():
    assert run_text(["base64-enc", "base64-dec"], "你好 wand") == "你好 wand"
    assert run_text(["gzip-b64", "gunzip-b64"], "hello " * 50) == "hello " * 50
    assert run_text(["rot13", "rot13"], "Hello") == "Hello"


def test_recipe_and_manifest():
    recipe = {"blocks": [{"id": "trim"}]}
    assert decode_recipe(encode_recipe(recipe)) == recipe
    good = {"manifestVersion": 1, "name": "T", "inputType": "text",
            "outputType": "text", "blocks": [{"id": "trim"}]}
    assert validate_manifest(good) == []
    assert validate_manifest({"manifestVersion": 2})


def test_aes_js_compatible_shape():
    try:
        token = run_text([{"id": "aes-encrypt", "param": "pw"}], "secret")
    except ImportError:
        return  # crypto extra not installed
    assert token.startswith("v1.") and len(token.split(".")) == 4
    assert run_text([{"id": "aes-decrypt", "param": "pw"}], token) == "secret"


def test_block_count():
    assert len(TEXT_BLOCKS) >= 36

# wand-sdk (Python)

The [wandtools.com](https://wandtools.com) text pipeline primitives, ported to
Python. Same block IDs, manifest format, recipe encoding and AES-GCM token
format as the JavaScript [wand-sdk](https://wandtools.com/sdk/) (MIT), so
pipelines built in the browser run unchanged in Python and vice versa.

```bash
pip install wand-sdk            # zero dependencies
pip install "wand-sdk[crypto]"  # + AES-256-GCM blocks
```

```python
from wand_sdk import run_text, validate_manifest, encode_recipe

run_text([{"id": "trim"}, {"id": "dedupe"}, {"id": "sort-az"}], " b\na\nb ")
# 'a\nb'

run_text([{"id": "extract-emails"}, {"id": "lower"}, {"id": "dedupe"}],
         "Mail A@x.com or a@x.com")
# 'a@x.com'
```

36 text blocks: trim/dedupe/sort/slugify, Base64, gzip, AES-256-GCM
(JS-compatible `v1.salt.iv.ct` tokens), URL/JSON/JSONPath, JWT payload,
extract emails/URLs/IPs/numbers, grep, find-replace, SHA-256, HMAC-SHA256,
ROT13, word count and more. `TEXT_BLOCKS` lists them all.

Image blocks, the sandbox and QR rendering stay in the JS SDK — they need a
browser. License: MIT.

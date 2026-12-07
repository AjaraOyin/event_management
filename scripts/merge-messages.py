"""Merge translation fragments into messages/en.json and messages/fr.json.
Usage: python scripts/merge-messages.py <en-fragment.json> <fr-fragment.json>"""
import json, sys

def merge(base, add):
    for k, v in add.items():
        if isinstance(v, dict) and isinstance(base.get(k), dict):
            merge(base[k], v)
        else:
            base[k] = v

for lang, frag in (("en", sys.argv[1]), ("fr", sys.argv[2])):
    path = f"messages/{lang}.json"
    data = json.load(open(path, encoding="utf-8"))
    merge(data, json.load(open(frag, encoding="utf-8")))
    open(path, "w", encoding="utf-8", newline="\n").write(json.dumps(data, ensure_ascii=False, indent=2) + "\n")
print("merged")

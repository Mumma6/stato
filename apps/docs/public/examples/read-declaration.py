import argparse
import hashlib
import json
import sys
from urllib.error import HTTPError, URLError
from urllib.parse import urljoin, urlsplit
from urllib.request import Request, urlopen


def get_json(url, maximum_bytes):
    request = Request(url, headers={"User-Agent": "StatoDocsReader/1.0"})
    with urlopen(request, timeout=15) as response:
        if response.headers.get_content_type() != "application/json":
            raise ValueError(f"Expected JSON at {url}")
        body = response.read(maximum_bytes + 1)
        if len(body) > maximum_bytes:
            raise ValueError(f"JSON exceeds the reader's byte limit at {url}")
    print(f"GET {url} · {len(body)} bytes", file=sys.stderr)
    return json.loads(body)


def compact_json(value):
    return json.dumps(value, ensure_ascii=False, separators=(",", ":"))


parser = argparse.ArgumentParser(description="Read one published Stato declaration and its relations.")
parser.add_argument("manifest", help="URL of stato-site.json")
parser.add_argument("package")
parser.add_argument("release")
parser.add_argument("kind")
parser.add_argument("name")
parser.add_argument("--part", nargs=2, action="append", default=[], metavar=("KIND", "KEY"))
parser.add_argument("--side", choices=["none", "encoded", "type"], default="none")
selection = parser.parse_args()

try:
    manifest = get_json(selection.manifest, 256 * 1024)
    discovery = manifest.get("declarationDiscovery")
    if not discovery or discovery["version"] != 1:
        raise ValueError("This manifest does not advertise declaration discovery v1.")
    if {"name": selection.package, "release": selection.release} not in discovery["packages"]:
        raise ValueError("This manifest does not advertise that exact package and release.")
    prefix = discovery["directory"]
    if not prefix.startswith(manifest["base"] + "stato-facts/v1/"):
        raise ValueError("Unexpected declaration directory.")
    directory = urljoin(selection.manifest, prefix)
    if urlsplit(directory)[:2] != urlsplit(selection.manifest)[:2]:
        raise ValueError("Expected the declaration directory on the manifest's origin.")

    row = compact_json([selection.package, selection.kind, selection.name, selection.part, selection.side])
    digest = hashlib.sha256(compact_json([selection.release, row]).encode("utf-8")).hexdigest()
    url = urljoin(directory, f"{digest}.json")
    try:
        fact = get_json(url, min(discovery["maximumBytes"], 12 * 1024))
    except HTTPError as error:
        if error.code == 404:
            error.close()
            raise ValueError(f"GET {url} · 404. Declaration absent from this release or discovery coverage.") from None
        raise

    key = fact["key"]
    actual = [key["package"], key["kind"], key["name"], [[part["kind"], part["key"]] for part in key["path"]], key["side"]]
    if fact["version"] != 1 or fact["release"] != selection.release or compact_json(actual) != row:
        raise ValueError("The declaration does not match the requested release and key.")
    citation = fact["citation"]
    url = urljoin(selection.manifest, citation["route"])
    if "fragment" in citation:
        url += "#" + citation["fragment"]
    print(f"Citation: {url}", file=sys.stderr)
    print(json.dumps(fact, ensure_ascii=False, indent=2))
except (KeyError, OSError, URLError, ValueError) as error:
    parser.exit(1, f"{error}\n")

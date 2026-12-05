from urllib.request import Request, urlopen

url = "https://stato-docs.moarte6.workers.dev/reference/users-api/index.md"
request = Request(
    url,
    headers={"User-Agent": "StatoDocsReader/1.0 (+https://github.com/Mumma6/stato)"},
)

with urlopen(request, timeout=15) as response:
    media_type = response.headers.get_content_type()
    if media_type != "text/markdown":
        raise ValueError(f"Expected Markdown, received {media_type}")
    print(response.read().decode("utf-8-sig"), end="")

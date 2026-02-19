import json
import urllib.error
import urllib.parse
import urllib.request


class WikiImageError(Exception):
    pass


def _http_get_json(base_url, params, timeout=20):
    query = urllib.parse.urlencode(params)
    url = f"{base_url}?{query}"
    req = urllib.request.Request(url, method="GET")
    req.add_header("User-Agent", "fpapi-demo/1.0")
    try:
        with urllib.request.urlopen(req, timeout=timeout) as resp:
            try:
                return json.loads(resp.read().decode("utf-8"))
            except json.JSONDecodeError as exc:
                raise WikiImageError("Wiki API returned invalid JSON") from exc
    except urllib.error.HTTPError as exc:
        body = exc.read().decode("utf-8") if exc.fp else ""
        raise WikiImageError(f"Wiki API error ({exc.code}): {body}")
    except urllib.error.URLError as exc:
        reason = getattr(exc, "reason", exc)
        raise WikiImageError(f"Wiki API request failed: {reason}") from exc


def search_wiki_images(
    query, limit=1, wiki_api="https://commons.wikimedia.org/w/api.php"
):
    query_text = str(query or "").strip()
    if not query_text:
        raise WikiImageError("Missing search query")

    try:
        limit_value = int(limit)
    except (TypeError, ValueError) as exc:
        raise WikiImageError("Invalid limit: must be an integer between 1 and 10") from exc

    search_params = {
        "action": "query",
        "format": "json",
        "list": "search",
        "srsearch": query_text,
        "srnamespace": 6,
        "srlimit": max(1, min(10, limit_value)),
        "srlanguage": "en",
    }
    search_data = _http_get_json(wiki_api, search_params)
    results = search_data.get("query", {}).get("search", [])
    if not results:
        return []

    titles = "|".join([item["title"] for item in results])
    info_params = {
        "action": "query",
        "format": "json",
        "prop": "imageinfo",
        "iiprop": "url|mime",
        "titles": titles,
    }
    info_data = _http_get_json(wiki_api, info_params)
    pages = info_data.get("query", {}).get("pages", {})
    images = []
    for page in pages.values():
        imageinfo = page.get("imageinfo")
        if not imageinfo:
            continue
        info = imageinfo[0]
        images.append(
            {
                "title": page.get("title"),
                "url": info.get("url"),
                "mime": info.get("mime"),
            }
        )
    return images


def verify_image_url(url, timeout=20):
    if not url:
        return False, None
    headers = {"User-Agent": "fpapi-demo/1.0"}
    req = urllib.request.Request(url, method="HEAD", headers=headers)
    try:
        with urllib.request.urlopen(req, timeout=timeout) as resp:
            content_type = resp.headers.get("Content-Type")
            return bool(
                content_type and content_type.startswith("image/")
            ), content_type
    except urllib.error.HTTPError:
        pass
    except urllib.error.URLError:
        return False, None

    req = urllib.request.Request(url, method="GET", headers=headers)
    req.add_header("Range", "bytes=0-1023")
    try:
        with urllib.request.urlopen(req, timeout=timeout) as resp:
            content_type = resp.headers.get("Content-Type")
            return bool(
                content_type and content_type.startswith("image/")
            ), content_type
    except urllib.error.URLError:
        return False, None

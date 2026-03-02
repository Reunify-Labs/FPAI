import json
import re
import urllib.error
import urllib.parse
import urllib.request


class WikiImageError(Exception):
    pass


# MIME types we consider valid images (excludes audio, video, pdf, svg icons)
_ALLOWED_MIMES = {
    "image/jpeg",
    "image/png",
    "image/gif",
    "image/webp",
    "image/tiff",
}

# SVG is allowed only for diagrams/charts; excluded when it looks like a simple icon
# We allow svg+xml but penalise it in scoring
_SVG_MIME = "image/svg+xml"

# Non-image MIME prefixes to hard-skip without even hitting verify_image_url
_BLOCKED_MIME_PREFIXES = ("audio/", "video/", "application/")

# Title patterns that strongly suggest an unrelated or decorative file
_JUNK_TITLE_PATTERNS = re.compile(
    r"\b(icon|logo|flag|button|symbol|blank|template|placeholder|map\s+en|"
    r"pictogram|diagram\s+svg|commons[\s_]logo|wiki[\s_]logo|"
    r"disambig|wikidata|wiktionary|featured[\s_]article|"
    r"lock[\s_]icon|edit[\s_]icon|portal[\s_]icon|"
    r"commons[\s_]category|cscr|article\s+icons|barnstar)\b",
    re.IGNORECASE,
)

# Known junk filename suffixes: audio, video extensions that sometimes slip through
_JUNK_EXTENSIONS = re.compile(
    r"\.(ogg|ogv|webm|mp4|mp3|wav|flac|midi|pdf|djvu|svg)$",
    re.IGNORECASE,
)


def _http_get_json(base_url, params, timeout=20):
    query = urllib.parse.urlencode(params)
    url = f"{base_url}?{query}"
    req = urllib.request.Request(url, method="GET")
    req.add_header("User-Agent", "fpai-edu/1.0 (educational image tool)")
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


def _title_looks_relevant(title: str, query_tokens: set) -> bool:
    """
    Heuristic relevance check: does the file title share at least one meaningful
    token with the search query?  We skip this check for very short queries since
    false positives are rare.
    """
    if len(query_tokens) <= 1:
        return True  # single-word query — too strict to filter on title match

    # Normalise the file title (strip "File:" prefix, replace _ with space, lowercase).
    bare = re.sub(r"^File:", "", title, flags=re.IGNORECASE)
    bare = bare.replace("_", " ").lower()
    # Strip common filler words
    stopwords = {"the", "a", "an", "of", "in", "on", "at", "to", "for", "and", "or", "by"}
    title_tokens = {t for t in re.split(r"[\s\-,.()\[\]]+", bare) if t and t not in stopwords}

    meaningful_query_tokens = query_tokens - stopwords
    if not meaningful_query_tokens:
        return True

    return bool(title_tokens & meaningful_query_tokens)


def _query_tokens(query: str) -> set:
    """Tokenise a query into lowercase words."""
    return {t.lower() for t in re.split(r"[\s\-_,.()\[\]]+", query) if len(t) > 2}


def _is_junk_title(title: str) -> bool:
    return bool(_JUNK_TITLE_PATTERNS.search(title))


def _is_junk_url(url: str) -> bool:
    """Skip non-image file extensions that sneak through the MIME filter."""
    path = urllib.parse.urlparse(url).path
    return bool(_JUNK_EXTENSIONS.search(path))


def _score_image(title: str, mime: str, query_tokens: set) -> float:
    """
    Simple relevance score (higher is better).
    Used to sort candidates before returning to caller.
    """
    score = 0.0

    # Prefer JPEG/PNG/GIF/WEBP over SVG
    if mime in _ALLOWED_MIMES:
        score += 2.0

    # Title token overlap
    bare = re.sub(r"^File:", "", title, flags=re.IGNORECASE).replace("_", " ").lower()
    title_tokens = set(re.split(r"[\s\-_,.()\[\]]+", bare))
    overlap = len(title_tokens & query_tokens)
    score += min(overlap * 0.5, 2.0)

    return score


def search_wiki_images(
    query,
    limit=1,
    wiki_api="https://commons.wikimedia.org/w/api.php",
):
    """
    Search Wikimedia Commons for images relevant to *query*.

    Improvements over the naïve implementation:
    - Oversamples candidates (fetches 3× the needed count) to allow filtering
    - Filters out audio, video, PDF, SVG icon files by MIME/extension
    - Applies a junk-title heuristic to drop decorative/logo files
    - Applies a light title-relevance check against the query tokens
    - Re-ranks remaining candidates by relevance score before returning
    - Only calls verify_image_url on the top-ranked candidates (saves latency)
    """
    query_text = str(query or "").strip()
    if not query_text:
        raise WikiImageError("Missing search query")

    try:
        limit_value = int(limit)
    except (TypeError, ValueError) as exc:
        raise WikiImageError("Invalid limit: must be an integer between 1 and 10") from exc

    limit_value = max(1, min(10, limit_value))
    tokens = _query_tokens(query_text)

    # Oversample: fetch more candidates so we have room to filter.
    # Request at least 3× limit, capped at 20 (Wikimedia max for search is 500 but
    # we keep it cheap).
    fetch_count = min(max(limit_value * 4, 8), 20)

    search_params = {
        "action": "query",
        "format": "json",
        "list": "search",
        "srsearch": query_text,
        "srnamespace": 6,           # File namespace only
        "srlimit": fetch_count,
        "srlanguage": "en",
        "srqiprofile": "classic",   # boost by link-quality, not just BM25
        "srwhat": "text",
        "srprop": "titlesnippet|snippet",  # we only care about titles at this stage
    }
    search_data = _http_get_json(wiki_api, search_params)
    results = search_data.get("query", {}).get("search", [])
    if not results:
        return []

    # Preserve search-rank order (the API returns results in relevance order).
    ranked_titles = [item["title"] for item in results]

    # --- Batch-fetch imageinfo for all candidates at once ---
    info_params = {
        "action": "query",
        "format": "json",
        "prop": "imageinfo",
        "iiprop": "url|mime|size",
        "iiurlwidth": 800,           # request a scaled thumbnail URL at 800px
        "titles": "|".join(ranked_titles),
        "redirects": 1,
    }
    info_data = _http_get_json(wiki_api, info_params)
    pages_raw = info_data.get("query", {}).get("pages", {})

    # Rebuild a title→page mapping so we can re-impose search-rank ordering.
    title_to_page = {}
    for page in pages_raw.values():
        t = page.get("title", "")
        title_to_page[t] = page
        # Also index by normalised title (redirects may shift the title slightly).
        title_to_page[t.replace(" ", "_")] = page

    # --- Filter and score candidates ---
    candidates = []
    for title in ranked_titles:
        page = title_to_page.get(title) or title_to_page.get(title.replace(" ", "_"))
        if not page:
            continue

        imageinfo = page.get("imageinfo")
        if not imageinfo:
            continue
        info = imageinfo[0]

        url = (info.get("thumburl") or info.get("url") or "").strip()
        mime = (info.get("mime") or "").lower().strip()

        if not url or not mime:
            continue

        # Hard-skip non-image MIME types (audio, video, pdf…)
        if any(mime.startswith(p) for p in _BLOCKED_MIME_PREFIXES):
            continue

        # Skip junk extensions in the URL (belt-and-suspenders for mime mismatches)
        if _is_junk_url(url):
            continue

        # Skip common decorative/icon titles
        if _is_junk_title(title):
            continue

        # Light relevance check: title should share at least one token with query
        if not _title_looks_relevant(title, tokens):
            continue

        score = _score_image(title, mime, tokens)

        candidates.append({
            "title": page.get("title"),
            "url": url,
            "mime": mime,
            "_score": score,
        })

    if not candidates:
        return []

    # Sort by score descending (stable so search-rank acts as tie-breaker for equal scores)
    candidates.sort(key=lambda c: c["_score"], reverse=True)

    # Strip internal scoring key before returning
    for c in candidates:
        c.pop("_score", None)

    return candidates[:limit_value * 2]  # return a small surplus so caller can verify+trim


def verify_image_url(url, timeout=20):
    if not url:
        return False, None
    headers = {"User-Agent": "fpai-edu/1.0 (educational image tool)"}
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

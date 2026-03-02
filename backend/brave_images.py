import json
import urllib.error
import urllib.parse
import urllib.request
import os


class BraveImageError(Exception):
    pass


def search_brave_images(query, limit=1):
    api_key = os.environ.get("BRAVE_API_KEY")
    if not api_key:
        raise BraveImageError("Missing BRAVE_API_KEY environment variable")

    query_text = str(query or "").strip()
    if not query_text:
        raise BraveImageError("Missing search query")

    try:
        limit_value = int(limit)
    except (TypeError, ValueError) as exc:
        raise BraveImageError("Invalid limit: must be an integer between 1 and 200") from exc

    limit_value = max(1, min(200, limit_value))
    params = {
        "q": query_text,
        "count": limit_value
    }
    query_str = urllib.parse.urlencode(params)
    url = f"https://api.search.brave.com/res/v1/images/search?{query_str}"

    req = urllib.request.Request(url, method="GET")
    req.add_header("User-Agent", "fpapi-demo/1.0")
    req.add_header("X-Subscription-Token", api_key)
    req.add_header("Accept", "application/json")

    try:
        with urllib.request.urlopen(req, timeout=20) as resp:
            try:
                data = json.loads(resp.read().decode("utf-8"))
            except json.JSONDecodeError as exc:
                raise BraveImageError("Brave API returned invalid JSON") from exc
            
            results = data.get("results", [])
            images = []
            seen = set()
            
            for item in results:
                props = item.get("properties", {})
                img_url = props.get("url") or item.get("thumbnail", {}).get("src")
                if not img_url:
                    continue
                if img_url in seen:
                    continue
                seen.add(img_url)
                
                # Guess mime type from URL or metadata if possible, fallback to image/jpeg
                ext = str(props.get("format") or "").lower()
                mime = f"image/{ext}" if ext else "image/jpeg"
                if mime == "image/jpg":
                    mime = "image/jpeg"
                    
                images.append({
                    "title": item.get("title") or item.get("name") or query_text,
                    "url": img_url,
                    "mime": mime
                })
            
            return images[:limit_value]

    except urllib.error.HTTPError as exc:
        body = exc.read().decode("utf-8") if exc.fp else ""
        raise BraveImageError(f"Brave API error ({exc.code}): {body}")
    except urllib.error.URLError as exc:
        reason = getattr(exc, "reason", exc)
        raise BraveImageError(f"Brave API request failed: {reason}") from exc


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

import os
import sys
import urllib.error
from unittest.mock import patch

import pytest


sys.path.insert(0, os.path.dirname(os.path.dirname(os.path.abspath(__file__))))

from wiki_images import WikiImageError, _http_get_json, search_wiki_images


def test_search_wiki_images_rejects_empty_query():
    with pytest.raises(WikiImageError, match="Missing search query"):
        search_wiki_images("", limit=1)


def test_search_wiki_images_rejects_invalid_limit():
    with pytest.raises(WikiImageError, match="Invalid limit"):
        search_wiki_images("Paris", limit="abc")


def test_http_get_json_wraps_url_errors():
    with patch("wiki_images.urllib.request.urlopen") as mock_urlopen:
        mock_urlopen.side_effect = urllib.error.URLError("network down")
        with pytest.raises(WikiImageError, match="Wiki API request failed"):
            _http_get_json("https://commons.wikimedia.org/w/api.php", {"action": "query"})

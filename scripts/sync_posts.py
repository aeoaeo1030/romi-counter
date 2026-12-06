"""todayromi 네이버 블로그 RSS를 posts.json과 index.html의 SEED_POSTS에 반영한다.

- posts.json: 사이트가 읽는 발행 기록 전체 목록 (최신 글이 앞)
- index.html의 SEED_POSTS: 파일을 못 읽었을 때 첫 화면에 쓰는 기본 목록

실행: python3 scripts/sync_posts.py
"""
import json
import re
import sys
import urllib.request
import xml.etree.ElementTree as ET
from datetime import timezone, timedelta
from email.utils import parsedate_to_datetime
from pathlib import Path

KST = timezone(timedelta(hours=9))
RSS_URL = "https://rss.blog.naver.com/todayromi.xml"
ROOT = Path(__file__).resolve().parent.parent
POSTS_PATH = ROOT / "posts.json"
INDEX_PATH = ROOT / "index.html"
SEED_RE = re.compile(r"const SEED_POSTS = \[\{.*?\}\];")


def norm_link(link: str) -> str:
    return (link or "").split("?")[0].rstrip("/")


def read_rss():
    req = urllib.request.Request(RSS_URL, headers={"User-Agent": "Mozilla/5.0"})
    with urllib.request.urlopen(req, timeout=20) as res:
        xml_bytes = res.read()
    root = ET.fromstring(xml_bytes)
    items = []
    for item in root.findall("./channel/item"):
        link = (item.findtext("link") or "").strip()
        if not link:
            continue
        title = (item.findtext("title") or "").strip()
        category = (item.findtext("category") or "").strip() or "기타"
        pub_raw = (item.findtext("pubDate") or "").strip()
        if pub_raw:
            dt = parsedate_to_datetime(pub_raw).astimezone(KST)
            date_str = dt.strftime("%Y-%m-%d")
            time_str = dt.strftime("%H:%M")
        else:
            date_str = ""
            time_str = ""
        items.append({
            "title": title,
            "link": link,
            "category": category,
            "date": date_str,
            "time": time_str,
        })
    return items


def write_posts(posts):
    POSTS_PATH.write_text(json.dumps(posts, ensure_ascii=False, indent=2) + "\n", encoding="utf-8")


def write_seed(posts):
    """index.html의 SEED_POSTS 목록을 최신 posts.json 내용으로 맞춘다."""
    html = INDEX_PATH.read_text(encoding="utf-8")
    match = SEED_RE.search(html)
    if not match:
        return False
    new_seed = "const SEED_POSTS = " + json.dumps(posts, ensure_ascii=False) + ";"
    if match.group(0) == new_seed:
        return False
    INDEX_PATH.write_text(html[:match.start()] + new_seed + html[match.end():], encoding="utf-8")
    return True


def main():
    existing = json.loads(POSTS_PATH.read_text(encoding="utf-8"))
    seen = {norm_link(post.get("link", "")) for post in existing}

    added = 0
    for post in read_rss():
        key = norm_link(post["link"])
        if key in seen:
            continue
        existing.append(post)
        seen.add(key)
        added += 1

    if added:
        existing.sort(key=lambda post: (post.get("date", ""), post.get("time", "")), reverse=True)
        write_posts(existing)

    seed_changed = write_seed(existing)

    print(f"Added {added} post(s). Total: {len(existing)}. SEED updated: {seed_changed}")
    return 0


if __name__ == "__main__":
    sys.exit(main())

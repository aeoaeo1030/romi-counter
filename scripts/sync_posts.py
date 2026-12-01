import json
import urllib.request
import xml.etree.ElementTree as ET
from datetime import timezone, timedelta
from email.utils import parsedate_to_datetime
from pathlib import Path

KST = timezone(timedelta(hours=9))
RSS_URL = "https://rss.blog.naver.com/todayromi.xml"
POSTS_PATH = Path(__file__).resolve().parent.parent / "posts.json"


def norm_link(link: str) -> str:
    return (link or "").split("?")[0].rstrip("/")


def main():
    existing = json.loads(POSTS_PATH.read_text(encoding="utf-8"))
    seen_links = {norm_link(item.get("link", "")) for item in existing}

    req = urllib.request.Request(RSS_URL, headers={"User-Agent": "Mozilla/5.0"})
    xml_bytes = urllib.request.urlopen(req, timeout=20).read()
    root = ET.fromstring(xml_bytes)

    added = 0
    for item in root.findall("./channel/item"):
        link = (item.findtext("link") or "").strip()
        if not link or norm_link(link) in seen_links:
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

        existing.append({
            "title": title,
            "link": link,
            "category": category,
            "date": date_str,
            "time": time_str,
        })
        seen_links.add(norm_link(link))
        added += 1

    if added > 0:
        existing.sort(key=lambda x: (x.get("date", ""), x.get("time", "")), reverse=True)
        POSTS_PATH.write_text(json.dumps(existing, ensure_ascii=False, indent=2) + "\n", encoding="utf-8")
        print(f"Added {added} post(s). Total: {len(existing)}")
    else:
        print(f"No new posts. Total: {len(existing)}")


if __name__ == "__main__":
    main()

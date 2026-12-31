# romi-links · 오늘도 로미 여행 링크 허브

인스타 `@romi_trip` 프로필 링크용 번호제 링크 허브 (GitHub Pages, 무료).
`aeoaeo1030/romi-counter` 저장소의 `links/` 폴더로 배포한다.

- 주소: https://aeoaeo1030.github.io/romi-counter/links/
- 데이터: `links.json` (`items` 배열) — 사이트는 `index.html` 하나, 디자인은 그대로.

## 새 링크 추가하는 법 (1줄 추가)

`links.json`의 `items` 배열 끝에 객체 하나만 추가하고 push하면 번호가 자동으로 붙는다 (01, 02, …).

```json
{
  "kind": "TOUR",
  "kind_ko": "투어",
  "city": "다낭",
  "title": "다낭 바나힐 & 호이안 퍼펙트 원데이 투어",
  "desc": "검색·기록용 전체 설명",
  "url": "https://myrealt.rip/17gvmc9",
  "partner": "마이리얼트립",
  "cta": "예약하러 가기",
  "keywords": ["바나힐", "호이안", "검색에 걸릴 키워드"],
  "blog": "https://blog.naver.com/todayromi/224534205471",
  "thumb": "assets/thumbs/01-danang.jpg",
  "sub": "마이리얼트립 · 76,342원~"
}
```

- 번호는 배열 순서대로 `01`부터 자동 생성 (별도 번호 필드 없음).
- `city`는 상단 빠른 찾기 칩으로 자동 등록됨 (처음 나온 도시 순).
- `thumb`는 카드 왼쪽 68×68 썸네일 사진 경로(240×240 JPEG), `sub`는 제목 아래 회색 한 줄 요약(없으면 `partner · desc`).
- `kind`는 검색·분류용 (`TOUR`, `STAY`, `FLIGHT`, `TICKET`, `COUPON`).
- `keywords`는 검색에만 쓰임. `blog`는 출처 기록용(화면에 표시하지 않음).
- 검색창: `01`·`1` 같은 번호는 해당 번호 카드만, `제주`·`썬호텔` 같은 글자는 제목·설명·키워드에서 매칭.
- `…/romi-counter/links/#04` 처럼 해시로 바로 검색된 상태로 열 수 있음 (릴스 캡션·DM용).
- `updated`는 footer의 "업데이트" 날짜로 표시됨.

## 파일

- `index.html` — 페이지 전체 (CSS·JS 인라인)
- `links.json` — 링크 데이터
- `assets/avatar.jpg` — `@romi_trip` 프로필 사진 (원본: `attachments/2026-12-30/romi_train_bob_macbook_apple_pfp.png`)
- `assets/og.jpg` — 공유 미리보기 이미지 (1200×630, 순백 v2)
- `assets/thumbs/01~07-*.jpg` — 카드 썸네일 (240×240 JPEG q85~90)
- `assets/favicon.svg` — 파비콘

## 흔적

- 2026-12-31 제작 (소스: `work/romi-links/`). 수록 링크는 todayromi 블로그 원문 HTML에서 추출·리다이렉트 확인한 본인 제휴 링크 + 기존 검증 링크만.
  검증 기록: `work/romi-links/verify/` (원문 HTML 6개 + 390px 렌더·검색 체크 스크립트)
- 2026-12-31 v2 리디자인: 베이지·세리프 → 순백 #FFFFFF + Pretendard + 사진 썸네일 카드 (인포크링크/리틀리 스타일). 스크린샷 `work/romi-links/verify/v2_390_top.png`, `v2_390_full.png`

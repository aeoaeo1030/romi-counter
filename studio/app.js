/* ═════════════════════════════════════════════════════════────────
   블로그 초안 스튜디오 · app.js  (MVP)
   - 단일 페이지 · 외부 서버 없음 · API 키는 브라우저 localStorage에만 저장(BYOK)
   - 범용 블로그 글쓰기 워크플로우 (특정 멘토/비공개 자료·공식 일절 없음)
   - 내보내기 표준 스키마: blog-draft/v1
   ═════════════════════════════════════════════════════════════════ */
(function () {
  "use strict";

  // ────────────────────────────────────────────────────────────
  // 0. 상수 · 설정
  // ────────────────────────────────────────────────────────────
  const SCHEMA_ID = "blog-draft/v1";
  const STORE_SETTINGS = "bds.settings.v1";
  const STORE_KEYS = "bds.keys.v1";
  const STORE_HISTORY = "bds.history.v1";
  const MAX_HISTORY = 30;
  const DEFAULT_DISCLOSURE = "이 포스팅은 제휴 마케팅 활동의 일환으로, 구매 시 일정액의 수수료를 제공받을 수 있습니다.";
  const READING_PER_MIN = 500; // 공백 제외 글자수 기준

  const TYPES = {
    stay: {
      label: "여행 숙소",
      categoryHint: "여행 > 숙소",
      guide: "위치·가격대·체크인/체크아웃·객실 조건·주변 편의시설·추천 대상을 중심으로"
    },
    tour: {
      label: "투어·티켓",
      categoryHint: "여행 > 투어·티켓",
      guide: "일정 흐름·소요 시간·포함/불포함·집결 장소·취소 규정을 중심으로"
    },
    flight: {
      label: "항공권·특가",
      categoryHint: "여행 > 항공권",
      guide: "노선·가격대·수하물·예약 시점 팁·환불 규정을 중심으로"
    },
    general: {
      label: "일반 정보·리뷰",
      categoryHint: "정보 > 리뷰",
      guide: "핵심 요약·자세한 설명·주의사항·이런 분께 추천을 중심으로"
    }
  };

  const TONES = {
    friendly: {
      label: "친근한 해요체(모바일 줄바꿈)",
      short: "친근한 해요체",
      prompt:
        "친근한 해요체. 반말과 존댓말을 섞지 말 것. 문단은 1~3문장으로 짧게 끊어 모바일에서 줄바꿈이 편하게. 이모지는 꼭 필요할 때만 0~3개."
    },
    info: {
      label: "담백한 정보형",
      short: "담백한 정보형",
      prompt: "담백한 정보형. '~입니다/~합니다'체. 감탄사와 수식어를 최소화하고 사실·수치 중심으로. 문단은 2~3문장."
    },
    honest: {
      label: "솔직한 비교형",
      short: "솔직한 비교형",
      prompt:
        "솔직한 비교형. 해요체 기반. 장점만 나열하지 말고 아쉬운 점·주의사항을 분명히 밝힐 것. '이런 분께는 안 맞아요' 같은 현실적인 기준을 제시."
    }
  };

  const PROVIDERS = {
    openai: {
      label: "OpenAI (GPT)",
      short: "OpenAI",
      defaultModel: "gpt-4.1-mini",
      models: ["gpt-4.1-mini", "gpt-4.1", "gpt-4o-mini", "gpt-4o"],
      keyHint: "OpenAI Platform > API keys 에서 발급한 sk-... 키",
      modelHint: "모델 예: gpt-4.1-mini · 브라우저에서 바로 호출돼요. 막히면 고급에서 프록시 주소를 넣어 보세요.",
      base: "https://api.openai.com/v1"
    },
    anthropic: {
      label: "Anthropic (Claude)",
      short: "Anthropic",
      defaultModel: "claude-sonnet-4-5",
      models: ["claude-sonnet-4-5", "claude-haiku-4-5", "claude-opus-4-1"],
      keyHint: "Anthropic Console 에서 발급한 sk-ant-... 키",
      modelHint: "모델 예: claude-sonnet-4-5 · 브라우저 직접 호출용 헤더를 함께 보내요. 회사 방화벽에서 막히면 프록시가 필요해요.",
      base: "https://api.anthropic.com"
    },
    gemini: {
      label: "Google (Gemini)",
      short: "Gemini",
      defaultModel: "gemini-2.5-flash",
      models: ["gemini-2.5-flash", "gemini-2.5-flash-lite", "gemini-2.5-pro"],
      keyHint: "Google AI Studio 에서 발급한 AIza... 키 (무료 등급 있음)",
      modelHint: "모델 예: gemini-2.5-flash · 무료 등급으로도 기본 글쓰기가 가능해요.",
      base: "https://generativelanguage.googleapis.com"
    }
  };

  const BLOCK_TYPES = ["disclosure", "heading", "paragraph", "quote", "list", "table"];

  // ────────────────────────────────────────────────────────────
  // 1. 작은 유틸
  // ────────────────────────────────────────────────────────────
  const $ = (sel, root) => (root || document).querySelector(sel);
  const $$ = (sel, root) => Array.from((root || document).querySelectorAll(sel));

  function esc(s) {
    return String(s == null ? "" : s).replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c]));
  }
  function str(v) { return typeof v === "string" ? v.trim() : v == null ? "" : String(v).trim(); }
  function nfmt(n) { return Number(n || 0).toLocaleString("ko-KR"); }
  function uid() {
    try { if (window.crypto && crypto.randomUUID) return crypto.randomUUID(); } catch (e) {}
    return "id-" + Date.now().toString(36) + "-" + Math.random().toString(36).slice(2, 8);
  }
  function pad2(n) { return String(n).padStart(2, "0"); }
  function stamp(d) {
    const t = d || new Date();
    return {
      date: `${t.getFullYear()}.${pad2(t.getMonth() + 1)}.${pad2(t.getDate())}`,
      time: `${pad2(t.getHours())}:${pad2(t.getMinutes())}`,
      short: `${pad2(t.getMonth() + 1)}.${pad2(t.getDate())} ${pad2(t.getHours())}:${pad2(t.getMinutes())}`,
      file: `${String(t.getFullYear()).slice(2)}${pad2(t.getMonth() + 1)}${pad2(t.getDate())}-${pad2(t.getHours())}${pad2(t.getMinutes())}`
    };
  }
  function storageGet(key, fallback) {
    try { const v = localStorage.getItem(key); return v == null ? fallback : JSON.parse(v); } catch (e) { return fallback; }
  }
  function storageSet(key, value) {
    try { localStorage.setItem(key, JSON.stringify(value)); return true; } catch (e) { return false; }
  }
  function storageRemove(key) { try { localStorage.removeItem(key); } catch (e) {} }

  // ────────────────────────────────────────────────────────────
  // 2. 상태
  // ────────────────────────────────────────────────────────────
  const state = {
    type: "stay",
    tone: "friendly",
    length: 1800,
    disclosureOn: true,
    provider: "gemini",
    models: { openai: PROVIDERS.openai.defaultModel, anthropic: PROVIDERS.anthropic.defaultModel, gemini: PROVIDERS.gemini.defaultModel },
    keys: { openai: "", anthropic: "", gemini: "" },
    rememberKey: true,
    baseUrls: { openai: "", anthropic: "", gemini: "" },
    draft: null,
    draftMeta: null,
    selectedTitle: 0,
    sourceKind: null, // demo | ai | import
    sourceLabel: "",
    savedId: null,
    busy: false,
    history: [],
    armedDeleteId: null,
    armedDeleteTimer: null
  };

  // ────────────────────────────────────────────────────────────
  // 3. DOM 참조
  // ────────────────────────────────────────────────────────────
  const el = {};
  function cacheEls() {
    const ids = [
      "typeGroup", "mainKeyword", "subKeywords", "links", "source", "sourceCount", "toneGroup",
      "disclosureOn", "disclosureText", "lenGroup", "providerGroup", "modelInput", "modelList", "modelHint",
      "apiKey", "toggleKey", "rememberKey", "baseUrl", "btnGenerate", "btnDemo", "btnCopyPrompt",
      "resultState", "emptyState", "resultBody", "statWith", "statWithout", "statHeads", "statRead",
      "titleList", "preview", "hashtags", "hashtagCount", "btnCopyAll", "btnJson", "btnSave",
      "jsonPreview", "jsonPaste", "btnImportJson", "pastePanel", "btnBirdPrompt", "historyList", "historyCount",
      "historyEmpty", "toast", "card-input", "bridgePill", "bridgePillText"
    ];
    ids.forEach((id) => { el[id] = document.getElementById(id); });
  }

  // ────────────────────────────────────────────────────────────
  // 4. 설정 로드 / 저장
  // ────────────────────────────────────────────────────────────
  function loadSettings() {
    const s = storageGet(STORE_SETTINGS, null);
    if (s && typeof s === "object") {
      if (TYPES[s.type]) state.type = s.type;
      if (TONES[s.tone]) state.tone = s.tone;
      if ([1200, 1800, 2500].includes(Number(s.length))) state.length = Number(s.length);
      if (typeof s.disclosureOn === "boolean") state.disclosureOn = s.disclosureOn;
      if (typeof s.disclosureText === "string") state.disclosureText = s.disclosureText;
      if (PROVIDERS[s.provider]) state.provider = s.provider;
      if (s.models && typeof s.models === "object") {
        Object.keys(state.models).forEach((k) => { if (typeof s.models[k] === "string" && s.models[k].trim()) state.models[k] = s.models[k].trim(); });
      }
      if (typeof s.rememberKey === "boolean") state.rememberKey = s.rememberKey;
      if (s.baseUrls && typeof s.baseUrls === "object") {
        Object.keys(state.baseUrls).forEach((k) => { if (typeof s.baseUrls[k] === "string") state.baseUrls[k] = s.baseUrls[k]; });
      }
    }
    if (state.rememberKey) {
      const keys = storageGet(STORE_KEYS, null);
      if (keys && typeof keys === "object") {
        Object.keys(state.keys).forEach((k) => { if (typeof keys[k] === "string") state.keys[k] = keys[k]; });
      }
    }
    state.history = loadHistory();
  }

  function saveSettings() {
    storageSet(STORE_SETTINGS, {
      type: state.type,
      tone: state.tone,
      length: state.length,
      disclosureOn: state.disclosureOn,
      disclosureText: state.disclosureText,
      provider: state.provider,
      models: state.models,
      rememberKey: state.rememberKey,
      baseUrls: state.baseUrls
    });
    if (state.rememberKey) storageSet(STORE_KEYS, state.keys);
    else storageRemove(STORE_KEYS);
  }

  function loadHistory() {
    const list = storageGet(STORE_HISTORY, []);
    if (!Array.isArray(list)) return [];
    return list.filter((x) => x && typeof x === "object" && x.draft && Array.isArray(x.draft.blocks));
  }
  function saveHistory() { storageSet(STORE_HISTORY, state.history.slice(0, MAX_HISTORY)); }

  // ────────────────────────────────────────────────────────────
  // 5. UI 동기화 (세그먼트 버튼 · 입력)
  // ────────────────────────────────────────────────────────────
  function setSegOn(group, attr, value) {
    $$(".seg-btn", group).forEach((b) => {
      const on = String(b.dataset[attr]) === String(value);
      b.classList.toggle("is-on", on);
      b.setAttribute("aria-checked", on ? "true" : "false");
    });
  }

  function syncUIFromState() {
    setSegOn(el.typeGroup, "type", state.type);
    setSegOn(el.toneGroup, "tone", state.tone);
    setSegOn(el.lenGroup, "len", state.length);
    setSegOn(el.providerGroup, "provider", state.provider);

    el.modelInput.value = state.models[state.provider] || PROVIDERS[state.provider].defaultModel;
    renderModelList();
    el.modelHint.textContent = PROVIDERS[state.provider].modelHint;
    el.apiKey.value = state.keys[state.provider] || "";
    el.apiKey.placeholder = PROVIDERS[state.provider].keyHint;
    el.baseUrl.value = state.baseUrls[state.provider] || "";
    el.baseUrl.placeholder = PROVIDERS[state.provider].base + " (기본값)";
    el.rememberKey.checked = state.rememberKey;

    el.disclosureOn.checked = state.disclosureOn;
    el.disclosureText.value = state.disclosureText || DEFAULT_DISCLOSURE;
    el.disclosureText.disabled = !state.disclosureOn;
    updateSourceCount();
  }

  function renderModelList() {
    const list = PROVIDERS[state.provider].models || [];
    el.modelList.innerHTML = list.map((m) => `<option value="${esc(m)}"></option>`).join("");
  }

  function updateSourceCount() {
    const n = (el.source.value || "").length;
    el.sourceCount.textContent = nfmt(n) + "자";
  }

  // ────────────────────────────────────────────────────────────
  // 6. 입력 수집
  // ────────────────────────────────────────────────────────────
  function collectInput() {
    const links = (el.links.value || "")
      .split(/\r?\n/)
      .map((s) => s.trim())
      .filter(Boolean);
    const subKeywords = (el.subKeywords.value || "")
      .split(/[,，\n]/)
      .map((s) => s.trim())
      .filter(Boolean);
    return {
      type: state.type,
      tone: state.tone,
      length: state.length,
      mainKeyword: (el.mainKeyword.value || "").trim(),
      subKeywords,
      links,
      source: (el.source.value || "").trim(),
      disclosureOn: state.disclosureOn,
      disclosureText: (el.disclosureText.value || "").trim() || DEFAULT_DISCLOSURE,
      provider: state.provider,
      model: (state.models[state.provider] || PROVIDERS[state.provider].defaultModel).trim(),
      baseUrl: (state.baseUrls[state.provider] || "").trim()
    };
  }

  function applyInputToForm(input) {
    if (!input || typeof input !== "object") return;
    if (TYPES[input.type]) state.type = input.type;
    if (TONES[input.tone]) state.tone = input.tone;
    if ([1200, 1800, 2500].includes(Number(input.length))) state.length = Number(input.length);
    if (typeof input.disclosureOn === "boolean") state.disclosureOn = input.disclosureOn;
    if (typeof input.disclosureText === "string" && input.disclosureText.trim()) state.disclosureText = input.disclosureText;
    el.mainKeyword.value = input.mainKeyword || "";
    el.subKeywords.value = Array.isArray(input.subKeywords) ? input.subKeywords.join(", ") : input.subKeywords || "";
    el.links.value = Array.isArray(input.links) ? input.links.join("\n") : input.links || "";
    el.source.value = input.source || "";
    if (input.provider && PROVIDERS[input.provider] && typeof input.model === "string" && input.model.trim()) {
      state.models[input.provider] = input.model.trim();
    }
    syncUIFromState();
    saveSettings();
  }

  // ────────────────────────────────────────────────────────────
  // 7. 원본 자료 파싱 (데모 샘플 · 프롬프트 보조)
  // ────────────────────────────────────────────────────────────
  function parseSource(text) {
    const out = { rows: [], prices: [], bullets: [] };
    const lines = String(text || "").split(/\r?\n/).map((l) => l.trim()).filter(Boolean);
    for (const raw of lines) {
      if (/^https?:\/\//i.test(raw)) continue;
      const isBullet = /^[-•*·▪◦]\s*/.test(raw) || /^\d+[.)]\s*/.test(raw);
      const clean = raw.replace(/^[-•*·▪◦]\s*/, "").replace(/^\d+[.)]\s*/, "").trim();
      if (!clean) continue;
      const m = clean.match(/^([^:：]{1,18})\s*[:：]\s*(.+)$/);
      if (m && m[1].trim().length <= 14 && m[2].trim().length <= 64) {
        out.rows.push([m[1].trim(), m[2].trim()]);
        continue;
      }
      if (/[₩$¥€]/.test(clean) || /\d[\d,.\s]*\s*(원|엔|달러|유로|동|위안|바트)/.test(clean)) {
        out.prices.push(clean);
        continue;
      }
      if (isBullet || clean.length <= 80) out.bullets.push(clean);
    }
    // 같은 항목명이 여러 번 나오면 한 행에 합치기 (예: 가격이 두 줄)
    const merged = [];
    out.rows.forEach(([k, val]) => {
      const hit = merged.find((r) => r[0] === k);
      if (hit && (hit[1] + " / " + val).length <= 70) hit[1] += " / " + val;
      else merged.push([k, val]);
    });
    out.rows = merged;
    return out;
  }

  // ────────────────────────────────────────────────────────────
  // 8. 데모 샘플 콘텐츠 (키 없이 체험용 · 100% 범용 템플릿)
  // ────────────────────────────────────────────────────────────
  const v = (f, i, h) => ({ friendly: f, info: i, honest: h });

  const DEMO = {
    stay: {
      intro: v(
        "{kw} — 예약 전에 확인해야 할 포인트만 추려서 정리해 봤어요.\n위치·가격·객실 조건처럼 실제 만족도를 가르는 것들만 담았어요.",
        "{kw}에 대해 예약 전에 확인할 항목을 중심으로 정리했습니다.\n위치, 가격대, 객실 조건, 체크인 전 확인사항 순서입니다.",
        "{kw} 정보를 \"정말 괜찮은 곳일까\" 기준으로 하나씩 따져 봤어요.\n좋은 점만 늘어놓기보다 아쉬울 수 있는 부분까지 같이 적었어요."
      ),
      tableHeading: "예약 전에 먼저 보는 핵심 정보",
      tableHead: ["구분", "내용"],
      tableDefault: [
        ["위치", "역·공항에서 이동 시간 확인"],
        ["가격대", "1박 요금 — 날짜·시즌에 따라 변동"],
        ["체크인 / 체크아웃", "보통 15시 / 11시 전후 (예약 화면 확인)"],
        ["추천 대상", "커플 · 가족 · 친구 여행"]
      ],
      sections: [
        {
          tier: 2, kind: "para", h: "위치와 주변 분위기",
          v: v(
            "역에서 도보로 몇 분인지, 주변에 편의점·식당이 있는지가 여행 컨디션을 크게 좌우하더라고요.\n지도 앱에서 실제 도보 시간을 한 번 더 확인해 보면 실패가 적어요.",
            "역·공항에서의 이동 시간과 주변 편의시설 유무가 만족도를 크게 좌우합니다.\n지도 앱에서 실제 도보 시간을 확인하는 것이 좋습니다.",
            "위치는 좋은 편이지만 큰길 쪽 방은 밤에 차 소리가 들릴 수 있어요.\n조용한 방을 원한다면 예약 메모에 \"조용한 방으로 부탁드려요\" 한 줄을 꼭 남겨 두세요."
          )
        },
        {
          tier: 2, kind: "list", h: "객실에서 꼭 확인할 것",
          items: [
            "방 평수와 침대 크기(더블·퀸·트윈) 먼저 확인",
            "창문 유무와 전망 — '창 없는 방'인지 체크",
            "욕실 사진에서 샤워기 구조와 수압 후기 확인",
            "금연·반려동물·투숙객 수 규정 확인"
          ]
        },
        {
          tier: 2, kind: "para", h: "묵어 보면 느껴지는 장단점",
          v: v(
            "객실은 사진과 실제가 비슷한 편인지, 소음은 어느 정도인지가 만족도를 가르더라고요.\n특히 침구·수압·수납처럼 사진에 안 보이는 부분은 후기가 갈리는 경우가 많으니 예약 전에 꼭 확인해 보세요.",
            "객실 만족도는 채광, 소음, 침구 상태, 욕실 수압에서 차이가 나는 경우가 많습니다.\n사진에 드러나지 않는 수납 공간과 방음 여부도 예약 전에 확인하는 편이 안전합니다.",
            "좋았던 건 위치와 이동 편의성이고, 아쉬울 수 있는 건 소음과 좁은 수납이었어요.\n민감한 분이라면 저층·대로변 방을 피해 달라고 요청하는 게 낫고, 조용한 방을 원하면 예약 메모에 미리 남겨 두는 걸 추천해요."
          )
        },
        {
          tier: 2, kind: "para", h: "가격을 아끼는 예약 타이밍",
          v: v(
            "같은 방이라도 주말·성수기·연휴엔 가격이 크게 뛰어요.\n가능하면 일요일~목요일 체크인을 노리고, 무료 취소 요금으로 먼저 잡아 두면 마음이 편해요.",
            "같은 객실도 주말·성수기·연휴에 요금이 크게 상승합니다.\n평일 체크인과 무료 취소 요금을 비교해 보는 것이 좋습니다.",
            "아쉬운 점은 성수기 요금이 평일의 두 배 가까이 오르는 경우도 있다는 거예요.\n일정이 유동적이라면 무료 취소 요금으로 먼저 잡아 두고 가격을 지켜보는 게 낫습니다."
          )
        },
        {
          tier: 3, kind: "list", h: "이런 분께 추천해요",
          items: [
            "역·공항에서 도보 이동을 원하는 분",
            "첫날 늦게 도착해 위치가 중요한 분",
            "주변 식당·편의점을 자주 이용할 분"
          ]
        },
        {
          tier: 3, kind: "list", h: "예약 전 체크리스트",
          items: [
            "체크인·체크아웃 시간, 조기 체크인 가능 여부",
            "도시세·서비스 요금이 요금에 포함인지",
            "무료 취소 기한과 위약금",
            "조식 포함 여부와 조식 운영 시간"
          ]
        },
        {
          tier: 3, kind: "para", h: "첫날 늦게 도착한다면",
          v: v(
            "첫날 늦게 도착하는 일정이라면 체크인 마감 시간과 야간 출입 방법을 먼저 확인해 두세요.\n프런트 운영 시간이 짧은 숙소는 사전에 늦은 체크인을 알려야 입실할 수 있어요.",
            "늦은 도착이 예상되면 체크인 마감 시간과 야간 출입 방법을 확인해야 합니다.\n프런트 운영 시간이 짧은 숙소는 사전 연락이 필요합니다.",
            "아쉬운 점은 프런트 운영 시간이 짧은 숙소가 의외로 많다는 거예요.\n늦게 도착할 예정이라면 예약 직후에 \"늦은 체크인 가능한가요?\" 한 줄을 꼭 남겨 두세요."
          )
        },
        {
          tier: 3, kind: "list", h: "조식과 부대시설 확인 포인트",
          items: [
            "조식 운영 시간과 마지막 입장 시간",
            "조식이 객실 요금에 포함인지, 별도인지",
            "수영장·피트니스 이용 요금과 운영 시간",
            "런드리·세탁 시설 이용 가능 층과 요금"
          ]
        },
        {
          tier: 3, kind: "para", h: "가족·커플 여행이면 이렇게 골라요",
          v: v(
            "가족 여행이면 침대 개수와 욕실 구조를 먼저 보고, 커플 여행이면 방음과 층수를 확인하세요.\n아이와 함께라면 엑스트라 베드나 아기 침대를 무료로 주는지도 미리 물어보면 좋아요.",
            "가족 여행은 침대 개수와 욕실 구조, 커플 여행은 방음과 층수를 우선 확인하는 것이 좋습니다.\n유아 동반 시 아기 침대·엑스트라 베드 제공 여부를 미리 확인하시기 바랍니다.",
            "아쉬운 점은 사진에 보이는 침대가 실제 인원에 비해 좁을 수 있다는 거예요.\n성인 2인 이상이면 침대 크기(더블·퀸·트윈)를 숫자로 꼭 확인하세요."
          )
        },
        {
          tier: 4, kind: "para", h: "후기를 읽을 때 걸러야 할 것",
          v: v(
            "후기는 '최근 3개월 이내' 글부터 보는 게 좋아요.\n리모델링 전 사진이나 단체 예약 후기가 섞여 있을 수 있어서, 객실 사진과 작성 날짜를 꼭 같이 확인해 보세요.",
            "후기는 최근 작성된 글을 우선으로 확인하는 것이 좋습니다.\n리모델링 전 사진이나 다른 객실 타입의 후기가 섞일 수 있어 작성 날짜를 함께 봐야 합니다.",
            "아쉬운 점은 오래된 후기가 지금 객실과 다른 경우가 꽤 있다는 거예요.\n최근 3개월 이내 글을 보고, 사진에 방 타입이 표시돼 있는지 확인하세요."
          )
        },
        {
          tier: 4, kind: "list", h: "예약할 때 자주 하는 실수",
          items: [
            "결제 통화가 원화인지 현지 통화인지 확인",
            "선결제·현장 결제 여부 구분",
            "도시세는 현장 결제인 경우가 많음",
            "예약자 이름과 실제 투숙객 이름 일치"
          ]
        },
        {
          tier: 4, kind: "para", h: "주변에서 함께 보면 좋은 것",
          v: v(
            "숙소만 보고 고르기 아쉬울 때는 주변에 편의점·약국·식당이 있는지 지도를 함께 보세요.\n밤늦게 도착하거나 아이와 함께라면 24시간 편의점 유무가 은근히 큰 차이를 만들어요.",
            "숙소 주변의 편의점·약국·식당 유무는 지도에서 함께 확인하는 것이 좋습니다.\n특히 야간 도착이나 가족 여행 시 유용합니다.",
            "아쉬운 점은 낮에는 괜찮아 보여도 밤에 주변이 어두운 골목인 경우가 있다는 거예요.\n지도 스트리트뷰로 숙소 앞 골목을 한 번쯤 확인해 보세요."
          )
        },
        {
          tier: 4, kind: "list", h: "주차·교통 체크",
          items: [
            "공항·역에서 가는 방법(공항철도·버스·택시)",
            "막차 시간과 심야 도착 시 이동 수단",
            "주차 가능 여부와 주차비",
            "큰 캐리어로 이동할 때 엘리베이터 유무"
          ]
        }
      ],
      closing: v(
        "예약 링크와 상세 가격은 글 하단에 따로 남겨 둘게요.\n가격은 날짜마다 달라지니까 꼭 예약 화면에서 최종 금액을 확인해 주세요!",
        "가격과 잔여 객실은 예약 시점에 따라 변동됩니다. 예약 화면에서 최종 금액과 취소 규정을 확인하시기 바랍니다.",
        "정리하면 \"위치·청결 중심이면 만족, 조용함·넓은 객실이 중요하면 다른 곳도 비교\"가 결론이에요.\n가격은 날짜마다 달라지니 아래 링크에서 지금 금액을 꼭 확인해 보세요."
      ),
      hashPool: ["호텔추천", "숙소추천", "여행숙소", "가성비숙소", "호텔후기", "여행기록", "숙소고르기팁", "여행준비", "가족여행", "커플여행"]
    },

    tour: {
      intro: v(
        "{kw} — 예약 전에 일정과 포함 항목부터 보고 싶어서 차분히 정리해 봤어요.\n당일에 헤매지 않도록 조건을 중심으로 담았어요.",
        "{kw}의 일정, 포함·불포함 항목, 취소 규정을 예약 전에 확인할 순서로 정리했습니다.",
        "{kw} 정보를 \"가격이 싸면 무조건 좋은 걸까\" 기준으로 따져 봤어요.\n당일에 아쉬울 수 있는 부분까지 같이 적었어요."
      ),
      tableHeading: "한눈에 보는 투어 정보",
      tableHead: ["구분", "내용"],
      tableDefault: [
        ["소요 시간", "반나절~하루 (상품별 상이)"],
        ["포함", "입장권·가이드 (상세 페이지 확인)"],
        ["불포함", "개인 경비·식사·팁"],
        ["만나는 곳", "예약 확정 후 안내되는 집결지"]
      ],
      sections: [
        {
          tier: 2, kind: "list", h: "진행 순서는 이렇게 흘러가요",
          items: [
            "집결지 도착 → 예약 확인 → 간단한 안내",
            "주요 장소를 이동하며 가이드 설명",
            "사진·휴식 시간 포함",
            "종료 후 자유 일정으로 이동"
          ]
        },
        {
          tier: 2, kind: "para", h: "소요 시간과 이동 동선",
          v: v(
            "투어는 현장에서 기다리는 시간이 제일 아깝더라고요.\n집결 시간보다 10분 일찍 도착해 두고, 우천 시 진행 여부를 미리 확인해 두면 당황할 일이 줄어요.",
            "현장 집결 시간은 변동될 수 있으므로 안내 문자를 확인하는 것이 좋습니다.\n우천 시 진행 여부와 대체 일정도 예약 전에 확인 항목입니다.",
            "아쉬울 수 있는 부분은 대기 시간과 생각보다 짧은 자유 시간이에요.\n사진만 보고 기대하면 허전할 수 있으니 소요 시간과 이동 거리를 꼭 확인하세요."
          )
        },
        {
          tier: 2, kind: "list", h: "포함·불포함 항목 정리",
          items: [
            "포함: 입장권, 가이드, 이동 차량",
            "불포함: 개인 경비, 식사, 팁",
            "필수 지참: 여권 또는 신분증",
            "편한 신발과 우산(우천 대비)"
          ]
        },
        {
          tier: 2, kind: "para", h: "취소·환불 규정은 여기서 확인해요",
          v: v(
            "취소 규정은 상품마다 달라서 예약 전에 꼭 한 번 읽어 보세요.\n보통 이용일 며칠 전까지는 전액 환불이고, 그 이후에는 일부만 돌려받는 경우가 많아요.",
            "취소·환불 규정은 상품별로 다르므로 예약 전에 확인해야 합니다.\n이용일 기준 며칠 전까지 무료 취소인지, 우천 시 규정은 어떤지 함께 확인하시기 바랍니다.",
            "아쉬운 점은 '당일 취소 불가' 조건이 생각보다 많다는 거예요.\n일정이 흔들릴 수 있다면 무료 취소 기한이 넉넉한 상품을 고르는 게 안전합니다."
          )
        },
        {
          tier: 3, kind: "list", h: "이런 분께 추천해요",
          items: [
            "처음 방문해서 핵심만 빠르게 보고 싶은 분",
            "이동·예약 스트레스 없이 다니고 싶은 분",
            "사진 찍을 시간을 꼭 확보하고 싶은 분"
          ]
        },
        {
          tier: 3, kind: "para", h: "집결지까지 가는 법",
          v: v(
            "집결지는 보통 시내 중심가 근처라 대중교통으로 갈 수 있어요.\n지도 앱에 집결지 주소를 미리 저장해 두면 아침에 헤매지 않아요.",
            "집결지는 대개 시내 중심가에 있어 대중교통으로 이동 가능합니다.\n출발 전 지도 앱에 위치를 저장해 두는 것이 좋습니다.",
            "아쉬운 점은 집결지가 지하철역에서 꽤 떨어진 경우가 있다는 거예요.\n도보 시간과 출구 번호까지 미리 확인하고 여유 있게 출발하세요."
          )
        },
        {
          tier: 3, kind: "list", h: "준비물 챙김 목록",
          items: [
            "여권 또는 신분증(모바일 캡처도 챙기기)",
            "모바일 바우처·QR 코드",
            "편한 신발과 얇은 겉옷",
            "우산·간단한 간식·생수"
          ]
        },
        {
          tier: 3, kind: "para", h: "여행 일정에 끼워 넣는 팁",
          v: v(
            "투어는 여행 둘째 날이나 셋째 날 오전에 넣는 게 무리가 없어요.\n첫날은 이동하느라 바쁘고, 마지막 날은 짐 정리 때문에 시간이 부족하거든요.",
            "투어는 일정 중간 날짜의 오전 시간대에 배치하는 것이 효율적입니다.\n첫날과 마지막 날은 이동·짐 정리로 시간이 부족할 수 있습니다.",
            "아쉬운 점은 첫날이나 마지막 날에 넣으면 이동 시간과 겹쳐 힘들다는 거예요.\n여행 중간 날짜의 오전으로 잡는 게 무난합니다."
          )
        },
        {
          tier: 3, kind: "list", h: "현지에서 바로 쓰는 팁",
          items: [
            "가이드에게 사진 찍기 좋은 곳 미리 묻기",
            "현지 화폐 소액 준비(팁·간식용)",
            "화장실 가는 시간을 일정 초반에 챙기기",
            "이동 차량에서 멀미약 미리 복용"
          ]
        },
        {
          tier: 4, kind: "para", h: "아이·어르신과 함께라면",
          v: v(
            "아이와 함께라면 이동 시간이 길지 않은지, 화장실 쉬는 시간이 있는지를 먼저 보세요.\n아주 어리거나 어르신과 동행한다면 계단이 많은 일정인지도 확인해 두면 좋아요.",
            "아이·어르신 동반 시 총 이동 시간과 휴식 시간 유무를 먼저 확인해야 합니다.\n계단이 많은 코스인지도 사전에 확인하시기 바랍니다.",
            "아쉬운 점은 사진에 나온 코스가 생각보다 걷는 거리가 길다는 거예요.\n아이·어르신과 함께라면 총 도보 거리와 계단 유무를 꼭 물어보세요."
          )
        },
        {
          tier: 4, kind: "list", h: "예약 전 체크리스트",
          items: [
            "예약자 이름과 여권 이름 일치 확인",
            "집결 시간·장소를 지도에 미리 저장",
            "우천 시 환불 규정 확인",
            "모바일 바우처 미리 다운로드"
          ]
        },
        {
          tier: 4, kind: "para", h: "가이드 팁을 더 많이 받으려면",
          v: v(
            "같은 투어라도 질문을 한두 개 준비해 가면 훨씬 알찬 정보를 얻을 수 있어요.\n가고 싶은 식당이나 다음 일정을 여쭤보면 가이드가 현지 기준으로 알려 주기도 해요.",
            "투어 전에 궁금한 점을 정리해 가면 가이드에게 더 구체적인 정보를 얻을 수 있습니다.\n다음 일정이나 식당 추천을 함께 물어보는 것도 좋습니다.",
            "아쉬운 점은 짧은 투어에서 설명이 빨리 지나간다는 거예요.\n사진만 찍지 말고 궁금한 걸 바로바로 물어보는 게 덜 아쉬워요."
          )
        },
        {
          tier: 4, kind: "list", h: "현장에서 놓치기 쉬운 것",
          items: [
            "종료 후 돌아오는 길(막차·택시 승강장)",
            "투어 중 사진 촬영 금지 구역",
            "가이드 연락처 저장해 두기",
            "짐 보관 장소와 인계 시간"
          ]
        }
      ],
      closing: v(
        "예약 링크는 글 하단에 따로 둘게요.\n날짜마다 가격과 마감이 다르니 지금 확인해 보세요!",
        "예약 전 날짜별 잔여 좌석과 취소 규정을 확인하시기 바랍니다.",
        "\"가성비 위주로 핵심만 보고 싶다면 추천, 하루 전체를 여유롭게 쓰고 싶다면 다른 상품과 비교\"가 정리예요.\n아래 링크에서 날짜별 조건을 확인해 보세요."
      ),
      hashPool: ["투어추천", "현지투어", "여행액티비티", "입장권예약", "투어후기", "여행팁", "예약꿀팁", "여행준비", "자유여행", "여행일정"]
    },

    flight: {
      intro: v(
        "{kw} — 가격만 보고 예약했다가 수하물 값을 더 내는 경우가 많아서, 확인 포인트부터 정리했어요.",
        "{kw}의 가격 비교 기준과 예약 전 확인사항을 정리했습니다.",
        "{kw} 정보는 \"표시 가격이 끝이 아니다\"라는 기준으로 봤어요.\n수하물·좌석 지정 비용까지 같이 적었어요."
      ),
      tableHeading: "최저가 한눈에 보기",
      tableHead: ["구분", "내용"],
      tableDefault: [
        ["노선", "출발지 → 도착지 (직항·경유 확인)"],
        ["가격대", "왕복 기준 — 조회 시점에 따라 변동"],
        ["수하물", "기내·위탁 포함 여부 확인"],
        ["예약 팁", "평일 출발 · 출국 6~8주 전 비교"]
      ],
      sections: [
        {
          tier: 2, kind: "list", h: "가격이 싼 날 고르는 법",
          items: [
            "출국 6~8주 전부터 가격 추이 보기",
            "평일 출발·새벽·야간 시간대 비교",
            "인천·김포 등 출발 공항 2곳 이상 비교",
            "경유는 총 소요 시간과 짐 직행 여부 확인"
          ]
        },
        {
          tier: 2, kind: "list", h: "수하물·좌석 챙길 것",
          items: [
            "기내 반입 크기·무게 제한",
            "위탁 수하물 포함 여부와 추가 요금",
            "좌석 지정 가능 여부",
            "마일리지 적립 가능 운임인지"
          ]
        },
        {
          tier: 2, kind: "para", h: "표시 가격의 함정",
          v: v(
            "항공권은 출발일보다 \"며칠 전에 검색하느냐\"가 체감 가격을 크게 가르더라고요.\n직항과 경유는 가격만이 아니라 총 이동 시간으로 따져 보세요.",
            "항공권 가격은 출발일·예약 시점·좌석 등급에 따라 수시로 변동합니다.\n표시 가격이 수하물 포함인지 반드시 확인해야 합니다.",
            "아쉬운 점은 표시 가격이 수하물·좌석 지정 비용을 빼고 계산된 경우가 많다는 거예요.\n총액 기준으로 비교하지 않으면 1인당 몇만 원 차이가 나요."
          )
        },
        {
          tier: 2, kind: "para", h: "경유 항공권 고를 때",
          v: v(
            "경유 항공권은 표시 가격이 싸 보여도 총 이동 시간이 길면 체력 소모가 커요.\n환승 대기 시간이 너무 짧으면 짐을 다시 부쳐야 하는 경우도 있으니 2~4시간 정도 여유가 있는지 보세요.",
            "경유 항공권은 총 소요 시간과 환승 대기 시간을 함께 비교해야 합니다.\n환승 대기가 짧으면 수하물 재탁송 위험이 있으므로 2시간 이상 여유가 있는지 확인하시기 바랍니다.",
            "아쉬운 점은 경유 가격이 싸 보여도 총 이동 시간이 하루를 넘기는 경우가 있다는 거예요.\n출발·도착 시각과 환승 대기 시간을 합쳐서 비교하지 않으면 체력이 먼저 지쳐요."
          )
        },
        {
          tier: 3, kind: "list", h: "예약 전 꼭 확인",
          items: [
            "예약자 영문 이름이 여권과 동일한지",
            "환불·변경 규정(노쇼 시 불이익)",
            "도착 공항 터미널과 이동 수단"
          ]
        },
        {
          tier: 3, kind: "list", h: "놓치기 쉬운 추가 비용",
          items: [
            "좌석 지정 비용(왕복 각각 부과될 수 있음)",
            "수하물 1개 추가 요금",
            "공항 이동 비용(새벽 첫차·막차)",
            "여행자 보험·환전 수수료"
          ]
        },
        {
          tier: 3, kind: "para", h: "비수기·성수기 언제가 쌀까",
          v: v(
            "방학·연휴 기간은 당연히 비싸고, 개학 직후나 축제가 끝난 주가 비교적 저렴해요.\n날짜를 하루 옮기기만 해도 가격이 확 달라지니 가격 비교 화면에서 앞뒤 날짜를 꼭 같이 보세요.",
            "방학·연휴 성수기에는 가격이 상승하고, 비수기 평일이 상대적으로 저렴합니다.\n출발일을 하루 단위로 바꿔 가며 비교하는 것이 좋습니다.",
            "아쉬운 점은 성수기 최저가가 비수기보다 몇 배 높을 때도 있다는 거예요.\n여행 날짜에 여유가 있다면 하루 앞뒤 날짜를 함께 검색해 보세요."
          )
        },
        {
          tier: 3, kind: "list", h: "LCC·직항 고를 때 체크",
          items: [
            "경유 시 수하물 직행(Through Check-in) 표기 확인",
            "직항은 비싸도 공항 도착 시간을 아낄 수 있음",
            "LCC는 기내 수하물 규격이 작은 경우가 많음",
            "환승 공항의 최소 환승 시간 확인"
          ]
        },
        {
          tier: 4, kind: "list", h: "항공권 예약 후 확인",
          items: [
            "예약 확인 메일과 e-티켓 번호 저장",
            "온라인 체크인 오픈 시간 확인",
            "출발 공항 터미널과 도착 시각 재확인",
            "여권 만료일 6개월 이상 남았는지 확인"
          ]
        },
        {
          tier: 4, kind: "para", h: "결제 통화와 수수료",
          v: v(
            "결제 화면에서 통화를 원화로 바꿀 수 있는지 먼저 보세요.\n현지 통화로 결제하면 카드사 환율과 수수료가 붙어서 체감 가격이 조금 달라질 수 있어요.",
            "결제 통화(원화·현지 통화)와 카드 수수료를 확인해야 합니다.\n가능하면 원화 결제 옵션과 현지 통화 결제 금액을 비교하시기 바랍니다.",
            "아쉬운 점은 표시 가격과 결제 금액이 환율·수수료 때문에 달라진다는 거예요.\n최종 결제 화면에서 통화와 총액을 꼭 다시 확인하세요."
          )
        },
        {
          tier: 4, kind: "list", h: "공항에서 시간 아끼는 팁",
          items: [
            "온라인 체크인 후 수하물만 맡기기",
            "출국장 혼잡 시간대 피해 2시간 30분 전 도착",
            "탑승구가 바뀔 수 있어 모니터 한 번 더 확인",
            "기내 반입 액체 100ml 규정 챙기기"
          ]
        },
        {
          tier: 4, kind: "para", h: "환불·변경 규정 읽는 법",
          v: v(
            "싼 항공권일수록 변경·환불이 어려운 경우가 많아요.\n예약 전에 '변경 가능 여부'와 '수수료'를 한 줄만 확인해도 나중에 덜 아쉬워요.",
            "저렴한 운임일수록 변경·환불이 제한될 수 있습니다.\n예약 전에 변경 가능 여부와 수수료를 확인하시기 바랍니다.",
            "아쉬운 점은 최저가 운임이 대부분 환불 불가라는 거예요.\n일정이 바뀔 가능성이 있다면 조금 더 비싼 변경 가능 운임이 나을 수 있어요."
          )
        }
      ],
      closing: v(
        "날짜별 최저가는 글 하단 링크에서 바로 확인할 수 있어요.\n예약 전엔 꼭 총액을 비교해 보세요!",
        "최저가는 조회 시점에 따라 변동됩니다. 예약 화면에서 총액과 운임 조건을 확인하시기 바랍니다.",
        "\"가격이 조금 더 비싸도 수하물·좌석까지 합친 총액이 낮은 쪽\"을 고르는 게 결과적으로 덜 손해예요.\n아래 링크에서 날짜별 총액을 비교해 보세요."
      ),
      hashPool: ["항공권특가", "땡처리항공권", "항공권검색", "항공권비교", "해외여행", "공항팁", "여행경비", "여행준비", "항공권예약", "가성비항공"]
    },

    general: {
      intro: v(
        "{kw} — 처음 알아보는 사람도 바로 이해할 수 있게 핵심만 순서대로 정리해 봤어요.",
        "{kw}에 대해 확인한 내용을 핵심 요약 → 세부 내용 → 주의사항 순으로 정리했습니다.",
        "{kw} 정보를 정리하면서 좋게 보이는 말만 적기보다, 실제로 헷갈리기 쉬운 부분을 중심으로 적었어요."
      ),
      tableHeading: "핵심 정보 한눈에 보기",
      tableHead: ["항목", "내용"],
      tableDefault: [
        ["대상", "처음 알아보는 분"],
        ["비용", "자료에 적힌 금액 기준으로 정리"],
        ["준비물", "신분증·신청서 등 필요한 것 확인"],
        ["주의사항", "기한·조건은 공식 안내 확인"]
      ],
      sections: [
        {
          tier: 2, kind: "list", h: "3줄 요약",
          items: [
            "무엇에 관한 내용인지 한 줄로 정리",
            "누구에게 해당되는 내용인지",
            "무엇을 먼저 확인하면 되는지"
          ]
        },
        {
          tier: 2, kind: "para", h: "자세히 알아보기",
          v: v(
            "정리하다 보니 어떤 기준으로 보느냐에 따라 결론이 꽤 달라지더라고요.\n그래서 내 경우에 맞는 기준을 먼저 정해 두는 게 제일 중요했어요.",
            "판단 기준은 목적, 비용, 기간 세 가지로 나누어 정리했습니다.",
            "아쉬운 점은 정보마다 기준이 달라서 한 번에 결정하기 어렵다는 거예요.\n확정 전에 공식 안내를 한 번 더 확인하는 게 안전합니다."
          )
        },
        {
          tier: 2, kind: "list", h: "주의할 점",
          items: [
            "기한·조건은 공식 안내 기준으로 확인",
            "개인 상황에 따라 결과가 달라질 수 있음",
            "자료의 날짜가 오래됐다면 최신 정보로 교체"
          ]
        },
        {
          tier: 2, kind: "para", h: "자료의 날짜를 먼저 보세요",
          v: v(
            "인터넷 글은 쓰인 날짜에 따라 내용이 달라질 수 있어요.\n가격·기한·운영시간은 조금만 지나도 바뀌니, 글보다 공식 안내를 먼저 확인하는 게 안전해요.",
            "온라인 자료는 작성 날짜에 따라 내용이 달라질 수 있습니다.\n가격·기한·운영시간은 공식 안내를 우선으로 확인하시기 바랍니다.",
            "아쉬운 점은 오래된 글도 검색 상위에 남아 있다는 거예요.\n글의 날짜와 원문 출처를 보고, 조금이라도 오래됐으면 공식 안내로 다시 확인하세요."
          )
        },
        {
          tier: 3, kind: "list", h: "순서대로 보면 돼요",
          items: [
            "무엇을 확인해야 하는지 목표 정하기",
            "관련 자료의 날짜가 최신인지 보기",
            "비용·기간·대상 조건 비교하기",
            "확정 전 공식 안내로 한 번 더 확인"
          ]
        },
        {
          tier: 3, kind: "list", h: "비용을 비교할 때 체크",
          items: [
            "표시 가격이 총액인지(세금·수수료 포함)",
            "기간·횟수 제한이 있는지",
            "취소·환불 규정",
            "추가로 드는 비용이 있는지"
          ]
        },
        {
          tier: 3, kind: "para", h: "헷갈리기 쉬운 부분",
          v: v(
            "가장 많이 헷갈리는 건 \"언제까지 해야 하느냐\"예요.\n기한이 적힌 자료라면 날짜를 기준으로 다시 한번 확인해 두는 게 안전해요.",
            "가장 자주 혼동하는 부분은 적용 기한과 대상 조건입니다.\n조건이 적힌 원문을 기준으로 확인하시기 바랍니다.",
            "아쉬운 점은 자료마다 기준 날짜가 달라서 그대로 믿기 어렵다는 거예요.\n꼭 최신 공지나 원문을 한 번 더 확인하세요."
          )
        },
        {
          tier: 3, kind: "list", h: "자주 묻는 질문",
          items: [
            "Q. 자료마다 내용이 다른데 어느 걸 믿어야 하나요? → 기준 날짜가 최신인 공식 안내를 우선으로 보세요.",
            "Q. 비용은 어느 정도면 적당한가요? → 목적과 기간에 따라 달라서 비교 기준을 먼저 세워 두는 게 좋아요.",
            "Q. 준비물은 꼭 필요한 것만 알고 싶어요. → 신분증과 신청서, 결제 수단이면 대부분 충분해요."
          ]
        },
        {
          tier: 4, kind: "para", h: "비슷한 선택지를 비교하는 기준",
          v: v(
            "선택지가 두 개 이상이면 가격만 보지 말고 '내가 얼마나 자주 쓰는지'를 같이 보세요.\n자주 쓸수록 관리가 편한 쪽이, 가끔 쓸 거라면 비용이 낮은 쪽이 유리해요.",
            "선택지를 비교할 때는 비용, 이용 빈도, 관리 난이도를 함께 봐야 합니다.\n자주 이용할수록 편의성, 가끔 이용할수록 비용이 중요한 기준이 됩니다.",
            "아쉬운 점은 싼 선택지가 막상 쓰다 보면 불편해서 오래 못 간다는 거예요.\n'얼마나 자주 쓸지'를 먼저 정하고 비교하면 실패가 줄어요."
          )
        },
        {
          tier: 4, kind: "list", h: "확정 전 마지막 점검",
          items: [
            "공식 홈페이지·앱에서 최신 안내 확인",
            "문의처(전화·채팅)와 운영 시간 저장",
            "결제 전 최종 금액과 조건 캡처해 두기",
            "취소·변경 시 기한과 수수료 확인"
          ]
        },
        {
          tier: 4, kind: "para", h: "결론: 이렇게 하면 돼요",
          v: v(
            "정리하면 기준을 먼저 정하고, 최신 공식 안내로 마지막 확인을 하는 게 핵심이에요.\n이 글에 적힌 순서대로 하나씩만 체크해도 실수는 크게 줄어요.",
            "목적과 기준을 정한 뒤 공식 안내로 최종 확인하는 순서를 권장합니다.\n위 항목을 순서대로 점검하면 누락을 줄일 수 있습니다.",
            "아쉬운 부분까지 감안하면 \"기준 정하기 → 비교 → 공식 확인\" 순서가 가장 덜 후회하는 방법이에요.\n확정 전에 한 번 더 확인해 보세요."
          )
        },
        {
          tier: 4, kind: "list", h: "나중에 다시 볼 때 체크",
          items: [
            "이 글이 언제 기준인지 날짜 확인",
            "바뀐 내용이 없는지 공식 안내 재확인",
            "내 상황(기간·비용·목적)이 그대로인지 점검",
            "필요한 서류·결제 수단이 준비됐는지 확인"
          ]
        }
      ],
      closing: v(
        "이 글에서 미처 다루지 못한 내용은 공식 안내를 확인해 주세요.\n도움이 됐다면 저장해 두고 나중에 다시 봐도 좋아요!",
        "세부 기준과 일정은 변경될 수 있으니 공식 안내를 함께 확인하시기 바랍니다.",
        "정리하면 \"기준을 먼저 정하고, 최신 공식 안내로 마지막 확인\"이 핵심이에요.\n확정 전에 한 번 더 확인해 보세요."
      ),
      hashPool: ["정보공유", "꿀팁정리", "후기", "리뷰", "알아두면좋은", "생활정보", "정리글", "초보가이드", "체크리스트", "저장각"]
    }
  };

  // 데모 샘플 확장 풀 — 목표 글자수에 맞춰 tier 순서대로 채워 넣는다
  const DEMO_EXTRA = {
    stay: [
      {
        tier: 2, kind: "para", h: "조식은 꼭 포함해야 할까요?",
        v: v(
          "조식 포함 요금이 항상 이득은 아니에요.\n근처에 아침 식당이 많거나 늦게 일어나는 편이라면, 숙박만 예약하고 나와서 먹는 게 더 저렴할 수도 있어요.",
          "조식 포함 요금이 항상 유리한 것은 아닙니다.\n주변 식당이 많거나 늦은 기상이 예상되면 숙박만 예약하는 편이 나을 수 있습니다.",
          "아쉬운 점은 조식 포함 요금이 1인 식사비보다 비싼 경우도 있다는 거예요.\n조식 시간이 이른 경우엔 바쁜 일정에 오히려 부담이 되니 1인 조식 가격과 운영 시간을 꼭 확인하세요."
        )
      },
      {
        tier: 2, kind: "list", h: "가격 비교할 때 같이 보면 좋은 것",
        items: [
          "총액에 도시세·서비스 요금이 포함인지",
          "조식 포함 요금과 별도 요금 비교",
          "무료 취소 요금과 불가 요금의 차이",
          "포인트·쿠폰 적용 가능 여부",
          "최소 2박 이상 조건이 있는지"
        ]
      },
      {
        tier: 2, kind: "para", h: "사진만 보고 고르면 아쉬운 부분",
        v: v(
          "숙소 사진은 가장 좋은 각도로 찍어 둔 경우가 많아요.\n객실 사진에 창문이 보이는지, 침대 옆 통로가 얼마나 되는지까지 유심히 보면 실망을 줄일 수 있어요.",
          "숙소 사진은 실제보다 넓어 보이게 촬영된 경우가 많습니다.\n창문과 침대 옆 통로 등 세부 구조를 확인하는 것이 좋습니다.",
          "아쉬운 점은 사진과 실제 객실 크기가 체감상 다를 수 있다는 거예요.\n객실 면적(㎡)과 평수를 함께 보고, 후기에 '좁다'는 말이 있는지 확인하세요."
        )
      },
      {
        tier: 2, kind: "list", h: "체크인·체크아웃 시간 활용법",
        items: [
          "이른 도착 시 짐 보관 가능한지",
          "늦은 비행기면 체크아웃 후 짐 보관 가능한지",
          "레이트 체크아웃 가능 여부와 요금",
          "셀프 체크인 방식인지 확인"
        ]
      },
      {
        tier: 3, kind: "para", h: "장기 숙박·출장이라면 꼭 확인",
        v: v(
          "3박 이상 머문다면 세탁기와 주방 유무가 체감 만족도를 크게 바꿔요.\n주 단위 할인 요금이 있는지도 함께 보면 숙박비를 꽤 아낄 수 있어요.",
          "3박 이상 체류 시 세탁기·주방 유무와 주 단위 할인 요금을 확인하는 것이 좋습니다.\n중간 청소 횟수와 추가 요금도 함께 확인하시기 바랍니다.",
          "아쉬운 점은 장기 숙박이라도 중간 청소가 유료인 경우가 있다는 거예요.\n청소 횟수, 보증금, 추가 요금을 예약 전에 꼭 확인하세요."
        )
      },
      {
        tier: 3, kind: "list", h: "장기 숙박이면 꼭 확인",
        items: [
          "주방·세탁기·청소 서비스 제공 여부",
          "주 단위 할인 요금",
          "중간 청소 횟수",
          "보증금·추가 요금"
        ]
      },
      {
        tier: 3, kind: "para", h: "소음에 민감한 분께",
        v: v(
          "엘리베이터 옆 방이나 도로변 방은 밤에 소리가 잘 들려요.\n예약할 때 \"조용한 방으로 부탁드려요\"라고 한 줄 남기면 도움이 돼요.",
          "엘리베이터 인접 객실과 도로변 객실은 소음이 발생하기 쉽습니다.\n예약 시 고층·조용한 방을 요청하는 것이 좋습니다.",
          "아쉬운 점은 방 배정이 체크인 순서대로 이뤄져서 요청이 항상 반영되진 않는다는 거예요.\n이른 체크인을 노리거나 도착 전에 한 번 더 요청하는 게 확률이 높아요."
        )
      },
      {
        tier: 3, kind: "list", h: "프런트에 미리 요청할 것",
        items: [
          "고층·조용한 방 요청",
          "늦은 체크인 가능 여부",
          "얼리 체크인 가능 여부",
          "아기 침대·엑스트라 베드"
        ]
      },
      {
        tier: 4, kind: "para", h: "후기에 자주 나오는 불만 3가지",
        v: v(
          "자주 보이는 불만은 소음, 냄새, 온수 세 가지예요.\n예약 전에 후기에서 이 세 단어를 검색해 보면 큰 실수를 걸러 낼 수 있어요.",
          "숙소 후기에서 자주 언급되는 불만은 소음, 냄새, 온수 문제입니다.\n해당 키워드로 후기를 검색해 보는 것이 좋습니다.",
          "아쉬운 점은 같은 숙소라도 방마다 상태 차이가 크다는 거예요.\n후기에서 소음·냄새·온수 이야기를 먼저 찾아보고, 나온다면 방 요청을 남기세요."
        )
      },
      {
        tier: 4, kind: "list", h: "취소·환불에 대비한 체크",
        items: [
          "예약 확인서 PDF 저장",
          "취소 기한을 캘린더에 메모",
          "현장 추가 요금 영수증 받기",
          "예약 플랫폼 고객센터 번호 저장"
        ]
      },
      {
        tier: 4, kind: "para", h: "드디어, 다시 올까요?",
        v: v(
          "다시 올지 고민된다면 \"다음에 같은 예산이면 여기 올까?\"를 기준으로 보세요.\n위치와 청결이 기억에 남으면 재방문할 가능성이 높아요.",
          "재방문 여부는 위치, 청결, 가격 만족도 세 가지로 판단할 수 있습니다.",
          "아쉬운 점은 가격이 오르면 체감 가치가 달라진다는 거예요.\n성수기 요금까지 보고 다시 올 곳인지 판단하는 게 정확해요."
        )
      },
      {
        tier: 4, kind: "list", h: "객실 도착 후 바로 확인할 것",
        items: [
          "방 상태·냄새·배관 확인",
          "금고·에어컨·와이파이 테스트",
          "문제가 있으면 바로 프런트에 말하기",
          "비상구 위치 확인"
        ]
      }
    ],

    tour: [
      {
        tier: 2, kind: "para", h: "혼자 가도 괜찮을까요?",
        v: v(
          "혼자 참여해도 어색하지 않은 구성인지가 중요해요.\n'2인 이상 예약' 조건이 있는지, 혼자일 때 추가 요금이 있는지 예약 전에 확인해 보세요.",
          "1인 참가 가능 여부와 2인 이상 예약 조건, 추가 요금을 확인해야 합니다.",
          "아쉬운 점은 일부 투어가 '2인 이상 예약' 조건을 두고 있다는 거예요.\n혼자라면 1인 추가 요금이 있는지 먼저 확인하세요."
        )
      },
      {
        tier: 2, kind: "list", h: "가격 비교할 때 같이 보면 좋은 것",
        items: [
          "포함 항목(입장권·식사·차량)",
          "소요 시간과 이동 거리",
          "최소 출발 인원과 2인 이상 조건",
          "무료 취소 기한",
          "리뷰 수와 최근 작성 날짜"
        ]
      },
      {
        tier: 2, kind: "para", h: "투어 상품 비교하는 방법",
        v: v(
          "같은 도시 투어라도 포함 항목이 조금씩 달라요.\n입장권이 빠진 상품은 현장에서 따로 사야 하니 총액으로 비교하는 게 정확해요.",
          "같은 지역 투어라도 포함 항목과 소요 시간이 다릅니다.\n입장권·식사·차량 포함 여부를 확인하고 총액으로 비교해야 합니다.",
          "아쉬운 점은 싼 상품에 입장권이 빠져 있는 경우가 많다는 거예요.\n현장 입장료를 더하면 가격이 비슷해지니 포함 항목을 꼭 대조해 보세요."
        )
      },
      {
        tier: 2, kind: "list", h: "언어·가이드 확인",
        items: [
          "한국어 또는 영어 가이드 제공 여부",
          "오디오 가이드·번역 앱 사용 가능 여부",
          "소규모 가이드인지(인원 규모)",
          "아이 동반 시 요금 기준"
        ]
      },
      {
        tier: 3, kind: "para", h: "우천·악천후라면",
        v: v(
          "우천 시 진행 여부와 일정 변경 방식이 상품마다 달라요.\n야외 비중이 높은 투어라면 '우천 시 대체 일정'이 있는지 미리 확인하는 게 좋아요.",
          "우천 시 진행 여부와 일정 변경 규정을 예약 전에 확인해야 합니다.\n야외 비중이 높은 투어는 대체 일정 유무를 확인하시기 바랍니다.",
          "아쉬운 점은 우천 취소가 '개인 사정'으로 처리되면 환불이 어렵다는 거예요.\n악천후 규정을 먼저 확인하고, 필요하면 우천 관련 보장 조건을 챙기세요."
        )
      },
      {
        tier: 3, kind: "list", h: "사진·영상 남기기 팁",
        items: [
          "베스트 포토존과 시간대 미리 묻기",
          "삼각대·셀카봉 반입 제한 여부",
          "가이드에게 사진 부탁 가능한지",
          "보조 배터리·메모리 카드 챙기기"
        ]
      },
      {
        tier: 3, kind: "para", h: "소규모·대형 투어 차이",
        v: v(
          "소규모 투어는 대기 시간이 짧고 이동이 빠른 대신 가격이 조금 높아요.\n대형 버스 투어는 저렴하지만 집결·하차에 시간이 더 걸려요.",
          "소규모 투어는 이동이 빠르고 대형 투어는 가격이 저렴합니다.\n인원 규모에 따른 대기 시간 차이를 고려해 선택하시기 바랍니다.",
          "아쉬운 점은 대형 투어가 대기·이동 시간이 길어 하루가 금방 간다는 거예요.\n시간이 아깝다면 소규모 투어가 결과적으로 나을 수 있어요."
        )
      },
      {
        tier: 3, kind: "list", h: "현지에서 추가로 드는 비용",
        items: [
          "팁 문화와 권장 금액",
          "개인 식사·음료 비용",
          "선택 체험(액티비티) 추가 요금",
          "화장실 이용 요금"
        ]
      },
      {
        tier: 4, kind: "para", h: "예약 후 받은 바우처 확인",
        v: v(
          "결제 후 받은 바우처의 날짜·시간·인원이 맞는지 바로 보세요.\n화면 캡처와 PDF를 둘 다 저장해 두면 현장에서 인터넷이 없어도 괜찮아요.",
          "예약 완료 후 바우처의 날짜·시간·인원을 확인해야 합니다.\n오프라인에서도 볼 수 있도록 PDF·캡처를 저장하시기 바랍니다.",
          "아쉬운 점은 현장에서 인터넷이 안 돼 바우처를 못 여는 경우가 있다는 거예요.\n오프라인 캡처를 꼭 챙기세요."
        )
      },
      {
        tier: 4, kind: "list", h: "투어 후기에서 걸러낼 것",
        items: [
          "최근 3개월 내 후기인지",
          "사진이 실제 투어 사진인지",
          "가이드 이름·날짜가 적혀 있는지",
          "환불 관련 불만이 반복되는지"
        ]
      },
      {
        tier: 4, kind: "para", h: "일정이 짧다면 반나절 투어를",
        v: v(
          "하루 전체를 투어에 쓰기 부담스럽다면 반나절 상품이 잘 맞아요.\n오전 투어 후 점심을 먹고 자유 일정을 넣으면 하루를 알차게 쓸 수 있어요.",
          "일정이 짧다면 오전 반나절 투어 후 자유 일정을 배치하는 것이 효율적입니다.",
          "아쉬운 점은 반나절 투어도 이동 시간이 길면 체감 시간이 짧다는 거예요.\n이동 동선과 총 소요 시간을 확인하고 고르세요."
        )
      },
      {
        tier: 4, kind: "list", h: "현장에서 꼭 지킬 것",
        items: [
          "집결 시간 10분 전 도착",
          "가이드 안내 없이 이탈하지 않기",
          "소지품 관리(가방은 앞으로)",
          "쓰레기 되가져오기"
        ]
      }
    ],

    flight: [
      {
        tier: 2, kind: "para", h: "수하물 포함 여부가 가격을 가릅니다",
        v: v(
          "같은 노선이라도 수하물 포함 여부에 따라 총액이 달라져요.\n가격만 비교하지 말고 위탁 수하물 1개가 포함인지 꼭 확인하세요.",
          "동일 노선에서도 위탁 수하물 포함 여부에 따라 총액이 달라집니다.\n가격 비교 시 수하물 포함 여부를 함께 확인해야 합니다.",
          "아쉬운 점은 최저가 항공권 대부분이 기내 수하물만 포함한다는 거예요.\n짐이 많다면 위탁 수하물 포함 운임이 결과적으론 더 저렴할 수 있어요."
        )
      },
      {
        tier: 2, kind: "list", h: "검색할 때 꼭 눌러 봐야 할 필터",
        items: [
          "왕복·편도 설정",
          "직항만 보기",
          "수하물 포함",
          "가능한 날짜 전체 보기(날짜별 최저가)",
          "결제 통화 원화로 보기"
        ]
      },
      {
        tier: 2, kind: "para", h: "예약 시점은 언제가 좋을까요?",
        v: v(
          "국제선은 출국 6~8주 전, 국내선은 3~6주 전이 대체로 무난해요.\n너무 일찍 예약하면 좌석은 넉넉하지만 가격이 더 내려가는 경우도 있어요.",
          "국제선은 6~8주 전, 국내선은 3~6주 전 예약이 일반적입니다.\n시즌·노선에 따라 차이가 있으니 가격 추이를 함께 보시기 바랍니다.",
          "아쉬운 점은 '일찍 예약할수록 무조건 싸다'가 아니라는 거예요.\n가격 추이를 두세 번 확인한 뒤 적당한 시점에 예약하는 게 낫습니다."
        )
      },
      {
        tier: 2, kind: "list", h: "좌석·기내 서비스 비교",
        items: [
          "좌석 간격·레그룸",
          "기내식 포함 여부",
          "기내 와이파이·엔터테인먼트",
          "충전 포트 유무"
        ]
      },
      {
        tier: 3, kind: "para", h: "새벽 도착·야간 출발이라면",
        v: v(
          "새벽에 도착하면 공항에서 시내로 가는 첫차 시간을 먼저 확인해요.\n야간 도착이면 택시 요금이나 공항 대기 비용까지 계산해 비교하는 게 안전해요.",
          "새벽 도착 시 공항철도·버스 첫차 시간을 확인해야 합니다.\n심야 도착이면 택시비와 공항 대기 비용을 함께 계산하시기 바랍니다.",
          "아쉬운 점은 새벽 도착 항공권이 저렴해도 이동 비용이 더 나올 수 있다는 거예요.\n첫차 시간과 택시비를 합쳐 보고 결정하세요."
        )
      },
      {
        tier: 3, kind: "list", h: "환승 공항에서 확인할 것",
        items: [
          "최소 환승 시간 준수",
          "수하물 직행 여부",
          "환승 터미널 간 이동 방법",
          "환승 대기 중 사용할 수 있는 라운지"
        ]
      },
      {
        tier: 3, kind: "para", h: "가족 동반이라면 좌석부터",
        v: v(
          "아이와 함께라면 좌석이 붙어 있는지, 유모차·아기 간식은 어디까지 들고 갈 수 있는지 확인하세요.\n항공사마다 유아 요금과 기내 서비스가 달라서 예약 전에 물어보는 게 정확해요.",
          "가족 동반 시 좌석 배치와 유아 요금, 기내 유모차 반입 규정을 확인해야 합니다.",
          "아쉬운 점은 좌석 지정이 유료여서 가족끼리 떨어질 수 있다는 거예요.\n온라인 체크인 시작 시간을 맞춰 좌석을 붙여 두세요."
        )
      },
      {
        tier: 3, kind: "list", h: "여행 준비물 체크",
        items: [
          "여권·비자 유효기간 확인",
          "여행자 보험 가입",
          "공항까지 가는 첫차·택시 예약",
          "eSIM·로밍 준비"
        ]
      },
      {
        tier: 4, kind: "para", h: "마일리지·제휴 카드 고려하기",
        v: v(
          "자주 타는 항공사가 있다면 마일리지 적립 운임인지 확인해 보세요.\n제휴 카드를 쓰면 왕복 한 번으로 적립이 꽤 쌓이는 경우도 있어요.",
          "항공사 마일리지 적립 가능 운임인지와 제휴 카드 혜택을 확인하는 것이 좋습니다.",
          "아쉬운 점은 아주 저렴한 운임은 마일리지 적립이 안 되는 경우가 많다는 거예요.\n적립이 안 되면 굳이 비싼 운임을 고를 필요가 없어요."
        )
      },
      {
        tier: 4, kind: "list", h: "항공권 가격이 오를 때 대처",
        items: [
          "출발일 앞뒤 하루 더 검색",
          "다른 공항(김포·청주 등) 비교",
          "경유 노선 비교",
          "항공사 앱·뉴스레터 특가 확인"
        ]
      },
      {
        tier: 4, kind: "para", h: "도착 공항에서 시내까지",
        v: v(
          "도착 공항이 두 개라면 시내까지 걸리는 시간을 꼭 비교하세요.\n가까운 공항이 오히려 교통이 불편한 경우도 있어요.",
          "도착 공항의 시내 이동 시간과 교통편을 비교하는 것이 좋습니다.",
          "아쉬운 점은 공항 이름만 보고 고르면 이동이 번거로울 수 있다는 거예요.\n시내 이동 수단과 소요 시간을 함께 보세요."
        )
      },
      {
        tier: 4, kind: "list", h: "예약 실수 방지",
        items: [
          "출국·입국 도시 순서 확인",
          "환승 시 공항 이동 시간 확인",
          "결제 후 예약 번호 저장",
          "환율·수수료 포함 최종 금액 확인"
        ]
      }
    ],

    general: [
      {
        tier: 2, kind: "para", h: "누구에게 도움이 되는 걸까요?",
        v: v(
          "이 내용은 처음 알아보는 분께 정말 도움이 돼요.\n이미 경험이 있다면 후기나 비교 기준 위주로 읽어 보세요.",
          "이 글은 처음 알아보는 분을 위한 기본 정리입니다.\n경험이 있는 분은 비교 기준 항목을 중심으로 참고하시면 좋습니다.",
          "아쉬운 점은 이 글이 모든 상황을 다 설명하진 않는다는 거예요.\n내 상황과 다른 부분이 있으면 공식 안내를 꼭 확인하세요."
        )
      },
      {
        tier: 2, kind: "list", h: "이런 분께 추천해요",
        items: [
          "처음 알아보는 분",
          "비교 기준이 필요한 분",
          "기한·조건을 놓치기 쉬운 분",
          "준비물을 빠짐없이 챙기고 싶은 분"
        ]
      },
      {
        tier: 2, kind: "para", h: "미리 알았으면 좋았을 것",
        v: v(
          "가장 아쉬운 건 마감 직전에 알게 되는 경우예요.\n일정표를 미리 보고 준비물과 기한을 캘린더에 넣어 두면 여유롭게 처리할 수 있어요.",
          "기한 직전에 서두르지 않으려면 일정표를 캘린더에 미리 등록해 두는 것이 좋습니다.",
          "아쉬운 점은 기한이 생각보다 짧아 준비가 촉박하다는 거예요.\n캘린더에 마감일을 먼저 적어 두는 것만으로도 실수가 크게 줄어요."
        )
      },
      {
        tier: 2, kind: "list", h: "기본 준비물",
        items: [
          "신분증·등본 등 신청 서류",
          "결제 수단(카드·현금)",
          "모바일 기기 충전 상태 확인",
          "문의처 연락처 저장"
        ]
      },
      {
        tier: 3, kind: "para", h: "비용은 이렇게 생각하면 돼요",
        v: v(
          "비용은 한 번에 얼마가 아니라 '얼마 동안 쓰느냐'로 보는 게 좋아요.\n오래 쓸수록 관리가 편한 쪽이 결국 저렴하게 느껴져요.",
          "비용은 총액과 기간을 함께 비교해야 합니다.\n장기 이용 시 관리 편의성도 비용과 함께 고려할 항목입니다.",
          "아쉬운 점은 초기 비용만 보고 고르면 유지 비용이 더 나올 수 있다는 거예요.\n1년 기준 총비용을 계산해 보면 선택이 쉬워져요."
        )
      },
      {
        tier: 3, kind: "list", h: "온라인에서 확인할 것",
        items: [
          "공식 홈페이지 공지",
          "최근 업데이트 날짜",
          "자주 묻는 질문",
          "고객센터 운영 시간"
        ]
      },
      {
        tier: 3, kind: "para", h: "실수 줄이는 체크 방법",
        v: v(
          "중요한 내용은 캡처해 두고, 결정 전에 한 번 더 읽어 보세요.\n이 글의 '주의할 점'만 따로 저장해 두면 나중에 5분이면 다시 확인할 수 있어요.",
          "중요한 내용은 캡처·저장해 두고 결정 전에 재확인하는 습관이 좋습니다.",
          "아쉬운 점은 같은 실수를 반복하기 쉽다는 거예요.\n체크리스트를 하나 만들어 두고 매번 그대로 확인하는 게 가장 확실해요."
        )
      },
      {
        tier: 3, kind: "list", h: "흔히 하는 실수",
        items: [
          "마감일을 그날로 착각",
          "필요 서류를 하나씩 빠뜨림",
          "비용만 비교하고 조건을 안 봄",
          "환불 규정을 안 읽음"
        ]
      },
      {
        tier: 4, kind: "para", h: "이 글을 읽은 뒤 해야 할 일",
        v: v(
          "지금 바로 할 일은 세 가지예요. 기준 정하기, 공식 안내 확인, 준비물 챙기기.\n이 순서만 지키면 대부분의 문제는 미리 막을 수 있어요.",
          "읽은 뒤에는 기준 설정 → 공식 안내 확인 → 준비물 점검 순으로 진행하시기 바랍니다.",
          "아쉬운 점은 읽고 나서 바로 행동하지 않으면 잊어버린다는 거예요.\n지금 첫 번째 단계 하나만 먼저 해 두세요."
        )
      },
      {
        tier: 4, kind: "list", h: "나중에 꼭 다시 볼 것",
        items: [
          "기한·마감일",
          "비용·결제 조건",
          "준비물 목록",
          "문의처"
        ]
      },
      {
        tier: 4, kind: "para", h: "다른 글과 비교해 보세요",
        v: v(
          "정보가 여러 곳에 흩어져 있다면 기준을 하나로 통일해서 비교해 보세요.\n같은 기준으로 보면 답이 훨씬 빨리 보여요.",
          "여러 자료를 비교할 때는 같은 기준으로 정리해 비교하는 것이 효율적입니다.",
          "아쉬운 점은 글마다 말하는 기준이 달라서 헷갈린다는 거예요.\n날짜와 조건을 나란히 적어 보면 어떤 자료가 더 믿을 만한지 보여요."
        )
      },
      {
        tier: 4, kind: "list", h: "확정 전에 이것만은",
        items: [
          "공식 사이트에서 최신 공지 확인",
          "전화·채팅 문의처 저장",
          "최종 조건 화면 캡처",
          "취소·변경 기한 메모"
        ]
      }
    ]
  };

  function fillKw(tpl, kw) {
    return String(tpl).replace(/\{kw\}/g, kw);
  }
  function toneOf(variant, tone) {
    if (typeof variant === "string") return variant;
    return variant[tone] || variant.friendly;
  }

  function buildDemoTitles(kw, type, subKeywords) {
    const sub = subKeywords[0] || "";
    const t = {
      stay: [
        `${kw} 예약 전 꼭 보세요 | 위치·가격·객실 총정리`,
        `${kw} 솔직 후기 — 묵어 보면 느껴지는 장단점`,
        sub ? `${kw} vs ${sub}, 어디가 나을까? 비교 정리` : `${kw} vs 다른 숙소, 어디가 나을까? 비교 정리`
      ],
      tour: [
        `${kw} 일정·포함사항 한눈에 정리 | 예약 전 체크`,
        `${kw} 다녀온 뒤 정리한 솔직 후기와 주의사항`,
        sub ? `${kw} vs ${sub}, 무엇이 나에게 맞을까?` : `${kw}, 이 상품이 맞는 사람과 안 맞는 사람`
      ],
      flight: [
        `${kw} 최저가 확인법 | 수하물·총액 비교 팁`,
        `${kw} 예약 전 꼭 봐야 할 5가지 (표시 가격의 함정)`,
        sub ? `${kw} vs ${sub}, 총액 기준으로 비교해 봤어요` : `${kw}, 직항 vs 경유 총액 비교 정리`
      ],
      general: [
        `${kw} 핵심 요약 | 처음이라면 이것만 보세요`,
        `${kw} 정리 — 헷갈리기 쉬운 부분과 주의사항`,
        sub ? `${kw}와 ${sub} 함께 정리한 기본 가이드` : `${kw} 초보 가이드 — 순서대로 따라 하기`
      ]
    }[type];
    return t.map((s) => s.trim());
  }

  function tierLimitForLength(L) {
    if (L <= 1200) return 2;
    if (L <= 1800) return 3;
    return 4;
  }

  function sectionToBlocks(sec, kw, tone, headed) {
    const out = [];
    if (headed !== false) out.push({ type: "heading", text: sec.h });
    if (sec.kind === "para") out.push({ type: "paragraph", text: fillKw(toneOf(sec.v, tone), kw) });
    else if (sec.kind === "list") out.push({ type: "list", items: sec.items.slice() });
    return out;
  }

  function buildDemoDraft(input) {
    const type = input.type;
    const tone = input.tone;
    const kw = input.mainKeyword || "예시 키워드";
    const C = DEMO[type];
    const src = parseSource(input.source);
    const blocks = [];
    const pushPara = (text) => { if (text) blocks.push({ type: "paragraph", text }); };

    if (input.disclosureOn) blocks.push({ type: "disclosure", text: input.disclosureText || DEFAULT_DISCLOSURE });

    pushPara(fillKw(toneOf(C.intro, tone), kw));

    // 표: 원본 자료의 '항목: 내용' 줄 우선, 부족하면 기본 행으로 보충
    let rows = [];
    if (src.rows.length >= 3) {
      rows = src.rows.slice(0, 5);
    } else {
      const used = new Set(src.rows.map((r) => r[0]));
      rows = [...src.rows, ...C.tableDefault.filter((r) => !used.has(r[0]))].slice(0, 5);
    }
    blocks.push({ type: "heading", text: C.tableHeading });
    blocks.push({ type: "table", headers: C.tableHead.slice(), rows });

    // 자료에서 챙긴 메모 (가격·불릿)
    const memoItems = [...src.prices, ...src.bullets].filter((x, i, arr) => arr.indexOf(x) === i).slice(0, 5);
    if (memoItems.length) {
      blocks.push({ type: "heading", text: "원본 자료에서 챙긴 메모" });
      blocks.push({ type: "list", items: memoItems });
    }

    // 목표 글자수에 맞춰 섹션 선택: 기본 섹션은 소제목과 함께, 확장 풀(DEMO_EXTRA)은 소제목 없이 분량만 채움
    const ordered = [
      ...C.sections.map((s) => ({ ...s, _extra: false })),
      ...(DEMO_EXTRA[type] || []).map((s) => ({ ...s, _extra: true }))
    ]
      .map((s, i) => ({ s, i }))
      .sort((a, b) => a.s.tier - b.s.tier || a.i - b.i)
      .map((x) => x.s);
    const limit = tierLimitForLength(input.length);
    const chosen = [];
    const rest = [];
    ordered.forEach((sec) => (sec.tier <= limit ? chosen : rest).push(sec));
    // 분량 보충은 소제목 없는 확장 풀(DEMO_EXTRA)부터 먼저 꺼내 쓴다
    rest.sort((a, b) => Number(!a._extra) - Number(!b._extra));

    const tail = [];
    if (input.links.length) {
      tail.push({ type: "heading", text: "참고 링크" });
      tail.push({ type: "list", items: input.links.slice(0, 5).map((u) => u) });
    }
    tail.push({ type: "paragraph", text: fillKw(toneOf(C.closing, tone), kw) });

    const currentNoSpace = () => {
      let b = blocks.slice();
      chosen.forEach((sec) => { b = b.concat(sectionToBlocks(sec, kw, tone, !sec._extra)); });
      b = b.concat(tail);
      return blocksToText(b).replace(/\s/g, "").length;
    };
    const goal = input.length * 0.95;
    while (currentNoSpace() < goal && rest.length) chosen.push(rest.shift());

    chosen.forEach((sec) => sectionToBlocks(sec, kw, tone, !sec._extra).forEach((b) => blocks.push(b)));
    tail.forEach((b) => blocks.push(b));

    return normalizeDraft({
      titles: buildDemoTitles(kw, type, input.subKeywords),
      categoryHint: TYPES[type].categoryHint,
      blocks,
      hashtags: buildHashtags(kw, input.subKeywords, type)
    }, input);
  }

  function buildHashtags(kw, subs, type) {
    const tags = [];
    const seen = new Set();
    const push = (s) => {
      const t = String(s || "").replace(/^#+/, "").replace(/[\s#]+/g, "").trim();
      if (t.length < 2 || seen.has(t.toLowerCase())) return;
      seen.add(t.toLowerCase());
      tags.push("#" + t);
    };
    push(kw);
    (subs || []).slice(0, 3).forEach(push);
    push(kw + "추천");
    push(kw + "후기");
    (DEMO[type].hashPool || []).forEach(push);
    return tags.slice(0, 10);
  }

  // ────────────────────────────────────────────────────────────
  // 9. 초안 정규화 (AI 응답 · 외부 JSON · 데모 공통)
  // ────────────────────────────────────────────────────────────
  function normalizeBlock(b) {
    if (!b || typeof b !== "object") return null;
    let type = str(b.type).toLowerCase();
    if (type === "subheading" || type === "h2" || type === "h3" || type === "title") type = "heading";
    if (type === "text" || type === "p" || type === "body") type = "paragraph";
    if (type === "bullets" || type === "ul" || type === "ol") type = "list";
    if (type === "blockquote" || type === "citation") type = "quote";
    if (type === "table2" || type === "compare") type = "table";
    if (!BLOCK_TYPES.includes(type)) return null;

    if (type === "heading" || type === "paragraph" || type === "quote" || type === "disclosure") {
      const text = str(b.text || b.content || b.value);
      if (!text) return null;
      return { type, text };
    }
    if (type === "list") {
      let items = b.items || b.list || b.bullets;
      if (typeof items === "string") items = items.split(/\r?\n/);
      if (!Array.isArray(items)) return null;
      items = items.map((x) => (typeof x === "string" ? x.trim() : str(x && (x.text || x.value)))).filter(Boolean);
      if (!items.length) return null;
      return { type, items: items.slice(0, 8) };
    }
    if (type === "table") {
      let headers = b.headers || b.columns || b.head;
      if (typeof headers === "string") headers = headers.split("|");
      if (!Array.isArray(headers) || headers.length === 0) headers = ["항목", "내용"];
      headers = headers.map(str).filter(Boolean).slice(0, 3);
      if (headers.length === 1) headers = [headers[0], "내용"];
      let rows = b.rows || b.data;
      if (!Array.isArray(rows)) return null;
      const cleanRows = rows
        .map((r) => (Array.isArray(r) ? r.map(str) : r && typeof r === "object" ? headers.map((h) => str(r[h] || r[h.toLowerCase()] || "")) : null))
        .filter((r) => Array.isArray(r) && r.some(Boolean))
        .map((r) => headers.map((_, i) => (r[i] == null ? "" : String(r[i]).trim())))
        .filter((r) => r[0] || r[1]);
      if (!cleanRows.length) return null;
      return { type, headers, rows: cleanRows.slice(0, 8) };
    }
    return null;
  }

  function normalizeHashtags(list, kw, type, subKeywords) {
    const out = [];
    const seen = new Set();
    const push = (s) => {
      const t = String(s == null ? "" : s).replace(/^#+/, "").replace(/[\s#]+/g, "").trim();
      if (t.length < 2 || seen.has(t.toLowerCase())) return;
      seen.add(t.toLowerCase());
      out.push("#" + t);
    };
    if (Array.isArray(list)) list.forEach(push);
    else if (typeof list === "string") list.split(/[\s,]+/).forEach(push);
    if (out.length < 10) buildHashtags(kw, subKeywords, type).forEach(push);
    return out.slice(0, 10);
  }

  function normalizeDraft(raw, input) {
    let o = raw;
    if (Array.isArray(o)) o = { blocks: o };
    if (typeof o === "string") o = tryParseLooseJson(o) || {};
    if (!o || typeof o !== "object") o = {};
    if (o.draft && typeof o.draft === "object") o = o.draft;

    const inp = input || { type: state.type, tone: state.tone, mainKeyword: "", subKeywords: [], disclosureOn: state.disclosureOn, disclosureText: state.disclosureText };
    const kw = inp.mainKeyword || "예시 키워드";

    // 제목
    let titles = o.titles || o.titleCandidates || (o.title ? [o.title] : []);
    if (!Array.isArray(titles)) titles = [titles];
    titles = titles.map(str).filter(Boolean);
    const fb = buildDemoTitles(kw, inp.type || "general", inp.subKeywords || []);
    fb.forEach((t) => { if (titles.length < 3 && !titles.includes(t)) titles.push(t); });
    titles = titles.slice(0, 3);
    if (!titles.length) titles = fb.slice(0, 3);

    // 블록
    let rawBlocks = o.blocks || o.body || o.content || [];
    if (typeof rawBlocks === "string") rawBlocks = rawBlocks.split(/\n{2,}/).map((t) => ({ type: "paragraph", text: t }));
    const blocks = (Array.isArray(rawBlocks) ? rawBlocks : []).map(normalizeBlock).filter(Boolean);

    // 공정위 문구 보정
    const disclosureText = inp.disclosureOn ? (inp.disclosureText || DEFAULT_DISCLOSURE) : "";
    let hasDisclosure = blocks.length && blocks[0].type === "disclosure";
    if (inp.disclosureOn) {
      const idx = blocks.findIndex((b) => b.type === "disclosure");
      if (idx === -1) blocks.unshift({ type: "disclosure", text: disclosureText });
      else blocks[idx].text = disclosureText;
    } else {
      for (let i = blocks.length - 1; i >= 0; i--) if (blocks[i].type === "disclosure") blocks.splice(i, 1);
    }

    return {
      titles,
      categoryHint: str(o.categoryHint || o.category || TYPES[inp.type || "general"].categoryHint) || TYPES[inp.type || "general"].categoryHint,
      blocks,
      hashtags: normalizeHashtags(o.hashtags || o.tags || o.hashTags, kw, inp.type || "general", inp.subKeywords || [])
    };
  }

  function tryParseLooseJson(text) {
    let s = String(text == null ? "" : text).trim();
    if (!s) return null;
    s = s.replace(/^```(?:json)?\s*/i, "").replace(/\s*```$/i, "").trim();
    try { return JSON.parse(s); } catch (e) {}
    const start = s.indexOf("{");
    const end = s.lastIndexOf("}");
    if (start !== -1 && end > start) {
      let inner = s.slice(start, end + 1);
      try { return JSON.parse(inner); } catch (e) {}
      // 흔한 문제: 후행 쉼표
      inner = inner.replace(/,\s*([}\]])/g, "$1");
      try { return JSON.parse(inner); } catch (e) {}
    }
    return null;
  }

  // ────────────────────────────────────────────────────────────
  // 10. 텍스트 · HTML · 통계
  // ────────────────────────────────────────────────────────────
  function blockToText(b) {
    switch (b.type) {
      case "heading":
      case "paragraph":
      case "quote":
      case "disclosure":
        return b.text;
      case "list":
        return b.items.map((i) => "• " + i).join("\n");
      case "table":
        return [b.headers.join(" | "), ...b.rows.map((r) => r.join(" | "))].join("\n");
      default:
        return "";
    }
  }
  function blocksToText(blocks) {
    return blocks.map(blockToText).filter(Boolean).join("\n\n");
  }
  function blockToHtml(b) {
    switch (b.type) {
      case "disclosure": return `<p><em>${esc(b.text)}</em></p>`;
      case "heading": return `<h2>${esc(b.text)}</h2>`;
      case "quote": return `<blockquote><p>${esc(b.text)}</p></blockquote>`;
      case "paragraph": return `<p>${esc(b.text).replace(/\n/g, "<br>")}</p>`;
      case "list": return `<ul>${b.items.map((i) => `<li>${esc(i)}</li>`).join("")}</ul>`;
      case "table":
        return `<table><thead><tr>${b.headers.map((h) => `<th>${esc(h)}</th>`).join("")}</tr></thead><tbody>${b.rows
          .map((r) => `<tr>${b.headers.map((_, i) => `<td>${esc(r[i] || "")}</td>`).join("")}</tr>`)
          .join("")}</tbody></table>`;
      default: return "";
    }
  }
  function blocksToHtml(blocks) { return blocks.map(blockToHtml).filter(Boolean).join("\n"); }

  function computeStats(draft) {
    const flat = blocksToText(draft.blocks).replace(/\n+/g, " ").replace(/\s{2,}/g, " ").trim();
    const withSpace = flat.length;
    const without = flat.replace(/\s/g, "").length;
    const heads = draft.blocks.filter((b) => b.type === "heading").length;
    const tables = draft.blocks.filter((b) => b.type === "table").length;
    const readMin = Math.max(1, Math.ceil(without / READING_PER_MIN));
    return { withSpace, without, heads, tables, readMin };
  }

  // ────────────────────────────────────────────────────────────
  // 11. 미리보기 렌더 (안전한 DOM 생성)
  // ────────────────────────────────────────────────────────────
  function node(tag, cls, text) {
    const n = document.createElement(tag);
    if (cls) n.className = cls;
    if (text != null) n.textContent = text;
    return n;
  }

  function renderPreview(draft) {
    el.preview.innerHTML = "";
    draft.blocks.forEach((b) => {
      if (b.type === "disclosure") el.preview.appendChild(node("p", "pv-disclosure", b.text));
      else if (b.type === "heading") el.preview.appendChild(node("h3", "pv-h", b.text));
      else if (b.type === "quote") { const q = node("blockquote", "pv-quote", b.text); el.preview.appendChild(q); }
      else if (b.type === "paragraph") el.preview.appendChild(node("p", "pv-p", b.text));
      else if (b.type === "list") {
        const ul = node("ul", "pv-list");
        b.items.forEach((i) => ul.appendChild(node("li", null, i)));
        el.preview.appendChild(ul);
      } else if (b.type === "table") {
        const wrap = node("div", "pv-table-wrap");
        const table = node("table", "pv-table");
        const thead = document.createElement("thead");
        const htr = document.createElement("tr");
        b.headers.forEach((h) => htr.appendChild(node("th", null, h)));
        thead.appendChild(htr);
        const tbody = document.createElement("tbody");
        b.rows.forEach((r) => {
          const tr = document.createElement("tr");
          b.headers.forEach((_, i) => tr.appendChild(node("td", null, r[i] || "")));
          tbody.appendChild(tr);
        });
        table.appendChild(thead); table.appendChild(tbody); wrap.appendChild(table);
        el.preview.appendChild(wrap);
      }
    });
  }

  function renderTitleList(draft) {
    el.titleList.innerHTML = "";
    draft.titles.forEach((t, i) => {
      const li = document.createElement("li");
      const btn = node("button", "title-item");
      btn.type = "button";
      btn.dataset.idx = String(i);
      if (i === state.selectedTitle) btn.classList.add("is-picked");
      btn.appendChild(node("span", "num", String(i + 1)));
      btn.appendChild(node("span", "t-text", t));
      btn.appendChild(node("span", "t-act", i === state.selectedTitle ? "대표 제목 ✓" : "복사"));
      btn.addEventListener("click", () => onPickTitle(i));
      li.appendChild(btn);
      el.titleList.appendChild(li);
    });
  }

  function renderHashtags(draft) {
    el.hashtags.innerHTML = "";
    draft.hashtags.forEach((h) => {
      const chip = node("button", "tag-chip", h);
      chip.type = "button";
      chip.title = "이 해시태그만 복사";
      chip.addEventListener("click", () => copyAndToast(h, `${h} 복사됨 ✓`));
      el.hashtags.appendChild(chip);
    });
    el.hashtagCount.textContent = `${draft.hashtags.length}개`;
  }

  function renderDraft(draft, opts) {
    opts = opts || {};
    state.draft = draft;
    state.selectedTitle = Math.min(Math.max(0, opts.selectedTitle || 0), Math.max(0, draft.titles.length - 1));
    state.sourceKind = opts.kind || "ai";
    state.sourceLabel = opts.label || "";
    state.draftMeta = { createdAt: opts.createdAt || new Date().toISOString() };

    const stats = computeStats(draft);
    el.statWith.textContent = nfmt(stats.withSpace) + "자";
    el.statWithout.textContent = nfmt(stats.without) + "자";
    el.statHeads.textContent = stats.heads + "개";
    el.statRead.textContent = `약 ${stats.readMin}분`;

    renderTitleList(draft);
    renderPreview(draft);
    renderHashtags(draft);
    el.jsonPreview.textContent = JSON.stringify(buildExportJson(), null, 2);

    el.emptyState.hidden = true;
    el.resultBody.hidden = false;

    el.resultState.classList.remove("is-demo", "is-ai");
    if (state.sourceKind === "demo") {
      el.resultState.textContent = "데모 샘플";
      el.resultState.classList.add("is-demo");
    } else if (state.sourceKind === "import") {
      el.resultState.textContent = "외부 JSON 불러옴";
    } else {
      el.resultState.textContent = `${PROVIDERS[state.provider].short} ${opts.model ? "· " + opts.model : ""}`.trim();
      el.resultState.classList.add("is-ai");
    }
    document.body.dataset.hasDraft = "true";
  }

  // ────────────────────────────────────────────────────────────
  // 12. 내보내기
  // ────────────────────────────────────────────────────────────
  function currentTitle() {
    if (!state.draft) return "";
    return state.draft.titles[state.selectedTitle] || state.draft.titles[0] || "";
  }

  function buildFullCopyText() {
    const d = state.draft;
    const body = blocksToText(d.blocks);
    return [currentTitle(), body, d.hashtags.join(" ")].filter(Boolean).join("\n\n");
  }

  function buildExportJson() {
    const d = state.draft;
    const inp = collectInput();
    const kind = state.sourceKind;
    return {
      schema: SCHEMA_ID,
      title: currentTitle(),
      titles: d.titles.slice(),
      categoryHint: d.categoryHint,
      disclosure: inp.disclosureOn ? inp.disclosureText || DEFAULT_DISCLOSURE : null,
      blocks: d.blocks.map((b) => JSON.parse(JSON.stringify(b))),
      hashtags: d.hashtags.slice(),
      meta: {
        generator: "blog-draft-studio",
        engine: kind === "demo" ? "demo-sample" : kind === "import" ? "external-json" : state.provider,
        keyword: inp.mainKeyword,
        subKeywords: inp.subKeywords.slice(),
        type: inp.type,
        typeLabel: TYPES[inp.type].label,
        tone: inp.tone,
        targetLength: inp.length,
        links: inp.links.slice(),
        sourceChars: inp.source.length,
        createdAt: (state.draftMeta && state.draftMeta.createdAt) || new Date().toISOString()
      }
    };
  }

  function slugOf(text) {
    return String(text || "draft").trim().replace(/[^\w가-힣]+/g, "-").replace(/^-+|-+$/g, "").slice(0, 30) || "draft";
  }

  function downloadJsonFile(obj, filename) {
    const blob = new Blob([JSON.stringify(obj, null, 2)], { type: "application/json;charset=utf-8" });
    const url = URL.createObjectURL(blob);
    const a = document.createElement("a");
    a.href = url;
    a.download = filename;
    a.style.display = "none";
    document.body.appendChild(a);
    a.click();
    a.remove();
    setTimeout(() => URL.revokeObjectURL(url), 5000);
  }

  // 🐦 네이버 버드(Bird)용 요청문 — 발행하지 말고 '임시저장'까지만
  function buildBirdPrompt() {
    const d = state.draft;
    const inp = collectInput();
    const title = currentTitle();
    const lines = [];
    lines.push("🐦 네이버 버드(Bird)에게 — 네이버 블로그 임시저장 요청");
    lines.push("");
    lines.push("네이버 블로그에 아래 원고를 발행하지 말고 '임시저장'까지만 해 줘.");
    lines.push("- 제목은 아래 '대표 제목'을 그대로 써 줘.");
    lines.push("- 소제목은 '라인&따옴표' 인용구 스타일로 넣어 줘.");
    lines.push("- 표는 2열 표로 만들고, 양쪽 칸(왼쪽 항목 칸 · 오른쪽 내용 칸)을 모두 채워서 넣어 줘.");
    lines.push("- 가격뿐 아니라 보험·문의처·취소/환불·기한 같은 중요 조건 문장은 '연노랑 형광펜 + 굵은 글씨'를 동시에 적용해 줘.");
    lines.push("- 문단은 짧은 가운데 정렬 문단으로 넣고, 문단 사이에는 빈 줄을 넣어 줄간격을 넉넉히 띄워 줘.");
    if (inp.disclosureOn) lines.push("- 공정위 문구는 본문 맨 위에 그대로 넣어 줘.");
    lines.push("- 해시태그는 본문 맨 아래에 그대로 붙여 줘.");
    lines.push("- 원고에 없는 사실·가격·후기를 새로 지어내지 말고, 내용을 임의로 줄이지도 마.");
    lines.push("- 다 되면 저장만 하고 '발행' 버튼은 누르지 마.");
    lines.push("");
    lines.push("■ 대표 제목");
    lines.push(title);
    lines.push("");
    if (d.titles.length > 1) {
      lines.push("■ 제목 후보");
      d.titles.forEach((t, i) => lines.push(`${i + 1}. ${t}`));
      lines.push("");
    }
    lines.push("■ 키워드");
    lines.push(`- 핵심: ${inp.mainKeyword || "-"}`);
    lines.push(`- 보조: ${inp.subKeywords.length ? inp.subKeywords.join(", ") : "-"}`);
    lines.push("");
    lines.push("■ 본문");
    lines.push("(아래 [소제목]은 '라인&따옴표' 인용구로, [표]는 2열 표로, [문단]은 짧은 가운데 정렬 문단으로 넣어 줘. 연노랑 형광펜+굵게 강조할 문장은 가격 숫자, 보험·문의처·취소/환불·기한 같은 중요 조건 문장이야.)");
    d.blocks.forEach((b) => {
      if (b.type === "disclosure") { lines.push(`[공정위 문구] ${b.text}`); lines.push(""); }
      else if (b.type === "heading") { lines.push(`[소제목 · 라인&따옴표 인용구] ${b.text}`); lines.push(""); }
      else if (b.type === "quote") { lines.push(`[인용구] ${b.text}`); lines.push(""); }
      else if (b.type === "paragraph") { lines.push("[문단]"); lines.push(b.text); lines.push(""); }
      else if (b.type === "list") {
        lines.push("[리스트]");
        b.items.forEach((i) => lines.push(`- ${i}`));
        lines.push("");
      } else if (b.type === "table") {
        lines.push(`[표 · 2열 표 | ${b.headers.join(" | ")} | 양쪽 칸 모두 입력]`);
        b.rows.forEach((r) => lines.push(b.headers.map((_, i) => r[i] || "").join(" | ")));
        lines.push("");
      }
    });
    lines.push("■ 해시태그 (10개)");
    lines.push(d.hashtags.join(" "));
    lines.push("");
    const src = inp.source;
    if (src) {
      const capped = src.length > 1500 ? src.slice(0, 1500) + "\n… (원본 메모가 길어 여기까지만)" : src;
      lines.push("■ 참고 메모 (원본 자료 — 사실 확인용)");
      lines.push(capped);
      lines.push("");
    }
    if (inp.links.length) {
      lines.push("■ 참고 링크 (본문에는 넣지 말고 참고만)");
      inp.links.forEach((u) => lines.push(u));
      lines.push("");
    }
    return lines.join("\n").trim() + "\n";
  }

  // ────────────────────────────────────────────────────────────
  // 13. 클립보드 · 토스트
  // ────────────────────────────────────────────────────────────
  let toastTimer = null;
  function toast(msg, isError, duration) {
    el.toast.textContent = msg;
    el.toast.classList.toggle("is-error", !!isError);
    el.toast.classList.add("show");
    if (toastTimer) clearTimeout(toastTimer);
    toastTimer = setTimeout(() => el.toast.classList.remove("show"), duration || 2400);
  }

  async function copyText(text) {
    window.__lastCopy = text;
    try {
      if (navigator.clipboard && window.isSecureContext) {
        await navigator.clipboard.writeText(text);
        return true;
      }
    } catch (e) { /* fallthrough */ }
    try {
      const ta = document.createElement("textarea");
      ta.value = text;
      ta.setAttribute("readonly", "");
      ta.style.position = "fixed";
      ta.style.top = "-1000px";
      ta.style.opacity = "0";
      document.body.appendChild(ta);
      ta.focus();
      ta.select();
      const ok = document.execCommand("copy");
      ta.remove();
      return ok;
    } catch (e) { return false; }
  }

  async function copyHtml(html) {
    window.__lastCopy = html;
    try {
      if (navigator.clipboard && window.ClipboardItem && window.isSecureContext) {
        const item = new ClipboardItem({
          "text/html": new Blob([html], { type: "text/html" }),
          "text/plain": new Blob([html.replace(/<[^>]+>/g, "")], { type: "text/plain" })
        });
        await navigator.clipboard.write([item]);
        return true;
      }
    } catch (e) { /* fallthrough */ }
    return copyText(html);
  }

  async function copyAndToast(text, okMsg) {
    const ok = await copyText(text);
    if (ok) toast(okMsg);
    else toast("복사에 실패했어요. 길게 눌러 직접 복사해 주세요.", true);
    return ok;
  }

  // ────────────────────────────────────────────────────────────
  // 13-B. 크롬 확장 '블로그 초안 스튜디오 브리지' 수신
  //   · 확장 background.js 가 스튜디오 탭에 주입되어
  //     window.postMessage({ source:"blog-draft-bridge", payload }) 를 최대 5회 보냄
  //   · 받으면 글 유형·키워드·링크·원본 자료를 자동으로 채우고,
  //     "blog-draft-studio-ack" 를 회신해 확장의 재전송을 멈추게 함
  // ────────────────────────────────────────────────────────────
  const BRIDGE_SOURCE = "blog-draft-bridge";
  const BRIDGE_ACK = "blog-draft-studio-ack";
  const BRIDGE_TOAST = "페이지 자료를 자동으로 불러왔어요! 확인 후 초안을 생성해 보세요.";
  const BRIDGE_SITE_NAMES = [
    "아고다", "agoda", "부킹닷컴", "booking.com", "booking", "여기어때", "야놀자", "마이리얼트립", "myrealtrip",
    "스카이스캐너", "skyscanner", "호텔스닷컴", "hotels.com", "익스피디아", "expedia", "trip.com", "트립닷컴",
    "클룩", "klook", "겟유어가이드", "getyourguide", "kkday", "네이버", "naver", "다음", "daum", "쿠팡", "coupang",
    "에어비앤비", "airbnb", "인터파크투어", "인터파크", "티몬", "위메프", "하나투어", "모두투어", "노랑풍선",
    "호텔스컴바인", "트리바고", "trivago", "키자니아"
  ];
  let lastBridgeId = "";
  let bridgeFlashTimer = null;

  function bridgeStr(v, max) {
    const s = str(v);
    return max && s.length > max ? s.slice(0, max) : s;
  }

  function isBridgeSiteName(raw) {
    const t = String(raw || "").toLowerCase().replace(/\s+/g, " ")
      .replace(/(공식\s*홈페이지|공식\s*사이트|공식|예약\s*바로가기|예약|앱|어플)$/g, "")
      .trim();
    if (!t) return false;
    const names = BRIDGE_SITE_NAMES.map((n) => n.toLowerCase());
    const all = names.concat(names.map((n) => n + ".com"));
    for (const n of all) { if (t === n) return true; }
    let rest = t;
    for (const n of all) rest = rest.split(n).join(" ");
    rest = rest.replace(/[\s·.\-_|/]/g, "");
    return rest.length === 0;
  }

  // 페이지 제목에서 핵심 키워드 후보를 깔끔하게 정제
  function cleanKeywordFromTitle(title) {
    let s = String(title == null ? "" : title).replace(/\s+/g, " ").trim();
    if (!s) return "";
    // 1) "제목 | 사이트명", "제목 - 사이트명" 같은 꼬리·머리 분리
    const parts = s.split(/\s*(?:[|｜]|::|›|»|→|\s[-–—]\s)\s*/).map((p) => p.trim()).filter(Boolean);
    if (parts.length > 1) {
      const named = parts.filter((p) => !isBridgeSiteName(p));
      const pool = named.length ? named : parts;
      s = pool.slice().sort((a, b) => b.length - a.length)[0] || s;
    }
    // 2) "아고다: 오사카 호텔" 처럼 앞에 붙은 사이트명 제거
    const prefix = s.match(/^([^\s:：]{1,16})\s*[:：]\s*(.+)$/);
    if (prefix && isBridgeSiteName(prefix[1])) s = prefix[2];
    // 3) 괄호·기호·이모지 정리
    s = s.replace(/[\[\]【】()（）<>《》「」『』]/g, " ");
    s = s.replace(/[^\p{L}\p{N}\s%+]/gu, " ");
    // 4) 끝에 붙은 홍보성 단어 제거
    const tail = /(?:\s*(?:공식\s*홈페이지|공식\s*사이트|공식|예약\s*바로가기|예약|최저가\s*보장|최저가|할인\s*특가|특가|할인|추천|후기|리뷰|베스트|순위|모음|총정리|정리))+$/;
    let prev;
    do { prev = s; s = s.replace(tail, "").trim(); } while (s !== prev);
    s = s.replace(/\s+/g, " ").trim();
    if (s.length > 40) {
      const cut = s.slice(0, 40);
      const sp = cut.lastIndexOf(" ");
      s = (sp > 15 ? cut.slice(0, sp) : cut).trim();
    }
    return s;
  }

  function formatBridgeSource(payload) {
    const lines = [];
    lines.push("[페이지에서 자동으로 불러온 자료]");
    const title = bridgeStr(payload.title, 300);
    if (title) lines.push("제목: " + title);
    const url = bridgeStr(payload.url, 2000);
    if (url) lines.push("URL: " + url);
    const desc = bridgeStr(payload.metaDescription, 600);
    if (desc) lines.push("요약: " + desc);
    const hints = Array.isArray(payload.hints)
      ? payload.hints.slice(0, 24).map((h) => bridgeStr(h, 200)).filter(Boolean)
      : [];
    if (hints.length) {
      lines.push("");
      lines.push("[가격·날짜·위치 힌트]");
      hints.forEach((h) => lines.push("- " + h));
    }
    const body = bridgeStr(payload.bodyText, 8000);
    if (body) {
      lines.push("");
      lines.push("[본문 정리]");
      lines.push(body);
    }
    const imgCount = Number(payload.imageCount) || 0;
    if (imgCount > 0) lines.push("", "(참고: 페이지 이미지 " + imgCount + "장 — 이미지는 복사하지 않았어요)");
    if (lines.length <= 1) return "";
    return lines.join("\n");
  }

  function showBridgePill(mode) {
    if (!el.bridgePill) return;
    el.bridgePill.hidden = false;
    el.bridgePill.classList.toggle("is-done", mode === "done");
    if (el.bridgePillText) {
      el.bridgePillText.textContent = mode === "done" ? "페이지 자료 도착 ✓" : "확장에서 보낸 자료를 기다리는 중…";
    }
    if (el.bridgePill && mode === "done") {
      el.bridgePill.title = "크롬 확장 '블로그 초안 스튜디오 브리지'가 보낸 페이지 자료를 불러왔어요.";
    }
  }

  function flashInputCard() {
    const card = el["card-input"];
    if (!card) return;
    card.classList.remove("is-flash");
    void card.offsetWidth; // 애니메이션 재시작
    card.classList.add("is-flash");
    if (bridgeFlashTimer) clearTimeout(bridgeFlashTimer);
    bridgeFlashTimer = setTimeout(() => card.classList.remove("is-flash"), 1900);
  }

  function applyBridgePayload(payload) {
    if (!payload || typeof payload !== "object") return false;
    const id = bridgeStr(payload.id, 80);
    if (id && id === lastBridgeId) {
      // 같은 자료가 재전송된 경우: 다시 채우지 않고 표시만 갱신
      showBridgePill("done");
      return true;
    }

    // 1) 글 유형 자동 선택
    const typeKey = TYPES[payload.typeGuess] ? payload.typeGuess : "general";
    state.type = typeKey;
    setSegOn(el.typeGroup, "type", state.type);

    // 2) 핵심 키워드 — 비어 있을 때만 제목에서 정제해 제안
    if (!(el.mainKeyword.value || "").trim()) {
      const kw = cleanKeywordFromTitle(payload.title || "");
      if (kw) {
        el.mainKeyword.value = kw;
        el.mainKeyword.classList.remove("is-error");
      }
    }

    // 3) 상품 링크 · 참고 URL
    const url = bridgeStr(payload.url, 2000);
    if (url && /^https?:\/\//i.test(url)) {
      const cur = (el.links.value || "").split(/\r?\n/).map((s) => s.trim()).filter(Boolean);
      if (!cur.includes(url)) cur.push(url);
      el.links.value = cur.join("\n");
    }

    // 4) 원본 자료 (메타 요약 + 힌트 + 정리된 본문)
    const block = formatBridgeSource(payload);
    if (block) {
      const cur = (el.source.value || "").trim();
      el.source.value = cur ? cur + "\n\n" + block : block;
      updateSourceCount();
    }

    saveSettings();
    if (id) lastBridgeId = id;
    showBridgePill("done");
    flashInputCard();
    toast(BRIDGE_TOAST, false, 4200);
    return true;
  }

  function onBridgeMessage(event) {
    if (!event || event.source !== window) return;
    const data = event.data;
    if (!data || typeof data !== "object" || data.source !== BRIDGE_SOURCE) return;
    // ack 를 먼저 회신해 확장의 재전송을 멈춤
    try { event.source.postMessage({ source: BRIDGE_ACK }, "*"); } catch (e) {}
    try { applyBridgePayload(data.payload); } catch (e) { /* 잘못된 자료는 조용히 무시 */ }
  }

  // ────────────────────────────────────────────────────────────
  // 14. 프롬프트 빌더 (범용)
  // ────────────────────────────────────────────────────────────
  function buildPrompt(input) {
    const type = TYPES[input.type];
    const tone = TONES[input.tone];
    const system = [
      "너는 한국어 네이버 블로그 글의 1차 초안을 쓰는 시니어 콘텐츠 에디터다.",
      "반드시 지정한 JSON 스키마 하나만 출력한다. 코드펜스(```), 설명, 인사말, 머리말을 붙이지 않는다.",
      "사실은 제공된 '원본 자료'에 있는 내용만 쓴다. 자료에 없는 가격·일정·수치·후기·업체명은 절대 지어내지 않는다.",
      "자료가 부족한 부분은 단정하지 말고 '예약 전 확인이 필요한 부분'처럼 일반적인 안내문으로 처리한다.",
      "과장·최상급·보장 표현(무조건, 역대급, 100%, 최고, 완벽)과 허위 후기 표현을 쓰지 않는다.",
      "모든 문장은 자연스러운 한국어로 쓰고, 번역투·AI 상투어('이 글에서는', '결론적으로', '살펴보겠습니다')를 남발하지 않는다."
    ].join("\n");

    const schema = [
      "{",
      '  "titles": ["제목 후보 1", "제목 후보 2", "제목 후보 3"],',
      '  "categoryHint": "블로그 카테고리 제안 (예: 여행 > 숙소)",',
      '  "blocks": [',
      '    {"type": "disclosure", "text": "공정위 문구"},',
      '    {"type": "paragraph", "text": "도입 문단"},',
      '    {"type": "heading", "text": "소제목"},',
      '    {"type": "paragraph", "text": "문단"},',
      '    {"type": "list", "items": ["항목1", "항목2", "항목3"]},',
      '    {"type": "table", "headers": ["항목", "내용"], "rows": [["셀", "셀"], ["셀", "셀"]]}',
      "  ],",
      '  "hashtags": ["#태그1", "#태그2"]',
      "}"
    ].join("\n");

    const lines = [];
    lines.push("[요청] 아래 조건으로 블로그 글 1차 초안을 작성해 JSON 하나만 출력해 줘.");
    lines.push("");
    lines.push(`- 글 유형: ${type.label} → ${type.guide} 써 줘.`);
    lines.push(`- 핵심 키워드: ${input.mainKeyword}`);
    lines.push(`- 보조 키워드: ${input.subKeywords.length ? input.subKeywords.join(", ") : "(없음)"}`);
    lines.push(`- 톤: ${tone.label} → ${tone.prompt}`);
    lines.push(`- 목표 글자수: 공백 제외 약 ${nfmt(input.length)}자 (±15% 범위).`);
    if (input.disclosureOn) {
      lines.push(`- 공정위 문구: 아래 문구를 blocks의 첫 번째 항목으로 type "disclosure"로 그대로 넣어 줘.`);
      lines.push(`  "${input.disclosureText || DEFAULT_DISCLOSURE}"`);
    } else {
      lines.push("- 공정위 문구: 넣지 마 (disclosure 블록 없음).");
    }
    lines.push(`- 카테고리 제안(categoryHint): 이 글에 어울리는 네이버 블로그 카테고리 이름을 짧게 (예: "${type.categoryHint}").`);
    lines.push("");
    lines.push("[작성 규칙]");
    lines.push("1. titles: 제목 후보 정확히 3개. 핵심 키워드를 제목 앞쪽에 자연스럽게 포함. 각각 24~34자. 서로 다른 관점 3가지(정보 정리형 / 후기·경험형 / 비교·질문형). 낚시성·과장 금지, 이모지 금지.");
    lines.push("2. blocks 순서: (공정위 문구) → 도입 문단 1~2개 → [소제목 + 문단/리스트/표] 반복 → 마무리 문단.");
    lines.push("3. heading: 소제목 3~5개. 질문형이나 구체 명사형으로. 번호·#·이모지·따옴표를 붙이지 말 것.");
    lines.push("4. paragraph: 문단은 1~3문장. 한 문단이 모바일에서 4줄을 넘지 않게. 문단 안 줄바꿈은 꼭 필요할 때만 \\n 사용.");
    lines.push("5. list: items 3~5개. 각 항목은 1문장 이내로 짧게.");
    lines.push("6. table: 정확히 1개. headers는 반드시 2열(첫 칸은 비교 항목, 둘째 칸은 내용), rows 3~5개. 셀 문자열은 짧고 간결하게. 자료에 있는 수치만 사용.");
    lines.push("7. hashtags: 정확히 10개. 각각 '#'으로 시작, 공백 없이, 중복 없음. 핵심 키워드 기반 태그 + 글 유형 관련 태그를 섞어서.");
    lines.push("8. 본문에 URL·전화번호·주소를 지어내지 말 것. 제공된 참고 링크는 본문에 넣지 말 것.");
    lines.push("9. 전체 분량이 목표 글자수에 가깝도록 문단·리스트를 충분히 채울 것.");
    lines.push("10. 출력은 JSON 객체 하나만. 설명·코드펜스 금지.");
    lines.push("");
    lines.push("[출력 JSON 스키마]");
    lines.push(schema);
    lines.push("");
    lines.push("[원본 자료 — 여기 적힌 사실만 사용]");
    lines.push(input.source ? input.source.slice(0, 8000) : "(자료 없음 — 일반적인 안내 중심으로 쓰고, 구체적인 가격·일정은 단정하지 말 것)");
    if (input.links.length) {
      lines.push("");
      lines.push("[참고 링크 — 본문에 넣지 말고 주제 파악용으로만]");
      input.links.slice(0, 5).forEach((u) => lines.push(u));
    }
    return { system, user: lines.join("\n") };
  }

  // ────────────────────────────────────────────────────────────
  // 15. AI 호출 (OpenAI / Anthropic / Gemini · 브라우저 직접)
  // ────────────────────────────────────────────────────────────
  async function callAI(input) {
    const provider = input.provider;
    const key = (state.keys[provider] || "").trim();
    const model = (input.model || PROVIDERS[provider].defaultModel).trim();
    const baseUrl = (input.baseUrl || "").trim().replace(/\/+$/, "");
    const { system, user } = buildPrompt(input);
    const ctrl = new AbortController();
    const timer = setTimeout(() => ctrl.abort(), 120000);

    try {
      if (provider === "openai") {
        const base = baseUrl || "https://api.openai.com/v1";
        const endpoint = /\/chat\/completions$/.test(base) ? base : base + "/chat/completions";
        const body = {
          model,
          messages: [{ role: "system", content: system }, { role: "user", content: user }],
          response_format: { type: "json_object" }
        };
        let res = await fetch(endpoint, {
          method: "POST",
          signal: ctrl.signal,
          headers: { "Content-Type": "application/json", Authorization: "Bearer " + key },
          body: JSON.stringify(body)
        });
        if (!res.ok && res.status === 400) {
          // 일부 모델은 response_format=json_object 를 지원하지 않음 → 한 번 더 시도
          const retry = await fetch(endpoint, {
            method: "POST",
            signal: ctrl.signal,
            headers: { "Content-Type": "application/json", Authorization: "Bearer " + key },
            body: JSON.stringify({ model, messages: body.messages })
          });
          res = retry;
        }
        if (!res.ok) throw httpError(provider, res.status, await res.text());
        const data = await res.json();
        const text = (((data.choices || [])[0] || {}).message || {}).content || "";
        if (Array.isArray(text)) return text.map((p) => (typeof p === "string" ? p : p.text || "")).join("");
        return text;
      }

      if (provider === "anthropic") {
        const base = baseUrl || "https://api.anthropic.com";
        const endpoint = /\/messages$/.test(base) ? base : base + "/v1/messages";
        const res = await fetch(endpoint, {
          method: "POST",
          signal: ctrl.signal,
          headers: {
            "Content-Type": "application/json",
            "x-api-key": key,
            "anthropic-version": "2023-06-01",
            "anthropic-dangerous-direct-browser-access": "true"
          },
          body: JSON.stringify({
            model,
            max_tokens: 6000,
            temperature: 0.7,
            system,
            messages: [{ role: "user", content: user }]
          })
        });
        if (!res.ok) throw httpError(provider, res.status, await res.text());
        const data = await res.json();
        return (data.content || []).filter((c) => c && c.type === "text").map((c) => c.text || "").join("");
      }

      // gemini
      const base = baseUrl || "https://generativelanguage.googleapis.com";
      const root = /\/v1beta?$/.test(base) ? base : base + "/v1beta";
      const endpoint = `${root}/models/${encodeURIComponent(model)}:generateContent`;
      const res = await fetch(endpoint, {
        method: "POST",
        signal: ctrl.signal,
        headers: { "Content-Type": "application/json", "x-goog-api-key": key },
        body: JSON.stringify({
          systemInstruction: { parts: [{ text: system }] },
          contents: [{ role: "user", parts: [{ text: user }] }],
          generationConfig: { temperature: 0.8, responseMimeType: "application/json", maxOutputTokens: 8192 }
        })
      });
      if (!res.ok) throw httpError(provider, res.status, await res.text());
      const data = await res.json();
      const cand = (data.candidates || [])[0] || {};
      const parts = (cand.content && cand.content.parts) || [];
      return parts.map((p) => p.text || "").join("");
    } finally {
      clearTimeout(timer);
    }
  }

  function httpError(provider, status, bodyText) {
    const label = PROVIDERS[provider].label;
    let detail = "";
    try {
      const j = JSON.parse(bodyText);
      const e = j.error;
      detail = (e && (e.message || e)) || j.message || "";
      if (typeof detail !== "string") detail = JSON.stringify(detail);
    } catch (e) { detail = String(bodyText || "").slice(0, 160); }
    let base;
    if (status === 401 || status === 403) base = `${label} API 키가 거부됐어요. 키를 다시 확인해 주세요.`;
    else if (status === 404) base = `모델 이름을 찾지 못했어요. 모델명을 확인해 주세요. (${label})`;
    else if (status === 429) base = `요청 한도에 걸렸어요. 잠시 후 다시 시도하거나 결제·한도 설정을 확인해 주세요. (${label})`;
    else if (status === 400) base = `요청이 거절됐어요. 모델명과 입력 내용을 확인해 주세요. (${label})`;
    else if (status >= 500) base = `${label} 서버가 잠시 불안정해요. 잠시 후 다시 시도해 주세요.`;
    else base = `요청에 실패했어요. (${label} · HTTP ${status})`;
    const err = new Error(detail ? `${base} · ${String(detail).slice(0, 220)}` : base);
    err.kind = "http";
    return err;
  }

  function networkErrorMessage() {
    return "브라우저에서 요청이 막혔어요. (네트워크·CORS) 인터넷 연결과 광고 차단 확장을 확인하거나, '복붙용 프롬프트'를 클로바X·ChatGPT에 붙여넣어 써 보세요.";
  }

  // ────────────────────────────────────────────────────────────
  // 16. 액션 핸들러
  // ────────────────────────────────────────────────────────────
  function setBusy(busy) {
    state.busy = busy;
    const btn = el.btnGenerate;
    btn.classList.toggle("is-busy", busy);
    btn.disabled = busy;
    $(".btn-label", btn).textContent = busy ? "초안 쓰는 중…" : "초안 생성하기";
    el.btnDemo.disabled = busy;
    el.btnCopyPrompt.disabled = busy;
  }

  function requireKeyword() {
    const kw = (el.mainKeyword.value || "").trim();
    if (kw) { el.mainKeyword.classList.remove("is-error"); return kw; }
    el.mainKeyword.classList.add("is-error");
    el.mainKeyword.focus();
    toast("핵심 키워드를 먼저 입력해 주세요", true);
    return "";
  }

  async function onDemo() {
    if (state.busy) return;
    const kw = requireKeyword();
    if (!kw) return;
    const input = collectInput();
    state.savedId = null;
    const draft = buildDemoDraft(input);
    renderDraft(draft, { kind: "demo" });
    toast("데모 샘플 초안이 만들어졌어요 ✓");
    scrollToResult();
  }

  async function onGenerate() {
    if (state.busy) return;
    const kw = requireKeyword();
    if (!kw) return;
    const input = collectInput();
    const key = (state.keys[input.provider] || "").trim();
    if (!key) {
      el.apiKey.classList.add("is-error");
      el.apiKey.focus();
      toast("API 키를 입력하거나 '데모 샘플 생성'을 눌러 주세요", true);
      return;
    }
    el.apiKey.classList.remove("is-error");
    saveSettings();
    setBusy(true);
    try {
      const text = await callAI(input);
      const parsed = tryParseLooseJson(text);
      if (!parsed) {
        toast("AI 응답을 JSON으로 읽지 못했어요. 다시 한 번 시도해 주세요.", true);
        return;
      }
      const draft = normalizeDraft(parsed, input);
      if (!draft.blocks.length) {
        toast("AI가 본문을 비워서 돌려줬어요. 다시 시도해 주세요.", true);
        return;
      }
      state.savedId = null;
      renderDraft(draft, { kind: "ai", model: input.model });
      toast("초안이 완성됐어요 ✓");
      scrollToResult();
    } catch (err) {
      const msg = err && err.name === "AbortError" ? "응답이 너무 오래 걸려 멈췄어요. 다시 시도해 주세요." : err && err.kind === "http" ? err.message : networkErrorMessage();
      toast(msg, true);
    } finally {
      setBusy(false);
    }
  }

  async function onCopyPrompt() {
    const kw = requireKeyword();
    if (!kw) return;
    const input = collectInput();
    const { system, user } = buildPrompt(input);
    const text = `[시스템 지시]\n${system}\n\n[사용자 요청]\n${user}\n`;
    await copyAndToast(text, "복붙용 프롬프트 복사됨! 클로바X·ChatGPT에 붙여넣어 보세요");
    el.pastePanel.open = true;
  }

  function onPickTitle(i) {
    if (!state.draft) return;
    state.selectedTitle = i;
    renderTitleList(state.draft);
    el.jsonPreview.textContent = JSON.stringify(buildExportJson(), null, 2);
    copyAndToast(state.draft.titles[i], "제목 복사됨 ✓ (대표 제목으로 선택)");
  }

  async function onCopyAll() {
    if (!state.draft) return;
    await copyAndToast(buildFullCopyText(), "복붙용 전체 복사됨 ✓ (제목 + 본문 + 해시태그)");
  }

  function onDownloadJson() {
    if (!state.draft) return;
    const kw = collectInput().mainKeyword || "draft";
    const filename = `blog-draft-${slugOf(kw)}-${stamp().file}.json`;
    downloadJsonFile(buildExportJson(), filename);
    toast(`타이퍼용 JSON 다운로드 시작: ${filename}`);
  }

  async function onCopyBird() {
    if (!state.draft) { toast("먼저 초안을 만들어 주세요", true); return; }
    await copyAndToast(buildBirdPrompt(), "버드용 요청문 복사됨!");
  }

  function onCopyBody(kind) {
    if (!state.draft) return;
    if (kind === "bodyText") copyAndToast(blocksToText(state.draft.blocks), "본문 텍스트 복사됨 ✓");
    else if (kind === "bodyHtml") {
      const html = blocksToHtml(state.draft.blocks);
      copyHtml(html).then((ok) => {
        if (ok) toast("본문 HTML 복사됨 ✓");
        else toast("복사에 실패했어요. 길게 눌러 직접 복사해 주세요.", true);
      });
    } else if (kind === "hashtags") {
      copyAndToast(state.draft.hashtags.join(" "), "해시태그 복사됨 ✓");
    }
  }

  function onSaveDraft() {
    if (!state.draft) return;
    const input = collectInput();
    const entry = {
      id: state.savedId || uid(),
      savedAt: new Date().toISOString(),
      title: currentTitle(),
      input,
      draft: JSON.parse(JSON.stringify(state.draft)),
      selectedTitle: state.selectedTitle,
      kind: state.sourceKind,
      createdAt: (state.draftMeta && state.draftMeta.createdAt) || new Date().toISOString()
    };
    if (state.savedId && state.history.some((h) => h.id === state.savedId)) {
      state.history = state.history.map((h) => (h.id === state.savedId ? entry : h));
      toast("임시저장 업데이트됨 ✓");
    } else {
      state.history.unshift(entry);
      state.savedId = entry.id;
      toast("임시저장 완료! 목록에 쌓였어요 ✓");
    }
    state.history = state.history.slice(0, MAX_HISTORY);
    saveHistory();
    renderHistory();
  }

  function onLoadHistory(id) {
    const entry = state.history.find((h) => h.id === id);
    if (!entry) return;
    applyInputToForm(entry.input);
    state.savedId = entry.id;
    renderDraft(normalizeDraft(entry.draft, entry.input), {
      kind: entry.kind || "import",
      selectedTitle: entry.selectedTitle || 0,
      createdAt: entry.createdAt || entry.savedAt
    });
    toast("임시저장 초안을 불러왔어요 ✓");
    scrollToResult();
  }

  function onDeleteHistory(id) {
    if (state.armedDeleteId !== id) {
      state.armedDeleteId = id;
      renderHistory();
      if (state.armedDeleteTimer) clearTimeout(state.armedDeleteTimer);
      state.armedDeleteTimer = setTimeout(() => { state.armedDeleteId = null; renderHistory(); }, 3000);
      return;
    }
    if (state.armedDeleteTimer) clearTimeout(state.armedDeleteTimer);
    state.armedDeleteId = null;
    state.history = state.history.filter((h) => h.id !== id);
    if (state.savedId === id) state.savedId = null;
    saveHistory();
    renderHistory();
    toast("삭제했어요");
  }

  function renderHistory() {
    el.historyCount.textContent = String(state.history.length);
    el.historyEmpty.hidden = state.history.length > 0;
    el.historyList.innerHTML = "";
    state.history.forEach((h) => {
      const item = node("div", "history-item");
      item.dataset.id = h.id;
      const main = node("div", "h-main");
      main.appendChild(node("div", "h-title", h.title || (h.draft && h.draft.titles && h.draft.titles[0]) || "제목 없음"));
      const meta = node("div", "h-meta");
      const typeKey = h.input && h.input.type;
      if (typeKey && TYPES[typeKey]) meta.appendChild(node("span", "h-badge", TYPES[typeKey].label));
      meta.appendChild(node("span", null, stamp(new Date(h.savedAt)).short));
      if (h.draft && Array.isArray(h.draft.blocks)) meta.appendChild(node("span", null, "공백 제외 " + nfmt(computeStats(h.draft).without) + "자"));
      main.appendChild(meta);
      item.appendChild(main);

      const acts = node("div", "h-actions");
      const loadBtn = node("button", "icon-btn", "불러오기");
      loadBtn.type = "button";
      loadBtn.addEventListener("click", () => onLoadHistory(h.id));
      const delBtn = node("button", "icon-btn danger" + (state.armedDeleteId === h.id ? " is-armed" : ""), state.armedDeleteId === h.id ? "정말 삭제?" : "삭제");
      delBtn.type = "button";
      delBtn.addEventListener("click", () => onDeleteHistory(h.id));
      acts.appendChild(loadBtn); acts.appendChild(delBtn);
      item.appendChild(acts);
      el.historyList.appendChild(item);
    });
  }

  function onImportJson() {
    const raw = (el.jsonPaste.value || "").trim();
    if (!raw) { toast("붙여넣은 JSON이 없어요", true); el.jsonPaste.focus(); return; }
    const parsed = tryParseLooseJson(raw);
    if (!parsed) { toast("JSON을 읽지 못했어요. 중괄호 { }부터 끝까지 그대로 붙여넣어 주세요.", true); return; }
    const input = collectInput();
    const draft = normalizeDraft(parsed, input);
    if (!draft.blocks.length) { toast("JSON 안에 본문 blocks가 없어요.", true); return; }
    state.savedId = null;
    renderDraft(draft, { kind: "import" });
    el.jsonPaste.value = "";
    toast("붙여넣은 JSON으로 초안을 만들었어요 ✓");
    scrollToResult();
  }

  function scrollToResult() {
    if (window.matchMedia && window.matchMedia("(max-width: 980px)").matches) {
      const y = el.resultState.closest(".card").getBoundingClientRect().top + window.pageYOffset - 70;
      window.scrollTo({ top: Math.max(0, y), behavior: "smooth" });
    }
  }

  // ────────────────────────────────────────────────────────────
  // 17. 이벤트 바인딩
  // ────────────────────────────────────────────────────────────
  function bindEvents() {
    // 글 유형
    el.typeGroup.addEventListener("click", (e) => {
      const b = e.target.closest(".seg-btn"); if (!b) return;
      state.type = b.dataset.type;
      setSegOn(el.typeGroup, "type", state.type);
      saveSettings();
    });
    // 톤
    el.toneGroup.addEventListener("click", (e) => {
      const b = e.target.closest(".seg-btn"); if (!b) return;
      state.tone = b.dataset.tone;
      setSegOn(el.toneGroup, "tone", state.tone);
      saveSettings();
    });
    // 글자수
    el.lenGroup.addEventListener("click", (e) => {
      const b = e.target.closest(".seg-btn"); if (!b) return;
      state.length = Number(b.dataset.len);
      setSegOn(el.lenGroup, "len", state.length);
      saveSettings();
    });
    // 제공사
    el.providerGroup.addEventListener("click", (e) => {
      const b = e.target.closest(".seg-btn"); if (!b) return;
      state.provider = b.dataset.provider;
      syncUIFromState();
      saveSettings();
    });

    el.modelInput.addEventListener("input", () => {
      state.models[state.provider] = el.modelInput.value.trim();
      saveSettings();
    });
    el.apiKey.addEventListener("input", () => {
      state.keys[state.provider] = el.apiKey.value;
      el.apiKey.classList.remove("is-error");
      saveSettings();
    });
    el.toggleKey.addEventListener("click", () => {
      const on = el.apiKey.type === "password";
      el.apiKey.type = on ? "text" : "password";
      el.toggleKey.classList.toggle("is-on", on);
      el.toggleKey.setAttribute("aria-pressed", on ? "true" : "false");
      el.toggleKey.setAttribute("aria-label", on ? "API 키 숨기기" : "API 키 보기");
    });
    el.rememberKey.addEventListener("change", () => {
      state.rememberKey = el.rememberKey.checked;
      saveSettings();
    });
    el.baseUrl.addEventListener("input", () => {
      state.baseUrls[state.provider] = el.baseUrl.value.trim();
      saveSettings();
    });

    el.mainKeyword.addEventListener("input", () => el.mainKeyword.classList.remove("is-error"));
    el.source.addEventListener("input", updateSourceCount);

    el.disclosureOn.addEventListener("change", () => {
      state.disclosureOn = el.disclosureOn.checked;
      el.disclosureText.disabled = !state.disclosureOn;
      saveSettings();
    });
    el.disclosureText.addEventListener("input", () => {
      state.disclosureText = el.disclosureText.value.trim() || DEFAULT_DISCLOSURE;
      saveSettings();
    });

    el.btnGenerate.addEventListener("click", onGenerate);
    el.btnDemo.addEventListener("click", onDemo);
    el.btnCopyPrompt.addEventListener("click", onCopyPrompt);

    $$("[data-copy]").forEach((b) => b.addEventListener("click", () => onCopyBody(b.dataset.copy)));

    el.btnCopyAll.addEventListener("click", onCopyAll);
    el.btnJson.addEventListener("click", onDownloadJson);
    el.btnSave.addEventListener("click", onSaveDraft);
    el.btnImportJson.addEventListener("click", onImportJson);

    // 🐦 네이버 버드(Bird)용 요청문 복사
    if (el.btnBirdPrompt) el.btnBirdPrompt.addEventListener("click", onCopyBird);

    // Enter 로 바로 데모? (키워드 인풋에서 Enter → 초안 생성)
    el.mainKeyword.addEventListener("keydown", (e) => {
      if (e.key === "Enter") { e.preventDefault(); onGenerate(); }
    });
  }

  // ────────────────────────────────────────────────────────────
  // 18. 초기화
  // ────────────────────────────────────────────────────────────
  function init() {
    cacheEls();
    loadSettings();
    syncUIFromState();
    renderHistory();
    bindEvents();
    window.addEventListener("message", onBridgeMessage);
    try {
      if (new URLSearchParams(location.search).get("from") === "bridge") showBridgePill("waiting");
    } catch (e) {}
    document.body.dataset.ready = "true";
  }

  if (document.readyState === "loading") document.addEventListener("DOMContentLoaded", init);
  else init();
})();

/**
 * Scene Capture — SillyTavern Extension
 * 명장면을 AI 카드로 저장하고 갤러리로 관리
 */

import { event_types } from '../../../events.js';

const EXT_NAME = 'st-SceneCapture';
const STORAGE_KEY_PREFIX = 'sc_cards';

function getCurrentCharName() {
    try {
        const c = SillyTavern.getContext();
        // avatar 파일명으로 고유 식별 (이름이 같아도 다른 캐릭터 구분 가능)
        const avatar = c?.characters?.[c?.characterId]?.avatar?.replace(/\.[^/.]+$/, '') // 확장자 제거
                    || c?.characters?.[c?.characterId]?.filename?.replace(/\.[^/.]+$/, '');
        const name = c?.name2 || c?.characters?.[c?.characterId]?.name || 'default';
        // avatar가 있으면 name_avatar 조합, 없으면 name만
        return avatar ? `${name}_${avatar}` : name;
    } catch(e) {
        console.warn('[SC] getCurrentCharName 오류:', e);
        return 'default';
    }
}

function getCurrentCharKey() {
    const name = getCurrentCharName();
    const key = STORAGE_KEY_PREFIX + '_' + name.replace(/[^a-zA-Z0-9가-힣]/g, '_');
    console.log('[SC] 현재 캐릭터 키:', key);
    return key;
}
const PIN_LIMIT = 10;
const VERSION = '6.1';

const DEFAULT_PROMPT = `아래 대화를 분석해서 명장면 카드를 만들어줘. 반드시 아래 형식을 정확히 따라줘.

【절대 규칙】 등장인물 이름(NPC 포함)은 원문 영어/외국어 그대로 사용. 한국어 번역 절대 금지. Sophie=소피(X), Yos=요스(X)

형식:
TITLE:제목(한 문장, 20자 이내)
DATE:날짜 (대화 안의 infoblock, 날짜 언급, 맥락 등 어디서든 파악. 없으면 생략)
LOCATION:장소 (대화 안의 infoblock, 장소 언급, 맥락 등 어디서든 파악. 없으면 생략)
DESC:
[narr] 서술 내용 (원문 서술을 최대한 그대로 가져와서 반말체로)
[char] "캐릭터 대사 원문" / 한국어번역
[thought] 캐릭터의 속마음 또는 내면 독백
[narr] 서술 내용
[user] "유저 대사 원문" / 한국어번역
[npc:NPC이름] "NPC 대사 원문" / 한국어번역
[narr] 서술 내용
(대사와 서술을 번갈아가며 장면 흐름대로 나열. 총 15줄 이상, 두 문단 분량)
VIBE:분위기 태그1,분위기 태그2(최대 2개, 한국어 짧게)
ICON:장면 분위기에 어울리는 이모지 1개
SONG:노래제목|아티스트|가사한줄|한국어번역

규칙:
- [narr] 서술은 원문에서 최대한 그대로 가져오고 반말체로. 서술 안 인물 이름은 한국어로 표기 (예: Max→막스, Sophie→소피, Sisi→시시). 서술 안 인물 이름은 한국어로 표기 (Max→막스, Sophie→소피, Sisi→시시 등)
- [char] 는 캐릭터(AI) 대사, [user] 는 유저 대사
- [thought] 는 캐릭터의 속마음/내면 독백 — 원문에서 *이탤릭* 또는 (괄호) 안에 있는 캐릭터의 내면 묘사를 여기에 넣을 것. 장면에 속마음이 없으면 생략.
- [npc:이름] 은 제3자 NPC(조연) 대사 — 콜론 뒤에 NPC 이름 반드시 표기
- ※ NPC 이름 규칙 (반드시 준수): 원문에 등장하는 이름을 그대로 사용할 것. 절대 한국어로 번역하거나 변형하지 말 것. 예) Sophie → [npc:Sophie] (O), [npc:소피] (X) / Yos → [npc:Yos] (O), [npc:요스] (X)
- 대사가 영어면 반드시 "영어원문" / 한국어번역 형식으로 (슬래시로 구분)
- 대사가 한국어면 그냥 "한국어대사" 그대로
- 대사는 원문 말투 절대 변경 금지
- SONG 규칙:
  · 장면 분위기에 어울리는 실존하는 노래로
  · 매번 다른 장르에서 선택 (팝, 인디, R&B, 재즈, 클래식팝, 영화OST, K-pop, 시티팝 등)
  · 지나치게 유명한 곡(빌보드 역대 1위급)보다 숨겨진 명곡 우선
  · 같은 아티스트 반복 금지
  · 영어/외국어 노래: 가사한줄|한국어번역 형식
  · 한국어 노래: 한국어가사한줄| (번역 칸 비워둘 것)`;

const DEFAULTS = {
    enabled: true,
    apiSource: 'main',
    connectionProfileId: '',
    maxTokens: 1500,
    contextMessages: 3,
    prompt: DEFAULT_PROMPT,
    version: VERSION,
};

const TAGS = {
    happy:    { label: '😊 Happy',   color: '#27ae60', bg: '#f0fff0' },
    love:     { label: '💕 Love',    color: '#e84393', bg: '#fff0f7' },
    passion:  { label: '🥀 Passion', color: '#c0576a', bg: '#ffeef2' },
    comic:    { label: '🤣 Comic',   color: '#f39c12', bg: '#fffbf0' },
    sad:      { label: '🥺 Sad',     color: '#2980b9', bg: '#eef5fd' },
    fight:    { label: '😤 Fight',   color: '#e05577', bg: '#fff0f3' },
    farewell: { label: '🌧️ Farewell',color: '#6c5ce7', bg: '#f3f0ff' },
    holiday:  { label: '🎄 Holiday', color: '#2ecc71', bg: '#edfff4' },
};

const GRADIENT_COLORS = [
    'rgba(253,203,110,0.4)', 'rgba(253,121,168,0.3)',
    'rgba(116,185,255,0.35)', 'rgba(162,155,254,0.35)',
    'rgba(255,180,100,0.3)', 'rgba(108,92,231,0.3)',
    'rgba(45,200,150,0.3)',
];

// 뉴모피즘 그림자 상수 (배경 #f0f0f5 기준)
const NEO_OUT  = '5px 5px 12px rgba(0,0,0,0.12),-5px -5px 12px rgba(255,255,255,0.9)';
const NEO_MD   = '4px 4px 10px rgba(0,0,0,0.11),-4px -4px 10px rgba(255,255,255,0.9)';
const NEO_SM   = '3px 3px 7px rgba(0,0,0,0.1),-3px -3px 7px rgba(255,255,255,0.88)';
const NEO_XS   = '2px 2px 5px rgba(0,0,0,0.09),-2px -2px 5px rgba(255,255,255,0.88)';
const NEO_IN   = 'inset 3px 3px 7px rgba(0,0,0,0.1),inset -3px -3px 7px rgba(255,255,255,0.88)';

let settings = {};
let ctx = null;
let selectedMsgs = new Set();
let firstSelectedId = null;

function isMobileSceneCaptureUI() {
    try {
        return window.matchMedia('(max-width: 430px), (pointer: coarse)').matches;
    } catch {
        return window.innerWidth <= 430;
    }
}

function save() { ctx.saveSettingsDebounced(); }

function esc(str) {
    const d = document.createElement('div');
    d.textContent = String(str ?? '');
    return d.innerHTML;
}

function getCards() {
    try {
        const key = getCurrentCharKey();
        const allCards = ctx.extensionSettings[EXT_NAME]?.cardStore || {};
        return allCards[key] || [];
    } catch { return []; }
}

function saveCards(cards) {
    try {
        const key = getCurrentCharKey();
        if (!ctx.extensionSettings[EXT_NAME].cardStore) {
            ctx.extensionSettings[EXT_NAME].cardStore = {};
        }
        ctx.extensionSettings[EXT_NAME].cardStore[key] = cards;
        ctx.saveSettingsDebounced();
        console.log('[SC] 카드 저장됨:', key, cards.length + '개');
    } catch(e) {
        console.error('[SC] 카드 저장 실패:', e);
    }
}

function randomGradient() {
    return GRADIENT_COLORS[Math.floor(Math.random() * GRADIENT_COLORS.length)];
}

async function init() {
    console.log(`[${EXT_NAME}] 초기화 시작...`);
    ctx = SillyTavern.getContext();
    if (!ctx.extensionSettings[EXT_NAME]) ctx.extensionSettings[EXT_NAME] = structuredClone(DEFAULTS);
    settings = ctx.extensionSettings[EXT_NAME];
    if (settings.version !== VERSION) {
        settings.prompt = DEFAULT_PROMPT;
        settings.version = VERSION;
        settings.maxTokens = 1500;
        save();
        toastr.info(`Scene Capture v${VERSION}으로 업데이트됐어요! 📸`);
    }
    for (const [k, v] of Object.entries(DEFAULTS)) if (settings[k] === undefined) settings[k] = v;
    await loadSettingsUI();
    addMagicButton();
    initEventListeners();
    injectMemoryPrompt();
    console.log(`[${EXT_NAME}] 초기화 완료`);
}

async function loadSettingsUI() {
    const html = `<div class="sc_settings"><div class="inline-drawer"><div class="inline-drawer-toggle inline-drawer-header">
<b>Scene Capture v${VERSION}</b><div class="inline-drawer-icon fa-solid fa-circle-chevron-down down"></div>
</div><div class="inline-drawer-content">
<label class="checkbox_label marginBot5"><input type="checkbox" class="sc_enabled" /><span>활성화</span></label>
<hr/>
<div class="title_restorable"><b>API 설정</b></div>
<div class="marginBot5"><label>API 소스</label><select class="sc_api_source text_pole wide100p"><option value="main">Main API</option></select></div>
<div class="sc_profile_row marginBot5" style="display:none;"><label>Connection Profile</label><select class="sc_profile_select text_pole wide100p"></select></div>
<div class="marginBot5"><label>최대 응답 토큰 수</label><input type="number" class="sc_max_tokens text_pole wide100p" min="100" max="4000"/></div>
</div></div></div>`;
    $('#extensions_settings').append(html);
    const s = $('.sc_settings');
    s.find('.sc_enabled').prop('checked', settings.enabled).on('change', function() { settings.enabled = $(this).prop('checked'); save(); });
    const sourceSelect = s.find('.sc_api_source');
    sourceSelect.empty().append('<option value="main">Main API</option>');
    try {
        const cmrs = ctx.ConnectionManagerRequestService;
        if (cmrs && typeof cmrs.getSupportedProfiles === 'function') {
            const profiles = cmrs.getSupportedProfiles();
            if (Array.isArray(profiles)) profiles.forEach(p => {
                const id = p.id || p.profileId || p.uuid || '';
                const name = p.name || p.profileName || id;
                if (id) sourceSelect.append(`<option value="profile:${id}">${esc(name)}</option>`);
            });
        }
    } catch(e) {}
    const curVal = settings.apiSource === 'profile' && settings.connectionProfileId ? `profile:${settings.connectionProfileId}` : 'main';
    sourceSelect.val(curVal);
    if (settings.apiSource === 'profile') s.find('.sc_profile_row').show();
    sourceSelect.on('change', function() {
        const val = $(this).val();
        if (val === 'main') { settings.apiSource = 'main'; settings.connectionProfileId = ''; s.find('.sc_profile_row').hide(); }
        else { settings.apiSource = 'profile'; settings.connectionProfileId = val.replace('profile:', ''); s.find('.sc_profile_row').show(); }
        save();
    });
    s.find('.sc_max_tokens').val(settings.maxTokens).on('change', function() { settings.maxTokens = Number($(this).val()); save(); });
}

function addMagicButton() {
    if (document.getElementById('sc-magic-btn')) return;
    const tryAdd = () => {
        const target = document.querySelector('#extensionsMenu') || document.querySelector('.extensions_block') || document.querySelector('#extension_settings .extensions_block') || null;
        if (!target) { setTimeout(tryAdd, 1500); return; }
        if (document.getElementById('sc-magic-btn')) return;
        const btn = document.createElement('div');
        btn.id = 'sc-magic-btn';
        btn.className = 'extension_container interactable';
        btn.setAttribute('tabindex', '0');
        btn.style.cssText = 'cursor:pointer;';
        btn.innerHTML = `<i class="fa-solid fa-camera" style="margin-right:6px;"></i><span>명장면 갤러리</span>`;
        btn.style.cssText = 'cursor:pointer;display:flex;align-items:center;';
        btn.addEventListener('click', openGallery);
        btn.addEventListener('touchend', (e) => { e.preventDefault(); openGallery(); }, { passive: false });
        target.appendChild(btn);
    };
    tryAdd();
}

function initEventListeners() {
    addCheckboxesToAll();
    const chatEl = document.getElementById('chat');
    if (chatEl) {
        new MutationObserver(mutations => {
            for (const m of mutations)
                for (const node of m.addedNodes)
                    if (node instanceof HTMLElement && node.classList.contains('mes'))
                        addCheckboxToMessage(node);
        }).observe(chatEl, { childList: true });
    }
    ctx.eventSource.on(event_types.CHAT_CHANGED, () => {
        selectedMsgs.clear(); firstSelectedId = null; updateFloatBtn();
        setTimeout(() => { addCheckboxesToAll(); injectMemoryPrompt(); }, 500);
    });
}

function addCheckboxesToAll() { document.querySelectorAll('#chat .mes').forEach(addCheckboxToMessage); }

function addCheckboxToMessage(mesEl) {
    if (mesEl.querySelector('.sc-checkbox-btn')) return;
    const btn = document.createElement('div');
    btn.title = '장면 선택';
    btn.className = 'mes_button sc-checkbox-btn fa-regular fa-circle interactable';
    btn.tabIndex = 0;
    btn.setAttribute('role', 'button');
    const handler = (e) => {
        e.stopPropagation();
        e.preventDefault();
        toggleSelect(mesEl, btn);
    };
    if (window.PointerEvent) btn.addEventListener('pointerup', handler);
    else {
        btn.addEventListener('click', handler);
        btn.addEventListener('touchend', handler, { passive: false });
    }
    const extraBtns = mesEl.querySelector('.mes_buttons .extraMesButtons');
    if (!extraBtns) return;
    extraBtns.prepend(btn);

    // 모바일 전용 📸 버튼 (선택 후 즉시 팝업)
    if (isMobileSceneCaptureUI()) {
        if (mesEl.querySelector('.sc-open-btn')) return;
        const openBtn = document.createElement('div');
        openBtn.className = 'mes_button sc-open-btn fa-solid fa-camera interactable';
        openBtn.title = '카드 만들기';
        openBtn.tabIndex = 0;
        const openHandler = (e) => {
            e.stopPropagation();
            e.preventDefault();
            // 이 메시지가 아직 선택 안 됐으면 선택 먼저
            const msgId = mesEl.getAttribute('mesid');
            if (!selectedMsgs.has(msgId)) toggleSelect(mesEl, btn);
            openCreatePopup();
        };
        if (window.PointerEvent) openBtn.addEventListener('pointerup', openHandler);
        else {
            openBtn.addEventListener('click', openHandler);
            openBtn.addEventListener('touchend', openHandler, { passive: false });
        }
        extraBtns.prepend(openBtn);
    }
}

function toggleSelect(mesEl, btn) {
    const msgId = mesEl.getAttribute('mesid');
    if (!msgId) return;
    if (selectedMsgs.has(msgId)) {
        selectedMsgs.delete(msgId); mesEl.classList.remove('sc-selected');
        btn.classList.remove('selected', 'fa-circle-check'); btn.classList.add('fa-circle');
        if (firstSelectedId === msgId) firstSelectedId = null;
    } else {
        if (firstSelectedId !== null && selectedMsgs.size > 0) {
            const allMes = [...document.querySelectorAll('#chat .mes')];
            const ids = allMes.map(m => m.getAttribute('mesid')).filter(Boolean);
            const idxA = ids.indexOf(firstSelectedId);
            const idxB = ids.indexOf(msgId);
            if (idxA !== -1 && idxB !== -1) {
                const from = Math.min(idxA, idxB);
                const to = Math.max(idxA, idxB);
                for (let i = from; i <= to; i++) {
                    const id = ids[i]; const el = allMes[i];
                    const b = el?.querySelector('.sc-checkbox-btn');
                    if (!selectedMsgs.has(id)) {
                        selectedMsgs.add(id); el?.classList.add('sc-selected');
                        b?.classList.add('selected', 'fa-circle-check'); b?.classList.remove('fa-circle');
                    }
                }
                firstSelectedId = null; updateFloatBtn(); return;
            }
        }
        selectedMsgs.add(msgId); mesEl.classList.add('sc-selected');
        btn.classList.add('selected', 'fa-circle-check'); btn.classList.remove('fa-circle');
        firstSelectedId = msgId;
    }
    updateFloatBtn();
}

function updateFloatBtn() {
    let btn = document.getElementById('sc-float-btn');
    if (!btn) {
        btn = document.createElement('button');
        btn.id = 'sc-float-btn';
        btn.innerHTML = `<span>📸</span><span>장면 카드 만들기 (<span id="sc-count">0</span>개 선택)</span>`;
        // pointerup 우선 사용, 구형 환경은 click/touchend fallback
        if (window.PointerEvent) btn.addEventListener('pointerup', (e) => { e.preventDefault(); openCreatePopup(); });
        else {
            btn.addEventListener('click', openCreatePopup);
            btn.addEventListener('touchend', (e) => { e.preventDefault(); openCreatePopup(); }, { passive: false });
        }
        document.body.appendChild(btn);
    }
    document.getElementById('sc-count').textContent = selectedMsgs.size;
    btn.classList.toggle('visible', selectedMsgs.size >= 1);
}

function clearSelection() {
    selectedMsgs.clear(); firstSelectedId = null;
    document.querySelectorAll('#chat .mes.sc-selected').forEach(m => m.classList.remove('sc-selected'));
    document.querySelectorAll('.sc-checkbox-btn.selected').forEach(b => {
        b.classList.remove('selected', 'fa-circle-check'); b.classList.add('fa-circle');
    });
    updateFloatBtn();
}

function getChatMeta() {
    let chatDate = null, chatLocation = null;
    const sortedIds = [...selectedMsgs].sort((a, b) => Number(a) - Number(b));
    if (ctx && ctx.chat) {
        for (const msgId of sortedIds) {
            const chatMsg = ctx.chat[Number(msgId)];
            if (!chatMsg) continue;
            const rawText = chatMsg.mes || '';
            const m = rawText.match(/<infoblock>([\s\S]*?)<\/infoblock>/i);
            if (m) {
                const block = m[1];
                if (!chatDate) { const d = block.match(/Date::\s*(.+)/i); if (d) chatDate = d[1].trim(); }
                if (!chatLocation) { const l = block.match(/Location::\s*(.+)/i); if (l) chatLocation = l[1].trim(); }
            }
            if (chatDate && chatLocation) break;
        }
    }
    if (!chatDate) {
        for (const msgId of sortedIds) {
            const mesEl = document.querySelector(`#chat .mes[mesid="${msgId}"]`);
            if (!mesEl) continue;
            const ts = mesEl.getAttribute('timestamp');
            if (ts) { const d = new Date(Number(ts)); if (!isNaN(d.getTime())) { chatDate = d.toLocaleDateString('ko-KR'); break; } }
        }
    }
    return { date: chatDate || new Date().toLocaleDateString('ko-KR'), location: chatLocation || null };
}

function getSelectedMessages() {
    const msgs = [];
    selectedMsgs.forEach(msgId => {
        const mesEl = document.querySelector(`#chat .mes[mesid="${msgId}"]`);
        if (!mesEl) return;
        const isUser = mesEl.getAttribute('is_user') === 'true';
        const name = mesEl.querySelector('.name_text')?.textContent?.trim() || (isUser ? 'User' : 'Char');

        // ctx.chat 원본 텍스트 우선 사용 → substituteParams으로 {{char}}/{{user}} 매크로 치환
        let text = '';
        try {
            const chatMsg = ctx?.chat?.[Number(msgId)];
            if (chatMsg?.mes) {
                text = ctx.substituteParams
                    ? ctx.substituteParams(chatMsg.mes)
                    : chatMsg.mes;
            }
        } catch(e) {
            console.warn('[SC] getSelectedMessages substituteParams 오류:', e);
        }
        // fallback: DOM에서 텍스트 추출
        if (!text) text = mesEl.querySelector('.mes_text')?.textContent?.trim() || '';

        msgs.push({ isUser, name, text, msgId });
    });
    return msgs.sort((a, b) => Number(a.msgId) - Number(b.msgId));
}

function openCreatePopup() {
    if (!settings.enabled) return;
    const existing = document.getElementById('sc-create-popup');
    if (existing) existing.remove();
    const popup = document.createElement('div');
    popup.id = 'sc-create-popup';
    popup.style.cssText = 'position:fixed;top:0;left:0;width:100vw;height:100vh;height:100dvh;background:rgba(0,0,0,0.4);z-index:2147483647;display:flex;align-items:center;justify-content:center;padding:32px;';
    popup.innerHTML = `
    <div id="sc-create-inner">
      <div style="padding:20px 20px 0;display:flex;align-items:center;justify-content:space-between;">
        <div style="font-size:18px;font-weight:700;color:#2a2a3a;">📸 장면 카드 만들기</div>
        <button onclick="closeCreatePopup()" style="background:#f0f0f5;border:none;border-radius:50%;width:30px;height:30px;cursor:pointer;font-size:13px;color:#9898a8;box-shadow:${NEO_XS};">✕</button>
      </div>
      <div style="padding:14px 20px 0;">
        <div style="font-size:12px;font-weight:700;color:#9898a8;letter-spacing:0.05em;text-transform:uppercase;margin-bottom:8px;">선택된 메시지 ${selectedMsgs.size}개</div>
        <div style="background:#f0f0f5;border-radius:13px;padding:10px 14px;margin-bottom:14px;max-height:120px;overflow-y:auto;box-shadow:${NEO_IN};">
          <div style="font-size:13px;color:#5a5a7a;line-height:1.7;" id="sc-msg-text"></div>
        </div>
        <div style="font-size:12px;font-weight:700;color:#9898a8;letter-spacing:0.05em;text-transform:uppercase;margin-bottom:8px;">카테고리 선택</div>
        <div style="display:grid;grid-template-columns:repeat(4,1fr);gap:7px;margin-bottom:16px;" id="sc-tag-btns">
          ${Object.entries(TAGS).map(([key, t]) => `
            <button onclick="selectTag('${key}',this)" style="padding:6px 4px;border-radius:99px;border:none;background:#f0f0f5;color:#9898a8;font-size:12px;font-weight:500;cursor:pointer;font-family:'Pretendard','Noto Sans KR',sans-serif;box-shadow:${NEO_XS};text-align:center;" data-tag="${key}">${t.label}</button>
          `).join('')}
        </div>
        <div id="sc-result" style="display:none;"></div>
      </div>
      <div style="padding:14px 20px 20px;">
        <button id="sc-gen-btn" onclick="generateCard()" style="width:100%;padding:14px;border-radius:14px;border:none;background:#f0f0f5;color:#2a2a3a;font-size:16px;font-weight:700;cursor:pointer;font-family:'Pretendard','Noto Sans KR',sans-serif;box-shadow:${NEO_MD};">✨ AI로 카드 만들기</button>
        <div style="height:0.5px;background:rgba(0,0,0,0.07);margin:12px 0;"></div>
        <button onclick="extractMemoryItem()" style="width:100%;padding:13px 16px;border-radius:14px;border:none;background:#f0f0f5;cursor:pointer;font-family:'Pretendard','Noto Sans KR',sans-serif;display:flex;align-items:center;gap:12px;box-shadow:${NEO_SM};">
          <div style="width:36px;height:36px;border-radius:10px;background:#fff8ee;display:flex;align-items:center;justify-content:center;font-size:18px;flex-shrink:0;box-shadow:${NEO_XS};">🎁</div>
          <div style="text-align:left;">
            <div style="font-size:14px;font-weight:600;color:#2a2a3a;">추억 아이템 추출</div>
            <div style="font-size:12px;color:#9898a8;margin-top:2px;">이 장면에서 기억할 오브젝트를 AI가 찾아줘요</div>
          </div>
          <div style="font-size:16px;color:#c0c0d0;margin-left:auto;">›</div>
        </button>
        <div id="sc-item-result" style="display:none;margin-top:10px;"></div>
      </div>
    </div>`;
    document.body.appendChild(popup);
    popup.addEventListener('click', e => { if (e.target === popup) closeCreatePopup(); });
    const msgs = getSelectedMessages();
    document.getElementById('sc-msg-text').innerHTML = msgs
        .map(m => `<div style="margin-bottom:4px;"><b style="color:${m.isUser?'#d48faa':'#6c5ce7'};font-size:12px;">${esc(m.name)}</b> <span style="color:#5a5a7a;">${esc(m.text.slice(0, 80))}${m.text.length > 80 ? '...' : ''}</span></div>`)
        .join('');
}

function closeCreatePopup() {
    document.getElementById('sc-create-popup')?.remove();
    clearSelection();
}

let selectedTagKey = null;

function selectTag(key, btn) {
    selectedTagKey = key;
    document.querySelectorAll('#sc-tag-btns button').forEach(b => {
        b.style.color = '#9898a8';
        b.style.boxShadow = NEO_XS;
    });
    const t = TAGS[key];
    btn.style.color = t.color;
    btn.style.boxShadow = NEO_IN;
}

async function generateCard() {
    if (!selectedTagKey) { toastr.warning('카테고리를 선택해주세요!'); return; }
    const genBtn = document.getElementById('sc-gen-btn');
    genBtn.disabled = true; genBtn.textContent = '✨ AI가 카드를 만드는 중...';
    const msgs = getSelectedMessages();
    const conversation = msgs.map(m => `${m.name}: ${m.text}`).join('\n\n');
    try {
        const { generateRaw } = ctx;
        if (!generateRaw) throw new Error('generateRaw를 사용할 수 없습니다.');
        const systemPrompt = '명장면 카드를 만드는 AI. 지시한 형식을 정확히 따를 것.';
        // 이미 사용된 곡 목록 주입 (다양성 확보)
        const usedSongs = getCards()
            .map(c => c.song?.title && c.song?.artist ? `${c.song.title} - ${c.song.artist}` : null)
            .filter(Boolean);
        const usedSongsNote = usedSongs.length
            ? `\n\n=== 이미 사용된 노래 (반복 금지) ===\n${usedSongs.slice(0, 20).join('\n')}`
            : '';
        const userPrompt = (ctx.substituteParams ? ctx.substituteParams(settings.prompt) : settings.prompt)
            + usedSongsNote
            + `\n\n=== 선택된 대화 ===\n${conversation}`;
        const raw = await generateRaw({ systemPrompt, prompt: userPrompt, streaming: false });
        const card = parseCard(raw);
        if (!card) throw new Error('카드 파싱 실패');
        card.tag = selectedTagKey;
        card.gradient = randomGradient();
        const meta = getChatMeta();
        // AI가 추출한 DATE/LOCATION 우선, 없으면 getChatMeta() fallback
        card.date = (card.aiDate && card.aiDate !== '') ? card.aiDate : meta.date;
        card.location = (card.aiLocation && card.aiLocation !== '') ? card.aiLocation : meta.location;
        card.id = Date.now();
        card.charName = msgs.find(m => !m.isUser)?.name || '';
        card.userName = msgs.find(m => m.isUser)?.name || '';
        renderCardPreview(card);
    } catch(e) {
        console.error(`[${EXT_NAME}]`, e);
        toastr.error('카드 생성 실패: ' + e.message);
        genBtn.disabled = false; genBtn.textContent = '✨ AI로 카드 만들기';
    }
}

function parseCard(raw) {
    if (!raw) return null;
    const result = {};
    const lines = raw.split('\n');
    let descLines = [], inDesc = false;
    for (const line of lines) {
        if (line.startsWith('TITLE:')) { result.title = line.replace('TITLE:', '').trim(); inDesc = false; }
        else if (line.startsWith('DATE:')) { inDesc = false; result.aiDate = line.replace('DATE:', '').trim(); }
        else if (line.startsWith('LOCATION:')) { inDesc = false; result.aiLocation = line.replace('LOCATION:', '').trim(); }
        else if (line.startsWith('DESC:')) { inDesc = true; const rest = line.replace('DESC:', '').trim(); if (rest) descLines.push(rest); }
        else if (line.startsWith('THOUGHT:')) { inDesc = false; result.thought = line.replace('THOUGHT:', '').trim(); }
        else if (line.startsWith('VIBE:')) { inDesc = false; result.vibes = line.replace('VIBE:', '').trim().split(',').map(v => v.trim()).filter(Boolean); }
        else if (line.startsWith('ICON:')) { inDesc = false; result.icon = line.replace('ICON:', '').trim(); }
        else if (line.startsWith('SONG:')) {
            inDesc = false;
            const parts = line.replace('SONG:', '').trim().split('|');
            result.song = { title: parts[0]?.trim(), artist: parts[1]?.trim(), lyricEn: parts[2]?.trim(), lyricKo: parts[3]?.trim() };
        }
        else if (inDesc) descLines.push(line);
    }
    result.descLines = descLines;
    result.desc = descLines.join('\n');
    return result.title ? result : null;
}

function renderDescBubbles(descLines, charName, userName) {
    if (!descLines || !descLines.length) return '';

    // 앞뒤 따옴표 제거 헬퍼 (영어/한국어 모두)
    function stripQuotes(t) {
        return t.replace(/^["""'']+|["""'']+$/g, '').trim();
    }

    // koText 공통 스타일 — 이탤릭 + 진한 회색 13px
    const KO = (t) => {
        const cleaned = stripQuotes(t);
        if (!cleaned) return '';
        return `<span style="display:block;font-size:13px;color:#606070;font-style:italic;margin-top:5px;line-height:1.6;border-top:0.5px solid rgba(0,0,0,0.06);padding-top:5px;">${esc(cleaned)}</span>`;
    };
    // enText 따옴표도 제거
    const EN = (t) => esc(stripQuotes(t));

    // 말풍선 공통 베이스
    const BUBBLE_BASE = `font-size:14.5px;line-height:1.65;padding:10px 14px;background:#f0f0f5;color:#2a2a3a;word-break:keep-all;box-shadow:${NEO_SM};`;

    // NPC 방향 맵 (NPC 이름 → 'left'|'right')
    const npcSideMap = {};
    let npcSideCount = 0;
    function getNpcSide(name) {
        if (npcSideMap[name] === undefined) {
            npcSideMap[name] = (npcSideCount % 2 === 0) ? 'left' : 'right';
            npcSideCount++;
        }
        return npcSideMap[name];
    }

    // 연속 [narr] 줄 합치기를 위해 먼저 전처리
    const processed = [];
    for (const line of descLines) {
        const trimmed = line.trim();
        if (!trimmed) continue;
        if (trimmed.startsWith('[narr]')) {
            const text = trimmed.replace(/^\[narr\]\s*/, '').trim();
            if (!text) continue;
            // 직전 항목도 narr이면 문단 합치기
            if (processed.length > 0 && processed[processed.length - 1].type === 'narr') {
                processed[processed.length - 1].text += ' ' + text;
            } else {
                processed.push({ type: 'narr', text });
            }
        } else {
            processed.push({ type: 'raw', line: trimmed });
        }
    }

    let html = '', prevType = null;

    for (const item of processed) {
        if (item.type === 'narr') {
            // 서술 — 이탤릭 없음, 문단 형태
            html += `<div style="font-size:14px;color:#5a5a7a;line-height:1.9;text-align:left;padding:7px 2px;">${esc(item.text)}</div>`;
            prevType = 'narr';
            continue;
        }

        const trimmed = item.line;

        if (trimmed.startsWith('[thought]')) {
            const text = trimmed.replace(/^\[thought\]\s*/, '').trim();
            if (!text) continue;
            const showName = prevType !== 'thought';
            html += `
            <div style="display:flex;flex-direction:column;align-items:flex-start;padding:2px 0;">
              ${showName ? `<div style="font-size:11px;font-weight:700;padding:2px 10px;border-radius:99px;margin-bottom:4px;margin-left:4px;letter-spacing:0.04em;text-transform:uppercase;background:#f0f0f5;color:#6c5ce7;box-shadow:${NEO_XS};">${esc(charName || 'CHAR')}</div>` : ''}
              <div style="font-size:13.5px;line-height:1.7;padding:10px 14px;max-width:88%;background:#f0f0f5;color:#6060a0;font-style:italic;border-radius:14px;word-break:keep-all;box-shadow:${NEO_IN};">${esc(text)}</div>
            </div>`;
            prevType = 'thought';

        } else if (trimmed.startsWith('[char]')) {
            const text = trimmed.replace(/^\[char\]\s*/, '').trim();
            if (!text) continue;
            const showName = prevType !== 'char';
            const slashIdx = text.indexOf(' / ');
            let enText = text, koText = '';
            if (slashIdx !== -1) { enText = text.slice(0, slashIdx).trim(); koText = text.slice(slashIdx + 3).trim(); }
            html += `
            <div style="display:flex;flex-direction:column;align-items:flex-start;padding:2px 0;">
              ${showName ? `<div style="font-size:11px;font-weight:700;padding:2px 10px;border-radius:99px;margin-bottom:4px;margin-left:4px;letter-spacing:0.04em;text-transform:uppercase;background:#f0f0f5;color:#6c5ce7;box-shadow:${NEO_XS};">${esc(charName || 'CHAR')}</div>` : ''}
              <div style="${BUBBLE_BASE}max-width:88%;border-radius:18px 18px 18px 4px;">
                ${EN(enText)}${koText ? KO(koText) : ''}
              </div>
            </div>`;
            prevType = 'char';

        } else if (trimmed.startsWith('[user]')) {
            const text = trimmed.replace(/^\[user\]\s*/, '').trim();
            if (!text) continue;
            const showName = prevType !== 'user';
            const slashIdx = text.indexOf(' / ');
            let enText = text, koText = '';
            if (slashIdx !== -1) { enText = text.slice(0, slashIdx).trim(); koText = text.slice(slashIdx + 3).trim(); }
            html += `
            <div style="display:flex;flex-direction:column;align-items:flex-end;padding:2px 0;">
              ${showName ? `<div style="font-size:11px;font-weight:700;padding:2px 10px;border-radius:99px;margin-bottom:4px;margin-right:4px;letter-spacing:0.04em;text-transform:uppercase;background:#f0f0f5;color:#d48faa;box-shadow:${NEO_XS};">${esc(userName || 'USER')}</div>` : ''}
              <div style="${BUBBLE_BASE}max-width:88%;border-radius:18px 18px 4px 18px;">
                ${EN(enText)}${koText ? KO(koText) : ''}
              </div>
            </div>`;
            prevType = 'user';

        } else if (/^\[npc:[^\]]+\]/.test(trimmed)) {
            const npcMatch = trimmed.match(/^\[npc:([^\]]+)\]\s*(.*)/);
            if (!npcMatch) continue;
            const npcName = npcMatch[1].trim();
            const text = npcMatch[2].trim();
            if (!text) continue;
            const side = getNpcSide(npcName);
            const isRight = side === 'right';
            const showName = prevType !== `npc:${npcName}`;
            const slashIdx = text.indexOf(' / ');
            let enText = text, koText = '';
            if (slashIdx !== -1) { enText = text.slice(0, slashIdx).trim(); koText = text.slice(slashIdx + 3).trim(); }
            const alignStyle = isRight ? 'align-items:flex-end;' : 'align-items:flex-start;';
            const badgeMargin = isRight ? 'margin-right:4px;' : 'margin-left:4px;';
            const bubbleRadius = isRight ? '18px 18px 4px 18px' : '18px 18px 18px 4px';
            const borderStyle = isRight
                ? 'border-right:2.5px solid rgba(142,142,170,0.4);'
                : 'border-left:2.5px solid rgba(142,142,170,0.4);';
            html += `
            <div style="display:flex;flex-direction:column;${alignStyle}padding:2px 0;margin:0 18px;">
              ${showName ? `<div style="font-size:11px;font-weight:700;padding:2px 10px;border-radius:99px;margin-bottom:4px;${badgeMargin}letter-spacing:0.04em;background:#f0f0f5;color:#8e8eaa;box-shadow:${NEO_XS};">${esc(npcName)}</div>` : ''}
              <div class="sc-bubble-char" style="${BUBBLE_BASE}max-width:80%;border-radius:${bubbleRadius};${borderStyle}">
                ${EN(enText)}${koText ? KO(koText) : ''}
              </div>
            </div>`;
            prevType = `npc:${npcName}`;

        } else if (trimmed) {
            // 태그 없는 줄 — narr로 처리, 이탤릭 없음
            html += `<div style="font-size:14px;color:#5a5a7a;line-height:1.9;text-align:left;padding:7px 2px;">${esc(trimmed)}</div>`;
            prevType = 'narr';
        }
    }
    return html;
}

function renderMusicWidget(song) {
    if (!song || !song.title) return '';
    // 한국어 노래 감지 — lyricEn 자리에 한국어가 있으면 번역 줄 생략, 이탤릭 없음
    const isKorean = /[가-힣]/.test(song.lyricEn || '');
    const lyricHtml = song.lyricEn
        ? isKorean
            ? `<div style="font-size:13px;color:#2a2a3a;line-height:1.7;">${esc(song.lyricEn)}</div>`
            : `<div style="font-size:13px;color:#2a2a3a;font-style:italic;line-height:1.7;">${esc(song.lyricEn)}</div>
               ${song.lyricKo ? `<div style="font-size:12px;color:#9898b0;margin-top:3px;line-height:1.6;">${esc(song.lyricKo)}</div>` : ''}`
        : '';
    return `
    <div style="margin:18px 0 0;border-radius:16px;background:#f0f0f5;padding:12px 14px;box-shadow:${NEO_IN};">
      <div style="font-size:14px;font-weight:700;color:#2a2a3a;">${esc(song.title)}</div>
      <div style="font-size:11px;color:#9898b0;margin-top:1px;margin-bottom:7px;">${esc(song.artist || '')}</div>
      <div class="sc-wave-container" style="display:flex;align-items:center;justify-content:center;gap:2px;height:24px;margin-bottom:8px;">
        ${[4,6,11,17,22,22,17,12,8,4,4,4,8,12,17,22,22,17,11,6,4].map((h,i) => `<div class="sc-wave-bar" style="width:2px;height:${h}px;border-radius:99px;background:rgba(108,92,231,0.4);animation:scWave 1.2s ease-in-out infinite;animation-delay:${[0,.1,.2,.3,.35,.4,.45,.3,.2,.15,.1,.15,.2,.3,.45,.4,.35,.3,.2,.1,0][i]}s;"></div>`).join('')}
      </div>
      <div style="border-top:0.5px solid rgba(0,0,0,0.07);padding-top:9px;">${lyricHtml}</div>
    </div>`;
}

function renderCardHTML(card, tag, charName, userName) {
    return `
    <div style="background:#f0f0f5;border-radius:24px;overflow:hidden;">
      <div style="padding:24px 18px 0;">
        <div style="display:flex;justify-content:center;margin-bottom:14px;">
          <div style="width:68px;height:68px;border-radius:50%;background:#f0f0f5;box-shadow:${NEO_MD};display:flex;align-items:center;justify-content:center;font-size:28px;">${esc(card.icon||'✨')}</div>
        </div>
        <div style="text-align:center;margin-bottom:10px;">
          <div style="font-size:21px;font-weight:700;color:#2a2a3a;letter-spacing:-0.5px;line-height:1.35;">${esc(card.title)}</div>
          <div style="font-size:12px;color:#9898a8;margin-top:5px;">${esc(card.date)}${card.location ? ' · ' + esc(card.location) : ''}</div>
        </div>
        <div style="display:block;text-align:center;margin-bottom:16px;">
          <span style="display:inline-flex;align-items:center;border-radius:99px;padding:4px 13px;font-size:12px;font-weight:700;color:${esc(tag.color)};background:#f0f0f5;box-shadow:${NEO_XS};white-space:nowrap;margin:2px 3px;">${esc(tag.label)}</span>
          ${(card.vibes||[]).map(v=>`<span style="display:inline-flex;align-items:center;border-radius:99px;padding:4px 13px;font-size:12px;color:#7878a0;background:#f0f0f5;box-shadow:${NEO_XS};white-space:nowrap;margin:2px 3px;">${esc(v)}</span>`).join('')}
        </div>
        <div style="height:0.5px;background:rgba(0,0,0,0.07);"></div>
      </div>
      <div style="padding:8px 16px 16px;display:flex;flex-direction:column;gap:2px;">
        ${renderDescBubbles(card.descLines, charName, userName)}
        ${renderMusicWidget(card.song)}
      </div>
    </div>`;
}

function renderCardPreview(card) {
    const resultEl = document.getElementById('sc-result');
    const genBtn = document.getElementById('sc-gen-btn');
    const tag = TAGS[card.tag];
    resultEl.style.display = 'block';
    resultEl.innerHTML = `
    <div style="margin:0 0 14px;">
      <div style="font-size:12px;font-weight:700;color:#9898a8;letter-spacing:0.05em;text-transform:uppercase;margin-bottom:10px;">생성된 카드 미리보기</div>
      <div id="sc-card-preview-${card.id}">${renderCardHTML(card, tag, card.charName, card.userName)}</div>
      <div style="display:flex;gap:8px;margin-top:10px;">
        <button onclick="closeCreatePopup()" style="flex:1;padding:12px;border-radius:14px;border:none;background:#f0f0f5;font-size:13px;color:#2a2a3a;font-weight:500;cursor:pointer;font-family:inherit;box-shadow:${NEO_SM};">취소</button>
        <button onclick="retryGenerateCard()" style="flex:1;padding:12px;border-radius:14px;border:none;background:#f0f0f5;font-size:13px;color:#2a2a3a;font-weight:600;cursor:pointer;font-family:inherit;box-shadow:${NEO_SM};">다시 생성</button>
        <button onclick="saveCardToGallery(${card.id})" style="flex:1.5;padding:12px;border-radius:14px;border:none;background:#f0f0f5;font-size:13px;color:#6c5ce7;font-weight:700;cursor:pointer;font-family:inherit;box-shadow:${NEO_SM};">저장</button>
        <button onclick="saveCardAsImage('sc-card-preview-${card.id}')" style="flex:1.5;padding:12px;border-radius:14px;border:none;background:#f0f0f5;font-size:13px;color:#2a2a3a;font-weight:700;cursor:pointer;font-family:inherit;box-shadow:${NEO_SM};">이미지</button>
      </div>
    </div>`;
    genBtn.style.display = 'none';
    window._sc_pending_card = card;
}

function retryGenerateCard() {
    const resultEl = document.getElementById('sc-result');
    const genBtn = document.getElementById('sc-gen-btn');
    if (resultEl) { resultEl.style.display = 'none'; resultEl.innerHTML = ''; }
    if (genBtn) { genBtn.style.display = 'block'; genBtn.disabled = false; genBtn.textContent = '✨ AI로 카드 만들기'; }
    window._sc_pending_card = null;
}

function saveCardToGallery(id) {
    const card = window._sc_pending_card;
    if (!card) return;
    card.pinned = false;
    const cards = getCards();
    cards.unshift(card);
    saveCards(cards);
    toastr.success('갤러리에 저장됐어요! 📸');
    document.getElementById('sc-create-popup')?.remove();
    clearSelection();
}

function togglePin(cardId) {
    const cards = getCards();
    const card = cards.find(c => c.id === cardId);
    if (!card) return;
    const pinnedCount = cards.filter(c => c.pinned).length;
    if (!card.pinned && pinnedCount >= PIN_LIMIT) {
        toastr.warning(`핀은 최대 ${PIN_LIMIT}개까지 가능해요!`);
        return;
    }
    card.pinned = !card.pinned;
    saveCards(cards);
    injectMemoryPrompt();
    const pinBtn = document.getElementById(`sc-pin-${cardId}`);
    if (pinBtn) {
        pinBtn.textContent = card.pinned ? '📌' : '📍';
        pinBtn.title = card.pinned ? '핀 해제' : '핀 고정';
        pinBtn.style.boxShadow = card.pinned ? NEO_IN : NEO_XS;
    }
    const pinBadge = document.getElementById(`sc-pin-badge-${cardId}`);
    if (pinBadge) pinBadge.style.display = card.pinned ? 'inline' : 'none';
    toastr.success(card.pinned ? '📌 AI가 이 장면을 기억해요!' : '핀을 해제했어요');
}

function injectMemoryPrompt() {
    try {
        if (!ctx?.setExtensionPrompt) return;
        const charName = getCurrentCharName().split('_')[0];
        const pinnedCards = getCards().filter(c => c.pinned);
        const pinnedItems = getMemoryItems().filter(i => i.pinned);

        // 둘 다 없으면 프롬프트 비우기
        if (pinnedCards.length === 0 && pinnedItems.length === 0) {
            ctx.setExtensionPrompt('sc_memory', '', 1, 0);
            return;
        }

        let prompt = '';

        // 명장면 카드
        if (pinnedCards.length > 0) {
            prompt += `[${charName}와의 명장면 기억 - 총 ${pinnedCards.length}개]\n`;
            pinnedCards.forEach(card => {
                const tag = TAGS[card.tag] || { label: card.tag };
                prompt += `• ${card.title} (${tag.label}`;
                if (card.date) prompt += ` / ${card.date}`;
                if (card.location) prompt += ` · ${card.location}`;
                prompt += `)`;
                if (card.thought) prompt += `\n  └ ${card.thought}`;
                prompt += '\n';
            });
        }

        // 추억 아이템 — 압축 요약 (한 줄)
        if (pinnedItems.length > 0) {
            const itemSummary = pinnedItems
                .map(i => {
                    const meaning = i.meaning ? i.meaning.slice(0, 30).replace(/\n/g, ' ') : '';
                    return `${i.name}(${i.giver||''}${meaning ? ', ' + meaning : ''})`;
                })
                .join(' · ');
            prompt += `[추억 아이템] ${itemSummary}\n`;
        }

        ctx.setExtensionPrompt('sc_memory', prompt.trim(), 1, 0);
    } catch(e) { console.warn('[SC] injectMemoryPrompt 오류:', e); }
}

async function saveCardAsImage(targetId) {
    const el = document.getElementById(targetId);
    if (!el) { toastr.error('카드를 찾을 수 없어요.'); return; }

    // iOS/Android 감지 — 모바일은 html2canvas, PC는 dom-to-image-more
    const isMobile = /iPhone|iPad|iPod|Android/i.test(navigator.userAgent);

    // 파형 애니메이션 정지
    const waveBars = el.querySelectorAll('.sc-wave-bar');
    waveBars.forEach(bar => {
        bar.style.animationPlayState = 'paused';
        bar.style.animation = 'none';
        bar.style.transform = 'none';
        bar.style.opacity = '0.55';
    });

    // 렌더링 반영 대기
    await new Promise(r => requestAnimationFrame(() => requestAnimationFrame(r)));

    toastr.info('이미지 저장 중...');

    try {
        let dataUrl;

        if (isMobile) {
            // 모바일 — html2canvas (foreignObject 미지원 환경 대응)
            if (!window.html2canvas) {
                await new Promise((resolve, reject) => {
                    const script = document.createElement('script');
                    script.src = 'https://cdnjs.cloudflare.com/ajax/libs/html2canvas/1.4.1/html2canvas.min.js';
                    script.onload = resolve; script.onerror = reject;
                    document.head.appendChild(script);
                });
            }
            const canvas = await html2canvas(el, {
                backgroundColor: '#f0f0f5',
                scale: 3,
                useCORS: true,
                allowTaint: true,
                logging: false,
            });
            dataUrl = canvas.toDataURL('image/png');
        } else {
            // PC — dom-to-image-more (box-shadow 보존)
            if (!window.domtoimage) {
                await new Promise((resolve, reject) => {
                    const script = document.createElement('script');
                    script.src = 'https://cdnjs.cloudflare.com/ajax/libs/dom-to-image-more/3.4.0/dom-to-image-more.min.js';
                    script.onload = resolve; script.onerror = reject;
                    document.head.appendChild(script);
                });
            }
            dataUrl = await domtoimage.toPng(el, {
                bgcolor: '#f0f0f5',
                scale: 2,
                style: { borderRadius: '24px', overflow: 'hidden' },
            });
        }

        const link = document.createElement('a');
        link.download = `scene-capture-${Date.now()}.png`;
        link.href = dataUrl;
        link.click();
        toastr.success('이미지로 저장됐어요! 📸');

    } catch(e) {
        console.error(`[${EXT_NAME}] 이미지 저장 실패:`, e);
        toastr.error('이미지 저장 실패: ' + e.message);
    } finally {
        waveBars.forEach(bar => {
            bar.style.animationPlayState = '';
            bar.style.animation = '';
            bar.style.transform = '';
            bar.style.opacity = '';
        });
    }
}

function openGallery() {
    try {
        const existing = document.getElementById('sc-gallery-popup');
        if (existing) { existing.remove(); return; }
        const popup = document.createElement('div');
        popup.id = 'sc-gallery-popup';
        popup.style.cssText = 'position:fixed;top:0;left:0;width:100vw;height:100vh;height:100dvh;background:rgba(0,0,0,0.4);z-index:2147483647;display:flex;align-items:center;justify-content:center;padding:32px;';
        popup.innerHTML = `<div id="sc-gallery-inner">${renderGalleryMain()}</div>`;
        document.body.appendChild(popup);
        popup.addEventListener('click', e => { if (e.target === popup) popup.remove(); });
        popup.addEventListener('touchstart', e => { if (e.target === popup) popup.remove(); }, { passive: true });
    } catch(e) {
        console.error('[SC] openGallery 오류:', e);
        toastr.error('갤러리 오류: ' + e.message);
    }
}

function renderGalleryMain() {
    const cards = getCards();
    const counts = {};
    Object.keys(TAGS).forEach(k => counts[k] = 0);
    cards.forEach(c => { if (counts[c.tag] !== undefined) counts[c.tag]++; });
    return `
    <div style="padding:20px 20px 0;display:flex;align-items:flex-start;justify-content:space-between;margin-bottom:20px;">
      <div>
        <div style="font-size:23px;font-weight:700;color:#2a2a3a;">📸 명장면 갤러리</div>
        <div style="font-size:13px;color:#9898a8;margin-top:2px;">${getCurrentCharName().split('_')[0]}</div>
        <div style="font-size:12px;color:#9898a8;margin-top:1px;">저장된 장면 · 총 ${cards.length}개 · 핀 ${cards.filter(c=>c.pinned).length}/${PIN_LIMIT}</div>
      </div>
      <button onclick="document.getElementById('sc-gallery-popup').remove()" style="width:30px;height:30px;border-radius:50%;border:none;background:#f0f0f5;cursor:pointer;font-size:13px;color:#9898a8;box-shadow:${NEO_XS};">✕</button>
    </div>
    <div style="padding:0 16px;">
      <div style="font-size:12px;font-weight:700;color:#9898a8;letter-spacing:0.05em;text-transform:uppercase;margin-bottom:8px;padding-left:2px;">전체</div>
      <div style="display:flex;flex-direction:column;gap:8px;margin-bottom:20px;">
        <div onclick="renderFolderView('all')" style="border-radius:16px;background:#f0f0f5;padding:13px 16px;display:flex;align-items:center;gap:14px;cursor:pointer;box-shadow:${NEO_MD};">
          <div style="width:46px;height:46px;border-radius:13px;background:#eef0ff;display:flex;align-items:center;justify-content:center;font-size:22px;box-shadow:${NEO_SM};">🗂️</div>
          <div style="flex:1;"><div style="font-size:16px;font-weight:600;color:#2a2a3a;">전체 보기</div><div style="font-size:13px;color:#9898a8;margin-top:2px;">${cards.length}개의 장면</div></div>
          <div style="font-size:17px;color:#c0c0d0;">›</div>
        </div>
        <div onclick="renderMemoryItemsView()" style="border-radius:16px;background:#f0f0f5;padding:13px 16px;display:flex;align-items:center;gap:14px;cursor:pointer;box-shadow:${NEO_MD};">
          <div style="width:46px;height:46px;border-radius:13px;background:#fff8ee;display:flex;align-items:center;justify-content:center;font-size:22px;box-shadow:${NEO_SM};">🎁</div>
          <div style="flex:1;"><div style="font-size:16px;font-weight:600;color:#2a2a3a;">추억 아이템</div><div style="font-size:13px;color:#9898a8;margin-top:2px;">소중한 물건들의 기록</div></div>
          <div style="font-size:17px;color:#c0c0d0;">›</div>
        </div>
      </div>
      <div style="font-size:12px;font-weight:700;color:#9898a8;letter-spacing:0.05em;text-transform:uppercase;margin-bottom:8px;padding-left:2px;">카테고리</div>
      <div style="display:grid;grid-template-columns:repeat(4,1fr);gap:8px;padding-bottom:20px;">
        ${Object.entries(TAGS).map(([key, t]) => `
          <div onclick="renderFolderView('${key}')" style="border-radius:18px;background:#f0f0f5;padding:14px 8px 12px;display:flex;flex-direction:column;align-items:center;gap:6px;cursor:pointer;text-align:center;box-shadow:${NEO_MD};">
            <div style="width:46px;height:46px;border-radius:13px;background:${t.bg};display:flex;align-items:center;justify-content:center;font-size:22px;box-shadow:${NEO_SM};">${t.label.split(' ')[0]}</div>
            <div style="font-size:12px;font-weight:600;color:#2a2a3a;">${t.label.split(' ').slice(1).join(' ')}</div>
            <div style="font-size:11px;color:#9898a8;">${counts[key]}개</div>
          </div>`).join('')}
      </div>
    </div>`;
}

function renderFolderView(tag) {
    const inner = document.getElementById('sc-gallery-inner');
    const cards = getCards();
    const items = tag === 'all' ? cards : cards.filter(c => c.tag === tag);
    const tagInfo = TAGS[tag] || { label: '🗂️ 전체 보기' };
    const folderTitle = tag === 'all' ? '🗂️ 전체 보기' : tagInfo.label;
    inner.innerHTML = `
    <div style="padding:20px 20px 0;">
      <div onclick="reopenGalleryMain()" style="font-size:15px;color:#6c5ce7;font-weight:500;cursor:pointer;margin-bottom:4px;">‹ 뒤로</div>
      <div style="font-size:21px;font-weight:700;color:#2a2a3a;">${esc(folderTitle)}</div>
      <div style="font-size:13px;color:#9898a8;margin-top:2px;margin-bottom:16px;">${items.length}개의 장면</div>
    </div>
    <div style="padding:0 16px 20px;">
      ${items.length === 0 ? `<div style="text-align:center;padding:50px 20px;"><div style="font-size:40px;margin-bottom:10px;">🥺</div><div style="font-size:15px;color:#9898a8;">저장된 장면이 없어요</div></div>` :
        `<div style="display:flex;flex-direction:column;gap:10px;">${items.map(card => renderAccordionItem(card)).join('')}</div>`}
    </div>`;
}

function renderAccordionItem(card) {
    const tag = TAGS[card.tag] || { label: '', color: '#888', bg: '#f5f5f7' };
    const isPinned = !!card.pinned;
    return `
    <div style="border-radius:20px;background:#f0f0f5;overflow:visible;box-shadow:${NEO_MD};" id="sc-card-${card.id}">
      <div style="padding:13px 16px;display:flex;align-items:center;gap:12px;">
        <div onclick="toggleAccordion(${card.id})" style="width:44px;height:44px;border-radius:50%;flex-shrink:0;background:#f0f0f5;box-shadow:${NEO_SM};display:flex;align-items:center;justify-content:center;font-size:20px;cursor:pointer;">${esc(card.icon||'✨')}</div>
        <div onclick="toggleAccordion(${card.id})" style="flex:1;min-width:0;cursor:pointer;">
          <div style="display:flex;align-items:center;gap:5px;">
            <div style="font-size:15px;font-weight:600;color:#2a2a3a;white-space:nowrap;overflow:hidden;text-overflow:ellipsis;">${esc(card.title)}</div>
            <span id="sc-pin-badge-${card.id}" style="font-size:10px;padding:1px 5px;border-radius:99px;background:#6c5ce7;color:#fff;font-weight:700;flex-shrink:0;display:${isPinned ? 'inline' : 'none'};">📌</span>
          </div>
          <div style="font-size:12px;color:#9898a8;margin-top:2px;">${esc(card.date)}${card.location ? ' · ' + esc(card.location) : ''} · <span style="color:${esc(tag.color)};font-weight:500;">${esc(tag.label)}</span></div>
        </div>
        <button id="sc-pin-${card.id}" onclick="togglePin(${card.id})" title="${isPinned ? '핀 해제' : '핀 고정'}" style="width:30px;height:30px;border-radius:50%;border:none;background:#f0f0f5;cursor:pointer;font-size:14px;display:flex;align-items:center;justify-content:center;flex-shrink:0;box-shadow:${isPinned ? NEO_IN : NEO_XS};">${isPinned ? '📌' : '📍'}</button>
        <div onclick="toggleAccordion(${card.id})" class="sc-arr-${card.id}" style="font-size:17px;color:#c0c0d0;transition:transform 0.2s;flex-shrink:0;cursor:pointer;">›</div>
      </div>
      <div id="sc-body-${card.id}" style="display:none;border-top:0.5px solid rgba(0,0,0,0.06);">
        <div id="sc-card-body-${card.id}">${renderCardHTML(card, tag, card.charName || '', card.userName || '')}</div>
        <div style="padding:12px 16px 16px;display:flex;gap:8px;">
          <button onclick="saveCardAsImage('sc-card-body-${card.id}')" style="flex:1;padding:11px;border-radius:13px;border:none;background:#f0f0f5;font-size:13px;color:#2a2a3a;font-weight:600;cursor:pointer;box-shadow:${NEO_SM};">이미지</button>
          <button onclick="deleteCard(${card.id})" style="flex:1;padding:11px;border-radius:13px;border:none;background:#f0f0f5;font-size:13px;color:#2a2a3a;font-weight:600;cursor:pointer;box-shadow:${NEO_SM};">삭제</button>
        </div>
      </div>
    </div>`;
}

function toggleAccordion(id) {
    const body = document.getElementById(`sc-body-${id}`);
    const arr = document.querySelector(`.sc-arr-${id}`);
    if (!body) return;
    const isOpen = body.style.display !== 'none';
    document.querySelectorAll('[id^="sc-body-"]').forEach(b => b.style.display = 'none');
    document.querySelectorAll('[class*="sc-arr-"]').forEach(a => a.style.transform = '');
    if (!isOpen) { body.style.display = 'block'; if (arr) arr.style.transform = 'rotate(90deg)'; }
}

function deleteCard(id) {
    const cards = getCards().filter(c => c.id !== id);
    saveCards(cards);
    injectMemoryPrompt();
    document.getElementById(`sc-card-${id}`)?.remove();
    toastr.success('삭제됐어요!');
}

function reopenGalleryMain() {
    const inner = document.getElementById('sc-gallery-inner');
    if (inner) inner.innerHTML = renderGalleryMain();
}

function renderMemoryItemsView(mode, fileText, fileName) {
    const inner = document.getElementById('sc-gallery-inner');
    if (!inner) return;
    const memItems = getMemoryItems();
    const pinned   = memItems.filter(i => i.pinned);
    const unpinned = memItems.filter(i => !i.pinned);
    const charName = getCurrentCharName().split('_')[0];

    // 공통 CSS (블루그레이)
    const S = {
        bg:     '#dce3ec',
        card:   '#ffffff',
        panel:  '#e8eef5',
        title:  '#1a2232',
        sub:    '#8e9aaa',
        label:  '#8e9aaa',
        value:  '#1a2232',
        text:   '#3a4a5e',
        btn:    '#f0f4f8',
        btnPin: '#1a2232',
        btnPinTxt: '#e8eef5',
        shadow: '0 1px 3px rgba(30,50,80,0.07)',
        shadowOpen: '0 3px 10px rgba(30,50,80,0.1)',
    };

    function itemRowHTML(item) {
        return `
        <div id="mi-row-${item.id}" style="background:${S.card};border-radius:16px;overflow:hidden;cursor:pointer;box-shadow:${S.shadow};margin-bottom:6px;">
          <div onclick="toggleMemoryItem(${item.id})" style="display:flex;align-items:center;gap:13px;padding:13px 15px;">
            <div style="width:42px;height:42px;border-radius:12px;background:#f2f2f7;display:flex;align-items:center;justify-content:center;font-size:21px;flex-shrink:0;">${esc(item.emoji||'🎁')}</div>
            <div style="flex:1;min-width:0;">
              <div style="font-size:15px;font-weight:600;color:${S.title};margin-bottom:2px;white-space:nowrap;overflow:hidden;text-overflow:ellipsis;">${esc(item.name)}</div>
              <div style="font-size:12px;color:${S.sub};">${esc(item.giver||'')}</div>
            </div>
            <div style="display:flex;align-items:center;gap:7px;flex-shrink:0;">
              ${item.pinned ? `<div style="width:7px;height:7px;border-radius:50%;background:#b0bcd0;"></div>` : ''}
              <div id="mi-arr-${item.id}" style="font-size:15px;color:#b0bcd0;transition:transform 0.2s;">›</div>
            </div>
          </div>
          <div id="mi-panel-${item.id}" style="display:none;background:${S.panel};border-top:0.5px solid rgba(30,50,80,0.07);padding:13px 15px 15px;">
            <div style="margin-bottom:12px;">
              <div style="font-size:10px;color:${S.label};font-weight:700;letter-spacing:0.08em;text-transform:uppercase;margin-bottom:5px;">📅 날짜 · 📍 장소</div>
              <div style="font-size:13px;font-weight:600;color:${S.value};line-height:1.5;">${esc(item.date||'')}</div>
            </div>
            <div style="margin-bottom:13px;">
              <div style="font-size:10px;color:${S.label};font-weight:700;letter-spacing:0.08em;text-transform:uppercase;margin-bottom:5px;">💬 의미</div>
              <div style="font-size:13px;color:${S.text};line-height:1.8;">${esc(item.meaning||'')}</div>
            </div>
            <div style="display:flex;gap:7px;">
              <button onclick="deleteMemoryItem(${item.id})" style="flex:1;padding:11px;border-radius:12px;border:none;background:${S.btn};font-size:12px;font-weight:600;color:#3a4a5e;cursor:pointer;font-family:inherit;box-shadow:0 1px 3px rgba(30,50,80,0.1);">삭제</button>
              <button onclick="toggleMemoryItemPin(${item.id})" style="flex:1.3;padding:11px;border-radius:12px;border:none;background:${S.btnPin};color:${S.btnPinTxt};font-size:12px;font-weight:600;cursor:pointer;font-family:inherit;box-shadow:0 2px 8px rgba(26,34,50,0.2);">${item.pinned ? '📌 핀 해제' : '📌 핀 고정'}</button>
            </div>
          </div>
        </div>`;
    }

    const importBtn = `
    <div onclick="importMemoryItemsFromFile()" style="margin:0 0 14px;background:${S.card};border-radius:16px;padding:14px 16px;display:flex;align-items:center;gap:13px;cursor:pointer;box-shadow:${S.shadow};border:1.5px dashed rgba(30,50,80,0.15);">
      <div style="width:42px;height:42px;border-radius:12px;background:#f0f4f8;display:flex;align-items:center;justify-content:center;font-size:20px;flex-shrink:0;">📂</div>
      <div style="flex:1;">
        <div style="font-size:14px;font-weight:600;color:${S.title};">파일 불러오기</div>
        <div style="font-size:12px;color:${S.sub};margin-top:2px;">txt / json 파일로 아이템 일괄 추가</div>
      </div>
      <div style="font-size:15px;color:#b0bcd0;">›</div>
    </div>`;

    // 로딩 중
    if (mode === 'loading') {
        inner.innerHTML = `
        <div style="background:${S.bg};min-height:500px;">
          <div style="padding:24px 20px 16px;">
            <div onclick="reopenGalleryMain()" style="font-size:13px;color:${S.sub};margin-bottom:14px;cursor:pointer;">‹ 뒤로</div>
            <div style="font-size:26px;font-weight:700;color:${S.title};letter-spacing:-0.5px;margin-bottom:3px;">추억 아이템</div>
            <div style="font-size:13px;color:${S.sub};">${charName} · 분석 중...</div>
          </div>
          <div style="padding:0 16px;">
            <div style="background:${S.card};border-radius:16px;padding:14px 16px;margin-bottom:12px;box-shadow:${S.shadow};">
              <div style="font-size:13px;font-weight:600;color:${S.title};margin-bottom:4px;">🎁 AI가 아이템을 분석하고 있어요</div>
              <div style="font-size:12px;color:${S.sub};margin-bottom:10px;">${esc(fileName||'')} 처리 중...</div>
              <div style="background:#f0f4f8;border-radius:99px;height:6px;overflow:hidden;">
                <div id="mi-progress" style="height:100%;width:0%;background:#1a2232;border-radius:99px;transition:width 0.5s ease;"></div>
              </div>
            </div>
            ${[1,2,3].map(() => `
            <div style="background:${S.card};border-radius:16px;padding:13px 15px;display:flex;align-items:center;gap:12px;margin-bottom:6px;box-shadow:${S.shadow};">
              <div style="width:42px;height:42px;border-radius:12px;background:#e8eef5;flex-shrink:0;"></div>
              <div style="flex:1;display:flex;flex-direction:column;gap:7px;">
                <div style="height:14px;width:65%;border-radius:6px;background:#e8eef5;"></div>
                <div style="height:11px;width:40%;border-radius:6px;background:#e8eef5;"></div>
              </div>
            </div>`).join('')}
          </div>
        </div>`;
        // 프로그레스 애니메이션 후 실제 파싱
        let p = 0;
        const iv = setInterval(() => {
            p = Math.min(p + 15, 90);
            const bar = document.getElementById('mi-progress');
            if (bar) bar.style.width = p + '%';
            if (p >= 90) clearInterval(iv);
        }, 300);
        setTimeout(() => {
            const bar = document.getElementById('mi-progress');
            if (bar) bar.style.width = '100%';
            processMemoryItemsFile(fileText, fileName);
        }, 2200);
        return;
    }

    // 일반 뷰
    inner.innerHTML = `
    <div style="background:${S.bg};min-height:500px;">
      <div style="padding:24px 20px 16px;">
        <div onclick="reopenGalleryMain()" style="font-size:13px;color:${S.sub};margin-bottom:14px;cursor:pointer;">‹ 뒤로</div>
        <div style="font-size:26px;font-weight:700;color:${S.title};letter-spacing:-0.5px;margin-bottom:3px;">추억 아이템</div>
        <div style="font-size:13px;color:${S.sub};">${charName} · 총 ${memItems.length}개${pinned.length ? ' · 핀 ' + pinned.length + '개' : ''}</div>
      </div>
      <div style="padding:0 16px 24px;">
        ${importBtn}
        ${pinned.length > 0 ? `
          <div style="font-size:12px;font-weight:600;color:${S.sub};padding-left:4px;margin-bottom:8px;">📌 핀 고정</div>
          ${pinned.map(itemRowHTML).join('')}
          <div style="height:14px;"></div>
        ` : ''}
        <div style="font-size:12px;font-weight:600;color:${S.sub};padding-left:4px;margin-bottom:8px;">목록</div>
        ${memItems.length === 0 ? `
          <div style="text-align:center;padding:50px 20px;">
            <div style="font-size:40px;margin-bottom:12px;opacity:0.35;">🎁</div>
            <div style="font-size:14px;color:${S.sub};line-height:1.7;">아직 저장된 아이템이 없어요<br>파일을 불러오거나<br>카드 만들기에서 추출해보세요</div>
          </div>
        ` : unpinned.map(itemRowHTML).join('')}
      </div>
    </div>`;
}

function toggleMemoryItem(id) {
    const panel = document.getElementById('mi-panel-' + id);
    const arr   = document.getElementById('mi-arr-' + id);
    if (!panel) return;
    const isOpen = panel.style.display !== 'none';
    // 다른 패널 모두 닫기
    document.querySelectorAll('[id^="mi-panel-"]').forEach(p => p.style.display = 'none');
    document.querySelectorAll('[id^="mi-arr-"]').forEach(a => a.style.transform = '');
    if (!isOpen) {
        panel.style.display = 'block';
        if (arr) arr.style.transform = 'rotate(90deg)';
    }
}

function getMemoryItems() {
    try {
        const key = getCurrentCharKey();
        return ctx.extensionSettings[EXT_NAME]?.memoryItems?.[key] || [];
    } catch { return []; }
}

function saveMemoryItems(items) {
    try {
        const key = getCurrentCharKey();
        if (!ctx.extensionSettings[EXT_NAME].memoryItems) ctx.extensionSettings[EXT_NAME].memoryItems = {};
        ctx.extensionSettings[EXT_NAME].memoryItems[key] = items;
        ctx.saveSettingsDebounced();
    } catch(e) { console.error('[SC] memoryItems 저장 실패:', e); }
}

function deleteMemoryItem(id) {
    const items = getMemoryItems().filter(i => i.id !== id);
    saveMemoryItems(items);
    document.getElementById('mi-row-' + id)?.remove();
    toastr.success('삭제됐어요!');
}

function toggleMemoryItemPin(id) {
    const items = getMemoryItems();
    const item = items.find(i => i.id === id);
    if (!item) return;
    item.pinned = !item.pinned;
    saveMemoryItems(items);
    injectMemoryPrompt();
    renderMemoryItemsView();
    toastr.success(item.pinned ? '📌 AI가 이 아이템을 기억해요!' : '핀을 해제했어요');
}

async function extractMemoryItem() {
    const msgs = getSelectedMessages();
    if (!msgs.length) { toastr.warning('메시지를 선택해주세요!'); return; }
    const resultEl = document.getElementById('sc-item-result');
    if (!resultEl) return;
    resultEl.style.display = 'block';
    resultEl.innerHTML = `<div style="background:#f0f0f5;border-radius:14px;padding:14px;text-align:center;box-shadow:${NEO_IN};font-size:13px;color:#9898a8;">🎁 AI가 아이템을 분석하고 있어요...</div>`;
    try {
        const { generateRaw } = ctx;
        if (!generateRaw) throw new Error('generateRaw를 사용할 수 없습니다.');
        const conversation = msgs.map(m => `${m.name}: ${m.text}`).join('\n\n');
        const prompt = `아래 대화에서 기억할 만한 오브젝트(선물, 소품, 장소 등)를 하나 찾아서 반드시 아래 JSON 형식으로만 응답해줘. 다른 텍스트 없이 JSON만. 모든 필드는 반드시 한국어로 작성할 것.

{"emoji":"이모지1개","name":"아이템이름(한국어)","giver":"준사람→받은사람(없으면 빈문자열)","date":"날짜(YYYY-MM-DD 형식)","place":"장소","meaning":"이 오브젝트의 감정적 의미(2~3문장, 한국어)"}

=== 대화 ===
${conversation}`;
        const raw = await generateRaw({ systemPrompt: '오브젝트 추출 AI. JSON만 출력.', prompt, streaming: false });
        const cleaned = raw.replace(/```json|```/g, '').trim();
        const item = JSON.parse(cleaned);
        item.id = Date.now();
        item.pinned = false;
        item.date = item.date && item.place ? `${item.date} · ${item.place}` : (item.date || item.place || '');
        resultEl.innerHTML = `
        <div style="background:#f0f0f5;border-radius:14px;padding:14px;box-shadow:${NEO_MD};">
          <div style="display:flex;align-items:center;gap:12px;margin-bottom:12px;">
            <div style="width:48px;height:48px;border-radius:13px;background:#fff8ee;display:flex;align-items:center;justify-content:center;font-size:24px;flex-shrink:0;box-shadow:${NEO_SM};">${esc(item.emoji||'🎁')}</div>
            <div>
              <div style="font-size:15px;font-weight:700;color:#2a2a3a;">${esc(item.name||'')}</div>
              <div style="font-size:12px;color:#9898a8;margin-top:2px;">${esc(item.giver||'')}</div>
            </div>
          </div>
          <div style="height:0.5px;background:rgba(0,0,0,0.07);margin-bottom:12px;"></div>
          <div style="margin-bottom:9px;">
            <div style="font-size:10px;color:#9898a8;font-weight:700;letter-spacing:0.07em;text-transform:uppercase;margin-bottom:4px;">📅 날짜 · 📍 장소</div>
            <div style="font-size:13px;font-weight:600;color:#2a2a3a;">${esc(item.date||'')}</div>
          </div>
          <div style="margin-bottom:12px;">
            <div style="font-size:10px;color:#9898a8;font-weight:700;letter-spacing:0.07em;text-transform:uppercase;margin-bottom:4px;">💬 의미</div>
            <div style="font-size:13px;color:#5a5a7a;line-height:1.75;">${esc(item.meaning||'')}</div>
          </div>
          <div style="display:flex;gap:8px;">
            <button onclick="document.getElementById('sc-item-result').style.display='none'" style="flex:1;padding:10px;border-radius:12px;border:none;background:#f0f0f5;font-size:12px;font-weight:600;color:#7a706a;cursor:pointer;font-family:inherit;box-shadow:${NEO_SM};">다시 추출</button>
            <button onclick="saveMemoryItemFromExtract(${JSON.stringify(item).replace(/"/g,'&quot;')})" style="flex:1.3;padding:10px;border-radius:12px;border:none;background:#f0f0f5;font-size:12px;font-weight:600;color:#5a5278;cursor:pointer;font-family:inherit;box-shadow:${NEO_SM};">🎁 갤러리에 저장</button>
          </div>
        </div>`;
    } catch(e) {
        console.error('[SC] extractMemoryItem 오류:', e);
        resultEl.innerHTML = `<div style="background:#f0f0f5;border-radius:14px;padding:14px;text-align:center;font-size:13px;color:#9898a8;">추출 실패: ${esc(e.message)}</div>`;
    }
}

function saveMemoryItemFromExtract(item) {
    const items = getMemoryItems();
    items.unshift(item);
    saveMemoryItems(items);
    toastr.success('🎁 추억 아이템이 저장됐어요!');
    document.getElementById('sc-item-result').style.display = 'none';
}

function importMemoryItemsFromFile() {
    const input = document.createElement('input');
    input.type = 'file';
    input.accept = '.txt,.json';
    input.onchange = async (e) => {
        const file = e.target.files[0];
        if (!file) return;
        const text = await file.text();
        const inner = document.getElementById('sc-gallery-inner');
        if (!inner) return;
        // 로딩 상태 표시
        renderMemoryItemsView('loading', text, file.name);
    };
    input.click();
}

async function processMemoryItemsFile(rawText, fileName) {
    const inner = document.getElementById('sc-gallery-inner');
    if (!inner) return;

    // JSON인지 txt인지 판별
    let items = [];
    try {
        const parsed = JSON.parse(rawText);
        if (Array.isArray(parsed)) {
            items = parsed.map((p, i) => ({
                id: Date.now() + i,
                emoji: p.emoji || '🎁',
                name: p.name || '',
                giver: p.giver || '',
                date: p.date ? (p.place ? `${p.date} · ${p.place}` : p.date) : (p.place || ''),
                meaning: p.meaning || '',
                pinned: false,
            }));
            finishMemoryImport(items);
            return;
        }
    } catch(e) {
        // txt — AI로 파싱
    }

    // txt: AI 파싱
    try {
        const { generateRaw } = ctx;
        if (!generateRaw) throw new Error('generateRaw 없음');
        const prompt = `아래 텍스트에서 추억 아이템 목록을 파싱해서 JSON 배열로만 응답해줘. 다른 텍스트 없이 JSON만.

규칙:
- name, giver, place, meaning 모두 반드시 한국어로 작성 (영어 입력이어도 한국어로 번역)
- giver 형식: "준사람→받은사람" (예: 막스→시시, 시시→막스)
- emoji는 아이템 분위기에 맞는 이모지 1개

형식: [{"emoji":"이모지","name":"아이템이름(한국어)","giver":"준사람→받은사람(한국어이름)","date":"날짜(YYYY-MM-DD)","place":"장소(한국어)","meaning":"의미(한국어 2~3문장)"}]

=== 텍스트 ===
${rawText.slice(0, 3000)}`;
        const raw = await generateRaw({ systemPrompt: '아이템 파싱 AI. 모든 필드 한국어로. JSON 배열만 출력.', prompt, streaming: false });
        const cleaned = raw.replace(/```json|```/g, '').trim();
        const parsed = JSON.parse(cleaned);
        items = parsed.map((p, i) => ({
            id: Date.now() + i,
            emoji: p.emoji || '🎁',
            name: p.name || '',
            giver: p.giver || '',
            date: p.date ? (p.place ? `${p.date} · ${p.place}` : p.date) : (p.place || ''),
            meaning: p.meaning || '',
            pinned: false,
        }));
        finishMemoryImport(items);
    } catch(e) {
        toastr.error('파일 파싱 실패: ' + e.message);
        renderMemoryItemsView();
    }
}

function finishMemoryImport(newItems) {
    const existing = getMemoryItems();
    const merged = [...newItems, ...existing];
    saveMemoryItems(merged);
    toastr.success(`🎁 ${newItems.length}개 아이템이 추가됐어요!`);
    renderMemoryItemsView();
}

function injectStyles() {
    if (document.getElementById('sc-global-style')) return;
    const style = document.createElement('style');
    style.id = 'sc-global-style';
    style.textContent = `@keyframes scWave { 0%,100%{transform:scaleY(0.4);opacity:0.4} 50%{transform:scaleY(1);opacity:1} }`;
    document.head.appendChild(style);
}

window.selectTag = selectTag;
window.generateCard = generateCard;
window.saveCardToGallery = saveCardToGallery;
window.closeCreatePopup = closeCreatePopup;
window.retryGenerateCard = retryGenerateCard;
window.saveCardAsImage = saveCardAsImage;
window.renderFolderView = renderFolderView;
window.toggleAccordion = toggleAccordion;
window.deleteCard = deleteCard;
window.reopenGalleryMain = reopenGalleryMain;
window.togglePin = togglePin;
window.renderMemoryItemsView = renderMemoryItemsView;
window.toggleMemoryItem = toggleMemoryItem;
window.deleteMemoryItem = deleteMemoryItem;
window.toggleMemoryItemPin = toggleMemoryItemPin;
window.extractMemoryItem = extractMemoryItem;
window.saveMemoryItemFromExtract = saveMemoryItemFromExtract;
window.importMemoryItemsFromFile = importMemoryItemsFromFile;

jQuery(async () => { injectStyles(); await init(); });

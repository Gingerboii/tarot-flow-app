// Tarot Flow — Core Application Logic (Active Recall Edition)

const STORAGE_KEY = 'tarot_flow_state_v1';

const defaultState = {
  darkMode: false,
  learnMode: 'recall', // 'recall' | 'flip'
  includeReversed: false,
  recallStreak: 0,
  srs: {},
  journal: [],
  dailyLogs: []
};

let appState = loadState();

function loadState() {
  try {
    const raw = localStorage.getItem(STORAGE_KEY);
    if (!raw) return structuredClone(defaultState);
    const parsed = JSON.parse(raw);
    return {
      darkMode: Boolean(parsed.darkMode),
      learnMode: parsed.learnMode === 'flip' ? 'flip' : 'recall',
      includeReversed: Boolean(parsed.includeReversed),
      recallStreak: Number(parsed.recallStreak) || 0,
      srs: parsed.srs || {},
      journal: Array.isArray(parsed.journal) ? parsed.journal : [],
      dailyLogs: Array.isArray(parsed.dailyLogs) ? parsed.dailyLogs : []
    };
  } catch {
    return structuredClone(defaultState);
  }
}

function saveState() {
  try {
    localStorage.setItem(STORAGE_KEY, JSON.stringify(appState));
  } catch {
    // Ignore storage quota errors
  }
  updateHeaderMastery();
}

function getCardById(id) {
  return TAROT_CARDS.find((c) => c.id === Number(id));
}

function shuffleArray(arr) {
  const copy = [...arr];
  for (let i = copy.length - 1; i > 0; i--) {
    const j = Math.floor(Math.random() * (i + 1));
    [copy[i], copy[j]] = [copy[j], copy[i]];
  }
  return copy;
}

function escapeHtml(str) {
  return String(str || '')
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;');
}

function getMasteredCount() {
  return Object.values(appState.srs).filter((item) => item && item.level >= 3 && !item.weak).length;
}

function updateHeaderMastery() {
  const badge = document.getElementById('header-mastery-badge');
  if (badge) {
    badge.textContent = `จำแม่น ${getMasteredCount()}/78`;
  }
  const streakEl = document.getElementById('ar-streak-badge');
  if (streakEl) {
    streakEl.textContent = `🔥 ต่อเนื่อง ${appState.recallStreak || 0}`;
  }
}

function applyTheme() {
  document.body.classList.toggle('dark', appState.darkMode);
  const btn = document.getElementById('btn-theme-toggle');
  if (btn) btn.textContent = appState.darkMode ? '☀️' : '🌙';
}

// ================= SHARED MEMORY-FOCUSED UI HELPERS =================
function renderCardThumb(card, reversed = false, extraClass = 'w-full') {
  const url = getAuthenticRWSUrl(card);
  const revClass = reversed ? 'is-reversed' : '';
  const revBadge = reversed ? `<span class="reversed-badge">↻ หัวกลับ</span>` : '';
  return `
    <div class="tarot-frame frame-${card.suit} ${extraClass} cursor-pointer group" onclick="openCardModal(${card.id}, ${Boolean(reversed)})">
      ${revBadge}
      <img
        src="${url}"
        alt="${escapeHtml(card.nameEn)}"
        loading="lazy"
        class="tarot-img ${revClass}"
        onerror="handleTarotImgError(this, ${card.id})"
      />
    </div>
  `;
}

function renderCoreHookPill(shortHook) {
  return `
    <div class="core-hook-pill">
      <span class="text-base leading-none shrink-0 mt-0.5">💡</span>
      <span>${escapeHtml(shortHook)}</span>
    </div>
  `;
}

function renderKeywordChips(keywords, matchedList = []) {
  const normMatched = matchedList.map((m) => stripThaiFillers(normalizeBasic(m)));
  return `
    <div class="flex flex-wrap gap-1.5">
      ${keywords.map((kw) => {
        const cleanKw = stripThaiFillers(normalizeBasic(kw));
        const isHit = normMatched.some((m) => m && cleanKw && (m.includes(cleanKw) || cleanKw.includes(m)));
        return `<span class="kw-chip ${isHit ? 'kw-chip-matched' : ''}">${isHit ? '✓ ' : ''}#${escapeHtml(kw)}</span>`;
      }).join('')}
    </div>
  `;
}

function getSrsStatusBadge(cardId) {
  const s = appState.srs[cardId];
  if (!s) return `<span class="text-[10px] px-2 py-0.5 rounded-full surface-alt text-muted">ไพ่ใหม่</span>`;
  if (s.weak || s.level <= 1) {
    return `<span class="text-[10px] px-2 py-0.5 rounded-full bg-rose-500/15 text-rose-600 dark:text-rose-400 font-semibold">🔁 ต้องทวน</span>`;
  }
  if (s.level === 2) {
    return `<span class="text-[10px] px-2 py-0.5 rounded-full bg-amber-500/15 text-amber-600 dark:text-amber-400 font-semibold">🙂 พอจำได้</span>`;
  }
  return `<span class="text-[10px] px-2 py-0.5 rounded-full bg-emerald-500/15 text-emerald-600 dark:text-emerald-400 font-semibold">🌟 จำแม่น</span>`;
}

// ================= SMART KEYWORD & WORDING MATCHER =================
function normalizeBasic(str) {
  return String(str || '')
    .toLowerCase()
    .replace(/[#"'“”‘’()[\]{}!?,.;:/\\|•·\-_+=~`]/g, ' ')
    .replace(/\s+/g, ' ')
    .trim();
}

// Strip Thai grammatical nominalizers & filler words while keeping core meaning intact
function stripThaiFillers(str) {
  return normalizeBasic(str)
    .replace(/(?:การ|ความ|เรื่อง|สิ่ง|อย่าง|แบบ|เพื่อ|โดย|และ|หรือ|ของ|ใน|กับ|ที่|เป็น|มี|ได้|ให้)/g, '')
    .replace(/ๆ/g, '')
    .replace(/\s+/g, '')
    .trim();
}

// Count base characters (ignoring Thai combining vowels/tone marks) to avoid 1-char false matches
function baseCharCount(str) {
  return String(str || '').replace(/[\u0E31\u0E34-\u0E3A\u0E47-\u0E4E\s]/g, '').length;
}

function splitMeaningPhrases(text) {
  return String(text || '')
    .split(/[\s,/•·]+|(?:และ|หรือ|แต่|เพื่อ|จน|โดย)/)
    .map((s) => s.trim())
    .filter((s) => baseCharCount(s) >= 2);
}

function doesInputMatchConcept(rawNormInput, cleanCompactInput, userTokens, conceptStr) {
  const normC = normalizeBasic(conceptStr);
  const cleanC = stripThaiFillers(conceptStr);
  if (!cleanC || baseCharCount(cleanC) < 2) return false;

  // 1. User's cleaned input directly contains the cleaned target concept (e.g. "เริ่มต้นใหม่", "อิสระ", "อกหัก")
  if (baseCharCount(cleanC) >= 2 && cleanCompactInput.includes(cleanC)) {
    return true;
  }
  if (baseCharCount(normC) >= 2 && rawNormInput.includes(normC)) {
    return true;
  }

  // 2. Check individual user tokens against target concept
  for (const tok of userTokens) {
    const cleanTok = stripThaiFillers(tok);
    const bLen = baseCharCount(cleanTok);
    if (bLen < 2) continue;

    if (cleanTok === cleanC) return true;
    // If user typed a meaningful 3+ base-char root contained inside a longer keyword (e.g. "เริ่มต้น" in "เริ่มต้นใหม่", "ยุติธรรม", "สมบูรณ์")
    if (bLen >= 3 && cleanC.includes(cleanTok)) return true;
    // For 2-base-char roots (e.g. "รัก", "สุข", "พัก", "จบ", "ชนะ", "รอ"), allow prefix match on cleaned keyword
    if (bLen === 2 && cleanC.startsWith(cleanTok) && baseCharCount(cleanC) <= 5) return true;
  }

  return false;
}

function checkCardRecallAnswer(userInput, card, isReversed = false) {
  const rawTrimmed = String(userInput || '').trim();
  const rawNorm = normalizeBasic(rawTrimmed);
  const cleanCompact = stripThaiFillers(rawTrimmed);

  if (!rawTrimmed || baseCharCount(cleanCompact) < 2) {
    return {
      status: 'missed',
      isCorrect: false,
      matchedConcepts: [],
      userTyped: rawTrimmed,
      note: 'คำตอบสั้นเกินไป ลองพิมพ์คีย์เวิร์ดหลักอย่างน้อย 1 คำ'
    };
  }

  const userTokens = rawNorm.split(/\s+/).filter(Boolean);
  const matchedSet = new Set();

  // Build target pools for current orientation
  const uprightTargets = [
    ...card.keywords,
    ...splitMeaningPhrases(card.shortHook),
    ...splitMeaningPhrases(card.upright),
    ...((typeof CARD_EXTRA_TRIGGERS !== 'undefined' && CARD_EXTRA_TRIGGERS[card.id]) || [])
  ];

  const reversedTargets = [
    ...splitMeaningPhrases(card.reversed)
  ];

  const activeTargets = isReversed ? reversedTargets : uprightTargets;
  const activeCorpusText = isReversed
    ? `${card.reversed}`
    : `${card.keywords.join(' ')} ${card.shortHook} ${card.upright} ${((typeof CARD_EXTRA_TRIGGERS !== 'undefined' && CARD_EXTRA_TRIGGERS[card.id]) || []).join(' ')}`;
  const activeCorpusClean = stripThaiFillers(activeCorpusText);

  // Pass 1: Direct & root matching against active targets
  if (!isReversed) {
    card.keywords.forEach((kw) => {
      if (doesInputMatchConcept(rawNorm, cleanCompact, userTokens, kw)) {
        matchedSet.add(kw);
      }
    });
  }

  activeTargets.forEach((phrase) => {
    if (doesInputMatchConcept(rawNorm, cleanCompact, userTokens, phrase)) {
      matchedSet.add(phrase);
    }
  });

  // Pass 2: Explicit Thai Tarot Synonym Map (THAI_SYNONYMS) + Cluster Expansion
  const THAI_SYNONYMS = {
    'เริ่มต้น': ['ก้าวแรก', 'โอกาสใหม่', 'เปิดฉาก', 'ตั้งต้น', 'สิ่งใหม่', 'เริ่มใหม่'],
    'ก้าวแรก': ['เริ่มต้น', 'เริ่มใหม่', 'โอกาสใหม่'],
    'โอกาสใหม่': ['เริ่มต้น', 'เริ่มใหม่', 'ก้าวแรก'],
    'จบ': ['เปลี่ยนแปลง', 'สิ้นสุด', 'ตัดขาด', 'พลิกโฉม', 'เกิดใหม่'],
    'เปลี่ยนแปลง': ['จบ', 'สิ้นสุด', 'จุดเปลี่ยน', 'พลิกโฉม'],
    'สิ้นสุด': ['จบ', 'เปลี่ยนแปลง', 'ตัดขาด'],
    'รัก': ['ความรัก', 'ความรู้สึก', 'ความสัมพันธ์', 'คู่รัก', 'ใจตรงกัน', 'โรแมนติก'],
    'ความรู้สึก': ['รัก', 'ความรัก', 'ความสัมพันธ์', 'อารมณ์'],
    'ความสัมพันธ์': ['รัก', 'ความรัก', 'ความรู้สึก', 'คู่รัก', 'พาร์ทเนอร์'],
    'เงิน': ['มั่นคง', 'ทรัพย์สิน', 'ร่ำรวย', 'โชคลาภ', 'รายได้', 'การเงิน'],
    'มั่นคง': ['เงิน', 'ทรัพย์สิน', 'ฐานราก', 'ปลอดภัย'],
    'ทรัพย์สิน': ['เงิน', 'มั่นคง', 'มรดก', 'ร่ำรวย'],
    'คิดมาก': ['กังวล', 'เครียด', 'วิตกกังวล', 'นอนไม่หลับ', 'ระแวง'],
    'กังวล': ['คิดมาก', 'เครียด', 'วิตกกังวล', 'กลัว'],
    'เครียด': ['คิดมาก', 'กังวล', 'วิตกกังวล', 'ภาระหนัก'],
    'สำเร็จ': ['ชัยชนะ', 'สมหวัง', 'รุ่งโรจน์', 'ชนะ', 'บรรลุ'],
    'ชัยชนะ': ['สำเร็จ', 'สมหวัง', 'ชนะ', 'ก้าวหน้า'],
    'สมหวัง': ['สำเร็จ', 'ชัยชนะ', 'พึงพอใจ', 'แฮปปี้'],
    'พัก': ['พักผ่อน', 'หยุดรอ', 'ชะลอ', 'ฟื้นฟู', 'สงบ'],
    'รอ': ['หยุดรอ', 'ชะลอ', 'รอคอย', 'อดทน']
  };

  for (const [key, syns] of Object.entries(THAI_SYNONYMS)) {
    const group = [key, ...syns];
    const cardHasConcept = group.some((term) => {
      const cTerm = stripThaiFillers(term);
      return baseCharCount(cTerm) >= 2 && activeCorpusClean.includes(cTerm);
    });
    if (cardHasConcept) {
      const userHit = group.find((term) => doesInputMatchConcept(rawNorm, cleanCompact, userTokens, term));
      if (userHit) {
        const matchingCardKw = !isReversed && card.keywords.find((kw) => {
          const cKw = stripThaiFillers(kw);
          return group.some((g) => {
            const cg = stripThaiFillers(g);
            return cg && (cKw.includes(cg) || cg.includes(cKw));
          });
        });
        matchedSet.add(matchingCardKw || userHit);
      }
    }
  }

  if (typeof RECALL_SYNONYM_GROUPS !== 'undefined') {
    RECALL_SYNONYM_GROUPS.forEach((group) => {
      // Does this synonym cluster apply to this card's active orientation?
      const cardConceptInGroup = group.find((term) => {
        const cTerm = stripThaiFillers(term);
        return baseCharCount(cTerm) >= 2 && activeCorpusClean.includes(cTerm);
      });

      if (cardConceptInGroup) {
        // Did the user type any synonym in this cluster?
        const userHitTerm = group.find((term) =>
          doesInputMatchConcept(rawNorm, cleanCompact, userTokens, term)
        );
        if (userHitTerm) {
          // Map back to a card keyword if one matches the group, otherwise use the matched concept
          const matchingCardKw = !isReversed && card.keywords.find((kw) => {
            const cKw = stripThaiFillers(kw);
            return group.some((g) => {
              const cg = stripThaiFillers(g);
              return cg && (cKw.includes(cg) || cg.includes(cKw));
            });
          });
          matchedSet.add(matchingCardKw || userHitTerm);
        }
      }
    });
  }

  const matchedConcepts = Array.from(matchedSet).slice(0, 5);

  if (matchedConcepts.length > 0) {
    return {
      status: 'matched',
      isCorrect: true,
      matchedConcepts,
      userTyped: rawTrimmed,
      note: 'ตรงกับคีย์เวิร์ดและแก่นความหมายของไพ่!'
    };
  }

  // Pass 3: Check if Reversed card, did user accidentally type Upright meaning?
  if (isReversed) {
    const uprightCheck = checkCardRecallAnswer(rawTrimmed, card, false);
    if (uprightCheck.isCorrect) {
      return {
        status: 'partial',
        isCorrect: false,
        matchedConcepts: [],
        userTyped: rawTrimmed,
        note: 'ใกล้เคียงมาก! คุณพิมพ์ความหมาย "หัวตั้ง" ได้ถูกต้อง แต่รอบนี้ไพ่เป็น "↻ หัวกลับ"'
      };
    }
  }

  // Pass 4: Check loose 2-char stem overlap for gentle "ใกล้เคียง" vs "ยังไม่ตรง"
  const hasLooseOverlap = userTokens.some((tok) => {
    const ct = stripThaiFillers(tok);
    return baseCharCount(ct) >= 2 && activeCorpusClean.includes(ct);
  });

  return {
    status: hasLooseOverlap ? 'partial' : 'missed',
    isCorrect: false,
    matchedConcepts: [],
    userTyped: rawTrimmed,
    note: hasLooseOverlap
      ? 'เฉียดใกล้เคียงแล้ว! ลองล็อกจำประโยคสั้นๆ (Core Hook) ด้านล่างให้แม่นขึ้น'
      : 'ยังไม่ตรงกับคีย์เวิร์ดหลัก ลองเทียบสิ่งที่พิมพ์กับ Core Hook ด้านล่างดูนะ'
  };
}

// Expose globally for easy testing & inspection
window.checkCardRecallAnswer = checkCardRecallAnswer;

// ================= ELEMENTAL DIGNITIES & MACRO SCAN =================
function getDignityBetween(suitA, suitB) {
  if (suitA === 'major' || suitB === 'major') {
    return { type: 'major', label: '✨ มีไพ่ Major ขยายพลังให้เด่นชัด' };
  }
  if (suitA === suitB) {
    return { type: 'same', label: '🔥 ธาตุเดียวกันเสริมพลังเข้มข้น' };
  }
  const pair = [suitA, suitB].sort().join('+');
  if (pair === 'swords+wands') {
    return { type: 'friendly', label: '🤝 ไฟ + ลม (เสริมพลังมาก: ความคิดจุดไฟให้ลงมือทำ)' };
  }
  if (pair === 'cups+pentacles') {
    return { type: 'friendly', label: '🤝 น้ำ + ดิน (เสริมพลังมาก: อารมณ์หล่อเลี้ยงความมั่นคง)' };
  }
  if (pair === 'cups+wands') {
    return { type: 'clash', label: '⚡ ไฟ + น้ำ (ขัดแย้ง: อารมณ์กับแรงขับเคลื่อนปะทะกัน)' };
  }
  if (pair === 'pentacles+swords') {
    return { type: 'clash', label: '⚡ ลม + ดิน (ขัดแย้ง: คิดเยอะกับความจริงที่จับต้องได้)' };
  }
  return { type: 'neutral', label: '⚖️ ธาตุเป็นกลาง (อ่านประสานตามตำแหน่ง)' };
}

function analyzeMacroScan(drawnCards) {
  const total = drawnCards.length;
  let majorCount = 0;
  let reversedCount = 0;
  const suitCounts = { major: 0, wands: 0, cups: 0, swords: 0, pentacles: 0 };
  const numCounts = {};

  drawnCards.forEach(({ card, reversed }) => {
    suitCounts[card.suit] = (suitCounts[card.suit] || 0) + 1;
    if (card.suit === 'major') majorCount++;
    if (reversed) reversedCount++;
    if (card.suit !== 'major') {
      numCounts[card.numVal] = (numCounts[card.numVal] || 0) + 1;
    }
  });

  const minorCount = total - majorCount;
  const elementEntries = [
    { key: 'wands', name: 'ไฟ (ไม้เท้า)', count: suitCounts.wands },
    { key: 'cups', name: 'น้ำ (ถ้วย)', count: suitCounts.cups },
    { key: 'swords', name: 'ลม (ดาบ)', count: suitCounts.swords },
    { key: 'pentacles', name: 'ดิน (เหรียญ)', count: suitCounts.pentacles }
  ];
  const dominantEl = [...elementEntries].sort((a, b) => b.count - a.count)[0];
  const missingEls = elementEntries.filter((e) => e.count === 0).map((e) => e.name);
  const repeatedNums = Object.entries(numCounts)
    .filter(([, cnt]) => cnt >= 2)
    .map(([num, cnt]) => `เลข ${num} (${cnt} ใบ)`);

  const dignities = [];
  for (let i = 0; i < drawnCards.length - 1; i++) {
    const a = drawnCards[i].card;
    const b = drawnCards[i + 1].card;
    const d = getDignityBetween(a.suit, b.suit);
    if (d.type === 'friendly' || d.type === 'clash') {
      dignities.push(`ใบ ${i + 1}–${i + 2}: ${d.label}`);
    }
  }

  return {
    total,
    majorCount,
    minorCount,
    reversedCount,
    suitCounts,
    dominantEl,
    missingEls,
    repeatedNums,
    dignities
  };
}

function renderMacroScanBox(drawnCards) {
  const m = analyzeMacroScan(drawnCards);
  const ratioMsg = m.majorCount >= Math.ceil(m.total / 2)
    ? 'ไพ่ Major เด่น: สถานการณ์สำคัญระดับบทเรียนชีวิต/โชคชะตา'
    : 'ไพ่ Minor เด่น: เรื่องราวในชีวิตประจำวันที่เราควบคุมและปรับเปลี่ยนได้';

  return `
    <div class="surface-alt p-3.5 space-y-2 text-xs">
      <div class="font-semibold text-indigo-600 dark:text-indigo-400">🔍 Auto Macro Scan (ภาพรวมก่อนเจาะทีละใบ)</div>
      <div class="grid grid-cols-2 sm:grid-cols-4 gap-2">
        <div class="surface-card p-2 text-center">
          <div class="text-muted">Major : Minor</div>
          <div class="font-bold text-sm">${m.majorCount} : ${m.minorCount}</div>
        </div>
        <div class="surface-card p-2 text-center">
          <div class="text-muted">ธาตุเด่น</div>
          <div class="font-bold text-sm">${m.dominantEl.count > 0 ? m.dominantEl.name : 'เมเจอร์ล้วน'}</div>
        </div>
        <div class="surface-card p-2 text-center">
          <div class="text-muted">ไพ่หัวกลับ</div>
          <div class="font-bold text-sm">${m.reversedCount} / ${m.total} ใบ</div>
        </div>
        <div class="surface-card p-2 text-center">
          <div class="text-muted">เลขซ้ำ</div>
          <div class="font-bold text-sm">${m.repeatedNums.length ? m.repeatedNums.join(', ') : 'ไม่มี'}</div>
        </div>
      </div>
      <p class="text-muted">• ${ratioMsg}</p>
      ${m.missingEls.length ? `<p class="text-muted">• ธาตุที่หายไป: ${m.missingEls.join(', ')}</p>` : ''}
      ${m.dignities.length ? `<p class="text-muted">• ปฏิกิริยาธาตุ: ${m.dignities.join(' | ')}</p>` : ''}
    </div>
  `;
}

// ================= CARD DETAIL MODAL =================
function openCardModal(cardId, reversed = false) {
  const card = getCardById(cardId);
  if (!card) return;
  const meta = SUIT_META[card.suit];
  const modal = document.getElementById('card-modal');
  const container = document.getElementById('card-modal-container');
  const body = document.getElementById('card-modal-body');

  container.className = `elem-card elem-card-${card.suit} w-full max-w-lg max-h-[88vh] overflow-y-auto p-5 sm:p-6 space-y-4 relative`;

  const url = getAuthenticRWSUrl(card);
  const revClass = reversed ? 'is-reversed' : '';
  const revBadge = reversed ? `<span class="reversed-badge">↻ หัวกลับ</span>` : '';

  body.innerHTML = `
    <div class="flex flex-col sm:flex-row gap-5 items-center sm:items-start">
      <div class="tarot-frame frame-${card.suit} w-40 sm:w-44 shrink-0">
        ${revBadge}
        <img src="${url}" alt="${escapeHtml(card.nameEn)}" class="tarot-img ${revClass}" onerror="handleTarotImgError(this, ${card.id})" />
      </div>
      <div class="space-y-2.5 text-center sm:text-left flex-1 min-w-0">
        <div class="flex items-center justify-center sm:justify-start gap-2 flex-wrap">
          <span class="inline-block text-[11px] font-semibold px-2.5 py-0.5 rounded-full ${meta.badgeClass}">
            ${meta.label} • ธาตุ${meta.element}
          </span>
          ${getSrsStatusBadge(card.id)}
        </div>
        <div>
          <h3 class="font-bold text-lg sm:text-xl leading-snug">${escapeHtml(card.nameTh)}</h3>
          <p class="font-mystic text-xs text-muted mt-0.5">${escapeHtml(card.nameEn)}</p>
        </div>

        ${renderCoreHookPill(card.shortHook)}

        <div class="flex justify-center sm:justify-start pt-0.5">
          ${renderKeywordChips(card.keywords)}
        </div>
      </div>
    </div>

    <div class="space-y-2.5 text-xs sm:text-sm pt-1">
      <div class="surface-alt p-3.5 ${!reversed ? 'ring-1 ring-indigo-500/40' : ''}">
        <div class="font-semibold mb-1">⬆️ ความหมายหัวตั้ง (Upright)</div>
        <p class="text-muted">${escapeHtml(card.upright)}</p>
      </div>
      <div class="surface-alt p-3.5 ${reversed ? 'ring-1 ring-rose-500/50' : ''}">
        <div class="font-semibold mb-1 text-rose-600 dark:text-rose-400">↻ ความหมายหัวกลับ (Reversed)</div>
        <p class="text-muted">${escapeHtml(card.reversed)}</p>
      </div>
      <div class="surface-alt p-3.5">
        <div class="font-semibold mb-1">👁️ จุดสังเกตภาพ (Visual Anchoring)</div>
        <p class="text-muted">${escapeHtml(card.visualCue)}</p>
      </div>
      <div class="surface-alt p-3.5">
        <div class="font-semibold mb-1">🧠 ทริคช่วยจำ (Memory Trick)</div>
        <p class="text-muted">${escapeHtml(card.memoryTrick)}</p>
      </div>
      <div class="grid grid-cols-1 sm:grid-cols-3 gap-2">
        <div class="surface-alt p-3">
          <div class="font-semibold mb-0.5">💼 การงาน</div>
          <p class="text-xs text-muted">${escapeHtml(card.contexts.work)}</p>
        </div>
        <div class="surface-alt p-3">
          <div class="font-semibold mb-0.5">💕 ความรัก</div>
          <p class="text-xs text-muted">${escapeHtml(card.contexts.love)}</p>
        </div>
        <div class="surface-alt p-3">
          <div class="font-semibold mb-0.5">💰 การเงิน</div>
          <p class="text-xs text-muted">${escapeHtml(card.contexts.money)}</p>
        </div>
      </div>
    </div>
  `;

  modal.classList.remove('hidden');
  modal.classList.add('flex');
}

function closeCardModal() {
  const modal = document.getElementById('card-modal');
  modal.classList.add('hidden');
  modal.classList.remove('flex');
}

// ================= TAB 1: LEARN & MEMORIZE (ACTIVE RECALL + FLASHCARDS) =================
let currentFlashcard = null;
let currentFlashcardReversed = false;
let isFlashcardFlipped = false;
let recallEvalResult = null; // null when waiting for user input, object after checking/skipping
let lastRecallSubmitTs = 0;

function syncLearnModeControls() {
  const isRecall = appState.learnMode !== 'flip';
  document.getElementById('btn-mode-recall').classList.toggle('active', isRecall);
  document.getElementById('btn-mode-flip').classList.toggle('active', !isRecall);

  document.getElementById('active-recall-panel').classList.toggle('hidden', !isRecall);
  document.getElementById('flip-card-panel').classList.toggle('hidden', isRecall);

  const upBtn = document.getElementById('btn-orient-upright');
  const revBtn = document.getElementById('btn-orient-reversed');
  if (!appState.includeReversed) {
    upBtn.className = 'px-2.5 py-1 rounded-md text-[11px] font-semibold bg-indigo-600 text-white transition';
    revBtn.className = 'px-2.5 py-1 rounded-md text-[11px] font-medium text-muted transition';
  } else {
    revBtn.className = 'px-2.5 py-1 rounded-md text-[11px] font-semibold bg-indigo-600 text-white transition';
    upBtn.className = 'px-2.5 py-1 rounded-md text-[11px] font-medium text-muted transition';
  }
}

function setLearnMode(mode) {
  appState.learnMode = mode === 'flip' ? 'flip' : 'recall';
  saveState();
  syncLearnModeControls();
  renderLearnCardViews(mode === 'recall');
}

function setIncludeReversed(flag) {
  appState.includeReversed = Boolean(flag);
  saveState();
  syncLearnModeControls();
  pickNextFlashcard(false);
}

function getFlashcardPool() {
  const filter = document.getElementById('fc-suit-filter').value;
  let pool = [...TAROT_CARDS];
  if (filter === 'weak') {
    const weakPool = pool.filter((c) => {
      const s = appState.srs[c.id];
      return !s || s.weak || s.level < 3;
    });
    pool = weakPool.length ? weakPool : pool;
  } else if (filter !== 'all') {
    pool = pool.filter((c) => c.suit === filter);
  }
  return pool;
}

function pickNextFlashcard(autoFocusInput = false) {
  const pool = getFlashcardPool();
  const now = Date.now();
  const due = pool.filter((c) => {
    const s = appState.srs[c.id];
    return !s || s.weak || (s.nextReview || 0) <= now;
  });

  // Avoid picking the exact same card twice in a row when pool > 1
  let candidates = due.length ? due : pool;
  if (currentFlashcard && candidates.length > 1) {
    candidates = candidates.filter((c) => c.id !== currentFlashcard.id);
  }

  const chosen = candidates[Math.floor(Math.random() * candidates.length)] || pool[0] || TAROT_CARDS[0];
  currentFlashcard = chosen;
  currentFlashcardReversed = appState.includeReversed ? Math.random() < 0.35 : false;
  isFlashcardFlipped = false;
  recallEvalResult = null;

  document.getElementById('fc-queue-info').textContent = `รอทบทวน: ${due.length}/${pool.length} ใบ`;
  renderLearnCardViews(autoFocusInput);
}

function renderLearnCardViews(autoFocusInput = false) {
  renderActiveRecallCard(autoFocusInput);
  renderFlashcard();
}

function renderFullMeaningBreakdown(card, isReversed = false) {
  return `
    <div class="meaning-breakdown-card space-y-3 text-xs">
      <div class="font-bold text-xs sm:text-sm text-indigo-600 dark:text-indigo-400">
        📖 ความหมายเจาะลึกครบทุกด้าน
      </div>

      <!-- 1. Upright & Reversed Meanings -->
      <div class="space-y-2">
        <div class="surface-alt p-3 space-y-1 ${!isReversed ? 'ring-2 ring-indigo-500/45 bg-indigo-500/5' : ''}">
          <div class="flex items-center justify-between gap-2">
            <span class="font-semibold">⬆️ ความหมายหัวตั้ง (Upright)</span>
            ${!isReversed ? '<span class="text-[10px] px-2 py-0.5 rounded-full bg-indigo-600 text-white font-semibold">กำลังฝึกใบนี้</span>' : ''}
          </div>
          <p class="text-muted leading-relaxed">${escapeHtml(card.upright)}</p>
        </div>

        <div class="surface-alt p-3 space-y-1 ${isReversed ? 'ring-2 ring-rose-500/50 bg-rose-500/5' : ''}">
          <div class="flex items-center justify-between gap-2">
            <span class="font-semibold text-rose-600 dark:text-rose-400">↻ ความหมายหัวกลับ (Reversed)</span>
            ${isReversed ? '<span class="text-[10px] px-2 py-0.5 rounded-full bg-rose-600 text-white font-semibold">กำลังฝึกใบนี้</span>' : ''}
          </div>
          <p class="text-muted leading-relaxed">${escapeHtml(card.reversed)}</p>
        </div>
      </div>

      <!-- 2. Life Contexts -->
      <div class="space-y-1.5">
        <div class="font-semibold text-xs">🌐 เจาะลึกรายด้าน (Life Contexts)</div>
        <div class="grid grid-cols-1 sm:grid-cols-3 gap-2">
          <div class="context-mini-card space-y-1">
            <div class="font-semibold text-xs">💼 การงาน</div>
            <p class="text-muted leading-relaxed">${escapeHtml(card.contexts.work)}</p>
          </div>
          <div class="context-mini-card space-y-1">
            <div class="font-semibold text-xs">❤️ ความรัก</div>
            <p class="text-muted leading-relaxed">${escapeHtml(card.contexts.love)}</p>
          </div>
          <div class="context-mini-card space-y-1">
            <div class="font-semibold text-xs">💰 การเงิน</div>
            <p class="text-muted leading-relaxed">${escapeHtml(card.contexts.money)}</p>
          </div>
        </div>
      </div>

      <!-- 3. Visual Decoding & Memory Trick -->
      <div class="p-3 rounded-xl bg-indigo-500/10 border border-indigo-500/20 space-y-2">
        <div>
          <div class="font-semibold text-indigo-600 dark:text-indigo-400 mb-0.5">👁️ ถอดรหัสภาพ 1909 RWS:</div>
          <p class="text-muted leading-relaxed">${escapeHtml(card.visualCue)}</p>
        </div>
        <div class="border-t border-indigo-500/15 pt-2">
          <div class="font-semibold text-indigo-600 dark:text-indigo-400 mb-0.5">🧠 ทริคจำแม่น:</div>
          <p class="text-muted leading-relaxed">${escapeHtml(card.memoryTrick)}</p>
        </div>
      </div>
    </div>
  `;
}

// --- Active Recall Typing View ---
function renderActiveRecallCard(autoFocusInput = false) {
  const panel = document.getElementById('active-recall-panel');
  if (!panel || !currentFlashcard) return;

  const card = currentFlashcard;
  const meta = SUIT_META[card.suit];
  const url = getAuthenticRWSUrl(card);
  const revClass = currentFlashcardReversed ? 'is-reversed' : '';
  const revBadge = currentFlashcardReversed ? `<span class="reversed-badge">↻ หัวกลับ</span>` : '';
  const orientPrompt = currentFlashcardReversed
    ? `<span class="px-2.5 py-0.5 rounded-full text-[11px] font-semibold bg-rose-500/15 text-rose-600 dark:text-rose-400">โจทย์: พิมพ์ความหมาย ↻ หัวกลับ</span>`
    : `<span class="px-2.5 py-0.5 rounded-full text-[11px] font-semibold bg-emerald-500/15 text-emerald-700 dark:text-emerald-300">โจทย์: พิมพ์ความหมาย ⬆️ หัวตั้ง</span>`;

  let interactionHtml = '';

  if (!recallEvalResult) {
    interactionHtml = `
      <div class="space-y-2.5 pt-1">
        <div class="relative">
          <input
            id="ar-input"
            type="text"
            autocomplete="off"
            placeholder="พิมพ์ความหมายสั้นๆ หรือคีย์เวิร์ดของไพ่ใบนี้..."
            class="recall-input"
          />
        </div>
        <div class="flex gap-2">
          <button id="btn-check-recall" type="button" onclick="submitActiveRecall()" class="flex-1 py-2.5 px-4 rounded-xl bg-indigo-600 hover:bg-indigo-700 text-white font-semibold text-xs sm:text-sm transition shadow-sm">
            ✨ ตรวจคำตอบ (Enter)
          </button>
          <button id="btn-skip-recall" type="button" onclick="skipActiveRecall()" class="py-2.5 px-3.5 rounded-xl surface-alt hover:opacity-85 text-xs font-medium text-muted transition shrink-0">
            ข้าม / ดูเฉลย
          </button>
        </div>
      </div>
    `;
  } else {
    const res = recallEvalResult;
    if (res.isCorrect) {
      interactionHtml = `
        <div class="recall-success-box space-y-3">
          <div class="flex items-start justify-between gap-2">
            <div>
              <div class="font-bold text-sm text-emerald-700 dark:text-emerald-400">✅ จำแม่นตรงจุด! (+1 ระดับความแม่นยำ)</div>
              <div class="text-xs text-muted mt-0.5">คุณพิมพ์: “<span class="font-semibold text-[color:var(--text)]">${escapeHtml(res.userTyped)}</span>”</div>
            </div>
            ${getSrsStatusBadge(card.id)}
          </div>

          <div class="space-y-1">
            <div class="text-[11px] font-semibold text-emerald-700 dark:text-emerald-400">🎯 คีย์เวิร์ด/แนวคิดที่คุณจับได้ตรง:</div>
            <div class="flex flex-wrap gap-1.5">
              ${res.matchedConcepts.map((mc) => `<span class="kw-chip kw-chip-matched">✓ ${escapeHtml(mc)}</span>`).join('')}
            </div>
          </div>

          ${renderCoreHookPill(card.shortHook)}
          ${renderKeywordChips(card.keywords, res.matchedConcepts)}

          ${renderFullMeaningBreakdown(card, currentFlashcardReversed)}

          <div class="flex gap-2 pt-1">
            <button id="btn-next-recall" type="button" onclick="pickNextFlashcard(true)" class="flex-1 py-2.5 px-4 rounded-xl bg-emerald-600 hover:bg-emerald-700 text-white font-semibold text-xs sm:text-sm transition shadow-sm">
              ไพ่ใบถัดไป → (กด Enter)
            </button>
            <button type="button" onclick="openCardModal(${card.id}, ${currentFlashcardReversed})" class="py-2.5 px-3 rounded-xl surface-card text-xs font-medium shrink-0">
              🔍 ดูครบทุกด้าน
            </button>
          </div>
        </div>
      `;
    } else {
      const headerLabel = res.skipped
        ? '👀 เปิดดูเฉลยเพื่อบันทึกเข้าความจำ (จัดเข้าคิวทบทวนซ้ำ)'
        : res.status === 'partial'
          ? `💡 ${escapeHtml(res.note)}`
          : '🌱 ยังไม่ตรงคีย์เวิร์ดหลัก — เทียบช่องว่างความจำด้านล่างเลย!';

      interactionHtml = `
        <div class="recall-gap-box space-y-3">
          <div class="flex items-start justify-between gap-2">
            <div class="font-bold text-xs sm:text-sm text-amber-700 dark:text-amber-300">${headerLabel}</div>
            ${getSrsStatusBadge(card.id)}
          </div>

          <!-- Side-by-side comparison so brain immediately spots the gap -->
          <div class="grid grid-cols-1 sm:grid-cols-2 gap-2.5 text-xs">
            <div class="surface-card p-3 space-y-1">
              <div class="text-[11px] font-semibold text-muted">⌨️ สิ่งที่คุณพิมพ์:</div>
              <div class="font-medium ${res.skipped ? 'italic text-muted' : ''}">
                ${res.skipped ? '— ข้ามเพื่อดูเฉลย —' : `“${escapeHtml(res.userTyped)}”`}
              </div>
            </div>
            <div class="surface-card p-3 space-y-1.5 border-indigo-500/30">
              <div class="text-[11px] font-semibold text-indigo-600 dark:text-indigo-400">💡 คีย์เวิร์ดจำสั้นๆ (Core Hook):</div>
              <div class="font-semibold leading-snug">${escapeHtml(card.shortHook)}</div>
            </div>
          </div>

          ${renderKeywordChips(card.keywords)}

          ${renderFullMeaningBreakdown(card, currentFlashcardReversed)}

          <div class="flex flex-wrap gap-2 pt-1">
            <button id="btn-next-recall" type="button" onclick="pickNextFlashcard(true)" class="flex-1 py-2.5 px-4 rounded-xl bg-indigo-600 hover:bg-indigo-700 text-white font-semibold text-xs sm:text-sm transition shadow-sm">
              เข้าใจแล้ว • ไพ่ใบถัดไป → (Enter)
            </button>
            ${!res.skipped ? `
              <button type="button" onclick="overrideRecallAsCorrect()" class="py-2.5 px-3 rounded-xl surface-card text-xs font-medium text-emerald-600 dark:text-emerald-400 hover:opacity-85 shrink-0" title="หากคำตอบของคุณความหมายตรงแต่ใช้คำต่างกัน">
                ✓ นับว่าจำได้
              </button>
            ` : ''}
            <button type="button" onclick="openCardModal(${card.id}, ${currentFlashcardReversed})" class="py-2.5 px-3 rounded-xl surface-card text-xs font-medium shrink-0">
              🔍 ดูเต็ม
            </button>
          </div>
        </div>
      `;
    }
  }

  panel.innerHTML = `
    <div class="elem-card elem-card-${card.suit} p-4 sm:p-6 space-y-4">
      <!-- Top Bar: Suit + Orientation + SRS Badge -->
      <div class="flex items-center justify-between gap-2 flex-wrap">
        <div class="flex items-center gap-1.5 flex-wrap">
          <span class="px-2.5 py-0.5 rounded-full text-xs font-semibold ${meta.badgeClass}">
            ${meta.label} • ธาตุ${meta.element}
          </span>
          ${orientPrompt}
        </div>
        ${getSrsStatusBadge(card.id)}
      </div>

      <!-- Card Artwork + Card Title + Visual Anchoring Hint -->
      <div class="flex flex-col sm:flex-row items-center gap-5 py-1">
        <div class="tarot-frame frame-${card.suit} w-40 sm:w-44 shrink-0" onclick="if(recallEvalResult) openCardModal(${card.id}, ${currentFlashcardReversed})">
          ${revBadge}
          <img src="${url}" alt="${escapeHtml(card.nameEn)}" class="tarot-img ${revClass}" onerror="handleTarotImgError(this, ${card.id})" />
        </div>

        <div class="flex-1 space-y-3 text-center sm:text-left w-full">
          <div>
            <h2 class="font-bold text-lg sm:text-xl leading-snug">
              ${escapeHtml(card.nameTh)}
              ${currentFlashcardReversed ? '<span class="text-rose-500 text-sm font-semibold">(↻ หัวกลับ)</span>' : ''}
            </h2>
            <p class="font-mystic text-xs sm:text-sm text-muted mt-0.5">${escapeHtml(card.nameEn)}</p>
          </div>

          <div class="surface-alt p-3.5 text-left space-y-1">
            <div class="text-[11px] font-semibold text-indigo-600 dark:text-indigo-400">
              👁️ Visual Anchoring Hint — สังเกตสัญลักษณ์บนหน้าไพ่:
            </div>
            <p class="text-xs text-muted leading-relaxed">${escapeHtml(card.visualCue)}</p>
          </div>
        </div>
      </div>

      ${interactionHtml}
    </div>
  `;

  // Wire up Enter key on input when waiting for answer
  const inputEl = document.getElementById('ar-input');
  if (inputEl) {
    inputEl.addEventListener('keydown', (e) => {
      if (e.key === 'Enter') {
        e.preventDefault();
        e.stopPropagation();
        submitActiveRecall();
      }
    });
    if (autoFocusInput) {
      setTimeout(() => inputEl.focus(), 40);
    }
  }
}

function submitActiveRecall() {
  if (!currentFlashcard || recallEvalResult) return;
  const inputEl = document.getElementById('ar-input');
  const typed = inputEl ? inputEl.value.trim() : '';
  if (!typed) {
    if (inputEl) inputEl.focus();
    return;
  }

  const evalRes = checkCardRecallAnswer(typed, currentFlashcard, currentFlashcardReversed);
  recallEvalResult = evalRes;

  const now = Date.now();
  const prev = appState.srs[currentFlashcard.id] || { level: 0, weak: false, nextReview: now };

  if (evalRes.isCorrect) {
    appState.recallStreak = (appState.recallStreak || 0) + 1;
    const boostedLevel = (prev.level >= 2 || evalRes.matchedConcepts.length >= 2) ? 3 : 2;
    const daysOut = boostedLevel >= 3 ? 4 : 1;
    appState.srs[currentFlashcard.id] = {
      level: boostedLevel,
      weak: false,
      nextReview: now + daysOut * 24 * 60 * 60 * 1000
    };
  } else {
    appState.recallStreak = 0;
    appState.srs[currentFlashcard.id] = {
      level: 1,
      weak: true,
      nextReview: now + 10 * 60 * 1000
    };
  }

  lastRecallSubmitTs = Date.now();
  saveState();
  renderActiveRecallCard(false);
}

function skipActiveRecall() {
  if (!currentFlashcard || recallEvalResult) return;
  recallEvalResult = {
    status: 'missed',
    isCorrect: false,
    skipped: true,
    matchedConcepts: [],
    userTyped: ''
  };
  appState.recallStreak = 0;
  appState.srs[currentFlashcard.id] = {
    level: 1,
    weak: true,
    nextReview: Date.now() + 10 * 60 * 1000
  };
  lastRecallSubmitTs = Date.now();
  saveState();
  renderActiveRecallCard(false);
}

function overrideRecallAsCorrect() {
  if (!currentFlashcard || !recallEvalResult) return;
  const now = Date.now();
  const prev = appState.srs[currentFlashcard.id] || { level: 1 };
  const boostedLevel = prev.level >= 2 ? 3 : 2;
  appState.recallStreak = (appState.recallStreak || 0) + 1;
  appState.srs[currentFlashcard.id] = {
    level: boostedLevel,
    weak: false,
    nextReview: now + (boostedLevel === 3 ? 4 : 1) * 24 * 60 * 60 * 1000
  };
  recallEvalResult = {
    ...recallEvalResult,
    status: 'matched',
    isCorrect: true,
    matchedConcepts: [currentFlashcard.keywords[0]]
  };
  lastRecallSubmitTs = Date.now();
  saveState();
  renderActiveRecallCard(false);
}

// --- Classic 3D Flip Flashcard View ---
function renderFlashcard() {
  if (!currentFlashcard) return;
  const card = currentFlashcard;
  const meta = SUIT_META[card.suit];
  const flipEl = document.getElementById('fc-flip-inner');
  if (!flipEl) return;
  flipEl.classList.toggle('is-flipped', isFlashcardFlipped);

  const front = document.getElementById('fc-front');
  const back = document.getElementById('fc-back');

  front.className = `flip-face elem-card elem-card-${card.suit} p-5 flex flex-col items-center justify-between`;
  back.className = `flip-face flip-back elem-card elem-card-${card.suit} p-5 space-y-3`;

  const url = getAuthenticRWSUrl(card);
  const revClass = currentFlashcardReversed ? 'is-reversed' : '';
  const revBadge = currentFlashcardReversed ? `<span class="reversed-badge">↻ หัวกลับ</span>` : '';

  front.innerHTML = `
    <div class="w-full flex items-center justify-between text-xs">
      <span class="px-2.5 py-0.5 rounded-full font-semibold ${meta.badgeClass}">${meta.label}</span>
      <span class="text-muted">แตะการ์ดเพื่อพลิกดูเฉลย ↻</span>
    </div>
    <div class="tarot-frame frame-${card.suit} w-44 sm:w-48 my-2">
      ${revBadge}
      <img src="${url}" alt="${escapeHtml(card.nameEn)}" class="tarot-img ${revClass}" onerror="handleTarotImgError(this, ${card.id})" />
    </div>
    <div class="text-center">
      <div class="font-bold text-base">${escapeHtml(card.nameTh)}</div>
      <div class="font-mystic text-xs text-muted">${escapeHtml(card.nameEn)}</div>
    </div>
    <div class="w-full surface-alt p-3 text-center space-y-1">
      <div class="text-[11px] font-semibold text-indigo-600 dark:text-indigo-400">👁️ Visual Anchoring — ลองนึกความหมายจากภาพ:</div>
      <p class="text-xs text-muted">${escapeHtml(card.visualCue)}</p>
    </div>
  `;

  back.innerHTML = `
    <div class="flex items-start justify-between gap-2">
      <div>
        <span class="inline-block text-[11px] px-2.5 py-0.5 rounded-full font-semibold ${meta.badgeClass}">${meta.label} • ธาตุ${meta.element}</span>
        <h3 class="font-bold text-base mt-1">${escapeHtml(card.nameTh)} ${currentFlashcardReversed ? '<span class="text-rose-500 text-xs">(หัวกลับ)</span>' : ''}</h3>
        <p class="font-mystic text-xs text-muted">${escapeHtml(card.nameEn)}</p>
      </div>
      <button type="button" onclick="event.stopPropagation(); openCardModal(${card.id}, ${currentFlashcardReversed})" class="text-xs px-2.5 py-1 rounded-lg surface-alt shrink-0">
        ขยายดูเต็ม
      </button>
    </div>

    ${renderCoreHookPill(card.shortHook)}
    ${renderKeywordChips(card.keywords)}
    ${renderFullMeaningBreakdown(card, currentFlashcardReversed)}
  `;
}

function rateFlashcard(rating) {
  if (!currentFlashcard) return;
  const now = Date.now();
  let nextReview = now;
  let weak = false;

  if (rating === 1) {
    nextReview = now + 10 * 60 * 1000;
    weak = true;
    appState.recallStreak = 0;
  } else if (rating === 2) {
    nextReview = now + 24 * 60 * 60 * 1000;
    appState.recallStreak = (appState.recallStreak || 0) + 1;
  } else {
    nextReview = now + 4 * 24 * 60 * 60 * 1000;
    appState.recallStreak = (appState.recallStreak || 0) + 1;
  }

  appState.srs[currentFlashcard.id] = { level: rating, weak, nextReview };
  saveState();
  pickNextFlashcard(false);
}

// --- Sub 2: Element x Number Drill ---
let drillScore = 0;
let drillTotal = 0;
let currentDrill = null;

function nextElementDrill() {
  const minorCards = TAROT_CARDS.filter((c) => c.suit !== 'major');
  const target = minorCards[Math.floor(Math.random() * minorCards.length)];
  const distractors = shuffleArray(minorCards.filter((c) => c.id !== target.id)).slice(0, 2);
  const options = shuffleArray([target, ...distractors]);
  currentDrill = { target, options, answered: false };
  renderElementDrill();
}

function renderElementDrill() {
  const container = document.getElementById('learn-drill');
  if (!currentDrill) return;
  const { target, options, answered } = currentDrill;
  const meta = SUIT_META[target.suit];
  const rankName = target.numVal === 1 ? '1 (Ace — จุดเริ่มต้น)'
    : target.numVal === 11 ? 'Page (เด็ก — ผู้เรียนรู้/ข่าวสาร)'
    : target.numVal === 12 ? 'Knight (อัศวิน — ลงมือ/เคลื่อนที่)'
    : target.numVal === 13 ? 'Queen (ราชินี — พลังภายใน/ดูแล)'
    : target.numVal === 14 ? 'King (ราชา — ผู้นำ/ควบคุม)'
    : `เลข ${target.numVal}`;

  container.innerHTML = `
    <div class="elem-card elem-card-${target.suit} p-5 space-y-4">
      <div class="flex items-center justify-between text-xs">
        <span class="font-semibold">🔥 แบบฝึกหัดผสมสูตร: ธาตุ × ตัวเลข</span>
        <span class="text-muted">คะแนน: ${drillScore} / ${drillTotal}</span>
      </div>

      <div class="surface-alt p-4 text-center space-y-2">
        <div class="text-xs text-muted">จงเดาความหมายของไพ่ใบนี้จากการผสมสูตร:</div>
        <div class="flex items-center justify-center gap-2 flex-wrap">
          <span class="px-3 py-1 rounded-full text-xs font-semibold ${meta.badgeClass}">ธาตุ${meta.element} (${meta.label})</span>
          <span class="text-sm font-bold">×</span>
          <span class="px-3 py-1 rounded-full text-xs font-semibold surface-card">${rankName}</span>
        </div>
        <div class="font-bold text-base pt-1">${escapeHtml(target.nameTh)} (${escapeHtml(target.nameEn)})</div>
      </div>

      <div class="space-y-2">
        ${options.map((opt) => {
          let btnClass = 'surface-alt hover:opacity-90';
          if (answered) {
            if (opt.id === target.id) btnClass = 'bg-emerald-500/20 border-emerald-500 text-emerald-700 dark:text-emerald-300 font-semibold';
            else btnClass = 'opacity-50 surface-alt';
          }
          return `
            <button type="button" ${answered ? 'disabled' : ''} onclick="answerElementDrill(${opt.id})" class="w-full text-left p-3.5 rounded-xl border border-theme text-xs sm:text-sm transition ${btnClass}">
              💡 ${escapeHtml(opt.shortHook)}
            </button>
          `;
        }).join('')}
      </div>

      ${answered ? `
        <div class="p-3.5 rounded-xl bg-indigo-500/10 text-xs space-y-2">
          <div class="font-semibold text-indigo-600 dark:text-indigo-400">🧠 เฉลยสูตรจำ:</div>
          <p>${escapeHtml(target.memoryTrick)}</p>
          ${renderKeywordChips(target.keywords)}
          <button type="button" onclick="nextElementDrill()" class="mt-1 px-4 py-2 rounded-lg bg-indigo-600 text-white font-semibold">ข้อถัดไป →</button>
        </div>
      ` : ''}
    </div>
  `;
}

function answerElementDrill(chosenId) {
  if (!currentDrill || currentDrill.answered) return;
  currentDrill.answered = true;
  drillTotal++;
  if (chosenId === currentDrill.target.id) {
    drillScore++;
  }
  renderElementDrill();
}

// --- Sub 3: The Fool's Journey (3 Acts) ---
function renderFoolsJourney() {
  const container = document.getElementById('learn-journey');
  const acts = [
    {
      title: 'Act 1 (0–7): โลกภายนอกและการสร้างตัวตน',
      desc: 'จากความไร้เดียงสาของ The Fool เรียนรู้ทักษะ กฎเกณฑ์ ครอบครัว ความรัก และก้าวออกสู่โลกด้วยความมุ่งมั่น',
      cards: TAROT_CARDS.slice(0, 8)
    },
    {
      title: 'Act 2 (8–14): โลกภายในและการค้นหาความจริง',
      desc: 'หันกลับมาสำรวจพลังใจ สันโดษ ยอมรับโชคชะตา เปลี่ยนมุมมอง ปล่อยวางอดีต และเยียวยาให้สมดุล',
      cards: TAROT_CARDS.slice(8, 15)
    },
    {
      title: 'Act 3 (15–21): จิตวิญญาณและการตื่นรู้สมบูรณ์',
      desc: 'เผชิญหน้ากับเงาในใจ ทลายกรอบลวงตา พบแสงดาว แสงจันทร์ แสงอาทิตย์ และบรรลุความสมบูรณ์ใน The World',
      cards: TAROT_CARDS.slice(15, 22)
    }
  ];

  container.innerHTML = acts.map((act) => `
    <div class="elem-card elem-card-major p-4 sm:p-5 space-y-3">
      <div>
        <h3 class="font-semibold text-sm text-indigo-600 dark:text-indigo-400">${act.title}</h3>
        <p class="text-xs text-muted mt-0.5">${act.desc}</p>
      </div>
      <div class="grid grid-cols-2 sm:grid-cols-4 gap-3">
        ${act.cards.map((c) => `
          <div class="surface-alt p-2.5 space-y-1.5 flex flex-col justify-between">
            <div>
              ${renderCardThumb(c, false, 'w-full')}
              <div class="text-xs font-bold mt-2 truncate">${c.numVal}. ${escapeHtml(c.nameTh)}</div>
            </div>
            <div class="core-hook-mini">💡 ${escapeHtml(c.shortHook)}</div>
          </div>
        `).join('')}
      </div>
    </div>
  `).join('');
}

// ================= TAB 2: ACCURACY LAB (5 EXERCISES) =================
// 1. Question Framing
let framingIdx = 0;
let framingScore = 0;
let framingAnswered = null;

function renderFramingQuiz() {
  const container = document.getElementById('lab-framing');
  if (framingIdx >= QUESTION_FRAMING_QUIZ.length) {
    container.innerHTML = `
      <div class="surface-card p-5 text-center space-y-3">
        <div class="text-3xl">🎯</div>
        <h3 class="font-bold text-base">จบแบบทดสอบตั้งคำถามให้คม!</h3>
        <p class="text-sm text-muted">คุณได้คะแนน ${framingScore} / ${QUESTION_FRAMING_QUIZ.length}</p>
        <button type="button" onclick="framingIdx=0; framingScore=0; framingAnswered=null; renderFramingQuiz();" class="px-5 py-2 rounded-xl bg-indigo-600 text-white text-xs font-semibold">ทำใหม่อีกครั้ง</button>
      </div>
    `;
    return;
  }

  const item = QUESTION_FRAMING_QUIZ[framingIdx];
  container.innerHTML = `
    <div class="surface-card p-4 space-y-3">
      <div class="flex justify-between text-xs text-muted">
        <span>ข้อที่ ${framingIdx + 1} / ${QUESTION_FRAMING_QUIZ.length}</span>
        <span>คะแนน: ${framingScore}</span>
      </div>
      <h3 class="font-semibold text-sm">${item.q}</h3>
      <div class="space-y-2">
        ${['a', 'b'].map((optKey) => {
          let cls = 'surface-alt';
          if (framingAnswered !== null) {
            if (optKey === item.correct) cls = 'bg-emerald-500/20 border-emerald-500';
            else if (optKey === framingAnswered) cls = 'bg-rose-500/20 border-rose-500';
          }
          return `
            <button type="button" ${framingAnswered !== null ? 'disabled' : ''} onclick="answerFraming('${optKey}')" class="w-full text-left p-3 rounded-xl border border-theme text-xs sm:text-sm transition ${cls}">
              <span class="font-bold uppercase mr-1">${optKey})</span> ${item[optKey]}
            </button>
          `;
        }).join('')}
      </div>
      ${framingAnswered !== null ? `
        <div class="p-3 rounded-xl bg-indigo-500/10 text-xs space-y-2">
          <p><strong>เหตุผล:</strong> ${item.explain}</p>
          <button type="button" onclick="framingIdx++; framingAnswered=null; renderFramingQuiz();" class="px-4 py-1.5 rounded-lg bg-indigo-600 text-white font-semibold">ข้อถัดไป →</button>
        </div>
      ` : ''}
    </div>
  `;
}

function answerFraming(opt) {
  if (framingAnswered !== null) return;
  framingAnswered = opt;
  if (opt === QUESTION_FRAMING_QUIZ[framingIdx].correct) framingScore++;
  renderFramingQuiz();
}

// 2. Macro Scan Drill
let macroDrillCards = [];
let macroRevealed = false;

function startMacroDrill() {
  macroDrillCards = shuffleArray(TAROT_CARDS).slice(0, 5).map((card) => ({
    card,
    reversed: Math.random() < 0.25
  }));
  macroRevealed = false;
  renderMacroDrill();
}

function renderMacroDrill() {
  const container = document.getElementById('lab-macro');
  if (!macroDrillCards.length) return startMacroDrill();

  container.innerHTML = `
    <div class="surface-card p-4 space-y-4">
      <div class="flex items-center justify-between">
        <div>
          <h3 class="font-semibold text-sm">🔍 ฝึกสแกนภาพรวม (Macro Scan 5 ใบ)</h3>
          <p class="text-xs text-muted">ฝึกสังเกตสัดส่วน Major/Minor, ธาตุเด่น, และเลขซ้ำ ก่อนอ่านความหมายรายใบ</p>
        </div>
        <button type="button" onclick="startMacroDrill()" class="px-3 py-1.5 rounded-lg surface-alt text-xs font-medium shrink-0">สุ่มชุดใหม่</button>
      </div>

      <div class="grid grid-cols-5 gap-1.5 sm:gap-2">
        ${macroDrillCards.map((item) => `
          <div class="space-y-1 text-center">
            ${renderCardThumb(item.card, item.reversed, 'w-full')}
            <div class="text-[10px] truncate font-medium">${escapeHtml(item.card.nameEn)}</div>
          </div>
        `).join('')}
      </div>

      ${!macroRevealed ? `
        <button type="button" onclick="macroRevealed=true; renderMacroDrill();" class="w-full py-2.5 rounded-xl bg-indigo-600 text-white text-xs font-semibold">
          เปิดเฉลย Macro Scan อัตโนมัติ
        </button>
      ` : renderMacroScanBox(macroDrillCards)}
    </div>
  `;
}

// 3. Context Switch
let ctxCard = null;
let ctxKey = 'work';
let ctxRevealed = false;

function drawContextSwitch() {
  const keys = ['work', 'love', 'money'];
  ctxCard = TAROT_CARDS[Math.floor(Math.random() * TAROT_CARDS.length)];
  ctxKey = keys[Math.floor(Math.random() * keys.length)];
  ctxRevealed = false;
  renderContextSwitch();
}

function renderContextSwitch() {
  const container = document.getElementById('lab-context');
  if (!ctxCard) return drawContextSwitch();
  const ctxLabel = { work: '💼 การงาน', love: '💕 ความรัก', money: '💰 การเงิน' }[ctxKey];

  container.innerHTML = `
    <div class="elem-card elem-card-${ctxCard.suit} p-5 space-y-4">
      <div class="flex items-center justify-between">
        <h3 class="font-semibold text-sm">🎭 ฝึกตีความตามบริบท (Context Switch)</h3>
        <button type="button" onclick="drawContextSwitch()" class="px-3 py-1.5 rounded-lg surface-alt text-xs font-medium">สุ่มโจทย์ใหม่</button>
      </div>

      <div class="flex flex-col sm:flex-row items-center gap-4">
        <div class="w-36 shrink-0">${renderCardThumb(ctxCard, false, 'w-full')}</div>
        <div class="space-y-2 text-center sm:text-left">
          <span class="inline-block px-3 py-1 rounded-full text-xs font-semibold bg-indigo-500/15 text-indigo-600 dark:text-indigo-300">
            บริบทโจทย์: ${ctxLabel}
          </span>
          <h4 class="font-bold text-base">${escapeHtml(ctxCard.nameTh)} (${escapeHtml(ctxCard.nameEn)})</h4>
          <p class="text-xs text-muted">ลองคิดในใจหรือพิมพ์คำอ่านของไพ่ใบนี้เมื่อถามเรื่อง <strong>${ctxLabel}</strong></p>
        </div>
      </div>

      ${!ctxRevealed ? `
        <button type="button" onclick="ctxRevealed=true; renderContextSwitch();" class="w-full py-2.5 rounded-xl bg-indigo-600 text-white text-xs font-semibold">
          เฉลยคำอ่านตามบริบท
        </button>
      ` : `
        <div class="space-y-2.5 text-xs">
          ${renderCoreHookPill(ctxCard.shortHook)}
          ${renderKeywordChips(ctxCard.keywords)}
          <div class="surface-alt p-3.5 space-y-1">
            <div class="font-semibold text-indigo-600 dark:text-indigo-400">แนวทางคำอ่านเรื่อง ${ctxLabel}:</div>
            <p>${escapeHtml(ctxCard.contexts[ctxKey])}</p>
          </div>
        </div>
      `}
    </div>
  `;
}

// 4. 2-Card Combo (คำนาม + คำขยาย)
let comboCards = [];
let comboRevealed = false;

function drawComboCards() {
  comboCards = shuffleArray(TAROT_CARDS).slice(0, 2);
  comboRevealed = false;
  renderComboDrill();
}

function renderComboDrill() {
  const container = document.getElementById('lab-combo');
  if (comboCards.length < 2) return drawComboCards();
  const [c1, c2] = comboCards;
  const dignity = getDignityBetween(c1.suit, c2.suit);

  container.innerHTML = `
    <div class="surface-card p-4 space-y-4">
      <div class="flex items-center justify-between">
        <div>
          <h3 class="font-semibold text-sm">🔗 จับคู่ 2 ใบ (คำนาม + คำขยาย)</h3>
          <p class="text-xs text-muted">เชื่อมใบที่ 1 (เหตุการณ์หลัก) กับใบที่ 2 (ตัวขยาย/ผลลัพธ์) เป็น 1 ประโยค</p>
        </div>
        <button type="button" onclick="drawComboCards()" class="px-3 py-1.5 rounded-lg surface-alt text-xs font-medium shrink-0">สุ่มคู่ใหม่</button>
      </div>

      <div class="grid grid-cols-2 gap-3">
        <div class="elem-card elem-card-${c1.suit} p-3 text-center space-y-2">
          <div class="text-[11px] font-semibold text-muted">ใบที่ 1: เหตุการณ์หลัก</div>
          <div class="w-28 mx-auto">${renderCardThumb(c1, false, 'w-full')}</div>
          <div class="text-xs font-bold">${escapeHtml(c1.nameTh)}</div>
        </div>
        <div class="elem-card elem-card-${c2.suit} p-3 text-center space-y-2">
          <div class="text-[11px] font-semibold text-muted">ใบที่ 2: ตัวขยาย / ผลลัพธ์</div>
          <div class="w-28 mx-auto">${renderCardThumb(c2, false, 'w-full')}</div>
          <div class="text-xs font-bold">${escapeHtml(c2.nameTh)}</div>
        </div>
      </div>

      <textarea id="combo-user-input" rows="2" placeholder="ลองแต่ง 1 ประโยคเชื่อมไพ่ 2 ใบนี้..." class="w-full surface-alt p-3 rounded-xl text-xs outline-none"></textarea>

      ${!comboRevealed ? `
        <button type="button" onclick="comboRevealed=true; renderComboDrill();" class="w-full py-2.5 rounded-xl bg-indigo-600 text-white text-xs font-semibold">
          ดูคำใบ้ Elemental Dignity & การเชื่อมเรื่อง
        </button>
      ` : `
        <div class="surface-alt p-3.5 space-y-2 text-xs">
          <div class="font-semibold text-indigo-600 dark:text-indigo-400">${dignity.label}</div>
          <p><strong>ตัวอย่างการเชื่อม:</strong> เมื่อเกิด <em>#${escapeHtml(c1.keywords[0])}</em> (${escapeHtml(c1.nameEn)}) จะถูกขยายผลหรือนำไปสู่ <em>#${escapeHtml(c2.keywords[0])}</em> (${escapeHtml(c2.nameEn)})</p>
          <p class="text-muted">• ใบ 1: 💡 ${escapeHtml(c1.shortHook)}<br/>• ใบ 2: 💡 ${escapeHtml(c2.shortHook)}</p>
        </div>
      `}
    </div>
  `;
}

// 5. Situation Quest (RPG Lite — 15 Scenarios)
let questIdx = 0;
let questHearts = 3;
let questAnswered = null;

function renderSituationQuest() {
  const container = document.getElementById('lab-quest');

  if (questHearts <= 0 || questIdx >= SITUATION_QUESTS.length) {
    const won = questHearts > 0;
    container.innerHTML = `
      <div class="surface-card p-5 text-center space-y-3">
        <div class="text-3xl">${won ? '🏆' : '💔'}</div>
        <h3 class="font-bold text-base">${won ? 'พิชิตครบทั้ง 15 ด่านแล้ว!' : 'หัวใจหมดแล้ว!'}</h3>
        <p class="text-xs text-muted">
          ${won
            ? `ยอดเยี่ยมมาก! คุณผ่านด่านจำลองลูกค้าทั้งหมดด้วยหัวใจที่เหลือ ${questHearts} ดวง`
            : 'ไพ่ที่ตอบผิดถูกเพิ่มเข้าคิวทบทวน (Weak Cards) ในแท็บฝึกจำเรียบร้อยแล้ว'}
        </p>
        <button type="button" onclick="questIdx=0; questHearts=3; questAnswered=null; renderSituationQuest();" class="px-5 py-2 rounded-xl bg-indigo-600 text-white text-xs font-semibold">
          เริ่มภารกิจใหม่
        </button>
      </div>
    `;
    return;
  }

  const q = SITUATION_QUESTS[questIdx];
  const targetCard = getCardById(q.cardId);
  const handDistractors = shuffleArray(TAROT_CARDS.filter((c) => c.id !== q.cardId)).slice(0, 3);
  const hand = [
    { card: targetCard, reversed: q.reversed, active: true },
    ...handDistractors.map((c) => ({ card: c, reversed: false, active: false }))
  ];

  const heartsStr = '❤️'.repeat(questHearts) + '🖤'.repeat(3 - questHearts);

  container.innerHTML = `
    <div class="elem-card elem-card-${targetCard.suit} p-4 sm:p-5 space-y-4">
      <div class="flex items-center justify-between text-xs">
        <span class="font-semibold">⚔️ ด่านที่ ${questIdx + 1} / ${SITUATION_QUESTS.length}</span>
        <span>${heartsStr}</span>
      </div>

      <div class="surface-alt p-3 text-xs sm:text-sm font-medium leading-relaxed">
        ${escapeHtml(q.scenario)}
      </div>

      <div class="space-y-1.5">
        <div class="text-[11px] text-muted">ไพ่บนมือ (ใบที่กรอบสีม่วงคือไพ่โจทย์):</div>
        <div class="grid grid-cols-4 gap-2">
          ${hand.map((item) => `
            <div class="p-1 rounded-xl ${item.active ? 'ring-2 ring-indigo-600 bg-indigo-500/10' : 'opacity-60'}">
              ${renderCardThumb(item.card, item.reversed, 'w-full')}
              <div class="text-[10px] text-center truncate mt-1 font-medium">${escapeHtml(item.card.nameEn)}</div>
            </div>
          `).join('')}
        </div>
      </div>

      <div class="space-y-2">
        ${q.options.map((opt, idx) => {
          let cls = 'surface-alt';
          if (questAnswered !== null) {
            if (idx === q.correctIndex) cls = 'bg-emerald-500/20 border-emerald-500';
            else if (idx === questAnswered) cls = 'bg-rose-500/20 border-rose-500';
          }
          return `
            <button type="button" ${questAnswered !== null ? 'disabled' : ''} onclick="answerQuest(${idx})" class="w-full text-left p-3 rounded-xl border border-theme text-xs transition ${cls}">
              ${escapeHtml(opt)}
            </button>
          `;
        }).join('')}
      </div>

      ${questAnswered !== null ? `
        <div class="p-3 rounded-xl bg-indigo-500/10 text-xs space-y-2">
          <p><strong>${questAnswered === q.correctIndex ? '✅ ถูกต้อง!' : '❌ พลาด! (เพิ่มไพ่ใบนี้เข้า Weak Queue แล้ว)'}</strong> ${escapeHtml(q.reason)}</p>
          <button type="button" onclick="questIdx++; questAnswered=null; renderSituationQuest();" class="px-4 py-1.5 rounded-lg bg-indigo-600 text-white font-semibold">ด่านถัดไป →</button>
        </div>
      ` : ''}
    </div>
  `;
}

function answerQuest(idx) {
  if (questAnswered !== null) return;
  questAnswered = idx;
  const q = SITUATION_QUESTS[questIdx];
  if (idx !== q.correctIndex) {
    questHearts--;
    const prev = appState.srs[q.cardId] || { level: 1, nextReview: Date.now() };
    appState.srs[q.cardId] = { ...prev, level: 1, weak: true, nextReview: Date.now() };
    saveState();
  }
  renderSituationQuest();
}

// ================= TAB 3: SPREAD STUDIO =================
let activeSpreadDraw = null;

function initSpreadTab() {
  const select = document.getElementById('spread-select');
  select.innerHTML = SPREAD_DEFINITIONS.map((s) => `<option value="${s.id}">${s.name}</option>`).join('');
  renderJournalList();
}

function drawSpread() {
  const spreadId = document.getElementById('spread-select').value;
  const spread = SPREAD_DEFINITIONS.find((s) => s.id === spreadId) || SPREAD_DEFINITIONS[0];
  const allowRev = document.getElementById('spread-allow-reversed').checked;
  const question = document.getElementById('spread-question').value.trim() || 'เปิดไพ่สำรวจภาพรวมปัจจุบัน';

  const picked = shuffleArray(TAROT_CARDS).slice(0, spread.count).map((card, i) => ({
    card,
    reversed: allowRev ? Math.random() < 0.3 : false,
    position: spread.positions[i]
  }));

  activeSpreadDraw = { spread, question, cards: picked, manualMode: false };
  renderSpreadResult();
}

function initManualSpread() {
  const spreadId = document.getElementById('spread-select').value;
  const spread = SPREAD_DEFINITIONS.find((s) => s.id === spreadId) || SPREAD_DEFINITIONS[0];
  const question = document.getElementById('spread-question').value.trim() || 'เปิดไพ่จากสำรับจริง';

  const emptySlots = spread.positions.map((position) => ({
    card: null,
    reversed: false,
    position
  }));

  activeSpreadDraw = { spread, question, cards: emptySlots, manualMode: true };
  renderSpreadResult();
}

function renderSpreadResult() {
  const container = document.getElementById('spread-result');
  if (!activeSpreadDraw) return;
  const { spread, question, cards, manualMode } = activeSpreadDraw;

  const filledCards = cards.filter((c) => Boolean(c.card));
  const allFilled = filledCards.length === cards.length;

  const gridCols = cards.length === 1 ? 'grid-cols-1 max-w-[240px] mx-auto'
    : cards.length === 2 ? 'grid-cols-2'
    : cards.length === 3 ? 'grid-cols-1 sm:grid-cols-3'
    : 'grid-cols-2 sm:grid-cols-3';

  const synthesisHint = allFilled
    ? cards.map((item, i) =>
        `<strong>${i + 1}. ${escapeHtml(item.card.nameTh)}${item.reversed ? ' (หัวกลับ)' : ''}:</strong> 💡 ${escapeHtml(item.card.shortHook)}`
      ).join('<br/>')
    : '';

  container.innerHTML = `
    <div class="surface-card p-4 sm:p-5 space-y-4">
      <div class="flex items-start justify-between gap-2">
        <div class="space-y-1">
          <div class="text-xs text-muted">${escapeHtml(spread.name)} ${manualMode ? '• 🃏 โหมดเลือกจากสำรับจริง' : ''}</div>
          <h3 class="font-semibold text-sm">คำถาม: “${escapeHtml(question)}”</h3>
        </div>
        ${manualMode ? `<span class="text-xs font-semibold px-2.5 py-1 rounded-full suit-major shrink-0">${filledCards.length}/${cards.length} ใบ</span>` : ''}
      </div>

      ${allFilled ? renderMacroScanBox(cards) : `
        <div class="surface-alt p-3 text-xs text-muted">
          👆 แตะที่ช่องไพ่ด้านล่างเพื่อเลือกไพ่ที่คุณเปิดได้จากสำรับจริง เมื่อครบ ${cards.length} ใบ ระบบจะวิเคราะห์ <strong>Auto Macro Scan</strong> และคำแนะนำให้อัตโนมัติ
        </div>
      `}

      <div class="grid ${gridCols} gap-3">
        ${cards.map((item, idx) => {
          if (!item.card) {
            return `
              <button type="button" onclick="openCardPickerModal('spread', ${idx}, '${escapeHtml(item.position).replace(/'/g, "\\'")}')" class="surface-alt border-2 border-dashed border-theme hover:border-indigo-500 p-4 rounded-2xl flex flex-col items-center justify-center gap-2 min-h-[210px] transition">
                <div class="text-[11px] font-semibold text-indigo-600 dark:text-indigo-400 leading-tight">${escapeHtml(item.position)}</div>
                <div class="w-11 h-11 rounded-full bg-indigo-500/15 text-indigo-600 dark:text-indigo-400 flex items-center justify-center text-xl font-bold">+</div>
                <div class="text-xs font-medium text-muted">แตะเพื่อเลือกไพ่</div>
              </button>
            `;
          }
          return `
            <div class="elem-card elem-card-${item.card.suit} p-3 space-y-2 text-center flex flex-col justify-between">
              <div class="space-y-2">
                <div class="text-[11px] font-semibold text-indigo-600 dark:text-indigo-400 leading-tight">${escapeHtml(item.position)}</div>
                <div class="w-28 mx-auto">${renderCardThumb(item.card, item.reversed, 'w-full')}</div>
                <div class="text-xs font-bold leading-tight">${escapeHtml(item.card.nameTh)}</div>
              </div>
              <div class="space-y-1.5 pt-1">
                <div class="core-hook-mini text-left">💡 ${escapeHtml(item.card.shortHook)}</div>
                <div class="flex flex-wrap justify-center gap-1">
                  ${item.card.keywords.map((kw) => `<span class="text-[10px] px-1.5 py-0.5 rounded-full surface-alt">#${escapeHtml(kw)}</span>`).join('')}
                </div>
                <button type="button" onclick="openCardPickerModal('spread', ${idx}, '${escapeHtml(item.position).replace(/'/g, "\\'")}')" class="text-[11px] text-indigo-600 dark:text-indigo-400 hover:underline pt-0.5">
                  ↻ เปลี่ยนไพ่
                </button>
              </div>
            </div>
          `;
        }).join('')}
      </div>

      ${allFilled && spread.isThreeCard ? `
        <div class="surface-alt p-3.5 space-y-2 text-xs">
          <div class="font-semibold text-indigo-600 dark:text-indigo-400">🌉 Story Bridge (ตัวช่วยเชื่อมเรื่อง 3 ใบ)</div>
          <div class="space-y-1.5">
            <input id="sb-1" type="text" placeholder="เพราะว่า... (#${escapeHtml(cards[0].card.keywords[0])})" class="w-full surface-card px-2.5 py-1.5 rounded-lg outline-none" />
            <input id="sb-2" type="text" placeholder="จึงทำให้เกิด... (#${escapeHtml(cards[1].card.keywords[0])})" class="w-full surface-card px-2.5 py-1.5 rounded-lg outline-none" />
            <input id="sb-3" type="text" placeholder="แต่ / ผลลัพธ์คือ... (#${escapeHtml(cards[2].card.keywords[0])})" class="w-full surface-card px-2.5 py-1.5 rounded-lg outline-none" />
          </div>
        </div>
      ` : ''}

      ${allFilled ? `
        <div class="p-3 rounded-xl bg-indigo-500/10 text-xs space-y-1">
          <div class="font-semibold text-indigo-600 dark:text-indigo-400">💡 แนวทางสังเคราะห์คำอ่าน (Synthesis Hint):</div>
          <div class="leading-relaxed">${synthesisHint}</div>
        </div>

        <textarea id="spread-notes" rows="2" placeholder="บันทึกสรุปคำทำนายของคุณเอง..." class="w-full surface-alt p-3 rounded-xl text-xs outline-none"></textarea>

        <button type="button" onclick="saveSpreadToJournal()" class="w-full py-2.5 rounded-xl bg-emerald-600 hover:bg-emerald-700 text-white font-semibold text-xs transition">
          💾 บันทึกลง Reading Journal
        </button>
      ` : ''}
    </div>
  `;
}

function saveSpreadToJournal() {
  if (!activeSpreadDraw) return;
  if (activeSpreadDraw.cards.some((c) => !c.card)) return;
  const sb1 = document.getElementById('sb-1')?.value.trim();
  const sb2 = document.getElementById('sb-2')?.value.trim();
  const sb3 = document.getElementById('sb-3')?.value.trim();
  const storyBridge = [sb1, sb2, sb3].filter(Boolean).join(' → ');
  const notes = document.getElementById('spread-notes')?.value.trim() || '';

  appState.journal.unshift({
    id: Date.now(),
    date: new Date().toLocaleDateString('th-TH', { day: 'numeric', month: 'short', year: '2-digit' }),
    spreadName: activeSpreadDraw.spread.name,
    question: activeSpreadDraw.question,
    cards: activeSpreadDraw.cards.map((c) => ({ id: c.card.id, reversed: c.reversed, position: c.position })),
    storyBridge,
    notes
  });
  saveState();
  renderJournalList();
}

function deleteJournalEntry(id) {
  appState.journal = appState.journal.filter((j) => j.id !== id);
  saveState();
  renderJournalList();
}

function renderJournalList() {
  const list = document.getElementById('spread-journal-list');
  const countEl = document.getElementById('journal-count');
  countEl.textContent = `${appState.journal.length} รายการ`;

  if (!appState.journal.length) {
    list.innerHTML = `<p class="text-xs text-muted text-center py-3">ยังไม่มีบันทึกการอ่านไพ่ ลองเปิดผังไพ่ด้านบนแล้วกดบันทึกได้เลย</p>`;
    return;
  }

  list.innerHTML = appState.journal.slice(0, 15).map((entry) => {
    const cardNames = entry.cards.map((c) => {
      const card = getCardById(c.id);
      return `${card ? card.nameTh : ''}${c.reversed ? '(↻)' : ''}`;
    }).join(' • ');

    return `
      <div class="surface-alt p-3 space-y-1 text-xs">
        <div class="flex items-center justify-between gap-2">
          <span class="font-semibold text-indigo-600 dark:text-indigo-400">${escapeHtml(entry.spreadName)}</span>
          <div class="flex items-center gap-2">
            <span class="text-muted">${escapeHtml(entry.date)}</span>
            <button type="button" onclick="deleteJournalEntry(${entry.id})" class="text-rose-500 hover:underline">ลบ</button>
          </div>
        </div>
        <div class="font-medium">คำถาม: ${escapeHtml(entry.question)}</div>
        <div class="text-muted">${escapeHtml(cardNames)}</div>
        ${entry.storyBridge ? `<div class="text-muted"><strong>Story Bridge:</strong> ${escapeHtml(entry.storyBridge)}</div>` : ''}
        ${entry.notes ? `<div><strong>บันทึก:</strong> ${escapeHtml(entry.notes)}</div>` : ''}
      </div>
    `;
  }).join('');
}

// ================= TAB 4: DAILY MORNING-EVENING LOOP =================
function getTodayKey() {
  const d = new Date();
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
}

let dailyManualSlots = null; // null or [null|{id, reversed}, null|{id, reversed}]

function renderDailyTab() {
  const container = document.getElementById('daily-container');
  const todayKey = getTodayKey();
  const todayLog = appState.dailyLogs.find((l) => l.dateStr === todayKey);

  let html = '';

  if (!todayLog) {
    if (dailyManualSlots) {
      html += `
        <div class="surface-card p-5 space-y-4">
          <div class="flex items-center justify-between gap-2">
            <div>
              <h2 class="font-semibold text-base">🃏 เลือกไพ่ประจำวันจากสำรับจริง</h2>
              <p class="text-xs text-muted">แตะทั้ง 2 ช่องเพื่อเลือกไพ่ที่คุณเปิดได้เมื่อเช้า</p>
            </div>
            <button type="button" onclick="dailyManualSlots=null; renderDailyTab();" class="text-xs px-2.5 py-1 rounded-lg surface-alt">ยกเลิก</button>
          </div>
          <div class="grid grid-cols-2 gap-3">
            ${dailyManualSlots.map((slot, idx) => {
              if (!slot) {
                return `
                  <button type="button" onclick="openCardPickerModal('daily', ${idx}, 'ไพ่ประจำวันใบที่ ${idx + 1}')" class="surface-alt border-2 border-dashed border-theme hover:border-indigo-500 p-4 rounded-2xl flex flex-col items-center justify-center gap-2 min-h-[200px] transition">
                    <div class="text-xs font-semibold text-indigo-600 dark:text-indigo-400">ใบที่ ${idx + 1}</div>
                    <div class="w-10 h-10 rounded-full bg-indigo-500/15 text-indigo-600 dark:text-indigo-400 flex items-center justify-center text-lg font-bold">+</div>
                    <div class="text-xs text-muted">แตะเพื่อเลือกไพ่</div>
                  </button>
                `;
              }
              const c = getCardById(slot.id);
              return `
                <div class="elem-card elem-card-${c.suit} p-3 text-center space-y-2">
                  <div class="text-xs font-semibold text-indigo-600 dark:text-indigo-400">ใบที่ ${idx + 1}</div>
                  <div class="w-24 mx-auto">${renderCardThumb(c, slot.reversed, 'w-full')}</div>
                  <div class="text-xs font-bold">${escapeHtml(c.nameTh)} ${slot.reversed ? '(↻)' : ''}</div>
                  <button type="button" onclick="openCardPickerModal('daily', ${idx}, 'ไพ่ประจำวันใบที่ ${idx + 1}')" class="text-[11px] text-indigo-600 dark:text-indigo-400 hover:underline">↻ เปลี่ยนไพ่</button>
                </div>
              `;
            }).join('')}
          </div>
        </div>
      `;
    } else {
      html += `
        <div class="surface-card p-5 text-center space-y-3">
          <div class="text-3xl">🌅</div>
          <h2 class="font-semibold text-base">เปิดไพ่ประจำวัน (Morning Draw)</h2>
          <p class="text-xs text-muted">หยิบไพ่ 2 ใบในตอนเช้าเพื่อฝึกทำนายแนวโน้มวันนี้ แล้วกลับมาทบทวนตอนเย็น</p>
          <div class="flex flex-col sm:flex-row gap-2 justify-center pt-1">
            <button type="button" onclick="drawMorningCards()" class="px-5 py-2.5 rounded-xl bg-indigo-600 hover:bg-indigo-700 text-white text-xs font-semibold transition">
              ✨ หยิบไพ่ 2 ใบประจำวันนี้
            </button>
            <button type="button" onclick="startManualDaily()" class="px-5 py-2.5 rounded-xl surface-alt border border-theme text-xs font-semibold hover:opacity-85 transition">
              🃏 เลือกไพ่เอง (เปิดจากสำรับจริง)
            </button>
          </div>
        </div>
      `;
    }
  } else {
    const cardsHtml = todayLog.morningCards.map((item) => {
      const c = getCardById(item.id);
      return `
        <div class="elem-card elem-card-${c.suit} p-3 text-center space-y-2 flex flex-col justify-between">
          <div class="space-y-1.5">
            <div class="w-28 mx-auto">${renderCardThumb(c, item.reversed, 'w-full')}</div>
            <div class="text-xs font-bold">${escapeHtml(c.nameTh)} ${item.reversed ? '(↻)' : ''}</div>
          </div>
          <div class="space-y-1.5">
            <div class="core-hook-mini text-left">💡 ${escapeHtml(c.shortHook)}</div>
            <div class="flex flex-wrap justify-center gap-1">
              ${c.keywords.map((kw) => `<span class="text-[10px] px-1.5 py-0.5 rounded-full surface-alt">#${escapeHtml(kw)}</span>`).join('')}
            </div>
          </div>
        </div>
      `;
    }).join('');

    html += `
      <div class="surface-card p-4 sm:p-5 space-y-4">
        <div class="flex items-center justify-between">
          <h2 class="font-semibold text-sm">🌅 ไพ่ประจำวัน (${todayKey})</h2>
          <span class="text-[11px] px-2 py-0.5 rounded-full suit-major">Morning–Evening Loop</span>
        </div>

        <div class="grid grid-cols-2 gap-3">${cardsHtml}</div>

        <div class="space-y-1.5">
          <label class="block text-xs font-semibold">1. คำทำนายตอนเช้า (1 ประโยค):</label>
          <input id="daily-morning-pred" type="text" value="${escapeHtml(todayLog.morningPrediction || '')}" placeholder="เช่น วันนี้อาจมีเรื่องต้องคุยเจรจาเรื่องงานอย่างใจเย็น..." class="w-full surface-alt px-3 py-2 rounded-xl text-xs outline-none" />
          <div class="flex items-center gap-2">
            <button type="button" onclick="saveMorningPrediction()" class="px-4 py-1.5 rounded-lg bg-indigo-600 text-white text-xs font-semibold">บันทึกคำทำนายเช้า</button>
            <span id="daily-morning-saved" class="text-xs text-emerald-600 dark:text-emerald-400 hidden">✓ บันทึกแล้ว</span>
          </div>
        </div>

        <div class="border-t border-theme pt-3 space-y-2">
          <label class="block text-xs font-semibold">🌙 ทบทวนตอนเย็น (Evening Reflection):</label>
          <textarea id="daily-evening-ref" rows="2" placeholder="วันนี้เกิดอะไรขึ้นจริงบ้าง? ตรงกับหน้าไพ่จุดไหน?" class="w-full surface-alt p-3 rounded-xl text-xs outline-none">${escapeHtml(todayLog.eveningReflection || '')}</textarea>
          <div class="flex items-center justify-between flex-wrap gap-2">
            <div class="flex items-center gap-1 text-sm">
              <span class="text-xs text-muted mr-1">ความแม่นยำ:</span>
              ${[1, 2, 3, 4, 5].map((star) => `
                <button type="button" onclick="setDailyStars(${star})" class="text-lg ${(todayLog.stars || 0) >= star ? 'text-amber-400' : 'text-gray-400'}">★</button>
              `).join('')}
            </div>
            <div class="flex items-center gap-2">
              <span id="daily-evening-saved" class="text-xs text-emerald-600 dark:text-emerald-400 hidden">✓ บันทึกแล้ว</span>
              <button type="button" onclick="saveEveningReflection()" class="px-4 py-1.5 rounded-lg bg-emerald-600 text-white text-xs font-semibold">บันทึกผลตอนเย็น</button>
            </div>
          </div>
        </div>
      </div>
    `;
  }

  const pastLogs = appState.dailyLogs.filter((l) => l.dateStr !== todayKey).slice(0, 7);
  html += `
    <div class="surface-card p-4 space-y-2.5">
      <h3 class="font-semibold text-sm">📅 ประวัติรายวันย้อนหลัง</h3>
      ${pastLogs.length ? pastLogs.map((l) => {
        const names = l.morningCards.map((mc) => getCardById(mc.id)?.nameTh).join(' + ');
        return `
          <div class="surface-alt p-2.5 text-xs space-y-1">
            <div class="flex justify-between font-semibold">
              <span>${escapeHtml(l.dateStr)} • ${escapeHtml(names)}</span>
              <span class="text-amber-500">${'★'.repeat(l.stars || 0)}</span>
            </div>
            ${l.morningPrediction ? `<div class="text-muted">เช้า: ${escapeHtml(l.morningPrediction)}</div>` : ''}
            ${l.eveningReflection ? `<div>เย็น: ${escapeHtml(l.eveningReflection)}</div>` : ''}
          </div>
        `;
      }).join('') : `<p class="text-xs text-muted">ยังไม่มีประวัติย้อนหลัง</p>`}
    </div>
  `;

  container.innerHTML = html;
}

function startManualDaily() {
  dailyManualSlots = [null, null];
  renderDailyTab();
}

function drawMorningCards() {
  const todayKey = getTodayKey();
  const picked = shuffleArray(TAROT_CARDS).slice(0, 2).map((c) => ({
    id: c.id,
    reversed: Math.random() < 0.25
  }));
  appState.dailyLogs.unshift({
    dateStr: todayKey,
    morningCards: picked,
    morningPrediction: '',
    eveningReflection: '',
    stars: 0
  });
  saveState();
  renderDailyTab();
}

function saveMorningPrediction() {
  const todayKey = getTodayKey();
  const log = appState.dailyLogs.find((l) => l.dateStr === todayKey);
  if (!log) return;
  log.morningPrediction = document.getElementById('daily-morning-pred').value.trim();
  saveState();
  const msg = document.getElementById('daily-morning-saved');
  if (msg) msg.classList.remove('hidden');
}

function setDailyStars(stars) {
  const todayKey = getTodayKey();
  const log = appState.dailyLogs.find((l) => l.dateStr === todayKey);
  if (!log) return;
  log.stars = stars;
  saveState();
  renderDailyTab();
}

function saveEveningReflection() {
  const todayKey = getTodayKey();
  const log = appState.dailyLogs.find((l) => l.dateStr === todayKey);
  if (!log) return;
  log.eveningReflection = document.getElementById('daily-evening-ref').value.trim();
  saveState();
  const msg = document.getElementById('daily-evening-saved');
  if (msg) msg.classList.remove('hidden');
}

// ================= TAB 5: 78-CARD LIBRARY =================
let libSuitFilter = 'all';

function renderLibraryGrid() {
  const query = (document.getElementById('lib-search').value || '').trim().toLowerCase();
  const masteryFilter = document.getElementById('lib-mastery-filter').value;

  const filtered = TAROT_CARDS.filter((c) => {
    if (libSuitFilter !== 'all' && c.suit !== libSuitFilter) return false;
    const s = appState.srs[c.id];
    const isMastered = Boolean(s && s.level >= 3 && !s.weak);
    if (masteryFilter === 'mastered' && !isMastered) return false;
    if (masteryFilter === 'learning' && isMastered) return false;

    if (query) {
      const hay = `${c.nameEn} ${c.nameTh} ${c.keywords.join(' ')} ${c.shortHook}`.toLowerCase();
      if (!hay.includes(query)) return false;
    }
    return true;
  });

  document.getElementById('lib-result-count').textContent = `แสดง ${filtered.length} ใบ`;
  const grid = document.getElementById('lib-grid');

  grid.innerHTML = filtered.map((c) => {
    const meta = SUIT_META[c.suit];
    const s = appState.srs[c.id];
    const badge = s && s.level >= 3 && !s.weak
      ? '<span class="text-[9px] px-1.5 py-0.5 rounded-full bg-emerald-500/20 text-emerald-600 dark:text-emerald-400 font-semibold shrink-0">🌟 แม่น</span>'
      : s && s.weak
        ? '<span class="text-[9px] px-1.5 py-0.5 rounded-full bg-rose-500/20 text-rose-600 dark:text-rose-400 font-semibold shrink-0">🔁 ทวน</span>'
        : '';

    return `
      <div class="elem-card elem-card-${c.suit} p-3 space-y-2.5 flex flex-col justify-between cursor-pointer" onclick="openCardModal(${c.id}, false)">
        <div class="space-y-2">
          <div class="flex items-center justify-between gap-1">
            <span class="text-[10px] font-semibold px-2 py-0.5 rounded-full ${meta.badgeClass} truncate">${meta.element}</span>
            ${badge}
          </div>
          <div class="px-1">
            ${renderCardThumb(c, false, 'w-full')}
          </div>
          <div>
            <div class="text-xs font-bold leading-snug truncate">${escapeHtml(c.nameTh)}</div>
            <div class="font-mystic text-[10px] text-muted truncate">${escapeHtml(c.nameEn)}</div>
          </div>
        </div>

        <div class="space-y-1.5">
          <div class="core-hook-mini">💡 ${escapeHtml(c.shortHook)}</div>
          <div class="flex flex-wrap gap-1">
            ${c.keywords.map((kw) => `<span class="text-[10px] px-1.5 py-0.5 rounded-full surface-alt font-medium">#${escapeHtml(kw)}</span>`).join('')}
          </div>
        </div>
      </div>
    `;
  }).join('');
}

// ================= MANUAL CARD PICKER MODAL =================
let pickerTarget = null; // { context: 'spread' | 'daily', slotIndex: number }
let pickerReversed = false;
let pickerSuitFilter = 'all';

function openCardPickerModal(context, slotIndex, slotLabel = '') {
  pickerTarget = { context, slotIndex };
  pickerReversed = false;
  syncPickerOrientButtons();
  document.getElementById('picker-slot-label').textContent = slotLabel ? `ตำแหน่ง: ${slotLabel}` : 'เลือกไพ่จากสำรับ 78 ใบ';
  document.getElementById('picker-search').value = '';
  renderPickerGrid();
  const modal = document.getElementById('card-picker-modal');
  modal.classList.remove('hidden');
  modal.classList.add('flex');
  setTimeout(() => document.getElementById('picker-search').focus(), 40);
}

function closeCardPickerModal() {
  const modal = document.getElementById('card-picker-modal');
  modal.classList.add('hidden');
  modal.classList.remove('flex');
}

function syncPickerOrientButtons() {
  const upBtn = document.getElementById('picker-orient-upright');
  const revBtn = document.getElementById('picker-orient-reversed');
  if (!pickerReversed) {
    upBtn.className = 'px-2.5 py-1 rounded-md font-semibold bg-indigo-600 text-white transition';
    revBtn.className = 'px-2.5 py-1 rounded-md font-medium text-muted transition';
  } else {
    revBtn.className = 'px-2.5 py-1 rounded-md font-semibold bg-rose-600 text-white transition';
    upBtn.className = 'px-2.5 py-1 rounded-md font-medium text-muted transition';
  }
}

function renderPickerGrid() {
  const q = (document.getElementById('picker-search').value || '').trim().toLowerCase();
  const grid = document.getElementById('picker-grid');

  const filtered = TAROT_CARDS.filter((c) => {
    if (pickerSuitFilter !== 'all' && c.suit !== pickerSuitFilter) return false;
    if (q) {
      const hay = `${c.nameEn} ${c.nameTh} ${c.keywords.join(' ')}`.toLowerCase();
      if (!hay.includes(q)) return false;
    }
    return true;
  });

  grid.innerHTML = filtered.map((c) => {
    const meta = SUIT_META[c.suit];
    const url = getAuthenticRWSUrl(c);
    return `
      <button type="button" onclick="selectCardForPicker(${c.id})" class="elem-card elem-card-${c.suit} p-2 text-left flex items-center gap-2 hover:ring-2 hover:ring-indigo-500 transition">
        <div class="tarot-frame frame-${c.suit} w-10 shrink-0">
          <img src="${url}" alt="${escapeHtml(c.nameEn)}" loading="lazy" class="tarot-img ${pickerReversed ? 'is-reversed' : ''}" onerror="handleTarotImgError(this, ${c.id})" />
        </div>
        <div class="min-w-0 flex-1">
          <div class="text-[11px] font-bold leading-tight truncate">${escapeHtml(c.nameTh)}</div>
          <div class="font-mystic text-[9px] text-muted truncate">${escapeHtml(c.nameEn)}</div>
          <span class="inline-block mt-0.5 text-[9px] px-1.5 py-0.2 rounded-full ${meta.badgeClass}">${meta.element}</span>
        </div>
      </button>
    `;
  }).join('');
}

function selectCardForPicker(cardId) {
  if (!pickerTarget) return;
  const card = getCardById(cardId);
  if (!card) return;
  const { context, slotIndex } = pickerTarget;

  if (context === 'spread' && activeSpreadDraw) {
    activeSpreadDraw.cards[slotIndex] = {
      ...activeSpreadDraw.cards[slotIndex],
      card,
      reversed: pickerReversed
    };
    closeCardPickerModal();
    renderSpreadResult();
  } else if (context === 'daily' && dailyManualSlots) {
    dailyManualSlots[slotIndex] = { id: card.id, reversed: pickerReversed };
    closeCardPickerModal();
    if (dailyManualSlots[0] && dailyManualSlots[1]) {
      const todayKey = getTodayKey();
      appState.dailyLogs.unshift({
        dateStr: todayKey,
        morningCards: [...dailyManualSlots],
        morningPrediction: '',
        eveningReflection: '',
        stars: 0
      });
      dailyManualSlots = null;
      saveState();
    }
    renderDailyTab();
  }
}

// ================= BACKUP & RESTORE (EXPORT / IMPORT JSON) =================
function showBackupStatus(msg, isError = false) {
  const el = document.getElementById('backup-status');
  if (!el) return;
  el.textContent = msg;
  el.className = `w-full text-[11px] font-medium ${isError ? 'text-rose-600 dark:text-rose-400' : 'text-emerald-600 dark:text-emerald-400'}`;
  el.classList.remove('hidden');
}

function exportBackupJson() {
  const payload = {
    app: 'Tarot Flow',
    version: 1,
    exportedAt: new Date().toISOString(),
    state: appState
  };
  const blob = new Blob([JSON.stringify(payload, null, 2)], { type: 'application/json' });
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = `tarot-flow-backup-${getTodayKey()}.json`;
  document.body.appendChild(a);
  a.click();
  document.body.removeChild(a);
  URL.revokeObjectURL(url);
  showBackupStatus(`✓ ส่งออกไฟล์สำรองข้อมูลเรียบร้อย (${getMasteredCount()} ใบจำแม่น, ${appState.journal.length} บันทึก)`);
}

function importBackupJson(file) {
  if (!file) return;
  const reader = new FileReader();
  reader.onload = (e) => {
    try {
      const parsed = JSON.parse(String(e.target.result || ''));
      const incoming = parsed && parsed.state ? parsed.state : parsed;
      if (!incoming || typeof incoming !== 'object' || (!incoming.srs && !incoming.journal && !incoming.dailyLogs)) {
        showBackupStatus('❌ ไฟล์ไม่ถูกต้อง: ไม่พบโครงสร้างข้อมูล Tarot Flow', true);
        return;
      }
      appState = {
        ...appState,
        darkMode: typeof incoming.darkMode === 'boolean' ? incoming.darkMode : appState.darkMode,
        learnMode: incoming.learnMode === 'flip' ? 'flip' : 'recall',
        includeReversed: Boolean(incoming.includeReversed),
        recallStreak: Number(incoming.recallStreak) || 0,
        srs: incoming.srs && typeof incoming.srs === 'object' ? incoming.srs : {},
        journal: Array.isArray(incoming.journal) ? incoming.journal : [],
        dailyLogs: Array.isArray(incoming.dailyLogs) ? incoming.dailyLogs : []
      };
      saveState();
      applyTheme();
      syncLearnModeControls();
      pickNextFlashcard(false);
      renderJournalList();
      renderDailyTab();
      renderLibraryGrid();
      showBackupStatus(`✓ นำเข้าข้อมูลสำเร็จ! กู้คืนความจำ ${getMasteredCount()}/78 ใบ และบันทึก ${appState.journal.length} รายการ`);
    } catch {
      showBackupStatus('❌ ไม่สามารถอ่านไฟล์ JSON ได้ กรุณาตรวจสอบไฟล์อีกครั้ง', true);
    }
  };
  reader.readAsText(file);
}

// ================= NAVIGATION & INIT =================
function switchMainTab(tabName) {
  document.querySelectorAll('.tab-panel').forEach((el) => el.classList.add('hidden'));
  document.getElementById(`tab-${tabName}`).classList.remove('hidden');

  document.querySelectorAll('.nav-btn').forEach((btn) => {
    btn.classList.toggle('active', btn.dataset.tab === tabName);
  });

  if (tabName === 'daily') renderDailyTab();
  if (tabName === 'library') renderLibraryGrid();
}

function openCheatSheet() {
  const modal = document.getElementById('cheatsheet-modal');
  modal.classList.remove('hidden');
  modal.classList.add('flex');
}

function closeCheatSheet() {
  const modal = document.getElementById('cheatsheet-modal');
  modal.classList.add('hidden');
  modal.classList.remove('flex');
}

document.addEventListener('DOMContentLoaded', () => {
  applyTheme();
  updateHeaderMastery();
  syncLearnModeControls();

  // Theme Toggle
  document.getElementById('btn-theme-toggle').addEventListener('click', () => {
    appState.darkMode = !appState.darkMode;
    applyTheme();
    saveState();
  });

  // Main Tab Navigation
  document.querySelectorAll('.nav-btn').forEach((btn) => {
    btn.addEventListener('click', () => switchMainTab(btn.dataset.tab));
  });

  // Tab 1 Sub-tabs
  document.querySelectorAll('[data-learn-sub]').forEach((btn) => {
    btn.addEventListener('click', () => {
      document.querySelectorAll('[data-learn-sub]').forEach((b) => b.classList.remove('active'));
      btn.classList.add('active');
      document.querySelectorAll('.learn-subpanel').forEach((p) => p.classList.add('hidden'));
      document.getElementById(`learn-${btn.dataset.learnSub}`).classList.remove('hidden');
    });
  });

  // Tab 1 Mode Switch (Active Recall vs Flip) & Upright/Reversed Toggle
  document.getElementById('btn-mode-recall').addEventListener('click', () => setLearnMode('recall'));
  document.getElementById('btn-mode-flip').addEventListener('click', () => setLearnMode('flip'));
  document.getElementById('btn-orient-upright').addEventListener('click', () => setIncludeReversed(false));
  document.getElementById('btn-orient-reversed').addEventListener('click', () => setIncludeReversed(true));

  // Global Enter shortcut to advance to next card when Active Recall feedback is open
  document.addEventListener('keydown', (e) => {
    if (e.key !== 'Enter' || e.repeat) return;
    if (Date.now() - lastRecallSubmitTs < 300) return;
    const tag = (document.activeElement && document.activeElement.tagName) || '';
    if (tag === 'INPUT' || tag === 'TEXTAREA' || tag === 'SELECT' || tag === 'BUTTON') return;
    const learnTabVisible = !document.getElementById('tab-learn').classList.contains('hidden');
    const recallSubVisible = !document.getElementById('learn-flashcards').classList.contains('hidden');
    if (learnTabVisible && recallSubVisible && appState.learnMode === 'recall' && recallEvalResult) {
      e.preventDefault();
      pickNextFlashcard(true);
    }
  });

  // Tab 2 Sub-tabs
  document.querySelectorAll('[data-lab-sub]').forEach((btn) => {
    btn.addEventListener('click', () => {
      document.querySelectorAll('[data-lab-sub]').forEach((b) => b.classList.remove('active'));
      btn.classList.add('active');
      document.querySelectorAll('.lab-subpanel').forEach((p) => p.classList.add('hidden'));
      document.getElementById(`lab-${btn.dataset.labSub}`).classList.remove('hidden');
    });
  });

  // Flashcard interactions
  document.getElementById('fc-flip-inner').addEventListener('click', () => {
    isFlashcardFlipped = !isFlashcardFlipped;
    document.getElementById('fc-flip-inner').classList.toggle('is-flipped', isFlashcardFlipped);
  });
  document.getElementById('fc-suit-filter').addEventListener('change', () => pickNextFlashcard(false));
  document.querySelectorAll('[data-srs-rate]').forEach((btn) => {
    btn.addEventListener('click', () => rateFlashcard(Number(btn.dataset.srsRate)));
  });

  // Spread Tab
  initSpreadTab();
  document.getElementById('btn-draw-spread').addEventListener('click', drawSpread);
  document.getElementById('btn-manual-spread').addEventListener('click', initManualSpread);

  // Manual Card Picker Modal
  document.getElementById('btn-close-picker-modal').addEventListener('click', closeCardPickerModal);
  document.getElementById('card-picker-modal').addEventListener('click', (e) => {
    if (e.target.id === 'card-picker-modal') closeCardPickerModal();
  });
  document.getElementById('picker-orient-upright').addEventListener('click', () => {
    pickerReversed = false;
    syncPickerOrientButtons();
    renderPickerGrid();
  });
  document.getElementById('picker-orient-reversed').addEventListener('click', () => {
    pickerReversed = true;
    syncPickerOrientButtons();
    renderPickerGrid();
  });
  document.getElementById('picker-search').addEventListener('input', renderPickerGrid);
  document.querySelectorAll('.picker-suit-btn').forEach((btn) => {
    btn.addEventListener('click', () => {
      document.querySelectorAll('.picker-suit-btn').forEach((b) => b.classList.remove('active'));
      btn.classList.add('active');
      pickerSuitFilter = btn.dataset.pickerSuit;
      renderPickerGrid();
    });
  });

  // Backup & Restore (Export / Import JSON)
  document.getElementById('btn-export-json').addEventListener('click', exportBackupJson);
  document.getElementById('btn-import-json').addEventListener('click', () => {
    document.getElementById('import-json-file').click();
  });
  document.getElementById('import-json-file').addEventListener('change', (e) => {
    const file = e.target.files && e.target.files[0];
    if (file) importBackupJson(file);
    e.target.value = '';
  });

  // Library Tab
  document.getElementById('lib-search').addEventListener('input', renderLibraryGrid);
  document.getElementById('lib-mastery-filter').addEventListener('change', renderLibraryGrid);
  document.querySelectorAll('.lib-suit-btn').forEach((btn) => {
    btn.addEventListener('click', () => {
      document.querySelectorAll('.lib-suit-btn').forEach((b) => b.classList.remove('active'));
      btn.classList.add('active');
      libSuitFilter = btn.dataset.libSuit;
      renderLibraryGrid();
    });
  });

  // Modals
  document.getElementById('btn-close-card-modal').addEventListener('click', closeCardModal);
  document.getElementById('card-modal').addEventListener('click', (e) => {
    if (e.target.id === 'card-modal') closeCardModal();
  });
  document.getElementById('btn-open-cheatsheet').addEventListener('click', openCheatSheet);
  document.getElementById('btn-lib-cheatsheet').addEventListener('click', openCheatSheet);
  document.getElementById('btn-close-cheatsheet').addEventListener('click', closeCheatSheet);
  document.getElementById('cheatsheet-modal').addEventListener('click', (e) => {
    if (e.target.id === 'cheatsheet-modal') closeCheatSheet();
  });

  // Initial Renders
  pickNextFlashcard(false);
  nextElementDrill();
  renderFoolsJourney();
  renderFramingQuiz();
  startMacroDrill();
  drawContextSwitch();
  drawComboCards();
  renderSituationQuest();
  renderDailyTab();
  renderLibraryGrid();
});

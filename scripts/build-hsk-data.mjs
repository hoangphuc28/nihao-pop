import fs from 'node:fs/promises';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const ROOT = path.resolve(__dirname, '..');
const OVERLAY_PATH = path.join(__dirname, 'data', 'hsk12-vi-overlay.json');
const OUT_DIR = path.join(ROOT, 'public', 'data');

const COMPLETE_HSK_URL =
  'https://raw.githubusercontent.com/drkameleon/complete-hsk-vocabulary/main/complete.json';
const CVDICT_URL =
  'https://raw.githubusercontent.com/ph0ngp/CVDICT/main/CVDICT.u8';
const SV_BASE_URL =
  'https://raw.githubusercontent.com/binhbuithithanh/hanzi-sino-vietnamese/main/data';

async function fetchJson(url, optional = false) {
  try {
    const res = await fetch(url);
    if (!res.ok) {
      if (optional) {
        console.warn(`[warn] Optional fetch failed (${res.status}): ${url}`);
        return null;
      }
      throw new Error(`HTTP ${res.status} fetching ${url}`);
    }
    return await res.json();
  } catch (err) {
    if (optional) {
      console.warn(`[warn] Optional fetch error for ${url}: ${err.message}`);
      return null;
    }
    throw err;
  }
}

async function fetchText(url) {
  const res = await fetch(url);
  if (!res.ok) {
    throw new Error(`HTTP ${res.status} fetching ${url}`);
  }
  return await res.text();
}

function toPlainPinyin(pinyin) {
  return pinyin
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .replace(/ü/g, 'u')
    .replace(/Ü/g, 'u')
    .toLowerCase()
    .replace(/\s+/g, ' ')
    .trim();
}

function normalizeNumericPinyin(numeric) {
  return String(numeric || '')
    .toLowerCase()
    .replace(/u:/g, 'v')
    .replace(/ü/g, 'v')
    .replace(/\s+/g, ' ')
    .trim();
}

function parseTones(numericPinyin) {
  if (!numericPinyin || typeof numericPinyin !== 'string') return [5];
  const tokens = numericPinyin.trim().split(/\s+/).filter(Boolean);
  const tones = [];
  for (const tok of tokens) {
    if (!/[a-zA-Z]/.test(tok)) continue;
    const match = tok.match(/([1-5])$/);
    tones.push(match ? Number(match[1]) : 5);
  }
  return tones.length > 0 ? tones : [5];
}

function isLowPriorityMeaning(m) {
  const s = m.trim().toLowerCase();
  return (
    s.startsWith('surname ') ||
    s.startsWith('abbr. for ') ||
    s.startsWith('variant of ') ||
    s.startsWith('old variant of ') ||
    s.startsWith('used in ') ||
    s.startsWith('see ') ||
    s.includes('(archaic)') ||
    s.includes('mythical beast')
  );
}

function isLowPriorityViGloss(g) {
  const s = g.trim().toLowerCase();
  return (
    s.startsWith('lt:') ||
    s.startsWith('cl:') ||
    s.startsWith('họ ') ||
    s.startsWith('xem ') ||
    s.startsWith('biến thể ') ||
    s.startsWith('dạng cũ ') ||
    s.startsWith('viết tắt của ') ||
    s.length === 0
  );
}

function cleanCvdictGlosses(rawSlashBlock) {
  const rawParts = rawSlashBlock
    .split('/')
    .map((s) => s.trim())
    .filter(Boolean);

  // Strip classifier notes (LT:... / CL:...) and bracketed pinyin cross-refs when cleaner glosses exist
  const cleaned = rawParts
    .filter((p) => !/^LT:|^CL:/i.test(p))
    .map((p) => p.replace(/\[[a-zA-Z0-9\s:,'-]+\]/g, '').replace(/\s+/g, ' ').trim())
    .filter(Boolean);

  if (cleaned.length === 0) return '';

  const primary = cleaned.filter((p) => !isLowPriorityViGloss(p));
  const chosen = (primary.length > 0 ? primary : cleaned).slice(0, 3);
  return chosen.join('; ');
}

function parseCvdict(text) {
  // Format: Traditional Simplified [pin1 yin1] /gloss1/gloss2/
  const exactMap = new Map(); // `${simplified}|${normNumeric}` -> meaningVi
  const fallbackMap = new Map(); // simplified -> meaningVi
  const lineRe = /^(\S+)\s+(\S+)\s+\[([^\]]+)\]\s+\/(.+)\/\s*$/;

  const lines = text.split(/\r?\n/);
  for (const line of lines) {
    if (!line || line.startsWith('#')) continue;
    const m = line.match(lineRe);
    if (!m) continue;
    const simplified = m[2];
    const normNum = normalizeNumericPinyin(m[3]);
    const meaningVi = cleanCvdictGlosses(m[4]);
    if (!meaningVi) continue;

    const exactKey = `${simplified}|${normNum}`;
    if (!exactMap.has(exactKey)) {
      exactMap.set(exactKey, meaningVi);
    }
    if (!fallbackMap.has(simplified)) {
      fallbackMap.set(simplified, meaningVi);
    } else {
      // Prefer non-surname / lowercase pinyin entry as fallback
      const existing = fallbackMap.get(simplified);
      if (isLowPriorityViGloss(existing) && !isLowPriorityViGloss(meaningVi)) {
        fallbackMap.set(simplified, meaningVi);
      }
    }
  }
  return { exactMap, fallbackMap };
}

function pickBestForm(item, overlay, svChar) {
  const forms = Array.isArray(item.forms) ? item.forms : [];
  if (forms.length === 0) return null;
  if (forms.length === 1) return forms[0];

  if (overlay?.pinyin) {
    const exactTarget = overlay.pinyin.trim();
    const exactMatches = forms.filter(
      (f) => (f.transcriptions?.pinyin || '').trim() === exactTarget,
    );
    const matches =
      exactMatches.length > 0
        ? exactMatches
        : forms.filter(
            (f) =>
              (f.transcriptions?.pinyin || '').trim().toLowerCase() ===
              exactTarget.toLowerCase(),
          );
    if (matches.length === 1) return matches[0];
    if (matches.length > 1) {
      const nonVariant = matches.find(
        (f) => !(f.meanings || []).every(isLowPriorityMeaning),
      );
      return nonVariant || matches[0];
    }
  }

  const allUppercase = forms.every((f) => {
    const p = (f.transcriptions?.pinyin || '').trim();
    return p.length > 0 && p[0] === p[0].toUpperCase() && p[0] !== p[0].toLowerCase();
  });

  let best = forms[0];
  let bestScore = -Infinity;

  for (const f of forms) {
    const meanings = Array.isArray(f.meanings) ? f.meanings : [];
    const pinyin = (f.transcriptions?.pinyin || '').trim();
    let score = 0;

    if (meanings.length === 0) {
      score -= 100;
    } else if (meanings.every(isLowPriorityMeaning)) {
      score -= 80;
    } else {
      const goodMeanings = meanings.filter((m) => !isLowPriorityMeaning(m)).length;
      score += Math.min(goodMeanings, 8) * 5;
    }

    const startsUpper =
      pinyin.length > 0 &&
      pinyin[0] === pinyin[0].toUpperCase() &&
      pinyin[0] !== pinyin[0].toLowerCase();
    if (startsUpper && !allUppercase) {
      score -= 40;
    }

    if (svChar?.pinyin && pinyin.toLowerCase() === svChar.pinyin.toLowerCase()) {
      score += 25;
    }

    if (score > bestScore) {
      bestScore = score;
      best = f;
    }
  }

  return best;
}

function buildHanViet(hanzi, charSvMap) {
  const chars = [...hanzi];
  if (chars.length === 0) return undefined;
  const parts = [];
  for (const ch of chars) {
    const info = charSvMap.get(ch);
    if (!info?.sinoViet) return undefined;
    const primary = info.sinoViet.split(/[,/]/)[0].trim();
    if (!primary) return undefined;
    parts.push(primary.toLocaleUpperCase('vi-VN'));
  }
  return parts.join(' ');
}

async function main() {
  console.log('Fetching complete-hsk-vocabulary (HSK 3.0) & CVDICT.u8...');
  const [completeData, cvdictText] = await Promise.all([
    fetchJson(COMPLETE_HSK_URL, false),
    fetchText(CVDICT_URL),
  ]);
  console.log(`Loaded ${completeData.length} raw entries from complete.json`);

  const cvdict = parseCvdict(cvdictText);
  console.log(
    `Indexed CVDICT: ${cvdict.exactMap.size} exact (hanzi+pinyin) | ${cvdict.fallbackMap.size} unique simplified entries`,
  );

  console.log('Fetching hanzi-sino-vietnamese datasets...');
  const svUrls = [
    `${SV_BASE_URL}/by-level/hsk1.json`,
    `${SV_BASE_URL}/by-level/hsk2.json`,
    `${SV_BASE_URL}/by-level/hsk3.json`,
    `${SV_BASE_URL}/by-level/hsk4.json`,
    `${SV_BASE_URL}/by-level/hsk5.json`,
    `${SV_BASE_URL}/by-level/hsk6.json`,
    `${SV_BASE_URL}/characters.json`,
  ];
  const svResults = await Promise.all(svUrls.map((u) => fetchJson(u, true)));

  const charSvMap = new Map();
  for (const dataset of svResults) {
    if (!Array.isArray(dataset)) continue;
    for (const row of dataset) {
      if (!row?.hanzi || [...row.hanzi].length !== 1) continue;
      if (!charSvMap.has(row.hanzi)) {
        charSvMap.set(row.hanzi, {
          sinoViet: typeof row.sinoViet === 'string' ? row.sinoViet.trim() : undefined,
          meaningVi: typeof row.meaningVi === 'string' ? row.meaningVi.trim() : undefined,
          pinyin: typeof row.pinyin === 'string' ? row.pinyin.trim() : undefined,
        });
      }
    }
  }
  console.log(`Indexed ${charSvMap.size} single-character Sino-Vietnamese entries`);

  const overlayRaw = await fs.readFile(OVERLAY_PATH, 'utf8');
  const overlayMap = JSON.parse(overlayRaw);

  for (const [hanzi, ov] of Object.entries(overlayMap)) {
    if ([...hanzi].length === 1 && ov.hanViet && !charSvMap.has(hanzi)) {
      charSvMap.set(hanzi, {
        sinoViet: ov.hanViet,
        meaningVi: ov.meaningVi,
        pinyin: ov.pinyin,
      });
    }
  }

  await fs.mkdir(OUT_DIR, { recursive: true });

  const manifest = {
    standard: 'hsk-3.0',
    levels: {},
    totalWords: 0,
  };

  const LEVELS = [1, 2, 3, 4, 5, 6, 7];

  for (const level of LEVELS) {
    const tag = `new-${level}`;
    const seen = new Set();
    const rawItems = [];

    for (const item of completeData) {
      if (!Array.isArray(item.level) || !item.level.includes(tag)) continue;
      if (!item.simplified || seen.has(item.simplified)) continue;
      seen.add(item.simplified);
      rawItems.push(item);
    }

    const entries = [];
    let withMeaningVi = 0;
    let withHanViet = 0;

    for (let i = 0; i < rawItems.length; i++) {
      const item = rawItems[i];
      const hanzi = item.simplified;
      const chars = [...hanzi];
      const overlay = overlayMap[hanzi];
      const svChar = chars.length === 1 ? charSvMap.get(hanzi) : undefined;
      const form = pickBestForm(item, overlay, svChar);

      if (!form) continue;

      const pinyin = (form.transcriptions?.pinyin || '').trim();
      const pinyinPlain = toPlainPinyin(pinyin);
      const numericRaw = form.transcriptions?.numeric || '';
      const tones = parseTones(numericRaw);
      const meaningEn = (Array.isArray(form.meanings) ? form.meanings : [])
        .map((m) => String(m).trim())
        .filter(Boolean);

      if (meaningEn.length === 0) {
        meaningEn.push(hanzi);
      }

      // MeaningVi priority:
      // 1. Curated natural Vietnamese overlay (highest quality for core beginner words)
      // 2. CVDICT exact (simplified + numeric pinyin)
      // 3. CVDICT fallback (simplified)
      // 4. Single-character verified meaningVi from hanzi-sino-vietnamese
      // Never concatenate character-by-character Vietnamese glosses for multi-char compounds!
      const normNum = normalizeNumericPinyin(numericRaw);
      let meaningVi;
      if (overlay?.meaningVi) {
        meaningVi = overlay.meaningVi.trim();
      } else if (cvdict.exactMap.has(`${hanzi}|${normNum}`)) {
        meaningVi = cvdict.exactMap.get(`${hanzi}|${normNum}`);
      } else if (cvdict.fallbackMap.has(hanzi)) {
        meaningVi = cvdict.fallbackMap.get(hanzi);
      } else if (chars.length === 1 && svChar?.meaningVi) {
        meaningVi = svChar.meaningVi.trim();
      }

      const hanViet =
        overlay?.hanViet?.trim().toLocaleUpperCase('vi-VN') ||
        buildHanViet(hanzi, charSvMap);

      const entry = {
        id: `hsk${level}-${String(i + 1).padStart(4, '0')}`,
        hanzi,
        ...(form.traditional && form.traditional !== hanzi
          ? { traditional: form.traditional }
          : {}),
        pinyin,
        pinyinPlain,
        tones,
        meaningEn,
        ...(meaningVi ? { meaningVi } : {}),
        ...(hanViet ? { hanViet } : {}),
        ...(item.radical ? { radical: item.radical } : {}),
        ...(Array.isArray(item.pos) && item.pos.length > 0 ? { pos: item.pos } : {}),
        hsk: level,
        ...(typeof item.frequency === 'number' ? { freq: item.frequency } : {}),
      };

      if (entry.meaningVi) withMeaningVi++;
      if (entry.hanViet) withHanViet++;
      entries.push(entry);
    }

    const fileName = `hsk-${level}.json`;
    const filePath = path.join(OUT_DIR, fileName);
    await fs.writeFile(filePath, JSON.stringify(entries), 'utf8');

    manifest.levels[level] = {
      count: entries.length,
      file: `/data/${fileName}`,
      label: level === 7 ? 'HSK 7–9' : `HSK ${level}`,
    };
    manifest.totalWords += entries.length;

    console.log(
      `${level === 7 ? 'HSK 7–9' : `HSK ${level}`}: ${entries.length} words | meaningVi: ${withMeaningVi}/${entries.length} (${Math.round(
        (withMeaningVi / entries.length) * 100,
      )}%) | hanViet: ${withHanViet}/${entries.length} (${Math.round(
        (withHanViet / entries.length) * 100,
      )}%)`,
    );
  }

  await fs.writeFile(
    path.join(OUT_DIR, 'hsk-manifest.json'),
    JSON.stringify(manifest, null, 2) + '\n',
    'utf8',
  );
  console.log(`Done! Total HSK 3.0 words: ${manifest.totalWords}`);
}

main().catch((err) => {
  console.error(err);
  process.exit(1);
});

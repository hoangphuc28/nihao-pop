import fs from 'node:fs/promises';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const ROOT = path.resolve(__dirname, '..');
const OVERLAY_PATH = path.join(__dirname, 'data', 'hsk12-vi-overlay.json');
const OUT_DIR = path.join(ROOT, 'public', 'data');

const COMPLETE_HSK_URL =
  'https://raw.githubusercontent.com/drkameleon/complete-hsk-vocabulary/main/complete.json';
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

function parseTones(numericPinyin) {
  if (!numericPinyin || typeof numericPinyin !== 'string') return [5];
  const tokens = numericPinyin.trim().split(/\s+/).filter(Boolean);
  const tones = [];
  for (const tok of tokens) {
    // Skip pure punctuation tokens
    if (!/[a-zA-Z]/.test(tok)) continue;
    const match = tok.match(/([1-5])$/);
    if (match) {
      tones.push(Number(match[1]));
    } else {
      tones.push(5);
    }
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

function pickBestForm(item, overlay, svChar) {
  const forms = Array.isArray(item.forms) ? item.forms : [];
  if (forms.length === 0) return null;
  if (forms.length === 1) return forms[0];

  // 1. Explicit pinyin disambiguation from curated overlay
  if (overlay?.pinyin) {
    const exactTarget = overlay.pinyin.trim();
    const exactMatches = forms.filter(
      (f) => (f.transcriptions?.pinyin || '').trim() === exactTarget,
    );
    const matches =
      exactMatches.length > 0
        ? exactMatches
        : forms.filter(
            (f) => (f.transcriptions?.pinyin || '').trim().toLowerCase() === exactTarget.toLowerCase(),
          );
    if (matches.length === 1) return matches[0];
    if (matches.length > 1) {
      // Prefer non-variant form among exact pinyin matches
      const nonVariant = matches.find(
        (f) => !(f.meanings || []).every(isLowPriorityMeaning),
      );
      return nonVariant || matches[0];
    }
  }

  // 2. Score each form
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

    // Bonus if single-character pinyin matches the Sino-Vietnamese dataset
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
    // Some entries may have multiple readings separated by comma/slash; take first primary reading
    const primary = info.sinoViet.split(/[,/]/)[0].trim();
    if (!primary) return undefined;
    parts.push(primary.toLocaleUpperCase('vi-VN'));
  }
  return parts.join(' ');
}

async function main() {
  console.log('Fetching complete-hsk-vocabulary...');
  const completeData = await fetchJson(COMPLETE_HSK_URL, false);
  console.log(`Loaded ${completeData.length} raw entries from complete.json`);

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

  // Supplement charSvMap with single-char hanViet from curated overlay if missing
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
    levels: {},
    totalWords: 0,
  };

  for (const level of [1, 2, 3, 4, 5, 6]) {
    const tag = `old-${level}`;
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
      const tones = parseTones(form.transcriptions?.numeric || '');
      const meaningEn = (Array.isArray(form.meanings) ? form.meanings : [])
        .map((m) => String(m).trim())
        .filter(Boolean);

      if (meaningEn.length === 0) {
        meaningEn.push(hanzi);
      }

      // MeaningVi rule:
      // - HSK 1-2: 100% curated natural Vietnamese from overlayMap
      // - HSK 3-6: NEVER concatenate character-by-character Vietnamese glosses!
      //   Only populate if explicitly curated OR single character with verified meaningVi.
      let meaningVi;
      if (overlay?.meaningVi) {
        meaningVi = overlay.meaningVi.trim();
      } else if (chars.length === 1 && svChar?.meaningVi) {
        meaningVi = svChar.meaningVi.trim();
      }

      // HanViet rule:
      // - Curated overlay hanViet if provided, else uppercase space-separated per character
      //   when ALL characters have a Sino-Vietnamese reading.
      const hanViet =
        overlay?.hanViet?.trim().toLocaleUpperCase('vi-VN') ||
        buildHanViet(hanzi, charSvMap);

      const entry = {
        id: `hsk${level}-${String(i + 1).padStart(3, '0')}`,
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

    // Assertions
    if (level <= 2) {
      const missing = entries.filter((e) => !e.meaningVi).map((e) => e.hanzi);
      if (missing.length > 0) {
        throw new Error(
          `HSK ${level} has ${missing.length} entries missing meaningVi: ${missing.join(', ')}`,
        );
      }
    } else {
      const illegalMulti = entries.filter(
        (e) => [...e.hanzi].length > 1 && e.meaningVi && !overlayMap[e.hanzi]?.meaningVi,
      );
      if (illegalMulti.length > 0) {
        throw new Error(
          `HSK ${level} has ${illegalMulti.length} uncurated multi-char meaningVi entries`,
        );
      }
    }

    const fileName = `hsk-${level}.json`;
    const filePath = path.join(OUT_DIR, fileName);
    await fs.writeFile(filePath, JSON.stringify(entries), 'utf8');

    manifest.levels[level] = {
      count: entries.length,
      file: `/data/${fileName}`,
    };
    manifest.totalWords += entries.length;

    console.log(
      `HSK ${level}: ${entries.length} words | meaningVi: ${withMeaningVi}/${entries.length} (${Math.round(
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
  console.log(`Done! Total words: ${manifest.totalWords}`);
}

main().catch((err) => {
  console.error(err);
  process.exit(1);
});

import { Product } from '../types';

export interface SearchSuggestionsResult {
  products: Product[];
  categories: string[];
  brands: string[];
  totalMatches: number;
  isFuzzyFallback: boolean;
}

const normalizeText = (text: string): string =>
  text
    .toLowerCase()
    .normalize('NFKD')
    .replace(/[\u0300-\u036f]/g, '')
    .replace(/\s+/g, ' ')
    .trim();

const compactText = (text: string): string =>
  normalizeText(text).replace(/[^a-z0-9]/g, '');

// Fast bounded Levenshtein check (returns true if edit distance <= maxDist)
const isWithinEditDistance = (a: string, b: string, maxDist: number): boolean => {
  if (a === b) return true;
  const lenA = a.length;
  const lenB = b.length;
  if (Math.abs(lenA - lenB) > maxDist) return false;

  const prev = new Array<number>(lenB + 1);
  const curr = new Array<number>(lenB + 1);
  for (let j = 0; j <= lenB; j++) prev[j] = j;

  for (let i = 1; i <= lenA; i++) {
    curr[0] = i;
    let rowMin = curr[0];
    const ca = a.charCodeAt(i - 1);
    for (let j = 1; j <= lenB; j++) {
      const cost = ca === b.charCodeAt(j - 1) ? 0 : 1;
      const val = Math.min(prev[j] + 1, curr[j - 1] + 1, prev[j - 1] + cost);
      curr[j] = val;
      if (val < rowMin) rowMin = val;
    }
    if (rowMin > maxDist) return false;
    for (let j = 0; j <= lenB; j++) prev[j] = curr[j];
  }
  return prev[lenB] <= maxDist;
};

interface ProductIndex {
  skuNorm: string;
  skuCompact: string;
  namaNorm: string;
  namaCompact: string;
  haystackNorm: string;
  haystackCompact: string;
  words: string[];
}

const buildProductIndex = (p: Product): ProductIndex => {
  const skuNorm = normalizeText(p.sku || '');
  const namaNorm = normalizeText(p.nama || '');
  const merkNorm = normalizeText(p.merk && p.merk !== '-' ? p.merk : '');
  const katNorm = normalizeText(p.kategori && p.kategori !== '-' ? p.kategori : '');
  const varNorm = normalizeText(p.variasi || '');
  const infoNorm = normalizeText(p.infoUnit || '');
  const unitNorm = normalizeText(p.unit && p.unit !== '-' ? p.unit : '');

  const haystackNorm = [namaNorm, skuNorm, merkNorm, katNorm, varNorm, infoNorm, unitNorm]
    .filter(Boolean)
    .join(' ');
  const haystackCompact = haystackNorm.replace(/[^a-z0-9]/g, '');
  const words = Array.from(
    new Set(
      haystackNorm
        .split(/[^a-z0-9]+/)
        .filter((w) => w.length >= 2)
    )
  );

  return {
    skuNorm,
    skuCompact: skuNorm.replace(/[^a-z0-9]/g, ''),
    namaNorm,
    namaCompact: namaNorm.replace(/[^a-z0-9]/g, ''),
    haystackNorm,
    haystackCompact,
    words,
  };
};

// WeakMap cache so repeated typing over thousands of products stays instant
const indexCache = new WeakMap<Product, ProductIndex>();
const getProductIndex = (p: Product): ProductIndex => {
  let cached = indexCache.get(p);
  if (!cached) {
    cached = buildProductIndex(p);
    indexCache.set(p, cached);
  }
  return cached;
};

const tokenMatchesFuzzy = (token: string, tokenCompact: string, idx: ProductIndex): boolean => {
  if (idx.haystackNorm.includes(token)) return true;
  if (tokenCompact && idx.haystackCompact.includes(tokenCompact)) return true;

  const target = tokenCompact || token;
  if (target.length < 4) return false;
  const maxDist = target.length >= 8 ? 2 : 1;

  for (const w of idx.words) {
    if (Math.abs(w.length - target.length) <= maxDist && isWithinEditDistance(target, w, maxDist)) {
      return true;
    }
  }
  return false;
};

const scoreProduct = (
  p: Product,
  queryNorm: string,
  queryCompact: string,
  tokens: string[],
  tokenCompacts: string[]
): { score: number; isStrict: boolean } => {
  const idx = getProductIndex(p);

  let score = 0;
  let exactFieldBonus = false;

  // Exact/prefix SKU matches
  if (idx.skuNorm && idx.skuNorm === queryNorm) {
    score += 1000;
    exactFieldBonus = true;
  } else if (queryCompact && idx.skuCompact && idx.skuCompact === queryCompact) {
    score += 950;
    exactFieldBonus = true;
  } else if (idx.skuNorm && idx.skuNorm.startsWith(queryNorm)) {
    score += 500;
    exactFieldBonus = true;
  } else if (queryCompact && idx.skuCompact && idx.skuCompact.startsWith(queryCompact)) {
    score += 450;
    exactFieldBonus = true;
  } else if (queryCompact.length >= 2 && idx.skuCompact.includes(queryCompact)) {
    score += 300;
    exactFieldBonus = true;
  }

  // Exact phrase in name or across all fields
  if (idx.namaNorm.includes(queryNorm)) {
    score += idx.namaNorm.startsWith(queryNorm) ? 280 : 220;
    exactFieldBonus = true;
  } else if (queryCompact.length >= 2 && idx.namaCompact.includes(queryCompact)) {
    score += 180;
    exactFieldBonus = true;
  } else if (queryCompact.length >= 3 && idx.haystackCompact.includes(queryCompact)) {
    score += 140;
    exactFieldBonus = true;
  }

  // Any-order token matching (strict across name & all fields)
  let nameTokenHits = 0;
  let strictTokenHits = 0;
  let fuzzyTokenHits = 0;

  for (let i = 0; i < tokens.length; i++) {
    const t = tokens[i];
    const tc = tokenCompacts[i];
    const inName = idx.namaNorm.includes(t) || (tc.length >= 2 && idx.namaCompact.includes(tc));
    const inAll = idx.haystackNorm.includes(t) || (tc.length >= 2 && idx.haystackCompact.includes(tc));

    if (inName) {
      nameTokenHits++;
      strictTokenHits++;
      fuzzyTokenHits++;
    } else if (inAll) {
      strictTokenHits++;
      fuzzyTokenHits++;
    } else if (tokenMatchesFuzzy(t, tc, idx)) {
      fuzzyTokenHits++;
    }
  }

  if (tokens.length > 0 && nameTokenHits === tokens.length) {
    score += 120 + nameTokenHits * 15;
    return { score, isStrict: true };
  }

  if (tokens.length > 0 && strictTokenHits === tokens.length) {
    score += 75 + strictTokenHits * 12 + nameTokenHits * 8;
    return { score, isStrict: true };
  }

  if (exactFieldBonus) {
    return { score: score + strictTokenHits * 10, isStrict: true };
  }

  // Fuzzy fallback: all tokens match with minor typos
  if (tokens.length > 0 && fuzzyTokenHits === tokens.length) {
    score += 45 + strictTokenHits * 10 + nameTokenHits * 6;
    return { score, isStrict: false };
  }

  // Partial fallback for multi-word queries (>= 2 words, match at least half rounded up)
  if (tokens.length >= 2) {
    const minNeeded = Math.ceil(tokens.length * 0.6);
    if (fuzzyTokenHits >= minNeeded) {
      score += fuzzyTokenHits * 14 + strictTokenHits * 8 + nameTokenHits * 6;
      return { score, isStrict: false };
    }
  }

  return { score: 0, isStrict: false };
};

/**
 * Filter dan urutkan produk berdasarkan relevansi dari segala arah:
 * - Urutan kata bebas ("tape 3m 1/2" == "1/2 foam 3m")
 * - Semua kolom (nama, SKU, merk, kategori, variasi, info unit, satuan)
 * - Abaikan spasi & tanda baca ("110s12" == "110-S12")
 * - Toleransi salah ketik ringan (typo)
 */
export function filterAndRankProducts(products: Product[], rawQuery: string): Product[] {
  const queryNorm = normalizeText(rawQuery);
  if (!queryNorm) return products;

  const queryCompact = compactText(queryNorm);
  const tokens = queryNorm.split(/\s+/).filter(Boolean);
  const tokenCompacts = tokens.map((t) => compactText(t));

  const strictMatches: Array<{ p: Product; score: number }> = [];
  const fuzzyMatches: Array<{ p: Product; score: number }> = [];

  for (const p of products) {
    const res = scoreProduct(p, queryNorm, queryCompact, tokens, tokenCompacts);
    if (res.score <= 0) continue;
    if (res.isStrict) {
      strictMatches.push({ p, score: res.score });
    } else {
      fuzzyMatches.push({ p, score: res.score });
    }
  }

  if (strictMatches.length > 0) {
    strictMatches.sort((a, b) => b.score - a.score || a.p.nama.localeCompare(b.p.nama));
    return strictMatches.map((m) => m.p);
  }

  fuzzyMatches.sort((a, b) => b.score - a.score || a.p.nama.localeCompare(b.p.nama));
  return fuzzyMatches.map((m) => m.p);
}

/**
 * Menghasilkan rekomendasi produk, kategori, dan merk secara real-time saat mengetik.
 */
export function getSearchSuggestions(
  products: Product[],
  availableCategories: string[],
  availableBrands: string[],
  rawQuery: string,
  maxProducts = 8
): SearchSuggestionsResult {
  const queryNorm = normalizeText(rawQuery);
  if (!queryNorm) {
    return {
      products: [],
      categories: availableCategories.slice(0, 6),
      brands: availableBrands.slice(0, 6),
      totalMatches: 0,
      isFuzzyFallback: false,
    };
  }

  const queryCompact = compactText(queryNorm);
  const tokens = queryNorm.split(/\s+/).filter(Boolean);
  const tokenCompacts = tokens.map((t) => compactText(t));

  const matchTax = (label: string): boolean => {
    const norm = normalizeText(label);
    const comp = compactText(label);
    if (norm.includes(queryNorm) || (queryCompact.length >= 2 && comp.includes(queryCompact))) {
      return true;
    }
    return tokens.some((t, i) => {
      const tc = tokenCompacts[i];
      if (t.length < 2) return false;
      if (norm.includes(t) || (tc.length >= 2 && comp.includes(tc))) return true;
      if (tc.length >= 4) {
        const words = norm.split(/[^a-z0-9]+/).filter((w) => w.length >= 3);
        return words.some((w) => isWithinEditDistance(tc, w, tc.length >= 8 ? 2 : 1));
      }
      return false;
    });
  };

  const matchedCategories = availableCategories.filter(matchTax).slice(0, 4);
  const matchedBrands = availableBrands.filter(matchTax).slice(0, 4);

  const strictMatches: Array<{ p: Product; score: number }> = [];
  const fuzzyMatches: Array<{ p: Product; score: number }> = [];

  for (const p of products) {
    const res = scoreProduct(p, queryNorm, queryCompact, tokens, tokenCompacts);
    if (res.score <= 0) continue;
    if (res.isStrict) {
      strictMatches.push({ p, score: res.score });
    } else {
      fuzzyMatches.push({ p, score: res.score });
    }
  }

  if (strictMatches.length > 0) {
    strictMatches.sort((a, b) => b.score - a.score || a.p.nama.localeCompare(b.p.nama));
    return {
      products: strictMatches.slice(0, maxProducts).map((m) => m.p),
      categories: matchedCategories,
      brands: matchedBrands,
      totalMatches: strictMatches.length,
      isFuzzyFallback: false,
    };
  }

  fuzzyMatches.sort((a, b) => b.score - a.score || a.p.nama.localeCompare(b.p.nama));
  return {
    products: fuzzyMatches.slice(0, maxProducts).map((m) => m.p),
    categories: matchedCategories,
    brands: matchedBrands,
    totalMatches: fuzzyMatches.length,
    isFuzzyFallback: fuzzyMatches.length > 0,
  };
}

export function parseCSV(rawText: string): string[][] {
  if (!rawText) return [];
  const text = rawText.charCodeAt(0) === 0xFEFF ? rawText.slice(1) : rawText;
  const lines: string[][] = [];
  let row: string[] = [""];
  let inQuotes = false;
  
  for (let i = 0; i < text.length; i++) {
    const char = text[i];
    const nextChar = text[i + 1];
    
    if (char === '"') {
      if (inQuotes && nextChar === '"') {
        row[row.length - 1] += '"';
        i++; // skip next quote
      } else {
        inQuotes = !inQuotes;
      }
    } else if (char === ',' && !inQuotes) {
      row.push("");
    } else if ((char === '\r' || char === '\n') && !inQuotes) {
      if (char === '\r' && nextChar === '\n') {
        i++;
      }
      lines.push(row);
      row = [""];
    } else {
      row[row.length - 1] += char;
    }
  }
  if (row.length > 1 || row[0] !== "") {
    lines.push(row);
  }
  return lines;
}

export function parsePrice(val: string): number {
  if (!val) return 0;
  const cleaned = val.replace(/[^0-9]/g, '');
  return parseInt(cleaned) || 0;
}

export function formatNumber(num: number): string {
  return num.toLocaleString('id-ID');
}

export function formatRupiah(num: number): string {
  return `Rp ${formatNumber(num)}`;
}

export function hexToRgb(hex: string): { r: number; g: number; b: number } | null {
  const result = /^#?([a-f\d]{2})([a-f\d]{2})([a-f\d]{2})$/i.exec(hex);
  return result ? {
    r: parseInt(result[1], 16),
    g: parseInt(result[2], 16),
    b: parseInt(result[3], 16)
  } : null;
}

export function rgbToValuesString(r: number, g: number, b: number): string {
  return `${r} ${g} ${b}`;
}

export function mixColor(
  rgb: { r: number; g: number; b: number },
  target: { r: number; g: number; b: number },
  factor: number
): { r: number; g: number; b: number } {
  return {
    r: Math.round(rgb.r + (target.r - rgb.r) * factor),
    g: Math.round(rgb.g + (target.g - rgb.g) * factor),
    b: Math.round(rgb.b + (target.b - rgb.b) * factor),
  };
}

export function getFormattedDate(): string {
  const dateObj = new Date();
  return dateObj.toLocaleDateString('id-ID', {
    weekday: 'long',
    day: 'numeric',
    month: 'long',
    year: 'numeric',
    hour: '2-digit',
    minute: '2-digit'
  });
}

export function parseDate(dateStr: string | null | undefined): Date | null {
  if (!dateStr || dateStr === '-') return null;
  const cleanStr = dateStr.trim();
  const spaceParts = cleanStr.split(/\s+/);
  const datePart = spaceParts[0];
  const timePart = spaceParts[1] || '';
  
  const dateSubparts = datePart.split(/[-/]/);
  if (dateSubparts.length !== 3) {
    const native = new Date(cleanStr);
    return isNaN(native.getTime()) ? null : native;
  }
  
  let year = 0;
  let month = 0;
  let day = 0;
  
  if (dateSubparts[0].length === 4) {
    year = parseInt(dateSubparts[0], 10);
    month = parseInt(dateSubparts[1], 10) - 1;
    day = parseInt(dateSubparts[2], 10);
  } else {
    day = parseInt(dateSubparts[0], 10);
    month = parseInt(dateSubparts[1], 10) - 1;
    year = parseInt(dateSubparts[2], 10);
  }
  
  let hour = 0;
  let minute = 0;
  let second = 0;
  
  if (timePart) {
    const timeSubparts = timePart.split(/[:.]/);
    if (timeSubparts.length >= 1) hour = parseInt(timeSubparts[0], 10) || 0;
    if (timeSubparts.length >= 2) minute = parseInt(timeSubparts[1], 10) || 0;
    if (timeSubparts.length >= 3) second = parseInt(timeSubparts[2], 10) || 0;
  }
  
  const d = new Date(year, month, day, hour, minute, second);
  return isNaN(d.getTime()) ? null : d;
}

export const isNewUpdate = (dateStr: string | null | undefined): boolean => {
  if (!dateStr || dateStr === '-') return false;
  try {
    const d = parseDate(dateStr);
    if (!d) return false;
    const now = new Date();
    const diffMs = now.getTime() - d.getTime();
    // 24 hours = 24 * 60 * 60 * 1000 = 86400000 ms
    // We allow a negative difference of up to 12 hours to handle potential timezone shifts
    return diffMs <= 86400000 && diffMs >= -43200000;
  } catch (e) {
    return false;
  }
};

export function extractDriveFileId(raw: string | null | undefined): string | null {
  if (!raw) return null;
  const trimmed = raw.trim();
  if (!trimmed || trimmed === '-') return null;
  const dMatch = trimmed.match(/\/d\/([A-Za-z0-9_-]{10,})/);
  if (dMatch) return dMatch[1];
  const idMatch = trimmed.match(/[?&]id=([A-Za-z0-9_-]{10,})/);
  if (idMatch) return idMatch[1];
  return trimmed;
}

export function getGoogleDriveThumbnail(imgId: string | null | undefined, size: number = 320): string {
  const cleanId = extractDriveFileId(imgId);
  if (!cleanId) {
    return `https://placehold.co/${size}x${size}/f8fafc/94a3b8?text=Gambar+belum+tersedia`;
  }
  // lh3.googleusercontent.com serves the image directly (HTTP 200) with Access-Control-Allow-Origin: *
  // Avoids the 302 redirect from drive.google.com/thumbnail that blocks CORS canvas/PDF exports.
  return `https://lh3.googleusercontent.com/d/${encodeURIComponent(cleanId)}=w${size}`;
}

export interface GrosirThresholdInfo {
  minQty: number;
  targetUnit: string;
  sourceText: string;
}

/**
 * Parse kolom "Info Unit" untuk mendapatkan minimal qty 1 DUS / 1 PAK agar otomatis dapat harga Grosir.
 * Mendukung format tunggal maupun berantai:
 * - "1 DUS = 36 ROLL" -> { minQty: 36, targetUnit: "ROLL" }
 * - "1 DUS = 80 BOX" -> { minQty: 80, targetUnit: "BOX" }
 * - "1 DUS = 4 BOX, 1 BOX = 12 SET" -> { minQty: 48, targetUnit: "SET" } (atau 4 jika productUnit === "BOX")
 * - "1 ROLL" / "1 SET" -> null
 */
export function parseGrosirThresholdFromInfoUnit(
  infoUnit: string | null | undefined,
  productUnit?: string | null
): GrosirThresholdInfo | null {
  if (!infoUnit || !infoUnit.includes('=')) return null;
  const cleanInfo = infoUnit.trim();
  const normalizedProductUnit = (productUnit || '').trim().toUpperCase();

  // Split chained definitions like "1 DUS = 4 BOX, 1 BOX = 12 SET"
  const parts = cleanInfo.split(/[,;/\n]+/).map((s) => s.trim()).filter(Boolean);
  interface ConvPair {
    fromQty: number;
    fromUnit: string;
    toQty: number;
    toUnit: string;
  }

  const pairs: ConvPair[] = [];
  for (const part of parts) {
    const match = part.match(/(\d+(?:[.,]\d+)?)\s*([A-Za-z]+)\s*=\s*(\d+(?:[.,]\d+)?)\s*([A-Za-z]+)/);
    if (match) {
      const fromQty = parseFloat(match[1].replace(',', '.'));
      const fromUnit = match[2].toUpperCase();
      const toQty = parseFloat(match[3].replace(',', '.'));
      const toUnit = match[4].toUpperCase();
      if (fromQty > 0 && toQty > 0) {
        pairs.push({ fromQty, fromUnit, toQty, toUnit });
      }
    }
  }

  if (pairs.length === 0) return null;

  // Compute multiplier starting from the first (largest) unit in the chain
  let currentQty = pairs[0].toQty / pairs[0].fromQty;
  let currentUnit = pairs[0].toUnit;

  // If the product's unit matches the first conversion target directly, stop there
  if (normalizedProductUnit && currentUnit === normalizedProductUnit) {
    const minQty = Math.round(currentQty);
    return minQty > 1 ? { minQty, targetUnit: currentUnit, sourceText: cleanInfo } : null;
  }

  // Otherwise follow chained conversions (e.g., DUS -> BOX -> SET)
  for (let i = 1; i < pairs.length; i++) {
    const next = pairs[i];
    if (next.fromUnit === currentUnit) {
      currentQty = currentQty * (next.toQty / next.fromQty);
      currentUnit = next.toUnit;
      if (normalizedProductUnit && currentUnit === normalizedProductUnit) {
        break;
      }
    }
  }

  const finalQty = Math.round(currentQty);
  if (finalQty > 1) {
    return { minQty: finalQty, targetUnit: currentUnit, sourceText: cleanInfo };
  }
  return null;
}

export interface UnitAddOption {
  label: string;
  unitName: string;
  qty: number;
  detailText: string;
  isBulk: boolean;
}

/**
 * Menghasilkan daftar opsi tambah ke keranjang dari kolom "Info Unit".
 * Contoh:
 * - "1 DUS = 36 ROLL" (unit: ROLL) -> [ { 1 ROLL, qty: 1 }, { 1 DUS, qty: 36 } ]
 * - "1 DUS = 4 BOX, 1 BOX = 12 SET" (unit: SET) -> [ { 1 SET, qty: 1 }, { 1 BOX, qty: 12 }, { 1 DUS, qty: 48 } ]
 * - "1 ROLL" / "" -> [] (tidak perlu popup, langsung tambah 1)
 */
export function parseUnitOptionsFromInfoUnit(
  infoUnit: string | null | undefined,
  productUnit?: string | null
): UnitAddOption[] {
  if (!infoUnit || !infoUnit.includes('=')) return [];
  const cleanInfo = infoUnit.trim();
  const parts = cleanInfo.split(/[,;/\n]+/).map((s) => s.trim()).filter(Boolean);

  interface ConvPair {
    fromQty: number;
    fromUnit: string;
    toQty: number;
    toUnit: string;
  }

  const pairs: ConvPair[] = [];
  for (const part of parts) {
    const match = part.match(/(\d+(?:[.,]\d+)?)\s*([A-Za-z]+)\s*=\s*(\d+(?:[.,]\d+)?)\s*([A-Za-z]+)/);
    if (match) {
      const fromQty = parseFloat(match[1].replace(',', '.'));
      const fromUnit = match[2].toUpperCase();
      const toQty = parseFloat(match[3].replace(',', '.'));
      const toUnit = match[4].toUpperCase();
      if (fromQty > 0 && toQty > 0 && fromUnit !== toUnit) {
        pairs.push({ fromQty, fromUnit, toQty, toUnit });
      }
    }
  }

  if (pairs.length === 0) return [];

  const normalizedProductUnit = (productUnit || '').trim().toUpperCase();
  const baseUnit =
    normalizedProductUnit && normalizedProductUnit !== '-'
      ? normalizedProductUnit
      : pairs[pairs.length - 1].toUnit;

  // Map unit -> qty in baseUnit
  const multipliers: Record<string, number> = { [baseUnit]: 1 };

  // Propagate conversions regardless of ordering (max 6 passes)
  for (let pass = 0; pass < 6; pass++) {
    let changed = false;
    for (const pair of pairs) {
      const ratio = pair.toQty / pair.fromQty; // 1 fromUnit = ratio * toUnit
      if (multipliers[pair.toUnit] !== undefined && multipliers[pair.fromUnit] === undefined) {
        const nextVal = multipliers[pair.toUnit] * ratio;
        if (nextVal > 1) {
          multipliers[pair.fromUnit] = nextVal;
          changed = true;
        }
      }
    }
    if (!changed) break;
  }

  const bulkOptions: UnitAddOption[] = [];
  for (const [unitName, rawQty] of Object.entries(multipliers)) {
    if (unitName === baseUnit) continue;
    const qty = Math.round(rawQty);
    if (qty > 1) {
      bulkOptions.push({
        label: `1 ${unitName}`,
        unitName,
        qty,
        detailText: `= ${qty.toLocaleString('id-ID')} ${baseUnit}`,
        isBulk: true,
      });
    }
  }

  if (bulkOptions.length === 0) return [];

  bulkOptions.sort((a, b) => a.qty - b.qty);

  return [
    {
      label: `1 ${baseUnit}`,
      unitName: baseUnit,
      qty: 1,
      detailText: 'Satuan dasar',
      isBulk: false,
    },
    ...bulkOptions,
  ];
}

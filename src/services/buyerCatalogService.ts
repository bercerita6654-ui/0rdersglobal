import {
  collection,
  doc,
  getDoc,
  getDocs,
  setDoc,
  updateDoc,
  deleteDoc,
  query,
  where,
  limit,
  serverTimestamp,
} from 'firebase/firestore';
import { db, auth, handleFirestoreError, OperationType } from '../firebase';
import { BuyerCatalog, BuyerAccessMode, BuyerPriceMode, Product } from '../types';

const COLLECTION_NAME = 'buyerCatalogs';

export interface BuyerCatalogInput {
  id?: string;
  title: string;
  welcomeNote: string;
  accessMode: BuyerAccessMode;
  allowedProductIds: string[];
  allowedCategories: string[];
  allowedBrands: string[];
  allowedCount: number;
  priceMode: BuyerPriceMode;
  customPrices?: Record<string, number>;
  priceMarkup?: number;
  autoGrosirByInfoUnit: boolean;
  excelPassword: string;
  showStock: boolean;
  active: boolean;
}

export function generateCatalogSlug(title: string): string {
  const cleanTitle = title
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-+|-+$/g, '')
    .slice(0, 28) || 'katalog';
  const rand = Math.random().toString(36).slice(2, 8);
  return `${cleanTitle}-${rand}`;
}

export function isValidCatalogId(id: string): boolean {
  return id.length >= 3 && id.length <= 64 && /^[a-zA-Z0-9_-]+$/.test(id);
}

export function sanitizeStringList(arr: string[], maxLen: number, maxItemLen = 100): string[] {
  const unique = new Set<string>();
  for (const item of arr) {
    const trimmed = String(item || '').trim().slice(0, maxItemLen);
    if (trimmed) unique.add(trimmed);
    if (unique.size >= maxLen) break;
  }
  return Array.from(unique);
}

export function sanitizeCustomPrices(raw: unknown): Record<string, number> {
  if (!raw || typeof raw !== 'object' || Array.isArray(raw)) return {};
  const result: Record<string, number> = {};
  let count = 0;
  for (const [k, v] of Object.entries(raw as Record<string, unknown>)) {
    if (count >= 5000) break;
    const key = String(k || '').trim().slice(0, 80);
    if (!key) continue;
    const num = Number(v);
    if (Number.isFinite(num) && num >= 0) {
      result[key] = Math.min(1_000_000_000, Math.round(num));
      count++;
    }
  }
  return result;
}

export function sanitizeExcelPassword(pw: unknown): string {
  const trimmed = String(pw ?? '0000').trim().slice(0, 32);
  return trimmed || '0000';
}

export function sanitizePriceMarkup(raw: unknown): number {
  const num = Number(raw);
  if (!Number.isFinite(num) || num <= 0) return 0;
  return Math.min(10_000_000, Math.round(num));
}

export function filterProductsByBuyerCatalog(
  products: Product[],
  catalog: BuyerCatalog
): Product[] {
  if (catalog.accessMode === 'all') {
    return products;
  }
  if (catalog.accessMode === 'filter') {
    const catSet = new Set(catalog.allowedCategories);
    const brandSet = new Set(catalog.allowedBrands);
    if (catSet.size === 0 && brandSet.size === 0) {
      return [];
    }
    return products.filter((p) => {
      const catMatch = catSet.size === 0 || catSet.has(p.kategori);
      const brandMatch = brandSet.size === 0 || brandSet.has(p.merk);
      return catMatch && brandMatch;
    });
  }
  // selected mode
  const idSet = new Set(catalog.allowedProductIds);
  if (idSet.size === 0) return [];
  return products.filter((p) => idSet.has(p.id) || idSet.has(p.sku));
}

export function computeAllowedCount(
  products: Product[],
  accessMode: BuyerAccessMode,
  allowedProductIds: string[],
  allowedCategories: string[],
  allowedBrands: string[]
): number {
  if (accessMode === 'all') return products.length;
  if (accessMode === 'filter') {
    const catSet = new Set(allowedCategories);
    const brandSet = new Set(allowedBrands);
    if (catSet.size === 0 && brandSet.size === 0) return 0;
    return products.filter((p) => {
      const catMatch = catSet.size === 0 || catSet.has(p.kategori);
      const brandMatch = brandSet.size === 0 || brandSet.has(p.merk);
      return catMatch && brandMatch;
    }).length;
  }
  const idSet = new Set(allowedProductIds);
  return products.filter((p) => idSet.has(p.id) || idSet.has(p.sku)).length;
}

export async function fetchBuyerCatalogById(catalogId: string): Promise<BuyerCatalog | null> {
  const safeId = catalogId.trim();
  if (!isValidCatalogId(safeId)) return null;
  const path = `${COLLECTION_NAME}/${safeId}`;
  try {
    const snap = await getDoc(doc(db, COLLECTION_NAME, safeId));
    if (!snap.exists()) return null;
    const data = snap.data();
    return {
      id: snap.id,
      ownerUid: String(data.ownerUid || ''),
      title: String(data.title || 'Katalog Produk'),
      welcomeNote: String(data.welcomeNote || ''),
      accessMode: (data.accessMode as BuyerAccessMode) || 'selected',
      allowedProductIds: Array.isArray(data.allowedProductIds) ? data.allowedProductIds : [],
      allowedCategories: Array.isArray(data.allowedCategories) ? data.allowedCategories : [],
      allowedBrands: Array.isArray(data.allowedBrands) ? data.allowedBrands : [],
      allowedCount: typeof data.allowedCount === 'number' ? data.allowedCount : 0,
      priceMode: (data.priceMode as BuyerPriceMode) || 'all',
      customPrices: sanitizeCustomPrices(data.customPrices),
      priceMarkup: sanitizePriceMarkup(data.priceMarkup),
      autoGrosirByInfoUnit: Boolean(data.autoGrosirByInfoUnit),
      excelPassword: sanitizeExcelPassword(data.excelPassword),
      showStock: Boolean(data.showStock),
      active: Boolean(data.active),
      createdAt: data.createdAt,
      updatedAt: data.updatedAt,
    };
  } catch (error) {
    // When a catalog is inactive or missing, Firestore rules may deny read for buyers
    const message = error instanceof Error ? error.message : String(error);
    if (message.includes('permission') || message.includes('PERMISSION_DENIED')) {
      return null;
    }
    handleFirestoreError(error, OperationType.GET, path);
  }
}

export async function listSellerCatalogs(ownerUid: string): Promise<BuyerCatalog[]> {
  if (!ownerUid) return [];
  try {
    const q = query(
      collection(db, COLLECTION_NAME),
      where('ownerUid', '==', ownerUid),
      limit(50)
    );
    const snap = await getDocs(q);
    return snap.docs.map((d) => {
      const data = d.data();
      return {
        id: d.id,
        ownerUid: String(data.ownerUid || ''),
        title: String(data.title || ''),
        welcomeNote: String(data.welcomeNote || ''),
        accessMode: (data.accessMode as BuyerAccessMode) || 'selected',
        allowedProductIds: Array.isArray(data.allowedProductIds) ? data.allowedProductIds : [],
        allowedCategories: Array.isArray(data.allowedCategories) ? data.allowedCategories : [],
        allowedBrands: Array.isArray(data.allowedBrands) ? data.allowedBrands : [],
        allowedCount: typeof data.allowedCount === 'number' ? data.allowedCount : 0,
        priceMode: (data.priceMode as BuyerPriceMode) || 'all',
        customPrices: sanitizeCustomPrices(data.customPrices),
        priceMarkup: sanitizePriceMarkup(data.priceMarkup),
        autoGrosirByInfoUnit: Boolean(data.autoGrosirByInfoUnit),
        excelPassword: sanitizeExcelPassword(data.excelPassword),
        showStock: Boolean(data.showStock),
        active: Boolean(data.active),
        createdAt: data.createdAt,
        updatedAt: data.updatedAt,
      };
    });
  } catch (error) {
    handleFirestoreError(error, OperationType.LIST, COLLECTION_NAME);
  }
}

export async function saveBuyerCatalog(input: BuyerCatalogInput): Promise<BuyerCatalog> {
  const uid = auth.currentUser?.uid;
  if (!uid) {
    throw new Error('Silakan masuk dengan akun Google penjual terlebih dahulu.');
  }

  const title = input.title.trim().slice(0, 100);
  if (!title) {
    throw new Error('Nama katalog pembeli wajib diisi.');
  }

  const welcomeNote = input.welcomeNote.trim().slice(0, 300);
  const allowedProductIds = sanitizeStringList(input.allowedProductIds, 5000, 80);
  const allowedCategories = sanitizeStringList(input.allowedCategories, 200, 100);
  const allowedBrands = sanitizeStringList(input.allowedBrands, 200, 100);
  const allowedCount = Math.max(0, Math.min(50000, Math.floor(input.allowedCount)));
  const customPrices = sanitizeCustomPrices(input.customPrices);
  const priceMarkup = sanitizePriceMarkup(input.priceMarkup);
  const autoGrosirByInfoUnit = Boolean(input.autoGrosirByInfoUnit);
  const excelPassword = sanitizeExcelPassword(input.excelPassword);

  const isUpdate = Boolean(input.id && isValidCatalogId(input.id));
  const catalogId = isUpdate ? input.id! : generateCatalogSlug(title);
  const docRef = doc(db, COLLECTION_NAME, catalogId);
  const path = `${COLLECTION_NAME}/${catalogId}`;

  if (isUpdate) {
    try {
      await updateDoc(docRef, {
        title,
        welcomeNote,
        accessMode: input.accessMode,
        allowedProductIds,
        allowedCategories,
        allowedBrands,
        allowedCount,
        priceMode: input.priceMode,
        customPrices,
        priceMarkup,
        autoGrosirByInfoUnit,
        excelPassword,
        showStock: Boolean(input.showStock),
        active: Boolean(input.active),
        updatedAt: serverTimestamp(),
      });
    } catch (error) {
      handleFirestoreError(error, OperationType.UPDATE, path);
    }
  } else {
    try {
      await setDoc(docRef, {
        ownerUid: uid,
        title,
        welcomeNote,
        accessMode: input.accessMode,
        allowedProductIds,
        allowedCategories,
        allowedBrands,
        allowedCount,
        priceMode: input.priceMode,
        customPrices,
        priceMarkup,
        autoGrosirByInfoUnit,
        excelPassword,
        showStock: Boolean(input.showStock),
        active: Boolean(input.active),
        createdAt: serverTimestamp(),
        updatedAt: serverTimestamp(),
      });
    } catch (error) {
      handleFirestoreError(error, OperationType.CREATE, path);
    }
  }

  return {
    id: catalogId,
    ownerUid: uid,
    title,
    welcomeNote,
    accessMode: input.accessMode,
    allowedProductIds,
    allowedCategories,
    allowedBrands,
    allowedCount,
    priceMode: input.priceMode,
    customPrices,
    priceMarkup,
    autoGrosirByInfoUnit,
    excelPassword,
    showStock: Boolean(input.showStock),
    active: Boolean(input.active),
  };
}

export async function toggleBuyerCatalogActive(
  catalogId: string,
  active: boolean
): Promise<void> {
  const path = `${COLLECTION_NAME}/${catalogId}`;
  try {
    await updateDoc(doc(db, COLLECTION_NAME, catalogId), {
      active: Boolean(active),
      updatedAt: serverTimestamp(),
    });
  } catch (error) {
    handleFirestoreError(error, OperationType.UPDATE, path);
  }
}

export async function deleteBuyerCatalog(catalogId: string): Promise<void> {
  const path = `${COLLECTION_NAME}/${catalogId}`;
  try {
    await deleteDoc(doc(db, COLLECTION_NAME, catalogId));
  } catch (error) {
    handleFirestoreError(error, OperationType.DELETE, path);
  }
}

export function buildSellerUrl(): string {
  const base = `${window.location.origin}${window.location.pathname}`;
  return `${base}?mode=penjual`;
}

export function buildBuyerUrl(catalogId: string): string {
  const base = `${window.location.origin}${window.location.pathname}`;
  return `${base}?pembeli=${encodeURIComponent(catalogId)}`;
}

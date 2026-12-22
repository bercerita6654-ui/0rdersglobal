export interface Product {
  id: string;
  nama: string;
  sku: string;
  kategori: string;
  merk: string;
  variasi?: string;
  gambarStoryId: string | null;
  lastUpdateStory: string;
  fotoProdukId: string | null;
  lastUpdateFoto: string;
  unit: string;
  infoUnit?: string;
  stok: {
    gudang: number;
    toko: number;
  };
  harga: {
    hpp: number;
    eceran: number;
    grosir: number;
    partai: number;
  };
}

export interface CartItem {
  product: Product;
  qty: number;
  priceTier: 'eceran' | 'grosir' | 'partai' | 'custom';
  customPrice: number;
  note: string;
  autoGrosirApplied?: boolean;
}

export interface HistoryItem {
  id: string;
  date: string;
  isDraft: boolean;
  customerName: string;
  customerPhone: string;
  customerNote: string;
  cart: CartItem[];
  total: number;
}

export type BuyerAccessMode = 'all' | 'filter' | 'selected';
export type BuyerPriceMode = 'all' | 'eceran' | 'grosir' | 'partai' | 'custom';

export interface BuyerCatalog {
  id: string;
  ownerUid: string;
  title: string;
  welcomeNote: string;
  accessMode: BuyerAccessMode;
  allowedProductIds: string[];
  allowedCategories: string[];
  allowedBrands: string[];
  allowedCount: number;
  priceMode: BuyerPriceMode;
  customPrices: Record<string, number>;
  priceMarkup: number;
  autoGrosirByInfoUnit: boolean;
  excelPassword: string;
  showStock: boolean;
  active: boolean;
  createdAt?: unknown;
  updatedAt?: unknown;
}

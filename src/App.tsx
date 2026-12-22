import { useState, useEffect, useMemo, useRef } from 'react';
import {
  ShoppingCart,
  Palette,
  History,
  User,
  Phone,
  Package,
  RefreshCw,
  Search,
  ScanLine,
  Plus,
  Minus,
  PlusCircle,
  Trash2,
  PenLine,
  Image as ImageIcon,
  X,
  StickyNote,
  Save,
  ShoppingBag,
  ChevronLeft,
  ChevronRight,
  ChevronDown,
  ChevronUp,
  AlertTriangle,
  AlertCircle,
  Check,
  LayoutGrid,
  List as ListIcon,
  RotateCcw,
  Clock,
  Link2,
  Eye,
  Lock,
  ArrowLeft,
  ShieldCheck,
  BookOpen,
  Sparkles,
  Wifi,
  WifiOff,
  CloudOff,
} from 'lucide-react';

// Types & Helpers
import { Product, CartItem, HistoryItem, BuyerCatalog, BuyerPriceMode } from './types';
import {
  parseCSV,
  parsePrice,
  formatNumber,
  formatRupiah,
  hexToRgb,
  rgbToValuesString,
  mixColor,
  getFormattedDate,
  getGoogleDriveThumbnail,
  parseGrosirThresholdFromInfoUnit,
  parseUnitOptionsFromInfoUnit,
} from './utils/helpers';
import { downloadOrderExcel } from './utils/excelExport';
import { filterAndRankProducts } from './utils/searchHelper';

// Firebase & Services
import { auth, testConnection, onAuthStateChanged, User as FirebaseUser } from './firebase';
import {
  fetchBuyerCatalogById,
  filterProductsByBuyerCatalog,
} from './services/buyerCatalogService';

// Components
import BarcodeScanner from './components/BarcodeScanner';
import CheckoutModal from './components/CheckoutModal';
import HistoryModal from './components/HistoryModal';
import ProductDetailModal from './components/ProductDetailModal';
import SellerAccessModal from './components/SellerAccessModal';
import SellerCatalogBuilder from './components/SellerCatalogBuilder';
import AddUnitModal from './components/AddUnitModal';
import { GlobalMartLogo } from './components/GlobalMartLogo';
import { OfflineModeModal } from './components/OfflineModeModal';
import { OfflineIndicator } from './components/OfflineIndicator';
import { PWAInstallButton } from './components/PWAInstallButton';
import { SearchWithSuggestions } from './components/SearchWithSuggestions';
import { useOnlineStatus } from './hooks/useOnlineStatus';

const SHEET_STOCK_LIST_URL =
  'https://docs.google.com/spreadsheets/d/e/2PACX-1vTCxz1GPm7QU9IS1yBiSjvIdNTLUsvvplOCyT_R3XH4O-LuVbHoY_bXn1LTH5lpnlolJ29BhUgEdnFm/pub?gid=1564332470&single=true&output=csv';
const SHEET_HARGA_URL =
  'https://docs.google.com/spreadsheets/d/e/2PACX-1vTCxz1GPm7QU9IS1yBiSjvIdNTLUsvvplOCyT_R3XH4O-LuVbHoY_bXn1LTH5lpnlolJ29BhUgEdnFm/pub?gid=1428805476&single=true&output=csv';
const SHEET_MASTER_STOCK_URL =
  'https://docs.google.com/spreadsheets/d/e/2PACX-1vTCxz1GPm7QU9IS1yBiSjvIdNTLUsvvplOCyT_R3XH4O-LuVbHoY_bXn1LTH5lpnlolJ29BhUgEdnFm/pub?gid=1432842138&single=true&output=csv';
const SHEET_VARIASI_URL =
  'https://docs.google.com/spreadsheets/d/e/2PACX-1vTCxz1GPm7QU9IS1yBiSjvIdNTLUsvvplOCyT_R3XH4O-LuVbHoY_bXn1LTH5lpnlolJ29BhUgEdnFm/pub?gid=2014848858&single=true&output=csv';
const STORAGE_KEY = 'keranjangKuning_history';

const PRICE_TIER_LABELS: Record<BuyerPriceMode, string> = {
  all: 'Semua',
  eceran: 'Eceran',
  grosir: 'Grosir',
  partai: 'Partai',
  custom: 'Harga Khusus',
};

// Helper to fetch with automatic retry and longer timeout to survive slow mobile connections
const fetchWithRetry = async (
  url: string,
  options: RequestInit = {},
  maxRetries = 2,
  timeoutMs = 25000
): Promise<Response> => {
  let lastError: unknown;
  for (let attempt = 0; attempt <= maxRetries; attempt++) {
    const controller = new AbortController();
    const id = setTimeout(() => controller.abort(), timeoutMs);
    try {
      const response = await fetch(url, {
        ...options,
        signal: controller.signal,
      });
      clearTimeout(id);
      if (response.ok) return response;
      throw new Error(`HTTP ${response.status}`);
    } catch (error) {
      clearTimeout(id);
      lastError = error;
      if (attempt < maxRetries) {
        await new Promise((r) => setTimeout(r, 1000 * (attempt + 1)));
      }
    }
  }
  throw lastError || new Error('Koneksi internet lambat atau terputus');
};

export default function App() {
  // Detect Buyer vs Seller link from URL query string
  const buyerIdFromUrl = useMemo(() => {
    if (typeof window === 'undefined') return null;
    const params = new URLSearchParams(window.location.search);
    const val = params.get('pembeli') || params.get('katalog') || '';
    return val.trim() || null;
  }, []);

  // Auth state for seller
  const [sellerUser, setSellerUser] = useState<FirebaseUser | null>(null);
  const [authReady, setAuthReady] = useState(false);

  // Buyer catalog state (loaded from Firestore when ?pembeli=<id> is opened)
  const [urlBuyerCatalog, setUrlBuyerCatalog] = useState<BuyerCatalog | null>(null);
  const [buyerCatalogLoading, setBuyerCatalogLoading] = useState<boolean>(Boolean(buyerIdFromUrl));
  const [buyerCatalogNotFound, setBuyerCatalogNotFound] = useState<boolean>(false);

  // Seller live preview state (allows seller to preview any buyer link in-app)
  const [previewBuyerCatalog, setPreviewBuyerCatalog] = useState<BuyerCatalog | null>(null);

  // Active buyer catalog (either from real buyer URL or seller preview mode)
  const activeBuyerCatalog = buyerIdFromUrl ? urlBuyerCatalog : previewBuyerCatalog;
  const isBuyerMode = Boolean(buyerIdFromUrl || previewBuyerCatalog);
  const isSellerPreview = Boolean(!buyerIdFromUrl && previewBuyerCatalog);

  const effectivePriceMode: BuyerPriceMode = activeBuyerCatalog ? activeBuyerCatalog.priceMode : 'all';
  const effectiveShowStock: boolean = activeBuyerCatalog ? activeBuyerCatalog.showStock : true;
  const effectivePriceMarkup: number = isBuyerMode
    ? Math.max(0, Math.round(activeBuyerCatalog?.priceMarkup || 0))
    : 0;
  const applyBuyerMarkup = (basePrice: number): number =>
    basePrice > 0 ? basePrice + effectivePriceMarkup : 0;

  // Auto Grosir by Info Unit toggle (Seller mode persisted in localStorage; Buyer mode comes from Seller setup)
  const [sellerAutoGrosir, setSellerAutoGrosir] = useState<boolean>(() => {
    try {
      const saved = localStorage.getItem('gm_seller_auto_grosir');
      return saved === null ? true : saved === 'true';
    } catch {
      return true;
    }
  });
  useEffect(() => {
    try {
      localStorage.setItem('gm_seller_auto_grosir', String(sellerAutoGrosir));
    } catch {
      // ignore
    }
  }, [sellerAutoGrosir]);

  const effectiveAutoGrosir: boolean = isBuyerMode
    ? Boolean(activeBuyerCatalog?.autoGrosirByInfoUnit)
    : sellerAutoGrosir;

  // Online/Offline & Manual Offline Mode state
  const isOnline = useOnlineStatus();
  const [forceOfflineMode, setForceOfflineMode] = useState<boolean>(() => {
    try {
      return localStorage.getItem('gm_force_offline_mode') === 'true';
    } catch {
      return false;
    }
  });
  const forceOfflineModeRef = useRef(forceOfflineMode);
  useEffect(() => {
    forceOfflineModeRef.current = forceOfflineMode;
    try {
      localStorage.setItem('gm_force_offline_mode', String(forceOfflineMode));
    } catch {
      // ignore
    }
  }, [forceOfflineMode]);

  const [offlineModalOpen, setOfflineModalOpen] = useState(false);
  const [offlineSavedAt, setOfflineSavedAt] = useState<string>(() => {
    try {
      return localStorage.getItem('gm_offline_saved_at') || '';
    } catch {
      return '';
    }
  });
  const [buyerCatalogCacheReady, setBuyerCatalogCacheReady] = useState<boolean>(() => {
    if (!buyerIdFromUrl) return false;
    try {
      return Boolean(localStorage.getItem(`gm_offline_buyer_catalog_${buyerIdFromUrl}`));
    } catch {
      return false;
    }
  });

  // Seller access modal & active seller tab (Katalog PDF only visible in Seller Mode)
  const [sellerAccessOpen, setSellerAccessOpen] = useState(false);
  const [sellerTab, setSellerTab] = useState<'shop' | 'catalog'>('shop');

  // Core Data Lists with instant cache initialization
  const [products, setProducts] = useState<Product[]>(() => {
    try {
      const cached = localStorage.getItem('gm_offline_products');
      if (cached) {
        const parsed = JSON.parse(cached);
        if (Array.isArray(parsed) && parsed.length > 0) return parsed;
      }
    } catch {
      // ignore
    }
    return [];
  });

  // Loading & Error States
  const [loading, setLoading] = useState<boolean>(() => {
    try {
      const cached = localStorage.getItem('gm_offline_products');
      if (cached) {
        const parsed = JSON.parse(cached);
        if (Array.isArray(parsed) && parsed.length > 0) return false;
      }
    } catch {
      // ignore
    }
    return true;
  });
  const [loadingText, setLoadingText] = useState('Memuat Produk...');
  const [errorMsg, setErrorMsg] = useState<string | null>(null);

  const [cart, setCart] = useState<CartItem[]>([]);
  const [history, setHistory] = useState<HistoryItem[]>([]);

  // Filters & Search
  const [searchTerm, setSearchTerm] = useState('');
  const [selectedCategory, setSelectedCategory] = useState('');
  const [selectedBrand, setSelectedBrand] = useState('');
  const [currentPage, setCurrentPage] = useState(1);
  const [itemsPerPage, setItemsPerPage] = useState(24);
  const [shopViewMode, setShopViewMode] = useState<'grid' | 'list'>(() => {
    try {
      if (buyerIdFromUrl) {
        const savedBuyer = localStorage.getItem('gm_buyer_view_mode');
        return savedBuyer === 'grid' || savedBuyer === 'list' ? savedBuyer : 'grid';
      }
      const saved = localStorage.getItem('gm_shop_view_mode');
      return saved === 'grid' || saved === 'list' ? saved : 'list';
    } catch {
      return buyerIdFromUrl ? 'grid' : 'list';
    }
  });

  useEffect(() => {
    if (isSellerPreview) return;
    try {
      const storageKey = buyerIdFromUrl ? 'gm_buyer_view_mode' : 'gm_shop_view_mode';
      localStorage.setItem(storageKey, shopViewMode);
    } catch {
      // ignore
    }
  }, [shopViewMode, buyerIdFromUrl, isSellerPreview]);

  const [stockLastUpdate, setStockLastUpdate] = useState<string>(() => {
    try {
      return localStorage.getItem('gm_stock_last_update') || '';
    } catch {
      return '';
    }
  });

  // Full seller dropdown lists (from all products)
  const [allCategories, setAllCategories] = useState<string[]>(() => {
    try {
      const cached = localStorage.getItem('gm_offline_categories');
      if (cached) {
        const parsed = JSON.parse(cached);
        if (Array.isArray(parsed)) return parsed;
      }
    } catch {
      // ignore
    }
    return [];
  });
  const [allBrands, setAllBrands] = useState<string[]>(() => {
    try {
      const cached = localStorage.getItem('gm_offline_brands');
      if (cached) {
        const parsed = JSON.parse(cached);
        if (Array.isArray(parsed)) return parsed;
      }
    } catch {
      // ignore
    }
    return [];
  });

  // Prices State (Tiers, Custom pricing)
  const [globalPriceTier, setGlobalPriceTier] = useState<'eceran' | 'grosir' | 'partai'>('eceran');
  const [catalogTiers, setCatalogTiers] = useState<Record<string, 'eceran' | 'grosir' | 'partai' | 'custom'>>({});
  const [catalogCustomPrices, setCatalogCustomPrices] = useState<Record<string, number>>({});

  // Customer State
  const [customerName, setCustomerName] = useState('');
  const [customerPhone, setCustomerPhone] = useState('');
  const [customerNote, setCustomerNote] = useState('');
  const [isCustomerDataExpanded, setIsCustomerDataExpanded] = useState(true);

  // Themes
  const [theme, setTheme] = useState<'yellow' | 'blue' | 'emerald' | 'rose' | 'purple' | 'custom'>('yellow');
  const [customHexColor, setCustomHexColor] = useState('#facc15');
  const [themeMenuOpen, setThemeMenuOpen] = useState(false);

  // Modals
  const [scannerOpen, setScannerOpen] = useState(false);
  const [historyOpen, setHistoryOpen] = useState(false);
  const [checkoutOpen, setCheckoutOpen] = useState(false);
  const [selectedProductDetail, setSelectedProductDetail] = useState<Product | null>(null);
  const [unitModalProduct, setUnitModalProduct] = useState<Product | null>(null);
  const [mobileCartOpen, setMobileCartOpen] = useState(false);

  // Toast & refresh
  const [toast, setToast] = useState<{ message: string; type: 'success' | 'error' } | null>(null);
  const [isRefreshing, setIsRefreshing] = useState(false);

  // 15-Minute Auto-Refresh
  const AUTO_REFRESH_INTERVAL_MS = 15 * 60 * 1000;
  const lastFetchTimestampRef = useRef<number>(Date.now());
  const autoRefreshTimerRef = useRef<ReturnType<typeof setInterval> | null>(null);

  // Firebase Auth & connection initialization
  useEffect(() => {
    testConnection();
    const unsubscribe = onAuthStateChanged(auth, (user) => {
      setSellerUser(user);
      setAuthReady(true);
    });
    return unsubscribe;
  }, []);

  // Load Buyer Catalog configuration when ?pembeli=<id> is in URL (with offline cache fallback)
  useEffect(() => {
    if (!buyerIdFromUrl) return;
    let cancelled = false;
    const cacheKey = `gm_offline_buyer_catalog_${buyerIdFromUrl}`;

    const loadCachedBuyerCatalog = (): BuyerCatalog | null => {
      try {
        const raw = localStorage.getItem(cacheKey);
        if (!raw) return null;
        const parsed = JSON.parse(raw) as BuyerCatalog;
        if (parsed && parsed.id && parsed.active) return parsed;
      } catch {
        // ignore
      }
      return null;
    };

    const applyCatalog = (cat: BuyerCatalog) => {
      setUrlBuyerCatalog(cat);
      setBuyerCatalogNotFound(false);
      if (cat.priceMode !== 'all' && cat.priceMode !== 'custom') {
        setGlobalPriceTier(cat.priceMode);
      }
    };

    // If manually offline or no internet, immediately use cached buyer catalog
    if (forceOfflineModeRef.current || !navigator.onLine) {
      const cached = loadCachedBuyerCatalog();
      if (cached) {
        applyCatalog(cached);
        setBuyerCatalogCacheReady(true);
      } else {
        setUrlBuyerCatalog(null);
        setBuyerCatalogNotFound(true);
      }
      setBuyerCatalogLoading(false);
      return;
    }

    setBuyerCatalogLoading(true);
    setBuyerCatalogNotFound(false);

    fetchBuyerCatalogById(buyerIdFromUrl)
      .then((cat) => {
        if (cancelled) return;
        if (!cat || !cat.active) {
          setUrlBuyerCatalog(null);
          setBuyerCatalogNotFound(true);
          try {
            localStorage.removeItem(cacheKey);
          } catch {
            // ignore
          }
          setBuyerCatalogCacheReady(false);
        } else {
          applyCatalog(cat);
          try {
            localStorage.setItem(cacheKey, JSON.stringify(cat));
            setBuyerCatalogCacheReady(true);
          } catch {
            // ignore quota errors
          }
        }
      })
      .catch(() => {
        if (cancelled) return;
        const cached = loadCachedBuyerCatalog();
        if (cached) {
          applyCatalog(cached);
          setBuyerCatalogCacheReady(true);
        } else {
          setUrlBuyerCatalog(null);
          setBuyerCatalogNotFound(true);
        }
      })
      .finally(() => {
        if (!cancelled) setBuyerCatalogLoading(false);
      });

    return () => {
      cancelled = true;
    };
  }, [buyerIdFromUrl]);

  // Apply locked price mode & default grid view when switching preview catalog
  useEffect(() => {
    if (previewBuyerCatalog) {
      if (previewBuyerCatalog.priceMode !== 'all' && previewBuyerCatalog.priceMode !== 'custom') {
        setGlobalPriceTier(previewBuyerCatalog.priceMode);
      }
      setShopViewMode('grid');
    } else if (!buyerIdFromUrl) {
      try {
        const saved = localStorage.getItem('gm_shop_view_mode');
        setShopViewMode(saved === 'grid' || saved === 'list' ? saved : 'list');
      } catch {
        setShopViewMode('list');
      }
    }
    setSelectedCategory('');
    setSelectedBrand('');
    setCurrentPage(1);
    setCart([]);
  }, [previewBuyerCatalog, buyerIdFromUrl]);

  // Load Initial Products & History
  useEffect(() => {
    fetchData();
    try {
      const stored = localStorage.getItem(STORAGE_KEY);
      if (stored) setHistory(JSON.parse(stored));
    } catch (e) {
      console.error(e);
    }

    autoRefreshTimerRef.current = setInterval(() => {
      if (navigator.onLine && !forceOfflineModeRef.current && !document.hidden) {
        fetchData(true, true);
      }
    }, AUTO_REFRESH_INTERVAL_MS);

    const handleVisibilityChange = () => {
      if (!document.hidden && navigator.onLine && !forceOfflineModeRef.current) {
        const elapsed = Date.now() - lastFetchTimestampRef.current;
        if (elapsed >= AUTO_REFRESH_INTERVAL_MS) {
          fetchData(true, true);
        }
      }
    };
    document.addEventListener('visibilitychange', handleVisibilityChange);

    return () => {
      if (autoRefreshTimerRef.current) {
        clearInterval(autoRefreshTimerRef.current);
      }
      document.removeEventListener('visibilitychange', handleVisibilityChange);
    };
  }, []);

  // Sync theme to root element
  useEffect(() => {
    const root = document.documentElement;
    if (theme === 'custom' && customHexColor) {
      const rgb = hexToRgb(customHexColor);
      if (rgb) {
        const shades = {
          50: mixColor(rgb, { r: 255, g: 255, b: 255 }, 0.95),
          100: mixColor(rgb, { r: 255, g: 255, b: 255 }, 0.85),
          200: mixColor(rgb, { r: 255, g: 255, b: 255 }, 0.7),
          300: mixColor(rgb, { r: 255, g: 255, b: 255 }, 0.5),
          400: mixColor(rgb, { r: 255, g: 255, b: 255 }, 0.25),
          500: rgb,
          600: mixColor(rgb, { r: 0, g: 0, b: 0 }, 0.15),
          700: mixColor(rgb, { r: 0, g: 0, b: 0 }, 0.35),
          800: mixColor(rgb, { r: 0, g: 0, b: 0 }, 0.55),
          900: mixColor(rgb, { r: 0, g: 0, b: 0 }, 0.75),
        };
        Object.entries(shades).forEach(([sh, color]) => {
          root.style.setProperty(`--theme-${sh}`, rgbToValuesString(color.r, color.g, color.b));
        });
        root.removeAttribute('data-theme');
      }
    } else {
      root.setAttribute('data-theme', theme);
      [50, 100, 200, 300, 400, 500, 600, 700, 800, 900].forEach((sh) => {
        root.style.removeProperty(`--theme-${sh}`);
      });
    }
  }, [theme, customHexColor]);

  // Toast Auto-dismiss
  useEffect(() => {
    if (toast) {
      const timer = setTimeout(() => setToast(null), 2500);
      return () => clearTimeout(timer);
    }
  }, [toast]);

  const showToast = (message: string, type: 'success' | 'error') => {
    setToast({ message, type });
  };

  const loadCachedProductsFromStorage = (): boolean => {
    try {
      const cachedProdStr = localStorage.getItem('gm_offline_products');
      if (cachedProdStr) {
        const cachedProds = JSON.parse(cachedProdStr);
        if (Array.isArray(cachedProds) && cachedProds.length > 0) {
          setProducts(cachedProds);
          const cachedCatsStr = localStorage.getItem('gm_offline_categories');
          const cachedBrandsStr = localStorage.getItem('gm_offline_brands');
          if (cachedCatsStr) setAllCategories(JSON.parse(cachedCatsStr));
          if (cachedBrandsStr) setAllBrands(JSON.parse(cachedBrandsStr));
          return true;
        }
      }
    } catch (cacheErr) {
      console.error('Gagal memuat cache tersimpan:', cacheErr);
    }
    return false;
  };

  const handleToggleForceOffline = () => {
    setForceOfflineMode((prev) => {
      const next = !prev;
      forceOfflineModeRef.current = next;
      if (next) {
        showToast('Mode Offline diaktifkan. Menggunakan data tersimpan di perangkat.', 'success');
      } else {
        showToast('Mode Offline dimatikan. Kembali ke mode Online.', 'success');
        if (navigator.onLine) {
          setTimeout(() => {
            fetchData(true, false);
          }, 100);
        }
      }
      return next;
    });
  };

  const handleManualRefresh = () => {
    if (isRefreshing) return;
    if (forceOfflineModeRef.current) {
      showToast('Mode Offline aktif. Matikan di tombol Offline untuk memuat data terbaru.', 'error');
      return;
    }
    if (!navigator.onLine) {
      const loaded = loadCachedProductsFromStorage();
      showToast(
        loaded
          ? 'Tidak ada internet. Menampilkan data tersimpan.'
          : 'Tidak ada koneksi internet dan belum ada data tersimpan.',
        'error'
      );
      return;
    }
    if (autoRefreshTimerRef.current) {
      clearInterval(autoRefreshTimerRef.current);
    }
    autoRefreshTimerRef.current = setInterval(() => {
      if (navigator.onLine && !forceOfflineModeRef.current && !document.hidden) {
        fetchData(true, true);
      }
    }, AUTO_REFRESH_INTERVAL_MS);

    fetchData(true, false);
  };

  const fetchData = async (refresh = false, isBackground = false) => {
    // Skip network fetch when offline or manual Offline Mode is enabled
    if (forceOfflineModeRef.current || !navigator.onLine) {
      if (isBackground) return;
      const loaded = loadCachedProductsFromStorage();
      setLoading(false);
      setIsRefreshing(false);
      if (loaded) {
        setErrorMsg(null);
        if (refresh) {
          showToast(
            forceOfflineModeRef.current
              ? 'Mode Offline aktif. Menampilkan data tersimpan.'
              : 'Internet mati. Menampilkan data tersimpan.',
            'success'
          );
        }
      } else if (products.length === 0) {
        setErrorMsg('Tidak ada koneksi internet dan belum ada data produk yang tersimpan.');
      }
      return;
    }

    lastFetchTimestampRef.current = Date.now();
    if (refresh) {
      setIsRefreshing(true);
      if (!isBackground) {
        setLoading(true);
        setLoadingText('Memperbarui Data...');
      }
    } else {
      setLoading(true);
    }
    setErrorMsg(null);

    try {
      const timestamp = new Date().getTime();
      const [stockListRes, hargaRes, masterStockRes, variasiRes] = await Promise.all([
        fetchWithRetry(`${SHEET_STOCK_LIST_URL}&t=${timestamp}`),
        fetchWithRetry(`${SHEET_HARGA_URL}&t=${timestamp}`).catch((err) => {
          console.warn('Gagal memuat sheet HARGA, menggunakan harga dari stock list:', err);
          return null;
        }),
        fetchWithRetry(`${SHEET_MASTER_STOCK_URL}&t=${timestamp}`).catch((err) => {
          console.warn('Gagal memuat sheet master stock, menggunakan stock dari stock list:', err);
          return null;
        }),
        fetchWithRetry(`${SHEET_VARIASI_URL}&t=${timestamp}`).catch((err) => {
          console.warn('Gagal memuat sheet VARIASI:', err);
          return null;
        }),
      ]);

      if (!stockListRes || !stockListRes.ok) throw new Error('Gagal mengambil data STOCK LIST');

      const [stockListText, hargaText, masterStockText, variasiText] = await Promise.all([
        stockListRes.text(),
        hargaRes && hargaRes.ok ? hargaRes.text() : Promise.resolve(''),
        masterStockRes && masterStockRes.ok ? masterStockRes.text() : Promise.resolve(''),
        variasiRes && variasiRes.ok ? variasiRes.text() : Promise.resolve(''),
      ]);

      const stockListParsed = parseCSV(stockListText);
      const hargaParsed = parseCSV(hargaText);
      const masterStockParsed = parseCSV(masterStockText);
      const variasiParsed = variasiText ? parseCSV(variasiText) : [];

      // Extract Last Update from Sheet STOCK LIST Column T (index 19)
      let extractedStockLastUpdate = '';
      if (stockListParsed.length > 0) {
        for (let i = 0; i < stockListParsed.length; i++) {
          const row = stockListParsed[i];
          if (row && row.length > 19) {
            const val = row[19] ? row[19].trim() : '';
            if (val && val !== '-' && val !== '') {
              if (i === 0 && (val.toLowerCase() === 'last update' || val.toLowerCase() === 'last_update')) {
                continue;
              }
              extractedStockLastUpdate = val;
              break;
            }
          }
        }
      }

      if (extractedStockLastUpdate) {
        setStockLastUpdate(extractedStockLastUpdate);
        try {
          localStorage.setItem('gm_stock_last_update', extractedStockLastUpdate);
        } catch {
          // ignore
        }
      }

      // 1. Lookup map from HARGA sheet
      const hargaMap: Record<string, { eceran: number; grosir: number; partai: number }> = {};
      if (hargaParsed.length > 0) {
        for (let i = 1; i < hargaParsed.length; i++) {
          const row = hargaParsed[i];
          if (!row || row.length === 0) continue;
          const skuRaw = row[0] ? row[0].toString().trim() : '';
          if (skuRaw) {
            hargaMap[skuRaw.toUpperCase()] = {
              eceran: row.length > 3 ? parsePrice(row[3]) : 0,
              grosir: row.length > 4 ? parsePrice(row[4]) : 0,
              partai: row.length > 5 ? parsePrice(row[5]) : 0,
            };
          }
        }
      }

      // 2. Lookup map from master stock sheet
      const stockMap: Record<string, { gudang: number; toko: number }> = {};
      if (masterStockParsed.length > 0) {
        for (let i = 1; i < masterStockParsed.length; i++) {
          const row = masterStockParsed[i];
          if (!row || row.length === 0) continue;
          const skuRaw = row[0] ? row[0].toString().trim() : '';
          if (skuRaw) {
            const gudangVal = row.length > 4 ? parseInt(row[4].replace(/[^0-9-]/g, '') || '0') : 0;
            const tokoVal = row.length > 5 ? parseInt(row[5].replace(/[^0-9-]/g, '') || '0') : 0;
            stockMap[skuRaw.toUpperCase()] = {
              gudang: isNaN(gudangVal) ? 0 : gudangVal,
              toko: isNaN(tokoVal) ? 0 : tokoVal,
            };
          }
        }
      }

      // 2.5 Lookup map from VARIASI sheet
      const variasiMap: Record<string, { variasiName: string; imageIds: string[]; lastUpdateStory: string }> = {};
      const variasiGroupMap: Record<string, { imageIds: string[]; lastUpdateStory: string }> = {};

      if (variasiParsed.length > 0) {
        const vHeaders = variasiParsed[0].map((h) => h.toLowerCase().trim());
        const vCodeIdx = vHeaders.findIndex((h) => h === 'code' || h === 'sku' || h.includes('kode'));
        const vVarIdx = vHeaders.findIndex((h) => h === 'variasi' || h.includes('variasi'));

        const codeCol = vCodeIdx !== -1 ? vCodeIdx : 0;
        const varCol = vVarIdx !== -1 ? vVarIdx : 3;

        for (let i = 1; i < variasiParsed.length; i++) {
          const row = variasiParsed[i];
          if (!row || row.length === 0) continue;
          const skuRaw = row[codeCol] ? row[codeCol].toString().trim() : '';
          const varNameRaw = row[varCol] ? row[varCol].toString().trim() : '';
          if (!skuRaw) continue;

          const skuUpper = skuRaw.toUpperCase();
          const groupUpper = varNameRaw.toUpperCase();
          const imageIds: string[] = [];
          let dateVal = '-';

          for (let j = 4; j < row.length; j++) {
            const cellVal = row[j] ? row[j].toString().trim() : '';
            if (!cellVal) continue;
            const m = cellVal.match(/[-\w]{25,}/);
            if (m) {
              if (!imageIds.includes(m[0])) imageIds.push(m[0]);
            } else if (cellVal.includes('-') || cellVal.includes(':')) {
              dateVal = cellVal;
            }
          }

          if (varNameRaw) {
            variasiMap[skuUpper] = { variasiName: varNameRaw, imageIds, lastUpdateStory: dateVal };
            if (!variasiGroupMap[groupUpper]) {
              variasiGroupMap[groupUpper] = { imageIds: [], lastUpdateStory: '-' };
            }
            imageIds.forEach((id) => {
              if (!variasiGroupMap[groupUpper].imageIds.includes(id)) {
                variasiGroupMap[groupUpper].imageIds.push(id);
              }
            });
            if (dateVal !== '-' && variasiGroupMap[groupUpper].lastUpdateStory === '-') {
              variasiGroupMap[groupUpper].lastUpdateStory = dateVal;
            }
          }
        }
      }

      // 3. Build primary product list from STOCK LIST
      let initialProducts: Product[] = [];
      if (stockListParsed.length > 0) {
        const refHeaders = stockListParsed[0].map((h) => h.toLowerCase().trim());
        const refColIdx = {
          code: refHeaders.findIndex((h) => h === 'code' || h === 'sku' || h.includes('sku') || h.includes('kode')),
          description: refHeaders.findIndex((h) => h === 'description' || h.includes('nama') || h.includes('deskripsi')),
          unit: refHeaders.findIndex((h) => h === 'unit'),
          kategori: refHeaders.findIndex((h) => h === 'kategori'),
          merk: refHeaders.findIndex((h) => h === 'merk'),
          hpp: refHeaders.findIndex((h) => h.includes('hpp') || h.includes('hpp akhir')),
          eceran: refHeaders.findIndex((h) => h === 'eceran' || h.includes('eceran')),
          grosir: refHeaders.findIndex((h) => h === 'grosir' || h.includes('grosir')),
          partai: refHeaders.findIndex((h) => h === 'partai' || h.includes('partai')),
          qty: refHeaders.findIndex((h) => h === 'qty' || h.includes('stok') || h.includes('quantity')),
          infoUnit: refHeaders.findIndex((h) => h.includes('info unit') || h.includes('info_unit') || h === 'info unit'),
        };

        const imgStoryIdx = refHeaders.findIndex((h) => h.includes('gambar story') || h === 'gambarstory');
        const imgFotoIdx = refHeaders.findIndex((h) => h.includes('foto produk') || h === 'fotoproduk');
        const lastUpdateStoryIdx = imgStoryIdx !== -1 ? imgStoryIdx + 1 : -1;
        const lastUpdateFotoIdx = imgFotoIdx !== -1 ? imgFotoIdx + 1 : -1;

        const extractId = (val: string | null) => {
          if (!val || val === '-') return null;
          const match = val.match(/[-\w]{25,}/);
          return match ? match[0] : null;
        };

        initialProducts = stockListParsed
          .slice(1)
          .map((row): Product | null => {
            const skuRaw = refColIdx.code !== -1 && row[refColIdx.code] ? row[refColIdx.code].toString().trim() : '';
            if (!skuRaw) return null;
            const skuUpper = skuRaw.toUpperCase();

            const namaVal =
              refColIdx.description !== -1 && row[refColIdx.description] ? row[refColIdx.description].trim() : '-';
            if (namaVal === '-' || !namaVal) return null;

            const unitVal = refColIdx.unit !== -1 && row[refColIdx.unit] ? row[refColIdx.unit].trim() : '-';
            const infoUnitVal =
              refColIdx.infoUnit !== -1 && row[refColIdx.infoUnit]
                ? row[refColIdx.infoUnit].toString().trim()
                : row.length > 20 && row[20]
                  ? row[20].toString().trim()
                  : '';
            const kategoriVal = refColIdx.kategori !== -1 && row[refColIdx.kategori] ? row[refColIdx.kategori].trim() : '-';
            const merkVal = refColIdx.merk !== -1 && row[refColIdx.merk] ? row[refColIdx.merk].trim() : '-';

            const hppVal = refColIdx.hpp !== -1 ? parsePrice(row[refColIdx.hpp]) : 0;
            const stockEceran = refColIdx.eceran !== -1 ? parsePrice(row[refColIdx.eceran]) : 0;
            const stockGrosir = refColIdx.grosir !== -1 ? parsePrice(row[refColIdx.grosir]) : 0;
            const stockPartai = refColIdx.partai !== -1 ? parsePrice(row[refColIdx.partai]) : 0;
            const qtyVal = refColIdx.qty !== -1 ? parseInt(row[refColIdx.qty] || '0') : 0;

            const gStoryVal = imgStoryIdx !== -1 && row[imgStoryIdx] ? row[imgStoryIdx].toString().trim() : null;
            const luStoryVal =
              lastUpdateStoryIdx !== -1 && row[lastUpdateStoryIdx] ? row[lastUpdateStoryIdx].toString().trim() : '-';
            const fProdukVal = imgFotoIdx !== -1 && row[imgFotoIdx] ? row[imgFotoIdx].toString().trim() : null;
            const luFotoVal =
              lastUpdateFotoIdx !== -1 && row[lastUpdateFotoIdx] ? row[lastUpdateFotoIdx].toString().trim() : '-';

            const stockListStoryId = extractId(gStoryVal);
            const variasiInfo = variasiMap[skuUpper];
            const variasiGroup = variasiInfo ? variasiInfo.variasiName : undefined;

            let finalStoryId = stockListStoryId;
            let finalLuStory = luStoryVal;

            if (variasiInfo) {
              if (!finalStoryId && variasiInfo.imageIds.length > 0) {
                finalStoryId = variasiInfo.imageIds[0];
              }
              if ((finalLuStory === '-' || !finalLuStory) && variasiInfo.lastUpdateStory !== '-') {
                finalLuStory = variasiInfo.lastUpdateStory;
              }
              const gUpper = variasiGroup!.toUpperCase();
              if (!variasiGroupMap[gUpper]) {
                variasiGroupMap[gUpper] = { imageIds: [], lastUpdateStory: '-' };
              }
              if (finalStoryId && !variasiGroupMap[gUpper].imageIds.includes(finalStoryId)) {
                variasiGroupMap[gUpper].imageIds.push(finalStoryId);
              }
              if (finalLuStory !== '-' && variasiGroupMap[gUpper].lastUpdateStory === '-') {
                variasiGroupMap[gUpper].lastUpdateStory = finalLuStory;
              }
            }

            const priceInfo = hargaMap[skuUpper];
            const finalEceran =
              refColIdx.eceran !== -1 && row[refColIdx.eceran] !== undefined && row[refColIdx.eceran] !== ''
                ? stockEceran
                : priceInfo
                  ? priceInfo.eceran
                  : 0;
            const finalGrosir =
              refColIdx.grosir !== -1 && row[refColIdx.grosir] !== undefined && row[refColIdx.grosir] !== ''
                ? stockGrosir
                : priceInfo
                  ? priceInfo.grosir
                  : finalEceran > 0
                    ? finalEceran
                    : 0;
            const finalPartai =
              refColIdx.partai !== -1 && row[refColIdx.partai] !== undefined && row[refColIdx.partai] !== ''
                ? stockPartai
                : priceInfo
                  ? priceInfo.partai
                  : finalEceran > 0
                    ? finalEceran
                    : 0;

            const stockInfo = stockMap[skuUpper];
            const finalStokGudang = stockInfo ? stockInfo.gudang : 0;
            const finalStokToko = stockInfo ? stockInfo.toko : qtyVal;

            return {
              id: skuRaw,
              nama: namaVal,
              sku: skuRaw,
              kategori: kategoriVal,
              merk: merkVal,
              variasi: variasiGroup,
              gambarStoryId: finalStoryId,
              lastUpdateStory: finalLuStory,
              fotoProdukId: extractId(fProdukVal),
              lastUpdateFoto: luFotoVal,
              unit: unitVal,
              infoUnit: infoUnitVal || undefined,
              stok: {
                gudang: finalStokGudang,
                toko: finalStokToko,
              },
              harga: {
                hpp: hppVal,
                eceran: finalEceran,
                grosir: finalGrosir,
                partai: finalPartai,
              },
            };
          })
          .filter((p): p is Product => p !== null);

        // Pass 2: Uniform group story image
        initialProducts.forEach((p) => {
          if (p.variasi) {
            const gUpper = p.variasi.toUpperCase();
            const groupData = variasiGroupMap[gUpper];
            if (groupData) {
              if (groupData.imageIds.length > 0) p.gambarStoryId = groupData.imageIds[0];
              if (groupData.lastUpdateStory !== '-') p.lastUpdateStory = groupData.lastUpdateStory;
            }
          }
        });
      }

      setProducts(initialProducts);

      const cats = new Set<string>();
      const brs = new Set<string>();
      initialProducts.forEach((p) => {
        if (p.kategori && p.kategori !== '-') cats.add(p.kategori);
        if (p.merk && p.merk !== '-') brs.add(p.merk);
      });
      const catsArr = Array.from(cats).sort();
      const brandsArr = Array.from(brs).sort();
      setAllCategories(catsArr);
      setAllBrands(brandsArr);

      setLoading(false);
      setIsRefreshing(false);
      if (refresh) {
        if (isBackground) {
          showToast('Data produk diperbarui otomatis (15 menit)', 'success');
        } else {
          showToast('Data produk berhasil diperbarui!', 'success');
        }
      }

      try {
        localStorage.setItem('gm_offline_products', JSON.stringify(initialProducts));
        localStorage.setItem('gm_offline_categories', JSON.stringify(catsArr));
        localStorage.setItem('gm_offline_brands', JSON.stringify(brandsArr));
        const savedAtNow = getFormattedDate();
        localStorage.setItem('gm_offline_saved_at', savedAtNow);
        setOfflineSavedAt(savedAtNow);
      } catch (e) {
        console.error('Gagal menyimpan cache awal:', e);
      }
    } catch (err: unknown) {
      try {
        const cachedProdStr = localStorage.getItem('gm_offline_products');
        if (cachedProdStr) {
          const cachedProds = JSON.parse(cachedProdStr);
          if (Array.isArray(cachedProds) && cachedProds.length > 0) {
            setProducts(cachedProds);
            const cachedCatsStr = localStorage.getItem('gm_offline_categories');
            const cachedBrandsStr = localStorage.getItem('gm_offline_brands');
            if (cachedCatsStr) setAllCategories(JSON.parse(cachedCatsStr));
            if (cachedBrandsStr) setAllBrands(JSON.parse(cachedBrandsStr));
            setLoading(false);
            setIsRefreshing(false);
            if (refresh && !isBackground) {
              showToast('Menggunakan data produk yang tersimpan.', 'success');
            }
            return;
          }
        }
      } catch (cacheErr) {
        console.error('Gagal memuat cache tersimpan:', cacheErr);
      }

      setLoading(false);
      setIsRefreshing(false);
      if (!isBackground) {
        const msg = err instanceof Error ? err.message : 'Koneksi lambat atau terputus saat memuat data';
        if (products.length === 0) {
          setErrorMsg(msg);
        } else {
          showToast('Koneksi tidak stabil. Menampilkan data tersimpan.', 'error');
        }
      }
    }
  };

  // Base products visible for current role (Seller sees all; Buyer sees strictly configured subset!)
  const visibleBaseProducts = useMemo(() => {
    if (isBuyerMode && activeBuyerCatalog) {
      return filterProductsByBuyerCatalog(products, activeBuyerCatalog);
    }
    if (buyerIdFromUrl && !activeBuyerCatalog) {
      return [];
    }
    return products;
  }, [products, isBuyerMode, buyerIdFromUrl, activeBuyerCatalog]);

  // Scoped categories & brands (in Buyer Mode, buyers only see categories/brands from permitted products)
  const visibleCategories = useMemo(() => {
    if (!isBuyerMode) return allCategories;
    const set = new Set<string>();
    visibleBaseProducts.forEach((p) => {
      if (p.kategori && p.kategori !== '-') set.add(p.kategori);
    });
    return Array.from(set).sort();
  }, [isBuyerMode, allCategories, visibleBaseProducts]);

  const visibleBrands = useMemo(() => {
    if (!isBuyerMode) return allBrands;
    const set = new Set<string>();
    visibleBaseProducts.forEach((p) => {
      if (p.merk && p.merk !== '-') set.add(p.merk);
    });
    return Array.from(set).sort();
  }, [isBuyerMode, allBrands, visibleBaseProducts]);

  // Search & Filter (multi-field, any-order, punctuation-insensitive, typo-tolerant)
  const filteredProducts = useMemo(() => {
    const baseFiltered = visibleBaseProducts.filter((p) => {
      const matchCat = !selectedCategory || p.kategori === selectedCategory;
      const matchBrand = !selectedBrand || p.merk === selectedBrand;
      return matchCat && matchBrand;
    });
    return filterAndRankProducts(baseFiltered, searchTerm);
  }, [visibleBaseProducts, searchTerm, selectedCategory, selectedBrand]);

  const paginatedProducts = useMemo(() => {
    const start = (currentPage - 1) * itemsPerPage;
    return filteredProducts.slice(start, start + itemsPerPage);
  }, [filteredProducts, currentPage, itemsPerPage]);

  const totalPages = Math.max(1, Math.ceil(filteredProducts.length / itemsPerPage));

  // Helper to resolve buyer's custom price for a product
  const getBuyerCustomPrice = (product: Product): number => {
    const map = activeBuyerCatalog?.customPrices;
    if (map) {
      if (map[product.id] !== undefined && Number.isFinite(map[product.id])) {
        return map[product.id];
      }
      if (map[product.sku] !== undefined && Number.isFinite(map[product.sku])) {
        return map[product.sku];
      }
    }
    return product.harga.eceran || 0;
  };

  // Resolve effective price, tier label, and Auto Grosir status dynamically
  const resolveItemPricing = (
    item: CartItem
  ): { price: number; tierLabel: string; autoGrosirApplied: boolean } => {
    const { product, qty, priceTier, customPrice } = item;
    const threshold =
      effectiveAutoGrosir && product.harga.grosir > 0
        ? parseGrosirThresholdFromInfoUnit(product.infoUnit, product.unit)
        : null;
    const meetsGrosir = Boolean(threshold && qty >= threshold.minQty);

    if (isBuyerMode && effectivePriceMode !== 'all') {
      if (effectivePriceMode === 'custom') {
        return {
          price: applyBuyerMarkup(getBuyerCustomPrice(product)),
          tierLabel: 'Harga Khusus',
          autoGrosirApplied: false,
        };
      }
      if (effectivePriceMode === 'eceran' && meetsGrosir) {
        return {
          price: applyBuyerMarkup(product.harga.grosir),
          tierLabel: 'Grosir (Auto)',
          autoGrosirApplied: true,
        };
      }
      return {
        price: applyBuyerMarkup(product.harga[effectivePriceMode] || 0),
        tierLabel: PRICE_TIER_LABELS[effectivePriceMode],
        autoGrosirApplied: false,
      };
    }

    if (priceTier === 'eceran' && meetsGrosir) {
      return {
        price: applyBuyerMarkup(product.harga.grosir),
        tierLabel: 'Grosir (Auto)',
        autoGrosirApplied: true,
      };
    }
    if (priceTier === 'custom') {
      return {
        price: applyBuyerMarkup(customPrice),
        tierLabel: 'Custom',
        autoGrosirApplied: false,
      };
    }
    return {
      price: applyBuyerMarkup(product.harga[priceTier] || 0),
      tierLabel: PRICE_TIER_LABELS[priceTier],
      autoGrosirApplied: false,
    };
  };

  // Cart Functions
  const getItemPrice = (item: CartItem): number => resolveItemPricing(item).price;
  const getItemTierLabel = (item: CartItem): string => resolveItemPricing(item).tierLabel;

  const resolvedCart = useMemo(() => {
    return cart.map((item) => {
      const info = resolveItemPricing(item);
      return {
        ...item,
        autoGrosirApplied: info.autoGrosirApplied,
      };
    });
  }, [cart, isBuyerMode, effectivePriceMode, effectiveAutoGrosir, activeBuyerCatalog]);

  const cartTotal = useMemo(() => {
    return resolvedCart.reduce((sum, item) => sum + getItemPrice(item) * item.qty, 0);
  }, [resolvedCart, isBuyerMode, effectivePriceMode, effectiveAutoGrosir, activeBuyerCatalog]);

  const cartQty = useMemo(() => {
    return cart.reduce((sum, item) => sum + item.qty, 0);
  }, [cart]);

  const maybeNotifyAutoGrosir = (product: Product, oldQty: number, newQty: number, baseTier: CartItem['priceTier']) => {
    if (!effectiveAutoGrosir || product.harga.grosir <= 0) return;
    const isEligibleBase =
      (isBuyerMode && effectivePriceMode === 'eceran') ||
      ((!isBuyerMode || effectivePriceMode === 'all') && baseTier === 'eceran');
    if (!isEligibleBase) return;
    const threshold = parseGrosirThresholdFromInfoUnit(product.infoUnit, product.unit);
    if (!threshold) return;
    if (oldQty < threshold.minQty && newQty >= threshold.minQty) {
      showToast(
        `Qty ≥ ${threshold.minQty} ${product.unit || threshold.targetUnit}! Harga otomatis jadi Grosir (${formatRupiah(applyBuyerMarkup(product.harga.grosir))})`,
        'success'
      );
    }
  };

  const addToCart = (productId: string, qtyToAdd = 1): boolean => {
    const product = visibleBaseProducts.find((p) => p.id === productId);
    if (!product) return false;
    const safeAdd = Math.max(1, Math.floor(qtyToAdd));

    const existing = cart.find((item) => item.product.id === productId);
    const lockedTier = isBuyerMode && effectivePriceMode !== 'all' ? effectivePriceMode : null;
    const rawSelectedTier = lockedTier || catalogTiers[productId] || globalPriceTier;
    const selectedTier: CartItem['priceTier'] =
      isBuyerMode && effectivePriceMode !== 'custom' && rawSelectedTier === 'custom'
        ? 'eceran'
        : rawSelectedTier;

    const selectedCustomPrice =
      isBuyerMode && effectivePriceMode === 'custom'
        ? getBuyerCustomPrice(product)
        : selectedTier === 'custom' && catalogCustomPrices[productId] !== undefined
          ? catalogCustomPrices[productId]
          : (selectedTier !== 'custom' ? product.harga[selectedTier] : product.harga.eceran) || 0;

    if (existing) {
      const nextQty = existing.qty + safeAdd;
      maybeNotifyAutoGrosir(product, existing.qty, nextQty, existing.priceTier);
      setCart(cart.map((item) => (item.product.id === productId ? { ...item, qty: nextQty } : item)));
    } else {
      maybeNotifyAutoGrosir(product, 0, safeAdd, selectedTier);
      setCart([...cart, { product, qty: safeAdd, priceTier: selectedTier, customPrice: selectedCustomPrice, note: '' }]);
    }
    return true;
  };

  const handleAddButtonClick = (productId: string, showDirectToast = false) => {
    const product = visibleBaseProducts.find((p) => p.id === productId);
    if (!product) return;
    const unitOptions = parseUnitOptionsFromInfoUnit(product.infoUnit, product.unit);
    if (unitOptions.length > 1) {
      setUnitModalProduct(product);
      return;
    }
    const added = addToCart(productId, 1);
    if (added && showDirectToast) {
      showToast('Berhasil ditambahkan ke keranjang!', 'success');
    }
  };

  const unitModalOptions = useMemo(() => {
    return unitModalProduct
      ? parseUnitOptionsFromInfoUnit(unitModalProduct.infoUnit, unitModalProduct.unit)
      : [];
  }, [unitModalProduct]);

  const getUnitModalPricingContext = (product: Product | null) => {
    if (!product) {
      return { baseUnitPrice: 0, baseTierLabel: 'Eceran', canUpgradeToGrosir: false, existingCartQty: 0 };
    }
    const existing = cart.find((i) => i.product.id === product.id);
    const existingCartQty = existing ? existing.qty : 0;

    if (isBuyerMode && effectivePriceMode !== 'all') {
      if (effectivePriceMode === 'custom') {
        return {
          baseUnitPrice: applyBuyerMarkup(getBuyerCustomPrice(product)),
          baseTierLabel: 'Harga Khusus',
          canUpgradeToGrosir: false,
          existingCartQty,
        };
      }
      return {
        baseUnitPrice: applyBuyerMarkup(product.harga[effectivePriceMode] || 0),
        baseTierLabel: PRICE_TIER_LABELS[effectivePriceMode],
        canUpgradeToGrosir: effectivePriceMode === 'eceran',
        existingCartQty,
      };
    }

    const activeTier = existing?.priceTier || catalogTiers[product.id] || globalPriceTier;
    if (activeTier === 'custom') {
      const customVal = existing?.customPrice ?? catalogCustomPrices[product.id] ?? product.harga.eceran ?? 0;
      return {
        baseUnitPrice: applyBuyerMarkup(customVal),
        baseTierLabel: 'Custom',
        canUpgradeToGrosir: false,
        existingCartQty,
      };
    }
    return {
      baseUnitPrice: applyBuyerMarkup(product.harga[activeTier] || 0),
      baseTierLabel: PRICE_TIER_LABELS[activeTier],
      canUpgradeToGrosir: activeTier === 'eceran',
      existingCartQty,
    };
  };

  const unitModalPricing = getUnitModalPricingContext(unitModalProduct);

  const updateCartQty = (productId: string, delta: number) => {
    const item = cart.find((i) => i.product.id === productId);
    if (item) {
      const newQty = item.qty + delta;
      if (newQty > 0) {
        maybeNotifyAutoGrosir(item.product, item.qty, newQty, item.priceTier);
        setCart(cart.map((i) => (i.product.id === productId ? { ...i, qty: newQty } : i)));
      } else {
        removeCartItem(productId);
      }
    }
  };

  const updateCartQtyManual = (productId: string, val: number) => {
    const item = cart.find((i) => i.product.id === productId);
    if (val > 0) {
      if (item) maybeNotifyAutoGrosir(item.product, item.qty, val, item.priceTier);
      setCart(cart.map((i) => (i.product.id === productId ? { ...i, qty: val } : i)));
    } else if (val === 0) {
      removeCartItem(productId);
    }
  };

  const removeCartItem = (productId: string) => {
    setCart(cart.filter((i) => i.product.id !== productId));
  };

  const updateCartPriceTier = (productId: string, newTier: 'eceran' | 'grosir' | 'partai' | 'custom') => {
    if (isBuyerMode && effectivePriceMode !== 'all') return;
    if (isBuyerMode && newTier === 'custom') return;
    setCart(
      cart.map((i) => {
        if (i.product.id === productId) {
          const customPrice = newTier === 'custom' ? i.customPrice || i.product.harga.eceran || 0 : i.customPrice;
          return { ...i, priceTier: newTier, customPrice };
        }
        return i;
      })
    );
  };

  const updateCartCustomPrice = (productId: string, val: number) => {
    if (isBuyerMode) return;
    setCart(cart.map((i) => (i.product.id === productId ? { ...i, customPrice: Math.max(0, val) } : i)));
  };

  const updateCartItemNote = (productId: string, note: string) => {
    setCart(cart.map((i) => (i.product.id === productId ? { ...i, note } : i)));
  };

  const handleProductPriceTierChange = (productId: string, tier: 'eceran' | 'grosir' | 'partai' | 'custom') => {
    if (isBuyerMode && effectivePriceMode !== 'all') return;
    if (isBuyerMode && tier === 'custom') return;
    const inCart = cart.some((i) => i.product.id === productId);
    if (inCart) {
      updateCartPriceTier(productId, tier);
    } else {
      setCatalogTiers((prev) => ({ ...prev, [productId]: tier }));
      if (tier === 'custom' && catalogCustomPrices[productId] === undefined) {
        const p = visibleBaseProducts.find((prod) => prod.id === productId);
        setCatalogCustomPrices((prev) => ({ ...prev, [productId]: p?.harga.eceran || 0 }));
      }
    }
  };

  const handleProductCustomPriceChange = (productId: string, val: number) => {
    if (isBuyerMode) return;
    const inCart = cart.some((i) => i.product.id === productId);
    if (inCart) {
      updateCartCustomPrice(productId, val);
    } else {
      setCatalogCustomPrices((prev) => ({ ...prev, [productId]: val }));
    }
  };

  const handleNewOrder = () => {
    if (cart.length === 0 && !customerName && !customerPhone && !customerNote) {
      showToast('Keranjang sudah kosong dan siap untuk pesanan baru.', 'success');
      return;
    }
    setCart([]);
    setCustomerName('');
    setCustomerPhone('');
    setCustomerNote('');
    showToast('Pesanan baru dimulai. Keranjang belanja telah dibersihkan.', 'success');
  };

  // History Actions
  const saveToHistory = (isDraft = false) => {
    if (cart.length === 0) return;
    const newItem: HistoryItem = {
      id: Date.now().toString(),
      date: new Date().toISOString(),
      isDraft,
      customerName: customerName || 'Tanpa Nama',
      customerPhone,
      customerNote,
      cart: JSON.parse(JSON.stringify(resolvedCart)),
      total: cartTotal,
    };

    const nextHistory = [newItem, ...history];
    setHistory(nextHistory);
    try {
      localStorage.setItem(STORAGE_KEY, JSON.stringify(nextHistory));
    } catch (e) {
      console.error(e);
    }

    if (isDraft) {
      showToast('Berhasil menyimpan keranjang sebagai Draft!', 'success');
    }
  };

  const loadHistoryItem = (id: string) => {
    const item = history.find((h) => h.id === id);
    if (!item) return;

    // In buyer mode, keep only items permitted in this catalog
    const allowedIds = new Set(visibleBaseProducts.map((p) => p.id));
    const filteredCart = isBuyerMode ? item.cart.filter((c) => allowedIds.has(c.product.id)) : item.cart;

    setCustomerName(item.customerName !== 'Tanpa Nama' ? item.customerName : '');
    setCustomerPhone(item.customerPhone || '');
    setCustomerNote(item.customerNote || '');
    setCart(filteredCart);
    setHistoryOpen(false);
    showToast('Data berhasil dimuat kembali ke keranjang!', 'success');
  };

  const deleteHistoryItem = (id: string) => {
    const nextHistory = history.filter((h) => h.id !== id);
    setHistory(nextHistory);
    try {
      localStorage.setItem(STORAGE_KEY, JSON.stringify(nextHistory));
    } catch (e) {
      console.error(e);
    }
    showToast('Riwayat dihapus.', 'success');
  };

  // Export functions
  const handleDownloadExcel = async () => {
    try {
      await downloadOrderExcel({
        customerName,
        customerPhone,
        customerNote,
        catalogTitle: activeBuyerCatalog?.title,
        cart: resolvedCart,
        getItemPrice,
        getItemTierLabel,
        lockSheet: isBuyerMode,
        password: activeBuyerCatalog?.excelPassword || '0000',
      });
      showToast(
        isBuyerMode
          ? 'File Excel (.xlsx) terkunci berhasil diunduh!'
          : 'File Excel (.xlsx) berhasil diunduh!',
        'success'
      );
    } catch (err) {
      console.error('Gagal export Excel:', err);
      showToast('Gagal membuat file Excel. Silakan coba lagi.', 'error');
    }
  };

  const handleCopyAndSave = (onSuccess: () => void) => {
    const name = customerName || 'Pelanggan';
    let orderText = `${getFormattedDate()}\n\n`;
    if (activeBuyerCatalog) {
      orderText += `Katalog : ${activeBuyerCatalog.title}\n`;
    }
    orderText += `Nama Customer : ${name}\n\n`;
    orderText += `List Orderan :\n`;

    resolvedCart.forEach((item, index) => {
      const price = getItemPrice(item);
      const subtotal = price * item.qty;
      const autoLabel = item.autoGrosirApplied ? ' [Auto Grosir]' : '';
      orderText += `${index + 1}. (${item.product.sku}) ${item.product.nama} = ${item.qty} ${item.product.unit} (${formatNumber(price)})${autoLabel} = ${formatNumber(subtotal)}\n`;
      if (item.note) {
        orderText += `    *Catatan: ${item.note}*\n`;
      }
    });

    orderText += `\nTotal SKU : ${cart.length}\n`;
    orderText += `Total Transaksi : ${formatNumber(cartTotal)}\n`;

    if (customerNote) {
      orderText += `\nCatatan Umum Pesanan : ${customerNote}`;
    }

    saveToHistory(false);

    const textArea = document.createElement('textarea');
    textArea.value = orderText;
    document.body.appendChild(textArea);
    textArea.select();
    try {
      document.execCommand('copy');
      onSuccess();
    } catch (err) {
      console.error('Gagal menyalin:', err);
      showToast('Gagal menyalin teks pesanan.', 'error');
    }
    document.body.removeChild(textArea);
  };

  // Dedicated Buyer Link Loading / Unavailable States
  if (buyerIdFromUrl && buyerCatalogLoading) {
    return (
      <div className="min-h-screen bg-slate-50 flex flex-col items-center justify-center p-6 text-center">
        <GlobalMartLogo className="h-10 w-auto mb-5" />
        <div className="w-10 h-10 border-4 border-primary-200 border-t-primary-500 rounded-full animate-spin mb-3"></div>
        <p className="text-sm font-bold text-slate-700">Memuat katalog khusus pembeli...</p>
      </div>
    );
  }

  if (buyerIdFromUrl && buyerCatalogNotFound) {
    return (
      <div className="min-h-screen bg-slate-50 flex items-center justify-center p-4">
        <div className="bg-white rounded-3xl shadow-xl border border-slate-200 max-w-md w-full p-7 text-center">
          <div className="mx-auto mb-4 flex justify-center">
            <GlobalMartLogo className="h-9 w-auto" />
          </div>
          <div className="w-14 h-14 rounded-2xl bg-amber-50 text-amber-600 flex items-center justify-center mx-auto mb-3 border border-amber-200">
            <Lock className="w-7 h-7" />
          </div>
          <h1 className="font-extrabold text-xl text-slate-900 mb-2">Link Katalog Tidak Aktif</h1>
          <p className="text-sm text-slate-600 leading-relaxed mb-5">
            Link pembeli ini tidak ditemukan atau sedang dinonaktifkan oleh penjual. Silakan hubungi penjual untuk mendapatkan link katalog terbaru.
          </p>
          <button
            type="button"
            onClick={() => window.location.reload()}
            className="active-tap w-full py-3 rounded-xl bg-primary-400 hover:bg-primary-500 text-primary-950 font-bold text-sm flex items-center justify-center gap-2 cursor-pointer"
          >
            <RefreshCw className="w-4 h-4" />
            <span>Coba Muat Ulang</span>
          </button>
        </div>
      </div>
    );
  }

  // Main Render Helper for Stock Badges
  const renderStockInfo = (product: Product, compact = false) => {
    if (effectiveShowStock) {
      if (compact) {
        return (
          <div className="flex gap-1 text-[8px] sm:text-[9px] font-semibold text-slate-500 flex-wrap">
            <span className="bg-slate-50 px-1 py-0.5 rounded border border-slate-200">T: {product.stok.toko}</span>
            <span className="bg-slate-50 px-1 py-0.5 rounded border border-slate-200">G: {product.stok.gudang}</span>
          </div>
        );
      }
      return (
        <div className="flex gap-1.5 text-[8px] sm:text-[9px] font-semibold text-slate-500">
          <span className="bg-slate-50 px-1.5 py-0.5 rounded border border-slate-200">Toko: {product.stok.toko}</span>
          <span className="bg-slate-50 px-1.5 py-0.5 rounded border border-slate-200">Gudang: {product.stok.gudang}</span>
        </div>
      );
    }

    const totalStock = (product.stok.toko || 0) + (product.stok.gudang || 0);
    return (
      <div>
        <span
          className={`inline-block text-[8px] sm:text-[9px] font-bold px-1.5 py-0.5 rounded border ${
            totalStock > 0
              ? 'bg-emerald-50 text-emerald-700 border-emerald-200'
              : 'bg-red-50 text-red-600 border-red-200'
          }`}
        >
          {totalStock > 0 ? 'Tersedia' : 'Habis'}
        </span>
      </div>
    );
  };

  return (
    <div className="min-h-screen bg-slate-50 text-slate-800 font-sans relative">
      {/* Seller Preview Mode Top Bar */}
      {isSellerPreview && activeBuyerCatalog && (
        <div className="bg-slate-900 text-white px-3 sm:px-4 py-2 sticky top-0 z-[90] shadow-md">
          <div className="max-w-7xl mx-auto flex items-center justify-between gap-2 flex-wrap">
            <div className="flex items-center gap-2 text-xs sm:text-sm min-w-0">
              <Eye className="w-4 h-4 text-primary-400 shrink-0" />
              <span className="font-bold truncate">
                Pratinjau Link Pembeli: <span className="text-primary-300">{activeBuyerCatalog.title}</span>
              </span>
              <span className="hidden sm:inline text-[11px] text-slate-300">
                ({visibleBaseProducts.length} produk terlihat)
              </span>
            </div>
            <button
              type="button"
              onClick={() => setPreviewBuyerCatalog(null)}
              className="active-tap inline-flex items-center gap-1.5 px-3 py-1 rounded-lg bg-primary-400 hover:bg-primary-300 text-slate-950 font-extrabold text-xs cursor-pointer shrink-0"
            >
              <ArrowLeft className="w-3.5 h-3.5" />
              <span>Kembali ke Mode Penjual</span>
            </button>
          </div>
        </div>
      )}

      {/* Initial Loading Overlay */}
      {loading && products.length === 0 && (
        <div className="fixed inset-0 z-[200] bg-white/95 backdrop-blur-sm flex flex-col items-center justify-center p-6 text-center">
          <GlobalMartLogo className="h-10 w-auto mb-4" />
          <div className="w-10 h-10 border-4 border-primary-200 border-t-primary-500 rounded-full animate-spin mb-3"></div>
          <p className="text-sm font-bold text-slate-700">{loadingText}</p>
        </div>
      )}

      {/* Connection Error Modal */}
      {errorMsg && (
        <div className="fixed inset-0 z-[210] bg-slate-900/60 backdrop-blur-sm flex items-center justify-center p-4">
          <div className="bg-white rounded-3xl shadow-2xl max-w-md w-full p-6 text-center border border-red-100">
            <div className="bg-red-50 w-14 h-14 rounded-2xl flex items-center justify-center mx-auto mb-4 text-red-500">
              <AlertTriangle className="w-7 h-7" />
            </div>
            <h2 className="font-extrabold text-xl text-gray-900 mb-2">Koneksi Tidak Stabil</h2>
            <p className="text-sm text-gray-600 mb-6 leading-relaxed">{errorMsg}</p>
            <div className="flex flex-col gap-2.5">
              <button
                onClick={() => {
                  setErrorMsg(null);
                  fetchData(true);
                }}
                className="w-full py-3 bg-primary-600 hover:bg-primary-700 text-white font-bold rounded-xl text-sm shadow-md transition-all active-tap flex items-center justify-center gap-2 cursor-pointer"
              >
                <RefreshCw className="w-4 h-4" />
                <span>Coba Muat Ulang Data</span>
              </button>
              <button
                onClick={() => setErrorMsg(null)}
                className="text-xs text-gray-400 hover:text-gray-600 py-1 transition-colors cursor-pointer"
              >
                Tutup Sementara
              </button>
            </div>
          </div>
        </div>
      )}

      {/* Toast Popup */}
      {toast && (
        <div className="fixed top-4 left-1/2 -translate-x-1/2 z-[9999] transition-all duration-300">
          <div
            className={`px-5 py-3 rounded-full shadow-xl flex items-center gap-2.5 font-semibold text-sm bg-white border ${
              toast.type === 'success' ? 'text-green-700 border-green-200' : 'text-red-700 border-red-200'
            }`}
          >
            <AlertCircle className="w-5 h-5" />
            <span>{toast.message}</span>
          </div>
        </div>
      )}

      {/* Header */}
      <header className="bg-white/95 backdrop-blur-md shadow-xs relative z-[60] border-b border-gray-200">
        <div className="max-w-7xl mx-auto px-3 sm:px-4 h-14 sm:h-16 flex items-center justify-between gap-1.5 sm:gap-3">
          <div className="flex items-center gap-2 min-w-0 shrink">
            <GlobalMartLogo className="h-7 sm:h-9 w-auto shrink" />
            {isBuyerMode ? (
              <span className="hidden sm:inline-flex items-center gap-1 text-[11px] font-bold bg-emerald-50 text-emerald-700 border border-emerald-200 px-2.5 py-0.5 rounded-full shrink-0">
                <ShoppingBag className="w-3 h-3" />
                Katalog Pembeli
              </span>
            ) : (
              <span className="hidden md:inline-flex items-center gap-1 text-[11px] font-bold bg-primary-50 text-primary-800 border border-primary-200 px-2.5 py-0.5 rounded-full shrink-0">
                <ShieldCheck className="w-3 h-3 text-primary-600" />
                Mode Penjual
              </span>
            )}
          </div>

          <div className="flex items-center gap-1 sm:gap-2 shrink-0">
            {/* Seller-Only Button: Atur Link & Akses Pembeli */}
            {!isBuyerMode && (
              <button
                type="button"
                onClick={() => setSellerAccessOpen(true)}
                className="flex items-center gap-1.5 font-extrabold bg-primary-400 hover:bg-primary-500 text-primary-950 px-2.5 sm:px-3.5 py-1.5 rounded-full shadow-xs border border-primary-500/40 transition-colors active-tap cursor-pointer text-xs sm:text-sm"
                title="Atur Link Penjual & Akses Produk Pembeli"
              >
                <Link2 className="w-3.5 h-3.5 sm:w-4 sm:h-4" />
                <span className="hidden xs:inline">Link Pembeli</span>
              </button>
            )}

            {/* Install App CTA (auto-hides if already installed or unsupported) */}
            <PWAInstallButton variant="compact" />

            {/* Online / Offline Mode Button */}
            <button
              type="button"
              onClick={() => setOfflineModalOpen(true)}
              className={`flex items-center gap-1 font-bold p-1.5 sm:px-2.5 sm:py-1.5 rounded-full shadow-2xs border transition-colors active-tap cursor-pointer ${
                forceOfflineMode || !isOnline
                  ? 'bg-amber-50 border-amber-300 text-amber-800 hover:bg-amber-100'
                  : 'bg-emerald-50 border-emerald-200 text-emerald-700 hover:bg-emerald-100'
              }`}
              title="Pengaturan Koneksi & Mode Offline"
            >
              {forceOfflineMode ? (
                <CloudOff className="w-3.5 h-3.5 sm:w-4 sm:h-4 shrink-0" />
              ) : isOnline ? (
                <Wifi className="w-3.5 h-3.5 sm:w-4 sm:h-4 shrink-0" />
              ) : (
                <WifiOff className="w-3.5 h-3.5 sm:w-4 sm:h-4 shrink-0 animate-pulse" />
              )}
              <span className="hidden md:inline text-xs">
                {forceOfflineMode || !isOnline ? 'Offline' : 'Online'}
              </span>
            </button>

            {/* Theme Dropdown */}
            <div className="relative">
              <button
                onClick={() => setThemeMenuOpen(!themeMenuOpen)}
                className="flex items-center gap-1 font-bold bg-white text-gray-700 p-1.5 sm:px-3 sm:py-1.5 rounded-full shadow-2xs border border-gray-200 hover:bg-gray-50 transition-colors active-tap cursor-pointer"
                title="Pilih Tema Warna"
              >
                <Palette className="w-3.5 h-3.5 sm:w-4 sm:h-4 text-primary-500" />
                <span className="hidden sm:inline text-xs sm:text-sm">Tema</span>
              </button>

              {themeMenuOpen && (
                <div className="absolute right-0 mt-2 w-56 bg-white border border-gray-100 rounded-2xl shadow-xl p-3 flex flex-col gap-1 z-[70]">
                  <h3 className="text-[10px] font-bold text-gray-400 uppercase tracking-wider mb-2 px-1">
                    Pilih Tema Warna
                  </h3>
                  <button
                    onClick={() => {
                      setTheme('yellow');
                      setThemeMenuOpen(false);
                    }}
                    className="flex items-center gap-3 px-3 py-2 hover:bg-gray-50 rounded-xl text-sm font-semibold text-gray-700 transition-colors cursor-pointer"
                  >
                    <span className="w-4 h-4 rounded-full bg-[#facc15] shadow-sm border border-gray-200"></span> Kuning
                  </button>
                  <button
                    onClick={() => {
                      setTheme('blue');
                      setThemeMenuOpen(false);
                    }}
                    className="flex items-center gap-3 px-3 py-2 hover:bg-gray-50 rounded-xl text-sm font-semibold text-gray-700 transition-colors cursor-pointer"
                  >
                    <span className="w-4 h-4 rounded-full bg-[#3b82f6] shadow-sm border border-gray-200"></span> Biru
                  </button>
                  <button
                    onClick={() => {
                      setTheme('emerald');
                      setThemeMenuOpen(false);
                    }}
                    className="flex items-center gap-3 px-3 py-2 hover:bg-gray-50 rounded-xl text-sm font-semibold text-gray-700 transition-colors cursor-pointer"
                  >
                    <span className="w-4 h-4 rounded-full bg-[#10b981] shadow-sm border border-gray-200"></span> Hijau
                  </button>
                  <button
                    onClick={() => {
                      setTheme('rose');
                      setThemeMenuOpen(false);
                    }}
                    className="flex items-center gap-3 px-3 py-2 hover:bg-gray-50 rounded-xl text-sm font-semibold text-gray-700 transition-colors cursor-pointer"
                  >
                    <span className="w-4 h-4 rounded-full bg-[#f43f5e] shadow-sm border border-gray-200"></span> Merah
                  </button>
                  <button
                    onClick={() => {
                      setTheme('purple');
                      setThemeMenuOpen(false);
                    }}
                    className="flex items-center gap-3 px-3 py-2 hover:bg-gray-50 rounded-xl text-sm font-semibold text-gray-700 transition-colors cursor-pointer"
                  >
                    <span className="w-4 h-4 rounded-full bg-[#a855f7] shadow-sm border border-gray-200"></span> Ungu
                  </button>

                  <div className="mt-2 pt-2 border-t border-gray-100">
                    <label className="flex items-center justify-between px-3 py-2 hover:bg-gray-50 rounded-xl cursor-pointer transition-colors group">
                      <span className="text-sm font-semibold text-gray-700">Custom...</span>
                      <input
                        type="color"
                        value={customHexColor}
                        onChange={(e) => {
                          setCustomHexColor(e.target.value);
                          setTheme('custom');
                        }}
                        className="w-6 h-6 rounded cursor-pointer border-0 p-0 bg-transparent"
                      />
                    </label>
                  </div>
                </div>
              )}
            </div>

            <button
              onClick={() => setHistoryOpen(true)}
              className="flex items-center gap-1 font-bold bg-white text-gray-700 p-1.5 sm:px-3 sm:py-1.5 rounded-full shadow-2xs border border-gray-200 hover:bg-gray-50 transition-colors active-tap cursor-pointer"
              title="Riwayat Pesanan"
            >
              <History className="w-3.5 h-3.5 sm:w-4 sm:h-4 text-primary-500" />
              <span className="hidden sm:inline text-xs sm:text-sm">Riwayat</span>
            </button>

            <div className="flex items-center gap-1 font-bold bg-primary-100 px-2 sm:px-3 py-1 sm:py-1.5 rounded-full text-primary-800 text-xs sm:text-sm shrink-0">
              <span>{cartQty}</span> <span className="text-[10px] sm:text-xs font-semibold">Items</span>
            </div>
          </div>
        </div>
      </header>

      {/* Seller-only Tab Switcher: Belanja & Buat Katalog PDF (hidden in Buyer Mode) */}
      {!isBuyerMode && (
        <div className="max-w-7xl mx-auto px-3 sm:px-4 pt-3 sm:pt-5">
          <div className="flex gap-1.5 bg-white p-1.5 rounded-xl shadow-2xs border border-gray-200 w-full sm:w-fit">
            <button
              type="button"
              onClick={() => setSellerTab('shop')}
              className={`flex-1 sm:flex-initial flex items-center justify-center gap-1.5 px-3 sm:px-4 py-2 rounded-lg font-bold transition-all active-tap cursor-pointer whitespace-nowrap text-xs sm:text-sm ${
                sellerTab === 'shop'
                  ? 'bg-primary-400 text-primary-950 shadow-xs'
                  : 'text-gray-500 hover:bg-gray-50'
              }`}
            >
              <Package className="w-4 h-4" /> Belanja
            </button>
            <button
              type="button"
              onClick={() => setSellerTab('catalog')}
              className={`flex-1 sm:flex-initial flex items-center justify-center gap-1.5 px-3 sm:px-4 py-2 rounded-lg font-bold transition-all active-tap cursor-pointer whitespace-nowrap text-xs sm:text-sm ${
                sellerTab === 'catalog'
                  ? 'bg-blue-600 text-white shadow-xs'
                  : 'text-gray-500 hover:bg-gray-50'
              }`}
            >
              <BookOpen className="w-4 h-4" /> Buat Katalog PDF
            </button>
          </div>
        </div>
      )}

      {!isBuyerMode && sellerTab === 'catalog' ? (
        <main className="max-w-7xl mx-auto px-3 sm:px-4 pt-3 sm:pt-4 pb-20">
          <SellerCatalogBuilder
            products={products}
            availableCategories={allCategories}
            availableBrands={allBrands}
            globalPriceTier={globalPriceTier}
            showToast={showToast}
          />
        </main>
      ) : (
      <main className="max-w-7xl mx-auto px-3 sm:px-4 pt-3 sm:pt-6 pb-28 sm:pb-36 grid grid-cols-1 lg:grid-cols-12 gap-5 lg:gap-8 relative">
        {/* Left Column: Products */}
        <div className="lg:col-span-7 xl:col-span-8 flex flex-col gap-4">
          {/* Buyer Welcome Banner */}
          {isBuyerMode && activeBuyerCatalog && (
            <div className="bg-white rounded-2xl border border-primary-200/80 shadow-2xs p-3.5 sm:p-4 flex items-start gap-3">
              <div className="bg-primary-100 text-primary-700 p-2 rounded-xl shrink-0">
                <ShoppingBag className="w-5 h-5" />
              </div>
              <div className="min-w-0 flex-1">
                <h1 className="font-extrabold text-sm sm:text-base text-slate-900 leading-snug">
                  {activeBuyerCatalog.title}
                </h1>
                {activeBuyerCatalog.welcomeNote && (
                  <p className="text-xs text-slate-600 mt-1 leading-relaxed">{activeBuyerCatalog.welcomeNote}</p>
                )}
              </div>
            </div>
          )}

          {/* Menu & Filter Controls */}
          <div className="flex flex-col gap-2.5">
            {/* Informasi Data Pelanggan Card */}
            <div className="bg-white p-2 sm:p-3 rounded-xl shadow-2xs border border-gray-200 transition-all">
              <div className="flex items-center justify-between gap-1.5">
                <div className="flex items-center gap-1.5 sm:gap-2 min-w-0">
                  <div className="bg-primary-100 text-primary-600 p-1 rounded-md shrink-0">
                    <User className="w-3.5 h-3.5" />
                  </div>
                  <span className="font-extrabold text-xs sm:text-sm text-gray-800 shrink-0">Data Pelanggan</span>
                  {customerName.trim() ? (
                    <span className="text-[10px] sm:text-xs font-bold text-emerald-700 bg-emerald-50 border border-emerald-200 px-2 py-0.5 rounded-full flex items-center gap-1 truncate">
                      <Check className="w-3 h-3 stroke-[3] shrink-0" /> <span className="truncate">{customerName}</span>
                    </span>
                  ) : (
                    <span className="text-[10px] sm:text-xs font-semibold text-amber-700 bg-amber-50 border border-amber-200 px-2 py-0.5 rounded-full shrink-0">
                      Wajib Diisi
                    </span>
                  )}
                </div>

                <button
                  type="button"
                  onClick={() => setIsCustomerDataExpanded(!isCustomerDataExpanded)}
                  className="flex items-center gap-1 text-[11px] font-semibold text-gray-500 hover:text-gray-800 hover:bg-gray-100 px-2 py-1 rounded-md transition-colors cursor-pointer shrink-0"
                >
                  <span>{isCustomerDataExpanded ? 'Ringkas' : 'Ubah'}</span>
                  {isCustomerDataExpanded ? <ChevronUp className="w-3.5 h-3.5" /> : <ChevronDown className="w-3.5 h-3.5" />}
                </button>
              </div>

              {isCustomerDataExpanded ? (
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-2 mt-2 pt-2 border-t border-gray-100 animate-fadeIn">
                  <div>
                    <label className="block text-[10px] sm:text-[11px] font-bold text-gray-600 mb-1">
                      Nama Customer <span className="text-red-500">*</span>
                    </label>
                    <div className="relative group">
                      <span className="absolute inset-y-0 left-0 pl-2.5 flex items-center text-gray-400 group-focus-within:text-primary-500 transition-colors pointer-events-none">
                        <User className="w-3.5 h-3.5" />
                      </span>
                      <input
                        type="text"
                        inputMode="text"
                        value={customerName}
                        onChange={(e) => setCustomerName(e.target.value)}
                        className="w-full pl-8 pr-2.5 py-1.5 border border-gray-200 rounded-lg focus:ring-2 focus:ring-primary-500/20 focus:border-primary-500 outline-none transition-all text-xs font-medium bg-gray-50/40 focus:bg-white"
                        placeholder="Nama Lengkap Pemesan"
                      />
                    </div>
                  </div>
                  <div>
                    <label className="block text-[10px] sm:text-[11px] font-bold text-gray-600 mb-1">
                      No. WhatsApp <span className="text-gray-400 font-normal">(Opsional)</span>
                    </label>
                    <div className="relative group">
                      <span className="absolute inset-y-0 left-0 pl-2.5 flex items-center text-gray-400 group-focus-within:text-primary-500 transition-colors pointer-events-none">
                        <Phone className="w-3.5 h-3.5" />
                      </span>
                      <input
                        type="tel"
                        inputMode="tel"
                        value={customerPhone}
                        onChange={(e) => setCustomerPhone(e.target.value)}
                        className="w-full pl-8 pr-2.5 py-1.5 border border-gray-200 rounded-lg focus:ring-2 focus:ring-primary-500/20 focus:border-primary-500 outline-none transition-all text-xs font-medium bg-gray-50/40 focus:bg-white"
                        placeholder="Contoh: 08123456789"
                      />
                    </div>
                  </div>
                </div>
              ) : (
                customerPhone && (
                  <div className="text-[10px] sm:text-[11px] text-gray-500 mt-1 pl-5">
                    WA: <strong className="text-gray-700">{customerPhone}</strong>
                  </div>
                )
              )}
            </div>

            {/* Product Controls, Search, Filter */}
            <div className="bg-white p-2 sm:p-3 rounded-xl shadow-2xs border border-gray-200 flex flex-col gap-2 relative z-40">
              <div className="flex items-center justify-between flex-wrap gap-1.5">
                <div className="flex items-center gap-1.5">
                  <h2 className="text-xs sm:text-sm font-bold text-gray-800 flex items-center gap-1.5">
                    <div className="bg-primary-100 text-primary-600 p-1 rounded-md">
                      <Package className="w-3.5 h-3.5" />
                    </div>
                    Daftar Produk
                  </h2>
                  <span className="bg-primary-100 text-primary-800 text-[10px] sm:text-xs font-bold px-2 py-0.5 rounded-full">
                    {filteredProducts.length}
                  </span>

                  {/* View Switcher */}
                  <div className="flex items-center bg-slate-100 p-0.5 rounded-lg border border-slate-200 ml-1">
                    <button
                      type="button"
                      onClick={() => setShopViewMode('grid')}
                      className={`p-1 rounded-md transition-all cursor-pointer ${
                        shopViewMode === 'grid' ? 'bg-white text-primary-600 shadow-xs' : 'text-slate-400 hover:text-slate-600'
                      }`}
                      title="Tampilan Grid (Kotak)"
                    >
                      <LayoutGrid className="w-3.5 h-3.5" />
                    </button>
                    <button
                      type="button"
                      onClick={() => setShopViewMode('list')}
                      className={`p-1 rounded-md transition-all cursor-pointer ${
                        shopViewMode === 'list' ? 'bg-white text-primary-600 shadow-xs' : 'text-slate-400 hover:text-slate-600'
                      }`}
                      title="Tampilan List (Baris)"
                    >
                      <ListIcon className="w-3.5 h-3.5" />
                    </button>
                  </div>
                </div>

                <div className="flex items-center gap-1 sm:gap-1.5 flex-wrap">
                  {!isBuyerMode && globalPriceTier === 'eceran' && (
                    <button
                      type="button"
                      onClick={() => setSellerAutoGrosir((v) => !v)}
                      className={`flex items-center gap-1 text-[10px] sm:text-[11px] font-bold px-2 sm:px-2.5 py-1 rounded-lg transition-colors border shadow-2xs active-tap cursor-pointer ${
                        sellerAutoGrosir
                          ? 'bg-emerald-50 text-emerald-700 border-emerald-200 hover:bg-emerald-100'
                          : 'bg-slate-50 text-slate-500 border-slate-200 hover:bg-slate-100'
                      }`}
                      title="Otomatis pindah ke harga Grosir saat qty mencapai jumlah 1 DUS pada Info Unit (berlaku untuk harga Eceran)"
                    >
                      <Sparkles className="w-3 h-3 shrink-0" />
                      <span>Auto Grosir: {sellerAutoGrosir ? 'ON' : 'OFF'}</span>
                    </button>
                  )}
                  {isBuyerMode &&
                    effectiveAutoGrosir &&
                    (effectivePriceMode === 'eceran' ||
                      (effectivePriceMode === 'all' && globalPriceTier === 'eceran')) && (
                    <span className="flex items-center gap-1 text-[10px] sm:text-[11px] font-bold px-2 py-1 rounded-lg bg-emerald-50 text-emerald-700 border border-emerald-200">
                      <Sparkles className="w-3 h-3 shrink-0" />
                      <span>Auto Grosir Aktif</span>
                    </span>
                  )}
                  {stockLastUpdate && (
                    <div className="flex items-center gap-1 bg-slate-50 border border-slate-200 text-slate-600 px-2 py-1 rounded-lg text-[9px] sm:text-[11px] shadow-2xs">
                      <Clock className="w-3 h-3 text-slate-400 shrink-0" />
                      <span className="text-slate-400 font-semibold hidden xs:inline">Last Update:</span>
                      <span className="font-bold text-slate-700">{stockLastUpdate}</span>
                    </div>
                  )}
                  <button
                    onClick={handleManualRefresh}
                    disabled={isRefreshing}
                    className="flex items-center gap-1 text-[10px] sm:text-[11px] font-bold text-primary-600 bg-primary-50 hover:bg-primary-100 disabled:opacity-60 px-2 sm:px-2.5 py-1 rounded-lg transition-colors border border-primary-200 shadow-2xs active-tap cursor-pointer"
                    title="Muat ulang data terbaru"
                  >
                    <RefreshCw className={`w-3 h-3 ${isRefreshing ? 'spin-slow' : ''}`} />
                    <span className="hidden xs:inline">Refresh</span>
                  </button>
                </div>
              </div>

              <div className="flex flex-col xl:flex-row gap-1.5 sm:gap-2 items-stretch xl:items-center">
                <div className="flex items-center gap-1.5 flex-1">
                  <SearchWithSuggestions
                    value={searchTerm}
                    onChange={(val) => {
                      setSearchTerm(val);
                      setCurrentPage(1);
                    }}
                    products={visibleBaseProducts}
                    categories={visibleCategories}
                    brands={visibleBrands}
                    placeholder="Cari nama, SKU, merk, kategori, info unit..."
                    getPrice={(p) => {
                      if (isBuyerMode && effectivePriceMode !== 'all') {
                        return applyBuyerMarkup(
                          effectivePriceMode === 'custom'
                            ? getBuyerCustomPrice(p)
                            : p.harga[effectivePriceMode] || 0
                        );
                      }
                      const tier = catalogTiers[p.id] || globalPriceTier;
                      return applyBuyerMarkup(
                        tier === 'custom'
                          ? catalogCustomPrices[p.id] || p.harga.eceran || 0
                          : p.harga[tier] || 0
                      );
                    }}
                    showStock={effectiveShowStock}
                    onSelectCategory={(cat) => {
                      setSelectedCategory(cat);
                      setCurrentPage(1);
                    }}
                    onSelectBrand={(brand) => {
                      setSelectedBrand(brand);
                      setCurrentPage(1);
                    }}
                    onSelectProduct={(p) => setSelectedProductDetail(p)}
                    onQuickAction={(p) => handleAddButtonClick(p.id, true)}
                    quickActionLabel="Tambah"
                    recentStorageKey="gm_recent_searches_shop"
                  />
                  <button
                    onClick={() => setScannerOpen(true)}
                    className="active-tap p-1.5 bg-primary-100 text-primary-600 hover:bg-primary-200 rounded-lg transition-colors flex-shrink-0 shadow-2xs border border-primary-200 h-7 sm:h-8 aspect-square flex items-center justify-center cursor-pointer"
                    title="Scan Barcode"
                  >
                    <ScanLine className="w-4 h-4" />
                  </button>
                </div>

                {/* Filters */}
                <div className={`grid ${effectivePriceMode === 'all' ? 'grid-cols-3' : 'grid-cols-2'} sm:flex gap-1 sm:gap-1.5 w-full xl:w-auto`}>
                  {effectivePriceMode === 'all' ? (
                    <select
                      value={globalPriceTier}
                      onChange={(e) => setGlobalPriceTier(e.target.value as 'eceran' | 'grosir' | 'partai')}
                      className="w-full sm:w-auto text-[10px] sm:text-xs border border-gray-200 rounded-lg py-1.5 px-1 sm:px-2 bg-white text-primary-700 font-bold focus:outline-none focus:ring-2 focus:ring-primary-400 transition-colors cursor-pointer shadow-2xs truncate"
                    >
                      <option value="eceran">Eceran</option>
                      <option value="grosir">Grosir</option>
                      <option value="partai">Partai</option>
                    </select>
                  ) : (
                    <div className="hidden sm:flex items-center px-2.5 py-1.5 text-[11px] font-bold rounded-lg bg-primary-50 text-primary-800 border border-primary-200 shrink-0">
                      {effectivePriceMode === 'custom' ? 'Harga Khusus' : `Harga ${PRICE_TIER_LABELS[effectivePriceMode]}`}
                    </div>
                  )}

                  <div className="relative w-full sm:w-36">
                    <select
                      value={selectedCategory}
                      onChange={(e) => {
                        setSelectedCategory(e.target.value);
                        setCurrentPage(1);
                      }}
                      className="w-full text-[10px] sm:text-xs border border-gray-200 rounded-lg py-1.5 px-1 sm:px-2 bg-white text-gray-700 focus:outline-none focus:ring-2 focus:ring-primary-400 transition-colors cursor-pointer shadow-2xs truncate"
                    >
                      <option value="">Kategori: Semua</option>
                      {visibleCategories.map((cat) => (
                        <option key={cat} value={cat}>
                          {cat}
                        </option>
                      ))}
                    </select>
                  </div>

                  <div className="relative w-full sm:w-36">
                    <select
                      value={selectedBrand}
                      onChange={(e) => {
                        setSelectedBrand(e.target.value);
                        setCurrentPage(1);
                      }}
                      className="w-full text-[10px] sm:text-xs border border-gray-200 rounded-lg py-1.5 px-1 sm:px-2 bg-white text-gray-700 focus:outline-none focus:ring-2 focus:ring-primary-400 transition-colors cursor-pointer shadow-2xs truncate"
                    >
                      <option value="">Merk: Semua</option>
                      {visibleBrands.map((b) => (
                        <option key={b} value={b}>
                          {b}
                        </option>
                      ))}
                    </select>
                  </div>
                </div>
              </div>
            </div>
          </div>

          {/* Product List Card */}
          <div className="bg-white p-4 sm:p-5 rounded-2xl shadow-sm border border-gray-100 flex-1">
            <div
              className={
                shopViewMode === 'grid'
                  ? 'grid grid-cols-2 xs:grid-cols-3 sm:grid-cols-3 md:grid-cols-3 gap-2 sm:gap-4'
                  : 'flex flex-col gap-2.5 sm:gap-3'
              }
            >
              {paginatedProducts.length === 0 ? (
                <div className="col-span-full py-16 flex flex-col items-center justify-center text-gray-400 bg-gray-50/50 rounded-2xl border border-dashed border-gray-200">
                  <Package className="w-16 h-16 mb-3 text-gray-300" />
                  <p className="font-medium text-sm text-center px-4">
                    {isBuyerMode && visibleBaseProducts.length === 0
                      ? 'Belum ada produk yang dibuka penjual pada link ini.'
                      : 'Produk tidak ditemukan.'}
                  </p>
                </div>
              ) : (
                paginatedProducts.map((product) => {
                  const cartItem = resolvedCart.find((i) => i.product.id === product.id);
                  const isInCart = Boolean(cartItem);
                  const rawActiveTier = isInCart
                    ? cartItem!.priceTier
                    : catalogTiers[product.id] || globalPriceTier;
                  const activeTier =
                    isBuyerMode && effectivePriceMode !== 'all'
                      ? effectivePriceMode
                      : isBuyerMode && rawActiveTier === 'custom'
                        ? 'eceran'
                        : rawActiveTier;
                  const activeCustomPrice = isInCart ? cartItem!.customPrice : catalogCustomPrices[product.id] || 0;
                  const grosirThreshold =
                    effectiveAutoGrosir && activeTier === 'eceran' && product.harga.grosir > 0
                      ? parseGrosirThresholdFromInfoUnit(product.infoUnit, product.unit)
                      : null;

                  const imgId = product.fotoProdukId || product.gambarStoryId;
                  const hasImage = imgId && imgId !== '-' && imgId !== '';
                  const thumbnailUrl = hasImage
                    ? getGoogleDriveThumbnail(imgId, 320)
                    : 'https://placehold.co/300x300/f8fafc/94a3b8?text=Gambar+belum+tersedia';

                  const renderPriceControl = () => {
                    if (isBuyerMode && effectivePriceMode !== 'all') {
                      const baseDisplayPrice =
                        effectivePriceMode === 'custom'
                          ? getBuyerCustomPrice(product)
                          : product.harga[effectivePriceMode] || 0;
                      const isAutoGrosirNow = Boolean(cartItem?.autoGrosirApplied);
                      const displayPrice = applyBuyerMarkup(
                        isAutoGrosirNow ? product.harga.grosir : baseDisplayPrice
                      );

                      return (
                        <div className={`w-full text-[10px] sm:text-xs font-extrabold rounded-lg px-2 py-1.5 mb-1.5 truncate text-center border ${
                          isAutoGrosirNow
                            ? 'bg-emerald-50 text-emerald-800 border-emerald-200'
                            : 'bg-primary-50/70 text-primary-800 border-primary-200'
                        }`}>
                          {formatRupiah(displayPrice)}
                          {product.unit && <span className="font-semibold text-slate-500"> /{product.unit}</span>}
                          {isAutoGrosirNow && (
                            <span className="block text-[8px] font-bold text-emerald-700 leading-tight mt-0.5">
                              Auto Grosir Aktif
                            </span>
                          )}
                        </div>
                      );
                    }

                    return (
                      <>
                        <select
                          value={activeTier}
                          onChange={(e) =>
                            handleProductPriceTierChange(
                              product.id,
                              e.target.value as 'eceran' | 'grosir' | 'partai' | 'custom'
                            )
                          }
                          className="w-full text-[10px] sm:text-xs font-bold text-slate-700 bg-slate-50 border border-slate-200 rounded-lg p-1 sm:p-1.5 mb-1.5 appearance-none cursor-pointer outline-none focus:ring-1 focus:ring-primary-400 transition-colors bg-[url('data:image/svg+xml;charset=US-ASCII,%3Csvg%20xmlns%3D%22http%3A%2F%2Fwww.w3.org%2F2000%2Fsvg%22%20width%3D%22292.4%22%20height%3D%22292.4%22%3E%3Cpath%20fill%3D%22%236b7280%22%20d%3D%22M287%2069.4a17.6%2017.6%200%200%200-13-5.4H18.4c-5%200-9.3%201.8-12.9%205.4A17.6%2017.6%200%200%200%200%2082.2c0%205%201.8%209.3%205.4%2012.9l128%20127.9c3.6%203.6%207.8%205.4%2012.8%205.4s9.2-1.8%2012.8-5.4L287%2095c3.5-3.5%205.4-7.8%205.4-12.8%200-5-1.9-9.2-5.5-12.8z%22%2F%3E%3C%2Fsvg%3E')] bg-[length:8px_8px] bg-no-repeat bg-[position:right_6px_center] pr-4 truncate"
                        >
                          <option value="eceran">
                            Ecr: {formatRupiah(applyBuyerMarkup(product.harga.eceran))} /{product.unit}
                          </option>
                          <option value="grosir">
                            Grs: {formatRupiah(applyBuyerMarkup(product.harga.grosir))} /{product.unit}
                          </option>
                          <option value="partai">
                            Prt: {formatRupiah(applyBuyerMarkup(product.harga.partai))} /{product.unit}
                          </option>
                          {!isBuyerMode && <option value="custom">Custom</option>}
                        </select>

                        {!isBuyerMode && activeTier === 'custom' && (
                          <div className="flex items-center bg-white border border-gray-200 rounded-lg overflow-hidden focus-within:ring-1 focus-within:ring-primary-400 shadow-xs mb-1.5">
                            <span className="bg-gray-100 text-gray-500 px-1.5 py-1 text-[9px] font-bold border-r border-gray-200">
                              Rp
                            </span>
                            <input
                              type="number"
                              inputMode="numeric"
                              pattern="[0-9]*"
                              value={activeCustomPrice || ''}
                              onFocus={(e) => {
                                e.target.select();
                                setTimeout(() => e.target.scrollIntoView({ behavior: 'smooth', block: 'center' }), 300);
                              }}
                              onChange={(e) => handleProductCustomPriceChange(product.id, parseInt(e.target.value) || 0)}
                              className="w-full px-1.5 py-1 text-[10px] font-bold text-gray-800 outline-none"
                              placeholder="0"
                            />
                          </div>
                        )}
                      </>
                    );
                  };

                  if (shopViewMode === 'list') {
                    return (
                      <div
                        key={product.id}
                        className="border border-gray-100 bg-white p-2.5 sm:p-3.5 rounded-xl flex flex-row items-center gap-3 sm:gap-4 hover:shadow-md transition-all duration-300 group relative"
                      >
                        <div className="flex-1 min-w-0 flex flex-col justify-center">
                          <div className="flex items-center gap-1.5 mb-1 flex-wrap">
                            <span className="text-[8px] sm:text-[9px] font-bold text-primary-600 bg-primary-50 px-1.5 py-0.5 rounded tracking-wider">
                              {product.sku}
                            </span>
                            {product.merk && product.merk !== '-' && (
                              <span className="text-[8px] sm:text-[9px] font-semibold text-gray-500 bg-gray-100 px-1.5 py-0.5 rounded border border-gray-200">
                                {product.merk}
                              </span>
                            )}
                          </div>
                          <h3
                            onClick={() => setSelectedProductDetail(product)}
                            className="font-bold text-slate-800 text-xs sm:text-sm leading-tight mb-1.5 cursor-pointer hover:text-primary-600 hover:underline transition-colors break-words"
                            title="Klik untuk lihat rincian & foto produk"
                          >
                            {product.nama}
                          </h3>
                          <div className="flex items-center gap-1.5 flex-wrap">
                            {renderStockInfo(product, false)}
                            {grosirThreshold && (
                              <span className="inline-flex items-center gap-0.5 text-[8px] sm:text-[9px] font-bold bg-emerald-50 text-emerald-700 border border-emerald-200 px-1.5 py-0.5 rounded">
                                <Sparkles className="w-2.5 h-2.5" />
                                Min. {grosirThreshold.minQty} {product.unit || grosirThreshold.targetUnit} → Grosir
                              </span>
                            )}
                            {product.infoUnit && product.infoUnit.trim() !== '-' && (
                              <span className="inline-flex items-center text-[8px] sm:text-[9px] font-bold bg-amber-50 text-amber-900 border border-amber-200/80 px-1.5 py-0.5 rounded">
                                {product.infoUnit}
                              </span>
                            )}
                          </div>
                        </div>

                        <div className="w-32 sm:w-44 flex flex-col justify-center shrink-0">
                          {renderPriceControl()}
                          <div>
                            {isInCart && cartItem ? (
                              <div className="flex items-center justify-between bg-primary-50 border border-primary-200 rounded-lg p-0.5">
                                <button
                                  type="button"
                                  onClick={() => updateCartQty(product.id, -1)}
                                  className={`active-tap w-7 sm:w-8 h-7 sm:h-8 flex items-center justify-center bg-white rounded-md shadow-xs border cursor-pointer shrink-0 ${
                                    cartItem.qty === 1
                                      ? 'text-red-500 hover:bg-red-50 border-red-100'
                                      : 'text-primary-600 hover:bg-primary-50 border-primary-100'
                                  }`}
                                  title={cartItem.qty === 1 ? 'Hapus' : 'Kurang'}
                                >
                                  {cartItem.qty === 1 ? <Trash2 className="w-3.5 h-3.5" /> : <Minus className="w-3.5 h-3.5" />}
                                </button>
                                <div className="flex-1 flex items-center justify-center px-1">
                                  <input
                                    type="number"
                                    inputMode="numeric"
                                    pattern="[0-9]*"
                                    value={cartItem.qty}
                                    onFocus={(e) => {
                                      e.target.select();
                                      setTimeout(() => e.target.scrollIntoView({ behavior: 'smooth', block: 'center' }), 300);
                                    }}
                                    onChange={(e) => updateCartQtyManual(product.id, parseInt(e.target.value) || 0)}
                                    className="text-xs sm:text-sm font-black w-10 sm:w-12 text-center bg-white border border-primary-200 py-0.5 outline-none text-primary-900 focus:ring-2 focus:ring-primary-400 rounded-md transition-all shadow-2xs"
                                    min="0"
                                  />
                                </div>
                                <button
                                  type="button"
                                  onClick={() => updateCartQty(product.id, 1)}
                                  className="active-tap w-7 sm:w-8 h-7 sm:h-8 flex items-center justify-center bg-white rounded-md text-primary-600 hover:bg-primary-50 shadow-xs border border-primary-100 cursor-pointer shrink-0"
                                  title="Tambah"
                                >
                                  <Plus className="w-3.5 h-3.5" />
                                </button>
                              </div>
                            ) : (
                              <button
                                type="button"
                                onClick={() => handleAddButtonClick(product.id)}
                                className="active-tap w-full py-1.5 sm:py-2 bg-primary-400 hover:bg-primary-500 text-primary-950 font-bold rounded-lg flex items-center justify-center gap-1 transition-all shadow-xs text-[10px] sm:text-xs cursor-pointer"
                              >
                                <PlusCircle className="w-3.5 h-3.5" />
                                <span>Tambah</span>
                              </button>
                            )}
                          </div>
                        </div>
                      </div>
                    );
                  }

                  // Grid view
                  return (
                    <div
                      key={product.id}
                      className="border border-gray-100 bg-white p-2 sm:p-3 pb-3 sm:pb-4 rounded-xl flex flex-col hover:shadow-md transition-all duration-300 group relative"
                    >
                      <div
                        className="relative w-full aspect-square bg-gray-50 flex items-center justify-center overflow-hidden rounded-lg mb-2 cursor-zoom-in group-hover:scale-[1.01] transition-transform"
                        onClick={() => setSelectedProductDetail(product)}
                        title="Klik untuk lihat rincian & foto produk"
                      >
                        <img
                          src={thumbnailUrl}
                          alt={product.nama}
                          className="w-full h-full object-contain rounded-lg"
                          loading="lazy"
                          referrerPolicy="no-referrer"
                          onError={(e) => {
                            (e.target as HTMLImageElement).src =
                              'https://placehold.co/300x300/f8fafc/94a3b8?text=Gambar+belum+tersedia';
                          }}
                        />
                        <span className="absolute bottom-1 left-1 bg-primary-600/90 text-white text-[8px] sm:text-[9px] font-bold px-1 py-0.5 rounded shadow-xs backdrop-blur-[2px]">
                          {product.sku}
                        </span>
                        {product.merk && product.merk !== '-' && (
                          <span className="absolute top-1 left-1 bg-slate-800/80 text-white text-[8px] font-medium px-1 py-0.5 rounded shadow-xs">
                            {product.merk}
                          </span>
                        )}
                        <div className="absolute top-1 right-1 bg-white/90 p-1 rounded-full shadow-xs opacity-0 group-hover:opacity-100 transition-opacity text-slate-600">
                          <ImageIcon className="w-3 h-3 sm:w-3.5 sm:h-3.5" />
                        </div>
                      </div>

                      <div className="flex-1 flex flex-col justify-start">
                        <h3
                          onClick={() => setSelectedProductDetail(product)}
                          className="font-bold text-slate-800 text-[10px] sm:text-xs leading-tight mb-1 cursor-pointer hover:text-primary-600 line-clamp-2 min-h-[1.8rem] sm:min-h-[2.2rem] hover:underline transition-colors"
                        >
                          {product.nama}
                        </h3>
                        <div className="flex items-start justify-between gap-1.5 mb-2">
                          <div className="flex flex-col gap-1 min-w-0">
                            {renderStockInfo(product, true)}
                            {grosirThreshold && (
                              <span className="inline-flex items-center gap-0.5 text-[8px] font-bold bg-emerald-50 text-emerald-700 border border-emerald-200 px-1.5 py-0.5 rounded w-fit">
                                <Sparkles className="w-2.5 h-2.5 shrink-0" />
                                Min. {grosirThreshold.minQty} → Grosir
                              </span>
                            )}
                          </div>
                          {product.infoUnit && product.infoUnit.trim() !== '-' && (
                            <div
                              className="bg-amber-50 border border-amber-200/80 text-amber-900 rounded-md px-1.5 py-1 text-[8px] sm:text-[9px] font-bold leading-tight text-right max-w-[54%] break-words shrink-0"
                              title={product.infoUnit}
                            >
                              {product.infoUnit}
                            </div>
                          )}
                        </div>
                      </div>

                      <div className="w-full mt-auto flex flex-col justify-end">
                        {renderPriceControl()}
                        <div>
                          {isInCart && cartItem ? (
                            <div className="flex items-center justify-between bg-primary-50 border border-primary-200 rounded-lg p-0.5 mt-0.5">
                              <button
                                type="button"
                                onClick={() => updateCartQty(product.id, -1)}
                                className={`active-tap w-7 sm:w-8 h-7 sm:h-8 flex items-center justify-center bg-white rounded-md shadow-xs border cursor-pointer shrink-0 ${
                                  cartItem.qty === 1
                                    ? 'text-red-500 hover:bg-red-50 border-red-100'
                                    : 'text-primary-600 hover:bg-primary-50 border-primary-100'
                                }`}
                              >
                                {cartItem.qty === 1 ? <Trash2 className="w-3.5 h-3.5" /> : <Minus className="w-3.5 h-3.5" />}
                              </button>
                              <div className="flex-1 flex flex-col items-center justify-center px-1">
                                <span className="text-[7px] font-bold text-primary-600 uppercase tracking-wider mb-[-2px]">
                                  Qty
                                </span>
                                <input
                                  type="number"
                                  inputMode="numeric"
                                  pattern="[0-9]*"
                                  value={cartItem.qty}
                                  onFocus={(e) => {
                                    e.target.select();
                                    setTimeout(() => e.target.scrollIntoView({ behavior: 'smooth', block: 'center' }), 300);
                                  }}
                                  onChange={(e) => updateCartQtyManual(product.id, parseInt(e.target.value) || 0)}
                                  className="text-xs sm:text-sm font-black w-10 sm:w-12 text-center bg-white border border-primary-200 py-0.5 outline-none text-primary-900 focus:ring-2 focus:ring-primary-400 rounded-md transition-all shadow-2xs"
                                  min="0"
                                />
                              </div>
                              <button
                                type="button"
                                onClick={() => updateCartQty(product.id, 1)}
                                className="active-tap w-7 sm:w-8 h-7 sm:h-8 flex items-center justify-center bg-white rounded-md text-primary-600 hover:bg-primary-50 shadow-xs border border-primary-100 cursor-pointer shrink-0"
                              >
                                <Plus className="w-3.5 h-3.5" />
                              </button>
                            </div>
                          ) : (
                            <button
                              type="button"
                              onClick={() => handleAddButtonClick(product.id)}
                              className="active-tap w-full py-1.5 sm:py-2 bg-primary-400 hover:bg-primary-500 text-primary-950 font-bold rounded-lg flex items-center justify-center gap-1 transition-all shadow-xs text-[10px] sm:text-xs mt-0.5 cursor-pointer"
                            >
                              <PlusCircle className="w-3.5 h-3.5" />
                              <span>Tambah</span>
                            </button>
                          )}
                        </div>
                      </div>
                    </div>
                  );
                })
              )}
            </div>

            {/* Pagination */}
            {filteredProducts.length > 0 && (
              <div className="mt-8 border-t border-gray-100 pt-5 flex flex-col sm:flex-row justify-between items-center gap-4">
                <div className="flex items-center gap-3">
                  <span className="text-sm font-medium text-gray-500">Tampilkan:</span>
                  <select
                    value={itemsPerPage}
                    onChange={(e) => {
                      setItemsPerPage(Number(e.target.value));
                      setCurrentPage(1);
                    }}
                    className="border border-gray-200 rounded-lg py-2 px-3 text-sm focus:ring-2 focus:ring-primary-500/20 focus:border-primary-500 outline-none bg-white font-medium shadow-sm"
                  >
                    <option value="12">12 / Hal</option>
                    <option value="24">24 / Hal</option>
                    <option value="60">60 / Hal</option>
                    <option value="120">120 / Hal</option>
                  </select>
                </div>

                <div className="flex items-center gap-2 bg-gray-50 p-1.5 rounded-xl border border-gray-100">
                  <button
                    onClick={() => {
                      if (currentPage > 1) {
                        setCurrentPage(currentPage - 1);
                        window.scrollTo({ top: 0, behavior: 'smooth' });
                      }
                    }}
                    disabled={currentPage === 1}
                    className="p-2 rounded-lg text-gray-600 disabled:opacity-30 hover:bg-white hover:shadow-sm transition-all active-tap cursor-pointer"
                  >
                    <ChevronLeft className="w-5 h-5" />
                  </button>
                  <span className="text-sm font-bold text-gray-700 px-3">
                    {currentPage} / {totalPages}
                  </span>
                  <button
                    onClick={() => {
                      if (currentPage < totalPages) {
                        setCurrentPage(currentPage + 1);
                        window.scrollTo({ top: 0, behavior: 'smooth' });
                      }
                    }}
                    disabled={currentPage === totalPages}
                    className="p-2 rounded-lg text-gray-600 disabled:opacity-30 hover:bg-white hover:shadow-sm transition-all active-tap cursor-pointer"
                  >
                    <ChevronRight className="w-5 h-5" />
                  </button>
                </div>
              </div>
            )}
          </div>
        </div>

        {/* Right Column: Order Cart */}
        <div
          className={`fixed inset-0 z-[110] lg:z-auto bg-gray-900/60 p-0 sm:p-4 flex items-end sm:items-center justify-center lg:static lg:bg-transparent lg:p-0 lg:col-span-5 xl:col-span-4 lg:block transition-all duration-300 ${
            mobileCartOpen ? 'opacity-100 pointer-events-auto' : 'opacity-0 pointer-events-none lg:opacity-100 lg:pointer-events-auto'
          }`}
          onClick={(e) => {
            if (e.target === e.currentTarget) setMobileCartOpen(false);
          }}
        >
          <div
            className={`bg-white rounded-t-3xl rounded-b-none sm:rounded-3xl shadow-2xl w-full max-w-md max-h-[88vh] sm:max-h-[90vh] flex flex-col transform transition-all duration-300 ease-out lg:rounded-2xl lg:shadow-sm lg:sticky lg:top-24 lg:max-w-none lg:max-h-[calc(100vh-6.5rem)] lg:scale-100 lg:transform-none ${
              mobileCartOpen ? 'translate-y-0 opacity-100 scale-100' : 'translate-y-10 sm:translate-y-0 opacity-0 sm:opacity-100 scale-95 lg:scale-100'
            }`}
          >
            <div className="flex justify-center pt-3 pb-1 lg:hidden bg-gray-50/50 rounded-t-3xl shrink-0">
              <div className="w-12 h-1.5 bg-gray-300/80 rounded-full" />
            </div>

            <div className="p-4 lg:p-5 border-b border-gray-100 flex justify-between items-center gap-2 bg-gray-50/50 rounded-t-none lg:rounded-t-2xl shrink-0">
              <h2 className="text-base xs:text-lg font-bold flex items-center gap-1.5 text-gray-800 min-w-0">
                <div className="bg-primary-100 text-primary-600 p-1.5 rounded-lg shrink-0">
                  <ShoppingCart className="w-4 h-4 xs:w-5 h-5" />
                </div>
                <span className="truncate">Rincian Pesanan</span>
              </h2>
              <div className="flex items-center gap-2 shrink-0">
                <button
                  onClick={handleNewOrder}
                  className="flex items-center gap-1 font-bold text-xs bg-white hover:bg-red-50 text-gray-700 hover:text-red-600 px-2.5 py-1.5 rounded-xl border border-gray-200 hover:border-red-200 shadow-xs transition-colors active-tap cursor-pointer"
                >
                  <RotateCcw className="w-3.5 h-3.5 text-primary-600" />
                  <span>New Order</span>
                </button>
                {cartQty > 0 && (
                  <span className="bg-primary-400 text-primary-900 text-xs font-bold px-2 py-1 rounded-md whitespace-nowrap">
                    {cartQty} Barang
                  </span>
                )}
                <button
                  className="lg:hidden text-gray-400 hover:text-gray-600 w-9 h-9 flex items-center justify-center bg-white rounded-full border border-gray-200 shadow-sm active-tap cursor-pointer shrink-0"
                  onClick={() => setMobileCartOpen(false)}
                  aria-label="Tutup Keranjang"
                >
                  <X className="w-5 h-5" />
                </button>
              </div>
            </div>

            <div className="p-4 sm:p-5 overflow-y-auto flex-1 bg-white custom-scrollbar space-y-4">
              {cart.length === 0 ? (
                <div className="text-center py-16 text-gray-400 flex flex-col items-center justify-center h-full">
                  <div className="bg-gray-50 p-4 rounded-full mb-3">
                    <ShoppingCart className="w-10 h-10 text-gray-300" />
                  </div>
                  <p className="text-sm font-medium">Keranjang masih kosong</p>
                  <p className="text-xs mt-1 text-gray-400">Silakan tambah produk dulu</p>
                </div>
              ) : (
                resolvedCart.map((item) => {
                  const info = resolveItemPricing(item);
                  const price = info.price;
                  const subtotal = price * item.qty;
                  return (
                    <div
                      key={item.product.id}
                      className="bg-white p-4 rounded-2xl border border-gray-100 shadow-[0_2px_10px_-3px_rgba(0,0,0,0.05)] relative group animate-fadeIn"
                    >
                      <button
                        onClick={() => removeCartItem(item.product.id)}
                        className="absolute top-3 right-3 text-gray-300 hover:text-red-500 hover:bg-red-50 p-1.5 rounded-full transition-colors active-tap cursor-pointer"
                      >
                        <Trash2 className="w-4 h-4" />
                      </button>

                      <h4 className="font-bold text-sm text-gray-800 pr-8 leading-snug mb-2">{item.product.nama}</h4>

                      {info.autoGrosirApplied && (
                        <div className="mb-2 inline-flex items-center gap-1 text-[10px] font-bold bg-emerald-50 text-emerald-700 border border-emerald-200 px-2 py-0.5 rounded-md">
                          <Sparkles className="w-3 h-3" />
                          <span>Otomatis Harga Grosir (Info Unit)</span>
                        </div>
                      )}

                      <div className="flex flex-col sm:flex-row sm:justify-between sm:items-start gap-3 mt-1">
                        <div className="flex-1 w-full space-y-2">
                          {isBuyerMode && effectivePriceMode !== 'all' ? (
                            <div className={`w-full text-xs font-bold border rounded-lg py-2 px-2.5 ${
                              info.autoGrosirApplied
                                ? 'border-emerald-200 bg-emerald-50/70 text-emerald-900'
                                : 'border-primary-200 bg-primary-50/70 text-primary-900'
                            }`}>
                              {info.tierLabel} ({formatRupiah(price)})
                            </div>
                          ) : (
                            <>
                              <select
                                value={item.priceTier}
                                onChange={(e) =>
                                  updateCartPriceTier(
                                    item.product.id,
                                    e.target.value as 'eceran' | 'grosir' | 'partai' | 'custom'
                                  )
                                }
                                className="w-full text-xs font-semibold border border-gray-200 rounded-lg py-2 px-2.5 bg-gray-50 text-gray-700 focus:outline-none focus:ring-2 focus:ring-primary-400 focus:bg-white transition-colors cursor-pointer appearance-none bg-[url('data:image/svg+xml;charset=US-ASCII,%3Csvg%20xmlns%3D%22http%3A%2F%2Fwww.w3.org%2F2000%2Fsvg%22%20width%3D%22292.4%22%20height%3D%22292.4%22%3E%3Cpath%20fill%3D%22%236b7280%22%20d%3D%22M287%2069.4a17.6%2017.6%200%200%200-13-5.4H18.4c-5%200-9.3%201.8-12.9%205.4A17.6%2017.6%200%200%200%200%2082.2c0%205%201.8%209.3%205.4%2012.9l128%20127.9c3.6%203.6%207.8%205.4%2012.8%205.4s9.2-1.8%2012.8-5.4L287%2095c3.5-3.5%205.4-7.8%205.4-12.8%200-5-1.9-9.2-5.5-12.8z%22%2F%3E%3C%2Fsvg%3E')] bg-[length:10px_10px] bg-no-repeat bg-[position:right_10px_center]"
                              >
                                <option value="eceran">Harga Eceran ({formatRupiah(item.product.harga.eceran)})</option>
                                <option value="grosir">Harga Grosir ({formatRupiah(item.product.harga.grosir)})</option>
                                <option value="partai">Harga Partai ({formatRupiah(item.product.harga.partai)})</option>
                                {!isBuyerMode && <option value="custom">Harga Custom</option>}
                              </select>

                              {!isBuyerMode && item.priceTier === 'custom' && (
                                <div className="flex items-center bg-white border border-gray-300 rounded-lg overflow-hidden focus-within:ring-2 focus-within:ring-primary-400 focus-within:border-primary-400 shadow-sm mt-1">
                                  <span className="bg-gray-100 text-gray-500 px-3 py-1.5 text-xs font-bold border-r border-gray-300">
                                    Rp
                                  </span>
                                  <input
                                    type="number"
                                    inputMode="numeric"
                                    pattern="[0-9]*"
                                    value={item.customPrice || ''}
                                    onFocus={(e) => e.target.select()}
                                    onChange={(e) => updateCartCustomPrice(item.product.id, parseInt(e.target.value) || 0)}
                                    className="w-full px-2 py-1.5 text-sm font-bold text-gray-800 outline-none"
                                    placeholder="0"
                                  />
                                </div>
                              )}
                            </>
                          )}

                          <div className="text-sm font-black text-primary-600 pt-1 block sm:hidden">
                            Subtotal: {formatRupiah(subtotal)}
                          </div>
                        </div>

                        <div className="flex items-center justify-between sm:justify-end gap-3 w-full sm:w-auto mt-2 sm:mt-0">
                          <div className="text-sm font-black text-primary-600 pt-1 hidden sm:block mr-2">
                            {formatRupiah(subtotal)}
                          </div>
                          <div className="flex items-center bg-gray-100 rounded-xl p-1 border border-gray-200 shadow-inner">
                            <button
                              onClick={() => updateCartQty(item.product.id, -1)}
                              className="active-tap w-8 h-8 flex items-center justify-center bg-white rounded-lg text-gray-600 hover:text-gray-900 shadow-sm border border-gray-200/50 cursor-pointer"
                              title="Kurangi"
                            >
                              <Minus className="w-4 h-4" />
                            </button>
                            <input
                              type="number"
                              inputMode="numeric"
                              pattern="[0-9]*"
                              value={item.qty}
                              onFocus={(e) => e.target.select()}
                              onChange={(e) => updateCartQtyManual(item.product.id, parseInt(e.target.value) || 0)}
                              className="text-sm font-bold w-12 text-center bg-white border border-gray-200 focus:ring-2 focus:ring-primary-400 rounded-md py-1 transition-all mx-1 shadow-2xs"
                              min="0"
                            />
                            <button
                              onClick={() => updateCartQty(item.product.id, 1)}
                              className="active-tap w-8 h-8 flex items-center justify-center bg-white rounded-lg text-gray-600 hover:text-gray-900 shadow-sm border border-gray-200/50 cursor-pointer"
                              title="Tambah"
                            >
                              <Plus className="w-4 h-4" />
                            </button>
                          </div>
                        </div>
                      </div>

                      {(() => {
                        const bulkOpts = parseUnitOptionsFromInfoUnit(item.product.infoUnit, item.product.unit).filter(
                          (o) => o.isBulk
                        );
                        if (bulkOpts.length === 0) return null;
                        return (
                          <div className="mt-2.5 flex items-center gap-1.5 flex-wrap">
                            <span className="text-[10px] font-semibold text-slate-400 mr-0.5">Tambah cepat:</span>
                            {bulkOpts.map((opt) => (
                              <button
                                key={opt.unitName}
                                type="button"
                                onClick={() => {
                                  updateCartQty(item.product.id, opt.qty);
                                  showToast(
                                    `+${opt.label} (+${opt.qty.toLocaleString('id-ID')} ${item.product.unit || ''})`,
                                    'success'
                                  );
                                }}
                                className="active-tap inline-flex items-center gap-1 px-2 py-1 rounded-lg bg-amber-50 hover:bg-amber-100 border border-amber-200 text-amber-900 font-bold text-[10px] cursor-pointer transition-colors"
                              >
                                <Plus className="w-3 h-3" />
                                <span>
                                  {opt.label} ({opt.qty.toLocaleString('id-ID')})
                                </span>
                              </button>
                            ))}
                          </div>
                        );
                      })()}

                      <div className="mt-3 bg-primary-50/50 border border-primary-100 rounded-lg p-2 flex items-center gap-2 focus-within:ring-2 focus-within:ring-primary-400 focus-within:border-primary-400 transition-all">
                        <PenLine className="w-4 h-4 text-primary-500" />
                        <input
                          type="text"
                          value={item.note}
                          onChange={(e) => updateCartItemNote(item.product.id, e.target.value)}
                          className="w-full bg-transparent text-xs text-gray-700 outline-none placeholder-gray-400"
                          placeholder="Catatan khusus item ini (opsional)..."
                        />
                      </div>
                    </div>
                  );
                })
              )}
            </div>

            <div className="p-5 pb-8 sm:pb-5 border-t border-gray-100 bg-gray-50/80 rounded-b-none sm:rounded-b-3xl lg:rounded-b-2xl shrink-0">
              <div className="flex flex-col gap-1 mb-4">
                <span className="text-sm font-semibold text-gray-500">Total Pembayaran</span>
                <span className="text-2xl font-black text-gray-800 tracking-tight">{formatRupiah(cartTotal)}</span>
              </div>

              <div className="mb-5">
                <label className="block text-xs font-bold text-gray-500 uppercase tracking-wider mb-2">
                  Catatan Umum Pesanan <span className="font-normal normal-case">(Opsional)</span>
                </label>
                <div className="relative group">
                  <span className="absolute inset-y-0 left-0 pl-3.5 flex items-center text-gray-400 group-focus-within:text-primary-500 transition-colors">
                    <StickyNote className="w-4 h-4" />
                  </span>
                  <input
                    type="text"
                    value={customerNote}
                    onChange={(e) => setCustomerNote(e.target.value)}
                    className="w-full pl-10 pr-4 py-2.5 border border-gray-200 rounded-xl focus:ring-2 focus:ring-primary-500/20 focus:border-primary-500 outline-none transition-all text-sm font-medium bg-white"
                    placeholder="Contoh: Kirim sebelum jam 4 sore"
                  />
                </div>
              </div>

              <div className="flex gap-2">
                <button
                  disabled={cart.length === 0 && !customerName && !customerPhone && !customerNote}
                  onClick={handleNewOrder}
                  className={`active-tap px-3 py-3.5 rounded-xl font-bold text-xs flex justify-center items-center gap-1.5 transition-all border ${
                    cart.length === 0 && !customerName && !customerPhone && !customerNote
                      ? 'bg-gray-100 text-gray-400 cursor-not-allowed border-gray-200'
                      : 'bg-white hover:bg-red-50 text-gray-700 hover:text-red-600 border-gray-200 hover:border-red-200 cursor-pointer shadow-xs'
                  }`}
                >
                  <RotateCcw className="w-3.5 h-3.5" />
                  <span className="hidden sm:inline">New Order</span>
                </button>
                <button
                  disabled={cart.length === 0}
                  onClick={() => saveToHistory(true)}
                  className={`active-tap flex-1 py-3.5 rounded-xl font-bold text-sm flex justify-center items-center gap-1.5 transition-all border ${
                    cart.length === 0
                      ? 'bg-gray-100 text-gray-400 cursor-not-allowed border-gray-200'
                      : 'bg-primary-50 hover:bg-primary-100 text-primary-700 border-primary-200 cursor-pointer shadow-sm'
                  }`}
                >
                  <Save className="w-4 h-4" />
                  <span className="hidden sm:inline">Draft</span>
                </button>
                <button
                  disabled={cart.length === 0}
                  onClick={() => {
                    if (!customerName.trim()) {
                      showToast('Mohon isi Nama Customer terlebih dahulu!', 'error');
                      return;
                    }
                    setCheckoutOpen(true);
                  }}
                  className={`active-tap flex-[2] py-3.5 rounded-xl font-bold text-base sm:text-lg flex justify-center items-center gap-2 transition-all ${
                    cart.length === 0
                      ? 'bg-gray-200 text-gray-400 cursor-not-allowed border-none'
                      : 'bg-primary-400 hover:bg-primary-500 text-primary-900 shadow-lg shadow-primary-400/30 cursor-pointer'
                  }`}
                >
                  Checkout
                </button>
              </div>
            </div>
          </div>
        </div>
      </main>
      )}

      {/* Sticky Mobile Cart Bar */}
      {cartQty > 0 && (isBuyerMode || sellerTab === 'shop') && (
        <div className="fixed bottom-0 left-0 right-0 bg-white/95 backdrop-blur-md border-t border-gray-200 shadow-[0_-8px_20px_rgba(0,0,0,0.08)] px-3.5 py-2.5 sm:p-3.5 lg:hidden z-30 animate-fadeIn">
          <div className="flex justify-between items-center gap-3">
            <div className="flex flex-col min-w-0">
              <span className="text-[10px] sm:text-xs font-semibold text-gray-500 uppercase tracking-wide">
                Total Belanja
              </span>
              <span className="text-base sm:text-lg font-black text-gray-800 truncate">{formatRupiah(cartTotal)}</span>
            </div>
            <button
              onClick={() => setMobileCartOpen(true)}
              className="active-tap bg-primary-400 hover:bg-primary-500 text-primary-900 px-4 sm:px-6 py-2 sm:py-2.5 rounded-xl font-bold shadow-xs flex items-center gap-2 cursor-pointer text-xs sm:text-sm shrink-0"
            >
              <ShoppingBag className="w-4 h-4 sm:w-5 sm:h-5" />
              <span>Lihat Keranjang</span>
              <span className="bg-white text-primary-900 rounded-md px-1.5 py-0.5 text-[11px] sm:text-xs font-extrabold shadow-2xs">
                {cartQty}
              </span>
            </button>
          </div>
        </div>
      )}

      {/* Modals */}
      <BarcodeScanner
        isOpen={scannerOpen}
        onClose={() => setScannerOpen(false)}
        onScanSuccess={(text) => {
          setSearchTerm(text);
          setCurrentPage(1);
          showToast('Barcode berhasil dipindai!', 'success');
        }}
      />

      <CheckoutModal
        isOpen={checkoutOpen}
        onClose={() => setCheckoutOpen(false)}
        customerName={customerName}
        customerPhone={customerPhone}
        customerNote={customerNote}
        cart={resolvedCart}
        total={cartTotal}
        getItemPrice={getItemPrice}
        getItemTierLabel={getItemTierLabel}
        isExcelLocked={isBuyerMode}
        onDownloadExcel={handleDownloadExcel}
        onCopyAndSave={handleCopyAndSave}
      />

      <HistoryModal
        isOpen={historyOpen}
        onClose={() => setHistoryOpen(false)}
        history={history}
        onLoadHistoryItem={loadHistoryItem}
        onDeleteHistoryItem={deleteHistoryItem}
      />

      <ProductDetailModal
        product={selectedProductDetail}
        onClose={() => setSelectedProductDetail(null)}
        onAddToCart={(id) => handleAddButtonClick(id, true)}
        priceMode={effectivePriceMode}
        customPrice={
          selectedProductDetail && isBuyerMode && effectivePriceMode === 'custom'
            ? getBuyerCustomPrice(selectedProductDetail)
            : undefined
        }
        priceMarkup={effectivePriceMarkup}
        autoGrosirEnabled={
          effectiveAutoGrosir &&
          (selectedProductDetail
            ? isBuyerMode && effectivePriceMode !== 'all'
              ? effectivePriceMode === 'eceran'
              : (cart.find((i) => i.product.id === selectedProductDetail.id)?.priceTier ||
                  catalogTiers[selectedProductDetail.id] ||
                  globalPriceTier) === 'eceran'
            : false)
        }
        showStock={effectiveShowStock}
      />

      <AddUnitModal
        product={unitModalProduct}
        options={unitModalOptions}
        baseUnitPrice={unitModalPricing.baseUnitPrice}
        grosirUnitPrice={unitModalProduct ? applyBuyerMarkup(unitModalProduct.harga.grosir) : undefined}
        baseTierLabel={unitModalPricing.baseTierLabel}
        autoGrosirEnabled={effectiveAutoGrosir}
        canUpgradeToGrosir={unitModalPricing.canUpgradeToGrosir}
        existingCartQty={unitModalPricing.existingCartQty}
        onClose={() => setUnitModalProduct(null)}
        onSelect={(productId, qtyToAdd, label) => {
          const added = addToCart(productId, qtyToAdd);
          if (added) {
            const p = visibleBaseProducts.find((item) => item.id === productId);
            const willNotifyAuto =
              p &&
              effectiveAutoGrosir &&
              p.harga.grosir > 0 &&
              unitModalPricing.canUpgradeToGrosir &&
              (() => {
                const th = parseGrosirThresholdFromInfoUnit(p.infoUnit, p.unit);
                return Boolean(
                  th &&
                    unitModalPricing.existingCartQty < th.minQty &&
                    unitModalPricing.existingCartQty + qtyToAdd >= th.minQty
                );
              })();
            if (!willNotifyAuto) {
              showToast(
                `Ditambahkan ${label} (+${qtyToAdd.toLocaleString('id-ID')} ${p?.unit || ''}) ke keranjang!`,
                'success'
              );
            }
          }
        }}
      />

      {/* Seller-Only Access & Link Manager Modal */}
      {!buyerIdFromUrl && (
        <SellerAccessModal
          isOpen={sellerAccessOpen}
          onClose={() => setSellerAccessOpen(false)}
          sellerUser={sellerUser}
          authReady={authReady}
          products={products}
          availableCategories={allCategories}
          availableBrands={allBrands}
          onPreviewCatalog={(cat) => setPreviewBuyerCatalog(cat)}
          showToast={showToast}
        />
      )}
      {/* Offline Status Pill */}
      <OfflineIndicator
        isOnline={isOnline}
        forceOfflineMode={forceOfflineMode}
        onOpenSettings={() => setOfflineModalOpen(true)}
      />

      {/* Offline Mode & Install Modal */}
      <OfflineModeModal
        isOpen={offlineModalOpen}
        onClose={() => setOfflineModalOpen(false)}
        isOnline={isOnline}
        forceOfflineMode={forceOfflineMode}
        onToggleForceOffline={handleToggleForceOffline}
        cachedProductCount={products.length}
        offlineSavedAt={offlineSavedAt}
        isSyncing={isRefreshing}
        onSyncNow={async () => {
          await fetchData(true, false);
          if (buyerIdFromUrl && navigator.onLine && !forceOfflineModeRef.current) {
            try {
              const cat = await fetchBuyerCatalogById(buyerIdFromUrl);
              if (cat && cat.active) {
                setUrlBuyerCatalog(cat);
                localStorage.setItem(`gm_offline_buyer_catalog_${buyerIdFromUrl}`, JSON.stringify(cat));
                setBuyerCatalogCacheReady(true);
              }
            } catch {
              // ignore
            }
          }
        }}
        hasBuyerCatalogCached={buyerCatalogCacheReady}
        isBuyerMode={isBuyerMode}
      />
    </div>
  );
}

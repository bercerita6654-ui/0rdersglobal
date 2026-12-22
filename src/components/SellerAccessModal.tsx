import { useState, useEffect, useMemo } from 'react';
import {
  X,
  Link2,
  Copy,
  Check,
  Plus,
  Edit3,
  Trash2,
  Eye,
  EyeOff,
  Search,
  LogIn,
  LogOut,
  ShieldCheck,
  Layers,
  Tag,
  Package,
  AlertCircle,
  MessageCircle,
  ArrowLeft,
  Save,
  ChevronLeft,
  ChevronRight,
  ToggleLeft,
  ToggleRight,
  Lock,
  Sparkles,
  FileSpreadsheet,
  Percent,
} from 'lucide-react';
import {
  Product,
  BuyerCatalog,
  BuyerAccessMode,
  BuyerPriceMode,
} from '../types';
import {
  listSellerCatalogs,
  saveBuyerCatalog,
  toggleBuyerCatalogActive,
  deleteBuyerCatalog,
  computeAllowedCount,
  buildSellerUrl,
  buildBuyerUrl,
} from '../services/buyerCatalogService';
import {
  User,
  signInSeller,
  signOutSeller,
} from '../firebase';
import { formatRupiah } from '../utils/helpers';

interface SellerAccessModalProps {
  isOpen: boolean;
  onClose: () => void;
  sellerUser: User | null;
  authReady: boolean;
  products: Product[];
  availableCategories: string[];
  availableBrands: string[];
  onPreviewCatalog: (catalog: BuyerCatalog) => void;
  showToast: (message: string, type: 'success' | 'error') => void;
}

const PICKER_PAGE_SIZE = 40;

const PRICE_MODE_LABELS: Record<BuyerPriceMode, string> = {
  all: 'Semua (Eceran/Grosir/Partai)',
  eceran: 'Hanya Eceran',
  grosir: 'Hanya Grosir',
  partai: 'Hanya Partai',
  custom: 'Custom (Atur Sendiri)',
};

const ACCESS_MODE_LABELS: Record<BuyerAccessMode, string> = {
  selected: 'Pilihan Manual',
  filter: 'Kategori & Merk',
  all: 'Semua Produk',
};

export default function SellerAccessModal({
  isOpen,
  onClose,
  sellerUser,
  authReady,
  products,
  availableCategories,
  availableBrands,
  onPreviewCatalog,
  showToast,
}: SellerAccessModalProps) {
  const [catalogs, setCatalogs] = useState<BuyerCatalog[]>([]);
  const [loadingList, setLoadingList] = useState(false);
  const [signingIn, setSigningIn] = useState(false);
  const [saving, setSaving] = useState(false);

  // 'list' shows all saved links, 'edit' creates/edits a buyer link
  const [view, setView] = useState<'list' | 'edit'>('list');
  const [editingId, setEditingId] = useState<string | undefined>(undefined);
  const [confirmDeleteId, setConfirmDeleteId] = useState<string | null>(null);
  const [copiedKey, setCopiedKey] = useState<string | null>(null);

  // Form state
  const [title, setTitle] = useState('');
  const [welcomeNote, setWelcomeNote] = useState('');
  const [accessMode, setAccessMode] = useState<BuyerAccessMode>('selected');
  const [selectedProductIds, setSelectedProductIds] = useState<Set<string>>(new Set());
  const [selectedCategories, setSelectedCategories] = useState<Set<string>>(new Set());
  const [selectedBrands, setSelectedBrands] = useState<Set<string>>(new Set());
  const [priceMode, setPriceMode] = useState<BuyerPriceMode>('all');
  const [customPrices, setCustomPrices] = useState<Record<string, number>>({});
  const [priceMarkup, setPriceMarkup] = useState<string>('0');
  const [autoGrosirByInfoUnit, setAutoGrosirByInfoUnit] = useState(true);
  const [excelPassword, setExcelPassword] = useState('0000');
  const [showStock, setShowStock] = useState(false);
  const [active, setActive] = useState(true);

  // Bulk custom price helpers
  const [bulkBaseTier, setBulkBaseTier] = useState<'eceran' | 'grosir' | 'partai'>('eceran');
  const [bulkPercent, setBulkPercent] = useState('0');
  const [customPriceSearch, setCustomPriceSearch] = useState('');
  const [customPricePage, setCustomPricePage] = useState(1);

  // Picker filters inside edit view
  const [pickerSearch, setPickerSearch] = useState('');
  const [pickerCat, setPickerCat] = useState('');
  const [pickerBrand, setPickerBrand] = useState('');
  const [pickerOnlySelected, setPickerOnlySelected] = useState(false);
  const [pickerPage, setPickerPage] = useState(1);

  // Filter for category/brand picker
  const [catFilterText, setCatFilterText] = useState('');
  const [brandFilterText, setBrandFilterText] = useState('');

  const sellerUrl = useMemo(() => (typeof window !== 'undefined' ? buildSellerUrl() : ''), [isOpen]);

  const loadCatalogs = async () => {
    if (!sellerUser) {
      setCatalogs([]);
      return;
    }
    setLoadingList(true);
    try {
      const items = await listSellerCatalogs(sellerUser.uid);
      items.sort((a, b) => a.title.localeCompare(b.title));
      setCatalogs(items);
    } catch (err) {
      console.error(err);
      showToast('Gagal memuat daftar link pembeli.', 'error');
    } finally {
      setLoadingList(false);
    }
  };

  useEffect(() => {
    if (isOpen && sellerUser) {
      loadCatalogs();
    }
  }, [isOpen, sellerUser?.uid]);

  useEffect(() => {
    if (!isOpen) {
      setView('list');
      setConfirmDeleteId(null);
    }
  }, [isOpen]);

  const resetForm = () => {
    setEditingId(undefined);
    setTitle('');
    setWelcomeNote('');
    setAccessMode('selected');
    setSelectedProductIds(new Set());
    setSelectedCategories(new Set());
    setSelectedBrands(new Set());
    setPriceMode('all');
    setCustomPrices({});
    setPriceMarkup('0');
    setAutoGrosirByInfoUnit(true);
    setExcelPassword('0000');
    setBulkBaseTier('eceran');
    setBulkPercent('0');
    setCustomPriceSearch('');
    setCustomPricePage(1);
    setShowStock(false);
    setActive(true);
    setPickerSearch('');
    setPickerCat('');
    setPickerBrand('');
    setPickerOnlySelected(false);
    setPickerPage(1);
    setCatFilterText('');
    setBrandFilterText('');
  };

  const openCreateForm = () => {
    resetForm();
    setView('edit');
  };

  const openEditForm = (cat: BuyerCatalog) => {
    setEditingId(cat.id);
    setTitle(cat.title);
    setWelcomeNote(cat.welcomeNote || '');
    setAccessMode(cat.accessMode);
    setSelectedProductIds(new Set(cat.allowedProductIds || []));
    setSelectedCategories(new Set(cat.allowedCategories || []));
    setSelectedBrands(new Set(cat.allowedBrands || []));
    setPriceMode(cat.priceMode);
    setCustomPrices({ ...(cat.customPrices || {}) });
    setPriceMarkup(String(cat.priceMarkup || 0));
    setAutoGrosirByInfoUnit(Boolean(cat.autoGrosirByInfoUnit));
    setExcelPassword(cat.excelPassword || '0000');
    setBulkBaseTier('eceran');
    setBulkPercent('0');
    setCustomPriceSearch('');
    setCustomPricePage(1);
    setShowStock(cat.showStock);
    setActive(cat.active);
    setPickerSearch('');
    setPickerCat('');
    setPickerBrand('');
    setPickerOnlySelected(false);
    setPickerPage(1);
    setCatFilterText('');
    setBrandFilterText('');
    setView('edit');
  };

  const handleSignIn = async () => {
    setSigningIn(true);
    try {
      await signInSeller();
      showToast('Berhasil masuk sebagai penjual.', 'success');
    } catch (err) {
      console.error(err);
      showToast('Gagal masuk dengan akun Google.', 'error');
    } finally {
      setSigningIn(false);
    }
  };

  const handleSignOut = async () => {
    try {
      await signOutSeller();
      setCatalogs([]);
      setView('list');
      showToast('Berhasil keluar dari akun penjual.', 'success');
    } catch (err) {
      console.error(err);
    }
  };

  const copyToClipboard = async (text: string, key: string, label: string) => {
    try {
      if (navigator.clipboard && navigator.clipboard.writeText) {
        await navigator.clipboard.writeText(text);
      } else {
        const ta = document.createElement('textarea');
        ta.value = text;
        ta.style.position = 'fixed';
        ta.style.left = '-9999px';
        document.body.appendChild(ta);
        ta.select();
        document.execCommand('copy');
        document.body.removeChild(ta);
      }
      setCopiedKey(key);
      showToast(`${label} berhasil disalin!`, 'success');
      setTimeout(() => setCopiedKey((prev) => (prev === key ? null : prev)), 2000);
    } catch (err) {
      showToast('Gagal menyalin link.', 'error');
    }
  };

  const shareBuyerLinkWhatsApp = (cat: BuyerCatalog) => {
    const url = buildBuyerUrl(cat.id);
    const msg = `Halo! Berikut katalog produk Global Mart untuk *${cat.title}*:\n${url}\n\nSilakan pilih produk dan kirim pesanan Anda.`;
    const waUrl = `https://api.whatsapp.com/send?text=${encodeURIComponent(msg)}`;
    const a = document.createElement('a');
    a.href = waUrl;
    a.target = '_blank';
    a.rel = 'noopener noreferrer';
    document.body.appendChild(a);
    a.click();
    document.body.removeChild(a);
  };

  const filteredPickerProducts = useMemo(() => {
    const words = pickerSearch.toLowerCase().trim().split(/\s+/).filter(Boolean);
    return products.filter((p) => {
      if (pickerOnlySelected && !selectedProductIds.has(p.id) && !selectedProductIds.has(p.sku)) {
        return false;
      }
      if (pickerCat && p.kategori !== pickerCat) return false;
      if (pickerBrand && p.merk !== pickerBrand) return false;
      if (words.length > 0) {
        const haystack = `${p.nama} ${p.sku} ${p.variasi || ''} ${p.merk}`.toLowerCase();
        if (!words.every((w) => haystack.includes(w))) return false;
      }
      return true;
    });
  }, [products, pickerSearch, pickerCat, pickerBrand, pickerOnlySelected, selectedProductIds]);

  const pickerTotalPages = Math.max(1, Math.ceil(filteredPickerProducts.length / PICKER_PAGE_SIZE));
  const paginatedPickerProducts = useMemo(() => {
    const start = (pickerPage - 1) * PICKER_PAGE_SIZE;
    return filteredPickerProducts.slice(start, start + PICKER_PAGE_SIZE);
  }, [filteredPickerProducts, pickerPage]);

  const liveAllowedCount = useMemo(() => {
    return computeAllowedCount(
      products,
      accessMode,
      Array.from(selectedProductIds),
      Array.from(selectedCategories),
      Array.from(selectedBrands)
    );
  }, [products, accessMode, selectedProductIds, selectedCategories, selectedBrands]);

  const allowedProductsForCustomPrice = useMemo(() => {
    if (accessMode === 'all') return products;
    if (accessMode === 'filter') {
      if (selectedCategories.size === 0 && selectedBrands.size === 0) return [];
      return products.filter((p) => {
        const catMatch = selectedCategories.size === 0 || selectedCategories.has(p.kategori);
        const brandMatch = selectedBrands.size === 0 || selectedBrands.has(p.merk);
        return catMatch && brandMatch;
      });
    }
    return products.filter((p) => selectedProductIds.has(p.id) || selectedProductIds.has(p.sku));
  }, [products, accessMode, selectedProductIds, selectedCategories, selectedBrands]);

  const filteredCustomPriceProducts = useMemo(() => {
    const words = customPriceSearch.toLowerCase().trim().split(/\s+/).filter(Boolean);
    if (words.length === 0) return allowedProductsForCustomPrice;
    return allowedProductsForCustomPrice.filter((p) => {
      const hay = `${p.nama} ${p.sku} ${p.merk} ${p.kategori}`.toLowerCase();
      return words.every((w) => hay.includes(w));
    });
  }, [allowedProductsForCustomPrice, customPriceSearch]);

  const customPriceTotalPages = Math.max(1, Math.ceil(filteredCustomPriceProducts.length / PICKER_PAGE_SIZE));
  const paginatedCustomPriceProducts = useMemo(() => {
    const start = (customPricePage - 1) * PICKER_PAGE_SIZE;
    return filteredCustomPriceProducts.slice(start, start + PICKER_PAGE_SIZE);
  }, [filteredCustomPriceProducts, customPricePage]);

  const updateSingleCustomPrice = (productId: string, rawVal: string) => {
    setCustomPrices((prev) => {
      const next = { ...prev };
      if (rawVal.trim() === '') {
        delete next[productId];
      } else {
        const parsed = parseInt(rawVal.replace(/[^0-9]/g, ''), 10);
        if (!isNaN(parsed) && parsed >= 0) {
          next[productId] = parsed;
        }
      }
      return next;
    });
  };

  const applyBulkCustomPrice = () => {
    if (allowedProductsForCustomPrice.length === 0) {
      showToast('Belum ada produk yang dipilih untuk diatur harganya.', 'error');
      return;
    }
    const pct = parseFloat(bulkPercent.replace(',', '.'));
    const multiplier = Number.isFinite(pct) ? 1 + pct / 100 : 1;
    setCustomPrices((prev) => {
      const next = { ...prev };
      for (const p of allowedProductsForCustomPrice) {
        const basePrice = p.harga[bulkBaseTier] || p.harga.eceran || 0;
        next[p.id] = Math.max(0, Math.round(basePrice * multiplier));
      }
      return next;
    });
    const tierText = bulkBaseTier === 'eceran' ? 'Eceran' : bulkBaseTier === 'grosir' ? 'Grosir' : 'Partai';
    const pctLabel = Number.isFinite(pct) && pct !== 0 ? ` (${pct > 0 ? '+' : ''}${pct}%)` : '';
    showToast(`Harga custom diterapkan ke ${allowedProductsForCustomPrice.length} produk dari ${tierText}${pctLabel}.`, 'success');
  };

  const filteredCats = useMemo(() => {
    const q = catFilterText.toLowerCase().trim();
    return availableCategories.filter((c) => !q || c.toLowerCase().includes(q));
  }, [availableCategories, catFilterText]);

  const filteredBrands = useMemo(() => {
    const q = brandFilterText.toLowerCase().trim();
    return availableBrands.filter((b) => !q || b.toLowerCase().includes(q));
  }, [availableBrands, brandFilterText]);

  const toggleProductId = (product: Product) => {
    setSelectedProductIds((prev) => {
      const next = new Set(prev);
      if (next.has(product.id) || next.has(product.sku)) {
        next.delete(product.id);
        next.delete(product.sku);
      } else {
        if (next.size >= 5000) {
          showToast('Maksimal 5.000 produk per link pembeli.', 'error');
          return prev;
        }
        next.add(product.id);
      }
      return next;
    });
  };

  const selectAllFiltered = () => {
    setSelectedProductIds((prev) => {
      const next = new Set(prev);
      for (const p of filteredPickerProducts) {
        if (next.size >= 5000) {
          showToast('Batas maksimal 5.000 produk tercapai.', 'error');
          break;
        }
        next.add(p.id);
      }
      return next;
    });
  };

  const unselectAllFiltered = () => {
    setSelectedProductIds((prev) => {
      const next = new Set(prev);
      for (const p of filteredPickerProducts) {
        next.delete(p.id);
        next.delete(p.sku);
      }
      return next;
    });
  };

  const toggleCategory = (cat: string) => {
    setSelectedCategories((prev) => {
      const next = new Set(prev);
      if (next.has(cat)) next.delete(cat);
      else if (next.size < 200) next.add(cat);
      return next;
    });
  };

  const toggleBrand = (brand: string) => {
    setSelectedBrands((prev) => {
      const next = new Set(prev);
      if (next.has(brand)) next.delete(brand);
      else if (next.size < 200) next.add(brand);
      return next;
    });
  };

  const handleSave = async () => {
    if (!title.trim()) {
      showToast('Nama link / pembeli wajib diisi.', 'error');
      return;
    }
    if (accessMode === 'selected' && selectedProductIds.size === 0) {
      showToast('Pilih minimal 1 produk yang boleh dilihat pembeli.', 'error');
      return;
    }
    if (accessMode === 'filter' && selectedCategories.size === 0 && selectedBrands.size === 0) {
      showToast('Pilih minimal 1 kategori atau merk.', 'error');
      return;
    }

    // Only keep customPrices for allowed products when priceMode is 'custom'
    const payloadCustomPrices: Record<string, number> = {};
    if (priceMode === 'custom') {
      const allowedSet = new Set(allowedProductsForCustomPrice.map((p) => p.id));
      let count = 0;
      for (const [k, v] of Object.entries(customPrices)) {
        if (count >= 5000) break;
        const numVal = Number(v);
        if (allowedSet.has(k) && Number.isFinite(numVal) && numVal >= 0) {
          payloadCustomPrices[k] = Math.round(numVal);
          count++;
        }
      }
    }

    setSaving(true);
    try {
      const saved = await saveBuyerCatalog({
        id: editingId,
        title: title.trim(),
        welcomeNote: welcomeNote.trim(),
        accessMode,
        allowedProductIds: accessMode === 'selected' ? Array.from(selectedProductIds) : [],
        allowedCategories: accessMode === 'filter' ? Array.from(selectedCategories) : [],
        allowedBrands: accessMode === 'filter' ? Array.from(selectedBrands) : [],
        allowedCount: liveAllowedCount,
        priceMode,
        customPrices: payloadCustomPrices,
        priceMarkup: Math.max(0, Math.min(10_000_000, Math.round(Number(priceMarkup.replace(/[^0-9]/g, '')) || 0))),
        autoGrosirByInfoUnit:
          priceMode === 'eceran' || priceMode === 'all' ? autoGrosirByInfoUnit : false,
        excelPassword: excelPassword.trim() || '0000',
        showStock,
        active,
      });

      setCatalogs((prev) => {
        const exists = prev.some((c) => c.id === saved.id);
        const updated = exists
          ? prev.map((c) => (c.id === saved.id ? saved : c))
          : [...prev, saved];
        return updated.sort((a, b) => a.title.localeCompare(b.title));
      });

      showToast(editingId ? 'Link pembeli berhasil diperbarui!' : 'Link pembeli baru berhasil dibuat!', 'success');
      setView('list');
      resetForm();
    } catch (err) {
      console.error(err);
      showToast(err instanceof Error ? err.message : 'Gagal menyimpan link pembeli.', 'error');
    } finally {
      setSaving(false);
    }
  };

  const handleToggleActive = async (cat: BuyerCatalog) => {
    const nextActive = !cat.active;
    try {
      await toggleBuyerCatalogActive(cat.id, nextActive);
      setCatalogs((prev) => prev.map((c) => (c.id === cat.id ? { ...c, active: nextActive } : c)));
      showToast(nextActive ? 'Link pembeli diaktifkan.' : 'Link pembeli dinonaktifkan.', 'success');
    } catch (err) {
      console.error(err);
      showToast('Gagal mengubah status link.', 'error');
    }
  };

  const handleDelete = async (catalogId: string) => {
    try {
      await deleteBuyerCatalog(catalogId);
      setCatalogs((prev) => prev.filter((c) => c.id !== catalogId));
      setConfirmDeleteId(null);
      showToast('Link pembeli berhasil dihapus.', 'success');
    } catch (err) {
      console.error(err);
      showToast('Gagal menghapus link pembeli.', 'error');
    }
  };

  if (!isOpen) return null;

  return (
    <div
      className="fixed inset-0 z-[130] bg-slate-900/65 backdrop-blur-xs flex items-center justify-center p-2 sm:p-4 animate-fadeIn"
      onClick={(e) => {
        if (e.target === e.currentTarget) onClose();
      }}
    >
      <div className="bg-white rounded-3xl shadow-2xl border border-slate-200 w-full max-w-4xl max-h-[93vh] flex flex-col overflow-hidden">
        {/* Header */}
        <div className="px-4 sm:px-6 py-4 border-b border-slate-100 bg-slate-50/90 flex items-center justify-between gap-3 shrink-0">
          <div className="flex items-center gap-2.5 min-w-0">
            {view === 'edit' && (
              <button
                type="button"
                onClick={() => setView('list')}
                className="p-2 rounded-xl bg-white border border-slate-200 text-slate-600 hover:bg-slate-100 active-tap cursor-pointer shrink-0"
                title="Kembali ke daftar link"
              >
                <ArrowLeft className="w-4 h-4" />
              </button>
            )}
            <div className="bg-primary-100 text-primary-700 p-2 rounded-xl shrink-0">
              <Link2 className="w-5 h-5" />
            </div>
            <div className="min-w-0">
              <h2 className="font-extrabold text-slate-900 text-sm sm:text-base truncate">
                {view === 'edit'
                  ? editingId
                    ? 'Edit Akses Link Pembeli'
                    : 'Buat Link Pembeli Baru'
                  : 'Pengaturan Link Penjual & Pembeli'}
              </h2>
              <p className="text-[11px] sm:text-xs text-slate-500 font-medium truncate">
                Pisahkan link penjual dan pembeli serta atur produk apa saja yang boleh dilihat pembeli
              </p>
            </div>
          </div>

          <button
            type="button"
            onClick={onClose}
            className="p-2 rounded-full text-slate-400 hover:text-slate-700 hover:bg-slate-200/70 transition-colors cursor-pointer shrink-0"
            aria-label="Tutup"
          >
            <X className="w-5 h-5" />
          </button>
        </div>

        {/* Body */}
        <div className="flex-1 overflow-y-auto custom-scrollbar p-4 sm:p-6 space-y-5 bg-white">
          {/* Seller Link Info Banner (Always Visible in List View) */}
          {view === 'list' && (
            <div className="rounded-2xl border border-primary-200 bg-primary-50/60 p-4 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
              <div className="min-w-0 flex-1">
                <div className="flex items-center gap-1.5 text-primary-800 font-extrabold text-xs uppercase tracking-wide mb-1">
                  <ShieldCheck className="w-4 h-4 text-primary-600 shrink-0" />
                  <span>Link Penjual (Akses Penuh - Jangan Bagikan ke Pembeli)</span>
                </div>
                <p className="text-xs font-mono text-slate-700 bg-white border border-primary-200/70 rounded-lg px-2.5 py-1.5 truncate">
                  {sellerUrl}
                </p>
              </div>
              <button
                type="button"
                onClick={() => copyToClipboard(sellerUrl, 'seller', 'Link Penjual')}
                className="active-tap shrink-0 px-3.5 py-2 rounded-xl bg-white hover:bg-primary-100 border border-primary-300 text-primary-900 font-bold text-xs flex items-center justify-center gap-1.5 cursor-pointer transition-colors"
              >
                {copiedKey === 'seller' ? <Check className="w-3.5 h-3.5 text-emerald-600" /> : <Copy className="w-3.5 h-3.5" />}
                <span>{copiedKey === 'seller' ? 'Tersalin' : 'Salin Link Penjual'}</span>
              </button>
            </div>
          )}

          {/* Auth Gate for Saving / Managing Cloud Buyer Links */}
          {!authReady ? (
            <div className="py-12 text-center text-slate-500 text-sm font-medium">
              Memeriksa sesi penjual...
            </div>
          ) : !sellerUser ? (
            <div className="rounded-2xl border border-dashed border-slate-300 bg-slate-50 p-6 sm:p-8 text-center flex flex-col items-center gap-3">
              <div className="w-12 h-12 rounded-2xl bg-white border border-slate-200 shadow-xs flex items-center justify-center text-primary-600">
                <Lock className="w-6 h-6" />
              </div>
              <div>
                <h3 className="font-extrabold text-slate-800 text-base">
                  Masuk Akun Penjual
                </h3>
                <p className="text-xs text-slate-500 max-w-md mt-1 leading-relaxed">
                  Masuk dengan Google agar pengaturan akses produk dan daftar <strong>Link Pembeli</strong> tersimpan aman di cloud dan bisa langsung dibuka pembeli dari HP mana pun tanpa login.
                </p>
              </div>
              <button
                type="button"
                disabled={signingIn}
                onClick={handleSignIn}
                className="active-tap mt-1 px-5 py-2.5 rounded-xl bg-primary-400 hover:bg-primary-500 text-primary-950 font-bold text-sm flex items-center gap-2 shadow-sm cursor-pointer disabled:opacity-60"
              >
                <LogIn className="w-4 h-4" />
                <span>{signingIn ? 'Menghubungkan...' : 'Masuk dengan Google'}</span>
              </button>
            </div>
          ) : view === 'list' ? (
            <div className="space-y-4">
              {/* Seller Account Bar + Add Button */}
              <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
                <div className="flex items-center gap-2 text-xs text-slate-600">
                  <span className="font-semibold">Akun Penjual:</span>
                  <span className="font-bold text-slate-800 truncate max-w-[200px]">
                    {sellerUser.email || sellerUser.displayName}
                  </span>
                  <button
                    type="button"
                    onClick={handleSignOut}
                    className="inline-flex items-center gap-1 text-[11px] font-semibold text-slate-500 hover:text-red-600 px-2 py-0.5 rounded-md hover:bg-red-50 transition-colors cursor-pointer"
                  >
                    <LogOut className="w-3 h-3" /> Keluar
                  </button>
                </div>

                <button
                  type="button"
                  onClick={openCreateForm}
                  className="active-tap px-4 py-2.5 rounded-xl bg-primary-400 hover:bg-primary-500 text-primary-950 font-extrabold text-xs sm:text-sm flex items-center justify-center gap-1.5 shadow-sm cursor-pointer"
                >
                  <Plus className="w-4 h-4 stroke-[2.5]" />
                  <span>Buat Link Pembeli Baru</span>
                </button>
              </div>

              {/* Saved Buyer Links List */}
              {loadingList ? (
                <div className="py-12 text-center text-slate-400 text-sm font-medium">
                  Memuat daftar link pembeli...
                </div>
              ) : catalogs.length === 0 ? (
                <div className="rounded-2xl border border-dashed border-slate-300 bg-slate-50/70 p-8 text-center">
                  <Package className="w-10 h-10 text-slate-300 mx-auto mb-2.5" />
                  <p className="font-bold text-slate-700 text-sm">Belum ada Link Pembeli</p>
                  <p className="text-xs text-slate-500 mt-1 max-w-sm mx-auto">
                    Klik <strong>Buat Link Pembeli Baru</strong> untuk memilih produk mana saja yang boleh dilihat pembeli tertentu.
                  </p>
                </div>
              ) : (
                <div className="space-y-3">
                  {catalogs.map((cat) => {
                    const buyerUrl = buildBuyerUrl(cat.id);
                    const count = computeAllowedCount(
                      products,
                      cat.accessMode,
                      cat.allowedProductIds,
                      cat.allowedCategories,
                      cat.allowedBrands
                    );
                    return (
                      <div
                        key={cat.id}
                        className={`rounded-2xl border p-4 transition-all ${
                          cat.active
                            ? 'border-slate-200 bg-white shadow-2xs'
                            : 'border-slate-200 bg-slate-50/80 opacity-80'
                        }`}
                      >
                        <div className="flex flex-col sm:flex-row sm:items-start justify-between gap-3">
                          <div className="min-w-0 flex-1 space-y-1.5">
                            <div className="flex items-center gap-2 flex-wrap">
                              <h4 className="font-extrabold text-slate-900 text-sm sm:text-base">
                                {cat.title}
                              </h4>
                              <span
                                className={`text-[10px] font-bold px-2 py-0.5 rounded-full ${
                                  cat.active
                                    ? 'bg-emerald-50 text-emerald-700 border border-emerald-200'
                                    : 'bg-slate-200 text-slate-600'
                                }`}
                              >
                                {cat.active ? 'Aktif' : 'Nonaktif'}
                              </span>
                            </div>

                            <div className="flex flex-wrap items-center gap-2 text-[11px] text-slate-600 font-semibold">
                              <span className="bg-slate-100 px-2 py-0.5 rounded-md">
                                {ACCESS_MODE_LABELS[cat.accessMode]}
                              </span>
                              <span className="bg-primary-50 text-primary-800 px-2 py-0.5 rounded-md">
                                {count} produk tampil
                              </span>
                              <span className="bg-slate-100 px-2 py-0.5 rounded-md">
                                Harga: {PRICE_MODE_LABELS[cat.priceMode]}
                              </span>
                              {(cat.priceMarkup || 0) > 0 && (
                                <span className="bg-indigo-50 text-indigo-700 border border-indigo-200 px-2 py-0.5 rounded-md">
                                  Up +{formatRupiah(cat.priceMarkup)}
                                </span>
                              )}
                              <span className="bg-slate-100 px-2 py-0.5 rounded-md">
                                Stok: {cat.showStock ? 'Angka Asli' : 'Tersedia/Habis'}
                              </span>
                              {cat.autoGrosirByInfoUnit &&
                                (cat.priceMode === 'eceran' || cat.priceMode === 'all') && (
                                <span className="inline-flex items-center gap-1 bg-emerald-50 text-emerald-700 border border-emerald-200 px-2 py-0.5 rounded-md">
                                  <Sparkles className="w-3 h-3" /> Auto Grosir Info Unit
                                </span>
                              )}
                              <span className="inline-flex items-center gap-1 bg-amber-50 text-amber-800 border border-amber-200 px-2 py-0.5 rounded-md">
                                <Lock className="w-3 h-3" /> Excel Terkunci
                              </span>
                            </div>

                            <div className="flex items-center gap-2 pt-1">
                              <input
                                type="text"
                                readOnly
                                value={buyerUrl}
                                onFocus={(e) => e.target.select()}
                                className="flex-1 min-w-0 text-[11px] font-mono bg-slate-50 border border-slate-200 rounded-lg px-2.5 py-1.5 text-slate-700 outline-none"
                              />
                            </div>
                          </div>

                          {/* Status toggle */}
                          <button
                            type="button"
                            onClick={() => handleToggleActive(cat)}
                            className="shrink-0 inline-flex items-center gap-1.5 text-xs font-bold text-slate-600 hover:text-slate-900 cursor-pointer self-start"
                            title={cat.active ? 'Nonaktifkan link' : 'Aktifkan link'}
                          >
                            {cat.active ? (
                              <ToggleRight className="w-7 h-7 text-emerald-500" />
                            ) : (
                              <ToggleLeft className="w-7 h-7 text-slate-400" />
                            )}
                          </button>
                        </div>

                        {/* Actions row */}
                        <div className="flex flex-wrap items-center gap-2 mt-3 pt-3 border-t border-slate-100">
                          <button
                            type="button"
                            onClick={() => copyToClipboard(buyerUrl, cat.id, 'Link Pembeli')}
                            className="active-tap px-3 py-1.5 rounded-lg bg-primary-400 hover:bg-primary-500 text-primary-950 font-bold text-xs flex items-center gap-1.5 cursor-pointer"
                          >
                            {copiedKey === cat.id ? <Check className="w-3.5 h-3.5" /> : <Copy className="w-3.5 h-3.5" />}
                            <span>{copiedKey === cat.id ? 'Tersalin' : 'Salin Link Pembeli'}</span>
                          </button>
                          <button
                            type="button"
                            onClick={() => shareBuyerLinkWhatsApp(cat)}
                            className="active-tap px-3 py-1.5 rounded-lg bg-[#25D366] hover:bg-[#1da851] text-white font-bold text-xs flex items-center gap-1.5 cursor-pointer"
                          >
                            <MessageCircle className="w-3.5 h-3.5" />
                            <span>Kirim WA</span>
                          </button>
                          <button
                            type="button"
                            onClick={() => {
                              onPreviewCatalog(cat);
                              onClose();
                            }}
                            className="active-tap px-3 py-1.5 rounded-lg bg-white hover:bg-slate-50 border border-slate-200 text-slate-700 font-bold text-xs flex items-center gap-1.5 cursor-pointer"
                          >
                            <Eye className="w-3.5 h-3.5" />
                            <span>Pratinjau</span>
                          </button>
                          <button
                            type="button"
                            onClick={() => openEditForm(cat)}
                            className="active-tap px-3 py-1.5 rounded-lg bg-white hover:bg-slate-50 border border-slate-200 text-slate-700 font-bold text-xs flex items-center gap-1.5 cursor-pointer"
                          >
                            <Edit3 className="w-3.5 h-3.5" />
                            <span>Atur Produk</span>
                          </button>

                          {confirmDeleteId === cat.id ? (
                            <div className="flex items-center gap-1.5 ml-auto">
                              <span className="text-[11px] font-semibold text-red-600">Hapus link ini?</span>
                              <button
                                type="button"
                                onClick={() => handleDelete(cat.id)}
                                className="px-2.5 py-1 rounded-lg bg-red-600 hover:bg-red-700 text-white font-bold text-[11px] cursor-pointer"
                              >
                                Ya, Hapus
                              </button>
                              <button
                                type="button"
                                onClick={() => setConfirmDeleteId(null)}
                                className="px-2 py-1 rounded-lg bg-slate-100 text-slate-600 font-semibold text-[11px] cursor-pointer"
                              >
                                Batal
                              </button>
                            </div>
                          ) : (
                            <button
                              type="button"
                              onClick={() => setConfirmDeleteId(cat.id)}
                              className="active-tap ml-auto p-1.5 rounded-lg text-slate-400 hover:text-red-600 hover:bg-red-50 transition-colors cursor-pointer"
                              title="Hapus Link"
                            >
                              <Trash2 className="w-4 h-4" />
                            </button>
                          )}
                        </div>
                      </div>
                    );
                  })}
                </div>
              )}
            </div>
          ) : (
            /* EDIT / CREATE VIEW */
            <div className="space-y-5">
              {/* Basic Settings */}
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <div>
                  <label className="block text-xs font-bold text-slate-700 mb-1">
                    Nama Link / Pembeli <span className="text-red-500">*</span>
                  </label>
                  <input
                    type="text"
                    maxLength={100}
                    value={title}
                    onChange={(e) => setTitle(e.target.value)}
                    placeholder="Contoh: Toko Budi / Reseller ATK"
                    className="w-full px-3 py-2 text-sm font-medium border border-slate-200 rounded-xl bg-slate-50/50 focus:bg-white focus:ring-2 focus:ring-primary-400/30 focus:border-primary-500 outline-none"
                  />
                </div>
                <div>
                  <label className="block text-xs font-bold text-slate-700 mb-1">
                    Pesan Sambutan Pembeli <span className="text-slate-400 font-normal">(Opsional)</span>
                  </label>
                  <input
                    type="text"
                    maxLength={300}
                    value={welcomeNote}
                    onChange={(e) => setWelcomeNote(e.target.value)}
                    placeholder="Contoh: Harga khusus reseller, minimal order 1 dus"
                    className="w-full px-3 py-2 text-sm font-medium border border-slate-200 rounded-xl bg-slate-50/50 focus:bg-white focus:ring-2 focus:ring-primary-400/30 focus:border-primary-500 outline-none"
                  />
                </div>
              </div>

              {/* Price & Stock Visibility */}
              <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
                <div>
                  <label className="block text-xs font-bold text-slate-700 mb-1">
                    Akses Harga Pembeli
                  </label>
                  <select
                    value={priceMode}
                    onChange={(e) => setPriceMode(e.target.value as BuyerPriceMode)}
                    className="w-full px-3 py-2 text-xs font-bold border border-slate-200 rounded-xl bg-white focus:ring-2 focus:ring-primary-400/30 focus:border-primary-500 outline-none cursor-pointer"
                  >
                    <option value="all">Eceran, Grosir &amp; Partai</option>
                    <option value="eceran">Hanya Harga Eceran</option>
                    <option value="grosir">Hanya Harga Grosir</option>
                    <option value="partai">Hanya Harga Partai</option>
                    <option value="custom">Harga Custom (Atur Sendiri)</option>
                  </select>
                </div>

                <div>
                  <label className="block text-xs font-bold text-slate-700 mb-1">
                    Tampilan Stok
                  </label>
                  <button
                    type="button"
                    onClick={() => setShowStock(!showStock)}
                    className={`w-full px-3 py-2 text-xs font-bold border rounded-xl flex items-center justify-between cursor-pointer transition-colors ${
                      showStock
                        ? 'bg-emerald-50 border-emerald-200 text-emerald-800'
                        : 'bg-slate-50 border-slate-200 text-slate-700'
                    }`}
                  >
                    <span>{showStock ? 'Tampilkan Angka Stok' : 'Tersedia / Habis Saja'}</span>
                    {showStock ? <Eye className="w-4 h-4" /> : <EyeOff className="w-4 h-4" />}
                  </button>
                </div>

                <div>
                  <label className="block text-xs font-bold text-slate-700 mb-1">
                    Status Link
                  </label>
                  <button
                    type="button"
                    onClick={() => setActive(!active)}
                    className={`w-full px-3 py-2 text-xs font-bold border rounded-xl flex items-center justify-between cursor-pointer transition-colors ${
                      active
                        ? 'bg-emerald-50 border-emerald-200 text-emerald-800'
                        : 'bg-slate-100 border-slate-300 text-slate-600'
                    }`}
                  >
                    <span>{active ? 'Aktif (Bisa Dibuka)' : 'Nonaktif (Ditutup)'}</span>
                    {active ? <ToggleRight className="w-5 h-5" /> : <ToggleLeft className="w-5 h-5" />}
                  </button>
                </div>
              </div>

              {/* Up Harga (Markup Nominal Rupiah) */}
              {(() => {
                const parsedMarkup = Math.max(
                  0,
                  Math.min(10_000_000, Math.round(Number(priceMarkup.replace(/[^0-9]/g, '')) || 0))
                );
                const exampleBase = 7000;
                const exampleFinal = exampleBase + parsedMarkup;
                const presets = [0, 500, 1000, 2000, 5000, 10000];
                return (
                  <div className="rounded-2xl border border-indigo-200 bg-indigo-50/50 p-3 space-y-2">
                    <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2">
                      <div>
                        <label className="block text-xs font-extrabold text-indigo-950">
                          Up Harga Pembeli (+ Nominal Rp)
                        </label>
                        <p className="text-[11px] text-indigo-800/80">
                          Tambahan nominal otomatis ke harga jual yang muncul di link pembeli (isi 0 jika tanpa up harga).
                        </p>
                      </div>
                      <div className="flex items-center bg-white border border-indigo-200 rounded-xl overflow-hidden focus-within:ring-2 focus-within:ring-indigo-400/40 shrink-0 w-full sm:w-44">
                        <span className="bg-indigo-100 text-indigo-800 px-2.5 py-2 text-xs font-extrabold border-r border-indigo-200">
                          +Rp
                        </span>
                        <input
                          type="number"
                          inputMode="numeric"
                          min={0}
                          max={10000000}
                          value={priceMarkup}
                          onFocus={(e) => e.target.select()}
                          onChange={(e) => {
                            const cleaned = e.target.value.replace(/[^0-9]/g, '');
                            setPriceMarkup(cleaned);
                          }}
                          placeholder="0"
                          className="w-full px-2.5 py-2 text-xs font-extrabold text-slate-900 outline-none"
                        />
                      </div>
                    </div>

                    <div className="flex flex-wrap items-center justify-between gap-2">
                      <div className="flex flex-wrap gap-1.5">
                        {presets.map((val) => (
                          <button
                            key={val}
                            type="button"
                            onClick={() => setPriceMarkup(String(val))}
                            className={`px-2.5 py-1 rounded-lg text-[10px] font-bold border transition-colors cursor-pointer ${
                              parsedMarkup === val
                                ? 'bg-indigo-600 text-white border-indigo-600'
                                : 'bg-white text-indigo-700 border-indigo-200 hover:bg-indigo-100'
                            }`}
                          >
                            {val === 0 ? 'Tanpa Up (0)' : `+${val.toLocaleString('id-ID')}`}
                          </button>
                        ))}
                      </div>
                      <span className="text-[11px] font-bold text-indigo-900 bg-white border border-indigo-200/80 px-2.5 py-1 rounded-lg">
                        Contoh: {formatRupiah(exampleBase)} → <strong>{formatRupiah(exampleFinal)}</strong>
                      </span>
                    </div>
                  </div>
                );
              })()}

              {/* Auto Grosir (khusus harga Eceran) & Locked Excel Settings */}
              <div
                className={`grid grid-cols-1 ${
                  priceMode === 'eceran' || priceMode === 'all' ? 'sm:grid-cols-2' : ''
                } gap-3 bg-slate-50/80 border border-slate-200 rounded-2xl p-3`}
              >
                {(priceMode === 'eceran' || priceMode === 'all') && (
                  <div className="space-y-1">
                    <label className="flex items-center gap-1.5 text-xs font-bold text-slate-700">
                      <Sparkles className="w-3.5 h-3.5 text-emerald-600" />
                      Auto Harga Grosir sesuai Info Unit (khusus Eceran)
                    </label>
                    <button
                      type="button"
                      onClick={() => setAutoGrosirByInfoUnit(!autoGrosirByInfoUnit)}
                      className={`w-full px-3 py-2 text-xs font-bold border rounded-xl flex items-center justify-between cursor-pointer transition-colors ${
                        autoGrosirByInfoUnit
                          ? 'bg-emerald-50 border-emerald-300 text-emerald-800'
                          : 'bg-white border-slate-200 text-slate-600'
                      }`}
                    >
                      <span>{autoGrosirByInfoUnit ? 'Aktif (Otomatis)' : 'Nonaktif'}</span>
                      {autoGrosirByInfoUnit ? (
                        <ToggleRight className="w-5 h-5 text-emerald-600" />
                      ) : (
                        <ToggleLeft className="w-5 h-5 text-slate-400" />
                      )}
                    </button>
                    <p className="text-[10px] text-slate-500 leading-snug">
                      Berlaku saat harga <strong>Eceran</strong>. Contoh: Info Unit <strong>1 DUS = 36 ROLL</strong> → checkout ≥ 36 ROLL otomatis harga Grosir.
                    </p>
                  </div>
                )}

                <div className="space-y-1">
                  <label className="flex items-center gap-1.5 text-xs font-bold text-slate-700">
                    <FileSpreadsheet className="w-3.5 h-3.5 text-amber-600" />
                    Password Kunci Excel Pembeli (.xlsx)
                  </label>
                  <div className="relative">
                    <Lock className="w-3.5 h-3.5 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none" />
                    <input
                      type="text"
                      maxLength={32}
                      value={excelPassword}
                      onChange={(e) => setExcelPassword(e.target.value)}
                      placeholder="0000"
                      className="w-full pl-8 pr-3 py-2 text-xs font-mono font-bold bg-white border border-slate-200 rounded-xl focus:ring-2 focus:ring-primary-400/30 focus:border-primary-500 outline-none"
                    />
                  </div>
                  <p className="text-[10px] text-slate-500 leading-snug">
                    Sheet Excel hasil download pembeli otomatis terkunci dari edit (bawaan: <strong>0000</strong>).
                  </p>
                </div>
              </div>

              {/* Access Mode Selector */}
              <div className="space-y-3">
                <label className="block text-xs font-bold text-slate-700">
                  Pilih Cara Menentukan Produk yang Boleh Dilihat Pembeli
                </label>
                <div className="grid grid-cols-1 sm:grid-cols-3 gap-2">
                  <button
                    type="button"
                    onClick={() => setAccessMode('selected')}
                    className={`p-3 rounded-xl border text-left transition-all cursor-pointer ${
                      accessMode === 'selected'
                        ? 'border-primary-500 bg-primary-50/70 ring-1 ring-primary-400'
                        : 'border-slate-200 bg-white hover:bg-slate-50'
                    }`}
                  >
                    <div className="flex items-center gap-2 font-bold text-xs text-slate-900">
                      <Package className="w-4 h-4 text-primary-600" />
                      <span>Pilih Produk Manual</span>
                    </div>
                    <p className="text-[11px] text-slate-500 mt-1">
                      Centang produk satu per satu sesuai keinginan
                    </p>
                  </button>

                  <button
                    type="button"
                    onClick={() => setAccessMode('filter')}
                    className={`p-3 rounded-xl border text-left transition-all cursor-pointer ${
                      accessMode === 'filter'
                        ? 'border-primary-500 bg-primary-50/70 ring-1 ring-primary-400'
                        : 'border-slate-200 bg-white hover:bg-slate-50'
                    }`}
                  >
                    <div className="flex items-center gap-2 font-bold text-xs text-slate-900">
                      <Layers className="w-4 h-4 text-primary-600" />
                      <span>Per Kategori / Merk</span>
                    </div>
                    <p className="text-[11px] text-slate-500 mt-1">
                      Otomatis ikut produk baru di kategori/merk terpilih
                    </p>
                  </button>

                  <button
                    type="button"
                    onClick={() => setAccessMode('all')}
                    className={`p-3 rounded-xl border text-left transition-all cursor-pointer ${
                      accessMode === 'all'
                        ? 'border-primary-500 bg-primary-50/70 ring-1 ring-primary-400'
                        : 'border-slate-200 bg-white hover:bg-slate-50'
                    }`}
                  >
                    <div className="flex items-center gap-2 font-bold text-xs text-slate-900">
                      <Tag className="w-4 h-4 text-primary-600" />
                      <span>Semua Produk</span>
                    </div>
                    <p className="text-[11px] text-slate-500 mt-1">
                      Tampilkan seluruh produk tanpa batas filter
                    </p>
                  </button>
                </div>
              </div>

              {/* Mode-Specific Picker */}
              {accessMode === 'selected' && (
                <div className="rounded-2xl border border-slate-200 bg-slate-50/50 p-3 sm:p-4 space-y-3">
                  {/* Search & Filter Row */}
                  <div className="flex flex-col sm:flex-row gap-2">
                    <div className="relative flex-1">
                      <Search className="w-3.5 h-3.5 text-slate-400 absolute left-2.5 top-1/2 -translate-y-1/2 pointer-events-none" />
                      <input
                        type="text"
                        value={pickerSearch}
                        onChange={(e) => {
                          setPickerSearch(e.target.value);
                          setPickerPage(1);
                        }}
                        placeholder="Cari nama produk atau SKU..."
                        className="w-full pl-8 pr-3 py-1.5 text-xs bg-white border border-slate-200 rounded-lg outline-none focus:border-primary-500"
                      />
                    </div>
                    <select
                      value={pickerCat}
                      onChange={(e) => {
                        setPickerCat(e.target.value);
                        setPickerPage(1);
                      }}
                      className="text-xs bg-white border border-slate-200 rounded-lg py-1.5 px-2 outline-none cursor-pointer"
                    >
                      <option value="">Semua Kategori</option>
                      {availableCategories.map((c) => (
                        <option key={c} value={c}>{c}</option>
                      ))}
                    </select>
                    <select
                      value={pickerBrand}
                      onChange={(e) => {
                        setPickerBrand(e.target.value);
                        setPickerPage(1);
                      }}
                      className="text-xs bg-white border border-slate-200 rounded-lg py-1.5 px-2 outline-none cursor-pointer"
                    >
                      <option value="">Semua Merk</option>
                      {availableBrands.map((b) => (
                        <option key={b} value={b}>{b}</option>
                      ))}
                    </select>
                  </div>

                  {/* Quick Actions */}
                  <div className="flex flex-wrap items-center justify-between gap-2 text-[11px]">
                    <div className="flex items-center gap-2 flex-wrap">
                      <button
                        type="button"
                        onClick={selectAllFiltered}
                        className="px-2.5 py-1 rounded-lg bg-white border border-slate-200 hover:bg-primary-50 hover:border-primary-300 font-bold text-slate-700 cursor-pointer"
                      >
                        Pilih Semua Hasil ({filteredPickerProducts.length})
                      </button>
                      <button
                        type="button"
                        onClick={unselectAllFiltered}
                        className="px-2.5 py-1 rounded-lg bg-white border border-slate-200 hover:bg-red-50 hover:text-red-600 font-bold text-slate-600 cursor-pointer"
                      >
                        Hapus Hasil Ini
                      </button>
                    </div>
                    <label className="inline-flex items-center gap-1.5 font-bold text-slate-700 cursor-pointer">
                      <input
                        type="checkbox"
                        checked={pickerOnlySelected}
                        onChange={(e) => {
                          setPickerOnlySelected(e.target.checked);
                          setPickerPage(1);
                        }}
                        className="rounded border-slate-300 accent-primary-500"
                      />
                      <span>Hanya yang dipilih ({selectedProductIds.size})</span>
                    </label>
                  </div>

                  {/* Product Checkbox List */}
                  <div className="bg-white border border-slate-200 rounded-xl divide-y divide-slate-100 max-h-72 overflow-y-auto custom-scrollbar">
                    {paginatedPickerProducts.length === 0 ? (
                      <div className="py-10 text-center text-xs text-slate-400">
                        Tidak ada produk sesuai filter.
                      </div>
                    ) : (
                      paginatedPickerProducts.map((p) => {
                        const checked = selectedProductIds.has(p.id) || selectedProductIds.has(p.sku);
                        return (
                          <label
                            key={p.id}
                            className={`flex items-center gap-3 px-3 py-2 cursor-pointer transition-colors ${
                              checked ? 'bg-primary-50/60' : 'hover:bg-slate-50'
                            }`}
                          >
                            <input
                              type="checkbox"
                              checked={checked}
                              onChange={() => toggleProductId(p)}
                              className="w-4 h-4 rounded border-slate-300 accent-primary-500 shrink-0"
                            />
                            <div className="min-w-0 flex-1">
                              <div className="flex items-center gap-1.5 flex-wrap">
                                <span className="text-[10px] font-bold text-primary-700 bg-primary-50 px-1.5 py-0.5 rounded">
                                  {p.sku}
                                </span>
                                <span className="text-xs font-bold text-slate-800 truncate">
                                  {p.nama}
                                </span>
                              </div>
                              <div className="text-[10px] text-slate-500 mt-0.5">
                                {p.kategori || '-'} • {p.merk || '-'} • Ecr: {formatRupiah(p.harga.eceran)}
                              </div>
                            </div>
                          </label>
                        );
                      })
                    )}
                  </div>

                  {/* Picker Pagination */}
                  {pickerTotalPages > 1 && (
                    <div className="flex items-center justify-between text-xs text-slate-600">
                      <span>
                        Halaman <strong>{pickerPage}</strong> / {pickerTotalPages}
                      </span>
                      <div className="flex items-center gap-1">
                        <button
                          type="button"
                          disabled={pickerPage <= 1}
                          onClick={() => setPickerPage((p) => Math.max(1, p - 1))}
                          className="p-1.5 rounded-lg bg-white border border-slate-200 disabled:opacity-40 cursor-pointer"
                        >
                          <ChevronLeft className="w-3.5 h-3.5" />
                        </button>
                        <button
                          type="button"
                          disabled={pickerPage >= pickerTotalPages}
                          onClick={() => setPickerPage((p) => Math.min(pickerTotalPages, p + 1))}
                          className="p-1.5 rounded-lg bg-white border border-slate-200 disabled:opacity-40 cursor-pointer"
                        >
                          <ChevronRight className="w-3.5 h-3.5" />
                        </button>
                      </div>
                    </div>
                  )}
                </div>
              )}

              {accessMode === 'filter' && (
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                  {/* Categories */}
                  <div className="rounded-2xl border border-slate-200 bg-slate-50/50 p-3 space-y-2">
                    <div className="flex items-center justify-between">
                      <span className="text-xs font-extrabold text-slate-700">
                        Kategori ({selectedCategories.size} dipilih)
                      </span>
                      {selectedCategories.size > 0 && (
                        <button
                          type="button"
                          onClick={() => setSelectedCategories(new Set())}
                          className="text-[10px] font-bold text-red-600 hover:underline cursor-pointer"
                        >
                          Reset
                        </button>
                      )}
                    </div>
                    <input
                      type="text"
                      value={catFilterText}
                      onChange={(e) => setCatFilterText(e.target.value)}
                      placeholder="Cari kategori..."
                      className="w-full px-2.5 py-1.5 text-xs bg-white border border-slate-200 rounded-lg outline-none focus:border-primary-500"
                    />
                    <div className="max-h-48 overflow-y-auto custom-scrollbar space-y-1 bg-white border border-slate-200 rounded-xl p-2">
                      {filteredCats.map((cat) => (
                        <label
                          key={cat}
                          className="flex items-center gap-2 text-xs px-1.5 py-1 rounded-lg hover:bg-slate-50 cursor-pointer"
                        >
                          <input
                            type="checkbox"
                            checked={selectedCategories.has(cat)}
                            onChange={() => toggleCategory(cat)}
                            className="rounded accent-primary-500"
                          />
                          <span className="text-slate-700 font-medium truncate">{cat}</span>
                        </label>
                      ))}
                      {filteredCats.length === 0 && (
                        <p className="text-[11px] text-slate-400 text-center py-4">Kategori tidak ditemukan</p>
                      )}
                    </div>
                  </div>

                  {/* Brands */}
                  <div className="rounded-2xl border border-slate-200 bg-slate-50/50 p-3 space-y-2">
                    <div className="flex items-center justify-between">
                      <span className="text-xs font-extrabold text-slate-700">
                        Merk ({selectedBrands.size} dipilih)
                      </span>
                      {selectedBrands.size > 0 && (
                        <button
                          type="button"
                          onClick={() => setSelectedBrands(new Set())}
                          className="text-[10px] font-bold text-red-600 hover:underline cursor-pointer"
                        >
                          Reset
                        </button>
                      )}
                    </div>
                    <input
                      type="text"
                      value={brandFilterText}
                      onChange={(e) => setBrandFilterText(e.target.value)}
                      placeholder="Cari merk..."
                      className="w-full px-2.5 py-1.5 text-xs bg-white border border-slate-200 rounded-lg outline-none focus:border-primary-500"
                    />
                    <div className="max-h-48 overflow-y-auto custom-scrollbar space-y-1 bg-white border border-slate-200 rounded-xl p-2">
                      {filteredBrands.map((brand) => (
                        <label
                          key={brand}
                          className="flex items-center gap-2 text-xs px-1.5 py-1 rounded-lg hover:bg-slate-50 cursor-pointer"
                        >
                          <input
                            type="checkbox"
                            checked={selectedBrands.has(brand)}
                            onChange={() => toggleBrand(brand)}
                            className="rounded accent-primary-500"
                          />
                          <span className="text-slate-700 font-medium truncate">{brand}</span>
                        </label>
                      ))}
                      {filteredBrands.length === 0 && (
                        <p className="text-[11px] text-slate-400 text-center py-4">Merk tidak ditemukan</p>
                      )}
                    </div>
                  </div>
                </div>
              )}

              {accessMode === 'all' && (
                <div className="rounded-xl border border-amber-200 bg-amber-50 p-3 flex items-start gap-2 text-xs text-amber-800">
                  <AlertCircle className="w-4 h-4 shrink-0 mt-0.5 text-amber-600" />
                  <p>
                    Pembeli dengan link ini dapat melihat seluruh <strong>{products.length}</strong> produk yang ada di katalog.
                  </p>
                </div>
              )}

              {/* Custom Buyer Price Editor */}
              {priceMode === 'custom' && (
                <div className="rounded-2xl border border-primary-200 bg-primary-50/40 p-3 sm:p-4 space-y-3">
                  <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2">
                    <div>
                      <h4 className="text-xs font-extrabold text-primary-900">
                        Atur Harga Custom Pembeli
                      </h4>
                      <p className="text-[11px] text-slate-600">
                        Produk yang dikosongkan akan memakai harga Eceran. Pembeli hanya melihat harga custom yang diatur di sini.
                      </p>
                    </div>
                  </div>

                  {/* Quick Bulk Helper */}
                  <div className="bg-white border border-primary-100 rounded-xl p-2.5 flex flex-wrap items-center gap-2">
                    <span className="text-[11px] font-bold text-slate-700">Isi Cepat:</span>
                    <select
                      value={bulkBaseTier}
                      onChange={(e) => setBulkBaseTier(e.target.value as 'eceran' | 'grosir' | 'partai')}
                      className="text-xs font-bold border border-slate-200 rounded-lg px-2 py-1 bg-slate-50 outline-none cursor-pointer"
                    >
                      <option value="eceran">Dari Eceran</option>
                      <option value="grosir">Dari Grosir</option>
                      <option value="partai">Dari Partai</option>
                    </select>
                    <div className="flex items-center border border-slate-200 rounded-lg bg-slate-50 overflow-hidden">
                      <Percent className="w-3 h-3 text-slate-400 ml-2" />
                      <input
                        type="number"
                        step="0.5"
                        value={bulkPercent}
                        onChange={(e) => setBulkPercent(e.target.value)}
                        placeholder="0"
                        className="w-16 px-1.5 py-1 text-xs font-bold bg-transparent outline-none text-slate-800"
                        title="Markup (+) atau Diskon (-) dalam persen"
                      />
                    </div>
                    <button
                      type="button"
                      onClick={applyBulkCustomPrice}
                      className="active-tap px-3 py-1.5 rounded-lg bg-primary-400 hover:bg-primary-500 text-primary-950 font-bold text-[11px] cursor-pointer"
                    >
                      Terapkan ke {allowedProductsForCustomPrice.length} Produk
                    </button>
                  </div>

                  {/* Search */}
                  <div className="relative">
                    <Search className="w-3.5 h-3.5 text-slate-400 absolute left-2.5 top-1/2 -translate-y-1/2 pointer-events-none" />
                    <input
                      type="text"
                      value={customPriceSearch}
                      onChange={(e) => {
                        setCustomPriceSearch(e.target.value);
                        setCustomPricePage(1);
                      }}
                      placeholder="Cari produk untuk diatur harga custom..."
                      className="w-full pl-8 pr-3 py-1.5 text-xs bg-white border border-slate-200 rounded-lg outline-none focus:border-primary-500"
                    />
                  </div>

                  {/* List of allowed products with price input */}
                  <div className="bg-white border border-slate-200 rounded-xl divide-y divide-slate-100 max-h-72 overflow-y-auto custom-scrollbar">
                    {paginatedCustomPriceProducts.length === 0 ? (
                      <div className="py-8 text-center text-xs text-slate-400">
                        Pilih produk di atas terlebih dahulu untuk mengatur harga custom.
                      </div>
                    ) : (
                      paginatedCustomPriceProducts.map((p) => {
                        const val = customPrices[p.id];
                        return (
                          <div key={p.id} className="flex items-center justify-between gap-2 px-3 py-2">
                            <div className="min-w-0 flex-1">
                              <div className="flex items-center gap-1.5 flex-wrap">
                                <span className="text-[10px] font-bold text-primary-700 bg-primary-50 px-1.5 py-0.5 rounded">
                                  {p.sku}
                                </span>
                                <span className="text-xs font-bold text-slate-800 truncate">{p.nama}</span>
                              </div>
                              <div className="text-[10px] text-slate-500 mt-0.5">
                                Ecr: {formatRupiah(p.harga.eceran)} • Grs: {formatRupiah(p.harga.grosir)} • Prt: {formatRupiah(p.harga.partai)}
                              </div>
                            </div>
                            <div className="flex items-center bg-slate-50 border border-slate-200 rounded-lg overflow-hidden focus-within:border-primary-500 focus-within:ring-1 focus-within:ring-primary-400 shrink-0 w-28 sm:w-32">
                              <span className="text-[10px] font-bold text-slate-500 px-1.5 bg-slate-100 border-r border-slate-200 py-1.5">
                                Rp
                              </span>
                              <input
                                type="number"
                                inputMode="numeric"
                                min="0"
                                value={val !== undefined ? val : ''}
                                onChange={(e) => updateSingleCustomPrice(p.id, e.target.value)}
                                placeholder={String(p.harga.eceran || 0)}
                                className="w-full px-1.5 py-1 text-xs font-bold text-slate-900 bg-transparent outline-none"
                              />
                            </div>
                          </div>
                        );
                      })
                    )}
                  </div>

                  {customPriceTotalPages > 1 && (
                    <div className="flex items-center justify-between text-xs text-slate-600">
                      <span>
                        Halaman <strong>{customPricePage}</strong> / {customPriceTotalPages}
                      </span>
                      <div className="flex items-center gap-1">
                        <button
                          type="button"
                          disabled={customPricePage <= 1}
                          onClick={() => setCustomPricePage((p) => Math.max(1, p - 1))}
                          className="p-1.5 rounded-lg bg-white border border-slate-200 disabled:opacity-40 cursor-pointer"
                        >
                          <ChevronLeft className="w-3.5 h-3.5" />
                        </button>
                        <button
                          type="button"
                          disabled={customPricePage >= customPriceTotalPages}
                          onClick={() => setCustomPricePage((p) => Math.min(customPriceTotalPages, p + 1))}
                          className="p-1.5 rounded-lg bg-white border border-slate-200 disabled:opacity-40 cursor-pointer"
                        >
                          <ChevronRight className="w-3.5 h-3.5" />
                        </button>
                      </div>
                    </div>
                  )}
                </div>
              )}
            </div>
          )}
        </div>

        {/* Footer for Edit View */}
        {sellerUser && view === 'edit' && (
          <div className="px-4 sm:px-6 py-3.5 border-t border-slate-200 bg-slate-50 flex flex-col sm:flex-row sm:items-center justify-between gap-3 shrink-0">
            <div className="text-xs font-semibold text-slate-600">
              Estimasi tampil di link pembeli:{' '}
              <span className="font-extrabold text-primary-700 bg-primary-100 px-2 py-0.5 rounded-md">
                {liveAllowedCount} produk
              </span>
            </div>
            <div className="flex items-center gap-2">
              <button
                type="button"
                onClick={() => setView('list')}
                className="px-4 py-2 rounded-xl bg-white border border-slate-200 text-slate-700 font-bold text-xs cursor-pointer hover:bg-slate-100"
              >
                Batal
              </button>
              <button
                type="button"
                disabled={saving}
                onClick={handleSave}
                className="active-tap px-5 py-2 rounded-xl bg-primary-400 hover:bg-primary-500 text-primary-950 font-extrabold text-xs flex items-center gap-1.5 shadow-sm cursor-pointer disabled:opacity-60"
              >
                <Save className="w-4 h-4" />
                <span>{saving ? 'Menyimpan...' : editingId ? 'Simpan Perubahan' : 'Simpan & Buat Link'}</span>
              </button>
            </div>
          </div>
        )}
      </div>
    </div>
  );
}

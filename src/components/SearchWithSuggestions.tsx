import React, { useState, useEffect, useRef, useMemo } from 'react';
import {
  Search,
  X,
  Plus,
  Check,
  Clock,
  Tag,
  Building2,
  Sparkles,
  ArrowRight,
  Trash2,
} from 'lucide-react';
import { Product } from '../types';
import { formatRupiah, getGoogleDriveThumbnail } from '../utils/helpers';
import { getSearchSuggestions } from '../utils/searchHelper';

interface SearchWithSuggestionsProps {
  value: string;
  onChange: (value: string) => void;
  products: Product[];
  categories: string[];
  brands: string[];
  placeholder?: string;
  inputClassName?: string;
  getPrice?: (product: Product) => number;
  showStock?: boolean;
  onSelectCategory?: (category: string) => void;
  onSelectBrand?: (brand: string) => void;
  onSelectProduct: (product: Product) => void;
  onQuickAction?: (product: Product) => void;
  quickActionLabel?: string;
  selectedProductIds?: Set<string>;
  recentStorageKey?: string;
}

const MAX_RECENT = 6;

const highlightMatch = (text: string, query: string): React.ReactNode => {
  const tokens = query
    .trim()
    .split(/\s+/)
    .map((t) => t.replace(/[.*+?^${}()|[\]\\]/g, '\\$&'))
    .filter((t) => t.length >= 2);
  if (tokens.length === 0) return text;
  const regex = new RegExp(`(${tokens.join('|')})`, 'gi');
  const parts = text.split(regex);
  return parts.map((part, idx) =>
    idx % 2 === 1 ? (
      <mark key={idx} className="bg-amber-200/80 text-slate-900 rounded-[2px] px-0.5 font-extrabold">
        {part}
      </mark>
    ) : (
      <React.Fragment key={idx}>{part}</React.Fragment>
    )
  );
};

export const SearchWithSuggestions: React.FC<SearchWithSuggestionsProps> = ({
  value,
  onChange,
  products,
  categories,
  brands,
  placeholder = 'Cari produk, SKU, merk, kategori, info unit...',
  inputClassName = 'w-full pl-8 pr-8 py-1.5 border border-gray-200 rounded-lg focus:ring-2 focus:ring-primary-500/20 focus:border-primary-500 outline-none bg-gray-50/50 text-xs transition-all font-medium',
  getPrice,
  showStock = true,
  onSelectCategory,
  onSelectBrand,
  onSelectProduct,
  onQuickAction,
  quickActionLabel = 'Tambah',
  selectedProductIds,
  recentStorageKey = 'gm_recent_searches',
}) => {
  const [isOpen, setIsOpen] = useState(false);
  const [activeIndex, setActiveIndex] = useState(-1);
  const [recentSearches, setRecentSearches] = useState<string[]>(() => {
    try {
      const saved = localStorage.getItem(recentStorageKey);
      if (saved) {
        const parsed = JSON.parse(saved);
        if (Array.isArray(parsed)) return parsed.slice(0, MAX_RECENT);
      }
    } catch {
      // ignore
    }
    return [];
  });

  const containerRef = useRef<HTMLDivElement>(null);
  const inputRef = useRef<HTMLInputElement>(null);

  const suggestions = useMemo(
    () => getSearchSuggestions(products, categories, brands, value, 8),
    [products, categories, brands, value]
  );

  const saveRecentSearch = (term: string) => {
    const clean = term.trim();
    if (clean.length < 2) return;
    setRecentSearches((prev) => {
      const next = [clean, ...prev.filter((t) => t.toLowerCase() !== clean.toLowerCase())].slice(
        0,
        MAX_RECENT
      );
      try {
        localStorage.setItem(recentStorageKey, JSON.stringify(next));
      } catch {
        // ignore
      }
      return next;
    });
  };

  const clearRecentSearches = () => {
    setRecentSearches([]);
    try {
      localStorage.removeItem(recentStorageKey);
    } catch {
      // ignore
    }
  };

  useEffect(() => {
    const handleOutside = (e: MouseEvent) => {
      if (containerRef.current && !containerRef.current.contains(e.target as Node)) {
        setIsOpen(false);
        setActiveIndex(-1);
      }
    };
    document.addEventListener('mousedown', handleOutside);
    return () => document.removeEventListener('mousedown', handleOutside);
  }, []);

  useEffect(() => {
    setActiveIndex(-1);
  }, [value]);

  const trimmed = value.trim();
  const hasEmptyContent =
    recentSearches.length > 0 || suggestions.categories.length > 0 || suggestions.brands.length > 0;
  const shouldShowDropdown = isOpen && (trimmed.length > 0 || hasEmptyContent);

  const handleKeyDown = (e: React.KeyboardEvent<HTMLInputElement>) => {
    if (!shouldShowDropdown) {
      if (e.key === 'ArrowDown' || e.key === 'Enter') {
        setIsOpen(true);
      }
      return;
    }

    const totalItems = suggestions.products.length;
    if (e.key === 'ArrowDown') {
      e.preventDefault();
      if (totalItems > 0) setActiveIndex((prev) => (prev + 1) % totalItems);
    } else if (e.key === 'ArrowUp') {
      e.preventDefault();
      if (totalItems > 0) setActiveIndex((prev) => (prev <= 0 ? totalItems - 1 : prev - 1));
    } else if (e.key === 'Escape') {
      setIsOpen(false);
      setActiveIndex(-1);
    } else if (e.key === 'Enter') {
      if (activeIndex >= 0 && activeIndex < totalItems) {
        e.preventDefault();
        const chosen = suggestions.products[activeIndex];
        saveRecentSearch(value || chosen.sku);
        onSelectProduct(chosen);
        setIsOpen(false);
      } else {
        saveRecentSearch(value);
        setIsOpen(false);
      }
    }
  };

  return (
    <div ref={containerRef} className="relative flex-1 min-w-0">
      <span className="absolute inset-y-0 left-0 pl-2.5 flex items-center text-gray-400 pointer-events-none z-10">
        <Search className="w-3.5 h-3.5" />
      </span>

      <input
        ref={inputRef}
        type="text"
        value={value}
        onFocus={() => setIsOpen(true)}
        onChange={(e) => {
          onChange(e.target.value);
          setIsOpen(true);
        }}
        onKeyDown={handleKeyDown}
        className={inputClassName}
        placeholder={placeholder}
        autoComplete="off"
      />

      {value && (
        <button
          type="button"
          onClick={() => {
            onChange('');
            inputRef.current?.focus();
            setIsOpen(true);
          }}
          className="absolute inset-y-0 right-0 pr-2 flex items-center text-gray-400 hover:text-gray-700 cursor-pointer z-10"
          title="Hapus pencarian"
          aria-label="Hapus pencarian"
        >
          <X className="w-3.5 h-3.5" />
        </button>
      )}

      {shouldShowDropdown && (
        <div className="absolute left-0 right-0 top-full mt-1.5 bg-white border border-slate-200 rounded-2xl shadow-2xl overflow-hidden z-[55] max-h-[68vh] sm:max-h-[430px] flex flex-col">
          <div className="overflow-y-auto custom-scrollbar divide-y divide-slate-100">
            {/* Empty Query: Recent Searches + Popular Categories/Brands */}
            {trimmed.length === 0 ? (
              <div className="p-3 space-y-3">
                {recentSearches.length > 0 && (
                  <div className="space-y-1.5">
                    <div className="flex items-center justify-between px-1">
                      <span className="inline-flex items-center gap-1 text-[10px] font-extrabold text-slate-400 uppercase tracking-wider">
                        <Clock className="w-3 h-3" /> Pencarian Terakhir
                      </span>
                      <button
                        type="button"
                        onClick={clearRecentSearches}
                        className="inline-flex items-center gap-0.5 text-[10px] font-bold text-slate-400 hover:text-red-500 cursor-pointer"
                      >
                        <Trash2 className="w-2.5 h-2.5" /> Hapus
                      </button>
                    </div>
                    <div className="flex flex-wrap gap-1.5">
                      {recentSearches.map((term) => (
                        <button
                          key={term}
                          type="button"
                          onClick={() => {
                            onChange(term);
                            setIsOpen(true);
                            inputRef.current?.focus();
                          }}
                          className="px-2.5 py-1 rounded-full bg-slate-100 hover:bg-primary-100 text-slate-700 hover:text-primary-900 text-[11px] font-semibold transition-colors cursor-pointer"
                        >
                          {term}
                        </button>
                      ))}
                    </div>
                  </div>
                )}

                {onSelectCategory && suggestions.categories.length > 0 && (
                  <div className="space-y-1.5">
                    <span className="inline-flex items-center gap-1 text-[10px] font-extrabold text-slate-400 uppercase tracking-wider px-1">
                      <Tag className="w-3 h-3" /> Rekomendasi Kategori
                    </span>
                    <div className="flex flex-wrap gap-1.5">
                      {suggestions.categories.map((cat) => (
                        <button
                          key={cat}
                          type="button"
                          onClick={() => {
                            onSelectCategory(cat);
                            setIsOpen(false);
                          }}
                          className="px-2.5 py-1 rounded-lg bg-sky-50 hover:bg-sky-100 text-sky-800 border border-sky-200/70 text-[11px] font-bold transition-colors cursor-pointer"
                        >
                          {cat}
                        </button>
                      ))}
                    </div>
                  </div>
                )}

                {onSelectBrand && suggestions.brands.length > 0 && (
                  <div className="space-y-1.5">
                    <span className="inline-flex items-center gap-1 text-[10px] font-extrabold text-slate-400 uppercase tracking-wider px-1">
                      <Building2 className="w-3 h-3" /> Rekomendasi Merk
                    </span>
                    <div className="flex flex-wrap gap-1.5">
                      {suggestions.brands.map((brand) => (
                        <button
                          key={brand}
                          type="button"
                          onClick={() => {
                            onSelectBrand(brand);
                            setIsOpen(false);
                          }}
                          className="px-2.5 py-1 rounded-lg bg-amber-50 hover:bg-amber-100 text-amber-800 border border-amber-200/70 text-[11px] font-bold transition-colors cursor-pointer"
                        >
                          {brand}
                        </button>
                      ))}
                    </div>
                  </div>
                )}

                <p className="text-[10px] text-slate-400 px-1">
                  Tips: ketik bebas urutan kata dari nama, SKU, merk, kategori, variasi, atau info unit (mis. <em>tape 3m 1/2</em>).
                </p>
              </div>
            ) : (
              <>
                {/* Matching Categories & Brands Chips */}
                {(suggestions.categories.length > 0 || suggestions.brands.length > 0) && (
                  <div className="p-2.5 bg-slate-50/70 flex flex-wrap gap-1.5 items-center">
                    {onSelectCategory &&
                      suggestions.categories.map((cat) => (
                        <button
                          key={`cat-${cat}`}
                          type="button"
                          onClick={() => {
                            onSelectCategory(cat);
                            saveRecentSearch(value);
                            setIsOpen(false);
                          }}
                          className="inline-flex items-center gap-1 px-2 py-1 rounded-lg bg-sky-50 hover:bg-sky-100 text-sky-800 border border-sky-200 text-[10px] font-bold cursor-pointer"
                        >
                          <Tag className="w-2.5 h-2.5" />
                          <span>Kategori: {cat}</span>
                        </button>
                      ))}
                    {onSelectBrand &&
                      suggestions.brands.map((brand) => (
                        <button
                          key={`brand-${brand}`}
                          type="button"
                          onClick={() => {
                            onSelectBrand(brand);
                            saveRecentSearch(value);
                            setIsOpen(false);
                          }}
                          className="inline-flex items-center gap-1 px-2 py-1 rounded-lg bg-amber-50 hover:bg-amber-100 text-amber-800 border border-amber-200 text-[10px] font-bold cursor-pointer"
                        >
                          <Building2 className="w-2.5 h-2.5" />
                          <span>Merk: {brand}</span>
                        </button>
                      ))}
                  </div>
                )}

                {/* Product Recommendations */}
                {suggestions.products.length === 0 ? (
                  <div className="p-5 text-center text-xs text-slate-500">
                    Tidak ada rekomendasi untuk <strong className="text-slate-700">&ldquo;{value}&rdquo;</strong>.
                    <span className="block text-[11px] text-slate-400 mt-1">
                      Coba kata kunci lebih singkat dari nama, SKU, merk, atau kategori.
                    </span>
                  </div>
                ) : (
                  <div className="py-1">
                    {suggestions.isFuzzyFallback && (
                      <div className="px-3 py-1.5 bg-amber-50/80 text-amber-800 text-[10px] font-bold flex items-center gap-1.5 border-b border-amber-100">
                        <Sparkles className="w-3 h-3 shrink-0" />
                        <span>Menampilkan rekomendasi terdekat untuk &ldquo;{value}&rdquo;</span>
                      </div>
                    )}

                    {suggestions.products.map((p, idx) => {
                      const imgId = p.fotoProdukId || p.gambarStoryId;
                      const thumbUrl =
                        imgId && imgId !== '-'
                          ? getGoogleDriveThumbnail(imgId, 96)
                          : 'https://placehold.co/96x96/f8fafc/94a3b8?text=-';
                      const totalStock = (p.stok.toko || 0) + (p.stok.gudang || 0);
                      const price = getPrice ? getPrice(p) : p.harga.eceran || 0;
                      const isChecked = selectedProductIds?.has(p.id) ?? false;
                      const isHighlighted = idx === activeIndex;

                      return (
                        <div
                          key={p.id}
                          onMouseEnter={() => setActiveIndex(idx)}
                          onClick={() => {
                            saveRecentSearch(value);
                            onSelectProduct(p);
                            setIsOpen(false);
                          }}
                          className={`flex items-center gap-2.5 px-3 py-2 cursor-pointer transition-colors ${
                            isHighlighted ? 'bg-primary-50/90' : 'hover:bg-slate-50'
                          }`}
                        >
                          <img
                            src={thumbUrl}
                            alt={p.nama}
                            referrerPolicy="no-referrer"
                            loading="lazy"
                            onError={(e) => {
                              (e.target as HTMLImageElement).src =
                                'https://placehold.co/96x96/f8fafc/94a3b8?text=-';
                            }}
                            className="w-10 h-10 rounded-lg object-contain bg-slate-50 border border-slate-200 shrink-0"
                          />

                          <div className="min-w-0 flex-1">
                            <p className="text-[11px] sm:text-xs font-bold text-slate-800 line-clamp-1 leading-tight">
                              {highlightMatch(p.nama, value)}
                            </p>
                            <div className="flex items-center gap-1.5 flex-wrap mt-0.5 text-[10px]">
                              <span className="font-mono font-bold text-primary-800 bg-primary-50 border border-primary-200/60 px-1 rounded">
                                {highlightMatch(p.sku, value)}
                              </span>
                              {p.merk && p.merk !== '-' && (
                                <span className="text-slate-500 font-semibold truncate max-w-[90px]">
                                  {highlightMatch(p.merk, value)}
                                </span>
                              )}
                              {showStock ? (
                                <span className="text-slate-400 font-medium">
                                  Stok {totalStock}
                                </span>
                              ) : (
                                <span
                                  className={`font-bold ${
                                    totalStock > 0 ? 'text-emerald-600' : 'text-red-500'
                                  }`}
                                >
                                  {totalStock > 0 ? 'Tersedia' : 'Habis'}
                                </span>
                              )}
                              {p.infoUnit && p.infoUnit !== '-' && (
                                <span className="text-amber-700 font-semibold truncate max-w-[110px]">
                                  {p.infoUnit}
                                </span>
                              )}
                            </div>
                          </div>

                          <div className="flex items-center gap-2 shrink-0">
                            {getPrice && (
                              <span className="hidden xs:inline text-[11px] font-extrabold text-slate-900 tabular-nums">
                                {formatRupiah(price)}
                              </span>
                            )}
                            {onQuickAction && (
                              <button
                                type="button"
                                onClick={(e) => {
                                  e.stopPropagation();
                                  saveRecentSearch(value);
                                  onQuickAction(p);
                                  if (!selectedProductIds) setIsOpen(false);
                                }}
                                className={`active-tap px-2 py-1.5 rounded-lg text-[10px] font-extrabold flex items-center gap-0.5 cursor-pointer border transition-colors ${
                                  isChecked
                                    ? 'bg-blue-600 text-white border-blue-600'
                                    : 'bg-primary-400 hover:bg-primary-500 text-primary-950 border-primary-500/30'
                                }`}
                                title={quickActionLabel}
                              >
                                {isChecked ? (
                                  <Check className="w-3 h-3" />
                                ) : (
                                  <Plus className="w-3 h-3 stroke-[2.5]" />
                                )}
                                <span className="hidden sm:inline">{quickActionLabel}</span>
                              </button>
                            )}
                          </div>
                        </div>
                      );
                    })}
                  </div>
                )}

                {/* Footer: show all matching */}
                {suggestions.totalMatches > 0 && (
                  <button
                    type="button"
                    onClick={() => {
                      saveRecentSearch(value);
                      setIsOpen(false);
                    }}
                    className="w-full px-3 py-2 bg-slate-50 hover:bg-slate-100 text-[11px] font-bold text-slate-700 flex items-center justify-center gap-1 cursor-pointer transition-colors"
                  >
                    <span>
                      Lihat semua {suggestions.totalMatches.toLocaleString('id-ID')} hasil untuk &ldquo;{value}&rdquo;
                    </span>
                    <ArrowRight className="w-3 h-3" />
                  </button>
                )}
              </>
            )}
          </div>
        </div>
      )}
    </div>
  );
};

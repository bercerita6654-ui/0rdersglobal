import { useState, useMemo, useEffect } from 'react';
import { jsPDF } from 'jspdf';
import {
  BookOpen,
  Image as ImageIcon,
  Check,
  Printer,
  Download,
  Eye,
  X,
  Trash2,
  ChevronLeft,
  ChevronRight,
  AlertCircle,
  CheckSquare,
  Square,
  FileText,
  Sparkles,
} from 'lucide-react';
import { Product } from '../types';
import {
  formatNumber,
  formatRupiah,
  isNewUpdate,
  parseDate,
  getGoogleDriveThumbnail,
  extractDriveFileId,
} from '../utils/helpers';
import { filterAndRankProducts } from '../utils/searchHelper';
import { SearchWithSuggestions } from './SearchWithSuggestions';

interface SellerCatalogBuilderProps {
  products: Product[];
  availableCategories: string[];
  availableBrands: string[];
  globalPriceTier: 'eceran' | 'grosir' | 'partai';
  showToast: (message: string, type: 'success' | 'error') => void;
}

const ITEMS_PER_PAGE = 24;

const drawToSquareDataUrl = (img: HTMLImageElement, targetSize = 600): string => {
  const srcW = img.naturalWidth || targetSize;
  const srcH = img.naturalHeight || targetSize;
  const canvas = document.createElement('canvas');
  canvas.width = targetSize;
  canvas.height = targetSize;
  const ctx = canvas.getContext('2d');
  if (!ctx) throw new Error('Gagal membuat canvas 2D');

  ctx.fillStyle = '#ffffff';
  ctx.fillRect(0, 0, targetSize, targetSize);

  const scale = Math.min(targetSize / srcW, targetSize / srcH);
  const drawW = srcW * scale;
  const drawH = srcH * scale;
  const offsetX = (targetSize - drawW) / 2;
  const offsetY = (targetSize - drawH) / 2;

  ctx.drawImage(img, offsetX, offsetY, drawW, drawH);
  return canvas.toDataURL('image/jpeg', 0.85);
};

const loadSingleImageUrl = async (url: string): Promise<string> => {
  // Attempt 1: fetch as Blob (works reliably with CORS & Service Worker cache)
  try {
    const res = await fetch(url, { mode: 'cors', referrerPolicy: 'no-referrer' });
    if (res.ok) {
      const blob = await res.blob();
      if (blob.type.startsWith('image/') || blob.size > 0) {
        const objectUrl = URL.createObjectURL(blob);
        try {
          return await new Promise<string>((resolve, reject) => {
            const img = new Image();
            img.onload = () => {
              try {
                resolve(drawToSquareDataUrl(img));
              } catch (err) {
                reject(err);
              }
            };
            img.onerror = () => reject(new Error('Gagal membaca gambar dari blob'));
            img.src = objectUrl;
          });
        } finally {
          URL.revokeObjectURL(objectUrl);
        }
      }
    }
  } catch {
    // Fallback to Image element loader below
  }

  // Attempt 2: Image element with crossOrigin + no-referrer
  return new Promise<string>((resolve, reject) => {
    const img = new Image();
    img.crossOrigin = 'anonymous';
    img.referrerPolicy = 'no-referrer';
    img.onload = () => {
      try {
        resolve(drawToSquareDataUrl(img));
      } catch (err) {
        reject(err);
      }
    };
    img.onerror = () => reject(new Error('Gagal memuat gambar'));
    img.src = url;
  });
};

const loadDriveImageForPdf = async (rawImgId: string): Promise<string> => {
  const cleanId = extractDriveFileId(rawImgId);
  if (!cleanId) throw new Error('ID gambar tidak valid');

  const encoded = encodeURIComponent(cleanId);
  const candidates = [
    `https://lh3.googleusercontent.com/d/${encoded}=w600`,
    `https://lh3.googleusercontent.com/d/${encoded}=s600`,
    `https://lh3.googleusercontent.com/d/${encoded}`,
  ];

  let lastErr: unknown;
  for (const url of candidates) {
    try {
      return await loadSingleImageUrl(url);
    } catch (err) {
      lastErr = err;
    }
  }
  throw lastErr || new Error('Gagal memuat gambar dari Google Drive');
};

export default function SellerCatalogBuilder({
  products,
  availableCategories,
  availableBrands,
  globalPriceTier,
  showToast,
}: SellerCatalogBuilderProps) {
  const [searchTerm, setSearchTerm] = useState('');
  const [selectedCategory, setSelectedCategory] = useState('');
  const [selectedBrand, setSelectedBrand] = useState('');
  const [stockFilter, setStockFilter] = useState<'all' | 'available' | 'out'>('available');
  const [onlySelected, setOnlySelected] = useState(false);
  const [currentPage, setCurrentPage] = useState(1);

  const [selectedIds, setSelectedIds] = useState<string[]>([]);
  const [tiers, setTiers] = useState<Record<string, 'eceran' | 'grosir' | 'partai' | 'custom'>>({});
  const [customPrices, setCustomPrices] = useState<Record<string, number>>({});
  const [promoTypes, setPromoTypes] = useState<Record<string, 'none' | 'percent' | 'strikethrough'>>({});
  const [promoValues, setPromoValues] = useState<Record<string, number>>({});

  // PDF settings
  const [pdfGrid, setPdfGrid] = useState<string>(() => {
    try {
      return localStorage.getItem('gm_pdf_grid') || '2x2';
    } catch {
      return '2x2';
    }
  });
  const [pdfPrice, setPdfPrice] = useState<string>(() => {
    try {
      return localStorage.getItem('gm_pdf_price') || 'active';
    } catch {
      return 'active';
    }
  });
  const [showInfoUnit, setShowInfoUnit] = useState<boolean>(() => {
    try {
      return localStorage.getItem('gm_catalog_show_infounit') === 'true';
    } catch {
      return false;
    }
  });

  // Modals & generation state
  const [previewOpen, setPreviewOpen] = useState(false);
  const [previewPage, setPreviewPage] = useState(0);
  const [nameModalOpen, setNameModalOpen] = useState(false);
  const [pdfFileName, setPdfFileName] = useState('');
  const [isGenerating, setIsGenerating] = useState(false);
  const [progressText, setProgressText] = useState('');
  const [lightboxProduct, setLightboxProduct] = useState<Product | null>(null);

  useEffect(() => {
    try {
      localStorage.setItem('gm_pdf_grid', pdfGrid);
    } catch {
      // ignore
    }
  }, [pdfGrid]);

  useEffect(() => {
    try {
      localStorage.setItem('gm_pdf_price', pdfPrice);
    } catch {
      // ignore
    }
  }, [pdfPrice]);

  useEffect(() => {
    try {
      localStorage.setItem('gm_catalog_show_infounit', String(showInfoUnit));
    } catch {
      // ignore
    }
  }, [showInfoUnit]);

  const selectedSet = useMemo(() => new Set(selectedIds), [selectedIds]);

  const filteredProducts = useMemo(() => {
    const baseList = products.filter((p) => {
      if (onlySelected && !selectedSet.has(p.id)) return false;
      if (selectedCategory && p.kategori !== selectedCategory) return false;
      if (selectedBrand && p.merk !== selectedBrand) return false;
      const totalStock = (p.stok.toko || 0) + (p.stok.gudang || 0);
      if (stockFilter === 'available' && totalStock <= 0) return false;
      if (stockFilter === 'out' && totalStock > 0) return false;
      return true;
    });

    if (searchTerm.trim()) {
      return filterAndRankProducts(baseList, searchTerm);
    }

    return [...baseList].sort((a, b) => {
      const dateStrA = a.lastUpdateFoto;
      const dateStrB = b.lastUpdateFoto;
      const isNewA = isNewUpdate(dateStrA);
      const isNewB = isNewUpdate(dateStrB);
      if (isNewA && !isNewB) return -1;
      if (!isNewA && isNewB) return 1;
      const timeA = parseDate(dateStrA)?.getTime() || 0;
      const timeB = parseDate(dateStrB)?.getTime() || 0;
      if (timeB !== timeA) return timeB - timeA;
      return a.nama.localeCompare(b.nama);
    });
  }, [
    products,
    searchTerm,
    selectedCategory,
    selectedBrand,
    stockFilter,
    onlySelected,
    selectedSet,
  ]);

  const totalPages = Math.max(1, Math.ceil(filteredProducts.length / ITEMS_PER_PAGE));
  const paginatedProducts = useMemo(() => {
    const start = (currentPage - 1) * ITEMS_PER_PAGE;
    return filteredProducts.slice(start, start + ITEMS_PER_PAGE);
  }, [filteredProducts, currentPage]);

  const selectedProducts = useMemo(() => {
    const map = new Map(products.map((p) => [p.id, p]));
    return selectedIds.map((id) => map.get(id)).filter((p): p is Product => Boolean(p));
  }, [products, selectedIds]);

  const cols = parseInt(pdfGrid.charAt(0), 10) || 2;
  const rows = parseInt(pdfGrid.charAt(2), 10) || 2;
  const itemsPerPdfPage = cols * rows;

  const previewPages = useMemo(() => {
    const pgs: Product[][] = [];
    for (let i = 0; i < selectedProducts.length; i += itemsPerPdfPage) {
      pgs.push(selectedProducts.slice(i, i + itemsPerPdfPage));
    }
    return pgs;
  }, [selectedProducts, itemsPerPdfPage]);

  const getProductPricing = (p: Product) => {
    let basePrice = 0;
    if (pdfPrice === 'active') {
      const tier = tiers[p.id] || globalPriceTier;
      basePrice = tier === 'custom' ? customPrices[p.id] || 0 : p.harga[tier] || 0;
    } else if (pdfPrice !== 'none') {
      basePrice = p.harga[pdfPrice as 'eceran' | 'grosir' | 'partai'] || 0;
    }

    const promoType = promoTypes[p.id] || 'none';
    const promoVal = promoValues[p.id] || 0;
    let hasPromo = false;
    let finalPrice = basePrice;
    let originalPrice = 0;
    let promoLabel = '';

    if (pdfPrice !== 'none') {
      if (promoType === 'percent' && promoVal > 0) {
        hasPromo = true;
        originalPrice = basePrice;
        finalPrice = Math.round(basePrice * (1 - promoVal / 100));
        promoLabel = `-${promoVal}%`;
      } else if (promoType === 'strikethrough' && promoVal > 0) {
        hasPromo = true;
        originalPrice = basePrice;
        finalPrice = promoVal;
        promoLabel = 'PROMO';
      }
    }

    return { basePrice, hasPromo, finalPrice, originalPrice, promoLabel };
  };

  const toggleSelect = (id: string) => {
    setSelectedIds((prev) =>
      prev.includes(id) ? prev.filter((item) => item !== id) : [...prev, id]
    );
  };

  const selectAllFiltered = () => {
    const next = Array.from(new Set([...selectedIds, ...filteredProducts.map((p) => p.id)]));
    setSelectedIds(next);
    showToast(`${filteredProducts.length} produk ditambahkan ke katalog PDF.`, 'success');
  };

  const clearSelection = () => {
    setSelectedIds([]);
    setOnlySelected(false);
    showToast('Daftar produk katalog dikosongkan.', 'success');
  };

  const openNameModal = () => {
    if (selectedProducts.length === 0) {
      showToast('Pilih minimal 1 produk untuk dibuat PDF katalog.', 'error');
      return;
    }
    const dateStr = new Date().toLocaleDateString('id-ID').replace(/\//g, '-');
    setPdfFileName(`Katalog_GlobalMart_${dateStr}`);
    setNameModalOpen(true);
  };

  const generatePDF = async (customName?: string) => {
    if (selectedProducts.length === 0) {
      showToast('Pilih minimal 1 produk terlebih dahulu.', 'error');
      return;
    }

    setIsGenerating(true);
    setProgressText('Menyiapkan dokumen PDF...');

    try {
      const doc = new jsPDF({
        orientation: 'portrait',
        unit: 'mm',
        format: 'a4',
      });

      const pageWidth = 210;
      const pageHeight = 297;
      const headerH = 28;
      const footerH = 22;
      const baseMarginSide = 12;
      const spacingX = cols <= 4 ? 6 : 4;
      const spacingY = cols <= 4 ? 7 : 5;

      const usableWidth = pageWidth - baseMarginSide * 2;
      const usableHeight = pageHeight - headerH - footerH - 4;
      const maxCellW = (usableWidth - spacingX * (cols - 1)) / cols;
      const maxCellH = (usableHeight - spacingY * (rows - 1)) / rows;
      const ratio = 1;
      const textReserveArea = cols <= 2 ? 22 : cols <= 4 ? 16 : 12;
      const imageBoxWidth = Math.min(maxCellW, (maxCellH - textReserveArea) / ratio);
      const imageBoxHeight = imageBoxWidth * ratio;
      const cellWidth = imageBoxWidth;
      const cellHeight = imageBoxHeight + textReserveArea;
      const totalGridW = cols * cellWidth + spacingX * (cols - 1);
      const totalGridH = rows * cellHeight + spacingY * (rows - 1);
      const marginSide = (pageWidth - totalGridW) / 2;
      const marginTop = headerH + 2 + (usableHeight - totalGridH) / 2;

      const drawTemplate = () => {
        // Header bar
        doc.setFillColor(12, 76, 163);
        doc.rect(0, 0, pageWidth, 24, 'F');
        doc.setFillColor(255, 224, 0);
        doc.rect(0, 24, pageWidth, 2, 'F');

        // Left yellow badge
        doc.setFillColor(255, 224, 0);
        doc.roundedRect(-4, -2, 62, 28, 4, 4, 'F');
        doc.setTextColor(220, 20, 60);
        doc.setFont('helvetica', 'bold');
        doc.setFontSize(13);
        doc.text('GLOBAL MART', 7, 12);
        doc.setTextColor(12, 76, 163);
        doc.setFontSize(6);
        doc.text('ALAT TULIS KANTOR & SEKOLAH', 7, 17);

        // Right title
        doc.setTextColor(255, 255, 255);
        doc.setFont('helvetica', 'bold');
        doc.setFontSize(15);
        doc.text('KATALOG PRODUK', pageWidth - 12, 15, { align: 'right' });

        // Footer
        const footerY = pageHeight - 16;
        doc.setFillColor(255, 224, 0);
        doc.rect(0, footerY, pageWidth * 0.65, 16, 'F');
        doc.setFillColor(12, 76, 163);
        doc.rect(pageWidth * 0.65, footerY, pageWidth * 0.35, 16, 'F');

        doc.setTextColor(15, 23, 42);
        doc.setFont('helvetica', 'bold');
        doc.setFontSize(7.5);
        doc.text('✓ PRODUK ORIGINAL', 10, footerY + 9.5);
        doc.text('✓ HARGA BERSAHABAT', 50, footerY + 9.5);
        doc.text('✓ LENGKAP & TERPERCAYA', 92, footerY + 9.5);

        doc.setTextColor(255, 255, 255);
        doc.setFont('helvetica', 'bolditalic');
        doc.setFontSize(11);
        doc.text('#PASTILEBIHPUAS', pageWidth * 0.825, footerY + 8, { align: 'center' });
        doc.setFont('helvetica', 'normal');
        doc.setFontSize(7);
        doc.text('globalmart.id', pageWidth * 0.825, footerY + 12.5, { align: 'center' });
      };

      drawTemplate();
      let failedImages = 0;

      for (let i = 0; i < selectedProducts.length; i++) {
        const indexOnPage = i % itemsPerPdfPage;
        if (i > 0 && indexOnPage === 0) {
          doc.addPage();
          drawTemplate();
        }

        const colIdx = indexOnPage % cols;
        const rowIdx = Math.floor(indexOnPage / cols);
        const x = marginSide + colIdx * (cellWidth + spacingX);
        const y = marginTop + rowIdx * (cellHeight + spacingY);
        const p = selectedProducts[i];

        setProgressText(`Memproses ${i + 1}/${selectedProducts.length}: ${p.sku}`);

        // Frame
        doc.setDrawColor(37, 99, 235);
        doc.setLineWidth(0.4);
        doc.roundedRect(x, y, imageBoxWidth, imageBoxHeight, 2, 2, 'S');

        const imgId = p.fotoProdukId || p.gambarStoryId;
        if (imgId && imgId !== '-') {
          try {
            const b64 = await loadDriveImageForPdf(imgId);
            doc.addImage(b64, 'JPEG', x + 0.8, y + 0.8, imageBoxWidth - 1.6, imageBoxHeight - 1.6, undefined, 'FAST');
          } catch (imgErr) {
            failedImages++;
            console.warn(`Gagal memuat gambar produk ${p.sku}:`, imgErr);
            doc.setTextColor(148, 163, 184);
            doc.setFontSize(cols <= 2 ? 9 : 6);
            doc.setFont('helvetica', 'bold');
            doc.text('No Image', x + imageBoxWidth / 2, y + imageBoxHeight / 2, { align: 'center' });
          }
        } else {
          doc.setTextColor(148, 163, 184);
          doc.setFontSize(cols <= 2 ? 9 : 6);
          doc.setFont('helvetica', 'bold');
          doc.text('No Image', x + imageBoxWidth / 2, y + imageBoxHeight / 2, { align: 'center' });
        }

        // Name
        const nameFontSize = cols <= 2 ? 9.5 : cols <= 4 ? 7 : 5.5;
        doc.setFont('helvetica', 'bold');
        doc.setFontSize(nameFontSize);
        doc.setTextColor(15, 23, 42);
        const fullLabel = `[${p.sku}] ${p.nama}`;
        const lines = (doc.splitTextToSize(fullLabel, cellWidth) as string[]).slice(0, 2);
        const textStartY = y + imageBoxHeight + (cols <= 4 ? 4 : 3);
        doc.text(lines, x, textStartY);

        let curY = textStartY + lines.length * (nameFontSize * 0.42) + 1;

        if (showInfoUnit && p.infoUnit) {
          doc.setFont('helvetica', 'bold');
          doc.setFontSize(cols <= 2 ? 7 : 5.5);
          doc.setTextColor(146, 64, 14);
          const infoLines = (doc.splitTextToSize(p.infoUnit, cellWidth) as string[]).slice(0, 1);
          doc.text(infoLines, x, curY);
          curY += 3.2;
        }

        if (pdfPrice !== 'none') {
          const pricing = getProductPricing(p);
          if (pricing.hasPromo) {
            doc.setFont('helvetica', 'normal');
            doc.setFontSize(cols <= 2 ? 7.5 : 5.5);
            doc.setTextColor(148, 163, 184);
            const origText = `Rp ${formatNumber(pricing.originalPrice)}`;
            doc.text(origText, x, curY);
            const tw = doc.getTextWidth(origText);
            doc.setDrawColor(148, 163, 184);
            doc.line(x, curY - 0.7, x + tw, curY - 0.7);
            doc.setTextColor(220, 38, 38);
            doc.setFont('helvetica', 'bold');
            doc.text(pricing.promoLabel, x + tw + 2, curY);
            curY += cols <= 2 ? 4 : 3;
          }

          doc.setFont('helvetica', 'bold');
          doc.setFontSize(cols <= 2 ? 10.5 : cols <= 4 ? 8 : 6);
          doc.setTextColor(220, 38, 38);
          const unitSuffix = p.unit && p.unit !== '-' ? ` / ${p.unit}` : '';
          doc.text(`Rp ${formatNumber(pricing.finalPrice)}${unitSuffix}`, x, curY);
        }
      }

      const finalName = (customName || pdfFileName || 'Katalog_GlobalMart').trim().replace(/\.pdf$/i, '');
      doc.save(`${finalName}.pdf`);
      if (failedImages > 0) {
        showToast(
          `PDF "${finalName}.pdf" diunduh (${failedImages} gambar gagal dimuat — cek izin/koneksi).`,
          'error'
        );
      } else {
        showToast(`PDF Katalog "${finalName}.pdf" berhasil diunduh!`, 'success');
      }
    } catch (err) {
      console.error(err);
      showToast('Gagal membuat file PDF katalog.', 'error');
    } finally {
      setIsGenerating(false);
      setProgressText('');
    }
  };

  return (
    <div className="grid grid-cols-1 lg:grid-cols-12 gap-5 lg:gap-6 animate-fadeIn">
      {/* Left: Catalog Filter & Product Grid */}
      <div className="lg:col-span-8 flex flex-col gap-4">
        {/* Controls Card */}
        <div className="bg-white rounded-2xl border border-gray-200 shadow-2xs p-3 sm:p-4 space-y-3 relative z-40">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div className="flex items-center gap-2">
              <div className="bg-blue-100 text-blue-700 p-1.5 rounded-lg">
                <BookOpen className="w-4 h-4" />
              </div>
              <div>
                <h2 className="font-extrabold text-sm text-slate-900">Buat Katalog PDF (Mode Penjual)</h2>
                <p className="text-[11px] text-slate-500">Pilih produk, atur harga/promo, lalu pratinjau &amp; unduh PDF A4</p>
              </div>
            </div>

            <span className="inline-flex items-center gap-1 px-2.5 py-1 rounded-lg bg-blue-50 text-blue-700 border border-blue-200 text-xs font-bold">
              Foto Produk (1:1)
            </span>
          </div>

          <div className="flex flex-col sm:flex-row gap-2">
            <SearchWithSuggestions
              value={searchTerm}
              onChange={(val) => {
                setSearchTerm(val);
                setCurrentPage(1);
              }}
              products={products}
              categories={availableCategories}
              brands={availableBrands}
              placeholder="Cari nama, SKU, merk, kategori, variasi..."
              inputClassName="w-full pl-8 pr-8 py-1.5 text-xs font-medium bg-slate-50 border border-slate-200 rounded-lg focus:bg-white focus:border-blue-500 outline-none"
              getPrice={(p) => {
                const t = tiers[p.id] || globalPriceTier;
                return t === 'custom' ? customPrices[p.id] || 0 : p.harga[t] || 0;
              }}
              showStock={true}
              onSelectCategory={(cat) => {
                setSelectedCategory(cat);
                setCurrentPage(1);
              }}
              onSelectBrand={(brand) => {
                setSelectedBrand(brand);
                setCurrentPage(1);
              }}
              onSelectProduct={(p) => {
                toggleSelect(p.id);
              }}
              onQuickAction={(p) => toggleSelect(p.id)}
              quickActionLabel="Pilih"
              selectedProductIds={selectedSet}
              recentStorageKey="gm_recent_searches_catalog"
            />

            <select
              value={selectedCategory}
              onChange={(e) => {
                setSelectedCategory(e.target.value);
                setCurrentPage(1);
              }}
              className="text-xs bg-white border border-slate-200 rounded-lg py-1.5 px-2 outline-none cursor-pointer"
            >
              <option value="">Kategori: Semua</option>
              {availableCategories.map((c) => (
                <option key={c} value={c}>{c}</option>
              ))}
            </select>

            <select
              value={selectedBrand}
              onChange={(e) => {
                setSelectedBrand(e.target.value);
                setCurrentPage(1);
              }}
              className="text-xs bg-white border border-slate-200 rounded-lg py-1.5 px-2 outline-none cursor-pointer"
            >
              <option value="">Merk: Semua</option>
              {availableBrands.map((b) => (
                <option key={b} value={b}>{b}</option>
              ))}
            </select>

            <select
              value={stockFilter}
              onChange={(e) => {
                setStockFilter(e.target.value as 'all' | 'available' | 'out');
                setCurrentPage(1);
              }}
              className="text-xs bg-white border border-slate-200 rounded-lg py-1.5 px-2 outline-none cursor-pointer"
            >
              <option value="available">Stok Tersedia</option>
              <option value="all">Semua Stok</option>
              <option value="out">Stok Habis</option>
            </select>
          </div>

          <div className="flex flex-wrap items-center justify-between gap-2 text-[11px] pt-1 border-t border-slate-100">
            <div className="flex items-center gap-2 flex-wrap">
              <button
                type="button"
                onClick={selectAllFiltered}
                className="px-2.5 py-1 rounded-lg bg-blue-50 hover:bg-blue-100 text-blue-700 font-bold border border-blue-200 cursor-pointer"
              >
                Pilih Semua ({filteredProducts.length})
              </button>
              {selectedIds.length > 0 && (
                <button
                  type="button"
                  onClick={clearSelection}
                  className="px-2.5 py-1 rounded-lg bg-red-50 hover:bg-red-100 text-red-600 font-bold border border-red-200 cursor-pointer flex items-center gap-1"
                >
                  <Trash2 className="w-3 h-3" /> Kosongkan ({selectedIds.length})
                </button>
              )}
            </div>
            <label className="inline-flex items-center gap-1.5 font-bold text-slate-700 cursor-pointer">
              <input
                type="checkbox"
                checked={onlySelected}
                onChange={(e) => {
                  setOnlySelected(e.target.checked);
                  setCurrentPage(1);
                }}
                className="rounded accent-blue-600"
              />
              <span>Hanya yang terpilih</span>
            </label>
          </div>
        </div>

        {/* Product Grid */}
        <div className="bg-white rounded-2xl border border-gray-100 shadow-sm p-3 sm:p-4">
          {paginatedProducts.length === 0 ? (
            <div className="py-16 text-center text-slate-400">
              <ImageIcon className="w-12 h-12 mx-auto mb-2 text-slate-300" />
              <p className="text-sm font-medium">Tidak ada produk sesuai filter.</p>
            </div>
          ) : (
            <div className="grid grid-cols-2 sm:grid-cols-3 md:grid-cols-4 gap-3">
              {paginatedProducts.map((p) => {
                const isSelected = selectedSet.has(p.id);
                const imgId = p.fotoProdukId || p.gambarStoryId;
                const thumbUrl = imgId && imgId !== '-'
                  ? getGoogleDriveThumbnail(imgId, 320)
                  : 'https://placehold.co/320x320/f8fafc/94a3b8?text=No+Image';
                const targetDate = p.lastUpdateFoto;
                const isNew = isNewUpdate(targetDate);
                const effectiveTier = tiers[p.id] || globalPriceTier;
                const promoType = promoTypes[p.id] || 'none';
                const promoValue = promoValues[p.id] || 0;

                return (
                  <div
                    key={p.id}
                    className={`rounded-xl border transition-all flex flex-col overflow-hidden ${
                      isSelected
                        ? 'border-blue-500 bg-blue-50/30 ring-1 ring-blue-400 shadow-sm'
                        : 'border-slate-200 bg-white hover:shadow-sm'
                    }`}
                  >
                    {/* Thumbnail */}
                    <div
                      className="relative bg-slate-50 cursor-pointer overflow-hidden aspect-square"
                      onClick={() => toggleSelect(p.id)}
                    >
                      <img
                        src={thumbUrl}
                        alt={p.nama}
                        loading="lazy"
                        referrerPolicy="no-referrer"
                        className="w-full h-full object-contain"
                        onError={(e) => {
                          (e.target as HTMLImageElement).src = 'https://placehold.co/320x320/f8fafc/94a3b8?text=No+Image';
                        }}
                      />

                      {/* Select indicator */}
                      <button
                        type="button"
                        onClick={(e) => {
                          e.stopPropagation();
                          toggleSelect(p.id);
                        }}
                        className={`absolute top-1.5 left-1.5 p-1 rounded-lg shadow-xs cursor-pointer ${
                          isSelected ? 'bg-blue-600 text-white' : 'bg-white/90 text-slate-500'
                        }`}
                      >
                        {isSelected ? <CheckSquare className="w-4 h-4" /> : <Square className="w-4 h-4" />}
                      </button>

                      {/* Zoom button */}
                      <button
                        type="button"
                        onClick={(e) => {
                          e.stopPropagation();
                          setLightboxProduct(p);
                        }}
                        className="absolute top-1.5 right-1.5 p-1 rounded-lg bg-white/90 text-slate-600 hover:bg-white shadow-xs cursor-pointer"
                        title="Lihat ukuran penuh"
                      >
                        <Eye className="w-3.5 h-3.5" />
                      </button>

                      {isNew && (
                        <span className="absolute bottom-1.5 left-1.5 inline-flex items-center gap-0.5 bg-amber-400 text-amber-950 text-[8px] font-black px-1.5 py-0.5 rounded animate-pulse-fast">
                          <Sparkles className="w-2.5 h-2.5" /> BARU
                        </span>
                      )}
                    </div>

                    {/* Details & pricing controls */}
                    <div className="p-2 flex-1 flex flex-col gap-1.5">
                      <span className="text-[9px] font-bold text-blue-700 bg-blue-50 px-1.5 py-0.5 rounded w-fit">
                        {p.sku}
                      </span>
                      <p className="text-[11px] font-bold text-slate-800 line-clamp-2 leading-tight">
                        {p.nama}
                      </p>

                      <div className="mt-auto space-y-1 pt-1">
                        <select
                          value={effectiveTier}
                          onChange={(e) =>
                            setTiers((prev) => ({
                              ...prev,
                              [p.id]: e.target.value as 'eceran' | 'grosir' | 'partai' | 'custom',
                            }))
                          }
                          className="w-full text-[10px] font-bold border border-slate-200 rounded-md py-1 px-1.5 bg-slate-50 outline-none cursor-pointer"
                        >
                          <option value="eceran">Ecr: {formatRupiah(p.harga.eceran)}</option>
                          <option value="grosir">Grs: {formatRupiah(p.harga.grosir)}</option>
                          <option value="partai">Prt: {formatRupiah(p.harga.partai)}</option>
                          <option value="custom">Custom</option>
                        </select>

                        {effectiveTier === 'custom' && (
                          <input
                            type="number"
                            inputMode="numeric"
                            value={customPrices[p.id] || ''}
                            onChange={(e) =>
                              setCustomPrices((prev) => ({
                                ...prev,
                                [p.id]: parseInt(e.target.value, 10) || 0,
                              }))
                            }
                            placeholder="Harga custom"
                            className="w-full text-[10px] font-bold border border-slate-200 rounded-md py-1 px-1.5 outline-none"
                          />
                        )}

                        <div className="flex gap-1">
                          <select
                            value={promoType}
                            onChange={(e) =>
                              setPromoTypes((prev) => ({
                                ...prev,
                                [p.id]: e.target.value as 'none' | 'percent' | 'strikethrough',
                              }))
                            }
                            className="flex-1 text-[9px] font-semibold border border-slate-200 rounded-md py-0.5 px-1 bg-white outline-none cursor-pointer"
                          >
                            <option value="none">Tanpa Promo</option>
                            <option value="percent">Diskon %</option>
                            <option value="strikethrough">Harga Coret</option>
                          </select>
                          {promoType !== 'none' && (
                            <input
                              type="number"
                              inputMode="numeric"
                              value={promoValue || ''}
                              onChange={(e) =>
                                setPromoValues((prev) => ({
                                  ...prev,
                                  [p.id]: parseInt(e.target.value, 10) || 0,
                                }))
                              }
                              placeholder={promoType === 'percent' ? '%' : 'Rp'}
                              className="w-14 text-[9px] font-bold border border-slate-200 rounded-md py-0.5 px-1 outline-none"
                            />
                          )}
                        </div>
                      </div>
                    </div>
                  </div>
                );
              })}
            </div>
          )}

          {/* Pagination */}
          {totalPages > 1 && (
            <div className="mt-5 pt-4 border-t border-slate-100 flex items-center justify-between text-xs text-slate-600">
              <span>
                Halaman <strong>{currentPage}</strong> / {totalPages}
              </span>
              <div className="flex items-center gap-1.5">
                <button
                  type="button"
                  disabled={currentPage <= 1}
                  onClick={() => setCurrentPage((p) => Math.max(1, p - 1))}
                  className="p-2 rounded-lg bg-slate-50 border border-slate-200 disabled:opacity-40 cursor-pointer"
                >
                  <ChevronLeft className="w-4 h-4" />
                </button>
                <button
                  type="button"
                  disabled={currentPage >= totalPages}
                  onClick={() => setCurrentPage((p) => Math.min(totalPages, p + 1))}
                  className="p-2 rounded-lg bg-slate-50 border border-slate-200 disabled:opacity-40 cursor-pointer"
                >
                  <ChevronRight className="w-4 h-4" />
                </button>
              </div>
            </div>
          )}
        </div>
      </div>

      {/* Right: PDF Settings Panel */}
      <div className="lg:col-span-4">
        <div className="bg-white rounded-2xl border border-slate-200 shadow-sm lg:sticky lg:top-6 overflow-hidden">
          <div className="p-4 border-b border-slate-100 bg-slate-50 flex items-center justify-between">
            <div className="flex items-center gap-2">
              <div className="bg-blue-100 text-blue-700 p-1.5 rounded-lg">
                <Printer className="w-4 h-4" />
              </div>
              <h3 className="font-extrabold text-sm text-slate-900">Pengaturan Katalog PDF</h3>
            </div>
            <span className="bg-blue-600 text-white text-xs font-extrabold px-2 py-0.5 rounded-full">
              {selectedIds.length}
            </span>
          </div>

          <div className="p-4 space-y-4">
            <div>
              <label className="block text-xs font-bold text-slate-700 mb-1">Layout Grid (A4)</label>
              <select
                value={pdfGrid}
                onChange={(e) => setPdfGrid(e.target.value)}
                className="w-full text-xs font-bold border border-slate-200 rounded-xl py-2 px-3 bg-white outline-none cursor-pointer"
              >
                <option value="2x2">2 × 2 (4 produk / halaman)</option>
                <option value="3x3">3 × 3 (9 produk / halaman)</option>
                <option value="4x4">4 × 4 (16 produk / halaman)</option>
                <option value="5x5">5 × 5 (25 produk / halaman)</option>
              </select>
            </div>

            <div>
              <label className="block text-xs font-bold text-slate-700 mb-1">Tampilan Harga di PDF</label>
              <select
                value={pdfPrice}
                onChange={(e) => setPdfPrice(e.target.value)}
                className="w-full text-xs font-bold border border-slate-200 rounded-xl py-2 px-3 bg-white outline-none cursor-pointer"
              >
                <option value="active">Sesuai Pilihan Tiap Produk</option>
                <option value="eceran">Semua Harga Eceran</option>
                <option value="grosir">Semua Harga Grosir</option>
                <option value="partai">Semua Harga Partai</option>
                <option value="none">Sembunyikan Harga</option>
              </select>
            </div>

            <label className="flex items-center justify-between gap-2 p-2.5 rounded-xl bg-slate-50 border border-slate-200 cursor-pointer">
              <span className="text-xs font-bold text-slate-700">Tampilkan Info Unit di PDF</span>
              <input
                type="checkbox"
                checked={showInfoUnit}
                onChange={(e) => setShowInfoUnit(e.target.checked)}
                className="w-4 h-4 accent-blue-600 rounded"
              />
            </label>

            {selectedProducts.length > 0 && (
              <div className="bg-slate-50 border border-slate-200 rounded-xl p-2.5 space-y-1.5 max-h-52 overflow-y-auto custom-scrollbar">
                <div className="text-[10px] font-bold text-slate-500 uppercase tracking-wider px-1">
                  Daftar Terpilih ({previewPages.length} hal A4)
                </div>
                {selectedProducts.map((p) => (
                  <div
                    key={p.id}
                    className="flex items-center justify-between gap-2 bg-white border border-slate-100 rounded-lg px-2 py-1.5"
                  >
                    <div className="min-w-0 flex-1">
                      <p className="text-[11px] font-bold text-slate-800 truncate">{p.nama}</p>
                      <p className="text-[9px] text-slate-500">{p.sku}</p>
                    </div>
                    <button
                      type="button"
                      onClick={() => toggleSelect(p.id)}
                      className="text-slate-400 hover:text-red-500 p-1 cursor-pointer shrink-0"
                    >
                      <X className="w-3.5 h-3.5" />
                    </button>
                  </div>
                ))}
              </div>
            )}

            <div className="space-y-2 pt-2 border-t border-slate-100">
              <button
                type="button"
                disabled={selectedProducts.length === 0 || isGenerating}
                onClick={() => {
                  setPreviewPage(0);
                  setPreviewOpen(true);
                }}
                className="active-tap w-full py-2.5 rounded-xl border border-blue-200 bg-blue-50 hover:bg-blue-100 text-blue-700 font-bold text-xs flex items-center justify-center gap-1.5 disabled:opacity-40 cursor-pointer"
              >
                <Eye className="w-4 h-4" />
                <span>Pratinjau A4</span>
              </button>

              <button
                type="button"
                disabled={selectedProducts.length === 0 || isGenerating}
                onClick={openNameModal}
                className="active-tap w-full py-3 rounded-xl bg-blue-600 hover:bg-blue-700 text-white font-extrabold text-xs flex items-center justify-center gap-1.5 shadow-md shadow-blue-500/20 disabled:opacity-40 cursor-pointer"
              >
                <Download className="w-4 h-4" />
                <span>{isGenerating ? progressText || 'Membuat PDF...' : `Unduh PDF (${selectedProducts.length} Produk)`}</span>
              </button>
            </div>
          </div>
        </div>
      </div>

      {/* Preview A4 Modal */}
      {previewOpen && (
        <div
          className="fixed inset-0 z-[140] bg-slate-900/80 backdrop-blur-sm flex items-center justify-center p-4"
          onClick={(e) => {
            if (e.target === e.currentTarget) setPreviewOpen(false);
          }}
        >
          <div className="bg-white rounded-2xl shadow-2xl w-full max-w-4xl max-h-[92vh] flex flex-col overflow-hidden">
            <div className="px-5 py-3.5 border-b border-slate-100 bg-slate-50 flex items-center justify-between">
              <div className="flex items-center gap-2">
                <Eye className="w-5 h-5 text-blue-600" />
                <h3 className="font-extrabold text-slate-900 text-sm">Pratinjau PDF Katalog (A4)</h3>
              </div>
              <button
                type="button"
                onClick={() => setPreviewOpen(false)}
                className="p-1.5 rounded-full text-slate-400 hover:text-slate-700 hover:bg-slate-200 cursor-pointer"
              >
                <X className="w-5 h-5" />
              </button>
            </div>

            <div className="flex-1 overflow-y-auto p-5 bg-slate-100 flex flex-col items-center gap-4">
              {previewPages.length > 0 && (
                <div className="w-full max-w-[460px] aspect-[210/297] bg-white rounded-lg shadow-xl border border-slate-300 flex flex-col justify-between overflow-hidden">
                  {/* Simulated Header */}
                  <div className="h-[9.5%] bg-[#0c4ca3] border-b-[3px] border-[#ffe000] relative flex items-center justify-end px-[5%]">
                    <div className="absolute top-0 left-0 w-[29%] h-[112%] bg-[#ffe000] rounded-br-xl shadow-md flex flex-col justify-center pl-[2.5%] pr-[1%]">
                      <div className="text-[#dc143c] font-black text-[9px] leading-none">GLOBAL MART</div>
                      <div className="text-[#0c4ca3] font-extrabold text-[4.5px] leading-none mt-1">ALAT TULIS KANTOR &amp; SEKOLAH</div>
                    </div>
                    <div className="text-white font-extrabold tracking-[0.2em] text-[10px]">KATALOG PRODUK</div>
                  </div>

                  {/* Grid */}
                  <div className="flex-1 p-[4%]">
                    <div
                      className="grid w-full h-full gap-2"
                      style={{
                        gridTemplateColumns: `repeat(${cols}, minmax(0, 1fr))`,
                        gridTemplateRows: `repeat(${rows}, minmax(0, 1fr))`,
                      }}
                    >
                      {(previewPages[previewPage] || []).map((p) => {
                        const imgId = p.fotoProdukId || p.gambarStoryId;
                        const imgUrl = imgId && imgId !== '-' ? getGoogleDriveThumbnail(imgId, 240) : '';
                        const pricing = getProductPricing(p);
                        return (
                          <div key={p.id} className="flex flex-col h-full overflow-hidden">
                            <div className="flex-1 border border-blue-600 rounded bg-slate-50 flex items-center justify-center overflow-hidden min-h-0">
                              {imgUrl ? (
                                <img
                                  src={imgUrl}
                                  alt={p.nama}
                                  referrerPolicy="no-referrer"
                                  className="max-w-full max-h-full object-contain"
                                />
                              ) : (
                                <span className="text-[8px] text-slate-400 font-bold">No Image</span>
                              )}
                            </div>
                            <div className="mt-0.5 leading-tight">
                              <div className="font-bold text-slate-900 line-clamp-1" style={{ fontSize: cols <= 2 ? '8px' : '5.5px' }}>
                                [{p.sku}] {p.nama}
                              </div>
                              {pdfPrice !== 'none' && (
                                <div className="font-extrabold text-red-600" style={{ fontSize: cols <= 2 ? '9px' : '6px' }}>
                                  {pricing.hasPromo && (
                                    <span className="text-slate-400 line-through font-normal mr-1">
                                      Rp {formatNumber(pricing.originalPrice)}
                                    </span>
                                  )}
                                  Rp {formatNumber(pricing.finalPrice)}
                                </div>
                              )}
                            </div>
                          </div>
                        );
                      })}
                    </div>
                  </div>

                  {/* Footer */}
                  <div className="h-[8%] flex">
                    <div className="w-[65%] bg-[#ffe000] flex items-center justify-around px-2 text-[6px] font-extrabold text-slate-900">
                      <span className="inline-flex items-center gap-0.5"><Check className="w-2 h-2" /> ORIGINAL</span>
                      <span className="inline-flex items-center gap-0.5"><Check className="w-2 h-2" /> BERSAHABAT</span>
                      <span className="inline-flex items-center gap-0.5"><Check className="w-2 h-2" /> TERPERCAYA</span>
                    </div>
                    <div className="w-[35%] bg-[#0c4ca3] text-white flex flex-col items-center justify-center">
                      <span className="font-black italic text-[8px]">#PASTILEBIHPUAS</span>
                      <span className="text-[6px] opacity-80">globalmart.id</span>
                    </div>
                  </div>
                </div>
              )}

              <div className="flex items-center gap-3 bg-white px-4 py-2 rounded-xl border border-slate-200">
                <button
                  type="button"
                  disabled={previewPage === 0}
                  onClick={() => setPreviewPage((p) => Math.max(0, p - 1))}
                  className="p-1.5 rounded-lg border border-slate-200 disabled:opacity-40 cursor-pointer"
                >
                  <ChevronLeft className="w-4 h-4" />
                </button>
                <span className="text-xs font-bold text-slate-700">
                  Halaman {previewPage + 1} / {previewPages.length}
                </span>
                <button
                  type="button"
                  disabled={previewPage >= previewPages.length - 1}
                  onClick={() => setPreviewPage((p) => Math.min(previewPages.length - 1, p + 1))}
                  className="p-1.5 rounded-lg border border-slate-200 disabled:opacity-40 cursor-pointer"
                >
                  <ChevronRight className="w-4 h-4" />
                </button>
              </div>
            </div>

            <div className="px-5 py-3.5 border-t border-slate-100 bg-white flex justify-end gap-2">
              <button
                type="button"
                onClick={() => setPreviewOpen(false)}
                className="px-4 py-2 rounded-xl border border-slate-200 text-xs font-bold text-slate-600 hover:bg-slate-50 cursor-pointer"
              >
                Tutup
              </button>
              <button
                type="button"
                onClick={() => {
                  setPreviewOpen(false);
                  openNameModal();
                }}
                className="px-5 py-2 rounded-xl bg-blue-600 hover:bg-blue-700 text-white text-xs font-extrabold flex items-center gap-1.5 cursor-pointer"
              >
                <Download className="w-4 h-4" /> Unduh PDF
              </button>
            </div>
          </div>
        </div>
      )}

      {/* PDF File Name Modal */}
      {nameModalOpen && (
        <div
          className="fixed inset-0 z-[150] bg-slate-900/70 backdrop-blur-sm flex items-center justify-center p-4"
          onClick={(e) => {
            if (e.target === e.currentTarget) setNameModalOpen(false);
          }}
        >
          <form
            onSubmit={(e) => {
              e.preventDefault();
              if (!pdfFileName.trim()) {
                showToast('Nama file tidak boleh kosong.', 'error');
                return;
              }
              setNameModalOpen(false);
              generatePDF(pdfFileName);
            }}
            className="bg-white rounded-2xl shadow-2xl w-full max-w-md overflow-hidden"
          >
            <div className="px-5 py-4 border-b border-slate-100 flex items-center justify-between bg-slate-50">
              <h3 className="font-extrabold text-sm text-slate-900 flex items-center gap-2">
                <FileText className="w-4 h-4 text-blue-600" /> Nama File PDF Katalog
              </h3>
              <button
                type="button"
                onClick={() => setNameModalOpen(false)}
                className="text-slate-400 hover:text-slate-700 cursor-pointer"
              >
                <X className="w-5 h-5" />
              </button>
            </div>
            <div className="p-5 space-y-3">
              <div className="relative">
                <input
                  type="text"
                  value={pdfFileName}
                  onChange={(e) => setPdfFileName(e.target.value)}
                  placeholder="Contoh: Katalog_GlobalMart"
                  autoFocus
                  className="w-full text-sm font-semibold border border-slate-200 rounded-xl py-2.5 pl-3 pr-12 outline-none focus:border-blue-500"
                />
                <span className="absolute right-3 top-1/2 -translate-y-1/2 text-xs font-bold text-slate-400">.pdf</span>
              </div>
              <div className="bg-blue-50 border border-blue-100 rounded-xl p-2.5 text-[11px] text-blue-800 flex items-start gap-2">
                <AlertCircle className="w-4 h-4 shrink-0 mt-0.5 text-blue-600" />
                <span>Total {selectedProducts.length} produk akan dicetak ke {previewPages.length} halaman A4.</span>
              </div>
              <div className="flex gap-2 pt-2">
                <button
                  type="button"
                  onClick={() => setNameModalOpen(false)}
                  className="flex-1 py-2.5 rounded-xl border border-slate-200 text-xs font-bold text-slate-600 hover:bg-slate-50 cursor-pointer"
                >
                  Batal
                </button>
                <button
                  type="submit"
                  className="flex-1 py-2.5 rounded-xl bg-blue-600 hover:bg-blue-700 text-white text-xs font-extrabold flex items-center justify-center gap-1.5 cursor-pointer"
                >
                  <Download className="w-4 h-4" /> Unduh PDF
                </button>
              </div>
            </div>
          </form>
        </div>
      )}

      {/* Lightbox Image Modal */}
      {lightboxProduct && (
        <div
          className="fixed inset-0 z-[160] bg-black/90 backdrop-blur-sm flex flex-col items-center justify-between p-4"
          onClick={(e) => {
            if (e.target === e.currentTarget) setLightboxProduct(null);
          }}
        >
          <div className="w-full max-w-3xl flex items-center justify-between text-white">
            <div>
              <p className="text-sm font-bold">{lightboxProduct.nama}</p>
              <p className="text-xs text-slate-400">SKU: {lightboxProduct.sku}</p>
            </div>
            <button
              type="button"
              onClick={() => setLightboxProduct(null)}
              className="p-2 rounded-full bg-white/10 hover:bg-white/20 cursor-pointer"
            >
              <X className="w-5 h-5" />
            </button>
          </div>
          <img
            src={getGoogleDriveThumbnail(
              lightboxProduct.fotoProdukId || lightboxProduct.gambarStoryId,
              960
            )}
            alt={lightboxProduct.nama}
            className="max-w-full max-h-[78vh] object-contain rounded-xl shadow-2xl"
          />
          <div className="h-4" />
        </div>
      )}
    </div>
  );
}

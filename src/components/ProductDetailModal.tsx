import { useState, useEffect } from 'react';
import { X, Image as ImageIcon, PlusCircle, StickyNote, Sparkles } from 'lucide-react';
import { Product, BuyerPriceMode } from '../types';
import { formatRupiah, getGoogleDriveThumbnail, parseGrosirThresholdFromInfoUnit } from '../utils/helpers';

interface ProductDetailModalProps {
  product: Product | null;
  onClose: () => void;
  onAddToCart: (id: string) => void;
  priceMode?: BuyerPriceMode;
  customPrice?: number;
  priceMarkup?: number;
  autoGrosirEnabled?: boolean;
  showStock?: boolean;
}

export default function ProductDetailModal({
  product,
  onClose,
  onAddToCart,
  priceMode = 'all',
  customPrice,
  priceMarkup = 0,
  autoGrosirEnabled = false,
  showStock = true
}: ProductDetailModalProps) {
  const [imgLoaded, setImgLoaded] = useState(false);
  const [imgError, setImgError] = useState(false);

  useEffect(() => {
    setImgLoaded(false);
    setImgError(false);
  }, [product]);

  if (!product) return null;

  const imgId = product.fotoProdukId || product.gambarStoryId;
  const imgUrl = getGoogleDriveThumbnail(imgId, 640);
  const totalStock = (product.stok.toko || 0) + (product.stok.gudang || 0);
  const grosirThreshold =
    (priceMode === 'all' || priceMode === 'eceran') &&
    autoGrosirEnabled &&
    product.harga.grosir > 0
      ? parseGrosirThresholdFromInfoUnit(product.infoUnit, product.unit)
      : null;
  const applyMarkup = (val: number) => (val > 0 ? val + Math.max(0, priceMarkup) : 0);
  const resolvedCustomPrice = applyMarkup(
    customPrice !== undefined && customPrice > 0 ? customPrice : product.harga.eceran
  );

  return (
    <div className="fixed inset-0 z-[120] flex items-center justify-center bg-gray-900/60 p-4 backdrop-blur-sm animate-fadeIn">
      <div className="bg-white rounded-3xl shadow-2xl w-full max-w-md overflow-hidden flex flex-col max-h-[92vh] transform transition-transform scale-100">
        <div className="p-4 border-b border-gray-100 flex justify-between items-center bg-gray-50/50">
          <h2 className="text-lg font-bold flex items-center gap-2 text-gray-800">
            <div className="bg-primary-100 text-primary-600 p-1.5 rounded-lg">
              <ImageIcon className="w-5 h-5" />
            </div>
            Detail &amp; Foto Produk
          </h2>
          <button onClick={onClose} className="text-gray-400 hover:text-gray-600 p-2 rounded-full transition-colors active-tap cursor-pointer">
            <X className="w-5 h-5" />
          </button>
        </div>

        <div className="p-6 overflow-y-auto flex-1 custom-scrollbar space-y-5">
          {/* Frame Foto Produk */}
          <div className="bg-gray-50 rounded-2xl overflow-hidden relative aspect-square flex items-center justify-center border border-gray-100 shadow-inner">
            {!imgLoaded && !imgError && (
              <div className="absolute animate-spin rounded-full h-10 w-10 border-4 border-gray-200 border-t-primary-500 z-10"></div>
            )}
            <img
              src={imgError ? 'https://placehold.co/600x600/f8fafc/94a3b8?text=Gambar+belum+tersedia' : imgUrl}
              alt="Foto Produk"
              className={`w-full h-full object-contain transition-opacity duration-300 ${imgLoaded ? 'opacity-100' : 'opacity-0'}`}
              onLoad={() => setImgLoaded(true)}
              onError={() => {
                setImgError(true);
                setImgLoaded(true);
              }}
            />
          </div>

          <div>
            <div className="flex items-center gap-2 flex-wrap">
              <span className="text-xs font-bold text-primary-700 bg-primary-50 px-2.5 py-1 rounded-md tracking-wider">
                {product.sku}
              </span>
              {product.variasi && (
                <span className="text-xs font-extrabold text-purple-700 bg-purple-50 px-2.5 py-1 rounded-md tracking-wider border border-purple-100">
                  Variasi: {product.variasi}
                </span>
              )}
              {showStock ? (
                <span className="text-xs font-semibold text-slate-600 bg-slate-100 px-2.5 py-1 rounded-md">
                  Stok Toko: {product.stok.toko} | Gudang: {product.stok.gudang}
                </span>
              ) : (
                <span className={`text-xs font-bold px-2.5 py-1 rounded-md ${
                  totalStock > 0
                    ? 'bg-emerald-50 text-emerald-700 border border-emerald-200'
                    : 'bg-red-50 text-red-600 border border-red-200'
                }`}>
                  {totalStock > 0 ? 'Tersedia' : 'Habis'}
                </span>
              )}
            </div>
            <h3 className="font-black text-xl text-gray-800 mt-2.5 leading-snug">
              {product.nama}
            </h3>
            <p className="text-xs text-gray-400 font-semibold mt-1.5 uppercase tracking-wide">
              {product.kategori || '-'} | {product.merk || '-'}
            </p>
            {product.infoUnit && (
              <div className="mt-3 bg-amber-50/80 border border-amber-200/60 p-3 rounded-2xl flex items-start gap-2.5">
                <div className="bg-amber-100 text-amber-700 p-1 rounded-lg shrink-0 mt-0.5">
                  <StickyNote className="w-4 h-4" />
                </div>
                <div>
                  <span className="text-[10px] font-extrabold text-amber-800 uppercase tracking-wider block">Info Unit</span>
                  <p className="text-xs font-bold text-amber-900 mt-0.5 whitespace-pre-line leading-relaxed">{product.infoUnit}</p>
                </div>
              </div>
            )}
            {grosirThreshold && (
              <div className="mt-2.5 bg-emerald-50 border border-emerald-200 p-2.5 rounded-xl flex items-center gap-2 text-xs text-emerald-800 font-bold">
                <Sparkles className="w-4 h-4 text-emerald-600 shrink-0" />
                <span>
                  Beli min. {grosirThreshold.minQty} {product.unit || grosirThreshold.targetUnit} otomatis harga Grosir ({formatRupiah(applyMarkup(product.harga.grosir))})
                </span>
              </div>
            )}
          </div>

          {/* Detail List Harga (mengikuti mode harga link pembeli) */}
          {priceMode === 'all' ? (
            <div className="grid grid-cols-3 gap-3 bg-gray-50/80 p-4 rounded-2xl border border-gray-100">
              <div className="text-center">
                <span className="text-[10px] font-bold text-gray-400 uppercase tracking-wider">Eceran</span>
                <p className="text-sm font-black text-gray-800 mt-0.5">
                  {formatRupiah(applyMarkup(product.harga.eceran))}
                  {product.unit && <span className="text-[11px] font-bold text-gray-600">/{product.unit}</span>}
                </p>
              </div>
              <div className="text-center border-x border-gray-200/80">
                <span className="text-[10px] font-bold text-gray-400 uppercase tracking-wider">Grosir</span>
                <p className="text-sm font-black text-gray-800 mt-0.5">
                  {formatRupiah(applyMarkup(product.harga.grosir))}
                  {product.unit && <span className="text-[11px] font-bold text-gray-600">/{product.unit}</span>}
                </p>
              </div>
              <div className="text-center">
                <span className="text-[10px] font-bold text-gray-400 uppercase tracking-wider">Partai</span>
                <p className="text-sm font-black text-gray-800 mt-0.5">
                  {formatRupiah(applyMarkup(product.harga.partai))}
                  {product.unit && <span className="text-[11px] font-bold text-gray-600">/{product.unit}</span>}
                </p>
              </div>
            </div>
          ) : priceMode === 'custom' ? (
            <div className="bg-primary-50/60 p-4 rounded-2xl border border-primary-100 text-center">
              <span className="text-[10px] font-bold text-primary-700 uppercase tracking-wider">
                Harga Khusus
              </span>
              <p className="text-xl font-black text-slate-900 mt-1">
                {formatRupiah(resolvedCustomPrice)}
                {product.unit && <span className="text-xs font-bold text-slate-600"> / {product.unit}</span>}
              </p>
            </div>
          ) : (
            <div className="bg-primary-50/60 p-4 rounded-2xl border border-primary-100 text-center">
              <span className="text-[10px] font-bold text-primary-700 uppercase tracking-wider">
                Harga {priceMode === 'eceran' ? 'Eceran' : priceMode === 'grosir' ? 'Grosir' : 'Partai'}
              </span>
              <p className="text-xl font-black text-slate-900 mt-1">
                {formatRupiah(applyMarkup(product.harga[priceMode]))}
                {product.unit && <span className="text-xs font-bold text-slate-600"> / {product.unit}</span>}
              </p>
            </div>
          )}
        </div>

        <div className="p-5 bg-white border-t border-gray-100 flex gap-3">
          <button
            onClick={() => {
              onAddToCart(product.id);
              onClose();
            }}
            className="active-tap flex-1 py-3.5 bg-primary-400 hover:bg-primary-500 text-primary-900 font-bold rounded-xl flex items-center justify-center gap-2 shadow-lg shadow-primary-400/30 text-sm cursor-pointer"
          >
            <PlusCircle className="w-5 h-5" /> Tambah Keranjang
          </button>
          <button
            onClick={onClose}
            className="active-tap px-5 py-3.5 bg-gray-50 border border-gray-200 rounded-xl font-semibold text-gray-500 hover:bg-gray-100 hover:text-gray-700 text-sm cursor-pointer"
          >
            Tutup
          </button>
        </div>
      </div>
    </div>
  );
}

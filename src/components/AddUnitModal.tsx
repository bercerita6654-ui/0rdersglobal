import { useState, useEffect } from 'react';
import { X, Package, Boxes, Minus, Plus, Sparkles } from 'lucide-react';
import { Product } from '../types';
import {
  UnitAddOption,
  formatRupiah,
  getGoogleDriveThumbnail,
  parseGrosirThresholdFromInfoUnit,
} from '../utils/helpers';

interface AddUnitModalProps {
  product: Product | null;
  options: UnitAddOption[];
  baseUnitPrice: number;
  grosirUnitPrice?: number;
  baseTierLabel: string;
  autoGrosirEnabled: boolean;
  canUpgradeToGrosir: boolean;
  existingCartQty: number;
  onClose: () => void;
  onSelect: (productId: string, qtyToAdd: number, label: string) => void;
}

export default function AddUnitModal({
  product,
  options,
  baseUnitPrice,
  grosirUnitPrice,
  baseTierLabel,
  autoGrosirEnabled,
  canUpgradeToGrosir,
  existingCartQty,
  onClose,
  onSelect,
}: AddUnitModalProps) {
  const [multiplier, setMultiplier] = useState(1);

  useEffect(() => {
    setMultiplier(1);
  }, [product?.id]);

  if (!product || options.length === 0) return null;

  const imgId = product.fotoProdukId || product.gambarStoryId;
  const imgUrl = getGoogleDriveThumbnail(imgId, 200);
  const grosirThreshold =
    autoGrosirEnabled && canUpgradeToGrosir && product.harga.grosir > 0
      ? parseGrosirThresholdFromInfoUnit(product.infoUnit, product.unit)
      : null;

  return (
    <div
      className="fixed inset-0 z-[125] flex items-center justify-center bg-slate-900/60 p-4 backdrop-blur-sm animate-fadeIn"
      onClick={(e) => {
        if (e.target === e.currentTarget) onClose();
      }}
    >
      <div className="bg-white rounded-3xl shadow-2xl border border-slate-200 w-full max-w-sm overflow-hidden">
        {/* Header */}
        <div className="px-4 py-3.5 border-b border-slate-100 bg-slate-50/80 flex items-center justify-between gap-2">
          <div className="flex items-center gap-2 min-w-0">
            <div className="bg-primary-100 text-primary-700 p-1.5 rounded-xl shrink-0">
              <Boxes className="w-4 h-4" />
            </div>
            <div className="min-w-0">
              <h3 className="font-extrabold text-sm text-slate-900 truncate">Pilih Satuan Tambah</h3>
              <p className="text-[10px] text-slate-500 font-medium truncate">
                Tambah cepat sesuai Info Unit
              </p>
            </div>
          </div>
          <button
            type="button"
            onClick={onClose}
            className="p-1.5 rounded-full text-slate-400 hover:text-slate-700 hover:bg-slate-200/70 transition-colors cursor-pointer shrink-0"
            aria-label="Tutup"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        {/* Product info */}
        <div className="p-4 space-y-4">
          <div className="flex items-center gap-3">
            <div className="w-14 h-14 rounded-xl bg-slate-50 border border-slate-200 overflow-hidden shrink-0 flex items-center justify-center">
              <img
                src={imgUrl}
                alt={product.nama}
                className="w-full h-full object-contain"
                referrerPolicy="no-referrer"
                onError={(e) => {
                  (e.target as HTMLImageElement).src =
                    'https://placehold.co/120x120/f8fafc/94a3b8?text=Foto';
                }}
              />
            </div>
            <div className="min-w-0 flex-1">
              <span className="inline-block text-[9px] font-bold text-primary-700 bg-primary-50 px-1.5 py-0.5 rounded mb-1">
                {product.sku}
              </span>
              <h4 className="font-bold text-xs text-slate-800 leading-snug line-clamp-2">
                {product.nama}
              </h4>
              {product.infoUnit && (
                <p className="inline-block mt-1 text-[10px] font-bold bg-amber-50 text-amber-900 border border-amber-200/80 px-1.5 py-0.5 rounded">
                  {product.infoUnit}
                </p>
              )}
            </div>
          </div>

          {/* Multiplier stepper */}
          <div className="flex items-center justify-between bg-slate-50 border border-slate-200 rounded-xl px-3 py-2">
            <div>
              <span className="text-xs font-bold text-slate-700 block">Jumlah Paket / Satuan</span>
              <span className="text-[10px] text-slate-500">Kalikan opsi pilihan di bawah</span>
            </div>
            <div className="flex items-center gap-1.5">
              <button
                type="button"
                onClick={() => setMultiplier((m) => Math.max(1, m - 1))}
                className="active-tap w-8 h-8 rounded-lg bg-white border border-slate-200 flex items-center justify-center text-slate-600 hover:bg-slate-100 cursor-pointer"
                aria-label="Kurangi"
              >
                <Minus className="w-3.5 h-3.5" />
              </button>
              <input
                type="number"
                inputMode="numeric"
                min={1}
                value={multiplier}
                onFocus={(e) => e.target.select()}
                onChange={(e) => {
                  const val = parseInt(e.target.value, 10);
                  setMultiplier(Number.isFinite(val) && val > 0 ? Math.min(999, val) : 1);
                }}
                className="w-12 text-center text-sm font-black bg-white border border-slate-200 rounded-lg py-1 text-slate-900 outline-none focus:ring-2 focus:ring-primary-400"
              />
              <button
                type="button"
                onClick={() => setMultiplier((m) => Math.min(999, m + 1))}
                className="active-tap w-8 h-8 rounded-lg bg-white border border-slate-200 flex items-center justify-center text-slate-600 hover:bg-slate-100 cursor-pointer"
                aria-label="Tambah"
              >
                <Plus className="w-3.5 h-3.5" />
              </button>
            </div>
          </div>

          {/* Unit options */}
          <div className="space-y-2">
            {options.map((opt) => {
              const totalAddQty = opt.qty * multiplier;
              const projectedTotalQty = existingCartQty + totalAddQty;
              const willGetAutoGrosir = Boolean(
                grosirThreshold && projectedTotalQty >= grosirThreshold.minQty
              );
              const unitPrice = willGetAutoGrosir
                ? grosirUnitPrice ?? product.harga.grosir
                : baseUnitPrice;
              const estSubtotal = unitPrice * totalAddQty;
              const displayLabel = `${multiplier} ${opt.unitName}`;

              return (
                <button
                  key={opt.unitName}
                  type="button"
                  onClick={() => {
                    onSelect(product.id, totalAddQty, displayLabel);
                    onClose();
                  }}
                  className={`active-tap w-full p-3.5 rounded-2xl border-2 text-left transition-all cursor-pointer flex items-center justify-between gap-3 ${
                    opt.isBulk
                      ? 'border-primary-300 bg-primary-50/70 hover:bg-primary-100/80 hover:border-primary-400'
                      : 'border-slate-200 bg-white hover:bg-slate-50 hover:border-slate-300'
                  }`}
                >
                  <div className="flex items-center gap-2.5 min-w-0">
                    <div
                      className={`p-2 rounded-xl shrink-0 ${
                        opt.isBulk
                          ? 'bg-primary-400 text-primary-950'
                          : 'bg-slate-100 text-slate-600'
                      }`}
                    >
                      {opt.isBulk ? <Boxes className="w-4 h-4" /> : <Package className="w-4 h-4" />}
                    </div>
                    <div className="min-w-0">
                      <div className="flex items-center gap-1.5 flex-wrap">
                        <span className="font-extrabold text-sm text-slate-900">
                          {displayLabel}
                        </span>
                        {willGetAutoGrosir && (
                          <span className="inline-flex items-center gap-0.5 text-[9px] font-bold bg-emerald-100 text-emerald-800 px-1.5 py-0.5 rounded">
                            <Sparkles className="w-2.5 h-2.5" /> Auto Grosir
                          </span>
                        )}
                      </div>
                      <span className="text-[11px] font-semibold text-slate-500 block">
                        {opt.isBulk
                          ? `Tambah ${totalAddQty.toLocaleString('id-ID')} ${product.unit || ''}`
                          : opt.detailText}
                      </span>
                    </div>
                  </div>
                  <div className="text-right shrink-0">
                    <span className="font-black text-xs text-slate-900 block">
                      {formatRupiah(estSubtotal)}
                    </span>
                    <span className="text-[9px] font-semibold text-slate-500 block">
                      {willGetAutoGrosir ? 'Grosir' : baseTierLabel} @ {formatRupiah(unitPrice)}
                    </span>
                  </div>
                </button>
              );
            })}
          </div>

          <button
            type="button"
            onClick={onClose}
            className="active-tap w-full py-2.5 rounded-xl bg-slate-100 hover:bg-slate-200 text-slate-600 font-bold text-xs cursor-pointer transition-colors"
          >
            Batal
          </button>
        </div>
      </div>
    </div>
  );
}

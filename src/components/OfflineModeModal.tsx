import React from 'react';
import {
  X,
  Wifi,
  WifiOff,
  CloudOff,
  RefreshCw,
  Database,
  CheckCircle2,
  ToggleLeft,
  ToggleRight,
  Clock,
  Info,
} from 'lucide-react';
import { PWAInstallButton } from './PWAInstallButton';

interface OfflineModeModalProps {
  isOpen: boolean;
  onClose: () => void;
  isOnline: boolean;
  forceOfflineMode: boolean;
  onToggleForceOffline: () => void;
  cachedProductCount: number;
  offlineSavedAt: string;
  isSyncing: boolean;
  onSyncNow: () => void;
  hasBuyerCatalogCached: boolean;
  isBuyerMode: boolean;
}

export const OfflineModeModal: React.FC<OfflineModeModalProps> = ({
  isOpen,
  onClose,
  isOnline,
  forceOfflineMode,
  onToggleForceOffline,
  cachedProductCount,
  offlineSavedAt,
  isSyncing,
  onSyncNow,
  hasBuyerCatalogCached,
  isBuyerMode,
}) => {
  if (!isOpen) return null;

  const isEffectiveOffline = !isOnline || forceOfflineMode;

  return (
    <div
      className="fixed inset-0 z-[150] flex items-center justify-center bg-slate-900/60 p-3 sm:p-4 backdrop-blur-xs animate-fadeIn"
      onClick={(e) => {
        if (e.target === e.currentTarget) onClose();
      }}
    >
      <div className="bg-white rounded-3xl shadow-2xl border border-slate-200 w-full max-w-md overflow-hidden flex flex-col max-h-[90vh]">
        {/* Header */}
        <div className="px-5 py-4 border-b border-slate-100 bg-slate-50/90 flex items-center justify-between gap-3">
          <div className="flex items-center gap-2.5 min-w-0">
            <div
              className={`p-2 rounded-xl shrink-0 ${
                isEffectiveOffline
                  ? 'bg-amber-100 text-amber-700'
                  : 'bg-emerald-100 text-emerald-700'
              }`}
            >
              {forceOfflineMode ? (
                <CloudOff className="w-5 h-5" />
              ) : isOnline ? (
                <Wifi className="w-5 h-5" />
              ) : (
                <WifiOff className="w-5 h-5" />
              )}
            </div>
            <div className="min-w-0">
              <h2 className="font-extrabold text-slate-900 text-sm sm:text-base truncate">
                Koneksi &amp; Mode Offline
              </h2>
              <p className="text-[11px] text-slate-500 font-medium truncate">
                Tetap bisa bekerja meski internet mati
              </p>
            </div>
          </div>
          <button
            type="button"
            onClick={onClose}
            className="p-2 rounded-full text-slate-400 hover:text-slate-700 hover:bg-slate-200/70 transition-colors cursor-pointer"
            aria-label="Tutup"
          >
            <X className="w-5 h-5" />
          </button>
        </div>

        {/* Body */}
        <div className="p-5 space-y-4 overflow-y-auto custom-scrollbar">
          {/* Live status banner */}
          <div
            className={`rounded-2xl border p-3.5 flex items-start gap-3 ${
              forceOfflineMode
                ? 'bg-amber-50 border-amber-200 text-amber-900'
                : isOnline
                  ? 'bg-emerald-50 border-emerald-200 text-emerald-900'
                  : 'bg-rose-50 border-rose-200 text-rose-900'
            }`}
          >
            <span
              className={`w-2.5 h-2.5 rounded-full mt-1.5 shrink-0 ${
                forceOfflineMode
                  ? 'bg-amber-500'
                  : isOnline
                    ? 'bg-emerald-500'
                    : 'bg-rose-500 animate-pulse'
              }`}
            />
            <div className="text-xs leading-relaxed">
              <p className="font-extrabold text-sm">
                {forceOfflineMode
                  ? 'Mode Offline Manual Aktif'
                  : isOnline
                    ? 'Terhubung ke Internet (Online)'
                    : 'Internet Terputus (Otomatis Offline)'}
              </p>
              <p className="mt-0.5 opacity-90">
                {forceOfflineMode
                  ? 'Aplikasi menggunakan data produk tersimpan di perangkat ini dan tidak melakukan muat ulang otomatis.'
                  : isOnline
                    ? 'Data produk otomatis disimpan ke perangkat agar siap dipakai kapan saja saat internet mati.'
                    : 'Jangan khawatir — aplikasi otomatis memakai data produk terakhir yang sudah tersimpan.'}
              </p>
            </div>
          </div>

          {/* Toggle Manual Offline Mode */}
          <div className="rounded-2xl border border-slate-200 bg-slate-50/70 p-4 space-y-2">
            <div className="flex items-center justify-between gap-3">
              <div>
                <p className="text-xs font-extrabold text-slate-900">
                  Aktifkan Mode Offline
                </p>
                <p className="text-[11px] text-slate-500 mt-0.5">
                  Pakai data tersimpan di HP/komputer tanpa menarik data online
                </p>
              </div>
              <button
                type="button"
                onClick={onToggleForceOffline}
                className="shrink-0 cursor-pointer active-tap"
                aria-label="Toggle Mode Offline"
              >
                {forceOfflineMode ? (
                  <ToggleRight className="w-10 h-10 text-amber-500" />
                ) : (
                  <ToggleLeft className="w-10 h-10 text-slate-400" />
                )}
              </button>
            </div>
          </div>

          {/* Cached Data Summary */}
          <div className="rounded-2xl border border-slate-200 bg-white p-4 space-y-2.5">
            <div className="flex items-center gap-2 text-xs font-extrabold text-slate-800">
              <Database className="w-4 h-4 text-primary-600" />
              <span>Data Tersimpan di Perangkat</span>
            </div>

            <div className="grid grid-cols-2 gap-2.5">
              <div className="bg-slate-50 rounded-xl p-2.5 border border-slate-100">
                <span className="text-[10px] font-bold text-slate-400 uppercase tracking-wider block">
                  Jumlah Produk
                </span>
                <span className="text-base font-black text-slate-900">
                  {cachedProductCount.toLocaleString('id-ID')}
                </span>
              </div>
              <div className="bg-slate-50 rounded-xl p-2.5 border border-slate-100">
                <span className="text-[10px] font-bold text-slate-400 uppercase tracking-wider block">
                  Status Siap Offline
                </span>
                <span className="inline-flex items-center gap-1 text-xs font-extrabold text-emerald-700 mt-1">
                  <CheckCircle2 className="w-3.5 h-3.5" />
                  {cachedProductCount > 0 ? 'Siap Dipakai' : 'Belum Ada'}
                </span>
              </div>
            </div>

            <div className="flex items-center gap-1.5 text-[11px] text-slate-600 font-medium pt-0.5">
              <Clock className="w-3.5 h-3.5 text-slate-400 shrink-0" />
              <span>
                Terakhir disimpan:{' '}
                <strong className="text-slate-800">
                  {offlineSavedAt || 'Belum pernah tersimpan'}
                </strong>
              </span>
            </div>

            {isBuyerMode && (
              <div className="flex items-center gap-1.5 text-[11px] text-slate-600 font-medium">
                <CheckCircle2
                  className={`w-3.5 h-3.5 shrink-0 ${
                    hasBuyerCatalogCached ? 'text-emerald-600' : 'text-slate-300'
                  }`}
                />
                <span>
                  Akses link pembeli:{' '}
                  <strong className="text-slate-800">
                    {hasBuyerCatalogCached ? 'Tersimpan offline' : 'Belum tersimpan'}
                  </strong>
                </span>
              </div>
            )}

            <button
              type="button"
              onClick={onSyncNow}
              disabled={isSyncing || !isOnline || forceOfflineMode}
              className="active-tap w-full mt-1 py-2.5 px-3 rounded-xl bg-slate-900 hover:bg-slate-800 disabled:bg-slate-200 disabled:text-slate-400 text-white text-xs font-bold flex items-center justify-center gap-2 transition-colors cursor-pointer disabled:cursor-not-allowed"
            >
              <RefreshCw className={`w-3.5 h-3.5 ${isSyncing ? 'spin-slow' : ''}`} />
              <span>
                {isSyncing
                  ? 'Menyimpan Data Terbaru...'
                  : forceOfflineMode
                    ? 'Matikan Mode Offline untuk Perbarui'
                    : !isOnline
                      ? 'Menunggu Koneksi Internet'
                      : 'Perbarui & Simpan Data Offline'}
              </span>
            </button>
          </div>

          {/* Install PWA */}
          <PWAInstallButton variant="full" />

          {/* Helpful note */}
          <div className="rounded-xl bg-sky-50 border border-sky-200/80 p-3 flex items-start gap-2 text-[11px] text-sky-900 leading-relaxed">
            <Info className="w-4 h-4 text-sky-600 shrink-0 mt-0.5" />
            <p>
              Saat offline, Anda tetap bisa mencari produk, scan barcode, tambah ke keranjang, simpan riwayat, dan download Excel (.xlsx). Foto produk yang pernah dibuka juga otomatis tersimpan sementara.
            </p>
          </div>
        </div>
      </div>
    </div>
  );
};

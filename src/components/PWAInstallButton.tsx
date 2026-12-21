import React, { useState } from 'react';
import { Download, Smartphone, X } from 'lucide-react';
import { usePWAInstall } from '../hooks/usePWAInstall';

interface PWAInstallButtonProps {
  variant?: 'compact' | 'full';
}

export const PWAInstallButton: React.FC<PWAInstallButtonProps> = ({ variant = 'full' }) => {
  const { isInstallable, isInstalled, isIOS, install } = usePWAInstall();
  const [showIOSGuide, setShowIOSGuide] = useState(false);

  if (isInstalled) {
    return null;
  }

  if (isInstallable) {
    return (
      <button
        type="button"
        onClick={install}
        className={
          variant === 'compact'
            ? 'active-tap flex items-center gap-1 font-bold bg-primary-400 hover:bg-primary-500 text-primary-950 p-1.5 sm:px-3 sm:py-1.5 rounded-full shadow-2xs border border-primary-500/40 transition-colors cursor-pointer text-xs sm:text-sm'
            : 'active-tap w-full flex items-center justify-center gap-2 rounded-xl bg-primary-400 hover:bg-primary-500 text-primary-950 font-extrabold px-4 py-2.5 text-sm shadow-sm transition-colors cursor-pointer'
        }
        title="Install aplikasi Global Mart agar bisa dibuka offline seperti aplikasi HP"
      >
        <Download className="w-4 h-4 shrink-0" />
        <span className={variant === 'compact' ? 'hidden sm:inline' : ''}>
          {variant === 'compact' ? 'Install' : 'Install Aplikasi (Bisa Offline)'}
        </span>
      </button>
    );
  }

  if (isIOS) {
    return (
      <>
        <button
          type="button"
          onClick={() => setShowIOSGuide(true)}
          className={
            variant === 'compact'
              ? 'active-tap flex items-center gap-1 font-bold bg-white text-gray-700 p-1.5 sm:px-3 sm:py-1.5 rounded-full shadow-2xs border border-gray-200 hover:bg-gray-50 transition-colors cursor-pointer text-xs'
              : 'active-tap w-full flex items-center justify-center gap-2 rounded-xl border border-slate-200 bg-white hover:bg-slate-50 px-4 py-2.5 text-xs font-bold text-slate-700 transition-colors cursor-pointer'
          }
          title="Cara install di iPhone / iPad"
        >
          <Smartphone className="w-4 h-4 shrink-0 text-primary-600" />
          <span className={variant === 'compact' ? 'hidden sm:inline' : ''}>
            {variant === 'compact' ? 'Install' : 'Install di iPhone / iPad'}
          </span>
        </button>

        {showIOSGuide && (
          <div className="fixed inset-0 z-[220] flex items-center justify-center bg-slate-900/60 p-4 backdrop-blur-xs">
            <div className="w-full max-w-sm rounded-2xl bg-white p-5 shadow-2xl border border-slate-200 space-y-3">
              <div className="flex items-center justify-between">
                <h3 className="text-base font-extrabold text-slate-900">Install di iPhone / iPad</h3>
                <button
                  type="button"
                  onClick={() => setShowIOSGuide(false)}
                  className="p-1.5 rounded-full text-slate-400 hover:text-slate-700 hover:bg-slate-100 cursor-pointer"
                >
                  <X className="w-4 h-4" />
                </button>
              </div>
              <ol className="text-sm text-slate-600 space-y-2 list-decimal list-inside leading-relaxed">
                <li>
                  Ketuk tombol <strong>Bagikan (Share)</strong> di bilah bawah Safari.
                </li>
                <li>
                  Gulir ke bawah lalu pilih <strong>Tambahkan ke Layar Utama (Add to Home Screen)</strong>.
                </li>
                <li>
                  Ketuk <strong>Tambah</strong>. Aplikasi siap dibuka meski tanpa internet.
                </li>
              </ol>
              <button
                type="button"
                onClick={() => setShowIOSGuide(false)}
                className="w-full rounded-xl bg-primary-400 hover:bg-primary-500 py-2.5 text-sm font-bold text-primary-950 cursor-pointer transition-colors"
              >
                Mengerti
              </button>
            </div>
          </div>
        )}
      </>
    );
  }

  return null;
};

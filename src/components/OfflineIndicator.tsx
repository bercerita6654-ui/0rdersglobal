import React from 'react';
import { WifiOff, CloudOff } from 'lucide-react';

interface OfflineIndicatorProps {
  isOnline: boolean;
  forceOfflineMode: boolean;
  onOpenSettings: () => void;
}

export const OfflineIndicator: React.FC<OfflineIndicatorProps> = ({
  isOnline,
  forceOfflineMode,
  onOpenSettings,
}) => {
  if (isOnline && !forceOfflineMode) return null;

  const isManual = forceOfflineMode;

  return (
    <button
      type="button"
      onClick={onOpenSettings}
      className="fixed bottom-20 lg:bottom-4 left-3 sm:left-4 z-[55] flex items-center gap-2 rounded-full bg-amber-500 hover:bg-amber-600 text-white px-3.5 py-2 text-xs font-bold shadow-lg border border-amber-400/50 transition-colors active-tap cursor-pointer"
      title="Klik untuk mengatur Mode Offline"
    >
      {isManual ? (
        <CloudOff className="w-3.5 h-3.5 shrink-0" />
      ) : (
        <WifiOff className="w-3.5 h-3.5 shrink-0 animate-pulse" />
      )}
      <span>
        {isManual && !isOnline
          ? 'Mode Offline — Tidak ada internet'
          : isManual
            ? 'Mode Offline Aktif — Data tersimpan'
            : 'Offline — Menggunakan data tersimpan'}
      </span>
    </button>
  );
};

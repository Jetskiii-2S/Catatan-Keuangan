import { RefreshCw, X } from 'lucide-react';
import { useRegisterSW } from 'virtual:pwa-register/react';

export function PwaUpdateBanner() {
  const {
    needRefresh: [needRefresh, setNeedRefresh],
    updateServiceWorker,
  } = useRegisterSW();

  if (!needRefresh) return null;

  return (
    <div className="fixed bottom-20 md:bottom-5 right-4 left-4 md:left-auto md:w-96 z-50 p-4 rounded-2xl bg-slate-900 dark:bg-slate-800 text-white shadow-xl border border-slate-700 flex items-start gap-3">
      <RefreshCw className="w-5 h-5 text-teal-400 shrink-0 mt-0.5" />
      <div className="flex-1 min-w-0 space-y-2">
        <p className="text-sm font-bold leading-snug">
          Versi baru aplikasi tersedia
        </p>
        <p className="text-xs text-slate-300">
          Perbarui untuk mendapatkan perbaikan terbaru. Data lokal Anda tetap aman dan tidak terhapus.
        </p>
        <div className="flex items-center gap-2 pt-0.5">
          <button
            type="button"
            onClick={() => updateServiceWorker(true)}
            className="px-3.5 py-1.5 rounded-xl bg-teal-600 hover:bg-teal-500 text-white text-xs font-semibold transition"
          >
            Perbarui Sekarang
          </button>
          <button
            type="button"
            onClick={() => setNeedRefresh(false)}
            className="px-3 py-1.5 rounded-xl bg-slate-800 hover:bg-slate-700 text-slate-300 text-xs font-medium"
          >
            Nanti
          </button>
        </div>
      </div>
      <button
        type="button"
        onClick={() => setNeedRefresh(false)}
        aria-label="Tutup pemberitahuan"
        className="p-1 text-slate-400 hover:text-white"
      >
        <X className="w-4 h-4" />
      </button>
    </div>
  );
}

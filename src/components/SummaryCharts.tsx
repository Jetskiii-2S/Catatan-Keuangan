import { useState } from 'react';
import { formatRupiah } from '../utils/currency';
import type { CategoryBreakdownItem, TrendBucket } from '../utils/summary';

function formatCompactRupiah(val: number): string {
  if (val >= 1_000_000_000) return `${(val / 1_000_000_000).toFixed(1).replace('.0', '')}M`;
  if (val >= 1_000_000) return `${(val / 1_000_000).toFixed(1).replace('.0', '')}jt`;
  if (val >= 1_000) return `${Math.round(val / 1_000)}rb`;
  return String(val);
}

export function CategoryExpenseChart({
  items,
  totalExpense,
}: {
  items: CategoryBreakdownItem[];
  totalExpense: number;
}) {
  return (
    <div className="bg-white dark:bg-slate-900 rounded-3xl border border-slate-200 dark:border-slate-800 p-5 space-y-4">
      <div className="flex items-center justify-between">
        <h3 className="font-bold text-base text-slate-900 dark:text-white">
          Pengeluaran per Kategori
        </h3>
        {totalExpense > 0 && (
          <span className="text-xs font-semibold text-slate-500 dark:text-slate-400">
            Total {formatRupiah(totalExpense)}
          </span>
        )}
      </div>

      {items.length === 0 ? (
        <div className="py-8 text-center">
          <p className="text-sm text-slate-500 dark:text-slate-400">
            Belum ada data pengeluaran pada periode dan filter ini.
          </p>
        </div>
      ) : (
        <div className="space-y-3.5">
          {items.map((item) => (
            <div key={item.key} className="space-y-1.5">
              <div className="flex items-center justify-between gap-2 text-xs sm:text-sm">
                <div className="flex items-center gap-2 min-w-0">
                  <span
                    className="w-3 h-3 rounded-full shrink-0"
                    style={{ backgroundColor: item.color }}
                  />
                  <span className="font-semibold text-slate-800 dark:text-slate-200 truncate">
                    {item.name}
                  </span>
                </div>
                <div className="flex items-center gap-2 shrink-0">
                  <span className="font-bold text-slate-900 dark:text-white">
                    {formatRupiah(item.amount)}
                  </span>
                  <span className="text-xs font-semibold text-slate-500 dark:text-slate-400 w-9 text-right">
                    {item.percentage}%
                  </span>
                </div>
              </div>

              <div className="h-2.5 w-full rounded-full bg-slate-100 dark:bg-slate-800 overflow-hidden">
                <div
                  className="h-full rounded-full transition-all duration-300"
                  style={{
                    width: `${Math.max(item.percentage, 3)}%`,
                    backgroundColor: item.color,
                  }}
                />
              </div>
            </div>
          ))}
        </div>
      )}
    </div>
  );
}

export function IncomeExpenseTrendChart({ buckets }: { buckets: TrendBucket[] }) {
  const [selectedIndex, setSelectedIndex] = useState<number | null>(null);

  const hasData = buckets.some((b) => b.income > 0 || b.expense > 0);
  const maxVal = Math.max(
    1,
    ...buckets.flatMap((b) => [b.income, b.expense])
  );

  const activeBucket =
    selectedIndex !== null ? buckets[selectedIndex] : null;

  return (
    <div className="bg-white dark:bg-slate-900 rounded-3xl border border-slate-200 dark:border-slate-800 p-5 space-y-4">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <h3 className="font-bold text-base text-slate-900 dark:text-white">
          Tren Pemasukan vs Pengeluaran
        </h3>
        <div className="flex items-center gap-3 text-xs font-semibold">
          <span className="flex items-center gap-1.5 text-emerald-600 dark:text-emerald-400">
            <span className="w-2.5 h-2.5 rounded-sm bg-emerald-500" />
            Masuk
          </span>
          <span className="flex items-center gap-1.5 text-rose-600 dark:text-rose-400">
            <span className="w-2.5 h-2.5 rounded-sm bg-rose-500" />
            Keluar
          </span>
        </div>
      </div>

      {!hasData ? (
        <div className="py-8 text-center">
          <p className="text-sm text-slate-500 dark:text-slate-400">
            Belum ada pemasukan maupun pengeluaran pada periode dan filter ini.
          </p>
        </div>
      ) : (
        <div className="space-y-3">
          {/* Detail bucket saat diklik/tap */}
          {activeBucket && (
            <div className="px-3.5 py-2 rounded-2xl bg-slate-50 dark:bg-slate-800/80 border border-slate-200 dark:border-slate-700 flex flex-wrap items-center justify-between gap-2 text-xs">
              <span className="font-bold text-slate-700 dark:text-slate-200">
                {activeBucket.label}
              </span>
              <div className="flex items-center gap-3">
                <span className="text-emerald-600 dark:text-emerald-400 font-semibold">
                  Masuk: {formatRupiah(activeBucket.income)}
                </span>
                <span className="text-rose-600 dark:text-rose-400 font-semibold">
                  Keluar: {formatRupiah(activeBucket.expense)}
                </span>
              </div>
            </div>
          )}

          {/* Area grafik bar responsif */}
          <div className="relative pt-2">
            {/* Garis referensi atas & tengah */}
            <div className="flex items-center justify-between text-[10px] text-slate-400 dark:text-slate-500 mb-1">
              <span>Maks: {formatCompactRupiah(maxVal)}</span>
              <span>Ketuk batang untuk detail</span>
            </div>

            <div className="h-44 flex items-end gap-1.5 sm:gap-2.5 border-b border-slate-200 dark:border-slate-800 pb-1">
              {buckets.map((bucket, idx) => {
                const incomePct =
                  bucket.income > 0 ? Math.max((bucket.income / maxVal) * 100, 4) : 0;
                const expensePct =
                  bucket.expense > 0 ? Math.max((bucket.expense / maxVal) * 100, 4) : 0;
                const isSelected = selectedIndex === idx;

                return (
                  <button
                    key={`${bucket.label}-${idx}`}
                    type="button"
                    onClick={() =>
                      setSelectedIndex((prev) => (prev === idx ? null : idx))
                    }
                    className={`flex-1 h-full flex flex-col justify-end items-center rounded-t-xl px-0.5 pt-2 transition ${
                      isSelected
                        ? 'bg-slate-100 dark:bg-slate-800/70'
                        : 'hover:bg-slate-50 dark:hover:bg-slate-800/40'
                    }`}
                  >
                    <div className="w-full flex-1 flex items-end justify-center gap-1">
                      <div
                        className="w-2.5 sm:w-4 rounded-t-md bg-emerald-500 dark:bg-emerald-400 transition-all duration-300"
                        style={{ height: `${incomePct}%` }}
                        title={`Masuk: ${formatRupiah(bucket.income)}`}
                      />
                      <div
                        className="w-2.5 sm:w-4 rounded-t-md bg-rose-500 dark:bg-rose-400 transition-all duration-300"
                        style={{ height: `${expensePct}%` }}
                        title={`Keluar: ${formatRupiah(bucket.expense)}`}
                      />
                    </div>
                  </button>
                );
              })}
            </div>

            {/* Label sumbu X */}
            <div className="flex gap-1.5 sm:gap-2.5 pt-1.5">
              {buckets.map((bucket, idx) => (
                <div
                  key={`lbl-${bucket.label}-${idx}`}
                  className="flex-1 text-center text-[10px] sm:text-xs font-medium text-slate-500 dark:text-slate-400 truncate"
                >
                  {bucket.label}
                </div>
              ))}
            </div>
          </div>
        </div>
      )}
    </div>
  );
}

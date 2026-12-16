/**
 * Mengubah epoch ms menjadi string "YYYY-MM-DDTHH:mm" sesuai zona waktu lokal untuk <input type="datetime-local">.
 */
export function toDateTimeLocalValue(timestamp: number): string {
  const d = new Date(timestamp);
  const pad = (n: number) => String(n).padStart(2, '0');
  const yyyy = d.getFullYear();
  const mm = pad(d.getMonth() + 1);
  const dd = pad(d.getDate());
  const hh = pad(d.getHours());
  const min = pad(d.getMinutes());
  return `${yyyy}-${mm}-${dd}T${hh}:${min}`;
}

/**
 * Mengubah nilai "YYYY-MM-DDTHH:mm" kembali ke epoch ms.
 */
export function fromDateTimeLocalValue(value: string): number {
  const parsed = new Date(value).getTime();
  return Number.isFinite(parsed) ? parsed : Date.now();
}

/**
 * Format waktu transaksi ke format ringkas berbahasa Indonesia, misal "16 Des 2026, 21:25".
 */
export function formatTransactionTime(timestamp: number): string {
  return new Intl.DateTimeFormat('id-ID', {
    day: 'numeric',
    month: 'short',
    year: 'numeric',
    hour: '2-digit',
    minute: '2-digit',
  }).format(new Date(timestamp));
}

/**
 * Format bilangan bulat Rupiah menjadi string seperti "Rp1.000.000" atau "-Rp50.000".
 */
export function formatRupiah(amount: number): string {
  const rounded = Math.trunc(Number.isFinite(amount) ? amount : 0);
  const absFormatted = Math.abs(rounded)
    .toString()
    .replace(/\B(?=(\d{3})+(?!\d))/g, '.');
  return rounded < 0 ? `-Rp${absFormatted}` : `Rp${absFormatted}`;
}

/**
 * Mengambil nilai integer non-negatif dari string input pengguna (menghapus titik/karakter non-digit).
 */
export function parseRupiahInput(raw: string): number {
  const digits = raw.replace(/[^\d]/g, '');
  if (!digits) return 0;
  return parseInt(digits, 10);
}

/**
 * Format input angka saat mengetik menjadi pemisah ribuan titik (tanpa awalan Rp).
 */
export function formatNumberInput(value: number | string): string {
  const num = typeof value === 'number' ? Math.trunc(value) : parseRupiahInput(value);
  if (num === 0) return '';
  return num.toString().replace(/\B(?=(\d{3})+(?!\d))/g, '.');
}

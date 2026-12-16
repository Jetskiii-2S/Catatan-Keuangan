import type {
  AllocationEntry,
  AllocationSnapshotItem,
  PriorityGroup,
  TargetItem,
  Transaction,
} from '../types/finance';

export interface TargetItemStats {
  item: TargetItem;
  collected: number;
  spent: number;
  shortfall: number;
  available: number;
  progressPercent: number;
}

export interface PriorityGroupSummary {
  group: PriorityGroup;
  items: TargetItemStats[];
  totalTarget: number;
  totalCollected: number;
  totalSpent: number;
}

/**
 * Membuat snapshot persentase kelompok prioritas berurutan untuk disimpan pada transaksi pemasukan.
 */
export function buildAllocationSnapshot(
  groups: PriorityGroup[]
): AllocationSnapshotItem[] {
  return [...groups]
    .sort((a, b) => a.priorityOrder - b.priorityOrder)
    .filter((g) => g.id !== undefined)
    .map((g) => ({
      groupId: g.id!,
      percentage: g.percentage,
    }));
}

/**
 * Menghitung pembagian awal nominal pemasukan ke kelompok prioritas.
 * Sisa pembulatan selalu masuk ke kelompok prioritas tertinggi (indeks 0).
 */
export function splitIncomeByPercentages(
  amount: number,
  orderedPercentages: { groupId: number; percentage: number }[]
): { groupId: number; share: number }[] {
  if (amount <= 0 || orderedPercentages.length === 0) return [];

  const shares = orderedPercentages.map((g) => ({
    groupId: g.groupId,
    share: Math.floor((amount * g.percentage) / 100),
  }));

  const sumFloors = shares.reduce((acc, s) => acc + s.share, 0);
  const remainder = amount - sumFloors;
  if (remainder > 0 && shares.length > 0) {
    shares[0].share += remainder;
  }

  return shares;
}

/**
 * Menghitung ulang seluruh alokasi virtual secara berurutan waktu dari semua transaksi pemasukan.
 * - Hanya pemasukan (bukan saldo awal, transfer, koreksi saldo, atau uang jalan) yang dialokasikan.
 * - Item dalam kelompok diisi sesuai sortOrder.
 * - Kelebihan dari kelompok yang sudah penuh atau tanpa item mengalir ke kelompok di bawahnya.
 * - Sisa terakhir masuk ke Dana Bebas (targetItemId: null).
 */
export function recalculateAllAllocations(
  transactions: Transaction[],
  priorityGroups: PriorityGroup[],
  targetItems: TargetItem[]
): Omit<AllocationEntry, 'id'>[] {
  const sortedGroups = [...priorityGroups].sort(
    (a, b) => a.priorityOrder - b.priorityOrder
  );

  // Kelompokkan targetItems berdasarkan groupId dan urutkan menurut sortOrder
  const itemsByGroup = new Map<number, TargetItem[]>();
  for (const item of targetItems) {
    const list = itemsByGroup.get(item.groupId) ?? [];
    list.push(item);
    itemsByGroup.set(item.groupId, list);
  }
  for (const list of itemsByGroup.values()) {
    list.sort((a, b) => a.sortOrder - b.sortOrder || (a.id ?? 0) - (b.id ?? 0));
  }

  // Filter & urutkan pemasukan secara kronologis (hanya yang ikut alokasi)
  const incomeTxs = transactions
    .filter(
      (tx) =>
        tx.type === 'income' &&
        tx.amount > 0 &&
        !tx.isTripAllowance &&
        tx.includeInAllocation !== false &&
        tx.id !== undefined
    )
    .sort((a, b) => {
      if (a.timestamp !== b.timestamp) return a.timestamp - b.timestamp;
      if (a.createdAt !== b.createdAt) return a.createdAt - b.createdAt;
      return (a.id ?? 0) - (b.id ?? 0);
    });

  const collectedByItem = new Map<number, number>();
  const entries: Omit<AllocationEntry, 'id'>[] = [];
  const now = Date.now();

  for (const tx of incomeTxs) {
    const snapshotValid =
      tx.allocationSnapshot &&
      tx.allocationSnapshot.length > 0 &&
      tx.allocationSnapshot.reduce((s, x) => s + x.percentage, 0) === 100;

    // Urutan kelompok mengikuti snapshot (atau kelompok saat ini jika belum ada snapshot)
    const activeOrder: { groupId: number; percentage: number }[] = snapshotValid
      ? tx.allocationSnapshot!
      : sortedGroups
          .filter((g) => g.id !== undefined)
          .map((g) => ({ groupId: g.id!, percentage: g.percentage }));

    const shares = splitIncomeByPercentages(tx.amount, activeOrder);

    let carryOver = 0;

    for (const { groupId, share } of shares) {
      let available = share + carryOver;
      carryOver = 0;

      if (available <= 0) continue;

      const groupItems = itemsByGroup.get(groupId) ?? [];
      for (const item of groupItems) {
        if (item.id === undefined) continue;
        const alreadyCollected = collectedByItem.get(item.id) ?? 0;
        const need = Math.max(0, item.targetAmount - alreadyCollected);
        if (need <= 0) continue;

        const alloc = Math.min(available, need);
        if (alloc > 0) {
          entries.push({
            transactionId: tx.id!,
            targetItemId: item.id,
            amount: alloc,
            createdAt: now,
          });
          collectedByItem.set(item.id, alreadyCollected + alloc);
          available -= alloc;
        }

        if (available === 0) break;
      }

      // Kelebihan (atau jika kelompok tanpa item) diteruskan ke kelompok berikutnya
      carryOver = available;
    }

    // Sisa terakhir masuk Dana Bebas
    if (carryOver > 0) {
      entries.push({
        transactionId: tx.id!,
        targetItemId: null,
        amount: carryOver,
        createdAt: now,
      });
    }
  }

  return entries;
}

/**
 * Menghitung ringkasan progres per kelompok & item serta total Dana Bebas.
 */
export function computeTargetSummary(
  priorityGroups: PriorityGroup[],
  targetItems: TargetItem[],
  allocationEntries: AllocationEntry[],
  transactions: Transaction[]
): {
  groups: PriorityGroupSummary[];
  freeFund: number;
  totalAllocated: number;
} {
  const collectedMap = new Map<number, number>();
  let freeFund = 0;
  let totalAllocated = 0;

  for (const entry of allocationEntries) {
    totalAllocated += entry.amount;
    if (entry.targetItemId === null) {
      freeFund += entry.amount;
    } else {
      collectedMap.set(
        entry.targetItemId,
        (collectedMap.get(entry.targetItemId) ?? 0) + entry.amount
      );
    }
  }

  // Hitung pengeluaran yang ditautkan ke item rencana ("terpakai")
  const spentMap = new Map<number, number>();
  for (const tx of transactions) {
    if (tx.type === 'expense' && tx.targetItemId !== undefined) {
      spentMap.set(
        tx.targetItemId,
        (spentMap.get(tx.targetItemId) ?? 0) + tx.amount
      );
    }
  }

  const sortedGroups = [...priorityGroups].sort(
    (a, b) => a.priorityOrder - b.priorityOrder
  );

  const groups: PriorityGroupSummary[] = sortedGroups.map((group) => {
    const items = targetItems
      .filter((item) => item.groupId === group.id)
      .sort((a, b) => a.sortOrder - b.sortOrder || (a.id ?? 0) - (b.id ?? 0))
      .map((item): TargetItemStats => {
        const collected =
          item.id !== undefined ? (collectedMap.get(item.id) ?? 0) : 0;
        const spent = item.id !== undefined ? (spentMap.get(item.id) ?? 0) : 0;
        const shortfall = Math.max(0, item.targetAmount - collected);
        const available = collected - spent;
        const progressPercent =
          item.targetAmount > 0
            ? Math.min(100, Math.round((collected / item.targetAmount) * 100))
            : 0;
        return {
          item,
          collected,
          spent,
          shortfall,
          available,
          progressPercent,
        };
      });

    return {
      group,
      items,
      totalTarget: items.reduce((s, i) => s + i.item.targetAmount, 0),
      totalCollected: items.reduce((s, i) => s + i.collected, 0),
      totalSpent: items.reduce((s, i) => s + i.spent, 0),
    };
  });

  return { groups, freeFund, totalAllocated };
}

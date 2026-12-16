import { db } from './database';
import { recalculateAllAllocations } from '../utils/allocation';

/**
 * Menghitung ulang dan menyinkronkan tabel allocationEntries di IndexedDB secara atomik.
 */
export async function syncAllocationsInDb(): Promise<void> {
  await db.transaction(
    'rw',
    [db.transactions, db.priorityGroups, db.targetItems, db.allocationEntries],
    async () => {
      const [transactions, groups, items] = await Promise.all([
        db.transactions.toArray(),
        db.priorityGroups.toArray(),
        db.targetItems.toArray(),
      ]);

      const newEntries = recalculateAllAllocations(transactions, groups, items);
      await db.allocationEntries.clear();
      if (newEntries.length > 0) {
        await db.allocationEntries.bulkAdd(newEntries);
      }
    }
  );
}

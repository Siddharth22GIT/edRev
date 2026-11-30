import mongoose from "mongoose";
import { EARNING_UNIQUE_INDEX, EarningsEntryModel } from "../models/index.js";

/**
 * One-time index changes that Mongoose can't make by itself (it never changes an existing index).
 * Safe to run on every start: each step checks first. Runs right after connecting (config/db.ts).
 */
export async function runIndexMigrations(): Promise<void> {
  try {
    // A6: the old unique index also counted REJECTED earnings, so a corrected resubmission got 409 forever.
    const collection = mongoose.connection.collection(EarningsEntryModel.collection.collectionName);
    const indexes = await collection.indexes().catch(() => [] as Array<{ name?: string }>);
    const old = "studentId_1_platformName_1_originalAmount_1_earningDate_1";
    if (indexes.some((i) => i.name === old)) {
      await collection.dropIndex(old);
      console.log(`🛠️ Index migration: dropped ${old} (rejected earnings may now be resubmitted).`);
    }
    if (!indexes.some((i) => i.name === EARNING_UNIQUE_INDEX)) await EarningsEntryModel.createIndexes();
  } catch (error) {
    console.warn("⚠️ Index migration skipped:", (error as Error).message);
  }
}

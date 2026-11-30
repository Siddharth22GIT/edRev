/**
 * B1 (docs/modules/demo-data.md): `npm run refresh-demo --workspace @edurev/api`
 *
 * Moves the dates of the demo records (by their ids from @edurev/mock-data) to today's relative dates: the three demo
 * opportunities, the demo bid, earning, proposal and exam blackout. Real users, sign-ups and anything created in the
 * app are never touched. Run it before a demo so nothing shows as months overdue.
 *
 * A database that isn't on this computer (for example Atlas) needs `--confirm`.
 */
import mongoose from "mongoose";
import { bids, blackouts, earnings, opportunities, proposals } from "@edurev/mock-data";
import { connectDB } from "../config/db.js";
import { BidModel, BlackoutPeriodModel, EarningsEntryModel, OpportunityModel, ProposalModel } from "../models/index.js";

async function main() {
  const uri = process.env.MONGODB_URI ?? "mongodb://127.0.0.1:27017/edurev";
  const local = /\/\/(127\.0\.0\.1|localhost)[:/]/.test(uri);
  if (!local && !process.argv.includes("--confirm")) {
    console.log("This database isn't on this computer. Run again with --confirm to refresh its demo records.");
    process.exitCode = 1;
    return;
  }
  if (!(await connectDB())) throw new Error("Could not connect to MongoDB. Check MONGODB_URI.");
  try {
    // Only the date fields change, so a demo opportunity that was allocated (or a bid that was decided) keeps its state
    const sets: Array<[string, mongoose.Model<any>, Array<Record<string, unknown> & { id: string }>, string[]]> = [
      ["opportunities", OpportunityModel, opportunities as never, ["deadline", "slaDeadline", "updatedAt"]],
      ["bids", BidModel, bids as never, ["createdAt"]],
      ["earnings", EarningsEntryModel, earnings as never, ["earningDate", "createdAt"]],
      ["proposals", ProposalModel, proposals as never, ["submittedAt"]],
      ["exam blackouts", BlackoutPeriodModel, blackouts as never, ["startDate", "endDate"]],
    ];
    for (const [label, model, rows, fields] of sets) {
      let changed = 0;
      for (const row of rows) {
        const dates = Object.fromEntries(fields.filter((f) => row[f] !== undefined).map((f) => [f, row[f]]));
        // A deleted demo record stays deleted
        const res = await model.updateOne({ id: row.id }, { $set: dates });
        changed += res.modifiedCount;
      }
      console.log(`✅ ${label}: dates refreshed on ${changed} of ${rows.length} demo records`);
    }
  } finally {
    await mongoose.disconnect();
  }
}

main().catch((err) => {
  console.error(`❌ ${(err as Error).message}`);
  process.exitCode = 1;
  void mongoose.disconnect();
});

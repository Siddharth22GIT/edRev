import { rankBidders, skillMatch, type Recommendation, type RecommendationInput } from "@edurev/types";
import { getDeliveryRecordService } from "./delivery.service.js";
import { getBidsForOpportunityService, getOpportunityByIdService } from "./opportunity.service.js";
import { checkSafeguardsService } from "./safeguard.service.js";
import { getStudentTrainingService } from "./student.service.js";
import { findStudent } from "./workload.js";

// E2 (docs/modules/bids-and-allocation.md §Recommendations): gathers, for every live bid, the facts the ranking uses
// (skills, delivery record, current load, price, safeguards) and ranks them with rankBidders(). Read-only.

const LIVE = ["SUBMITTED", "SHORTLISTED"];

export async function recommendationsService(opportunityId: string): Promise<Recommendation[] | null> {
  const opp = await getOpportunityByIdService(opportunityId);
  if (!opp) return null;
  const bids = (await getBidsForOpportunityService(opportunityId)).filter((b) => LIVE.includes(b.status));
  const inputs = await Promise.all(
    bids.map(async (bid): Promise<RecommendationInput | null> => {
      const student = await findStudent(bid.studentId);
      if (!student) return null;
      const [record, training, check] = await Promise.all([
        getDeliveryRecordService(bid.studentId),
        getStudentTrainingService(bid.studentId).catch(() => []),
        checkSafeguardsService(bid.studentId, opportunityId).catch(() => null),
      ]);
      const trained = training.filter((m) => m.status === "COMPLETED").map((m) => m.title);
      const match = skillMatch(student.skills ?? [], opp.skills ?? [], trained);
      return {
        studentId: student.id,
        studentName: student.name,
        skillPercent: match.percent,
        skillLabel: match.label,
        delivered: record.completed,
        onTime: record.onTime,
        activeProjects: record.active,
        proposedAmount: bid.proposedAmount,
        budget: opp.budget,
        blocks: check ? (check.eligible ? [] : check.reasons) : ["Safeguards couldn't be checked."],
        warnings: check?.warnings ?? [],
      };
    })
  );
  return rankBidders(inputs.filter((i): i is RecommendationInput => i !== null));
}

import type { Allocation, Badge, Opportunity, Portfolio, PortfolioDelivery } from "@edurev/types";
import { computeBadges } from "@edurev/types";
import { allocations as mockAllocations, opportunities as mockOpportunities } from "@edurev/mock-data";
import { isDbConnected } from "../config/db.js";
import { AllocationModel, OpportunityModel } from "../models/index.js";
import { getEarningsService } from "./earnings.service.js";
import { getStudentByIdService, getStudentTrainingService } from "./student.service.js";

/** Everything the badges and the portfolio need, gathered once (both data modes). */
async function gather(studentId: string) {
  const student = await getStudentByIdService(studentId);
  if (!student) return null;

  const allocations: Allocation[] = isDbConnected()
    ? await AllocationModel.find({ studentId, status: "COMPLETED" }).lean<Allocation[]>()
    : mockAllocations.filter((a) => a.studentId === studentId && a.status === "COMPLETED");
  const ids = allocations.map((a) => a.opportunityId);
  const opportunities: Opportunity[] = isDbConnected()
    ? ids.length
      ? await OpportunityModel.find({ id: { $in: ids } }).lean<Opportunity[]>()
      : []
    : mockOpportunities.filter((o) => ids.includes(o.id));
  const training = await getStudentTrainingService(studentId);
  const earnings = await getEarningsService(studentId);

  const onTime = allocations.filter((a) => a.onTime).length;
  const trainingConfirmed = training.filter((m) => m.status === "COMPLETED").length;
  const verifiedEarnings = earnings.filter((e) => e.verificationStatus === "VERIFIED").length;
  const badges = computeBadges({
    tier: student.tier,
    skillCount: student.skills?.length ?? 0,
    hasBio: Boolean(student.bio?.trim()),
    hasPhoto: Boolean(student.photoUrl),
    portfolioLinkCount: student.portfolioLinks?.length ?? 0,
    trainingConfirmed,
    deliveriesConfirmed: allocations.length,
    deliveriesOnTime: onTime,
    verifiedEarnings,
  });
  return { student, allocations, opportunities, onTime, trainingConfirmed, badges };
}

export async function getAchievementsService(studentId: string): Promise<Badge[] | null> {
  const data = await gather(studentId);
  return data ? data.badges : null;
}

export async function getPortfolioService(studentId: string): Promise<Portfolio | null> {
  const data = await gather(studentId);
  if (!data) return null;
  const { student, allocations, opportunities, onTime, trainingConfirmed, badges } = data;

  const deliveries: PortfolioDelivery[] = allocations
    .map((a) => {
      const opp = opportunities.find((o) => o.id === a.opportunityId);
      return {
        title: opp?.title ?? "Client project",
        client: opp?.client || undefined,
        category: opp?.category || undefined,
        skills: opp?.skills ?? [],
        deliveredAt: a.deliveredAt,
        onTime: Boolean(a.onTime),
      };
    })
    .sort((a, b) => String(b.deliveredAt ?? "").localeCompare(String(a.deliveredAt ?? "")));

  return {
    student: {
      id: student.id,
      name: student.name,
      initials: student.avatarInitials,
      photoUrl: student.photoUrl,
      bio: student.bio,
      program: student.program,
      course: student.course,
      year: student.year,
      tier: student.tier,
      skills: student.skills ?? [],
      links: (student.portfolioLinks ?? []).map((l) => ({ label: l.label, url: l.url })),
    },
    stats: {
      deliveriesConfirmed: allocations.length,
      onTimeRate: allocations.length ? Math.round((onTime / allocations.length) * 100) : 0,
      trainingConfirmed,
    },
    deliveries,
    badges,
  };
}

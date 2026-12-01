import { describe, it } from "node:test";
import assert from "node:assert";
import { computeSla, waitingForDecision, type Allocation, type AllocationSlaFields } from "@edurev/types";

// C5 (docs/modules/sla-and-delivery.md §C5): a request made in time protects the student while staff decide.

const due = "2026-11-20T18:00:00.000Z";
const now = new Date("2026-11-23T10:00:00.000Z"); // 3 days after the deadline
const base = (extra: Partial<Allocation & AllocationSlaFields> = {}): Allocation & AllocationSlaFields => ({
  opportunityId: "opp-c5",
  studentId: "stu-c5",
  allocatedBy: "Test",
  allocatedAt: "2026-11-01T10:00:00.000Z",
  status: "ALLOCATED",
  slaStartAt: "2026-11-01T10:00:00.000Z",
  slaDeadline: due,
  kickoffAt: "2026-11-01T12:00:00.000Z",
  milestones: [{ id: "m1", title: "Build" }],
  ...extra,
});

describe("Waiting for a decision (C5)", () => {
  it("a deadline passed with nothing pending is overdue", () => {
    assert.strictEqual(computeSla(base(), now).state, "OVERDUE");
  });

  it("an extension asked for before the deadline and not decided yet is 'waiting for a decision'", () => {
    const a = base({ extensions: [{ id: "x1", days: 3, reason: "Client late", requestedAt: "2026-11-19T09:00:00.000Z", status: "PENDING" }] });
    assert.strictEqual(waitingForDecision(a), "extension");
    const sla = computeSla(a, now);
    assert.strictEqual(sla.state, "WAITING_DECISION");
    assert.match(sla.reasons[0], /before the deadline/);
  });

  it("a request made after the deadline doesn't protect", () => {
    const a = base({ extensions: [{ id: "x1", days: 3, reason: "Late ask", requestedAt: "2026-11-21T09:00:00.000Z", status: "PENDING" }] });
    assert.strictEqual(waitingForDecision(a), null);
    assert.strictEqual(computeSla(a, now).state, "OVERDUE");
  });

  it("a rejected extension doesn't protect; a pending hand-back does", () => {
    assert.strictEqual(computeSla(base({ extensions: [{ id: "x1", days: 3, reason: "r", requestedAt: "2026-11-19T09:00:00.000Z", status: "REJECTED" }] }), now).state, "OVERDUE");
    const handBack = base({ handBack: { requestedAt: "2026-11-18T09:00:00.000Z", reason: "Fell ill" } });
    assert.strictEqual(waitingForDecision(handBack), "hand-back");
    assert.strictEqual(computeSla(handBack, now).state, "WAITING_DECISION");
  });

  it("paused still wins over everything", () => {
    const a = base({ pauses: [{ from: "2026-11-15T10:00:00.000Z", reason: "Exams", by: "Coordinator" }], extensions: [{ id: "x1", days: 3, reason: "r", requestedAt: "2026-11-19T09:00:00.000Z", status: "PENDING" }] });
    assert.strictEqual(computeSla(a, now).state, "PAUSED");
  });
});

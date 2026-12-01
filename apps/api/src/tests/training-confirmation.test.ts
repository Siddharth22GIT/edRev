import { after, before, describe, it } from "node:test";
import assert from "node:assert";
import type { Server } from "node:http";
import type { Student, TrainingModule } from "@edurev/types";
import { students as mockStudents, trainingModules as mockTraining } from "@edurev/mock-data";
import { isDbConnected } from "../config/db.js";
import { StudentModel, TrainingModuleModel } from "../models/index.js";
import { makeClient, startTestServer, stopTestServer } from "./helpers.js";

// A4 (docs/modules/onboarding-and-tiers.md §A4): a student asks, a mentor confirms. Only confirmed (COMPLETED)
// modules count toward training %, and so toward tier suggestions.

let server: Server;
let baseUrl = "";
const call = makeClient(() => baseUrl);
const MODULE = "tm4"; // Rohan's "Dashboarding", in progress in the demo data
let savedModule: TrainingModule | null = null;
let savedProgress: Pick<Student, "trainingProgress" | "progress"> | null = null;

const moduleNow = async () => (await call("GET", "/students/stu-202/training", { as: "coordinator" })).json.data.find((m: TrainingModule) => m.id === MODULE) as TrainingModule;
const progressNow = async () => (await call("GET", "/students/stu-202", { as: "coordinator" })).json.data.trainingProgress as number;

before(async () => {
  ({ server, baseUrl } = await startTestServer());
  if (isDbConnected()) {
    savedModule = await TrainingModuleModel.findOne({ studentId: "stu-202", id: MODULE }).lean<TrainingModule>();
    savedProgress = await StudentModel.findOne({ id: "stu-202" }, { trainingProgress: 1, progress: 1 }).lean<Student>();
  } else {
    savedModule = { ...mockTraining["stu-202"].find((m) => m.id === MODULE)! };
    const st = mockStudents.find((s) => s.id === "stu-202")!;
    savedProgress = { trainingProgress: st.trainingProgress, progress: st.progress };
  }
});
after(async () => {
  if (isDbConnected()) {
    if (savedModule) {
      const { _id, __v, createdAt, updatedAt, ...fields } = savedModule as any;
      await TrainingModuleModel.replaceOne({ studentId: "stu-202", id: MODULE }, { ...fields, studentId: "stu-202" });
    }
    if (savedProgress) await StudentModel.updateOne({ id: "stu-202" }, { $set: { trainingProgress: savedProgress.trainingProgress, progress: savedProgress.progress } });
  } else {
    const list = mockTraining["stu-202"];
    const i = list.findIndex((m) => m.id === MODULE);
    if (i >= 0 && savedModule) list[i] = savedModule;
    Object.assign(mockStudents.find((s) => s.id === "stu-202")!, savedProgress);
  }
  await stopTestServer(server);
});

describe("Training completion needs a mentor (A4)", () => {
  it("a student's 'complete' is a request: the module stays in progress and doesn't count yet", async () => {
    // Start from a known state: a mentor puts the module back to in progress (this also recalculates the %)
    assert.strictEqual((await call("PATCH", `/students/stu-202/training/${MODULE}`, { as: "coordinator", body: { status: "IN_PROGRESS" } })).status, 200);
    const before = await progressNow();
    const res = await call("PATCH", `/students/stu-202/training/${MODULE}`, { as: "studentA", body: { status: "COMPLETED" } });
    assert.strictEqual(res.status, 200);
    assert.strictEqual(res.json.outcome, "COMPLETION_REQUESTED");
    assert.match(res.json.message, /mentor/);
    const m = await moduleNow();
    assert.strictEqual(m.status, "IN_PROGRESS");
    assert.ok(m.completionRequestedAt);
    assert.strictEqual(await progressNow(), before, "no change until confirmed");
  });

  it("a mentor sends it back, or confirms it (who and when are recorded) and it counts", async () => {
    const back = await call("PATCH", `/students/stu-202/training/${MODULE}`, { as: "coordinator", body: { status: "IN_PROGRESS" } });
    assert.strictEqual(back.json.outcome, "SENT_BACK");
    assert.strictEqual((await moduleNow()).completionRequestedAt, undefined);

    await call("PATCH", `/students/stu-202/training/${MODULE}`, { as: "studentA", body: { status: "COMPLETED" } });
    const ok = await call("PATCH", `/students/stu-202/training/${MODULE}`, { as: "guild", body: { status: "COMPLETED" } });
    assert.strictEqual(ok.status, 200);
    assert.strictEqual(ok.json.outcome, "CONFIRMED");
    const m = await moduleNow();
    assert.strictEqual(m.status, "COMPLETED");
    assert.strictEqual(m.confirmedBy, "Vikram Malhotra");
    assert.ok(m.confirmedAt);
    assert.strictEqual(m.completionRequestedAt, undefined);
    assert.strictEqual(await progressNow(), 100, "both of Rohan's modules are now confirmed");
  });

  it("another student and non-supervising staff still can't change it", async () => {
    assert.strictEqual((await call("PATCH", `/students/stu-202/training/${MODULE}`, { as: "studentB", body: { status: "COMPLETED" } })).status, 403);
    assert.strictEqual((await call("PATCH", `/students/stu-202/training/${MODULE}`, { as: "analyst", body: { status: "COMPLETED" } })).status, 403);
  });
});

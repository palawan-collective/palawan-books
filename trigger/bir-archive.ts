/**
 * BIR archive tasks.
 *
 * `birArchiveTask` runs monthly and archives every BIR-enabled organization's
 * closed years to object storage. `birArchiveManualTask` is the same work, on
 * demand, so it can be kicked off (or re-run) without waiting for the cron or
 * for local development time to pass.
 *
 * Both call the same core in lib/bir/archive/run.ts. The API route
 * POST /api/v1/bir/archive/run calls it directly rather than enqueueing, so it
 * can be tested synchronously.
 */
import { schedules, task } from "@trigger.dev/sdk";
import { runBirArchiveForAllBirOrgs, runBirArchiveForOrg } from "@/lib/bir/archive/run";

const retry = {
  maxAttempts: 3,
  factor: 2,
  minTimeoutInMs: 30_000,
  maxTimeoutInMs: 10 * 60_000,
  randomize: true,
};

/**
 * 03:00 on the 1st of every month. A year is closed and archived after it ends,
 * so monthly is comfortably ahead of any filing deadline and cheap enough to
 * re-run: artefacts are written to deterministic keys and simply overwritten.
 */
export const birArchiveTask = schedules.task({
  id: "bir-archive",
  cron: "0 3 1 * *",
  retry,
  run: async () => runBirArchiveForAllBirOrgs(),
});

export const birArchiveManualTask = task({
  id: "bir-archive-manual",
  retry,
  run: async (payload: { organizationId?: string; untilYear?: number }) => {
    if (payload?.organizationId) {
      return runBirArchiveForOrg(payload.organizationId, { untilYear: payload.untilYear });
    }
    return runBirArchiveForAllBirOrgs({ untilYear: payload?.untilYear });
  },
});

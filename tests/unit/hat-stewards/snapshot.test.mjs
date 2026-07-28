import assert from "node:assert/strict";
import test from "node:test";

import {
  createCompleteHatStewardSnapshot,
  HatStewardSnapshotUnavailableError,
  loadHatStewardSnapshotData,
} from "../../../src/lib/hat-stewards/snapshot.ts";

const agent = "0x0000000000000000000000000000000000000001";
const delegator = "0x0000000000000000000000000000000000000002";
const safe = "0x0000000000000000000000000000000000000003";
const sender = "0x0000000000000000000000000000000000000004";
const token = "0x0000000000000000000000000000000000000005";
const archivedSafe =
  "0x0000000000000000000000000000000000000006";

function getReadyData() {
  return {
    activeRoleSafes: [
      {
        archivedAt: null,
        chainId: 100,
        createdAt: "2026-01-01T00:00:00.000Z",
        hatId: "0x0000005c00010004",
        hatLabel: "Brand Steward",
        hatPrettyId: "92.1.4",
        hatUrl: "https://app.hatsprotocol.xyz/trees/100/92?hatId=92.1.4",
        id: "internal-database-id",
        notes: "admin-only note",
        safeAddress: safe,
        safeUrl: `https://app.safe.global/home?safe=gno:${safe}`,
        updatedAt: "2026-01-02T00:00:00.000Z",
      },
    ],
    hatRoleDetailsResult: {
      activePrettyIds: new Set(["92.1.4"]),
      detailsByPrettyId: new Map([
        [
          "92.1.4",
          {
            authorities: [{ label: "Manage the design system" }],
            responsibilities: [{ label: "Provide brand direction" }],
          },
        ],
      ]),
      status: "ready",
    },
    lifetimeEarningsResult: {
      earningsByReceiver: new Map([
        [
          safe.toLowerCase(),
          [
            {
              amount: 2,
              amountRaw: "2000000000000000001",
              tokenAddress: token,
              tokenDecimals: 18,
              tokenSymbol: "xDAIx",
            },
          ],
        ],
      ]),
      status: "ready",
    },
    runwaysResult: {
      runways: [
        {
          balanceAmount: 5,
          balanceAmountRaw: "5000000000000000001",
          depletionRatePerDay: 1,
          depletionRatePerDayRaw: "1000000000000000000",
          estimatedRunOutAt: "2026-08-01T00:00:00.000Z",
          senderCount: 1,
          tokenAddress: token,
          tokenDecimals: 18,
          tokenSymbol: "xDAIx",
        },
      ],
      status: "ready",
    },
    streamsResult: {
      status: "ready",
      streamsByReceiver: new Map([
        [
          safe.toLowerCase(),
          [
            {
              currentFlowRate: "1000000000000",
              flowRatePerDay: 0.0864,
              flowRatePerDayRaw: "86400000000000000",
              id: "stream-id",
              projectedQuarterAmount: 123.45678901234568,
              projectedQuarterAmountRaw: "123456789012345678901",
              receiver: safe,
              sender,
              tokenAddress: token,
              tokenDecimals: 18,
              tokenName: "Super xDAI",
              tokenSymbol: "xDAIx",
              updatedAt: "2026-07-28T00:00:00.000Z",
            },
          ],
        ],
      ]),
    },
    streamTokenPairsResult: {
      status: "ready",
      tokenPairs: [{ receiver: safe, tokenAddress: token }],
    },
    unwrappableBalancesResult: {
      balancesByReceiver: new Map([
        [
          safe.toLowerCase(),
          [
            {
              amount: 1,
              amountRaw: "1000000000000000001",
              tokenAddress: token,
              tokenDecimals: 18,
              tokenSymbol: "xDAIx",
            },
          ],
        ],
      ]),
      status: "ready",
    },
  };
}

test("creates an exact, active-only machine snapshot without admin fields", () => {
  const data = getReadyData();
  data.activeRoleSafes.push({
    ...data.activeRoleSafes[0],
    archivedAt: "2026-07-01T00:00:00.000Z",
    hatId: "0x0000005c00010005",
    hatLabel: "Archived Steward",
    hatPrettyId: "92.1.5",
    id: "archived-internal-id",
    safeAddress: archivedSafe,
    safeUrl: `https://app.safe.global/home?safe=gno:${archivedSafe}`,
  });
  data.streamsResult.streamsByReceiver.set(archivedSafe.toLowerCase(), [
    {
      ...data.streamsResult.streamsByReceiver.get(safe.toLowerCase())[0],
      id: "archived-stream-id",
      projectedQuarterAmountRaw: "999000000000000000000",
      receiver: archivedSafe,
    },
  ]);

  const snapshot = createCompleteHatStewardSnapshot({
    access: { agent, delegatedBy: delegator },
    data,
    generatedAt: new Date("2026-07-28T18:00:00.000Z"),
  });

  assert.equal(snapshot.schemaVersion, "hat-stewards-v1");
  assert.equal(snapshot.generatedAt, "2026-07-28T18:00:00.000Z");
  assert.equal(snapshot.data.summary.activeRoleCount, 1);
  assert.equal(snapshot.data.roles.length, 1);
  assert.equal(snapshot.data.roles[0].hat.label, "Brand Steward");
  assert.deepEqual(snapshot.data.roles[0].hat.authorities, [
    { label: "Manage the design system" },
  ]);
  assert.equal(
    snapshot.data.summary.projectedQuarterByToken[0].amount,
    "123.456789012345678901",
  );
  assert.equal(
    snapshot.data.roles[0].funding.claimableBalances[0].amount,
    "1.000000000000000001",
  );
  assert.equal(
    snapshot.data.roles[0].funding.lifetimeEarnings[0].amount,
    "2.000000000000000001",
  );
  assert.equal(
    snapshot.data.summary.runwayByToken[0].balance.amount,
    "5.000000000000000001",
  );

  const serialized = JSON.stringify(snapshot);

  assert.doesNotMatch(serialized, /admin-only note/);
  assert.doesNotMatch(serialized, /internal-database-id/);
  assert.doesNotMatch(serialized, /Archived Steward/);
  assert.doesNotMatch(serialized, /archived-stream-id/);
  assert.doesNotMatch(serialized, new RegExp(archivedSafe, "i"));
});

test("rejects an incomplete snapshot with source details", () => {
  const data = getReadyData();

  data.hatRoleDetailsResult = {
    activePrettyIds: new Set(),
    detailsByPrettyId: new Map(),
    message: "Hat role details are incomplete.",
    status: "unavailable",
  };

  assert.throws(
    () =>
      createCompleteHatStewardSnapshot({
        access: { agent, delegatedBy: delegator },
        data,
      }),
    (error) => {
      assert.ok(error instanceof HatStewardSnapshotUnavailableError);
      assert.deepEqual(error.unavailableSources, ["hatRoleDetails"]);
      return true;
    },
  );
});

test("preserves a rejected source loader as the error cause", async () => {
  const sourceError = new Error("upstream failed");
  await assert.rejects(
    () =>
      loadHatStewardSnapshotData(undefined, Date.now() + 10_000, {
        listRoleSafes: async () => {
          throw sourceError;
        },
      }),
    (error) => {
      assert.ok(error instanceof HatStewardSnapshotUnavailableError);
      assert.deepEqual(error.unavailableSources, ["roleMappings"]);
      assert.equal(error.cause, sourceError);
      return true;
    },
  );
});

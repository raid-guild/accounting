import assert from "node:assert/strict";
import test from "node:test";

import { getLifetimeEarningsByReceiver } from "../../../src/lib/hat-stewards/streams.ts";

const receiver = "0x0000000000000000000000000000000000000001";
const token = "0x0000000000000000000000000000000000000002";

test("returns unavailable when the Superfluid request rejects", async () => {
  const result = await getLifetimeEarningsByReceiver(
    [receiver],
    async (_input, init) => {
      assert.ok(init?.signal);
      throw new TypeError("network unavailable");
    },
  );

  assert.equal(result.status, "unavailable");
  assert.match(result.message, /failed or timed out/i);
  assert.deepEqual(result.earningsByReceiver.get(receiver), []);
});

test("returns unavailable when Superfluid returns malformed JSON", async () => {
  const result = await getLifetimeEarningsByReceiver(
    [receiver],
    async () =>
      new Response("not-json", {
        headers: { "content-type": "application/json" },
        status: 200,
      }),
  );

  assert.equal(result.status, "unavailable");
  assert.match(result.message, /invalid response/i);
  assert.deepEqual(result.earningsByReceiver.get(receiver), []);
});

test("returns unavailable when Superfluid omits the requested collection", async () => {
  const result = await getLifetimeEarningsByReceiver(
    [receiver],
    async () => Response.json({ data: {} }),
  );

  assert.equal(result.status, "unavailable");
  assert.match(result.message, /invalid response/i);
  assert.deepEqual(result.earningsByReceiver.get(receiver), []);
});

test("paginates lifetime earnings until the source is exhausted", async () => {
  const requests = [];
  const getSnapshot = (index) => {
    const tokenAddress = `0x${index.toString(16).padStart(40, "0")}`;

    return {
      account: { id: receiver },
      id: `${receiver}-${tokenAddress}`,
      token: {
        decimals: 18,
        id: tokenAddress,
        symbol: `TOKEN${index}`,
      },
      totalAmountStreamedInUntilUpdatedAt: "1",
      totalInflowRate: "0",
      updatedAtTimestamp: "0",
    };
  };
  const firstPage = Array.from({ length: 100 }, (_, index) =>
    getSnapshot(index + 10),
  );
  const result = await getLifetimeEarningsByReceiver(
    [receiver],
    async (_input, init) => {
      const request = JSON.parse(String(init?.body));

      requests.push(request.variables);

      return Response.json({
        data: {
          accountTokenSnapshots:
            request.variables.skip === 0
              ? firstPage
              : [getSnapshot(110)],
        },
      });
    },
  );

  assert.equal(result.status, "ready");
  assert.equal(result.earningsByReceiver.get(receiver)?.length, 101);
  assert.deepEqual(
    requests.map(({ first, skip }) => ({ first, skip })),
    [
      { first: 100, skip: 0 },
      { first: 100, skip: 100 },
    ],
  );
});

test("shares one deadline across every pagination request", async () => {
  const originalNow = Date.now;
  let now = 1_000;
  let requestCount = 0;

  Date.now = () => now;

  try {
    const result = await getLifetimeEarningsByReceiver(
      [receiver],
      async () => {
        requestCount += 1;
        now = 1_002;

        return Response.json({
          data: {
            accountTokenSnapshots: Array.from({ length: 100 }, (_, index) => ({
              account: { id: receiver },
              id: `${receiver}-${index}`,
              token: {
                decimals: 18,
                id: token,
                symbol: "xDAIx",
              },
              totalAmountStreamedInUntilUpdatedAt: "1",
              totalInflowRate: "0",
              updatedAtTimestamp: "0",
            })),
          },
        });
      },
      1_001,
    );

    assert.equal(result.status, "unavailable");
    assert.match(result.message, /timed out/i);
    assert.equal(requestCount, 1);
  } finally {
    Date.now = originalNow;
  }
});

test("queries snapshots by receiver and omits zero earnings", async () => {
  const result = await getLifetimeEarningsByReceiver(
    [receiver],
    async (_input, init) => {
      const request = JSON.parse(String(init?.body));

      assert.deepEqual(request.variables.receivers, [receiver]);
      assert.match(request.query, /account_in:\s*\$receivers/);

      return Response.json({
        data: {
          accountTokenSnapshots: [
            {
              account: { id: receiver },
              id: `${receiver}-${token}`,
              token: {
                decimals: 18,
                id: token,
                symbol: "xDAIx",
              },
              totalAmountStreamedInUntilUpdatedAt: "0",
              totalInflowRate: "0",
              updatedAtTimestamp: "0",
            },
          ],
        },
      });
    },
  );

  assert.equal(result.status, "ready");
  assert.deepEqual(result.earningsByReceiver.get(receiver), []);
});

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

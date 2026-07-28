import assert from "node:assert/strict";
import test from "node:test";

import { listHatRoleDetails } from "../../../src/lib/hat-stewards/hats.ts";

const target = {
  label: "Brand Steward",
  prettyId: "92.1.4",
};

function withHatsEnvironment(callback) {
  const previous = {
    chainId: process.env.HAT_STEWARDS_CHAIN_ID,
    endpoint: process.env.HATS_SUBGRAPH_URL,
  };

  process.env.HAT_STEWARDS_CHAIN_ID = "1";
  process.env.HATS_SUBGRAPH_URL = "https://example.test/hats";

  return Promise.resolve(callback()).finally(() => {
    if (previous.chainId === undefined) {
      delete process.env.HAT_STEWARDS_CHAIN_ID;
    } else {
      process.env.HAT_STEWARDS_CHAIN_ID = previous.chainId;
    }

    if (previous.endpoint === undefined) {
      delete process.env.HATS_SUBGRAPH_URL;
    } else {
      process.env.HATS_SUBGRAPH_URL = previous.endpoint;
    }
  });
}

test("paginates Hats until every mapped role can be resolved", () =>
  withHatsEnvironment(async () => {
    const firstPage = Array.from({ length: 100 }, (_, index) => ({
      details: "",
      id: `92.2.${index + 1}`,
      prettyId: `92.2.${index + 1}`,
      status: true,
    }));
    const requests = [];
    const result = await listHatRoleDetails([target], async (_input, init) => {
      const request = JSON.parse(String(init?.body));

      requests.push(request.variables);

      return Response.json({
        data: {
          tree: {
            hats:
              request.variables.skip === 0
                ? firstPage
                : [{
                    details: "",
                    id: target.prettyId,
                    prettyId: target.prettyId,
                    status: true,
                  }],
          },
        },
      });
    });

    assert.equal(result.status, "ready");
    assert.deepEqual(Array.from(result.activePrettyIds), [target.prettyId]);
    assert.deepEqual(
      requests.map(({ first, skip }) => ({ first, skip })),
      [
        { first: 100, skip: 0 },
        { first: 100, skip: 100 },
      ],
    );
  }));

test("excludes mapped Hats whose live status is inactive", () =>
  withHatsEnvironment(async () => {
    const result = await listHatRoleDetails(
      [target],
      async () =>
        Response.json({
          data: {
            tree: {
              hats: [{
                details: "",
                id: target.prettyId,
                prettyId: target.prettyId,
                status: false,
              }],
            },
          },
        }),
    );

    assert.equal(result.status, "ready");
    assert.deepEqual(Array.from(result.activePrettyIds), []);
    assert.equal(result.detailsByPrettyId.size, 0);
  }));

test("marks malformed Hat metadata unavailable", () =>
  withHatsEnvironment(async () => {
    const result = await listHatRoleDetails(
      [target],
      async (input) => {
        if (String(input) === "https://example.test/metadata") {
          return Response.json({});
        }

        return Response.json({
          data: {
            tree: {
              hats: [{
                details: "https://example.test/metadata",
                id: target.prettyId,
                prettyId: target.prettyId,
                status: true,
              }],
            },
          },
        });
      },
    );

    assert.equal(result.status, "unavailable");
    assert.match(result.message, /incomplete/i);
  }));

test("marks malformed Hat module-authority responses unavailable", () =>
  withHatsEnvironment(async () => {
    process.env.HAT_STEWARDS_CHAIN_ID = "100";

    const result = await listHatRoleDetails(
      [target],
      async (input) => {
        if (String(input) !== process.env.HATS_SUBGRAPH_URL) {
          return Response.json({ data: {} });
        }

        return Response.json({
          data: {
            tree: {
              hats: [{
                details: "",
                id: target.prettyId,
                prettyId: target.prettyId,
                status: true,
              }],
            },
          },
        });
      },
    );

    assert.equal(result.status, "unavailable");
    assert.match(result.message, /incomplete/i);
  }));

test("marks missing active Hat mappings unavailable", () =>
  withHatsEnvironment(async () => {
    const result = await listHatRoleDetails(
      [target],
      async () => Response.json({ data: { tree: { hats: [] } } }),
    );

    assert.equal(result.status, "unavailable");
    assert.match(result.message, /92\.1\.4/);
  }));

test("marks malformed Hats responses unavailable", () =>
  withHatsEnvironment(async () => {
    const result = await listHatRoleDetails(
      [target],
      async () => Response.json({ data: {} }),
    );

    assert.equal(result.status, "unavailable");
    assert.match(result.message, /invalid response/i);
  }));

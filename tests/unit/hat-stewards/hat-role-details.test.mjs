import assert from "node:assert/strict";
import test from "node:test";

import {
  getHatUrlFromPrettyId,
  listHatRoleDetails,
} from "../../../src/lib/hat-stewards/hats.ts";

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

test("defaults to the current RaidGuild tree and IPFS gateway", () =>
  withHatsEnvironment(async () => {
    const previous = {
      appBaseUrl: process.env.HATS_APP_BASE_URL,
      gatewayUrl: process.env.HATS_IPFS_GATEWAY_URL,
      treeId: process.env.HAT_STEWARDS_TREE_ID,
    };

    delete process.env.HATS_APP_BASE_URL;
    process.env.HATS_IPFS_GATEWAY_URL = "";
    delete process.env.HAT_STEWARDS_TREE_ID;

    try {
      const metadataUrls = [];
      const treeIds = [];
      const result = await listHatRoleDetails(
        [{ label: "Bard Steward", prettyId: "1822.8" }],
        async (input, init) => {
          if (String(input) !== process.env.HATS_SUBGRAPH_URL) {
            metadataUrls.push(String(input));

            return Response.json({
              data: {
                name: "Bard Steward",
                responsibilities: [{ label: "Track social media metrics" }],
              },
            });
          }

          treeIds.push(JSON.parse(String(init?.body)).variables.treeId);

          return Response.json({
            data: {
              tree: {
                hats: [{
                  details: "ipfs://bard-steward-cid",
                  id: "0x0000071e00080000000000000000000000000000000000000000000000000000",
                  prettyId: "0x0000071e.0008",
                  status: true,
                }],
              },
            },
          });
        },
      );

      assert.equal(result.status, "ready");
      assert.deepEqual(treeIds, ["0x0000071e"]);
      assert.deepEqual(metadataUrls, [
        "https://ipfs.filebase.io/ipfs/bard-steward-cid",
      ]);
      assert.deepEqual(
        result.detailsByPrettyId.get("1822.8")?.responsibilities,
        [{ label: "Track social media metrics" }],
      );
      assert.equal(
        getHatUrlFromPrettyId("1822.8"),
        "https://app.hatsprotocol.xyz/trees/1/1822?hatId=1822.8",
      );
    } finally {
      if (previous.appBaseUrl !== undefined) {
        process.env.HATS_APP_BASE_URL = previous.appBaseUrl;
      }

      if (previous.gatewayUrl === undefined) {
        delete process.env.HATS_IPFS_GATEWAY_URL;
      } else {
        process.env.HATS_IPFS_GATEWAY_URL = previous.gatewayUrl;
      }

      if (previous.treeId !== undefined) {
        process.env.HAT_STEWARDS_TREE_ID = previous.treeId;
      }
    }
  }));

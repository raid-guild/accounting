import assert from "node:assert/strict";
import test from "node:test";

import {
  parseHatMetadata,
  parseHatModuleAuthorities,
} from "../../../src/lib/hat-stewards/hat-metadata.ts";

test("parses wrapped Hats metadata authorities and responsibilities", () => {
  const result = parseHatMetadata({
    data: {
      name: "Brand Steward",
      authorities: [
        {
          description: "Coordinate the guild design system",
          label: "Manage design files",
          link: "https://figma.com",
        },
      ],
      responsibilities: [
        {
          label: "Provide brand direction",
          link: "",
        },
      ],
    },
    type: "1.0",
  });

  assert.equal(result.name, "Brand Steward");
  assert.deepEqual(result.authorities, [
    {
      description: "Coordinate the guild design system",
      label: "Manage design files",
      link: "https://figma.com/",
    },
  ]);
  assert.deepEqual(result.responsibilities, [
    {
      label: "Provide brand direction",
    },
  ]);
});

test("filters malformed entries and unsafe links", () => {
  const result = parseHatMetadata({
    name: "Direct metadata",
    authorities: [
      { label: "Safe authority", link: "javascript:alert(1)" },
      { label: "  " },
      null,
    ],
    responsibilities: "not-an-array",
  });

  assert.deepEqual(result, {
    authorities: [{ label: "Safe authority" }],
    name: "Direct metadata",
    responsibilities: [],
  });
});

test("parses and deduplicates Hats Signer Gate authorities", () => {
  const result = parseHatModuleAuthorities({
    data: {
      Gno_hatAuthority: {
        hsgOwner: [
          { safe: "0x0000000000000000000000000000000000000001" },
        ],
        hsgSigner: [
          { safe: "0x0000000000000000000000000000000000000002" },
          { safe: "not-an-address" },
        ],
        hsgV2Owner: [
          { safe: "0x0000000000000000000000000000000000000001" },
        ],
        hsgV2Signer: null,
      },
    },
  });

  assert.deepEqual(result, [
    {
      kind: "safe-owner",
      safeAddress: "0x0000000000000000000000000000000000000001",
    },
    {
      kind: "safe-signer",
      safeAddress: "0x0000000000000000000000000000000000000002",
    },
  ]);
});

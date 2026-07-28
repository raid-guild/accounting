import assert from "node:assert/strict";
import test from "node:test";

import {
  isHatMetadataPayload,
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

test("accepts optional metadata lists and sanitizable string links", () => {
  assert.equal(
    isHatMetadataPayload({
      authorities: [
        { label: "External guidance", link: "/relative" },
        { label: "Unsafe guidance", link: "javascript:alert(1)" },
        { label: "Unlinked guidance", link: "" },
      ],
      name: "Direct metadata",
    }),
    true,
  );
  assert.deepEqual(
    parseHatMetadata({
      authorities: [
        { label: "External guidance", link: "/relative" },
        { label: "Unsafe guidance", link: "javascript:alert(1)" },
        { label: "Unlinked guidance", link: "" },
      ],
      name: "Direct metadata",
    }),
    {
      authorities: [
        { label: "External guidance" },
        { label: "Unsafe guidance" },
        { label: "Unlinked guidance" },
      ],
      name: "Direct metadata",
      responsibilities: [],
    },
  );
});

test("rejects malformed metadata lists and non-string links", () => {
  assert.equal(
    isHatMetadataPayload({
      authorities: "not-an-array",
      name: "Malformed metadata",
    }),
    false,
  );
  assert.equal(
    isHatMetadataPayload({
      authorities: [{ label: "Malformed link", link: 42 }],
    }),
    false,
  );
});

test("preserves unwrapped metadata when data is an unrelated object", () => {
  const result = parseHatMetadata({
    authorities: [{ label: "Manage the design system" }],
    data: { source: "legacy" },
    name: "Direct metadata",
    responsibilities: [{ label: "Publish brand guidance" }],
  });

  assert.deepEqual(result, {
    authorities: [{ label: "Manage the design system" }],
    name: "Direct metadata",
    responsibilities: [{ label: "Publish brand guidance" }],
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

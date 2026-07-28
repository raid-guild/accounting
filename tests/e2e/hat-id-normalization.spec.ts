import { expect, test } from "@playwright/test";

import {
  getHatIdentityKeys,
  toDecimalHatPrettyId,
} from "../../src/lib/hat-stewards/hat-ids";

test.describe("Hat ID normalization", () => {
  test("normalizes supported IDs to dotted decimal", ({}, testInfo) => {
    test.skip(
      testInfo.project.name !== "desktop",
      "Hat ID normalization is independent of browser viewport.",
    );

    expect(toDecimalHatPrettyId("92.1.4.1.4")).toBe("92.1.4.1.4");
    expect(toDecimalHatPrettyId("092.0001.0004.0001.0004")).toBe(
      "92.1.4.1.4",
    );
    expect(
      toDecimalHatPrettyId("0x0000005c.0001.0004.0001.0004"),
    ).toBe("92.1.4.1.4");
    expect(
      toDecimalHatPrettyId(
        "0x0000005c00010004000100040000000000000000000000000000000000000000",
      ),
    ).toBe("92.1.4.1.4");
    expect(toDecimalHatPrettyId("not-a-hat")).toBeNull();

    const storedKeys = getHatIdentityKeys([
      "0x0000005c00010004000100040000000000000000000000000000000000000000",
      "0x0000005c.0001.0004.0001.0004",
    ]);
    const manualKeys = getHatIdentityKeys(["92.1.4.1.4"]);

    expect(Array.from(storedKeys).some((key) => manualKeys.has(key))).toBe(true);
  });
});

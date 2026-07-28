import { expect, test } from "@playwright/test";

test("publishes LLM and machine API documentation", async ({
  request,
}, testInfo) => {
  test.skip(
    testInfo.project.name !== "desktop",
    "Static discovery content is shared across viewports.",
  );

  const llmsResponse = await request.get("/llms.txt");
  const llms = await llmsResponse.text();

  expect(llmsResponse.ok()).toBeTruthy();
  expect(llmsResponse.headers()["content-type"]).toContain("text/plain");
  expect(llms).toContain("# RaidGuild Accounting");
  expect(llms).toContain("/.well-known/agents.json");
  expect(llms).toContain("/docs/machine-api.md");
  expect(llms).toContain("/docs/hat-stewards-v1.schema.json");

  const docsResponse = await request.get("/docs/machine-api.md");
  const docs = await docsResponse.text();

  expect(docsResponse.ok()).toBeTruthy();
  expect(docs).toContain("POST /api/machine/hat-stewards");
  expect(docs).toContain("complete-or-no-charge");
  expect(docs).toContain("X402_ACCOUNTING_ENDPOINT_PRICE");
  expect(docs).toContain("402 Payment Required");

  const schemaResponse = await request.get(
    "/docs/hat-stewards-v1.schema.json",
  );
  const schema = await schemaResponse.json();

  expect(schemaResponse.ok()).toBeTruthy();
  expect(schema.properties.schemaVersion.const).toBe("hat-stewards-v1");
});

test("requires x402 payment for Hat Steward machine data", async ({
  request,
}, testInfo) => {
  test.skip(
    testInfo.project.name !== "desktop",
    "The payment requirement is independent of viewport.",
  );

  const response = await request.post("/api/machine/hat-stewards", {
    data: {},
  });

  expect(response.status()).toBe(402);
  expect(response.headers()["payment-required"]).toBeTruthy();
});

import { expect, test } from "bun:test";
import { EdenFetchError } from "@elysiajs/eden";
import { apiErrorMessage } from "./reader-api.ts";

test("says what the server said, not how Eden casts it to a string", () => {
  const refused = new EdenFetchError(404, { error: "Tab not found", code: "TabNotFound" });
  expect(apiErrorMessage(refused)).toBe("Tab not found");
  expect(apiErrorMessage(new Error("offline"))).toBe("offline");
  expect(apiErrorMessage("plain")).toBe("plain");
});

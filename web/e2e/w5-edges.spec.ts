import { APP_VERSION } from "../src/ui/theme";
import { expect, test } from "./pixel8-fixture";
import { familyToken, resetFamilyDb } from "./family-helpers";

test("single events larger than 4 KB are rejected", async ({ request }) => {
  resetFamilyDb();
  const device = "01ADMNADMNADMNADMNADMNADMN";
  await request.post("/v1/join", {
    headers: { authorization: `Bearer ${familyToken}`, "CaliFit-App": APP_VERSION },
    data: { deviceId: device, personId: "Held1" },
  });
  const posted = await request.post("/v1/events", {
    headers: { authorization: `Bearer ${familyToken}`, "CaliFit-App": APP_VERSION },
    data: {
      events: [
        {
          id: "01ARZ3NDEKTSV4RRFFQ69G5FB2",
          type: "ExerciseLogged",
          personId: "Held1",
          deviceId: device,
          createdAt: "2026-11-26T08:00:00Z",
          localDate: "2026-11-26",
          schemaVersion: 1,
          payload: { exercise: "PUSHUP", amount: 1 },
          bulk: "x".repeat(4200),
        },
      ],
    },
  });
  expect(posted.status()).toBe(400);
  const json = (await posted.json()) as { code: string };
  expect(json.code).toBe("event_too_large");
});
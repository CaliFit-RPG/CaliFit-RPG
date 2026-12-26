import { readFileSync, readdirSync, statSync } from "node:fs";
import { resolve } from "node:path";
import { describe, expect, it } from "vitest";
import { postSignOut } from "../src/google-login";
import { canManageFamily, familyJoinLink, shareJoinLink, shareText } from "../src/ui/family-menu";

const ROOT = resolve(import.meta.dirname, "..");
const JOIN = "https://fit.example/join#v=1&t=family-fixture";

describe("canManageFamily", () => {
  it("is true for Held1 with admin rights or linked Google session", () => {
    expect(canManageFamily("Held1", true, "family-fixture")).toBe(true);
    expect(canManageFamily("Held1", false, "session-token", true)).toBe(true);
    expect(canManageFamily("Held1", false, "family-fixture")).toBe(false);
    expect(canManageFamily("Held1", false, "", true)).toBe(false);
    expect(canManageFamily("Held1", true, "")).toBe(false);
    expect(canManageFamily("Held2", true, "family-fixture")).toBe(false);
    expect(canManageFamily("Held2", false, "session-token", true)).toBe(false);
    expect(canManageFamily("Held3", true, "family-fixture")).toBe(false);
    expect(canManageFamily("Held4", true, "family-fixture")).toBe(false);
  });
});

describe("postSignOut", () => {
  it("posts bearer token to /v1/identity/signout and handles errors gracefully", async () => {
    const seen: { url: string; method?: string; auth?: string | null }[] = [];
    const ok = await postSignOut("sess-123", (input, init) => {
      seen.push({
        url: typeof input === "string" ? input : input instanceof URL ? input.toString() : input.url,
        method: init?.method,
        auth: new Headers(init?.headers).get("authorization"),
      });
      return Promise.resolve(new Response(JSON.stringify({ signedOut: true }), { status: 200 }));
    });
    expect(ok).toBe(true);
    expect(seen).toEqual([{ url: "/v1/identity/signout", method: "POST", auth: "Bearer sess-123" }]);
    expect(await postSignOut("", () => Promise.reject(new Error("should not call")))).toBe(false);
    expect(await postSignOut("sess-123", () => Promise.reject(new Error("offline")))).toBe(false);
  });
});

describe("familyJoinLink", () => {
  it("builds the existing join url only when the family can be managed", () => {
    expect(familyJoinLink("Held1", true, "family-fixture", "https://fit.example")).toBe(JOIN);
    expect(familyJoinLink("Held1", false, "family-fixture", "https://fit.example")).toBe("");
    expect(familyJoinLink("Held2", true, "family-fixture", "https://fit.example")).toBe("");
  });
});

describe("shareJoinLink", () => {
  it("passes exactly the join url to the share sheet", async () => {
    const shared: Array<{ url: string }> = [];
    const copied: string[] = [];
    const result = await shareJoinLink(JOIN, {
      share: (data) => {
        shared.push(data);
        return Promise.resolve();
      },
      writeText: (value) => {
        copied.push(value);
        return Promise.resolve();
      },
    });
    expect(result).toBe("shared");
    expect(shared).toEqual([{ url: JOIN }]);
    expect(copied).toEqual([]);
  });

  it("copies the same url when share is missing", async () => {
    const copied: string[] = [];
    const result = await shareJoinLink(JOIN, {
      writeText: (value) => {
        copied.push(value);
        return Promise.resolve();
      },
    });
    expect(result).toBe("copied");
    expect(copied).toEqual([JOIN]);
  });

  it("does not copy when share fails", async () => {
    const copied: string[] = [];
    await expect(
      shareJoinLink(JOIN, {
        share: () => Promise.reject(new Error("abgebrochen")),
        writeText: (value) => {
          copied.push(value);
          return Promise.resolve();
        },
      }),
    ).rejects.toThrow("abgebrochen");
    expect(copied).toEqual([]);
  });
});

describe("shareText", () => {
  it("passes exactly the export text to the share sheet", async () => {
    const text = '[{"id":"1"}]';
    const shared: Array<{ text: string }> = [];
    const copied: string[] = [];
    const result = await shareText(text, {
      share: (data) => {
        shared.push(data);
        return Promise.resolve();
      },
      writeText: (value) => {
        copied.push(value);
        return Promise.resolve();
      },
    });
    expect(result).toBe("shared");
    expect(shared).toEqual([{ text }]);
    expect(copied).toEqual([]);
  });

  it("copies the same text when share is missing", async () => {
    const text = '[{"id":"1"}]';
    const copied: string[] = [];
    const result = await shareText(text, {
      writeText: (value) => {
        copied.push(value);
        return Promise.resolve();
      },
    });
    expect(result).toBe("copied");
    expect(copied).toEqual([text]);
  });

  it("does not copy when share fails", async () => {
    const copied: string[] = [];
    await expect(
      shareText("[]", {
        share: () => Promise.reject(new Error("abgebrochen")),
        writeText: (value) => {
          copied.push(value);
          return Promise.resolve();
        },
      }),
    ).rejects.toThrow("abgebrochen");
    expect(copied).toEqual([]);
  });
});

describe("qr removal", () => {
  it("keeps join-qr out of the web source and drops the library", () => {
    const pkg = readFileSync(resolve(ROOT, "package.json"), "utf8");
    expect(pkg.includes("qrcode-generator")).toBe(false);
    const hits = filesUnder(resolve(ROOT, "src")).filter((file) => {
      const text = readFileSync(file, "utf8");
      return text.includes("join-qr") || text.includes("qrcode-generator") || text.includes("setup-done");
    });
    expect(hits).toEqual([]);
  });
});

function filesUnder(dir: string): string[] {
  const found: string[] = [];
  for (const name of readdirSync(dir)) {
    const path = resolve(dir, name);
    if (statSync(path).isDirectory()) {
      found.push(...filesUnder(path));
    } else {
      found.push(path);
    }
  }
  return found;
}

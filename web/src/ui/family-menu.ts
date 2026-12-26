import { joinUrl } from "../sync/join-link";

export function canManageFamily(person: string, admin: boolean, family: string, linked = false, memberAdmin?: boolean): boolean {
  const allowed = memberAdmin ?? person === "Held1";
  return allowed && family.length > 0 && (admin || linked);
}

export function familyJoinLink(person: string, admin: boolean, family: string, origin: string, memberAdmin?: boolean): string {
  const allowed = memberAdmin ?? person === "Held1";
  return allowed && admin && family.length > 0 ? joinUrl(origin, family) : "";
}

export async function shareText(
  text: string,
  tools: {
    share?: (data: { text: string }) => Promise<void>;
    writeText: (value: string) => Promise<void>;
  },
): Promise<"shared" | "copied"> {
  if (tools.share) {
    await tools.share({ text });
    return "shared";
  }
  await tools.writeText(text);
  return "copied";
}

export async function shareJoinLink(
  url: string,
  tools: {
    share?: (data: { url: string }) => Promise<void>;
    writeText: (value: string) => Promise<void>;
  },
): Promise<"shared" | "copied"> {
  if (tools.share) {
    await tools.share({ url });
    return "shared";
  }
  await tools.writeText(url);
  return "copied";
}

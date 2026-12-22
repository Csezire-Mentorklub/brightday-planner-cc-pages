import { describe, expect, it } from "vitest";

import { summaryDue } from "@/lib/recurrence";

// 22 Dec 2026, 21:07 UTC = 22:07 in Budapest, 06:07 on the 23rd in Tokyo, 13:07 in Los Angeles.
const now = new Date("2026-12-22T21:07:00Z");
const profile = (over: Partial<Parameters<typeof summaryDue>[0]> = {}) => ({
  time_zone: "Europe/Budapest",
  digest_hour: 7,
  digest_last_sent: "2026-12-21",
  ...over,
});

describe("daily summary timing", () => {
  it("is due once the chosen hour has come in the user's time zone", () => {
    expect(summaryDue(profile({ digest_hour: 22 }), now)).toEqual({ today: "2026-12-22", time: "22:07" });
    expect(summaryDue(profile({ digest_hour: 23 }), now)).toBeNull();
  });

  it("follows the chosen time zone, not the server's", () => {
    // 06:07 in Tokyo: too early for 7 o'clock, although it is evening in Budapest.
    expect(summaryDue(profile({ time_zone: "Asia/Tokyo", digest_last_sent: "2026-12-22" }), now)).toBeNull();
    expect(
      summaryDue(profile({ time_zone: "Asia/Tokyo", digest_hour: 6, digest_last_sent: "2026-12-22" }), now),
    ).toEqual({ today: "2026-12-23", time: "06:07" });
    expect(summaryDue(profile({ time_zone: "America/Los_Angeles" }), now)?.today).toBe("2026-12-22");
  });

  it("goes out only once a day", () => {
    expect(summaryDue(profile({ digest_last_sent: "2026-12-22" }), now)).toBeNull();
    expect(summaryDue(profile({ digest_last_sent: null }), now)).not.toBeNull();
  });

  it("falls back to Budapest time for a missing or unknown time zone", () => {
    expect(summaryDue(profile({ time_zone: null }), now)?.time).toBe("22:07");
    expect(summaryDue(profile({ time_zone: "Not/AZone" }), now)?.time).toBe("22:07");
  });
});

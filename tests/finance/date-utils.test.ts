import { describe, it } from "node:test";
import assert from "node:assert/strict";
import {
  formatMonthKey,
  getLagosDateParts,
  getLagosMonthBounds,
  getLagosRollingWeekBounds,
  getLagosYearBounds,
  getMonthDisplayLabel,
  parseMonthKey,
} from "../../src/lib/date-utils";

describe("Finance Lagos Calendar & Boundary Utilities", () => {
  it("resolves Lagos calendar date accurately across UTC midnight rollover", () => {
    // 23:30 UTC on Nov 30 is 00:30 WAT (Dec 1) in Africa/Lagos
    const dec1Lagos = new Date("2026-11-30T23:30:00.000Z");
    assert.deepEqual(getLagosDateParts(dec1Lagos), {
      year: 2026,
      month: 12,
      day: 1,
    });
  });

  it("builds exact UTC bounds for Africa/Lagos calendar months including leap Feb & Dec rollover", () => {
    const dec = getLagosMonthBounds(2026, 12);
    assert.equal(dec.monthKey, "2026-12");
    assert.equal(dec.daysInMonth, 31);
    assert.equal(dec.start.toISOString(), "2026-11-30T23:00:00.000Z");
    assert.equal(dec.end.toISOString(), "2026-12-31T22:59:59.999Z");

    const leapFeb = getLagosMonthBounds(2024, 2);
    assert.equal(leapFeb.daysInMonth, 29);

    const stdFeb = getLagosMonthBounds(2026, 2);
    assert.equal(stdFeb.daysInMonth, 28);
  });

  it("builds exact UTC bounds for an Africa/Lagos calendar year", () => {
    const yr = getLagosYearBounds(2026);
    assert.equal(yr.start.toISOString(), "2025-12-31T23:00:00.000Z");
    assert.equal(yr.end.toISOString(), "2026-12-31T22:59:59.999Z");
  });

  it("builds 7 consecutive Lagos day buckets across a month boundary", () => {
    const dec2MorningLagos = new Date("2026-12-02T06:00:00.000Z");
    const week = getLagosRollingWeekBounds(dec2MorningLagos);
    assert.equal(week.days.length, 7);
    assert.equal(week.days[0].dayKey, "2026-11-26");
    assert.equal(week.days[6].dayKey, "2026-12-02");
    assert.equal(week.start.toISOString(), "2026-11-25T23:00:00.000Z");
    assert.equal(week.end.toISOString(), "2026-12-02T22:59:59.999Z");
  });

  it("formats and parses month keys and labels deterministically", () => {
    assert.equal(formatMonthKey(2026, 3), "2026-03");
    assert.deepEqual(parseMonthKey("2026-03"), { year: 2026, month: 3 });
    assert.equal(parseMonthKey("2026-13"), null);
    assert.equal(parseMonthKey("invalid"), null);
    assert.equal(getMonthDisplayLabel(2026, 12, "long"), "December 2026");
    assert.equal(getMonthDisplayLabel(2026, 12, "short"), "Dec");
    assert.equal(getMonthDisplayLabel(2026, 12, "shortWithYear"), "Dec '26");
  });
});

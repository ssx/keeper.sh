import { describe, expect, it } from "vitest";
import type { MaterializedSyncableEvent } from "../../../../src/core/types";
import {
  eventToICalString,
  parseICalToRemoteEvent,
} from "../../../../src/providers/caldav/shared/ics";

/*
 * The fold lands inside the emoji: "DESCRIPTION:" plus the escaped text puts its
 * high surrogate at the 75th UTF-16 unit of the content line.
 */
const DESCRIPTION = "Race • 10km • 55m50s - 58m20s\n\n10km race at 5:35-5:50/km\n\n📲 View in the Runna app: https://club.runna.com/n9Tx/workout?dayId=2482a3b6-cea3-40dc-96a9-336a2084aad3_plan_week_8_RACE_0&weekIndex=8";

const EVENT: MaterializedSyncableEvent = {
  calendarId: "source-calendar",
  calendarName: "Source calendar",
  calendarUrl: null,
  description: DESCRIPTION,
  endTime: new Date("2027-01-10T00:00:00.000Z"),
  id: "event-1",
  isAllDay: true,
  sourceEventUid: "source-uid-1",
  startTime: new Date("2027-01-09T00:00:00.000Z"),
  summary: "Tatton Park 10K",
};

const LONE_SURROGATE = /[\uD800-\uDBFF](?![\uDC00-\uDFFF])|(?<![\uD800-\uDBFF])[\uDC00-\uDFFF]/;

describe("folding a content line through a surrogate pair", () => {
  it("never leaves half of a character on either side of a fold", () => {
    const lines = eventToICalString(EVENT, "uid-1@keeper.sh").split("\r\n");

    expect(lines.filter((line) => LONE_SURROGATE.test(line))).toEqual([]);
  });

  it("reads back the description it wrote once the object has crossed the wire", () => {
    /*
     * A lone surrogate has no UTF-8 encoding, so each half reaches the server as
     * U+FFFD. The copy read back then differs from the one written, which reads as
     * a remote edit and rewrites the event on every sync.
     */
    const written = eventToICalString(EVENT, "uid-1@keeper.sh");
    const stored = new TextDecoder().decode(new TextEncoder().encode(written));

    expect(parseICalToRemoteEvent(stored)?.description).toBe(DESCRIPTION);
  });
});

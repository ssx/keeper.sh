import type { SourceEvent } from "../types";
import type { EventConference } from "../events/conference";
import { conferenceIdentityValues } from "../events/conference";
import type { IcsDuration, IcsExceptionDates, IcsRecurrenceRule } from "ts-ics";
import stringify from "fast-json-stable-stringify";
import { buildSourceEventInstanceKey } from "./event-instance";
import type { ExistingSourceEventState } from "./stored-event-state";

interface SourceEventDiffOptions {
  changedEventIds?: string[];
  isDeltaSync?: boolean;
  cancelledEventIds?: string[];
}

interface SourceEventIdentityOptions {
  normalizeMissingMetadata?: boolean;
}

const normalizeIdentityIsAllDay = (
  isAllDay: boolean | null | undefined,
  options: SourceEventIdentityOptions,
): string => {
  if (options.normalizeMissingMetadata) {
    return String(isAllDay ?? false);
  }

  return String(isAllDay);
};

const normalizeIdentityContent = (value: string | null | undefined): string =>
  value?.trim() ?? "";

const canonicalizeStructuredIdentityValue = (value: unknown): unknown => {
  if (Array.isArray(value)) {
    return value
      .map((entry) => canonicalizeStructuredIdentityValue(entry))
      .toSorted((first, second) => stringify(first).localeCompare(stringify(second)));
  }
  if (value instanceof Date) {
    return value;
  }
  if (value !== null && typeof value === "object") {
    return Object.fromEntries(
      Object.entries(value).map(([key, entry]) => [
        key,
        canonicalizeStructuredIdentityValue(entry),
      ]),
    );
  }
  return value;
};

const serializeStructuredIdentityValue = (
  value: IcsDuration | IcsExceptionDates | IcsRecurrenceRule | null | undefined,
): string => {
  if (value === null || value === globalThis.undefined) {
    return "";
  }

  return stringify(canonicalizeStructuredIdentityValue(value));
};

const resolveExistingSourceEventInstanceKey = (
  event: ExistingSourceEventState,
): string => buildSourceEventInstanceKey({
  endTime: event.endTime,
  recurrenceId: event.recurrenceId,
  startTime: event.startTime,
  uid: event.sourceEventUid ?? "",
});

interface SourceEventIdentityInput {
  sourceEventId?: string | null;
  sourceEventInstanceKey: string;
  sourceEventUid: string;
  startTime: Date;
  endTime: Date;
  isAllDay?: boolean | null;
  availability?: string | null;
  sourceEventType?: string | null;
  title?: string | null;
  description?: string | null;
  location?: string | null;
  meetingLink?: string | null;
  exceptionDates?: IcsExceptionDates | null;
  recurrenceId?: Date | null;
  recurrenceDuration?: SourceEvent["recurrenceDuration"];
  recurrenceRule?: IcsRecurrenceRule | null;
  startTimeZone?: string | null;
  conference?: EventConference;
}

const buildSourceEventIdentityKey = (
  input: SourceEventIdentityInput,
  options: SourceEventIdentityOptions = {},
): string =>
  stringify([
    input.sourceEventId ?? "",
    input.sourceEventUid,
    input.sourceEventInstanceKey,
    input.startTime.toISOString(),
    input.endTime.toISOString(),
    normalizeIdentityIsAllDay(input.isAllDay, options),
    input.availability ?? "",
    input.sourceEventType ?? "default",
    normalizeIdentityContent(input.title),
    normalizeIdentityContent(input.description),
    normalizeIdentityContent(input.location),
    normalizeIdentityContent(input.meetingLink),
    normalizeIdentityContent(input.startTimeZone),
    serializeStructuredIdentityValue(input.recurrenceDuration),
    serializeStructuredIdentityValue(input.recurrenceRule),
    serializeStructuredIdentityValue(input.exceptionDates),
    input.recurrenceId?.toISOString() ?? "",
    ...conferenceIdentityValues(input.conference),
  ]);

const deduplicateIncomingEvents = (incomingEvents: SourceEvent[]): SourceEvent[] => {
  const dedupedEvents = new Map<string, SourceEvent>();

  for (const incomingEvent of incomingEvents) {
    if (incomingEvent.sourceEventId) {
      dedupedEvents.set(`provider:${incomingEvent.sourceEventId}`, incomingEvent);
      continue;
    }

    const storageIdentity = `instance:${buildSourceEventInstanceKey(incomingEvent)}`;
    dedupedEvents.set(storageIdentity, incomingEvent);
  }

  return [...dedupedEvents.values()];
};

const buildExistingEventIdentitySet = (
  existingEvents: ExistingSourceEventState[],
  options: SourceEventIdentityOptions = {},
): Set<string> => {
  const identities = new Set<string>();

  for (const existingEvent of existingEvents) {
    if (existingEvent.sourceEventUid === null) {
      continue;
    }

    identities.add(
      buildSourceEventIdentityKey(
        {
          availability: existingEvent.availability,
          conference: existingEvent.conference,
          description: existingEvent.description,
          endTime: existingEvent.endTime,
          exceptionDates: existingEvent.exceptionDates,
          isAllDay: existingEvent.isAllDay,
          location: existingEvent.location,
          meetingLink: existingEvent.meetingLink,
          recurrenceId: existingEvent.recurrenceId,
          recurrenceDuration: existingEvent.recurrenceDuration,
          recurrenceRule: existingEvent.recurrenceRule,
          sourceEventInstanceKey: resolveExistingSourceEventInstanceKey(existingEvent),
          sourceEventType: existingEvent.sourceEventType,
          sourceEventId: existingEvent.sourceEventId,
          sourceEventUid: existingEvent.sourceEventUid,
          startTime: existingEvent.startTime,
          startTimeZone: existingEvent.startTimeZone,
          title: existingEvent.title,
        },
        options,
      ),
    );
  }

  return identities;
};

const buildSourceEventsToAdd = (
  existingEvents: ExistingSourceEventState[],
  incomingEvents: SourceEvent[],
  options: SourceEventDiffOptions = {},
): SourceEvent[] => {
  const normalizedIncomingEvents = deduplicateIncomingEvents(incomingEvents);
  const existingIdentities = buildExistingEventIdentitySet(existingEvents, {
    normalizeMissingMetadata: options.isDeltaSync ?? false,
  });

  return normalizedIncomingEvents.filter(
    (incomingEvent) =>
      !existingIdentities.has(
        buildSourceEventIdentityKey(
          {
            availability: incomingEvent.availability,
            conference: incomingEvent.conference,
            description: incomingEvent.description,
            endTime: incomingEvent.endTime,
            exceptionDates: incomingEvent.exceptionDates,
            isAllDay: incomingEvent.isAllDay,
            location: incomingEvent.location,
            meetingLink: incomingEvent.meetingLink,
            recurrenceId: incomingEvent.recurrenceId,
            recurrenceDuration: incomingEvent.recurrenceDuration,
            recurrenceRule: incomingEvent.recurrenceRule,
            sourceEventInstanceKey: buildSourceEventInstanceKey(incomingEvent),
            sourceEventType: incomingEvent.sourceEventType,
            sourceEventId: incomingEvent.sourceEventId,
            sourceEventUid: incomingEvent.uid,
            startTime: incomingEvent.startTime,
            startTimeZone: incomingEvent.startTimeZone,
            title: incomingEvent.title,
          },
          { normalizeMissingMetadata: options.isDeltaSync ?? false },
        ),
      ),
  );
};

const buildSourceEventStateIdsToRemove = (
  existingEvents: ExistingSourceEventState[],
  incomingEvents: SourceEvent[],
  options: SourceEventDiffOptions = {},
): string[] => {
  const normalizedIncomingEvents = deduplicateIncomingEvents(incomingEvents);
  const { changedEventIds, isDeltaSync = false, cancelledEventIds } = options;
  const incomingProviderIdSet = new Set(
    normalizedIncomingEvents.flatMap((incomingEvent) => {
      if (!incomingEvent.sourceEventId) {
        return [];
      }
      return [incomingEvent.sourceEventId];
    }),
  );
  const providerBackedStorageIdentitySet = new Set(
    normalizedIncomingEvents.flatMap((incomingEvent) => {
      if (!incomingEvent.sourceEventId) {
        return [];
      }

      return [buildSourceEventInstanceKey(incomingEvent)];
    }),
  );

  if (isDeltaSync) {
    const changedEventIdSet = new Set(changedEventIds);
    const cancelledEventIdSet = new Set(cancelledEventIds);
    const changedEventsById = new Map(
      normalizedIncomingEvents.flatMap((event) => {
        if (!event.sourceEventId) {
          return [];
        }
        return [[event.sourceEventId, event] as const];
      }),
    );

    return existingEvents
      .filter((existingEvent) => {
        if (!existingEvent.sourceEventId) {
          if (existingEvent.sourceEventUid === null) {
            return false;
          }

          return providerBackedStorageIdentitySet.has(
            resolveExistingSourceEventInstanceKey(existingEvent),
          );
        }

        if (cancelledEventIdSet.has(existingEvent.sourceEventId)) {
          return true;
        }

        if (!changedEventIdSet.has(existingEvent.sourceEventId)) {
          return false;
        }

        return !changedEventsById.has(existingEvent.sourceEventId);
      })
      .map((existingEvent) => existingEvent.id);
  }

  const incomingStorageIdentitySet = new Set(
    normalizedIncomingEvents.map((incomingEvent) =>
      buildSourceEventInstanceKey(incomingEvent)),
  );

  return existingEvents
    .filter((existingEvent) => {
      if (existingEvent.sourceEventId) {
        return !incomingProviderIdSet.has(existingEvent.sourceEventId);
      }

      if (existingEvent.sourceEventUid === null) {
        return false;
      }

      const existingStorageIdentityKey = resolveExistingSourceEventInstanceKey(existingEvent);

      if (providerBackedStorageIdentitySet.has(existingStorageIdentityKey)) {
        return true;
      }

      return !incomingStorageIdentitySet.has(existingStorageIdentityKey);
    })
    .map((existingEvent) => existingEvent.id);
};

interface SourceEventUpdate {
  event: SourceEvent;
  id: string;
}

const groupByUid = <TEvent>(
  events: TEvent[],
  readUid: (event: TEvent) => string | null,
): Map<string, TEvent[]> => {
  const groups = new Map<string, TEvent[]>();
  for (const event of events) {
    const uid = readUid(event);
    if (uid === null) {
      continue;
    }
    const group = groups.get(uid) ?? [];
    group.push(event);
    groups.set(uid, group);
  }
  return groups;
};

/*
 * A source with no provider id finds a stored row by uid and slot, so a rescheduled
 * event reads as one removal and one unrelated addition. The replacement row gets a
 * new id, every mapping to the old row is orphaned, and each destination deletes its
 * copy and creates another instead of moving it. A uid that loses exactly one row and
 * gains exactly one event in the same diff is that one event moving, so its row is
 * rewritten in place and keeps its id.
 */
const pairRescheduledSourceEvents = (
  existingEvents: ExistingSourceEventState[],
  eventsToAdd: SourceEvent[],
  eventStateIdsToRemove: string[],
): SourceEventUpdate[] => {
  const removedIds = new Set(eventStateIdsToRemove);
  const removedByUid = groupByUid(
    existingEvents.filter((event) =>
      removedIds.has(event.id) && !event.sourceEventId && !event.recurrenceId),
    (event) => event.sourceEventUid,
  );
  const addedByUid = groupByUid(
    eventsToAdd.filter((event) => !event.sourceEventId && !event.recurrenceId),
    (event) => event.uid,
  );
  // The slot is unique per calendar, so a row cannot move onto one another row holds.
  const occupiedSlots = new Set(
    existingEvents.flatMap((event) => {
      if (event.sourceEventUid === null) {
        return [];
      }
      return [resolveExistingSourceEventInstanceKey(event)];
    }),
  );

  const updates: SourceEventUpdate[] = [];
  for (const [uid, removed] of removedByUid) {
    const added = addedByUid.get(uid) ?? [];
    const [removedEvent] = removed;
    const [addedEvent] = added;
    if (removed.length !== 1 || added.length !== 1 || !removedEvent || !addedEvent) {
      continue;
    }
    if (occupiedSlots.has(buildSourceEventInstanceKey(addedEvent))) {
      continue;
    }
    updates.push({ event: addedEvent, id: removedEvent.id });
  }

  return updates;
};

export {
  buildSourceEventIdentityKey,
  buildSourceEventsToAdd,
  buildSourceEventStateIdsToRemove,
  pairRescheduledSourceEvents,
};
export type { SourceEventDiffOptions, SourceEventUpdate };
export type { ExistingSourceEventState } from "./stored-event-state";

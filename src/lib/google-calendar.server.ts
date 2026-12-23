// Read-only access to a user's Google Calendar through the connector gateway.
// Only GET requests are ever made: nothing is created or changed in Google Calendar.
import {
  appUserConnectionKeyUnknown,
  appUserReconnectRequired,
  callAsAppUser,
  disconnectAppUser,
} from "@/integrations/lovable/appUserConnector";
import { deleteConnectionKeyForUser, getConnectionKeyForUser } from "@/lib/appUserConnections.server";

export const GATEWAY_BASE_URL = "https://connector-gateway.lovable.dev";
export const GOOGLE_CALENDAR_ID = "google_calendar";
export const GOOGLE_CALENDAR_SCOPES = [
  "https://www.googleapis.com/auth/userinfo.email",
  "https://www.googleapis.com/auth/userinfo.profile",
  "https://www.googleapis.com/auth/calendar.readonly",
];

export interface GoogleEvent {
  id: string;
  title: string;
  /** ISO date-time, or "YYYY-MM-DD" for all-day events (end is exclusive). */
  start: string;
  end: string;
  allDay: boolean;
}

export type GoogleState = "connected" | "disconnected" | "reconnect" | "error";

const MAX_CALENDARS = 10;
const MAX_PAGES = 4;

type Outcome<T> = { state: "connected"; value: T } | { state: Exclude<GoogleState, "connected"> };

async function get<T>(userId: string, key: string, path: string): Promise<Outcome<T>> {
  const res = await callAsAppUser({
    gatewayBaseUrl: GATEWAY_BASE_URL,
    connectionAPIKey: key,
    connectorId: GOOGLE_CALENDAR_ID,
    path,
    requiredScopes: GOOGLE_CALENDAR_SCOPES,
  });
  if (await appUserConnectionKeyUnknown(res)) {
    await deleteConnectionKeyForUser(userId, GOOGLE_CALENDAR_ID);
    return { state: "disconnected" };
  }
  if (await appUserReconnectRequired(res)) return { state: "reconnect" };
  if (!res.ok) {
    console.error(`Google Calendar request failed [${res.status}]: ${await res.text()}`);
    return { state: "error" };
  }
  return { state: "connected", value: (await res.json()) as T };
}

interface CalendarList {
  nextPageToken?: string;
  items?: { id?: string; selected?: boolean; primary?: boolean }[];
}

async function calendarIds(userId: string, key: string): Promise<Outcome<string[]>> {
  const list = await get<CalendarList>(
    userId,
    key,
    "/calendar/v3/users/me/calendarList?minAccessRole=reader&maxResults=250&fields=nextPageToken,items(id,selected,primary)",
  );
  if (list.state !== "connected") return list;
  if (list.value.nextPageToken) return { state: "error" };
  const ids = (list.value.items ?? [])
    .filter((c) => c.selected === true || c.primary === true)
    .map((c) => c.id)
    .filter((id): id is string => typeof id === "string");
  if (ids.length > MAX_CALENDARS) return { state: "error" };
  return { state: "connected", value: ids.length > 0 ? ids : ["primary"] };
}

export async function googleCalendarState(userId: string): Promise<GoogleState> {
  const key = await getConnectionKeyForUser(userId, GOOGLE_CALENDAR_ID);
  if (!key) return "disconnected";
  return (await calendarIds(userId, key)).state;
}

interface EventPage {
  nextPageToken?: string;
  items?: {
    id?: string;
    summary?: string;
    status?: string;
    start?: { date?: string; dateTime?: string };
    end?: { date?: string; dateTime?: string };
  }[];
}

export async function googleCalendarEvents(
  userId: string,
  from: string,
  to: string,
): Promise<{ state: GoogleState; events: GoogleEvent[] }> {
  const key = await getConnectionKeyForUser(userId, GOOGLE_CALENDAR_ID);
  if (!key) return { state: "disconnected", events: [] };
  const ids = await calendarIds(userId, key);
  if (ids.state !== "connected") return { state: ids.state, events: [] };

  const events = new Map<string, GoogleEvent>();
  for (const calendarId of ids.value) {
    let pageToken: string | undefined;
    for (let page = 0; page < MAX_PAGES; page++) {
      const query = new URLSearchParams({
        timeMin: from,
        timeMax: to,
        singleEvents: "true",
        orderBy: "startTime",
        maxResults: "250",
        fields: "nextPageToken,items(id,summary,status,start,end)",
      });
      if (pageToken) query.set("pageToken", pageToken);
      const result = await get<EventPage>(
        userId,
        key,
        `/calendar/v3/calendars/${encodeURIComponent(calendarId)}/events?${query.toString()}`,
      );
      if (result.state !== "connected") return { state: result.state, events: [] };
      for (const item of result.value.items ?? []) {
        if (!item.id || item.status === "cancelled") continue;
        const allDay = typeof item.start?.date === "string";
        const start = item.start?.date ?? item.start?.dateTime;
        const end = item.end?.date ?? item.end?.dateTime;
        if (!start || !end) continue;
        events.set(item.id, { id: item.id, title: item.summary ?? "", start, end, allDay });
      }
      pageToken = result.value.nextPageToken;
      if (!pageToken) break;
      // Never plan around a silently incomplete busy calendar.
      if (page === MAX_PAGES - 1) return { state: "error", events: [] };
    }
  }
  return { state: "connected", events: [...events.values()] };
}

/** Ends the connection at the gateway and forgets the stored handle. */
export async function disconnectGoogleCalendarFor(userId: string): Promise<void> {
  const key = await getConnectionKeyForUser(userId, GOOGLE_CALENDAR_ID);
  if (!key) return;
  await disconnectAppUser({
      gatewayBaseUrl: GATEWAY_BASE_URL,
      connectionAPIKey: key,
      connectorId: GOOGLE_CALENDAR_ID,
    });
  await deleteConnectionKeyForUser(userId, GOOGLE_CALENDAR_ID);
}

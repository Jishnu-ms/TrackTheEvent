import { z } from "zod";
export const uid = () => crypto.randomUUID();
export const money = (n: number) =>
  !n ? "Free" : "₹" + n.toLocaleString("en-IN");
export const when = (date: string, zone?: string) =>
  new Date(date).toLocaleString("en-IN", {
    day: "numeric",
    month: "short",
    year: "numeric",
    hour: "numeric",
    minute: "2-digit",
    timeZone: zone,
  });
export const slugify = (s: string) =>
  s
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, "-")
    .replace(/^-|-$/g, "")
    .slice(0, 65);
export const local = (v: string) => {
  if (!v) return "";
  const d = new Date(v);
  return new Date(+d - d.getTimezoneOffset() * 60000)
    .toISOString()
    .slice(0, 16);
};
export const date = (v: string) => (v ? new Date(v).toISOString() : "");
export const categories = [
  "Workshop",
  "Conference",
  "Festival",
  "Seminar",
  "Hackathon",
  "Competition",
  "Concert",
  "Private event",
  "Sports",
  "Campus",
  "Other",
];
export const guest = z.object({
  name: z.string().trim().min(1).max(100),
  email: z.email(),
  consent: z.boolean(),
  seat: z.string(),
});
export const newGuest = () => ({
  name: "",
  email: "",
  consent: false,
  seat: "",
});
export type Guest = z.infer<typeof guest>;
export type ElementItem = {
  kind: string;
  key: string;
  x: number;
  y: number;
  angle: number;
  extra: number;
  blocked: boolean;
  section: string;
  accessible: boolean;
};
export type Session = {
  key: string;
  title: string;
  speaker: string;
  starts: string;
  ends: string;
  mandatory: boolean;
  minutes: number;
};
export type TicketType = {
  key: string;
  title: string;
  price: number;
  cap: number;
  lim: number;
  session: string;
  opens: string;
  closes: string;
  donation: boolean;
};
export type Question = {
  key: string;
  label: string;
  kind: string;
  required: boolean;
  choices: string[];
  depends: string;
  equals: string;
};
export type Settings = {
  zone: string;
  venue: string;
  category: string;
  description: string;
  mode: string;
  cover: string;
  logo: string;
  signature: string;
  accent: string;
  rules: string;
  contact: string;
  faq: string;
  policy: string;
  opens: string;
  closes: string;
  approval: boolean;
  duplicates: boolean;
  waitlist: boolean;
  cancel: boolean;
  transfer: boolean;
  dynamic: boolean;
  chat: boolean;
  review: boolean;
  threshold: number;
  grace: number;
  meals: number;
  certify: boolean;
  signer: string;
  wording: string;
  heading: string;
  types: TicketType[];
  sessions: Session[];
  breaks: { starts: string; ends: string }[];
  fields: Question[];
  layout: ElementItem[];
};
export type EventData = {
  id?: string;
  org: string;
  title: string;
  slug: string;
  starts: string;
  ends: string;
  visibility: string;
  cap: number;
  promo: string;
  discount: number;
  settings: Settings;
  state: string;
  secret?: string;
  organization?: string;
  stats?: { registrations: number; confirmed: number; inside: number };
  revenue?: number;
};
export type PublicEvent = EventData & {
  taken: Record<string, string>;
  used: number;
  conflict: boolean;
};
export type Order = {
  id: string;
  event: string;
  access_key: string;
  amount: number;
  state: string;
  until_at: string;
  created: string;
  type: string;
  team: string;
  source: string;
  details: Record<string, string>;
};
export type Cert = {
  id: string;
  issued: string;
  revoked?: string;
  snapshot: Record<string, string>;
};
export type Ticket = {
  id: string;
  email: string;
  name: string;
  seat: string;
  qr?: string;
  active: boolean;
  meals: number;
  progress: {
    closed: boolean;
    percent: number;
    required: number;
    seconds: number;
    eligible: boolean;
    inside: boolean;
    sessions: {
      title: string;
      seconds: number;
      passed: boolean;
      mandatory: boolean;
    }[];
  };
  certificate?: Cert;
  order: Order;
  feedback?: { rating: number; message: string };
};
export type Pass = {
  event: EventData;
  order: Order;
  tickets: Ticket[];
  notices: { body: string }[];
  payments: {
    method: string;
    result: string;
    amount: number;
    created: string;
  }[];
};
export type Home = {
  orgs: { id: string; name: string }[];
  assigned: {
    id: string;
    title: string;
    sessions: Session[];
    permissions: string[];
  }[];
  profile: { display_name: string; administrator: boolean };
};
export type WorkspaceData = {
  events: EventData[];
  venues: { id: string; title: string; layout: ElementItem[] }[];
};
export const ticketType = (): TicketType => ({
  key: uid(),
  title: "General admission",
  price: 0,
  cap: 100,
  lim: 5,
  session: "",
  opens: "",
  closes: "",
  donation: false,
});
export function draft(org: string): EventData {
  const d = new Date();
  d.setDate(d.getDate() + 7);
  d.setHours(10, 0, 0, 0);
  return {
    org,
    title: "",
    slug: "",
    starts: d.toISOString(),
    ends: new Date(+d + 7200000).toISOString(),
    cap: 100,
    visibility: "private",
    state: "draft",
    promo: "",
    discount: 0,
    settings: {
      zone: Intl.DateTimeFormat().resolvedOptions().timeZone,
      venue: "",
      category: "Workshop",
      description: "",
      mode: "In person",
      cover: "",
      logo: "",
      signature: "",
      accent: "#3831bf",
      rules: "",
      contact: "",
      faq: "",
      policy: "",
      opens: "",
      closes: "",
      approval: false,
      duplicates: false,
      waitlist: true,
      cancel: true,
      transfer: false,
      dynamic: false,
      chat: false,
      review: false,
      threshold: 100,
      grace: 0,
      meals: 0,
      certify: true,
      signer: "",
      heading: "Certificate of participation",
      wording: "For completing all required activities at",
      types: [ticketType()],
      sessions: [],
      breaks: [],
      fields: [],
      layout: [],
    },
  };
}
export function adjacent(
  layout: ElementItem[],
  taken: Record<string, string>,
  n: number,
) {
  const sorted = layout
    .filter((i) => i.kind === "seat" && !i.blocked && !taken[i.key])
    .sort((a, b) => a.y - b.y || a.x - b.x);
  for (let i = 0; i <= sorted.length - n; i++) {
    const group = sorted.slice(i, i + n);
    if (
      group.every(
        (s, j) =>
          !j ||
          (s.section === group[0].section &&
            Math.abs(s.y - group[0].y) < 6 &&
            s.x - group[j - 1].x <= 46),
      )
    )
      return group.map((s) => s.key);
  }
  return [];
}
export function eventLink(e: EventData) {
  if (!e.secret)
    throw Error("Open this event in your workspace to share its link.");
  return (
    location.origin + "/e/" + encodeURIComponent(e.slug) + "#invite=" + e.secret
  );
}
export const short = (id: string) => id.slice(0, 8).toUpperCase();

import { useState, useEffect } from "react";
import {
  Link,
  useNavigate,
  useParams,
  useSearchParams,
} from "react-router-dom";
import { toast } from "sonner";
import { z } from "zod";
import {
  client,
  api,
  act,
  Field,
  Action,
  useData,
  Loading,
  upload,
} from "./api";
import {
  draft,
  ticketType,
  categories,
  uid,
  slugify,
  when,
  money,
  type EventData,
  type Settings,
  type WorkspaceData,
} from "./model";
import Seats from "./Seats";
import { LockKeyhole } from "lucide-react";
const steps = [
  "Basics",
  "Schedule",
  "Tickets",
  "Questions",
  "Seating",
  "Attendance",
  "Review",
];
const suggested = z.object({
  title: z.string().max(120),
  description: z.string().max(2500),
  capacity: z.number().int().min(1).max(10000),
  fee: z.number().int().min(0).max(1000000),
  agenda: z.array(z.string()).max(12),
  questions: z.array(z.string()).max(10),
  faq: z.string(),
  rules: z.string(),
  wording: z.string(),
  attendance: z.number().min(1).max(100),
});
export default function Editor() {
  const { org = "", id } = useParams(),
    [params] = useSearchParams(),
    go = useNavigate();
  const work = useData<WorkspaceData>("workspace", { org });
  const [e, set] = useState<EventData>(() => draft(org)),
    [step, next] = useState(0),
    [prompt, ask] = useState(""),
    [ready, init] = useState(false);
  useEffect(() => {
    if (!work.data || ready) return;
    const base = work.data.events.find(
      (b) => b.id === (id || params.get("copy")),
    );
    if (base)
      set(
        id
          ? base
          : {
              ...base,
              id: undefined,
              secret: undefined,
              title: base.title + " copy",
              slug: base.slug.slice(0, 60) + "-" + uid().slice(0, 6),
              state: "draft",
            },
      );
    init(true);
  }, [work.data]);
  useEffect(() => {
    document
      .querySelector(".editor [aria-current=step]")
      ?.scrollIntoView({ block: "nearest", inline: "center" });
  }, [step]);
  if (!ready) return <Loading error={work.error} />;
  const s = e.settings;
  const change = (patch: Partial<EventData>) => set({ ...e, ...patch });
  const config = (patch: Partial<Settings>) =>
    change({ settings: { ...s, ...patch } });
  function f(
    k: keyof Settings,
    label: string,
    type = "text",
    options?: string[],
  ) {
    return (
      <Field
        label={label}
        type={type}
        value={s[k] as string}
        set={(v) => config({ [k]: v })}
        options={options}
      />
    );
  }
  function file(k: "cover" | "logo" | "signature", label: string) {
    return (
      <label>
        {label}
        <input
          type="file"
          accept="image/png,image/jpeg,image/webp"
          onChange={(event) => {
            const f = event.target.files?.[0];
            if (f)
              act(async () => {
                const url = await upload(f);
                set((old) => ({
                  ...old,
                  settings: { ...old.settings, [k]: url },
                }));
              }, "Image uploaded");
          }}
        />
        {s[k] && <img className="logo" src={s[k]} alt={label} />}
      </label>
    );
  }
  function collection(
    k: "sessions" | "types" | "fields" | "breaks",
    item: any,
    i: number,
  ) {
    const list: any[] = s[k],
      patch = (key: string, v: unknown) =>
        config({ [k]: list.map((x, n) => (i === n ? { ...x, [key]: v } : x)) });
    const g = (
      key: string,
      label: string,
      type = "text",
      options?: (string | [string, string])[],
    ) => (
      <Field
        label={label}
        value={item[key]}
        type={type}
        options={options}
        set={(v) => patch(key, v)}
      />
    );
    return (
      <div className="slab stack" key={item.key || i}>
        <div className="row spread">
          <b>
            {i + 1} · {item.title || item.label || "Break"}
          </b>
          <button
            className="danger"
            onClick={() => config({ [k]: list.filter((_, n) => n !== i) })}
          >
            Remove
          </button>
        </div>
        {k === "sessions" && (
          <>
            <div className="grid2">
              {g("title", "Session title")}
              {g("speaker", "Speaker")}
              {g("minutes", "Minimum minutes (0 = checkpoint)", "number")}
              {g("mandatory", "Mandatory for certificates")}
            </div>
          </>
        )}
        {k === "types" && (
          <>
            <div className="grid2">
              {g("title", "Ticket name")}
              {g("price", "Price per person (₹)", "number")}
              {g("cap", "Category capacity", "number")}
              {g("lim", "Max per booking (1–20)", "number")}
              {g("opens", "Sales start", "datetime-local")}
              {g("closes", "Sales end", "datetime-local")}
              {g("session", "Session access", "text", [
                ["", "All sessions"],
                ...s.sessions.map((x) => [x.key, x.title] as [string, string]),
              ])}
              {g("donation", "Allow additional donation")}
            </div>
          </>
        )}
        {k === "fields" ? (
          <>
            <div className="grid2">
              {g("label", "Question")}
              {g("kind", "Answer type", "text", [
                "text",
                "textarea",
                "tel",
                "number",
                "select",
                "radio",
                "checkbox",
                "date",
                "file",
              ])}
              {g("required", "Required")}
              {i > 0 &&
                g("depends", "Show only when", "text", [
                  ["", "Always visible"],
                  ...s.fields
                    .slice(0, i)
                    .map((x) => [x.key, x.label] as [string, string]),
                ])}
              {item.depends && g("equals", "Answer equals")}
            </div>
            {["select", "radio"].includes(item.kind) && (
              <Field
                label="Options, separated by commas"
                value={item.choices.join(",")}
                set={(v) => patch("choices", v.split(","))}
              />
            )}
          </>
        ) : (
          k !== "types" && (
            <div className="grid2">
              {g("starts", "Starts", "datetime-local")}
              {g("ends", "Ends", "datetime-local")}
            </div>
          )
        )}
      </div>
    );
  }
  const save = async () => {
    if (
      !e.title.trim() ||
      !s.venue.trim() ||
      !s.description.trim() ||
      !e.starts ||
      !e.ends ||
      Date.parse(e.ends) <= Date.parse(e.starts)
    )
      throw Error("Check the title, description, dates and venue in Basics.");
    if (
      !s.types.length ||
      s.types.some(
        (t) => !t.title.trim() || t.cap < 1 || t.lim > 20 || t.lim < 1,
      )
    )
      throw Error("Check ticket names, capacities and limits.");
    if (s.certify && !s.signer.trim())
      throw Error("Add a signatory under Attendance or turn off certificates.");
    const x = await api("save", {
      ...e,
      slug: e.slug || slugify(e.title) + "-" + uid().slice(0, 6),
    });
    toast.success("Event saved");
    go("/manage/" + x.id);
  };
  async function generate() {
    const result = await client.functions.invoke("assistant", {
      body: { org, prompt },
    });
    if (result.error)
      throw Error("AI is unavailable. You can keep editing manually.");
    const x = suggested.parse(result.data);
    if (result.data.fallback)
      toast.info("Using the rule-based draft. Gemini is off or unavailable.");
    if (
      !confirm(
        "Apply the suggested event, ₹" +
          x.fee +
          " fee and " +
          x.attendance +
          "% attendance rule to this draft? Review everything before publishing.",
      )
    )
      return;
    const length =
      (Date.parse(e.ends) - Date.parse(e.starts)) /
      Math.max(1, x.agenda.length);
    set({
      ...e,
      title: x.title,
      cap: x.capacity,
      settings: {
        ...s,
        description: x.description,
        rules: x.rules,
        faq: x.faq,
        threshold: x.attendance,
        wording: x.wording,
        types: [{ ...ticketType(), cap: x.capacity, price: x.fee }],
        fields: x.questions.map((label) => ({
          key: uid(),
          label,
          kind: "text",
          choices: [],
          required: false,
          depends: "",
          equals: "",
        })),
        sessions: x.agenda.map((title, i) => ({
          key: uid(),
          title,
          starts: new Date(Date.parse(e.starts) + i * length).toISOString(),
          ends: new Date(Date.parse(e.starts) + (i + 1) * length).toISOString(),
          minutes: 0,
          mandatory: true,
          speaker: "",
        })),
      },
    });
  }
  return (
    <div className="stack mid editor">
      <Link className="textlink" to="/work">
        ← Workspace
      </Link>
      <h1>{id ? "Edit event" : "Create an event"}</h1>
      <div className="step-line">
        <span>
          Step {step + 1} of {steps.length}
        </span>
        <progress max={steps.length} value={step + 1} />
      </div>
      <div className="tabs">
        {steps.map((x, i) => (
          <button
            key={x}
            className={step === i ? "" : "alt"}
            aria-current={step === i ? "step" : undefined}
            onClick={() => next(i)}
          >
            {i + 1}. {x}
          </button>
        ))}
      </div>
      <div className="panel stack">
        <div>
          <h2>{steps[step]}</h2>
          <p>
            {
              [
                "Tell guests what to expect and where to meet.",
                "Add sessions and breaks if your event has a schedule.",
                "Set prices, group sizes and registration rules.",
                "Ask for any extra details you need from guests.",
                "Leave the map empty for general admission.",
                "Choose how to record attendance and award certificates.",
                "Check your details before saving.",
              ][step]
            }
          </p>
        </div>
        {step === 0 && (
          <>
            <details>
              <summary className="textlink cursor-pointer">
                Assisted event draft
              </summary>
              <div className="stack">
                <small>
                  Uses a local template by default. If Gemini is enabled,
                  prompts go to Google. Omit confidential information.
                </small>
                <Field
                  label="Describe your event"
                  type="textarea"
                  value={prompt}
                  set={ask}
                />
                <Action disabled={!prompt} run={generate}>
                  Suggest draft
                </Action>
              </div>
            </details>
            <Field
              label="Event title"
              value={e.title}
              set={(title) => change({ title })}
            />
            <Field
              label="Event URL name (optional)"
              value={e.slug}
              set={(slug) => change({ slug: slug.toLowerCase() })}
              placeholder={slugify(e.title) || "auto-generated"}
            />
            {f("description", "Description", "textarea")}
            <div className="grid2">
              {f("category", "Category", "text", categories)}
              {f("mode", "Format", "text", ["In person", "Online", "Hybrid"])}
              {f("venue", "Venue or meeting details")}
              {f("contact", "Organizer contact")}
              <Field
                label="Event starts"
                type="datetime-local"
                value={e.starts}
                set={(starts) => change({ starts })}
              />
              <Field
                label="Event ends"
                type="datetime-local"
                value={e.ends}
                set={(ends) => change({ ends })}
              />
              {f(
                "zone",
                "Display time zone",
                "text",
                Array.from(
                  new Set([
                    s.zone,
                    "UTC",
                    "Asia/Kolkata",
                    ...Intl.supportedValuesOf("timeZone"),
                  ]),
                ),
              )}
              <div className="link-only">
                <LockKeyhole />
                <div>
                  <b>Link-only registration</b>
                  <p>Publish, then share your invitation link.</p>
                </div>
              </div>
            </div>
            <p>
              Enter all times in your device time zone (
              {Intl.DateTimeFormat().resolvedOptions().timeZone}). Visitors see
              the selected display time zone.
            </p>
            {f("rules", "Instructions", "textarea")}
            {f("faq", "Frequently asked questions", "textarea")}
            {f("chat", "Enable event Q&A")}
            <div className="grid2">
              {file("cover", "Cover image")}
              {file("logo", "Organizer logo")}
            </div>
            {f("accent", "Brand colour", "color")}
            <small>
              Brand images are public. Do not upload confidential content.
            </small>
          </>
        )}
        {step === 1 && (
          <>
            <p>
              Mark each required session. Use a checkpoint for a short activity,
              or set minutes to require session entry and exit.
            </p>
            {s.sessions.map((x, i) => collection("sessions", x, i))}
            <button
              className="alt"
              onClick={() =>
                config({
                  sessions: [
                    ...s.sessions,
                    {
                      key: uid(),
                      title: "Session " + (s.sessions.length + 1),
                      speaker: "",
                      starts: e.starts,
                      ends: e.ends,
                      mandatory: true,
                      minutes: 0,
                    },
                  ],
                })
              }
            >
              Add session
            </button>
            <h3>Excluded breaks and overnight gaps</h3>
            {s.breaks.map((x, i) => collection("breaks", x, i))}
            <button
              className="alt"
              onClick={() =>
                config({
                  breaks: [...s.breaks, { starts: e.starts, ends: e.ends }],
                })
              }
            >
              Add break
            </button>
          </>
        )}
        {step === 2 && (
          <>
            <div className="grid2">
              <Field
                label="Event capacity"
                type="number"
                value={e.cap}
                set={(cap) => change({ cap })}
              />
              {f("meals", "Food coupons per pass", "number")}
              {f("opens", "Registration opens", "datetime-local")}
              {f("closes", "Registration closes", "datetime-local")}
              {f("approval", "Require approval")}
              {f("waitlist", "Enable waiting list")}
              {f("duplicates", "Permit repeated email addresses")}
              {f("transfer", "Allow organizer transfers")}
              {f("cancel", "Allow cancellation before start")}
              {f("dynamic", "Require rotating QR codes")}
              <Field
                label="Promo code"
                value={e.promo || ""}
                set={(promo) => change({ promo })}
              />
              <Field
                label="Discount (%)"
                value={e.discount}
                set={(discount) => change({ discount })}
                type="number"
              />
            </div>
            {f("policy", "Cancellation and refund policy", "textarea")}
            {s.types.map((x, i) => collection("types", x, i))}
            <button
              className="alt"
              onClick={() =>
                config({ types: [...s.types, { ...ticketType(), cap: e.cap }] })
              }
            >
              Add ticket category
            </button>
          </>
        )}
        {step === 3 && (
          <>
            <p>
              Name and email are collected for each attendee. Add extra
              questions once per booking. File uploads require sign-in.
            </p>
            {s.fields.map((x, i) => collection("fields", x, i))}
            <button
              className="alt"
              onClick={() =>
                config({
                  fields: [
                    ...s.fields,
                    {
                      key: uid(),
                      label: "",
                      kind: "text",
                      choices: [],
                      required: false,
                      depends: "",
                      equals: "",
                    },
                  ],
                })
              }
            >
              Add question
            </button>
          </>
        )}
        {step === 4 && (
          <Seats
            items={s.layout}
            set={(layout) => config({ layout })}
            org={org}
            venues={work.data?.venues}
          />
        )}
        {step === 5 && (
          <>
            {f("certify", "Issue attendance certificates")}
            {s.certify && (
              <>
                <p>
                  Default eligibility requires closed attendance intervals for
                  the entire event, all mandatory sessions and final checkout.
                  Breaks are excluded. Add checkpoints to verify presence
                  between entry and exit.
                </p>
                <div className="grid2">
                  {f("threshold", "Attendance required (%)", "number")}
                  {f("grace", "Grace allowance (minutes)", "number")}
                  {f("review", "Require organizer review")}
                  {f("signer", "Authorized signatory")}
                </div>
                {f("heading", "Certificate title")}
                {f("wording", "Certificate wording")}
                {file("signature", "Public signature artwork (optional)")}
                <div
                  className="panel text-center stack"
                  style={{ borderColor: s.accent }}
                >
                  <h2>{s.heading}</h2>
                  <h3>Participant name</h3>
                  <p>
                    {s.wording} {e.title}
                  </p>
                  <b>{s.signer}</b>
                </div>
              </>
            )}
          </>
        )}
        {step === 6 && (
          <>
            <h3>{e.title || "Untitled event"}</h3>
            <p>
              Invitation link only · {s.venue} · {when(e.starts, s.zone)} –{" "}
              {when(e.ends, s.zone)}
            </p>
            <p className="pre">{s.description}</p>
            <p>
              {e.cap} spots · {s.sessions.length} sessions ·{" "}
              {s.layout.filter((x) => x.kind === "seat").length} assigned seats
            </p>
            {s.types.map((t) => (
              <b key={t.key}>
                {t.title} · {money(t.price)} · {t.cap} available
              </b>
            ))}
            <p>
              {s.certify
                ? s.threshold + "% and final checkout required for certificates"
                : "Certification disabled"}
            </p>
            <p className="notice">
              Payments are simulated.{" "}
              {id
                ? "Saving updates this event."
                : "You can preview and publish after saving."}{" "}
              Booking locks ticket and attendance settings.
            </p>
          </>
        )}
        <hr />
        <div className="row spread">
          <button
            className="alt"
            disabled={!step}
            onClick={() => {
              next(step - 1);
              window.scrollTo(0, 0);
            }}
          >
            Back
          </button>
          {step < 6 ? (
            <button
              onClick={() => {
                next(step + 1);
                window.scrollTo(0, 0);
              }}
            >
              Continue →
            </button>
          ) : (
            <Action run={save}>{id ? "Save changes" : "Save draft"}</Action>
          )}
        </div>
      </div>
    </div>
  );
}

import { useState } from "react";
import { useNavigate, useParams, useLocation, Link } from "react-router-dom";
import {
  LockKeyhole,
  CalendarDays,
  MapPin,
  ArrowDown,
  Ticket,
} from "lucide-react";
import { toast } from "sonner";
import {
  Action,
  Field,
  Loading,
  useUser,
  useData,
  live,
  api,
  upload,
  act,
  copy,
} from "./api";
import {
  newGuest,
  guest,
  money,
  when,
  type PublicEvent,
  type Guest,
} from "./model";
import { Cover } from "./main";
import Seats from "./Seats";
function Chat({ event, code }: { event: string; code: string }) {
  const [question, set] = useState(""),
    [answer, show] = useState<{ source: string; text: string }[]>();
  return (
    <div className="panel stack">
      <h3>Ask about this event</h3>
      <Field
        label="Search event details and approved documents"
        value={question}
        set={set}
        placeholder="What is the fee?"
      />
      <Action
        disabled={question.trim().length < 3}
        run={async () =>
          show(await api("ask", { event, code, question }, "knowledge"))
        }
      >
        Find an answer
      </Action>
      {answer?.length === 0 && (
        <p>
          I couldn’t find that in the event materials. Please contact the
          organizer.
        </p>
      )}
      {answer?.map((a, i) => (
        <div className="slab" key={i}>
          <b>{a.source}</b>
          <p className="pre">{a.text}</p>
        </div>
      ))}
    </div>
  );
}
export default function Book() {
  const { slug } = useParams(),
    user = useUser(),
    go = useNavigate();
  const loc = useLocation();
  const code = new URLSearchParams(loc.hash.slice(1)).get("invite") || "";
  const { data: e, error } = useData<PublicEvent>(
    "event",
    { slug, code },
    !!code,
    20000,
  );
  const [cat, choose] = useState(""),
    [guests, set] = useState<Guest[]>([
      { ...newGuest(), email: user?.email || "" },
    ]),
    [answers, answer] = useState<Record<string, any>>({}),
    [promo, apply] = useState(""),
    [donation, give] = useState(0),
    [wait, join] = useState(false),
    [team, name] = useState("");
  live(e?.id);
  if (!code || error?.message.startsWith("Event unavailable"))
    return (
      <section className="panel stack narrow gate">
        <i>
          <LockKeyhole />
        </i>
        <h2>Invitation required</h2>
        <p>
          Open the complete invitation link from your organizer. If it no longer
          works, ask them for a new one.
        </p>
        <Link className="btn alt" to="/passport">
          Find my passes
        </Link>
      </section>
    );
  if (!e) return <Loading error={error} />;
  const s = e.settings,
    t = s.types.find((x) => x.key === cat) || s.types[0],
    assigned = s.layout.some((x) => x.kind === "seat"),
    seats = guests.map((g) => g.seat).filter(Boolean);
  const visible = s.fields.filter(
    (x) => !x.depends || String(answers[x.depends] ?? "") === x.equals,
  );
  const total =
    t.price * guests.length +
    s.layout
      .filter((i) => seats.includes(i.key))
      .reduce((n, i) => n + i.extra, 0) +
    (t.donation ? donation : 0);
  function patch(i: number, data: Partial<Guest>) {
    set(guests.map((g, j) => (i === j ? { ...g, ...data } : g)));
  }
  const submit = async () => {
    const valid = guest.array().safeParse(guests);
    if (!valid.success)
      throw Error("Enter a valid name and email for each attendee.");
    if (assigned && seats.length !== guests.length)
      throw Error("Choose a seat for each attendee.");
    if (visible.some((f) => f.required && !answers[f.key]))
      throw Error("Complete all required questions.");
    const order = await api("reserve", {
      event: e.id,
      code,
      type: t.key,
      guests,
      team,
      answers: Object.fromEntries(visible.map((x) => [x.key, answers[x.key]])),
      promo,
      wait,
      donation,
      source: new URLSearchParams(location.search).get("ref") || "direct",
    });
    go("/pass#key=" + order.access);
  };
  const link = location.href;
  const remaining = Math.max(
    0,
    Math.min(
      e.cap - e.used,
      assigned
        ? s.layout.filter(
            (x) => x.kind === "seat" && !x.blocked && !e.taken[x.key],
          ).length
        : e.cap,
    ),
  );
  const upcoming = s.opens && Date.parse(s.opens) > Date.now();
  const open =
    ["published", "ongoing"].includes(e.state) &&
    !upcoming &&
    Date.parse(e.ends) > Date.now() &&
    (!s.closes || Date.parse(s.closes) > Date.now());
  return (
    <div className="split booking">
      <div className="stack">
        <div className="card">
          <Cover e={e} />
          <section className="panel stack">
            {s.logo && <img className="logo" src={s.logo} alt="Organizer" />}
            <span className="tag">
              {s.category} · {s.mode}
            </span>
            <h1>{e.title}</h1>
            <p>Hosted by {e.organization}</p>
            <div className="fact">
              <CalendarDays />
              <div>
                <b>{when(e.starts, s.zone)}</b>
                <p>
                  Until {when(e.ends, s.zone)} · {s.zone}
                </p>
              </div>
            </div>
            <div className="fact">
              <MapPin />
              <b>{s.venue}</b>
            </div>
            {open && (
              <button
                className="jump"
                onClick={() => document.getElementById("registration")?.focus()}
              >
                Go to registration <ArrowDown size={17} />
              </button>
            )}
            <p className="pre">{s.description}</p>
            {s.sessions.length > 0 && <h3>Schedule</h3>}
            {s.sessions.map((x) => (
              <div className="slab" key={x.key}>
                <b>
                  {x.title} {x.mandatory ? "· Required" : ""}
                </b>
                <p>
                  {x.speaker ? x.speaker + " · " : ""}
                  {when(x.starts, s.zone)} – {when(x.ends, s.zone)}
                </p>
              </div>
            ))}
            {s.certify && (
              <p className="notice">
                Certificates require {s.threshold}% verified attendance,
                completion of mandatory sessions and final checkout.{" "}
                {s.review ? "Organizer review required." : ""}
              </p>
            )}
            {[
              ["Instructions", s.rules],
              ["FAQs", s.faq],
              ["Cancellation policy", s.policy],
              ["Contact", s.contact],
            ].map(
              ([a, b]) =>
                b && (
                  <div key={a}>
                    <h3>{a}</h3>
                    <p className="pre">{b}</p>
                  </div>
                ),
            )}
            <details>
              <summary>Share invitation</summary>
              <p>Anyone you send the link to can open this event.</p>
              <div className="row">
                <button className="alt" onClick={() => copy(link)}>
                  Copy link
                </button>
                <a
                  className="textlink"
                  href={"https://wa.me/?text=" + encodeURIComponent(link)}
                >
                  WhatsApp
                </a>
                <a
                  className="textlink"
                  href={"mailto:?body=" + encodeURIComponent(link)}
                >
                  Email
                </a>
              </div>
            </details>
            {user && (
              <Action
                kind="ghost"
                run={async () => {
                  const reason = prompt("What should we review?");
                  if (reason) {
                    await api("report", { event: e.id, reason, code });
                    toast.success("Report submitted");
                  }
                }}
              >
                Report
              </Action>
            )}
          </section>
        </div>
        {s.chat && <Chat event={e.id!} code={code} />}
      </div>
      <section id="registration" tabIndex={-1} className="panel stack">
        <div className="row spread">
          <h2 className="row">
            <Ticket size={24} /> Register
          </h2>
          <span className="tag">
            {remaining} {remaining === 1 ? "spot" : "spots"} left
          </span>
        </div>
        {!open ? (
          <p>
            {upcoming
              ? "Registration opens " + when(s.opens, s.zone) + " · " + s.zone
              : "Registration is closed. Event status · " + e.state}
          </p>
        ) : (
          <>
            {e.conflict && (
              <div className="notice">
                You already hold a pass for an overlapping event.
              </div>
            )}
            {!user && (
              <p>
                Continue as a guest or{" "}
                <Link
                  className="textlink"
                  to="/login"
                  state={{ invite: loc.pathname + loc.search + loc.hash }}
                >
                  sign in
                </Link>{" "}
                to save this booking in My passes.
              </p>
            )}
            <Field
              label="Ticket category"
              options={s.types.map(
                (x) =>
                  [x.key, x.title + " · " + money(x.price)] as [string, string],
              )}
              value={t.key}
              set={(v) => {
                choose(v);
                set(guests.slice(0, s.types.find((x) => x.key === v)!.lim));
              }}
            />
            {t.session && (
              <small>
                Session access ·{" "}
                {s.sessions.find((x) => x.key === t.session)?.title}
              </small>
            )}
            {guests.map((g, i) => (
              <div key={i} className="slab stack">
                <div className="row spread">
                  <b>
                    Attendee {i + 1} {g.seat ? " · " + g.seat : ""}
                  </b>
                  {i > 0 && (
                    <button
                      className="ghost"
                      onClick={() => set(guests.filter((_, j) => j !== i))}
                    >
                      Remove
                    </button>
                  )}
                </div>
                <Field
                  label="Full name"
                  value={g.name}
                  set={(name) => patch(i, { name })}
                  required
                />
                <Field
                  label="Email"
                  type="email"
                  value={g.email}
                  set={(email) => patch(i, { email })}
                  required
                />
                {s.certify && (
                  <Field
                    label="Show my name on public certificate verification"
                    value={g.consent}
                    set={(consent) => patch(i, { consent })}
                  />
                )}
              </div>
            ))}
            {guests.length < t.lim && (
              <button
                className="alt"
                onClick={() => set([...guests, newGuest()])}
              >
                Add attendee
              </button>
            )}
            {guests.length > 1 && (
              <Field label="Team name (optional)" value={team} set={name} />
            )}
            {visible.map((f) => {
              const val =
                  answers[f.key] ?? (f.kind === "checkbox" ? false : ""),
                patch = (v: unknown) => answer((o) => ({ ...o, [f.key]: v }));
              return f.kind === "file" ? (
                <label key={f.key}>
                  {f.label} {f.required ? "*" : ""}
                  <input
                    type="file"
                    accept="application/pdf,image/png,image/jpeg"
                    onChange={(event) => {
                      const file = event.target.files?.[0];
                      if (file)
                        act(
                          async () => patch(await upload(file, e.id)),
                          "Uploaded",
                        );
                    }}
                  />
                </label>
              ) : f.kind === "radio" ? (
                <fieldset key={f.key}>
                  <legend>{f.label}</legend>
                  {f.choices.map((c) => (
                    <label className="check" key={c}>
                      <input
                        type="radio"
                        name={f.key}
                        checked={val === c}
                        onChange={() => patch(c)}
                      />
                      {c}
                    </label>
                  ))}
                </fieldset>
              ) : (
                <Field
                  key={f.key}
                  label={f.label}
                  type={f.kind}
                  value={val}
                  options={
                    f.kind === "select"
                      ? [["", "Choose"], ...f.choices]
                      : undefined
                  }
                  set={patch}
                  required={f.required}
                />
              );
            })}
            {assigned && (
              <>
                <h3>Select seats</h3>
                <Seats
                  items={s.layout}
                  count={guests.length}
                  selected={seats}
                  taken={e.taken}
                  pick={(keys) =>
                    set(guests.map((g, i) => ({ ...g, seat: keys[i] || "" })))
                  }
                />
              </>
            )}
            {!!total && (
              <Field label="Promo code (optional)" value={promo} set={apply} />
            )}
            {t.donation && (
              <Field
                label="Donation (₹)"
                value={donation}
                set={give}
                type="number"
              />
            )}
            {s.waitlist && (
              <Field
                label="Join the waiting list if full"
                value={wait}
                set={join}
              />
            )}
            <div className="row spread total">
              <b>
                Subtotal · {guests.length}{" "}
                {guests.length === 1 ? "ticket" : "tickets"}
              </b>
              <h2>{money(total)}</h2>
            </div>
            <small>
              {s.approval ? "Organizer approval required. " : ""}Final price
              confirmed at checkout. All payments are simulated.
            </small>
            <Action run={submit}>Reserve tickets</Action>
          </>
        )}
      </section>
    </div>
  );
}

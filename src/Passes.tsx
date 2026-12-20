import { useState, useEffect } from "react";
import { useLocation, useParams, Link } from "react-router-dom";
import {
  ShieldCheck,
  TicketCheck,
  Download,
  Maximize2,
  CalendarDays,
  MapPin,
  Tickets,
  Link2,
  Timer,
} from "lucide-react";
import {
  api,
  act,
  Action,
  Field,
  Loading,
  QR,
  Modal,
  copy,
  useData,
} from "./api";
import { type Pass, type Ticket, money, when, short } from "./model";
import { Ribbons } from "./Artwork";
function Verification({ id }: { id: string }) {
  const { data: d, error } = useData("verify", { id });
  if (!d) return <Loading error={error} />;
  return (
    <section className="panel narrow stack">
      {d.id && !d.revoked ? (
        <>
          <ShieldCheck size={50} color="#087050" />
          <h2>Verified certificate</h2>
        </>
      ) : (
        <h2 className="error">
          {d.id ? "Certificate revoked" : "Certificate not found"}
        </h2>
      )}
      {d.id && (
        <>
          <h3>{d.title}</h3>
          <p>{d.organization}</p>
          {d.name && <b>{d.name}</b>}
          <p>Issued {when(d.issued)}</p>
          <small>{d.id}</small>
        </>
      )}
    </section>
  );
}
function Passport() {
  const { data, error } = useData<Pass[]>("passport");
  if (!data) return <Loading error={error} />;
  return (
    <div className="stack">
      <h1>My passes</h1>
      <p>Tickets, attendance and verified achievements tied to your account.</p>
      {!data.length ? (
        <div className="empty">
          <Tickets />
          <div>
            <h3>No saved passes yet</h3>
            <p>
              Open your invitation while signed in to save a pass here. Booked
              as a guest? Use the private link you saved at checkout.
            </p>
          </div>
        </div>
      ) : (
        ["Upcoming and current", "Past events"].map(
          (x, i) =>
            data.some((d) => Date.parse(d.event.ends) < Date.now() === !!i) && (
              <section className="stack" key={x}>
                <h2>{x}</h2>
                <div className="cards">
                  {data
                    .filter(
                      (d) => Date.parse(d.event.ends) < Date.now() === !!i,
                    )
                    .map((d) => (
                      <Link
                        className="panel stack mini-pass"
                        key={d.order.id}
                        to={"/pass#key=" + d.order.access_key}
                      >
                        <span className="tag">{d.order.state}</span>
                        <h3>{d.event.title}</h3>
                        <p>
                          {d.event.settings.category} ·{" "}
                          {when(d.event.starts, d.event.settings.zone)}
                        </p>
                        {d.tickets.map((t) => (
                          <p key={t.id}>
                            {t.name} · {t.progress.percent}% verified{" "}
                            {t.certificate && !t.certificate.revoked
                              ? "· Certified"
                              : ""}
                          </p>
                        ))}
                      </Link>
                    ))}
                </div>
              </section>
            ),
        )
      )}
    </div>
  );
}
function TicketCard({ t, d, access }: { t: Ticket; d: Pass; access: string }) {
  const [large, enlarge] = useState(false),
    [rating, rate] = useState(5),
    [message, set] = useState("");
  const e = d.event,
    s = e.settings,
    c = t.certificate,
    p = t.progress;
  return (
    <section className="stack">
      <div className="ticket-shell">
        <div className="ticket-head" style={{ backgroundColor: s.accent }}>
          <Ribbons />
          <div className="issuer">
            {s.logo ? <img src={s.logo} alt="" /> : <TicketCheck size={19} />}
            <span>{e.organization || "TrackTheEvent"}</span>
          </div>
          <h2>{e.title}</h2>
          <div className="event-facts">
            <span>
              <CalendarDays />
              {when(e.starts, s.zone)} · {s.zone}
            </span>
            <span>
              <MapPin />
              {s.venue}
            </span>
          </div>
        </div>
        <div className="ticket-person">
          <div>
            <small>Attendee</small>
            <h3>{t.name}</h3>
            <b>{s.types.find((x) => x.key === d.order.type)?.title}</b>
          </div>
          <div className="seat">
            <small>{t.seat ? "Seat" : "Admit"}</small>
            <strong>{t.seat || "01"}</strong>
          </div>
        </div>
        <div className="tear" />
        <div className="ticket-code">
          {t.qr ? (
            <>
              <button
                className="enlarge"
                aria-label="Enlarge QR code"
                onClick={() => enlarge(true)}
              >
                <QR value={t.qr} />
                <Maximize2 size={15} />
              </button>
              <div>
                <span className="tag green">
                  <ShieldCheck size={16} />
                  {s.dynamic ? "Rotating QR" : "Entry pass"}
                </span>
                <h3>
                  {s.dynamic ? "Keep this page open" : "Show at the gate"}
                </h3>
                <p>
                  {s.dynamic
                    ? "This code refreshes automatically."
                    : "Scan at entry, at sessions and when leaving."}
                </p>
                <small>PASS · {short(t.id)}</small>
              </div>
              {large && (
                <Modal title={t.name} close={() => enlarge(false)}>
                  <div className="giant-qr">
                    <QR value={t.qr} />
                    <b>{e.title}</b>
                    <p>
                      {t.seat ? "Seat " + t.seat + " · " : ""}
                      {short(t.id)}
                    </p>
                  </div>
                </Modal>
              )}
            </>
          ) : (
            <p>QR code unavailable</p>
          )}
        </div>
        <div className="ticket-end">
          <b>TrackTheEvent</b>
          <span>ADMIT ONE</span>
        </div>
      </div>
      {t.qr && !s.dynamic && (
        <Action
          run={async () => {
            await (await import("./pdf")).ticket(d, t);
          }}
        >
          <Download size={18} />
          Download ticket PDF
        </Action>
      )}
      <div className="panel stack">
        <div className="row spread">
          <b>Verified attendance</b>
          <strong>{p.percent}%</strong>
        </div>
        <progress max={100} value={p.percent} className="w-full" />
        <p>
          {Math.floor(p.seconds / 60)} of {Math.floor(p.required / 60)} minutes
          ·{" "}
          {p.inside
            ? "Checked in"
            : p.closed
              ? "Checked out"
              : "No completed visit"}{" "}
          {s.meals > 0 && (
            <>
              · {t.meals} of {s.meals} coupons used
            </>
          )}
        </p>
        {p.sessions.map((x, i) => (
          <p key={i}>
            {x.title} ·{" "}
            {x.passed ? "Complete" : x.mandatory ? "Required" : "Optional"} ·{" "}
            {Math.floor(x.seconds / 60)} min
          </p>
        ))}
        {s.certify && (
          <div className="slab stack">
            {c && !c.revoked ? (
              <>
                <span className="tag green">Certificate issued</span>
                <Action
                  run={async () => {
                    await (await import("./pdf")).certificate(c);
                  }}
                >
                  Download certificate PDF
                </Action>
                <Link className="textlink" to={"/verify/" + c.id}>
                  Verify certificate ↗
                </Link>
              </>
            ) : (
              <p>
                {c?.revoked
                  ? "Certificate revoked"
                  : Date.now() < Date.parse(e.ends)
                    ? "Eligibility will be checked after the event."
                    : "Certificate requirements or review incomplete."}
              </p>
            )}
          </div>
        )}
        {Date.now() > Date.parse(e.ends) && (
          <details>
            <summary>Rate the event</summary>
            <div className="stack">
              <Field
                label="Rating out of 5"
                type="number"
                min={1}
                max={5}
                value={rating}
                set={rate}
              />
              <Field
                label="Feedback"
                value={message}
                set={set}
                type="textarea"
              />
              <Action
                run={() =>
                  act(
                    () =>
                      api("feedback", {
                        access,
                        ticket: t.id,
                        rating,
                        message,
                      }),
                    "Feedback saved",
                  )
                }
              >
                Submit feedback
              </Action>
            </div>
          </details>
        )}
      </div>
    </section>
  );
}

function Countdown({ until }: { until: string }) {
  const [now, setNow] = useState(Date.now);
  useEffect(() => {
    const interval = setInterval(() => setNow(Date.now()), 1000);
    return () => clearInterval(interval);
  }, []);
  const n = Math.max(0, Math.ceil((Date.parse(until) - now) / 1000));
  return (
    <div className="hold">
      <Timer size={18} />
      {n
        ? "Reserved for " +
          Math.floor(n / 60) +
          ":" +
          String(n % 60).padStart(2, "0")
        : "Checking availability…"}
    </div>
  );
}

function PassView({ access }: { access: string }) {
  const {
      data: d,
      error,
      refetch,
    } = useData<Pass>("pass", { access }, true, 8000),
    [selected, pick] = useState(""),
    [method, select] = useState("UPI");
  if (!d) return <Loading error={error} />;
  const { event: e, order: o } = d,
    s = e.settings,
    confirmed = o.state === "confirmed",
    current = d.tickets.find((t) => t.id === selected) || d.tickets[0];
  const pay = (outcome: string) =>
    act(async () => {
      await api("pay", { access, method: o.amount ? method : "Free", outcome });
      await refetch();
    });
  return (
    <div className="stack pass-view">
      <div className="row spread">
        <span className={confirmed ? "tag green" : "tag"}>
          <TicketCheck size={17} />
          {o.state}
        </span>
        <button className="ghost" onClick={() => copy(location.href)}>
          <Link2 size={17} />
          Copy private access link
        </button>
      </div>
      {d.notices.map((n, i) => (
        <div key={i} className="notice">
          {n.body}
        </div>
      ))}
      {confirmed && current && (
        <>
          {d.tickets.length > 1 && (
            <Field
              label="Choose a pass"
              value={current.id}
              options={d.tickets.map((t, i) => [
                t.id,
                i + 1 + ". " + t.name + (t.seat ? " · " + t.seat : ""),
              ])}
              set={pick}
            />
          )}
          <TicketCard key={current.id} d={d} t={current} access={access} />
        </>
      )}
      <div className="panel stack checkout">
        {confirmed ? (
          <h2>Booking details</h2>
        ) : (
          <>
            <h1>{e.title}</h1>
            <p>
              {when(e.starts, s.zone)} · {s.zone} · {s.venue}
            </p>
          </>
        )}
        <div className="row spread total">
          <b>
            {d.tickets.length}{" "}
            {d.tickets.length === 1 ? "attendee" : "attendees"}{" "}
            {o.team && "· " + o.team}
          </b>
          <h2>{money(o.amount)}</h2>
        </div>
        {o.state === "held" && (
          <>
            <Countdown until={o.until_at} />
            <h3>Complete checkout</h3>
            <p>
              {o.amount
                ? "This payment is a simulation. No money will move."
                : "Confirm below to get your passes."}
            </p>
            {!!o.amount && (
              <Field
                label="Payment method · Simulation"
                value={method}
                set={select}
                options={["UPI", "Card", "Net banking", "Wallet"]}
              />
            )}
            <Action run={() => pay("success")}>
              {o.amount
                ? "Simulate payment · " + money(o.amount)
                : "Confirm free tickets"}
            </Action>
            {!!o.amount && (
              <Action kind="ghost" run={() => pay("failure")}>
                Simulate failure
              </Action>
            )}
          </>
        )}
        {o.state === "review" && (
          <p>
            Awaiting organizer approval. Reopen this link for checkout after
            approval.
          </p>
        )}
        {o.state === "waiting" && (
          <p>
            On the waiting list. If a place opens up, check this link to claim
            it within 15 minutes.
          </p>
        )}
        <p className="notice">
          Save your private access link. Anyone with it can manage this booking.
          Passes are not sent by email.
        </p>

        {d.payments.map((x, i) => (
          <p key={i}>
            {x.method} · {x.result} · ₹{x.amount} · {when(x.created)}
          </p>
        ))}
        {o.state === "confirmed" && (
          <Action
            kind="alt"
            run={async () => {
              await (await import("./pdf")).receipt(d);
            }}
          >
            Download simulated receipt
          </Action>
        )}
        {(["review", "waiting", "held"].includes(o.state) ||
          (o.state === "confirmed" &&
            s.cancel &&
            Date.now() < Date.parse(e.starts))) && (
          <Action
            kind="danger"
            run={async () => {
              if (confirm("Cancel all tickets in this booking?"))
                await act(() => api("cancel", { access }));
            }}
          >
            Cancel booking
          </Action>
        )}
      </div>
    </div>
  );
}
export default function Passes() {
  const { id } = useParams(),
    loc = useLocation();
  if (id) return <Verification id={id} />;
  return loc.pathname === "/passport" ? (
    <Passport />
  ) : (
    <PassView
      access={new URLSearchParams(loc.hash.slice(1)).get("key") || ""}
    />
  );
}

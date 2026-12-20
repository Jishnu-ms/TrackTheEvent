import { useState } from "react";
import { useLocation, useParams, Link } from "react-router-dom";
import { ShieldCheck, TicketCheck } from "lucide-react";
import { api, act, Action, Field, Loading, QR, copy, useData } from "./api";
import { type Pass, type Ticket, money, when, short } from "./model";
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
      <h1>My passport</h1>
      <p>Tickets, attendance and verified achievements tied to your account.</p>
      {!data.length ? (
        <Link className="btn" to="/">
          Browse events
        </Link>
      ) : (
        ["Upcoming and current", "Past events"].map((x, i) => (
          <section className="stack" key={x}>
            <h2>{x}</h2>
            <div className="cards">
              {data
                .filter((d) => Date.parse(d.event.ends) < Date.now() === !!i)
                .map((d) => (
                  <Link
                    className="panel stack"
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
        ))
      )}
    </div>
  );
}
function TicketCard({ t, d, access }: { t: Ticket; d: Pass; access: string }) {
  const [rating, rate] = useState(5),
    [message, set] = useState("");
  const e = d.event,
    s = e.settings,
    c = t.certificate,
    p = t.progress;
  return (
    <section
      className="panel stack"
      style={{ borderTop: "6px solid " + s.accent }}
    >
      <div className="row spread">
        <div>
          <div className="tag">
            {s.types.find((x) => x.key === d.order.type)?.title}
          </div>
          <h2>{t.name}</h2>
          <p>
            {t.seat ? "Seat " + t.seat : "General admission"} · {short(t.id)}
          </p>
        </div>
        {s.logo && <img src={s.logo} className="logo" alt="Organizer" />}
      </div>
      {t.qr && (
        <>
          <QR value={t.qr} />
          <small className="text-center">
            {s.dynamic
              ? "Rotating pass · Keep this page open at the gate."
              : "Show this QR at entry, session checkpoints and checkout."}
          </small>
          {!s.dynamic && (
            <Action
              kind="alt"
              run={async () => {
                await (await import("./pdf")).ticket(d, t);
              }}
            >
              Download ticket PDF
            </Action>
          )}
        </>
      )}
      <hr />
      <div className="row spread">
        <b>Verified attendance</b>
        <strong>{p.percent}%</strong>
      </div>
      <progress max={100} value={p.percent} className="w-full" />
      <p>
        {Math.floor(p.seconds / 60)} of {Math.floor(p.required / 60)} minutes ·{" "}
        {p.inside
          ? "Checked in"
          : p.closed
            ? "Checked out"
            : "No completed visit"}{" "}
        · {t.meals} of {s.meals} coupons used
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
            <Field label="Feedback" value={message} set={set} type="textarea" />
            <Action
              run={() =>
                act(
                  () =>
                    api("feedback", { access, ticket: t.id, rating, message }),
                  "Feedback saved",
                )
              }
            >
              Submit feedback
            </Action>
          </div>
        </details>
      )}
    </section>
  );
}
function PassView({ access }: { access: string }) {
  const {
      data: d,
      error,
      refetch,
    } = useData<Pass>("pass", { access }, true, 8000),
    [method, select] = useState("UPI");
  if (!d) return <Loading error={error} />;
  const { event: e, order: o } = d,
    s = e.settings;
  const pay = (outcome: string) =>
    act(async () => {
      await api("pay", { access, method: o.amount ? method : "Free", outcome });
      await refetch();
    });
  return (
    <div className="mid stack">
      <div className="panel stack">
        <div className="row spread">
          <span className="tag">
            <TicketCheck size={17} />
            {o.state}
          </span>
          <button className="ghost" onClick={() => copy(location.href)}>
            Copy private access link
          </button>
        </div>
        <h1>{e.title}</h1>
        <p>
          {when(e.starts, s.zone)} · {s.zone} · {s.venue}
        </p>
        <b>
          {d.tickets.length} attendee(s) · {money(o.amount)}{" "}
          {o.team && "· " + o.team}
        </b>
        <p className="notice">
          Save this private link. Anyone with it can view this booking and
          manage its passes.
        </p>
        {o.state === "held" && (
          <>
            <h3>Complete checkout</h3>
            <p>Reserved until {when(o.until_at)}. No money will move.</p>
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
        {d.notices.map((n, i) => (
          <div key={i} className="notice">
            {n.body}
          </div>
        ))}
        {d.payments.map((x) => (
          <p key={x.result}>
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
      {o.state === "confirmed" &&
        d.tickets.map((t) => (
          <TicketCard key={t.id} d={d} t={t} access={access} />
        ))}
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

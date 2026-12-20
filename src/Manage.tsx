import { useState } from "react";
import { Link2, LockKeyhole, RefreshCw } from "lucide-react";
import { Link, useParams } from "react-router-dom";
import { ScanLine, Share2 } from "lucide-react";
import {
  BarChart,
  Bar,
  XAxis,
  YAxis,
  Tooltip,
  ResponsiveContainer,
} from "recharts";
import { toast } from "sonner";
import {
  Action,
  Field,
  Loading,
  Modal,
  QR,
  copy,
  api,
  act,
  useData,
  live,
  client,
  refresh,
} from "./api";
import { Stats } from "./Work";
import {
  when,
  money,
  eventLink,
  short,
  type Ticket,
  type EventData,
} from "./model";
import Seats from "./Seats";
type Dashboard = {
  event: EventData;
  tickets: Ticket[];
  staff: { email: string; member: string; permissions: string[] }[];
  scans: {
    id: string;
    action: string;
    result: string;
    gate: string;
    created: string;
    ticket: string;
  }[];
  notices: { body: string }[];
};
function Documents({ event }: { event: string }) {
  const docs = useData("list", { event }, true, undefined, "knowledge");
  const [file, pick] = useState<File>();
  return (
    <section className="panel stack">
      <h2>Event knowledge</h2>
      <p>
        Upload approved, shareable text only. Visitors with event access can
        read excerpts. Maximum 10 documents, 2 MB each. Scanned PDFs need OCR
        first.
      </p>
      <input
        type="file"
        accept=".txt,.pdf"
        onChange={(e) => pick(e.target.files?.[0])}
      />
      <Action
        disabled={!file}
        run={() =>
          act(async () => {
            const text = await (await import("./reports")).parseDoc(file!);
            await api("add", { event, title: file!.name, text }, "knowledge");
            pick(undefined);
          }, "Document indexed")
        }
      >
        Approve and index
      </Action>
      {docs.data?.map((x: any) => (
        <div className="row spread" key={x.id}>
          {x.title}
          <Action
            kind="danger"
            run={() =>
              act(() => api("delete", { event, id: x.id }, "knowledge"))
            }
          >
            Remove
          </Action>
        </div>
      ))}
    </section>
  );
}
function Person({
  t,
  e,
  close,
}: {
  t: Ticket;
  e: EventData;
  close: () => void;
}) {
  const [entered, first] = useState(e.starts),
    [exited, last] = useState(e.ends),
    [reason, note] = useState(""),
    [session, scope] = useState(""),
    [replace, toggle] = useState(false);
  const o = t.order,
    p = t.progress;
  const run = async (op: string, args: object = {}) => {
    if (
      !confirm(
        "Confirm " +
          op +
          " for this " +
          (["approve", "reject", "cancel"].includes(op)
            ? "entire booking"
            : "participant") +
          "?",
      )
    )
      return;
    await act(async () => {
      const r = await api(op, {
        event: e.id,
        ticket: t.id,
        order: o.id,
        ...args,
      });
      close();
      if (op === "transfer")
        prompt(
          "Share this new private link only with the recipient",
          location.origin + "/pass#key=" + r.access,
        );
    }, "Record updated");
  };
  return (
    <Modal title={t.name} close={close}>
      <div className="stack">
        <p>
          {t.email} · {o.state} · {t.seat || "No assigned seat"}
          <br />
          {o.team} · {money(o.amount)} per booking · {o.source}
        </p>
        {Object.entries(o.details).map(([k, v]) => {
          const f = e.settings.fields.find((x) => x.key === k);
          return (
            <div className="row" key={k}>
              <b>{f?.label}</b>
              {f?.kind === "file" ? (
                <Action
                  kind="ghost"
                  run={async () => {
                    const r = await client.storage
                      .from("tte-forms")
                      .createSignedUrl(v, 60, { download: true });
                    if (r.error) throw r.error;
                    location.assign(r.data.signedUrl);
                  }}
                >
                  Download attachment
                </Action>
              ) : (
                <p>{String(v)}</p>
              )}
            </div>
          );
        })}
        <div className="row">
          {o.state === "review" && (
            <>
              <Action run={() => run("approve")}>Approve</Action>
              <Action kind="danger" run={() => run("reject")}>
                Reject
              </Action>
            </>
          )}
          {["confirmed", "waiting", "held"].includes(o.state) && (
            <Action kind="danger" run={() => run("cancel")}>
              Cancel booking{" "}
              {o.amount && o.state === "confirmed" ? "and simulate refund" : ""}
            </Action>
          )}
          {o.state === "confirmed" && e.settings.transfer && (
            <Action
              kind="alt"
              run={async () => {
                const name = prompt("New attendee name"),
                  email = prompt("New attendee email");
                if (email && name) await run("transfer", { name, email });
              }}
            >
              Transfer single ticket
            </Action>
          )}
        </div>
        {o.state === "confirmed" && (
          <>
            <h3>{p.percent}% verified</h3>
            <p>
              {p.inside
                ? "On site"
                : p.closed
                  ? "Checked out"
                  : "Missing checkout"}{" "}
              · {p.eligible ? "Eligible" : "Requirements pending"}
            </p>
            {p.sessions.map((s, i) => (
              <p key={i}>
                {s.title} · {s.passed ? "Complete" : "Incomplete"} ·{" "}
                {Math.floor(s.seconds / 60)} minutes
              </p>
            ))}
            {t.feedback && (
              <p>
                Feedback · {t.feedback.rating}/5 · {t.feedback.message}
              </p>
            )}
            <div className="row">
              {e.settings.review && (
                <Action run={() => run("review")}>Approve review</Action>
              )}
              {t.certificate && !t.certificate.revoked && (
                <Action kind="danger" run={() => run("revoke")}>
                  Revoke certificate
                </Action>
              )}
              {p.eligible && (
                <Action kind="alt" run={() => run("reissue")}>
                  Reissue certificate
                </Action>
              )}
            </div>
            <details>
              <summary className="cursor-pointer textlink">
                Correct attendance
              </summary>
              <div className="stack">
                <Field
                  label="Scope"
                  options={[
                    ["", "Event"],
                    ...e.settings.sessions.map(
                      (x) => [x.key, x.title] as [string, string],
                    ),
                  ]}
                  value={session}
                  set={scope}
                />
                <div className="grid2">
                  <Field
                    label="Entry"
                    value={entered}
                    set={first}
                    type="datetime-local"
                  />
                  <Field
                    label="Exit"
                    value={exited}
                    set={last}
                    type="datetime-local"
                  />
                </div>
                <Field
                  label="Replace existing intervals for this scope"
                  value={replace}
                  set={toggle}
                />
                <Field
                  label="Reason for correction"
                  value={reason}
                  set={note}
                />
                <Action
                  run={() =>
                    run("correct", {
                      entered,
                      exited,
                      reason,
                      session,
                      replace,
                    })
                  }
                >
                  Record correction
                </Action>
              </div>
            </details>
          </>
        )}
      </div>
    </Modal>
  );
}
export default function Manage() {
  const { id: event } = useParams(),
    { data: d, error } = useData<Dashboard>(
      "dashboard",
      { event },
      true,
      20000,
    );
  live(event);
  const [tab, open] = useState("Overview"),
    [search, filter] = useState(""),
    [status, select] = useState("All"),
    [person, view] = useState(""),
    [email, set] = useState(""),
    [perms, grant] = useState(["entry", "exit", "session", "food"]),
    [body, type] = useState(""),
    [from, first] = useState(""),
    [to, last] = useState(""),
    [share, toggle] = useState(false),
    [page, setPage] = useState(0);
  if (!d) return <Loading error={error} />;
  const { event: e, tickets: all } = d,
    s = e.settings,
    link = eventLink(e),
    record = all.find((t) => t.id === person);
  const tickets = all.filter(
    (t) =>
      (!from || t.order.created.slice(0, 10) >= from) &&
      (!to || t.order.created.slice(0, 10) <= to),
  );
  const orders = Array.from(
    new Map(tickets.map((t) => [t.order.id, t.order])).values(),
  );
  const confirmed = tickets.filter((t) => t.order.state === "confirmed");
  const rows = tickets.filter(
    (t) =>
      (status === "All" || status === t.order.state) &&
      [
        t.name,
        t.email,
        t.seat,
        t.order.team,
        short(t.id),
        s.types.find((x) => x.key === t.order.type)?.title,
      ]
        .join(" ")
        .toLowerCase()
        .includes(search.toLowerCase()),
  );
  const change = (state: string) =>
    act(async () => {
      if (
        state === "cancelled" &&
        !confirm(
          "Cancel the event, invalidate tickets and simulate all required refunds?",
        )
      )
        return;
      await api("state", { event, state });
    });
  const chart = [...new Set(tickets.map((t) => t.order.created.slice(0, 10)))]
    .sort()
    .map((day) => ({
      day,
      Registrations: tickets.filter((t) => t.order.created.startsWith(day))
        .length,
      Sales: orders
        .filter((o) => o.created.startsWith(day) && o.state === "confirmed")
        .reduce((n, o) => n + o.amount, 0),
    }));
  return (
    <div className="stack">
      <Link className="textlink" to="/work">
        ← Workspace
      </Link>
      <div className="row spread management">
        <div>
          <div className="row">
            <span className="tag">{e.state}</span>
            <small className="row">
              <LockKeyhole size={14} />
              Link only
            </small>
          </div>
          <h1>{e.title}</h1>
          <p>
            {when(e.starts, s.zone)} · {s.venue}
          </p>
        </div>
        <div className="row">
          <Link className="btn alt" to={"/scan/" + event}>
            <ScanLine size={18} />
            Scanner
          </Link>
          {["published", "ongoing"].includes(e.state) && (
            <button onClick={() => copy(link)}>
              <Link2 size={18} />
              Copy invite link
            </button>
          )}
          <button className="alt" onClick={() => toggle(true)}>
            <Share2 size={17} />
            Share
          </button>
          {e.state === "draft" && (
            <Action run={() => change("published")}>Publish event</Action>
          )}
        </div>
      </div>
      <div className="tabs">
        {[
          "Overview",
          "Attendees",
          "Seating",
          "Team",
          "Activity",
          "Settings",
        ].map((x) => (
          <button
            key={x}
            className={tab === x ? "" : "alt"}
            onClick={() => open(x)}
          >
            {x}
          </button>
        ))}
      </div>
      {["Overview", "Attendees"].includes(tab) && (
        <div className="row">
          <div className="fit">
            <Field
              label="Booked from (UTC)"
              type="date"
              value={from}
              set={(v) => {
                first(v);
                setPage(0);
              }}
            />
          </div>
          <div className="fit">
            <Field
              label="Through"
              type="date"
              value={to}
              set={(v) => {
                last(v);
                setPage(0);
              }}
            />
          </div>
        </div>
      )}
      {tab === "Overview" && (
        <>
          <Stats
            items={{
              Registrations: tickets.length,
              Confirmed: confirmed.length,
              "Available now": Math.max(
                0,
                Math.min(
                  e.cap,
                  s.layout.some((x) => x.kind === "seat")
                    ? s.layout.filter((x) => x.kind === "seat" && !x.blocked)
                        .length
                    : e.cap,
                ) - all.filter((t) => t.active).length,
              ),
              "On site": confirmed.filter((t) => t.progress.inside).length,
              "Simulated sales":
                "₹" +
                orders
                  .filter((o) => o.state === "confirmed")
                  .reduce((n, o) => n + o.amount, 0),
              "Held orders": orders.filter((o) => o.state === "held").length,
              Refunds:
                "₹" +
                orders
                  .filter((o) => o.state === "refunded")
                  .reduce((n, o) => n + o.amount, 0),
              "Avg. verified":
                (
                  confirmed.reduce((n, t) => n + t.progress.percent, 0) /
                  (confirmed.length || 1)
                ).toFixed(1) + "%",
              Eligible: confirmed.filter((t) => t.progress.eligible).length,
              Issued: confirmed.filter(
                (t) => t.certificate && !t.certificate.revoked,
              ).length,
            }}
          />
          <div className="grid2">
            {(["Registrations", "Sales"] as const).map((k) => (
              <div key={k} className="panel stack">
                <h3>{k === "Sales" ? "Simulated sales (INR)" : k}</h3>
                {chart.length ? (
                  <ResponsiveContainer width="100%" height={205}>
                    <BarChart data={chart}>
                      <XAxis dataKey="day" fontSize={11} />
                      <YAxis width={44} allowDecimals={false} />
                      <Tooltip />
                      <Bar
                        dataKey={k}
                        fill={k === "Sales" ? "#158365" : "#4a42da"}
                        radius={[6, 6, 0, 0]}
                        maxBarSize={55}
                      />
                    </BarChart>
                  </ResponsiveContainer>
                ) : (
                  <p>No bookings in this range.</p>
                )}
              </div>
            ))}
          </div>
          <div className="grid2">
            <section className="panel stack">
              <h3>Confirmed by category</h3>
              {s.types.map((x) => (
                <div className="row spread" key={x.key}>
                  {x.title}
                  <b>
                    {confirmed.filter((t) => t.order.type === x.key).length} /{" "}
                    {x.cap}
                  </b>
                </div>
              ))}
            </section>
            <section className="panel stack">
              <h3>Session attendance</h3>
              {!s.sessions.length && <p>No sessions scheduled.</p>}
              {s.sessions.map((x) => (
                <div className="row spread" key={x.key}>
                  {x.title}
                  <b>
                    {
                      confirmed.filter((t) =>
                        t.progress.sessions.some(
                          (a) => a.title === x.title && a.passed,
                        ),
                      ).length
                    }{" "}
                    completed
                  </b>
                </div>
              ))}
            </section>
          </div>
        </>
      )}
      {tab === "Attendees" && (
        <section className="panel stack">
          <div className="row spread">
            <h2>Participants · {rows.length}</h2>
            <div className="row">
              {["CSV", "Excel"].map((x) => (
                <Action
                  key={x}
                  kind="alt"
                  run={async () => {
                    (await import("./reports")).report(e, rows, x === "Excel");
                  }}
                >
                  Export {x}
                </Action>
              ))}
            </div>
          </div>
          <div className="grid2">
            <Field
              label="Name, seat, team, ticket or email"
              value={search}
              set={(v) => {
                filter(v);
                setPage(0);
              }}
            />
            <Field
              label="Booking status"
              value={status}
              set={(v) => {
                select(v);
                setPage(0);
              }}
              options={[
                "All",
                "confirmed",
                "held",
                "waiting",
                "review",
                "cancelled",
                "failed",
                "refunded",
                "expired",
                "rejected",
              ]}
            />
          </div>
          <div className="scroll">
            <table className="table">
              <thead>
                <tr>
                  {[
                    "Participant",
                    "Seat",
                    "Status",
                    "Verified",
                    "Certificate",
                    "",
                  ].map((x) => (
                    <th key={x}>{x}</th>
                  ))}
                </tr>
              </thead>
              <tbody>
                {rows.slice(page * 30, page * 30 + 30).map((t) => (
                  <tr key={t.id}>
                    <td>
                      <b>{t.name}</b>
                      <p>{t.email}</p>
                    </td>
                    <td>{t.seat || "—"}</td>
                    <td>{t.order.state}</td>
                    <td>{t.progress.percent}%</td>
                    <td>
                      {t.certificate
                        ? t.certificate.revoked
                          ? "Revoked"
                          : "Issued"
                        : t.progress.eligible
                          ? "Eligible"
                          : "—"}
                    </td>
                    <td>
                      <button className="alt" onClick={() => view(t.id)}>
                        Manage
                      </button>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
          <div className="row">
            {page > 0 && (
              <button onClick={() => setPage(page - 1)}>Previous</button>
            )}
            {(page + 1) * 30 < rows.length && (
              <button onClick={() => setPage(page + 1)}>Next</button>
            )}
          </div>
        </section>
      )}
      {tab === "Seating" && (
        <section className="panel stack">
          <h2>Venue</h2>
          {s.layout.length ? (
            <Seats
              items={s.layout}
              taken={Object.fromEntries(
                all
                  .filter((t) => t.active && t.seat)
                  .map((t) => [t.seat, t.order.state]),
              )}
            />
          ) : (
            <p>General admission · No assigned seats.</p>
          )}
        </section>
      )}
      {tab === "Team" && (
        <section className="panel stack">
          <h2>Event staff</h2>
          <p>
            Assign a verified email address. Share the workspace link with your
            staff member so they can sign in and accept their assignment.
          </p>
          <Field label="Staff email" type="email" value={email} set={set} />
          <div className="row">
            {["entry", "exit", "session", "food"].map((x) => (
              <Field
                key={x}
                label={x}
                value={perms.includes(x)}
                set={(on) =>
                  grant(on ? [...perms, x] : perms.filter((p) => p !== x))
                }
              />
            ))}
          </div>
          <div className="row">
            <Action
              disabled={!email.includes("@")}
              run={() =>
                act(async () => {
                  await api("invite", { event, email, permissions: perms });
                  set("");
                }, "Staff assigned")
              }
            >
              Assign staff
            </Action>
            <button
              className="alt"
              onClick={() => copy(location.origin + "/work")}
            >
              Copy workspace link
            </button>
          </div>
          {d.staff.map((x) => (
            <div className="row spread" key={x.email}>
              <p>
                {x.email} · {x.member ? "Active" : "Pending"} ·{" "}
                {x.permissions.join(", ")}
              </p>
              <Action
                kind="danger"
                run={() => act(() => api("remove", { event, email: x.email }))}
              >
                Remove
              </Action>
            </div>
          ))}
        </section>
      )}
      {tab === "Activity" && (
        <div className="grid2">
          <div className="panel stack">
            <h3>Announcements</h3>
            <Field
              label="Message for pass holders"
              value={body}
              set={type}
              type="textarea"
            />
            <Action
              disabled={!body}
              run={() =>
                act(async () => {
                  await api("notice", { event, body });
                  type("");
                }, "Posted")
              }
            >
              Post to passes
            </Action>
            {d.notices.map((x, i) => (
              <p key={i}>{x.body}</p>
            ))}
          </div>
          <div className="panel stack">
            <h3>Latest scans</h3>
            {!d.scans.length && <p>No scans recorded.</p>}
            {d.scans.map((x) => (
              <p key={x.id}>
                {when(x.created)} · {x.gate} · {x.action} · {x.result} ·{" "}
                {x.ticket && short(x.ticket)}
              </p>
            ))}
          </div>
        </div>
      )}
      {tab === "Settings" && (
        <>
          <section className="panel stack">
            <h3>Event controls</h3>
            <div className="row">
              <Link className="btn alt" to={link}>
                Preview
              </Link>
              {!all.length && (
                <Link className="btn alt" to={"/edit/" + e.org + "/" + e.id}>
                  Edit
                </Link>
              )}
              <Link className="btn alt" to={"/edit/" + e.org + "?copy=" + e.id}>
                Duplicate
              </Link>
              {e.state !== "cancelled" &&
                [
                  "draft",
                  "published",
                  "ongoing",
                  "completed",
                  "archived",
                  "cancelled",
                ]
                  .filter((x) => x !== e.state)
                  .map((x) => (
                    <Action
                      key={x}
                      kind={x === "cancelled" ? "danger" : "alt"}
                      run={() => change(x)}
                    >
                      {x === "draft"
                        ? "Unpublish"
                        : x === "cancelled"
                          ? "Cancel event"
                          : "Set " + x}
                    </Action>
                  ))}
            </div>
            <p>
              Ticketing and attendance settings lock after the first booking.
              Duplicate the event to create an editable copy.
            </p>
          </section>
          {s.chat && <Documents event={event!} />}
        </>
      )}
      {record && <Person t={record} e={e} close={() => view("")} />}
      {share && (
        <Modal title="Share registration" close={() => toggle(false)}>
          <div className="stack">
            {e.state === "draft" && (
              <p className="notice">
                Publish the event before inviting attendees.
              </p>
            )}
            <p>
              Only people with this link or its QR code can open the event.
              Anyone with the link can forward it.
            </p>
            <QR value={link} />
            <input
              aria-label="Invitation link"
              readOnly
              value={link}
              onFocus={(e) => e.target.select()}
            />
            <button onClick={() => copy(link)}>Copy registration link</button>
            <div className="row">
              <a
                className="btn alt"
                href={"mailto:?body=" + encodeURIComponent(link)}
              >
                Email
              </a>
              <a
                className="btn alt"
                href={"https://wa.me/?text=" + encodeURIComponent(link)}
              >
                WhatsApp
              </a>
              <Link className="textlink" to={link}>
                Preview
              </Link>
            </div>
            <hr />
            <Action
              kind="ghost"
              run={async () => {
                if (
                  !confirm(
                    "Replace this invitation? The old link and registration QR will stop working. Existing bookings and passes will stay valid.",
                  )
                )
                  return;
                await api("renew_invite", { event, code: e.secret });
                await refresh();
                toast.success("New link ready to share");
              }}
            >
              <RefreshCw size={16} />
              Replace invitation link
            </Action>
          </div>
        </Modal>
      )}
    </div>
  );
}

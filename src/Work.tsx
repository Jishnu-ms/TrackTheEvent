import { useState } from "react";
import { Link, useSearchParams, Navigate } from "react-router-dom";
import {
  Plus,
  ScanLine,
  CalendarDays,
  MapPin,
  Users,
  CircleCheckBig,
  Wallet,
  DoorOpen,
  Tickets,
  Hourglass,
  BadgeCheck,
  ChartColumn,
  RotateCcw,
  CalendarClock,
  Link2,
} from "lucide-react";
import { api, act, Action, Field, Loading, useData, Modal } from "./api";
import { money, when, type Home, type WorkspaceData } from "./model";
import { Cover } from "./main";
export function Stats({ items }: { items: Record<string, string | number> }) {
  const icons: Record<string, typeof Users> = {
    Events: CalendarDays,
    Upcoming: CalendarClock,
    Registrations: Users,
    Confirmed: CircleCheckBig,
    "Available now": Tickets,
    "On site": DoorOpen,
    "Simulated sales": Wallet,
    "Held orders": Hourglass,
    Refunds: RotateCcw,
    "Avg. verified": ChartColumn,
    Eligible: BadgeCheck,
    Issued: Tickets,
  };
  return (
    <div className="stats" data-count={Object.keys(items).length}>
      {Object.entries(items).map(([title, n]) => {
        const Icon = icons[title] || ChartColumn;
        return (
          <div key={title} className="stat">
            <small>
              <Icon />
              {title}
            </small>
            <b>{n}</b>
          </div>
        );
      })}
    </div>
  );
}
function Admin() {
  const { data: d, error } = useData("admin");
  if (!d) return <Loading error={error} />;
  return (
    <div className="panel stack">
      <h2>Platform administration</h2>
      <Stats
        items={{
          Events: d.events,
          Registrations: d.registrations,
          "Metered requests": d.requests || 0,
        }}
      />
      <Action
        kind="alt"
        run={() => act(() => api("admin", { registrations: !d.open }))}
      >
        {d.open ? "Pause registrations" : "Enable registrations"}
      </Action>
      {d.users?.map((x: any) => (
        <div className="row spread" key={x.id}>
          <p>
            {x.display_name} · {x.id}
          </p>
          {!x.administrator && (
            <Action
              kind="ghost"
              run={() =>
                act(() => api("admin", { user: x.id, suspend: !x.suspended }))
              }
            >
              {x.suspended ? "Restore" : "Suspend"}
            </Action>
          )}
        </div>
      ))}
      {d.orgs?.map((x: any) => (
        <div className="row spread" key={x.id}>
          {x.name}
          <Action
            kind="ghost"
            run={() =>
              act(() => api("admin", { org: x.id, freeze: !x.frozen }))
            }
          >
            {x.frozen ? "Restore" : "Freeze"}
          </Action>
        </div>
      ))}
      <h3>Audit log and reports</h3>
      {d.activity?.map((x: any) => (
        <p key={x.id}>
          {when(x.created)} · {x.action} · {x.event} ·{" "}
          {JSON.stringify(x.detail)}
        </p>
      ))}
    </div>
  );
}
export default function Work() {
  const [params] = useSearchParams(),
    creating = params.has("create"),
    scanning = params.has("staff");
  const home = useData<Home>("home"),
    [choice, choose] = useState(localStorage.getItem("org") || ""),
    [create, setCreate] = useState(false),
    [name, set] = useState(""),
    [search, filter] = useState("");
  const org =
    home.data?.orgs.find((x) => x.id === choice)?.id || home.data?.orgs[0]?.id;
  const data = useData<WorkspaceData>("workspace", { org }, !!org, 30000);
  if (!home.data) return <Loading error={home.error} />;
  if (creating && org) return <Navigate replace to={"/edit/" + org} />;
  const switchTo = (id: string) => {
    choose(id);
    localStorage.setItem("org", id);
  };
  const events = data.data?.events || [];
  return (
    <div className="stack">
      <div className="row spread">
        <div>
          <h1>{scanning ? "Check in guests" : "Workspace"}</h1>
          <p>
            {scanning
              ? "Select an assigned event below to open its scanner."
              : "Create and manage your invitation-only events."}
          </p>
        </div>
        <div className="row">
          {org && (
            <select
              className="fit"
              aria-label="Workspace"
              value={org}
              onChange={(e) => switchTo(e.target.value)}
            >
              {home.data.orgs.map((x) => (
                <option key={x.id} value={x.id}>
                  {x.name}
                </option>
              ))}
            </select>
          )}
          {org && (
            <button className="alt" onClick={() => setCreate(true)}>
              <Plus size={16} />
              New workspace
            </button>
          )}
        </div>
      </div>
      {home.data.assigned.length > 0 && (
        <div className="panel stack">
          <h3>Staff assignments</h3>
          {home.data.assigned.map((a) => (
            <Link key={a.id} className="btn" to={"/scan/" + a.id}>
              <ScanLine />
              {a.title}
            </Link>
          ))}
        </div>
      )}
      {scanning && !home.data.assigned.length && !org && (
        <p className="notice">
          No scanner assignments yet. Ask the organizer to add the email you
          signed in with under Team.
        </p>
      )}
      {scanning && org && (
        <div className="panel stack">
          <h2>Your event scanners</h2>
          {events.length ? (
            events.map((e) => (
              <Link className="btn" key={e.id} to={"/scan/" + e.id}>
                <ScanLine />
                {e.title}
              </Link>
            ))
          ) : (
            <p>No events in this workspace yet.</p>
          )}
        </div>
      )}
      {!org && scanning ? null : !org ? (
        <div className="panel stack welcome">
          <span className="tag">
            <Link2 size={16} />
            Link-only registration
          </span>
          <h2>Create your first workspace</h2>
          <p>
            Give your college, team or organization a private space to manage
            events and attendance. You’ll be able to create your event next.
          </p>
          <button onClick={() => setCreate(true)}>Create workspace</button>
        </div>
      ) : !data.data ? (
        <Loading error={data.error} />
      ) : (
        <>
          <Stats
            items={{
              Events: events.length,
              Upcoming: events.filter(
                (e) =>
                  Date.parse(e.starts) > Date.now() && e.state === "published",
              ).length,
              Registrations: events.reduce(
                (n, e) => n + e.stats!.registrations,
                0,
              ),
              Confirmed: events.reduce((n, e) => n + e.stats!.confirmed, 0),
              "On site": events.reduce((n, e) => n + e.stats!.inside, 0),
              "Simulated sales": money(
                events.reduce((n, e) => n + e.revenue!, 0),
              ),
            }}
          />
          <div className="row spread heading">
            <h2>Your events</h2>
            <div className="row">
              <input
                className="fit"
                aria-label="Filter events by title"
                placeholder="Filter by title"
                value={search}
                onChange={(e) => filter(e.target.value)}
              />
              <Link className="btn" to={"/edit/" + org}>
                <Plus size={18} />
                Create event
              </Link>
            </div>
          </div>
          {!events.length && (
            <div className="empty">
              <CalendarDays />
              <p>
                Start with a draft. You can preview your event before
                publishing.
              </p>
            </div>
          )}
          {!!events.length &&
            !events.some((e) =>
              e.title.toLowerCase().includes(search.toLowerCase()),
            ) && (
              <div className="empty">
                No matching events.
                <button className="ghost" onClick={() => filter("")}>
                  Clear filter
                </button>
              </div>
            )}
          <div className="cards">
            {events
              .filter((e) =>
                e.title.toLowerCase().includes(search.toLowerCase()),
              )
              .map((e) => (
                <Link className="card" key={e.id} to={"/manage/" + e.id}>
                  <Cover e={e} />
                  <div className="pad">
                    <div className="row spread">
                      <span className="tag">{e.state}</span>
                      <small>
                        {e.stats?.confirmed} / {e.cap} confirmed
                      </small>
                    </div>
                    <h3>{e.title}</h3>
                    <p>
                      <CalendarDays />
                      {when(e.starts, e.settings.zone)}
                    </p>
                    <p>
                      <MapPin />
                      {e.settings.venue}
                    </p>
                  </div>
                </Link>
              ))}
          </div>
        </>
      )}
      {create && (
        <Modal title="New workspace" close={() => setCreate(false)}>
          <form
            className="stack"
            onSubmit={(e) => {
              e.preventDefault();
              act(async () => {
                const r = await api("org", { name });
                switchTo(r.id);
                setCreate(false);
                set("");
              }, "Workspace created");
            }}
          >
            <Field label="Organization name" value={name} set={set} required />
            <button>Create</button>
          </form>
        </Modal>
      )}
      {home.data.profile.administrator && <Admin />}
    </div>
  );
}

import {
  StrictMode,
  Component,
  lazy,
  Suspense,
  useState,
  useEffect,
  type ReactNode,
} from "react";
import { createRoot } from "react-dom/client";
import { QueryClientProvider } from "@tanstack/react-query";
import {
  BrowserRouter,
  Routes,
  Route,
  Link,
  NavLink,
  useNavigate,
  useSearchParams,
  useLocation,
} from "react-router-dom";
import {
  ArrowUpRight,
  ArrowRight,
  Search,
  MapPin,
  Ticket,
  CalendarDays,
  LogOut,
  UserRound,
  MoveUpRight,
} from "lucide-react";
import { Toaster, toast } from "sonner";
import "@fontsource-variable/manrope";
import "./style.css";
import {
  Auth,
  client,
  cache,
  useData,
  useUser,
  Loading,
  Field,
  act,
  api,
  Action,
  saveFile,
} from "./api";
import { money, when, categories, type EventData, type Home } from "./model";
import type { User } from "@supabase/supabase-js";
const Work = lazy(() => import("./Work")),
  Editor = lazy(() => import("./Editor")),
  Manage = lazy(() => import("./Manage")),
  Scan = lazy(() => import("./Scan")),
  Book = lazy(() => import("./Book")),
  Passes = lazy(() => import("./Passes"));
class Boundary extends Component<{ children: ReactNode }, { bad: boolean }> {
  state = { bad: false };
  static getDerivedStateFromError() {
    return { bad: true };
  }
  render() {
    return this.state.bad ? (
      <main>
        <h1>Something went wrong</h1>
        <button onClick={() => location.reload()}>Reload</button>
      </main>
    ) : (
      this.props.children
    );
  }
}
function Header() {
  const user = useUser();
  return (
    <header>
      <nav>
        <Link className="brand" to="/">
          <img src="/mark.svg" alt="" />
          TrackTheEvent
        </Link>
        <div className="links">
          <NavLink to="/" end>
            Explore
          </NavLink>
          <NavLink to="/passport">My passport</NavLink>
          <NavLink to="/work">Workspace</NavLink>
        </div>
        <div className="row">
          {user ? (
            <>
              <Link to="/account" aria-label="Account" className="btn alt">
                <UserRound size={17} />
                {user.email?.split("@")[0].slice(0, 14)}
              </Link>
              <button
                className="ghost"
                aria-label="Sign out"
                onClick={() =>
                  act(async () => {
                    await client.auth.signOut();
                    location.assign("/");
                  })
                }
              >
                <LogOut size={17} />
              </button>
            </>
          ) : (
            <Link className="btn dark" to="/login">
              Sign in <ArrowUpRight size={16} />
            </Link>
          )}
        </div>
      </nav>
    </header>
  );
}
export function Cover({ e }: { e: EventData }) {
  return e.settings.cover ? (
    <img className="cover" src={e.settings.cover} alt="" />
  ) : (
    <div
      className="cover poster"
      style={{ backgroundColor: e.settings.accent }}
    >
      <b>{e.settings.category}</b>
      <span>
        <Star />
      </span>
    </div>
  );
}
function Star() {
  return (
    <svg viewBox="0 0 144 144" width="138" height="138" aria-hidden>
      {Array.from({ length: 12 }, (_, i) => (
        <path
          key={i}
          d="M63 4h18l-2 68H65Z"
          fill="currentColor"
          transform={"rotate(" + i * 30 + " 72 72)"}
        />
      ))}
    </svg>
  );
}
function Discover() {
  const [term, setTerm] = useState(""),
    [search, setSearch] = useState(""),
    [page, setPage] = useState(0),
    [cat, setCat] = useState("All categories");
  const events = useData<EventData[]>("discover", {
    search,
    offset: 24 * page,
  });
  const list = events.data?.filter(
    (e) => cat === "All categories" || e.settings.category === cat,
  );
  return (
    <>
      <section className="hero">
        <div>
          <div className="eyebrow">
            <span /> EVENT DISCOVERY
          </div>
          <h1>
            Find your next
            <br />
            <em>live experience.</em>
          </h1>
          <p>
            Explore events, reserve your seat and keep every pass in one place.
          </p>
          <form
            className="search"
            onSubmit={(e) => {
              e.preventDefault();
              setPage(0);
              setSearch(term);
            }}
          >
            <Search />
            <input
              aria-label="Search events"
              placeholder="Search events by name"
              value={term}
              onChange={(e) => setTerm(e.target.value)}
            />
            <button className="dark">Search</button>
          </form>
        </div>
        <div aria-hidden className="art">
          <div className="orbit" />
          <div className="orbit second" />
          <div className="stub behind" />
          <div className="stub">
            <div className="strip">
              <Ticket />
              TRACK THE EVENT <ArrowUpRight />
            </div>
            <div className="bigstar">
              <Star />
            </div>
            <div className="perforation" />
            <div className="strip">
              <strong>ADMIT ONE</strong>
              <div className="barcode" />
            </div>
          </div>
          <div className="spark">✦</div>
          <div className="spark small">✦</div>
        </div>
      </section>
      <div className="row spread heading">
        <h2>{search ? "Search results" : "Upcoming events"}</h2>
        <select
          aria-label="Category"
          className="fit"
          value={cat}
          onChange={(e) => setCat(e.target.value)}
        >
          {["All categories", ...categories].map((c) => (
            <option key={c}>{c}</option>
          ))}
        </select>
      </div>
      {!list ? (
        <Loading error={events.error} />
      ) : list.length ? (
        <div className="cards">
          {list.map((e) => (
            <Link className="card" key={e.id} to={"/e/" + e.slug}>
              <Cover e={e} />
              <div className="pad">
                <div className="row spread">
                  <span className="tag">{e.settings.category}</span>
                  <b>
                    {money(Math.min(...e.settings.types.map((t) => t.price)))}
                  </b>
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
      ) : (
        <div className="empty">
          <CalendarDays />
          <div>
            <h3>
              {search || cat !== "All categories"
                ? "No matching events"
                : "No public events scheduled yet"}
            </h3>
            <p>
              {search
                ? "Try a different name."
                : "Hosting an event? Publish it from your workspace."}
            </p>
          </div>
          <Link className="btn alt" to="/work">
            Host an event <MoveUpRight size={16} />
          </Link>
        </div>
      )}
      <div className="row">
        {!!page && (
          <button className="alt" onClick={() => setPage(page - 1)}>
            Previous
          </button>
        )}
        {events.data?.length === 24 && (
          <button onClick={() => setPage(page + 1)}>Next</button>
        )}
      </div>
    </>
  );
}
function Login({ reset = false }: { reset?: boolean }) {
  const [mode, setMode] = useState(reset ? "Set password" : "Sign in"),
    [email, set] = useState(""),
    [password, setPass] = useState(""),
    [busy, setBusy] = useState(false);
  const go = useNavigate(),
    loc = useLocation(),
    [params] = useSearchParams(),
    user = useUser();
  const next =
    loc.pathname === "/login" ? "/work" : loc.pathname + loc.search + loc.hash;
  useEffect(() => {
    if (user && !reset && loc.pathname === "/login")
      go("/work", { replace: true });
  }, [user]);
  const submit = async () => {
    setBusy(true);
    await act(async () => {
      const res =
        mode === "Sign in"
          ? await client.auth.signInWithPassword({ email, password })
          : mode === "Create account"
            ? await client.auth.signUp({
                email,
                password,
                options: { emailRedirectTo: location.origin + next },
              })
            : mode === "Set password"
              ? await client.auth.updateUser({ password })
              : await client.auth.resetPasswordForEmail(email, {
                  redirectTo: location.origin + "/reset",
                });
      if (res.error) throw res.error;
      if (
        mode === "Reset password" ||
        (mode === "Create account" &&
          !("session" in (res.data || {}) && (res.data as any).session))
      ) {
        toast.success("Check your email for a link.");
        setMode("Sign in");
      } else go(next, { replace: true });
    });
    setBusy(false);
  };
  return (
    <div className="panel narrow stack">
      <span className="tag">TrackTheEvent</span>
      <h1>{mode}</h1>
      <form
        className="stack"
        onSubmit={(e) => {
          e.preventDefault();
          void submit();
        }}
      >
        {!reset && (
          <Field label="Email" value={email} set={set} required type="email" />
        )}
        {mode !== "Reset password" && (
          <Field
            label="Password"
            value={password}
            set={setPass}
            required
            type="password"
          />
        )}
        <button disabled={busy}>
          {busy ? "Please wait…" : mode}
          <ArrowRight size={17} />
        </button>
      </form>
      {!reset && (
        <>
          <button
            className="alt"
            onClick={() =>
              setMode(mode === "Sign in" ? "Create account" : "Sign in")
            }
          >
            {mode === "Sign in" ? "Create account" : "Sign in"}
          </button>
          {mode === "Sign in" && (
            <button className="ghost" onClick={() => setMode("Reset password")}>
              Forgot password?
            </button>
          )}
          {import.meta.env.VITE_GOOGLE_LOGIN === "true" && (
            <button
              onClick={() =>
                client.auth.signInWithOAuth({
                  provider: "google",
                  options: { redirectTo: location.origin + next },
                })
              }
            >
              Continue with Google
            </button>
          )}
        </>
      )}
    </div>
  );
}
function Account() {
  const home = useData<Home>("home"),
    [name, set] = useState(""),
    user = useUser();
  useEffect(() => set(home.data?.profile.display_name || ""), [home.data]);
  return (
    <div className="panel narrow stack">
      <h2>Account</h2>
      <p>{user?.email}</p>
      <Field label="Display name" value={name} set={set} />
      <Action run={() => act(() => api("profile", { name }), "Saved")}>
        Save changes
      </Action>
      <Action
        kind="alt"
        run={async () => {
          const data = {
            ...home.data,
            passport: await api("passport"),
            workspaces: await Promise.all(
              (home.data?.orgs || []).map((o) =>
                api("workspace", { org: o.id }),
              ),
            ),
          };
          saveFile(
            "my-account.json",
            new Blob([JSON.stringify(data, null, 2)]),
          );
        }}
      >
        Export my records
      </Action>
      <Action
        kind="danger"
        run={async () => {
          if (
            !confirm(
              "Permanently delete your account? You will lose account access to your passes.",
            )
          )
            return;
          await api("delete_account");
          await client.auth.signOut();
          location.assign("/");
        }}
      >
        Delete account
      </Action>
    </div>
  );
}
function App() {
  const [user, setUser] = useState<User | null>(),
    loc = useLocation();
  useEffect(() => {
    const { data } = client.auth.onAuthStateChange((event, s) => {
      setUser(s?.user || null);
      if (event === "SIGNED_OUT") cache.clear();
    });
    return () => data.subscription.unsubscribe();
  }, []);
  useEffect(() => {
    window.scrollTo(0, 0);
  }, [loc.pathname]);
  if (user === undefined) return <Loading />;
  function secure(node: ReactNode) {
    return user ? node : <Login />;
  }
  return (
    <Auth.Provider value={user}>
      <Header />
      <main>
        <Suspense fallback={<Loading />}>
          <Routes>
            <Route path="/" element={<Discover />} />
            <Route path="/account" element={secure(<Account />)} />
            <Route path="/login" element={<Login />} />
            <Route path="/reset" element={<Login reset />} />
            <Route path="/work" element={secure(<Work />)} />
            <Route path="/edit/:org/:id?" element={secure(<Editor />)} />
            <Route path="/manage/:id" element={secure(<Manage />)} />
            <Route path="/scan/:id" element={secure(<Scan />)} />
            <Route path="/e/:slug" element={<Book />} />
            <Route path="/pass" element={<Passes />} />
            <Route path="/passport" element={secure(<Passes />)} />
            <Route path="/verify/:id" element={<Passes />} />
            <Route path="*" element={<Link to="/">Return to events</Link>} />
          </Routes>
        </Suspense>
      </main>
      <footer>
        <span>TrackTheEvent</span>
        <span>INR · Simulated payments only</span>
      </footer>
      <Toaster richColors position="top-center" />
    </Auth.Provider>
  );
}
createRoot(document.getElementById("root")!).render(
  <StrictMode>
    <Boundary>
      <QueryClientProvider client={cache}>
        <BrowserRouter>
          <App />
        </BrowserRouter>
      </QueryClientProvider>
    </Boundary>
  </StrictMode>,
);

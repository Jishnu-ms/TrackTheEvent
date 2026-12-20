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
  useLocation,
} from "react-router-dom";
import {
  ArrowUpRight,
  ArrowRight,
  Home as House,
  LayoutDashboard,
  Tickets,
  Link2,
  ScanLine,
  Plus,
  LogOut,
  UserRound,
  MoveUpRight,
} from "lucide-react";
import { Toaster, toast } from "sonner";
import "@fontsource-variable/manrope";
import "./style.css";
import { BadgeArt, Ribbons } from "./Artwork";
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
import { type EventData, type Home } from "./model";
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
  const user = useUser(),
    loc = useLocation();
  return (
    <header>
      <nav>
        <Link className="brand" to="/">
          <img src="/mark.svg" alt="" />
          TrackTheEvent
        </Link>
        <div className="links">
          <NavLink to="/" end>
            <House />
            Home
          </NavLink>
          <NavLink to="/passport">
            <Tickets />
            My passes
          </NavLink>
          <NavLink to="/work">
            <LayoutDashboard />
            Workspace
          </NavLink>
        </div>
        <div className="row">
          {user ? (
            <>
              <Link to="/account" aria-label="Account" className="btn alt">
                <UserRound size={17} />
                <span>{user.email?.split("@")[0].slice(0, 14)}</span>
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
            <Link
              className="btn dark"
              to="/login"
              state={
                loc.pathname.startsWith("/e/")
                  ? { invite: loc.pathname + loc.search + loc.hash }
                  : null
              }
            >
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
      <Ribbons />
      <b>{e.settings.category}</b>
    </div>
  );
}

function Landing() {
  return (
    <div className="landing">
      <section className="hero">
        <div className="pitch">
          <h1>
            From invite
            <br />
            to{" "}
            <em>
              check-in.
              <svg viewBox="0 0 336 22" aria-hidden="true">
                <path
                  d="M4 17Q141 -5 332 12Q131 5 4 20Z"
                  fill="#ff623c"
                  stroke="#ff623c"
                  strokeWidth="3"
                  strokeLinejoin="round"
                />
              </svg>
            </em>
          </h1>
          <p>
            Create private events, invite guests with a link and check them in
            with a quick QR scan.
          </p>
          <div className="row">
            <Link to="/work?create=1" className="btn">
              <Plus size={20} />
              Create event
            </Link>
            <Link to="/passport" className="btn alt">
              <Tickets size={19} />
              My passes
            </Link>
          </div>
        </div>
        <BadgeArt />
      </section>
      <section className="routes" aria-label="Quick start">
        <div>
          <i>
            <Link2 />
          </i>
          <h3>Got an invitation?</h3>
          <p>
            Open the link your organizer sent you to see the event and register.
          </p>
        </div>
        <Link to="/work">
          <i>
            <LayoutDashboard />
          </i>
          <MoveUpRight />
          <h3>Organizer workspace</h3>
          <p>Share invitation links, manage bookings and track attendance.</p>
        </Link>
        <Link to="/work?staff=1">
          <i>
            <ScanLine />
          </i>
          <MoveUpRight />
          <h3>Check in guests</h3>
          <p>Choose your event to scan passes at the door or at a session.</p>
        </Link>
      </section>
    </div>
  );
}
function Login({ reset = false }: { reset?: boolean }) {
  const [mode, setMode] = useState(reset ? "Set password" : "Sign in"),
    [email, set] = useState(""),
    [password, setPass] = useState(""),
    [busy, setBusy] = useState(false);
  const go = useNavigate(),
    loc = useLocation(),
    user = useUser();
  // Keep the invitation out of all auth provider and email redirect URLs.
  const returning =
    loc.pathname === "/login" &&
    typeof loc.state?.invite === "string" &&
    loc.state.invite.startsWith("/e/");
  const next =
    reset || loc.pathname === "/login" ? "/work" : loc.pathname + loc.search;
  const destination = returning ? loc.state.invite : next;
  const oauthDestination = () => {
    if (returning)
      sessionStorage.setItem(
        "resumeInvite",
        JSON.stringify({ url: destination, expires: Date.now() + 600000 }),
      );
    return location.origin + (returning ? "/login" : next);
  };
  useEffect(() => {
    if (user && !reset && loc.pathname === "/login") {
      const saved = sessionStorage.getItem("resumeInvite");
      sessionStorage.removeItem("resumeInvite");
      const back = saved && JSON.parse(saved);
      go(
        !returning && back?.expires > Date.now() && back.url?.startsWith("/e/")
          ? back.url
          : destination,
        { replace: true },
      );
    }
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
      } else if (loc.pathname !== "/login") go(next, { replace: true });
    });
    setBusy(false);
  };
  return (
    <div className="auth-layout">
      <div className="auth-art">
        <BadgeArt />
      </div>
      <div className="stack auth-form">
        <span className="tag">
          {returning
            ? "Your invitation"
            : loc.pathname === "/passport"
              ? "My passes"
              : "TrackTheEvent"}
        </span>
        <h1>{mode}</h1>
        <p>
          {mode === "Sign in"
            ? returning
              ? "Sign in to return to your invitation."
              : loc.pathname === "/passport"
                ? "Find your tickets, attendance and certificates."
                : "Access your events, staff tools and passes."
            : mode === "Create account"
              ? "Use an email you can verify. Choose a password with at least 8 characters."
              : mode === "Reset password"
                ? "We’ll email you a password reset link."
                : "Choose a new password for your account."}
        </p>
        <form
          className="stack"
          onSubmit={(e) => {
            e.preventDefault();
            void submit();
          }}
        >
          {!reset && (
            <Field
              label="Email"
              value={email}
              set={set}
              required
              type="email"
            />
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
              <button
                className="ghost"
                onClick={() => setMode("Reset password")}
              >
                Forgot password?
              </button>
            )}
            {import.meta.env.VITE_GOOGLE_LOGIN === "true" && (
              <button
                onClick={() =>
                  client.auth.signInWithOAuth({
                    provider: "google",
                    options: { redirectTo: oauthDestination() },
                  })
                }
              >
                Continue with Google
              </button>
            )}
          </>
        )}
      </div>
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
            <Route path="/" element={<Landing />} />
            <Route path="/account" element={secure(<Account />)} />
            <Route path="/login" element={<Login />} />
            <Route path="/reset" element={<Login reset />} />
            <Route path="/work" element={secure(<Work />)} />
            <Route path="/edit/:org/:id?" element={secure(<Editor />)} />
            <Route path="/manage/:id" element={secure(<Manage />)} />
            <Route path="/scan/:id" element={secure(<Scan />)} />
            <Route
              path="/e/:slug"
              element={<Book key={loc.pathname + loc.hash} />}
            />
            <Route path="/pass" element={<Passes key={loc.hash} />} />
            <Route path="/passport" element={secure(<Passes />)} />
            <Route path="/verify/:id" element={<Passes key={loc.hash} />} />
            <Route path="*" element={<Link to="/">Return home</Link>} />
          </Routes>
        </Suspense>
      </main>
      <footer>
        <span>TrackTheEvent</span>
        <span>INR · Simulated payments only</span>
      </footer>
      <Toaster richColors position="bottom-right" />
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

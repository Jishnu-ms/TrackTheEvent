import { useEffect, useRef, useState } from "react";
import { useParams, Link } from "react-router-dom";
import { Camera } from "lucide-react";
import { toast } from "sonner";
import { api, useData, Loading, Field } from "./api";
import type { Home, Session } from "./model";
export default function Scan() {
  const { id: event } = useParams(),
    home = useData<Home>("home"),
    assignment = home.data?.assigned.find((a) => a.id === event);
  const manage = useData("dashboard", { event }, !!home.data && !assignment);
  const sessions: Session[] =
    assignment?.sessions || manage.data?.event.settings.sessions || [];
  const [action, setAction] = useState("verify"),
    [gate, setGate] = useState("Main gate"),
    [session, setSession] = useState(""),
    [token, set] = useState(""),
    [last, show] = useState<Record<string, string>>(),
    [camera, start] = useState(false);
  const video = useRef<HTMLVideoElement>(null),
    busy = useRef(false);
  const submit = async (raw: string) => {
    if (busy.current || !raw) return;
    busy.current = true;
    start(false);
    show(undefined);
    try {
      const result = await api("scan", {
        event,
        action,
        session: session || sessions[0]?.key,
        gate,
        token: raw.trim(),
      });
      show(result);
      set("");
    } catch (e) {
      toast.error((e as Error).message);
    } finally {
      busy.current = false;
    }
  };
  useEffect(() => {
    if (!camera) return;
    let stop: (() => void) | undefined,
      done = false;
    import("@zxing/browser")
      .then(async ({ BrowserQRCodeReader }) => {
        if (done) return;
        const controls = await new BrowserQRCodeReader().decodeFromConstraints(
          { video: { facingMode: { ideal: "environment" } } },
          video.current!,
          (result) => {
            if (!done && result) {
              done = true;
              void submit(result.getText());
            }
          },
        );
        stop = () => controls.stop();
        if (done) stop();
      })
      .catch(() => {
        if (!done) {
          toast.error(
            "Camera unavailable. Check camera permissions or enter the QR value.",
          );
          start(false);
        }
      });
    return () => {
      done = true;
      stop?.();
    };
  }, [camera]);
  if (!assignment && !manage.data)
    return <Loading error={manage.error || home.error} />;
  const choices = [
    ["verify", "Verify only"],
    ["entry", "Entry / re-entry"],
    ["exit", "Final checkout / exit"],
    ["checkpoint", "Session checkpoint"],
    ["session-in", "Session entry"],
    ["session-out", "Session exit"],
    ["food", "Redeem food coupon"],
  ].filter(
    ([a]) =>
      a === "verify" ||
      !assignment ||
      assignment.permissions.includes(
        ["entry", "exit", "food"].includes(a) ? a : "session",
      ),
  ) as [string, string][];
  return (
    <section className="panel narrow stack scanner">
      <Link className="textlink" to="/work">
        ← Workspace
      </Link>
      <div className="scan-head">
        <span className="tag">
          <Camera size={15} /> Pass scanner
        </span>
        <h2>{assignment?.title || manage.data.event.title}</h2>
        <p>
          {action === "verify"
            ? "Verify only checks the pass. Choose Entry to check a guest in."
            : choices.find((x) => x[0] === action)?.[1] + " · " + gate}
        </p>
      </div>
      {!camera && (
        <>
          <Field label="Checkpoint or gate" value={gate} set={setGate} />
          <Field
            label="Action"
            value={action}
            options={choices}
            set={(v) => {
              setAction(v);
              show(undefined);
            }}
          />
          {["session-in", "session-out", "checkpoint"].includes(action) && (
            <Field
              label="Session"
              value={session || sessions[0]?.key || ""}
              options={sessions.map((x) => [x.key, x.title])}
              set={setSession}
            />
          )}
        </>
      )}
      {last && (
        <div
          role="status"
          className={"slab " + (last.result === "Valid" ? "green" : "danger")}
        >
          <h3>{last.result}</h3>
          <b>
            {last.name} {last.seat}
          </b>
          <p>
            {last.type} {last.state}
          </p>
        </div>
      )}
      {camera && <video autoPlay muted playsInline ref={video} />}
      <button
        onClick={() => {
          show(undefined);
          start(!camera);
        }}
      >
        <Camera size={18} />
        {camera ? "Stop camera" : "Scan QR code"}
      </button>
      {!camera && (
        <form
          className="stack"
          onSubmit={(e) => {
            e.preventDefault();
            void submit(token);
          }}
        >
          <Field label="Manual QR value" value={token} set={set} required />
          <button className="alt" disabled={!token.trim()}>
            Submit scan
          </button>
        </form>
      )}
    </section>
  );
}

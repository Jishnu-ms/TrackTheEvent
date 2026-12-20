import { createClient, type User } from "@supabase/supabase-js";
import { QueryClient, useQuery } from "@tanstack/react-query";
import {
  useEffect,
  useState,
  type ReactNode,
  createContext,
  useContext,
  useRef,
} from "react";
import { toast } from "sonner";
import { date, local, uid } from "./model";
export const client = createClient(
  import.meta.env.VITE_SUPABASE_URL,
  import.meta.env.VITE_SUPABASE_PUBLISHABLE_KEY,
);
export const cache = new QueryClient({
  defaultOptions: {
    queries: { retry: 1, staleTime: 10000, refetchOnWindowFocus: true },
  },
});
export const Auth = createContext<User | null>(null);
export const useUser = () => useContext(Auth);
export async function api<T = any>(
  op: string,
  p: object = {},
  fn = "track",
): Promise<T> {
  const { data, error } = await client.rpc(fn, { op, p });
  if (error)
    throw Error(
      error.code === "23505"
        ? "Already in use. Check the event URL and seat labels."
        : error.code === "P0001"
          ? error.message
          : error.code === "PGRST202"
            ? "Database setup is incomplete. Apply the TrackTheEvent migrations."
            : error.message,
    );
  return data;
}
export function useData<T = any>(
  op: string,
  p: object = {},
  enabled = true,
  interval?: number,
  fn = "track",
) {
  const user = useUser();
  return useQuery<T, Error>({
    queryKey: [op, p, user?.id, fn],
    queryFn: () => api<T>(op, p, fn),
    enabled,
    refetchInterval: interval || false,
  });
}
export function live(id?: string) {
  useEffect(() => {
    if (!id) return;
    let tick: number;
    const c = client
      .channel("tte-" + id + "-" + uid())
      .on(
        "postgres_changes",
        {
          schema: "public",
          table: "tte_updates",
          event: "*",
          filter: "event=eq." + id,
        },
        () => {
          clearTimeout(tick);
          tick = window.setTimeout(refresh, 350);
        },
      )
      .subscribe();
    return () => {
      clearTimeout(tick);
      void client.removeChannel(c);
    };
  }, [id]);
}
export const refresh = () => cache.invalidateQueries();
export async function act(fn: () => Promise<unknown>, message?: string) {
  try {
    await fn();
    if (message) toast.success(message);
    void refresh();
  } catch (e) {
    toast.error(
      e instanceof Error
        ? e.message
        : String((e as any)?.message || "Request failed"),
    );
  }
}
export function Action({
  run,
  children,
  kind = "",
  disabled = false,
}: {
  run: () => Promise<unknown>;
  children: ReactNode;
  kind?: string;
  disabled?: boolean;
}) {
  const [pending, set] = useState(false);
  return (
    <button
      type="button"
      className={kind}
      disabled={pending || disabled}
      onClick={async () => {
        set(true);
        try {
          await run();
        } catch (e) {
          toast.error((e as Error).message);
        } finally {
          set(false);
        }
      }}
    >
      {pending ? "Working…" : children}
    </button>
  );
}
export function Loading({ error }: { error?: Error | null }) {
  return error ? (
    <section role="alert" className="panel">
      {error.message}
      <button className="alt" onClick={refresh}>
        Try again
      </button>
    </section>
  ) : (
    <div aria-label="Loading" role="status" className="skeleton" />
  );
}
export function Field({
  label,
  value,
  set,
  type = "text",
  options,
  placeholder,
  required,
  min,
  max,
}: {
  label: string;
  value: string | number | boolean;
  set: (v: any) => void;
  type?: string;
  options?: (string | [string, string])[];
  placeholder?: string;
  required?: boolean;
  min?: number;
  max?: number;
}) {
  const props = { value: String(value ?? ""), placeholder, required };
  if (typeof value === "boolean")
    return (
      <label className="check">
        <input
          type="checkbox"
          checked={value}
          onChange={(e) => set(e.target.checked)}
        />
        {label}
      </label>
    );
  return (
    <label>
      {label}
      {required ? " *" : ""}
      {options ? (
        <select {...props} onChange={(e) => set(e.target.value)}>
          {options.map((x) => (
            <option
              value={typeof x === "string" ? x : x[0]}
              key={typeof x === "string" ? x : x[0]}
            >
              {typeof x === "string" ? x : x[1]}
            </option>
          ))}
        </select>
      ) : type === "textarea" ? (
        <textarea {...props} rows={3} onChange={(e) => set(e.target.value)} />
      ) : (
        <input
          {...props}
          type={type}
          min={min}
          max={max}
          value={type === "datetime-local" ? local(String(value)) : props.value}
          onChange={(e) =>
            set(
              type === "number"
                ? +e.target.value
                : type === "datetime-local"
                  ? date(e.target.value)
                  : e.target.value,
            )
          }
        />
      )}
    </label>
  );
}
export function Modal({
  title,
  close,
  children,
}: {
  title: string;
  close: () => void;
  children: ReactNode;
}) {
  const ref = useRef<HTMLDialogElement>(null);
  useEffect(() => {
    ref.current?.showModal();
  }, []);
  return (
    <dialog ref={ref} onCancel={close} aria-label={title}>
      <div className="row spread">
        <h2>{title}</h2>
        <button
          type="button"
          className="ghost"
          onClick={close}
          aria-label="Close"
        >
          ✕
        </button>
      </div>
      {children}
    </dialog>
  );
}
export async function upload(file: File, event?: string) {
  const { data } = await client.auth.getUser();
  if (!data.user) throw Error("Sign in to upload a file.");
  const bucket = event ? "tte-forms" : "tte-brand";
  if (
    file.size > 2097152 ||
    !(
      event
        ? /^(image\/(png|jpeg)|application\/pdf)$/
        : /^image\/(webp|png|jpeg)$/
    ).test(file.type)
  )
    throw Error("Choose a supported file under 2 MB.");
  const path =
    data.user.id +
    "/" +
    (event || "brand") +
    "/" +
    uid() +
    "." +
    file.type.split("/")[1];
  const { error } = await client.storage.from(bucket).upload(path, file);
  if (error) throw error;
  return event
    ? path
    : client.storage.from(bucket).getPublicUrl(path).data.publicUrl;
}
export function copy(text: string) {
  return act(async () => {
    await navigator.clipboard.writeText(text);
  }, "Copied");
}
export function saveFile(name: string, blob: Blob) {
  const link = document.createElement("a");
  link.href = URL.createObjectURL(blob);
  link.download = name;
  link.click();
  setTimeout(() => URL.revokeObjectURL(link.href), 15000);
}
export function QR({ value }: { value: string }) {
  const [url, set] = useState("");
  useEffect(() => {
    let alive = true;
    set("");
    import("qrcode")
      .then((q) => q.toDataURL(value, { margin: 4, width: 640 }))
      .then((x) => {
        if (alive) set(x);
      });
    return () => {
      alive = false;
    };
  }, [value]);
  return url ? <img src={url} alt="QR code" className="qr" /> : null;
}

import { useState, useRef, useEffect } from "react";
import { toast } from "sonner";
import { Field, Action, api, act } from "./api";
import { adjacent, type ElementItem, type WorkspaceData } from "./model";
type Props = {
  items: ElementItem[];
  set?: (l: ElementItem[]) => void;
  selected?: string[];
  pick?: (keys: string[]) => void;
  taken?: Record<string, string>;
  count?: number;
  org?: string;
  venues?: WorkspaceData["venues"];
};
export default function Seats({
  items,
  set,
  selected = [],
  pick,
  taken = {},
  count = 1,
  org,
  venues,
}: Props) {
  const [zoom, scale] = useState(1),
    [focus, focusOn] = useState(""),
    [section, sectionSet] = useState("A"),
    [num, numSet] = useState(8),
    [price, priceSet] = useState(0);
  const drag = useRef<{
      i: number;
      x: number;
      y: number;
      ox: number;
      oy: number;
    } | null>(null),
    pan = useRef<HTMLDivElement>(null);
  const current = items.find((i) => i.key === focus);
  const update = (patch: Partial<ElementItem>) =>
    set?.(items.map((i) => (i === current ? { ...i, ...patch } : i)));
  function add(kind: string, n = 1) {
    const a = items.filter(
      (i) => i.section === section && i.kind === kind,
    ).length;
    const y = items.length ? Math.max(...items.map((i) => i.y)) + 58 : 40;
    const list = Array.from(
      { length: Math.min(30, Math.max(1, n)) },
      (_, i) => ({
        kind,
        key:
          kind === "seat"
            ? section + (a + i + 1)
            : kind + " " + (items.length + 1),
        x: kind === "seat" ? 30 + 43 * i : 250,
        y,
        angle: 0,
        extra: price,
        blocked: false,
        section,
        accessible: false,
      }),
    );
    if (list.some((i) => items.some((s) => s.key === i.key)))
      return toast.error("Seat label already exists. Change the section.");
    set?.([...items, ...list]);
    focusOn(list[0].key);
  }
  const w = Math.max(
      set ? 560 : 160,
      ...items.map((i) => i.x + (i.kind === "seat" ? 30 : 82)),
    ),
    h = Math.max(
      set ? 250 : 88,
      ...items.map((i) => i.y + (i.kind === "seat" ? 36 : 80)),
    );
  const fit = () => {
    if (!pan.current) return;
    scale(Math.max(0.72, Math.min(1, (pan.current.clientWidth - 1) / w)));
    pan.current.scrollTo(0, 0);
  };
  useEffect(() => {
    if (!set) fit();
  }, [w, !!set]);
  return (
    <div className="stack">
      {set && (
        <>
          <div className="grid3">
            <Field label="Section or row" value={section} set={sectionSet} />
            <Field
              label="Seats per row"
              type="number"
              min={1}
              max={30}
              value={num}
              set={numSet}
            />
            <Field
              label="Surcharge per seat (₹)"
              value={price}
              set={priceSet}
              type="number"
            />
          </div>
          <div className="row">
            <button onClick={() => add("seat", num)}>Add row</button>
            {["seat", "stage", "table", "aisle", "entrance"].map((k) => (
              <button className="alt" key={k} onClick={() => add(k)}>
                + {k}
              </button>
            ))}
          </div>
          {venues && venues.length > 0 && (
            <select
              aria-label="Venue template"
              value=""
              onChange={(e) => {
                const v = venues.find((x) => x.id === e.target.value);
                if (
                  v &&
                  (!items.length || confirm("Replace your current layout?"))
                )
                  set(v.layout);
              }}
            >
              <option value="">Load a saved venue</option>
              {venues.map((v) => (
                <option key={v.id} value={v.id}>
                  {v.title}
                </option>
              ))}
            </select>
          )}
          <p>
            Drag items to move them. Select one to fine-tune its position. An
            empty map enables general admission.
          </p>
        </>
      )}
      <div className="row seat-options">
        <button
          className="alt"
          aria-label="Zoom out"
          onClick={() => scale(Math.max(0.5, zoom - 0.25))}
        >
          −
        </button>
        {Math.round(zoom * 100)}%
        <button
          className="alt"
          aria-label="Zoom in"
          onClick={() => scale(Math.min(2, zoom + 0.25))}
        >
          +
        </button>
        {!set && (
          <button className="alt" onClick={fit}>
            Fit
          </button>
        )}
        {pick && (
          <button
            className="ghost"
            onClick={() => {
              const g = adjacent(items, taken, count);
              if (g.length) pick(g);
              else toast.error("No adjacent seats available");
            }}
          >
            {count > 1 ? "Suggest adjacent seats" : "Suggest a seat"}
          </button>
        )}
      </div>
      <div
        className="scroll seat-map"
        ref={pan}
        style={{
          border: "1px solid #dfe1ed",
          borderRadius: 14,
          maxHeight: 480,
        }}
      >
        <svg
          width={w * zoom}
          height={h * zoom}
          viewBox={"0 0 " + w + " " + h}
          style={{
            maxWidth: "none",
            margin: "auto",
            touchAction: set ? "none" : "auto",
          }}
          onPointerMove={(e) => {
            const d = drag.current;
            if (!d || !set) return;
            const list = [...items];
            list[d.i] = {
              ...list[d.i],
              x: Math.max(22, Math.round(d.ox + (e.clientX - d.x) / zoom)),
              y: Math.max(22, Math.round(d.oy + (e.clientY - d.y) / zoom)),
            };
            set(list);
          }}
          onPointerUp={() => (drag.current = null)}
          onPointerCancel={() => (drag.current = null)}
        >
          {items.map((s, i) => {
            const disabled = s.blocked || !!taken[s.key] || s.kind !== "seat",
              active = set ? s.key === focus : selected.includes(s.key),
              size = s.kind === "seat" ? 36 : s.kind === "table" ? 72 : 128;
            const click = () => {
              if (set) focusOn(s.key);
              else if (!disabled && pick) {
                if (active) pick(selected.filter((x) => x !== s.key));
                else if (selected.length < count) pick([...selected, s.key]);
                else if (count === 1) pick([s.key]);
                else toast.error("Remove a seat or add another attendee.");
              }
            };
            return (
              <g
                key={i}
                transform={
                  "translate(" + s.x + " " + s.y + ") rotate(" + s.angle + ")"
                }
                style={{
                  cursor: set ? "move" : disabled ? "default" : "pointer",
                  outlineOffset: 1,
                }}
                tabIndex={set || !disabled ? 0 : -1}
                role="button"
                aria-pressed={active}
                aria-disabled={!set && disabled}
                aria-label={
                  s.key +
                  " " +
                  (s.accessible ? "Accessible " : "") +
                  (taken[s.key] || "") +
                  " ₹" +
                  s.extra
                }
                onKeyDown={(e) => {
                  if (e.key === "Enter" || e.key === " ") {
                    e.preventDefault();
                    click();
                  }
                }}
                onClick={click}
                onPointerDown={(e) => {
                  if (set) {
                    e.currentTarget.setPointerCapture(e.pointerId);
                    focusOn(s.key);
                    drag.current = {
                      i,
                      x: e.clientX,
                      y: e.clientY,
                      ox: s.x,
                      oy: s.y,
                    };
                  }
                }}
              >
                <title>
                  {s.section} · {s.key} · +₹{s.extra}{" "}
                  {s.accessible ? "Accessible" : ""}
                </title>
                <rect
                  x={-size / 2}
                  y={-18}
                  width={size}
                  height="36"
                  rx={s.kind === "table" ? 18 : 7}
                  fill={
                    active
                      ? "#5838eb"
                      : taken[s.key] === "held"
                        ? "#ffdb8e"
                        : disabled
                          ? "#d9dce6"
                          : s.accessible
                            ? "#c6f5de"
                            : "#fff"
                  }
                  stroke={active ? "#3933b6" : "#b7bbc9"}
                />
                <text
                  textAnchor="middle"
                  fontSize={11}
                  y={s.extra ? -2 : 4}
                  fill={active ? "white" : "#222445"}
                >
                  {s.key}
                </text>
                {s.extra > 0 && (
                  <text
                    textAnchor="middle"
                    y="12"
                    fontSize="9"
                    fill={active ? "white" : "#4b5063"}
                  >
                    +{s.extra}
                  </text>
                )}
              </g>
            );
          })}
        </svg>
      </div>
      <div className="seat-key">
        {Object.entries({
          Available: "#fff",
          Selected: "#5838eb",
          Held: "#ffdb8e",
          Unavailable: "#d9dce6",
          Accessible: "#c6f5de",
        }).map(([label, color]) => (
          <span key={label}>
            <i style={{ backgroundColor: color }} />
            {label}
          </span>
        ))}
      </div>
      {pick && (
        <small>
          {selected.length} of {count} selected
          {selected.length ? " · " + selected.join(", ") : ""}
          {items.some((i) => i.extra > 0)
            ? " · Seat fees are added to your ticket price."
            : ""}
        </small>
      )}
      {set && current && (
        <div className="slab stack">
          <div className="grid3">
            <Field
              label="Label"
              value={current.key}
              set={(key) => {
                update({ key });
                focusOn(key);
              }}
            />
            {(["x", "y", "angle", "extra"] as const).map((k) => (
              <Field
                key={k}
                label={k}
                type="number"
                value={current[k]}
                set={(v) => update({ [k]: v })}
              />
            ))}
          </div>
          <div className="row">
            <Field
              label="Blocked"
              value={current.blocked}
              set={(blocked) => update({ blocked })}
            />
            <Field
              label="Accessible"
              value={current.accessible}
              set={(accessible) => update({ accessible })}
            />
            <button
              className="danger"
              onClick={() => set(items.filter((i) => i !== current))}
            >
              Remove
            </button>
          </div>
        </div>
      )}
      {set && items.length > 0 && (
        <Action
          kind="alt"
          run={() =>
            act(async () => {
              const title = prompt("Venue name");
              if (title) await api("venue", { org, title, layout: items });
            })
          }
        >
          Save venue template
        </Action>
      )}
    </div>
  );
}

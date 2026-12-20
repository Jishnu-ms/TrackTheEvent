import { useId } from "react";

// A continuous ribbon motif shared by the sample pass, event covers and live tickets.
export function Ribbons() {
  return (
    <svg
      className="ribbons"
      viewBox="0 0 340 220"
      fill="none"
      aria-hidden="true"
      preserveAspectRatio="xMidYMid slice"
    >
      <path d="M-20 180Q90 50 179 137T380 102V270H-30Z" fill="#fe7753" />
      <path
        d="M-50 233 Q60 58 191 172 T380 124"
        stroke="#ffaece"
        strokeWidth="42"
      />
      <path
        d="M-55 282 Q60 99 169 210 T375 152"
        stroke="#a4f7dc"
        strokeWidth="53"
      />
      {Array.from({ length: 12 }, (_, i) => (
        <path
          key={i}
          d="M-35 246 Q75 38 192 149 T395 58"
          stroke="#241a64"
          strokeWidth="1.35"
          transform={"translate(0 " + i * 5 + ")"}
        />
      ))}
      {Array.from({ length: 10 }, (_, i) => (
        <path
          key={i}
          d="M248 80l-3-67h16l-3 67Z"
          fill="#e2fe69"
          transform={"rotate(" + i * 36 + " 253 80)"}
        />
      ))}
    </svg>
  );
}

export function BadgeArt() {
  const id = useId().replace(/[^a-z0-9]/gi, "");
  const url = (name: string) => "url(#" + id + name + ")";
  return (
    <div className="badge-art" aria-hidden="true">
      <svg viewBox="0 0 540 510" fill="none">
        <defs>
          <linearGradient id={id + "ink"} x1=".05" x2=".96" y1="0" y2="1">
            <stop stopColor="#7660ff" />
            <stop offset=".48" stopColor="#5038ea" />
            <stop offset="1" stopColor="#2e1579" />
          </linearGradient>
          <linearGradient id={id + "steel"}>
            {[
              "#736e88",
              "#fefeff",
              "#9999ad",
              "#eff2f8",
              "#7a798c",
              "#fff",
              "#9897a8",
            ].map((color, i) => (
              <stop key={color} offset={i / 6} stopColor={color} />
            ))}
          </linearGradient>
          <linearGradient id={id + "strap"}>
            <stop stopColor="#ff8059" />
            <stop offset=".65" stopColor="#ff582b" />
            <stop offset="1" stopColor="#c92c23" />
          </linearGradient>
          <pattern
            id={id + "weave"}
            width="3"
            height="3"
            patternUnits="userSpaceOnUse"
          >
            <path d="M0 3L3 0" stroke="#511c43" opacity=".25" />
          </pattern>
          <clipPath id={id + "clip"}>
            <path d="M-124 0H124Q144 0 144 20V292a12 12 0 0 0 0 24V368Q144 388 124 388H-124Q-144 388-144 368V316a12 12 0 0 0 0-24V20Q-144 0-124 0Z" />
          </clipPath>
          <path
            id={id + "spark"}
            d="M0-28C4-6 7-3 26 0C7 4 4 8 0 28C-4 8-7 4-26 0C-7-3-4-6 0-28Z"
          />
        </defs>
        {[198, 232, 266].map((r) => (
          <circle
            key={r}
            cx="276"
            cy="235"
            r={r}
            stroke="#fff"
            strokeWidth="1.4"
            opacity=".7"
          />
        ))}
        <use
          href={"#" + id + "spark"}
          transform="translate(74 222) scale(1.12)"
          fill="#6243f5"
        />
        <use
          href={"#" + id + "spark"}
          transform="translate(480 350) scale(1.28)"
          fill="#ff6137"
        />
        <use
          href={"#" + id + "spark"}
          transform="translate(508 309) scale(.47)"
          fill="#6243f5"
        />
        <path
          d="M51 336q21-39 38-8t-5 23q-17-8 24-54"
          stroke="#ff7744"
          strokeWidth="6"
          strokeLinecap="round"
        />
        <g transform="translate(307 65) rotate(11)">
          <g className="lanyard">
            {[-1, 1].map((n) => (
              <g key={n} transform={"rotate(" + n * 29 + " 0 -24)"}>
                <rect
                  x="-23"
                  y="-250"
                  width="46"
                  height="234"
                  rx="6"
                  fill={url("strap")}
                />
                <rect
                  x="-23"
                  y="-250"
                  width="46"
                  height="234"
                  fill={url("weave")}
                />
                <path
                  d="M-18-244V-27M18-244V-27"
                  stroke="#74212f"
                  strokeDasharray="2 2"
                  opacity=".55"
                />
                {[-70, -104, -138].map((y) => (
                  <path
                    key={y}
                    d="M-11 0L0 6L11 0"
                    transform={"translate(0 " + y + ")"}
                    stroke="#ffcfaa"
                    strokeWidth="5"
                  />
                ))}
              </g>
            ))}
            <rect
              x="-23"
              y="-39"
              width="46"
              height="20"
              rx="4"
              fill={url("steel")}
            />
          </g>
          <g className="sample-ticket">
            <g clipPath={"url(#" + id + "clip)"}>
              <rect x="-144" width="288" height="388" fill={url("ink")} />

              <rect
                x="-30"
                y="16"
                width="60"
                height="10"
                rx="5"
                fill="#241772"
                stroke="#a594ff"
              />
              <g fontWeight="800" fill="white">
                <text x="-122" y="59" fontSize="13" letterSpacing="-.4">
                  TrackTheEvent
                </text>
                <text
                  x="120"
                  textAnchor="end"
                  y="59"
                  fontSize="10"
                  letterSpacing="1.5"
                >
                  № 001
                </text>
                <path d="M-121 71H121" stroke="white" opacity=".32" />
                <text x="-125" y="129" fontSize="62" letterSpacing="-4">
                  ALL
                </text>
                <text x="-125" y="183" fontSize="62" letterSpacing="-4">
                  ACCESS
                </text>
              </g>
              {Array.from({ length: 10 }, (_, i) => (
                <path
                  key={i}
                  d="M74 103l-2-25h10l-2 25Z"
                  fill="#e6ff7f"
                  transform={"rotate(" + i * 36 + " 77 103)"}
                />
              ))}
              <path
                d="M-160 282Q-31 110 53 240T165 146V308H-160Z"
                fill="#ff7351"
              />
              <path
                d="M-160 327Q-39 152 45 263T186 179"
                stroke="#ffaacd"
                strokeWidth="45"
              />
              <path
                d="M-181 376Q-53 188 35 305T181 214"
                stroke="#a5f4d6"
                strokeWidth="53"
              />
              {Array.from({ length: 13 }, (_, i) => (
                <path
                  key={i}
                  d="M-163 286Q-56 154 55 242T175 130"
                  stroke="#241a64"
                  strokeWidth="1.3"
                  transform={"translate(0 " + i * 5 + ")"}
                />
              ))}
              <rect x="-144" y="304" width="288" height="84" fill="#fff" />
              <path d="M-137 304H137" stroke="#2a1f80" strokeDasharray="5 4" />
              <text
                x="-120"
                y="343"
                fill="#231b46"
                fontSize="16"
                letterSpacing="-.6"
                fontWeight="800"
              >
                ADMIT ONE
              </text>
              <text
                x="-120"
                y="361"
                fill="#655f85"
                fontSize="9"
                letterSpacing="1.7"
                fontWeight="800"
              >
                EVENT PASS
              </text>
              {Array.from({ length: 41 }, (_, i) => (
                <rect
                  key={i}
                  x={-4 + i * 3}
                  y="324"
                  width={[1, 2.4, 0.9, 3.5, 0.6, 2][i % 6]}
                  height="42"
                  fill="#120a30"
                />
              ))}
            </g>
          </g>
          <rect
            x="-11"
            y="-25"
            width="22"
            height="48"
            rx="9"
            stroke="#110e3455"
            strokeWidth="7"
            transform="translate(2 3)"
          />
          <rect
            x="-11"
            y="-25"
            width="22"
            height="48"
            rx="9"
            stroke={url("steel")}
            strokeWidth="6"
          />
          <rect
            x="-15"
            y="-28"
            width="30"
            height="22"
            rx="4"
            fill={url("steel")}
          />
          <circle cy="-17" r="5" fill="#848696" stroke="white" />
        </g>
      </svg>
    </div>
  );
}

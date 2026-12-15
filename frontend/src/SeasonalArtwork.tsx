// The shared SVG starts its coordinates at the top left of the 33 × 34 mark.
// Leave the tally strokes and the wordmark to its right unobstructed.
function Sparkles({ color = "#ffca48" }: { color?: string }) {
  return (
    <g fill={color}>
      <path className="seasonal-glint" d="M-8 12q1 6 5 6-4 0-5 6-1-6-5-6 4 0 5-6" />
      <path className="seasonal-glint" d="M41 31q1 6 5 6-4 0-5 6-1-6-5-6 4 0 5-6" />
      <path className="seasonal-glint" d="M111 12q1 7 6 7-5 0-6 7-1-7-6-7 5 0 6-7" />
    </g>
  );
}

function Confetti() {
  return (
    <g fill="none" strokeWidth="3" strokeLinecap="round">
      <path stroke="#ff6f83" d="M45-9l3 4m57 38 4 3M5 41l-2 3" />
      <path stroke="#45d5c1" d="M63-5l2-4m-74 13 3-3m92 41 2 3" />
      <path stroke="#ffbf35" d="M81-14l-2 4m42 15-3 2M21 43l4-1" />
    </g>
  );
}

export function Valentine() {
  return (
    <>
      <Sparkles color="#ff8bab" />
      {[[3, -4, -23, 1], [27, -10, 15, 0.6], [69, -6, -8, 0.44], [106, 0, 20, 0.8], [16, 36, 8, 0.45]].map(
        ([x, y, angle, scale]) => (
          <g key={x} transform={`translate(${x} ${y}) rotate(${angle}) scale(${scale})`}>
            <g className="seasonal-glint">
              <path fill="#f33c70" d="M0 11C-27-5-7-17 0-7 7-17 27-5 0 11" />
              <path fill="none" stroke="#ffb5ce" strokeWidth="2" strokeLinecap="round" d="M-9-3q0-4 4-4" />
            </g>
          </g>
        ),
      )}
    </>
  );
}

export function AprilFools() {
  return (
    <>
      <Sparkles />
      <Confetti />
      <path fill="#ff5376" d="M1 4Q-4-19-10-6q4-18 25-2 17-17 23-5-8-4-7 14Z" />
      <path fill="#7655de" d="M8 3Q9-19 18-21q-2 7 7 21Z" />
      <path stroke="#ffd04b" strokeWidth="6" strokeLinecap="round" d="M1 5Q15 0 32 2" />
      <g fill="#ffd04b">
        <circle cx="-10" cy="-6" r="3.5" />
        <circle cx="18" cy="-21" r="3" />
        <circle cx="38" cy="-13" r="3.5" />
      </g>
    </>
  );
}

export function Easter() {
  return (
    <>
      <Sparkles />
      <g strokeLinecap="round">
        <path stroke="#fff9f3" strokeWidth="11" d="M10 1 4-15M23 0l6-17" />
        <path stroke="#ff8eba" strokeWidth="5" d="M10 1 4-15M23 0l6-17" />
      </g>
      <g transform="translate(9)">
        <path fill="#58b77e" d="M98 37l-3-7 10 5 14-13-2 9 10-5-8 11Z" />
        <g transform="rotate(-16 106 26)">
          <path fill="#84d9ed" d="M99 28c0-15 14-15 14 0a7 7 0 1 1-14 0" />
          <path stroke="#3770b9" strokeWidth="3" fill="none" d="m99 26 4-2 3 3 3-3 4 2" />
        </g>
        <path fill="#ffcc5e" d="M109 31c0-12 11-12 11 0a5.5 5.5 0 1 1-11 0" />
        <path stroke="#f87559" strokeWidth="3" d="M109 30h11" />
      </g>
    </>
  );
}

export function Halloween() {
  return (
    <>
      <path fill="#ffca55" d="M16-21a12 12 0 1 0 10 17Q6 1 16-21" />
      <g fill="#483568" stroke="#af93eb" strokeWidth="1">
        <path d="M26-9q7-5 13 1l1-4 3 3 3-3 1 4q6-6 13-1-6 2-6 6-6-2-11 5-4-7-11-5 0-4-6-6" />
        <path d="M74-13q5-2 9 2l1-3 2 2 2-2 1 3q5-4 10-2-5 2-5 6-4-1-8 4-4-5-8-4 0-4-4-6" />
      </g>
      <g transform="translate(9)">
        <path stroke="#62ab62" strokeWidth="4" d="M112 20q-1-6 4-8" />
        <path fill="#ff8723" stroke="#d95318" d="M112 19c-17-5-17 23 0 18 17 5 17-23 0-18" />
        <path fill="#442338" d="m104 27 3-5 3 5Zm10 0 3-5 3 5Zm-9 3h4v2h3v-2h7q-6 10-14 0" />
      </g>
    </>
  );
}

export function Christmas() {
  return (
    <>
      <path fill="none" stroke="#23765c" strokeWidth="1.6" d="M23-13Q68 0 114-17" />
      {[[36, -7], [49, -5], [62, -4], [75, -5], [88, -7], [101, -10], [113, -13]].map(
        ([x, y], i) => (
          <g key={x} className="seasonal-glint" fill={["#ff4c61", "#ffc02d", "#26cb91"][i % 3]}>
            <circle cx={x} cy={y} r="6" opacity=".22" />
            <ellipse cx={x} cy={y} rx="2.8" ry="3.6" />
            <circle cx={x - 0.7} cy={y - 1} r="1" fill="#fff" />
          </g>
        ),
      )}
      <path fill="#ed2548" d="M0 4Q6-15-9-3C-4-31 22-24 32 0Z" />
      <path fill="#b60e34" d="M0 3Q5-15-9-3q8-11 16-9L5 2Z" />
      <path fill="#ff7885" d="M8-18Q18-19 24-7Z" />
      <g fill="#fff" stroke="#cddbe7">
        <circle cx="-9" cy="-2" r="5" />
        <path d="M1 0Q15-6 31-4c5 0 6 9 0 9Q14 4 2 9C-4 11-5 2 1 0" />
      </g>
      <g stroke="#86cafa" strokeWidth="1.8" strokeLinecap="round">
        {[[2, 39], [40, 8], [116, 17], [78, 44]].map(([x, y]) => (
          <g key={x} transform={`translate(${x} ${y})`}>
            <path className="seasonal-glint" d="M0-5V5M-4-2.5l8 5m0-5-8 5" />
          </g>
        ))}
      </g>
    </>
  );
}

function Firework({ color }: { color: string }) {
  return (
    <g className="seasonal-glint" strokeLinecap="round" fill="none">
      <path stroke={color} strokeWidth="2" d="M0-12v7M-12 0l7-1m10 0 7 1M-8-9l5 5m6 0 5-5M-4 2q-4 1-5 6M4 2q4 1 5 6" />
      <path stroke="#ffba40" strokeWidth="2.5" d="M-5-12h.2M12-6h.2M0 5v1M-13 5h.2" />
      <circle r="2" fill="#ffdd6b" />
    </g>
  );
}

export function NewYear() {
  return (
    <>
      <Sparkles />
      <Confetti />
      <g transform="translate(14 -11)"><Firework color="#ef778d" /></g>
      <g transform="translate(101 -9)"><Firework color="#ad80fc" /></g>
    </>
  );
}

function Bunting({ swedish = false }: { swedish?: boolean }) {
  return (
    <>
      <Sparkles />
      <path fill="none" stroke="#4777ac" strokeWidth="1.5" d="M32-13Q71 0 115-14" />
      {[[39, -11], [52, -9], [65, -7], [78, -7], [91, -8], [104, -11]].map(
        ([x, y], i) => (
          <path key={x} fill={i % 2 ? "#ffd538" : "#1277ce"} d={`M${x} ${y}h10l-5 9Z`} />
        ),
      )}
      <g transform="rotate(-12 2 2)">
        <path stroke="#947650" strokeWidth="2.5" d="M2-22V8" />
        <path fill="#0968ba" d="M3-21c9-4 16 6 26 2v16C19 1 12-9 3-5Z" />
        <path fill="#ffd637" d={swedish
          ? "M10-22l4 1v6q8 4 15 2v4q-7 2-15-2v6l-4-1v-6q-4-1-7 1v-4q3-2 7-1Z"
          : "M3-13c9-4 16 6 26 2v8C19 1 12-9 3-5Z"} />
      </g>
    </>
  );
}

export function Sweden() {
  return <Bunting swedish />;
}

export function Ukraine() {
  return <Bunting />;
}

function Wreath() {
  return (
    <g fill="#279760">
      <path d="M-6-6Q5 1 16-3 27-7 39-7L33 4Q13 1 0 8Z" />
      <path fill="#63c982" d="M-6 6q0-7 11-4Q1-8 13-7q1 10-9 9 1 6-10 4M20 0q1-9 9-9 0 6-9 9m9 0q9-3 10 5-7 1-10-5" />
    </g>
  );
}

export function Midsummer() {
  return (
    <>
      <Sparkles />
      <Wreath />
      {[[0, 1], [10, -5], [21, -2], [31, -8], [107, 3]].map(([x, y], i) => (
        <g key={x} transform={`translate(${x} ${y})`}>
          <path fill="none" stroke={i % 2 ? "#5589fa" : "#fff"} strokeWidth="5" strokeLinecap="round" d="M0-5V5M-4-2.5l8 5m0-5-8 5" />
          <circle fill="#ffbd26" r="3" />
        </g>
      ))}
    </>
  );
}

export function Lucia() {
  return (
    <>
      <Sparkles />
      {[3, 16, 29].map((x) => (
        <g key={x} transform={`translate(${x} ${x === 3 ? 3 : 0})`}>
          <rect x="-3" y="-13" width="6" height="15" rx="1" fill="#fff9e2" stroke="#ebcc91" />
          <g className="seasonal-glint">
            <circle cy="-17" r="8" fill="#ffbb27" opacity=".25" />
            <path fill="#ff981a" d="M0-24Q-7-14 0-14 7-14 0-24" />
          </g>
        </g>
      ))}
      <Wreath />
      <g fill="#f23852">
        <circle cx="6" cy="3" r="3" />
        <circle cx="12" cy="1" r="3" />
        <circle cx="26" r="3" />
      </g>
    </>
  );
}

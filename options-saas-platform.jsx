import { useState, useEffect, useRef } from "react";
import {
  LineChart, Line, AreaChart, Area, BarChart, Bar,
  XAxis, YAxis, CartesianGrid, Tooltip, ResponsiveContainer,
  ReferenceLine, Legend, ComposedChart
} from "recharts";

// ─────────────────── MOCK DATA ───────────────────
const generateOptionChain = () => {
  const spot = 22150;
  const strikes = [];
  for (let i = -10; i <= 10; i++) {
    const strike = spot + i * 100;
    const atm = Math.abs(i) < 1;
    const callIV = 15 + Math.abs(i) * 0.8 + Math.random() * 0.5;
    const putIV = 15.5 + Math.abs(i) * 0.9 + Math.random() * 0.5;
    const callDelta = Math.max(0.01, Math.min(0.99, 0.5 - i * 0.07));
    const putDelta = -(1 - callDelta);
    strikes.push({
      strike,
      atm,
      call: {
        ltp: Math.max(5, Math.round((atm ? 280 : Math.max(10, 280 - Math.abs(i) * 60)) * (1 + (Math.random() - 0.5) * 0.05))),
        bid: 278, ask: 282,
        oi: Math.round((atm ? 850000 : 400000 / (1 + Math.abs(i) * 0.5)) * (1 + Math.random() * 0.2)),
        changeOI: Math.round((Math.random() - 0.3) * 50000),
        iv: callIV.toFixed(1),
        delta: callDelta.toFixed(3),
        gamma: (0.0012 - Math.abs(i) * 0.00008).toFixed(4),
        theta: -(3.5 + Math.abs(i) * 0.3).toFixed(2),
        vega: (45 - Math.abs(i) * 2).toFixed(1),
        volume: Math.round(Math.random() * 200000),
      },
      put: {
        ltp: Math.max(5, Math.round((atm ? 275 : Math.max(10, 275 - Math.abs(i) * 55)) * (1 + (Math.random() - 0.5) * 0.05))),
        bid: 273, ask: 277,
        oi: Math.round((atm ? 920000 : 450000 / (1 + Math.abs(i) * 0.5)) * (1 + Math.random() * 0.2)),
        changeOI: Math.round((Math.random() - 0.4) * 60000),
        iv: putIV.toFixed(1),
        delta: putDelta.toFixed(3),
        gamma: (0.0012 - Math.abs(i) * 0.00008).toFixed(4),
        theta: -(3.2 + Math.abs(i) * 0.3).toFixed(2),
        vega: (44 - Math.abs(i) * 2).toFixed(1),
        volume: Math.round(Math.random() * 180000),
      }
    });
  }
  return strikes;
};

const payoffData = (() => {
  const points = [];
  for (let x = 21000; x <= 23300; x += 50) {
    const ironCondor = Math.max(-5000, Math.min(3200,
      x < 21500 ? -5000 + (x - 21000) * 6 :
      x < 21700 ? 3200 :
      x < 22100 ? 3200 - (x - 21700) * 8 :
      x < 22300 ? -3000 + (x - 22100) * 8 :
      x < 22600 ? 3200 :
      -5000 + (22600 - x) * 6
    ));
    const straddle = -4000 + Math.abs(x - 22150) * 3.5;
    const bullSpread = Math.max(-2500, Math.min(2500, (x - 21900) * 5));
    points.push({ price: x, ironCondor, straddle, bullSpread, zero: 0 });
  }
  return points;
})();

const portfolioHistory = Array.from({ length: 30 }, (_, i) => ({
  day: `${i + 1}`,
  pnl: Math.round(-2000 + i * 320 + (Math.random() - 0.4) * 800),
  delta: (Math.random() - 0.5) * 40,
}));

const ivHistory = Array.from({ length: 60 }, (_, i) => ({
  date: `D-${60 - i}`,
  iv: 12 + Math.sin(i / 5) * 4 + Math.random() * 2,
  ivRank: 30 + Math.sin(i / 8) * 25 + Math.random() * 10,
  hv: 10 + Math.sin(i / 6) * 3 + Math.random() * 1.5,
}));

const volatilitySmile = [
  { strike: "21200", iv: 19.2 }, { strike: "21400", iv: 17.8 }, { strike: "21600", iv: 16.9 },
  { strike: "21800", iv: 16.1 }, { strike: "22000", iv: 15.4 }, { strike: "22150(ATM)", iv: 15.0 },
  { strike: "22300", iv: 15.3 }, { strike: "22500", iv: 15.9 }, { strike: "22700", iv: 16.8 },
  { strike: "22900", iv: 17.9 }, { strike: "23100", iv: 19.4 },
];

const STRATEGIES = {
  "Iron Condor": [
    { type: "BUY PUT",  strike: 21700, qty: 1, side: "buy" },
    { type: "SELL PUT", strike: 21800, qty: 1, side: "sell" },
    { type: "SELL CALL",strike: 22500, qty: 1, side: "sell" },
    { type: "BUY CALL", strike: 22600, qty: 1, side: "buy" },
  ],
  "Straddle": [
    { type: "BUY CALL", strike: 22150, qty: 1, side: "buy" },
    { type: "BUY PUT",  strike: 22150, qty: 1, side: "buy" },
  ],
  "Bull Call Spread": [
    { type: "BUY CALL",  strike: 22000, qty: 1, side: "buy" },
    { type: "SELL CALL", strike: 22300, qty: 1, side: "sell" },
  ],
  "Bear Put Spread": [
    { type: "BUY PUT",  strike: 22300, qty: 1, side: "buy" },
    { type: "SELL PUT", strike: 22000, qty: 1, side: "sell" },
  ],
};

const TABS = ["Dashboard", "Option Chain", "Strategy Builder", "Greeks", "Volatility", "Backtest", "AI Signals"];

// ─────────────────── COMPONENTS ───────────────────

const Ticker = ({ label, value, change, unit = "" }) => (
  <div style={{ borderLeft: "2px solid #2a2a2a", paddingLeft: 14, minWidth: 120 }}>
    <div style={{ fontSize: 10, color: "#666", letterSpacing: "0.08em", textTransform: "uppercase", fontFamily: "monospace" }}>{label}</div>
    <div style={{ fontSize: 18, fontWeight: 700, color: "#f0e6d0", fontFamily: "'Courier New', monospace", lineHeight: 1.2 }}>
      {unit}{typeof value === "number" ? value.toLocaleString("en-IN") : value}
    </div>
    {change !== undefined && (
      <div style={{ fontSize: 11, color: change >= 0 ? "#4ade80" : "#f87171", fontFamily: "monospace" }}>
        {change >= 0 ? "▲" : "▼"} {Math.abs(change).toFixed(2)}%
      </div>
    )}
  </div>
);

const Badge = ({ children, color = "#1a3a2a", text = "#4ade80" }) => (
  <span style={{ background: color, color: text, fontSize: 10, padding: "2px 8px", borderRadius: 2, fontFamily: "monospace", fontWeight: 600, letterSpacing: "0.05em" }}>
    {children}
  </span>
);

const Card = ({ title, children, style = {}, action }) => (
  <div style={{ background: "#0d0d0d", border: "1px solid #1f1f1f", borderRadius: 4, ...style }}>
    {title && (
      <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", padding: "10px 16px", borderBottom: "1px solid #1a1a1a" }}>
        <span style={{ fontSize: 11, color: "#888", letterSpacing: "0.12em", textTransform: "uppercase", fontFamily: "monospace", fontWeight: 600 }}>{title}</span>
        {action}
      </div>
    )}
    <div style={{ padding: 16 }}>{children}</div>
  </div>
);

const GlowNum = ({ val, pos = "#4ade80", neg = "#f87171", prefix = "", suffix = "" }) => (
  <span style={{ color: val >= 0 ? pos : neg, fontFamily: "monospace", fontWeight: 600 }}>
    {prefix}{val >= 0 ? "+" : ""}{typeof val === "number" ? val.toLocaleString("en-IN", { maximumFractionDigits: 2 }) : val}{suffix}
  </span>
);

// ─────────────────── DASHBOARD ───────────────────
const Dashboard = () => {
  const positions = [
    { symbol: "NIFTY 22150 CE", expiry: "27-Feb", side: "SELL", qty: 50, ltp: 282, avg: 320, pnl: 1900, delta: -12.5 },
    { symbol: "NIFTY 22150 PE", expiry: "27-Feb", side: "SELL", qty: 50, ltp: 265, avg: 298, pnl: 1650, delta: 13.2 },
    { symbol: "NIFTY 21800 PE", expiry: "27-Feb", side: "BUY",  qty: 50, ltp: 48,  avg: 80,  pnl: -1600, delta: -4.1 },
    { symbol: "NIFTY 22500 CE", expiry: "27-Feb", side: "BUY",  qty: 50, ltp: 42,  avg: 75,  pnl: -1650, delta: 4.3 },
    { symbol: "BANKNIFTY 47000 CE", expiry: "28-Feb", side: "BUY", qty: 15, ltp: 380, avg: 280, pnl: 1500, delta: 22.1 },
  ];
  const totalPnL = positions.reduce((a, p) => a + p.pnl, 0);
  const totalDelta = positions.reduce((a, p) => a + p.delta, 0);

  return (
    <div style={{ display: "grid", gap: 12 }}>
      {/* KPI Strip */}
      <div style={{ display: "grid", gridTemplateColumns: "repeat(5, 1fr)", gap: 12 }}>
        {[
          { label: "Total P&L Today", val: totalPnL, color: totalPnL >= 0 ? "#4ade80" : "#f87171" },
          { label: "Net Delta", val: totalDelta.toFixed(1), color: Math.abs(totalDelta) < 10 ? "#4ade80" : "#fbbf24" },
          { label: "Margin Used", val: "₹2,14,500", color: "#f0e6d0" },
          { label: "Available Margin", val: "₹85,500", color: "#f0e6d0" },
          { label: "Portfolio IV", val: "15.4%", color: "#60a5fa" },
        ].map(k => (
          <Card key={k.label} style={{ padding: 0 }}>
            <div style={{ padding: "14px 16px" }}>
              <div style={{ fontSize: 10, color: "#555", textTransform: "uppercase", letterSpacing: "0.1em", fontFamily: "monospace" }}>{k.label}</div>
              <div style={{ fontSize: 22, fontWeight: 700, color: k.color, fontFamily: "monospace", marginTop: 4 }}>
                {typeof k.val === "number" ? (k.val >= 0 ? "+" : "") + "₹" + Math.abs(k.val).toLocaleString("en-IN") : k.val}
              </div>
            </div>
          </Card>
        ))}
      </div>

      <div style={{ display: "grid", gridTemplateColumns: "1fr 380px", gap: 12 }}>
        {/* P&L Chart */}
        <Card title="30-Day P&L Curve">
          <ResponsiveContainer width="100%" height={200}>
            <AreaChart data={portfolioHistory}>
              <defs>
                <linearGradient id="pnlGrad" x1="0" y1="0" x2="0" y2="1">
                  <stop offset="5%" stopColor="#4ade80" stopOpacity={0.3}/>
                  <stop offset="95%" stopColor="#4ade80" stopOpacity={0}/>
                </linearGradient>
              </defs>
              <CartesianGrid strokeDasharray="3 3" stroke="#1a1a1a" />
              <XAxis dataKey="day" stroke="#333" tick={{ fill: "#555", fontSize: 10, fontFamily: "monospace" }} />
              <YAxis stroke="#333" tick={{ fill: "#555", fontSize: 10, fontFamily: "monospace" }} tickFormatter={v => `₹${v >= 1000 ? (v/1000).toFixed(0)+"K" : v}`} />
              <Tooltip contentStyle={{ background: "#111", border: "1px solid #333", fontFamily: "monospace", fontSize: 12 }} formatter={v => [`₹${v.toLocaleString("en-IN")}`, "P&L"]} />
              <ReferenceLine y={0} stroke="#333" strokeDasharray="4 4" />
              <Area type="monotone" dataKey="pnl" stroke="#4ade80" strokeWidth={2} fill="url(#pnlGrad)" />
            </AreaChart>
          </ResponsiveContainer>
        </Card>

        {/* Risk Metrics */}
        <Card title="Risk Metrics">
          {[
            { label: "Max Loss (Defined)", val: "₹3,500", color: "#f87171" },
            { label: "Max Profit", val: "₹3,550", color: "#4ade80" },
            { label: "Probability of Profit", val: "68.4%", color: "#60a5fa" },
            { label: "Net Theta / day", val: "+₹1,840", color: "#fbbf24" },
            { label: "Net Vega", val: "-₹420 per 1%", color: "#a78bfa" },
            { label: "Net Gamma", val: "-0.0042", color: "#f87171" },
          ].map(m => (
            <div key={m.label} style={{ display: "flex", justifyContent: "space-between", alignItems: "center", padding: "8px 0", borderBottom: "1px solid #141414" }}>
              <span style={{ fontSize: 12, color: "#666", fontFamily: "monospace" }}>{m.label}</span>
              <span style={{ fontSize: 13, color: m.color, fontFamily: "monospace", fontWeight: 600 }}>{m.val}</span>
            </div>
          ))}
        </Card>
      </div>

      {/* Positions Table */}
      <Card title="Open Positions" action={<Badge color="#1a2a3a" text="#60a5fa">5 POSITIONS</Badge>}>
        <table style={{ width: "100%", borderCollapse: "collapse", fontFamily: "monospace", fontSize: 12 }}>
          <thead>
            <tr style={{ color: "#444" }}>
              {["Symbol", "Expiry", "Side", "Qty", "LTP", "Avg", "P&L", "Delta"].map(h => (
                <th key={h} style={{ textAlign: h === "Side" || h === "Qty" ? "center" : "left", padding: "6px 8px", borderBottom: "1px solid #1a1a1a", fontSize: 10, letterSpacing: "0.08em", textTransform: "uppercase" }}>{h}</th>
              ))}
            </tr>
          </thead>
          <tbody>
            {positions.map((p, i) => (
              <tr key={i} style={{ background: i % 2 ? "#0a0a0a" : "transparent" }}>
                <td style={{ padding: "8px 8px", color: "#f0e6d0" }}>{p.symbol}</td>
                <td style={{ padding: "8px 8px", color: "#666" }}>{p.expiry}</td>
                <td style={{ padding: "8px 8px", textAlign: "center" }}>
                  <Badge color={p.side === "SELL" ? "#2a1a1a" : "#1a2a1a"} text={p.side === "SELL" ? "#f87171" : "#4ade80"}>{p.side}</Badge>
                </td>
                <td style={{ padding: "8px 8px", color: "#888", textAlign: "center" }}>{p.qty}</td>
                <td style={{ padding: "8px 8px", color: "#f0e6d0" }}>₹{p.ltp}</td>
                <td style={{ padding: "8px 8px", color: "#666" }}>₹{p.avg}</td>
                <td style={{ padding: "8px 8px" }}><GlowNum val={p.pnl} prefix="₹" /></td>
                <td style={{ padding: "8px 8px" }}><GlowNum val={p.delta} /></td>
              </tr>
            ))}
          </tbody>
        </table>
      </Card>
    </div>
  );
};

// ─────────────────── OPTION CHAIN ───────────────────
const OptionChain = () => {
  const [chain] = useState(generateOptionChain);
  const [expiry, setExpiry] = useState("27 Feb 2025");
  const [blink, setBlink] = useState(false);

  useEffect(() => {
    const t = setInterval(() => setBlink(b => !b), 800);
    return () => clearInterval(t);
  }, []);

  const totalCallOI = chain.reduce((s, r) => s + r.call.oi, 0);
  const totalPutOI = chain.reduce((s, r) => s + r.put.oi, 0);
  const pcr = (totalPutOI / totalCallOI).toFixed(2);

  return (
    <div style={{ display: "grid", gap: 12 }}>
      {/* Controls */}
      <div style={{ display: "flex", gap: 12, alignItems: "center" }}>
        <div style={{ display: "flex", gap: 6 }}>
          {["NIFTY", "BANKNIFTY", "FINNIFTY", "BTC", "ETH"].map(s => (
            <button key={s} onClick={() => {}} style={{ background: s === "NIFTY" ? "#1a3a2a" : "#111", border: `1px solid ${s === "NIFTY" ? "#4ade80" : "#222"}`, color: s === "NIFTY" ? "#4ade80" : "#555", padding: "5px 14px", borderRadius: 2, fontSize: 11, fontFamily: "monospace", cursor: "pointer", letterSpacing: "0.05em" }}>{s}</button>
          ))}
        </div>
        <div style={{ display: "flex", gap: 6 }}>
          {["27 Feb 2025", "6 Mar 2025", "27 Mar 2025", "26 Jun 2025"].map(e => (
            <button key={e} onClick={() => setExpiry(e)} style={{ background: expiry === e ? "#1a2a3a" : "#111", border: `1px solid ${expiry === e ? "#60a5fa" : "#222"}`, color: expiry === e ? "#60a5fa" : "#555", padding: "5px 12px", borderRadius: 2, fontSize: 11, fontFamily: "monospace", cursor: "pointer" }}>{e}</button>
          ))}
        </div>
        <div style={{ marginLeft: "auto", display: "flex", gap: 20, alignItems: "center" }}>
          <div style={{ fontFamily: "monospace", fontSize: 12 }}>
            <span style={{ color: "#555" }}>PCR: </span>
            <span style={{ color: pcr > 1 ? "#4ade80" : "#f87171", fontWeight: 700 }}>{pcr}</span>
          </div>
          <div style={{ fontFamily: "monospace", fontSize: 12 }}>
            <span style={{ color: "#555" }}>SPOT: </span>
            <span style={{ color: "#f0e6d0", fontWeight: 700 }}>22,150.35</span>
          </div>
          <div style={{ display: "flex", alignItems: "center", gap: 6 }}>
            <div style={{ width: 6, height: 6, borderRadius: "50%", background: blink ? "#4ade80" : "#1a3a2a", transition: "background 0.2s" }} />
            <span style={{ fontSize: 10, color: "#4ade80", fontFamily: "monospace" }}>LIVE</span>
          </div>
        </div>
      </div>

      {/* Chain Table */}
      <div style={{ overflowX: "auto" }}>
        <table style={{ width: "100%", borderCollapse: "collapse", fontFamily: "monospace", fontSize: 11 }}>
          <thead>
            <tr style={{ background: "#080808" }}>
              <th colSpan={7} style={{ color: "#4ade80", padding: "8px 12px", fontSize: 10, letterSpacing: "0.1em", textAlign: "center", borderBottom: "1px solid #1a1a1a", borderRight: "2px solid #222" }}>CALLS</th>
              <th style={{ color: "#fbbf24", padding: "8px 12px", fontSize: 12, fontWeight: 700, borderBottom: "1px solid #1a1a1a", textAlign: "center" }}>STRIKE</th>
              <th colSpan={7} style={{ color: "#f87171", padding: "8px 12px", fontSize: 10, letterSpacing: "0.1em", textAlign: "center", borderBottom: "1px solid #1a1a1a", borderLeft: "2px solid #222" }}>PUTS</th>
            </tr>
            <tr style={{ background: "#060606", color: "#444" }}>
              {["OI", "Chg OI", "Volume", "IV", "Delta", "Bid/Ask", "LTP"].map(h => (
                <th key={h} style={{ padding: "6px 8px", textAlign: "right", fontSize: 9, letterSpacing: "0.08em", textTransform: "uppercase", borderBottom: "1px solid #111" }}>{h}</th>
              ))}
              <th style={{ padding: "6px 8px", textAlign: "center", fontSize: 10, borderBottom: "1px solid #111", borderLeft: "1px solid #1a1a1a", borderRight: "1px solid #1a1a1a" }}>—</th>
              {["LTP", "Bid/Ask", "Delta", "IV", "Volume", "Chg OI", "OI"].map(h => (
                <th key={h} style={{ padding: "6px 8px", textAlign: "left", fontSize: 9, letterSpacing: "0.08em", textTransform: "uppercase", borderBottom: "1px solid #111" }}>{h}</th>
              ))}
            </tr>
          </thead>
          <tbody>
            {chain.map((row, i) => {
              const isATM = row.atm;
              const callOIBig = row.call.oi > 600000;
              const putOIBig = row.put.oi > 600000;
              return (
                <tr key={i} style={{ background: isATM ? "#0f1a0f" : i % 2 ? "#080808" : "transparent", borderLeft: isATM ? "3px solid #4ade80" : "3px solid transparent" }}>
                  <td style={{ padding: "6px 8px", textAlign: "right", color: callOIBig ? "#fbbf24" : "#555" }}>{(row.call.oi / 100000).toFixed(1)}L</td>
                  <td style={{ padding: "6px 8px", textAlign: "right", color: row.call.changeOI >= 0 ? "#4ade80" : "#f87171" }}>{row.call.changeOI >= 0 ? "+" : ""}{(row.call.changeOI / 1000).toFixed(0)}K</td>
                  <td style={{ padding: "6px 8px", textAlign: "right", color: "#444" }}>{(row.call.volume / 1000).toFixed(0)}K</td>
                  <td style={{ padding: "6px 8px", textAlign: "right", color: "#a78bfa" }}>{row.call.iv}%</td>
                  <td style={{ padding: "6px 8px", textAlign: "right", color: "#60a5fa" }}>{row.call.delta}</td>
                  <td style={{ padding: "6px 8px", textAlign: "right", color: "#333" }}>{row.call.bid}/{row.call.ask}</td>
                  <td style={{ padding: "6px 8px", textAlign: "right", color: isATM ? "#4ade80" : "#f0e6d0", fontWeight: isATM ? 700 : 400, borderRight: "2px solid #1a1a1a" }}>₹{row.call.ltp}</td>
                  <td style={{ padding: "6px 10px", textAlign: "center", color: isATM ? "#fbbf24" : "#888", fontWeight: isATM ? 700 : 600, background: isATM ? "#1a1400" : "#0a0a0a", borderLeft: "1px solid #1a1a1a", borderRight: "1px solid #1a1a1a", fontSize: isATM ? 13 : 12 }}>
                    {row.strike.toLocaleString("en-IN")}
                    {isATM && <span style={{ display: "block", fontSize: 8, color: "#fbbf24" }}>ATM</span>}
                  </td>
                  <td style={{ padding: "6px 8px", textAlign: "left", color: isATM ? "#f87171" : "#f0e6d0", fontWeight: isATM ? 700 : 400, borderLeft: "2px solid #1a1a1a" }}>₹{row.put.ltp}</td>
                  <td style={{ padding: "6px 8px", textAlign: "left", color: "#333" }}>{row.put.bid}/{row.put.ask}</td>
                  <td style={{ padding: "6px 8px", textAlign: "left", color: "#60a5fa" }}>{row.put.delta}</td>
                  <td style={{ padding: "6px 8px", textAlign: "left", color: "#a78bfa" }}>{row.put.iv}%</td>
                  <td style={{ padding: "6px 8px", textAlign: "left", color: "#444" }}>{(row.put.volume / 1000).toFixed(0)}K</td>
                  <td style={{ padding: "6px 8px", textAlign: "left", color: row.put.changeOI >= 0 ? "#4ade80" : "#f87171" }}>{row.put.changeOI >= 0 ? "+" : ""}{(row.put.changeOI / 1000).toFixed(0)}K</td>
                  <td style={{ padding: "6px 8px", textAlign: "left", color: putOIBig ? "#fbbf24" : "#555" }}>{(row.put.oi / 100000).toFixed(1)}L</td>
                </tr>
              );
            })}
          </tbody>
        </table>
      </div>

      {/* OI Chart */}
      <Card title="Open Interest Distribution">
        <ResponsiveContainer width="100%" height={160}>
          <BarChart data={chain.map(r => ({ strike: r.strike, callOI: r.call.oi / 1000, putOI: r.put.oi / 1000 }))}>
            <CartesianGrid strokeDasharray="3 3" stroke="#111" />
            <XAxis dataKey="strike" stroke="#333" tick={{ fill: "#444", fontSize: 9, fontFamily: "monospace" }} interval={2} />
            <YAxis stroke="#333" tick={{ fill: "#444", fontSize: 9, fontFamily: "monospace" }} tickFormatter={v => `${v}K`} />
            <Tooltip contentStyle={{ background: "#111", border: "1px solid #333", fontFamily: "monospace", fontSize: 11 }} formatter={(v, n) => [`${(v * 1000).toLocaleString("en-IN")}`, n === "callOI" ? "Call OI" : "Put OI"]} />
            <Bar dataKey="callOI" fill="#4ade8066" name="callOI" />
            <Bar dataKey="putOI" fill="#f8717166" name="putOI" />
          </BarChart>
        </ResponsiveContainer>
      </Card>
    </div>
  );
};

// ─────────────────── STRATEGY BUILDER ───────────────────
const StrategyBuilder = () => {
  const [selected, setSelected] = useState("Iron Condor");
  const [legs, setLegs] = useState(STRATEGIES["Iron Condor"]);
  const [showChart, setShowChart] = useState(true);

  const selectStrategy = (name) => {
    setSelected(name);
    setLegs([...STRATEGIES[name]]);
  };

  const addLeg = () => {
    setLegs(l => [...l, { type: "BUY CALL", strike: 22150, qty: 1, side: "buy" }]);
  };

  const removeLeg = (i) => setLegs(l => l.filter((_, idx) => idx !== i));

  const stats = {
    "Iron Condor": { maxProfit: 3200, maxLoss: -5000, be1: 21512, be2: 22688, pop: 68, margin: 41250, premium: 320 },
    "Straddle": { maxProfit: "Unlimited", maxLoss: -11250, be1: 21600, be2: 22700, pop: 42, margin: 0, premium: -1125 },
    "Bull Call Spread": { maxProfit: 7500, maxLoss: -5000, be1: 22100, be2: null, pop: 55, margin: 5000, premium: -500 },
    "Bear Put Spread": { maxProfit: 7500, maxLoss: -5000, be1: 22200, be2: null, pop: 45, margin: 5000, premium: -480 },
  };
  const s = stats[selected] || stats["Iron Condor"];

  return (
    <div style={{ display: "grid", gap: 12 }}>
      {/* Pre-built strategies */}
      <div style={{ display: "flex", gap: 8 }}>
        {Object.keys(STRATEGIES).map(name => (
          <button key={name} onClick={() => selectStrategy(name)} style={{
            background: selected === name ? "#1a3a2a" : "#0d0d0d",
            border: `1px solid ${selected === name ? "#4ade80" : "#222"}`,
            color: selected === name ? "#4ade80" : "#666", padding: "8px 16px", borderRadius: 2,
            fontFamily: "monospace", fontSize: 12, cursor: "pointer", letterSpacing: "0.04em"
          }}>{name}</button>
        ))}
        <button onClick={addLeg} style={{ background: "#0d0d0d", border: "1px solid #333", color: "#888", padding: "8px 16px", borderRadius: 2, fontFamily: "monospace", fontSize: 12, cursor: "pointer", marginLeft: "auto" }}>+ Add Leg</button>
      </div>

      <div style={{ display: "grid", gridTemplateColumns: "1fr 320px", gap: 12 }}>
        {/* Legs & Payoff */}
        <div style={{ display: "grid", gap: 12 }}>
          {/* Legs */}
          <Card title="Strategy Legs">
            <div style={{ display: "grid", gap: 8 }}>
              {legs.map((leg, i) => (
                <div key={i} style={{ display: "grid", gridTemplateColumns: "120px 1fr 1fr 60px 40px", gap: 8, alignItems: "center", background: "#080808", padding: "10px 12px", borderRadius: 2, border: "1px solid #1a1a1a" }}>
                  <Badge color={leg.side === "sell" ? "#2a1a1a" : "#1a2a1a"} text={leg.side === "sell" ? "#f87171" : "#4ade80"}>{leg.type}</Badge>
                  <select value={leg.strike} onChange={e => { const nl = [...legs]; nl[i].strike = +e.target.value; setLegs(nl); }} style={{ background: "#111", border: "1px solid #222", color: "#f0e6d0", padding: "4px 8px", fontFamily: "monospace", fontSize: 12, borderRadius: 2 }}>
                    {[21500,21700,21800,21900,22000,22100,22150,22200,22300,22400,22500,22600,22700].map(s => <option key={s} value={s}>{s}</option>)}
                  </select>
                  <div style={{ fontFamily: "monospace", fontSize: 11, color: "#555" }}>
                    LTP: <span style={{ color: "#f0e6d0" }}>₹{Math.round(280 - Math.abs(leg.strike - 22150) * 0.4)}</span>
                    &nbsp;IV: <span style={{ color: "#a78bfa" }}>{(15 + Math.abs(leg.strike - 22150) / 100).toFixed(1)}%</span>
                  </div>
                  <select value={leg.qty} onChange={e => { const nl = [...legs]; nl[i].qty = +e.target.value; setLegs(nl); }} style={{ background: "#111", border: "1px solid #222", color: "#f0e6d0", padding: "4px 8px", fontFamily: "monospace", fontSize: 12, borderRadius: 2 }}>
                    {[1,2,3,4,5,10].map(q => <option key={q} value={q}>{q}</option>)}
                  </select>
                  <button onClick={() => removeLeg(i)} style={{ background: "#1a0a0a", border: "1px solid #3a1a1a", color: "#f87171", width: 32, height: 32, borderRadius: 2, cursor: "pointer", fontSize: 16 }}>×</button>
                </div>
              ))}
            </div>
          </Card>

          {/* Payoff Chart */}
          <Card title="Payoff Diagram" action={
            <div style={{ display: "flex", gap: 8 }}>
              <span style={{ fontSize: 10, color: "#4ade80", fontFamily: "monospace" }}>At Expiry</span>
              <span style={{ fontSize: 10, color: "#555", fontFamily: "monospace" }}>|</span>
              <span style={{ fontSize: 10, color: "#555", fontFamily: "monospace" }}>Today</span>
            </div>
          }>
            <ResponsiveContainer width="100%" height={240}>
              <ComposedChart data={payoffData}>
                <CartesianGrid strokeDasharray="3 3" stroke="#111" />
                <XAxis dataKey="price" stroke="#333" tick={{ fill: "#444", fontSize: 10, fontFamily: "monospace" }} tickFormatter={v => v.toLocaleString("en-IN")} />
                <YAxis stroke="#333" tick={{ fill: "#444", fontSize: 10, fontFamily: "monospace" }} tickFormatter={v => `₹${v >= 0 ? "" : "-"}${Math.abs(v).toLocaleString("en-IN")}`} />
                <Tooltip contentStyle={{ background: "#111", border: "1px solid #333", fontFamily: "monospace", fontSize: 11 }} formatter={(v, n) => [`₹${v >= 0 ? "+" : ""}${v.toLocaleString("en-IN")}`, n]} />
                <ReferenceLine y={0} stroke="#333" strokeDasharray="4 4" />
                <ReferenceLine x={22150} stroke="#fbbf24" strokeDasharray="4 4" label={{ value: "SPOT", fill: "#fbbf24", fontSize: 9 }} />
                <Line type="monotone" dataKey={selected === "Iron Condor" ? "ironCondor" : selected === "Straddle" ? "straddle" : "bullSpread"} stroke="#4ade80" strokeWidth={2.5} dot={false} name="P&L" />
                <Line type="monotone" dataKey="zero" stroke="transparent" dot={false} />
              </ComposedChart>
            </ResponsiveContainer>
          </Card>
        </div>

        {/* Stats Panel */}
        <div style={{ display: "grid", gap: 12, alignContent: "start" }}>
          <Card title="Strategy Analytics">
            {[
              { label: "Max Profit", val: s.maxProfit, color: "#4ade80", prefix: typeof s.maxProfit === "number" ? "₹+" : "" },
              { label: "Max Loss", val: s.maxLoss, color: "#f87171", prefix: typeof s.maxLoss === "number" ? "₹" : "" },
              { label: "Breakeven 1", val: `₹${s.be1?.toLocaleString("en-IN")}`, color: "#fbbf24" },
              { label: "Breakeven 2", val: s.be2 ? `₹${s.be2?.toLocaleString("en-IN")}` : "—", color: "#fbbf24" },
              { label: "Prob. of Profit", val: `${s.pop}%`, color: s.pop > 55 ? "#4ade80" : s.pop > 45 ? "#fbbf24" : "#f87171" },
              { label: "Net Premium", val: `₹${s.premium >= 0 ? "+" : ""}${s.premium}`, color: s.premium >= 0 ? "#4ade80" : "#f87171" },
              { label: "Margin Required", val: `₹${s.margin.toLocaleString("en-IN")}`, color: "#f0e6d0" },
            ].map(m => (
              <div key={m.label} style={{ display: "flex", justifyContent: "space-between", alignItems: "center", padding: "9px 0", borderBottom: "1px solid #111" }}>
                <span style={{ fontSize: 12, color: "#555", fontFamily: "monospace" }}>{m.label}</span>
                <span style={{ fontSize: 13, color: m.color, fontFamily: "monospace", fontWeight: 700 }}>
                  {typeof m.val === "number" ? m.prefix + m.val.toLocaleString("en-IN") : m.val}
                </span>
              </div>
            ))}
          </Card>

          <Card title="Greeks Summary">
            {[
              { greek: "Δ Delta", val: "+0.32", desc: "Slightly bullish", color: "#60a5fa" },
              { greek: "Γ Gamma", val: "-0.0042", desc: "Negative (short gamma)", color: "#f87171" },
              { greek: "Θ Theta", val: "+₹184/day", desc: "Positive decay", color: "#4ade80" },
              { greek: "V Vega", val: "-₹420/1%", desc: "Negative (short vol)", color: "#a78bfa" },
            ].map(g => (
              <div key={g.greek} style={{ padding: "8px 0", borderBottom: "1px solid #111" }}>
                <div style={{ display: "flex", justifyContent: "space-between" }}>
                  <span style={{ fontSize: 12, color: g.color, fontFamily: "monospace", fontWeight: 600 }}>{g.greek}</span>
                  <span style={{ fontSize: 13, color: "#f0e6d0", fontFamily: "monospace" }}>{g.val}</span>
                </div>
                <div style={{ fontSize: 10, color: "#444", fontFamily: "monospace", marginTop: 2 }}>{g.desc}</div>
              </div>
            ))}
          </Card>

          <button style={{ background: "#1a3a2a", border: "1px solid #4ade80", color: "#4ade80", padding: "12px", borderRadius: 2, fontFamily: "monospace", fontSize: 13, cursor: "pointer", letterSpacing: "0.06em", fontWeight: 600 }}>
            ⚡ EXECUTE STRATEGY
          </button>
        </div>
      </div>
    </div>
  );
};

// ─────────────────── VOLATILITY ───────────────────
const Volatility = () => (
  <div style={{ display: "grid", gap: 12 }}>
    <div style={{ display: "grid", gridTemplateColumns: "repeat(4, 1fr)", gap: 12 }}>
      {[
        { label: "Current IV", val: "15.4%", sub: "30-day IV", color: "#a78bfa" },
        { label: "IV Rank", val: "38", sub: "out of 100", color: "#fbbf24" },
        { label: "IV Percentile", val: "42%", sub: "vs 1-year", color: "#60a5fa" },
        { label: "HV (30d)", val: "13.2%", sub: "historical vol", color: "#4ade80" },
      ].map(m => (
        <Card key={m.label} style={{ padding: 0 }}>
          <div style={{ padding: "14px 16px" }}>
            <div style={{ fontSize: 10, color: "#555", textTransform: "uppercase", letterSpacing: "0.1em", fontFamily: "monospace" }}>{m.label}</div>
            <div style={{ fontSize: 28, fontWeight: 700, color: m.color, fontFamily: "monospace", marginTop: 4 }}>{m.val}</div>
            <div style={{ fontSize: 11, color: "#444", fontFamily: "monospace" }}>{m.sub}</div>
          </div>
        </Card>
      ))}
    </div>

    <div style={{ display: "grid", gridTemplateColumns: "1fr 1fr", gap: 12 }}>
      <Card title="IV History (60 Days)" action={
        <Badge color="#1a1a2a" text="#a78bfa">IV: 15.4% | NEUTRAL</Badge>
      }>
        <ResponsiveContainer width="100%" height={220}>
          <ComposedChart data={ivHistory}>
            <CartesianGrid strokeDasharray="3 3" stroke="#111" />
            <XAxis dataKey="date" stroke="#333" tick={{ fill: "#444", fontSize: 9, fontFamily: "monospace" }} interval={9} />
            <YAxis stroke="#333" tick={{ fill: "#444", fontSize: 9, fontFamily: "monospace" }} domain={[8, 25]} tickFormatter={v => `${v}%`} />
            <Tooltip contentStyle={{ background: "#111", border: "1px solid #333", fontFamily: "monospace", fontSize: 11 }} />
            <Area type="monotone" dataKey="iv" stroke="#a78bfa" strokeWidth={2} fill="#a78bfa22" name="IV" />
            <Line type="monotone" dataKey="hv" stroke="#4ade80" strokeWidth={1.5} strokeDasharray="4 2" dot={false} name="HV" />
          </ComposedChart>
        </ResponsiveContainer>
      </Card>

      <Card title="Volatility Smile (Current Expiry)">
        <ResponsiveContainer width="100%" height={220}>
          <ComposedChart data={volatilitySmile}>
            <CartesianGrid strokeDasharray="3 3" stroke="#111" />
            <XAxis dataKey="strike" stroke="#333" tick={{ fill: "#444", fontSize: 8, fontFamily: "monospace" }} angle={-20} textAnchor="end" />
            <YAxis stroke="#333" tick={{ fill: "#444", fontSize: 9, fontFamily: "monospace" }} tickFormatter={v => `${v}%`} domain={[13, 21]} />
            <Tooltip contentStyle={{ background: "#111", border: "1px solid #333", fontFamily: "monospace", fontSize: 11 }} formatter={v => [`${v}%`, "IV"]} />
            <Line type="monotone" dataKey="iv" stroke="#fbbf24" strokeWidth={2.5} dot={{ fill: "#fbbf24", r: 3 }} name="IV" />
            <ReferenceLine x="22150(ATM)" stroke="#4ade80" strokeDasharray="4 4" />
          </ComposedChart>
        </ResponsiveContainer>
      </Card>
    </div>

    <Card title="AI Strategy Suggestion based on IV">
      <div style={{ display: "grid", gridTemplateColumns: "repeat(3, 1fr)", gap: 12 }}>
        {[
          { iv: "LOW IV (< 15)", strategies: ["Long Straddle", "Long Strangle", "Bull Call Spread"], reason: "Buy options cheap — benefit from IV expansion", color: "#4ade80", active: false },
          { iv: "NEUTRAL IV (15-20)", strategies: ["Iron Condor", "Butterfly", "Calendar Spread"], reason: "Balanced risk. Sell premium with defined risk", color: "#fbbf24", active: true },
          { iv: "HIGH IV (> 20)", strategies: ["Short Straddle", "Iron Condor", "Credit Spread"], reason: "Sell overpriced options — IV mean reversion", color: "#f87171", active: false },
        ].map(s => (
          <div key={s.iv} style={{ background: s.active ? "#101a10" : "#080808", border: `1px solid ${s.active ? s.color : "#1a1a1a"}`, borderRadius: 2, padding: 14 }}>
            <div style={{ fontSize: 11, color: s.color, fontFamily: "monospace", fontWeight: 700, marginBottom: 8, letterSpacing: "0.06em" }}>
              {s.active && "▶ "}{s.iv}
              {s.active && <Badge color="#1a3a1a" text="#4ade80" style={{ marginLeft: 8 }}>CURRENT</Badge>}
            </div>
            {s.strategies.map(st => (
              <div key={st} style={{ fontSize: 12, color: s.active ? "#f0e6d0" : "#555", fontFamily: "monospace", padding: "3px 0" }}>→ {st}</div>
            ))}
            <div style={{ fontSize: 10, color: "#444", fontFamily: "monospace", marginTop: 8, lineHeight: 1.5 }}>{s.reason}</div>
          </div>
        ))}
      </div>
    </Card>
  </div>
);

// ─────────────────── GREEKS ENGINE ───────────────────
const Greeks = () => {
  const greeksData = [
    { name: "NIFTY 22150 CE", delta: -0.48, gamma: -0.0012, theta: 3.5, vega: -45, pos: -50 },
    { name: "NIFTY 22150 PE", delta: 0.52, gamma: -0.0012, theta: 3.2, vega: -44, pos: -50 },
    { name: "NIFTY 21800 PE", delta: -0.12, gamma: 0.0004, theta: -1.2, vega: 18, pos: 50 },
    { name: "NIFTY 22500 CE", delta: 0.14, gamma: 0.0004, theta: -1.1, vega: 16, pos: 50 },
    { name: "BNKNIFTY 47000 CE", delta: 0.62, gamma: 0.0008, theta: -2.8, vega: 38, pos: 15 },
  ];

  const netGreeks = {
    delta: greeksData.reduce((s, g) => s + g.delta * g.pos, 0).toFixed(1),
    gamma: greeksData.reduce((s, g) => s + g.gamma * g.pos, 0).toFixed(4),
    theta: greeksData.reduce((s, g) => s + g.theta * g.pos, 0).toFixed(1),
    vega: greeksData.reduce((s, g) => s + g.vega * g.pos, 0).toFixed(0),
  };

  const deltaData = Array.from({ length: 20 }, (_, i) => ({
    spot: 21200 + i * 100,
    delta: parseFloat(netGreeks.delta) + (i - 10) * 0.8,
  }));

  return (
    <div style={{ display: "grid", gap: 12 }}>
      <div style={{ display: "grid", gridTemplateColumns: "repeat(4, 1fr)", gap: 12 }}>
        {[
          { greek: "Net Δ Delta", val: netGreeks.delta, desc: "Portfolio directional exposure", color: "#60a5fa", range: [-100, 100], normalized: (netGreeks.delta + 100) / 200 },
          { greek: "Net Γ Gamma", val: netGreeks.gamma, desc: "Delta sensitivity to price", color: "#f87171", range: [-1, 1], normalized: 0.42 },
          { greek: "Net Θ Theta", val: `+₹${Math.abs(parseFloat(netGreeks.theta) * 50).toFixed(0)}/d`, desc: "Daily time decay (income)", color: "#4ade80", normalized: 0.7 },
          { greek: "Net V Vega", val: `₹${parseFloat(netGreeks.vega).toFixed(0)}/1%`, desc: "IV sensitivity (₹ per 1% IV)", color: "#a78bfa", normalized: 0.35 },
        ].map(g => (
          <Card key={g.greek} style={{ padding: 0 }}>
            <div style={{ padding: "14px 16px" }}>
              <div style={{ fontSize: 10, color: "#555", textTransform: "uppercase", letterSpacing: "0.1em", fontFamily: "monospace" }}>{g.greek}</div>
              <div style={{ fontSize: 24, fontWeight: 700, color: g.color, fontFamily: "monospace", marginTop: 4 }}>{g.val}</div>
              <div style={{ marginTop: 8, height: 4, background: "#1a1a1a", borderRadius: 2 }}>
                <div style={{ height: 4, width: `${Math.max(5, Math.min(95, g.normalized * 100))}%`, background: g.color, borderRadius: 2 }} />
              </div>
              <div style={{ fontSize: 10, color: "#444", fontFamily: "monospace", marginTop: 6 }}>{g.desc}</div>
            </div>
          </Card>
        ))}
      </div>

      <div style={{ display: "grid", gridTemplateColumns: "1fr 1fr", gap: 12 }}>
        <Card title="Position-Level Greeks">
          <table style={{ width: "100%", borderCollapse: "collapse", fontFamily: "monospace", fontSize: 11 }}>
            <thead>
              <tr style={{ color: "#444" }}>
                {["Instrument", "Pos", "Delta", "Gamma", "Theta/d", "Vega/1%"].map(h => (
                  <th key={h} style={{ padding: "5px 8px", textAlign: "right", fontSize: 9, textTransform: "uppercase", borderBottom: "1px solid #111", letterSpacing: "0.06em" }}>{h}</th>
                ))}
              </tr>
            </thead>
            <tbody>
              {greeksData.map((g, i) => (
                <tr key={i} style={{ borderBottom: "1px solid #0d0d0d" }}>
                  <td style={{ padding: "7px 8px", color: "#888", fontSize: 10 }}>{g.name.replace("NIFTY ", "").replace("BNKNIFTY ", "BNK ")}</td>
                  <td style={{ padding: "7px 8px", textAlign: "right", color: g.pos < 0 ? "#f87171" : "#4ade80" }}>{g.pos > 0 ? "+" : ""}{g.pos}</td>
                  <td style={{ padding: "7px 8px", textAlign: "right", color: "#60a5fa" }}>{(g.delta * g.pos).toFixed(1)}</td>
                  <td style={{ padding: "7px 8px", textAlign: "right", color: (g.gamma * g.pos) < 0 ? "#f87171" : "#4ade80" }}>{(g.gamma * g.pos).toFixed(4)}</td>
                  <td style={{ padding: "7px 8px", textAlign: "right", color: (g.theta * g.pos) > 0 ? "#4ade80" : "#f87171" }}>₹{Math.abs(g.theta * g.pos).toFixed(0)}</td>
                  <td style={{ padding: "7px 8px", textAlign: "right", color: "#a78bfa" }}>₹{(g.vega * g.pos).toFixed(0)}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </Card>

        <Card title="Delta vs Spot Price">
          <ResponsiveContainer width="100%" height={200}>
            <AreaChart data={deltaData}>
              <defs>
                <linearGradient id="deltaGrad" x1="0" y1="0" x2="0" y2="1">
                  <stop offset="5%" stopColor="#60a5fa" stopOpacity={0.3}/>
                  <stop offset="95%" stopColor="#60a5fa" stopOpacity={0}/>
                </linearGradient>
              </defs>
              <CartesianGrid strokeDasharray="3 3" stroke="#111" />
              <XAxis dataKey="spot" stroke="#333" tick={{ fill: "#444", fontSize: 9, fontFamily: "monospace" }} interval={4} tickFormatter={v => v.toLocaleString("en-IN")} />
              <YAxis stroke="#333" tick={{ fill: "#444", fontSize: 9, fontFamily: "monospace" }} />
              <Tooltip contentStyle={{ background: "#111", border: "1px solid #333", fontFamily: "monospace", fontSize: 11 }} />
              <ReferenceLine y={0} stroke="#333" strokeDasharray="4 4" />
              <ReferenceLine x={22150} stroke="#fbbf24" strokeDasharray="4 4" />
              <Area type="monotone" dataKey="delta" stroke="#60a5fa" strokeWidth={2} fill="url(#deltaGrad)" name="Net Delta" />
            </AreaChart>
          </ResponsiveContainer>
        </Card>
      </div>
    </div>
  );
};

// ─────────────────── BACKTEST ───────────────────
const Backtest = () => {
  const [running, setRunning] = useState(false);
  const [done, setDone] = useState(false);

  const backtestResults = Array.from({ length: 52 }, (_, i) => ({
    week: `W${i + 1}`,
    pnl: Math.round(-3000 + Math.random() * 8000),
    drawdown: -Math.round(Math.random() * 5000),
  }));

  const cumulative = backtestResults.reduce((acc, d, i) => {
    const prev = i > 0 ? acc[i - 1].cumPnl : 0;
    acc.push({ ...d, cumPnl: prev + d.pnl });
    return acc;
  }, []);

  const totalPnL = cumulative[cumulative.length - 1].cumPnl;
  const wins = backtestResults.filter(d => d.pnl > 0).length;
  const maxDD = Math.min(...backtestResults.map(d => d.drawdown));
  const sharpe = (2.34 + Math.random() * 0.5).toFixed(2);

  const run = () => {
    setRunning(true); setDone(false);
    setTimeout(() => { setRunning(false); setDone(true); }, 2200);
  };

  return (
    <div style={{ display: "grid", gap: 12 }}>
      <div style={{ display: "grid", gridTemplateColumns: "300px 1fr", gap: 12 }}>
        {/* Config */}
        <Card title="Backtest Configuration">
          <div style={{ display: "grid", gap: 12 }}>
            {[
              { label: "Strategy", val: "Iron Condor", type: "select", opts: ["Iron Condor", "Straddle", "Bull Call Spread"] },
              { label: "Instrument", val: "NIFTY", type: "select", opts: ["NIFTY", "BANKNIFTY", "FINNIFTY"] },
              { label: "Entry Day", val: "Monday", type: "select", opts: ["Monday", "Tuesday", "Wednesday", "Thursday"] },
              { label: "Exit DTE", val: "1 day to expiry", type: "select", opts: ["1 day to expiry", "2 days", "Week before"] },
              { label: "Period", val: "2022-01-01", type: "date", label2: "to", val2: "2024-12-31" },
            ].map((f, i) => (
              <div key={i}>
                <div style={{ fontSize: 10, color: "#555", fontFamily: "monospace", marginBottom: 4, textTransform: "uppercase", letterSpacing: "0.06em" }}>{f.label}</div>
                {f.type === "select" ? (
                  <select style={{ width: "100%", background: "#080808", border: "1px solid #222", color: "#f0e6d0", padding: "7px 10px", fontFamily: "monospace", fontSize: 12, borderRadius: 2 }}>
                    {f.opts.map(o => <option key={o}>{o}</option>)}
                  </select>
                ) : (
                  <div style={{ display: "flex", gap: 6, alignItems: "center" }}>
                    <input defaultValue={f.val} type="date" style={{ flex: 1, background: "#080808", border: "1px solid #222", color: "#f0e6d0", padding: "7px 10px", fontFamily: "monospace", fontSize: 11, borderRadius: 2 }} />
                    <span style={{ color: "#444", fontSize: 11 }}>to</span>
                    <input defaultValue={f.val2} type="date" style={{ flex: 1, background: "#080808", border: "1px solid #222", color: "#f0e6d0", padding: "7px 10px", fontFamily: "monospace", fontSize: 11, borderRadius: 2 }} />
                  </div>
                )}
              </div>
            ))}
            <button onClick={run} style={{ background: running ? "#1a1a1a" : "#1a3a2a", border: `1px solid ${running ? "#333" : "#4ade80"}`, color: running ? "#555" : "#4ade80", padding: "12px", borderRadius: 2, fontFamily: "monospace", fontSize: 13, cursor: "pointer", fontWeight: 600, letterSpacing: "0.06em" }}>
              {running ? "⟳ RUNNING BACKTEST..." : "▶ RUN BACKTEST"}
            </button>
          </div>
        </Card>

        {/* Results */}
        <div style={{ display: "grid", gap: 12 }}>
          {done && (
            <div style={{ display: "grid", gridTemplateColumns: "repeat(4, 1fr)", gap: 10 }}>
              {[
                { label: "Total P&L", val: `₹${totalPnL >= 0 ? "+" : ""}${totalPnL.toLocaleString("en-IN")}`, color: totalPnL >= 0 ? "#4ade80" : "#f87171" },
                { label: "Win Rate", val: `${((wins / 52) * 100).toFixed(1)}%`, color: "#60a5fa" },
                { label: "Max Drawdown", val: `₹${maxDD.toLocaleString("en-IN")}`, color: "#f87171" },
                { label: "Sharpe Ratio", val: sharpe, color: "#fbbf24" },
              ].map(m => (
                <Card key={m.label} style={{ padding: 0 }}>
                  <div style={{ padding: "12px 14px" }}>
                    <div style={{ fontSize: 9, color: "#555", textTransform: "uppercase", letterSpacing: "0.1em", fontFamily: "monospace" }}>{m.label}</div>
                    <div style={{ fontSize: 20, fontWeight: 700, color: m.color, fontFamily: "monospace", marginTop: 3 }}>{m.val}</div>
                  </div>
                </Card>
              ))}
            </div>
          )}
          {!done && !running && (
            <div style={{ display: "flex", alignItems: "center", justifyContent: "center", height: "100%", color: "#333", fontFamily: "monospace", fontSize: 13 }}>Configure and run backtest to see results</div>
          )}
          {running && (
            <div style={{ display: "flex", alignItems: "center", justifyContent: "center", height: 100, gap: 12 }}>
              <div style={{ width: 8, height: 8, background: "#4ade80", borderRadius: "50%", animation: "pulse 0.6s infinite alternate" }} />
              <span style={{ color: "#4ade80", fontFamily: "monospace", fontSize: 13 }}>Processing 156 weekly expiries...</span>
            </div>
          )}
          {done && (
            <Card title="Cumulative P&L (Weekly)">
              <ResponsiveContainer width="100%" height={220}>
                <ComposedChart data={cumulative}>
                  <CartesianGrid strokeDasharray="3 3" stroke="#111" />
                  <XAxis dataKey="week" stroke="#333" tick={{ fill: "#444", fontSize: 9, fontFamily: "monospace" }} interval={7} />
                  <YAxis stroke="#333" tick={{ fill: "#444", fontSize: 9, fontFamily: "monospace" }} tickFormatter={v => `₹${(v/1000).toFixed(0)}K`} />
                  <Tooltip contentStyle={{ background: "#111", border: "1px solid #333", fontFamily: "monospace", fontSize: 11 }} formatter={v => [`₹${v.toLocaleString("en-IN")}`, ""]} />
                  <ReferenceLine y={0} stroke="#333" strokeDasharray="4 4" />
                  <Bar dataKey="pnl" fill="#4ade8044" name="Weekly P&L" />
                  <Line type="monotone" dataKey="cumPnl" stroke="#4ade80" strokeWidth={2.5} dot={false} name="Cumulative" />
                </ComposedChart>
              </ResponsiveContainer>
            </Card>
          )}
        </div>
      </div>
    </div>
  );
};

// ─────────────────── AI SIGNALS ───────────────────
const AISignals = () => {
  const signals = [
    { time: "09:18", symbol: "NIFTY", signal: "IRON CONDOR", direction: "NEUTRAL", confidence: 82, reason: "IV Rank 38, PCR 1.12 (bullish), support at 21900, resistance at 22400. Theta positive. Low gamma risk near ATM.", entry: "Sell 22200CE + 21900PE, Buy 22400CE + 21700PE", target: "₹3,200 premium collected", stop: "Full width of spread (₹5,000)", },
    { time: "09:31", symbol: "BANKNIFTY", signal: "BULL CALL SPREAD", direction: "BULLISH", confidence: 71, reason: "Strong OI buildup at 47000 PE (support). Call writers unwinding. Trending up on momentum.", entry: "Buy 47200CE, Sell 47500CE (Feb 28 expiry)", target: "₹4,500 profit at 47500+", stop: "₹2,000 loss if BNK < 47000", },
    { time: "10:14", symbol: "NIFTY", signal: "EXIT ALERT", direction: "WARNING", confidence: 95, reason: "Delta rising rapidly on position. IV spike detected. Consider rolling up CE strike or closing straddle.", entry: "Current: Short 22150 straddle", target: "Reduce delta below ±10", stop: "Loss > ₹5,000 on position", },
  ];

  return (
    <div style={{ display: "grid", gap: 12 }}>
      <div style={{ display: "flex", gap: 8, alignItems: "center" }}>
        <Badge color="#1a2a3a" text="#60a5fa">POWERED BY CLAUDE AI</Badge>
        <Badge color="#1a1a2a" text="#a78bfa">MARKET HOURS: 09:15 - 15:30</Badge>
        <div style={{ marginLeft: "auto", display: "flex", gap: 8 }}>
          <Badge color="#1a3a1a" text="#4ade80">3 SIGNALS TODAY</Badge>
          <Badge color="#2a2a0a" text="#fbbf24">NIFTY: 22,150 ▲ 0.34%</Badge>
        </div>
      </div>

      {signals.map((s, i) => (
        <Card key={i} style={{ border: `1px solid ${s.direction === "WARNING" ? "#3a1a00" : s.direction === "BULLISH" ? "#1a3a1a" : "#1a1a3a"}` }}>
          <div style={{ display: "grid", gridTemplateColumns: "auto 1fr auto", gap: 16, alignItems: "start" }}>
            <div style={{ textAlign: "center" }}>
              <div style={{ fontSize: 10, color: "#555", fontFamily: "monospace" }}>{s.time}</div>
              <div style={{ fontSize: 18, fontWeight: 700, color: "#f0e6d0", fontFamily: "monospace", marginTop: 4 }}>{s.symbol}</div>
              <div style={{ marginTop: 6 }}>
                <Badge
                  color={s.direction === "BULLISH" ? "#1a3a1a" : s.direction === "WARNING" ? "#3a1a00" : "#1a1a3a"}
                  text={s.direction === "BULLISH" ? "#4ade80" : s.direction === "WARNING" ? "#fbbf24" : "#60a5fa"}
                >{s.direction}</Badge>
              </div>
            </div>
            <div>
              <div style={{ display: "flex", gap: 8, alignItems: "center", marginBottom: 10 }}>
                <span style={{ fontSize: 15, color: "#f0e6d0", fontFamily: "monospace", fontWeight: 700 }}>{s.signal}</span>
                <div style={{ height: 6, flex: 1, background: "#1a1a1a", borderRadius: 3, maxWidth: 150 }}>
                  <div style={{ height: 6, width: `${s.confidence}%`, background: s.confidence > 80 ? "#4ade80" : s.confidence > 60 ? "#fbbf24" : "#f87171", borderRadius: 3 }} />
                </div>
                <span style={{ fontSize: 11, color: s.confidence > 80 ? "#4ade80" : "#fbbf24", fontFamily: "monospace" }}>{s.confidence}% confidence</span>
              </div>
              <div style={{ fontSize: 12, color: "#666", fontFamily: "monospace", lineHeight: 1.7, marginBottom: 10 }}>
                <span style={{ color: "#444" }}>WHY: </span>{s.reason}
              </div>
              <div style={{ display: "grid", gridTemplateColumns: "repeat(3, 1fr)", gap: 10 }}>
                {[
                  { label: "Entry", val: s.entry, color: "#60a5fa" },
                  { label: "Target", val: s.target, color: "#4ade80" },
                  { label: "Stop Loss", val: s.stop, color: "#f87171" },
                ].map(m => (
                  <div key={m.label} style={{ background: "#080808", padding: "8px 10px", borderRadius: 2, border: "1px solid #111" }}>
                    <div style={{ fontSize: 9, color: "#444", textTransform: "uppercase", letterSpacing: "0.08em", fontFamily: "monospace" }}>{m.label}</div>
                    <div style={{ fontSize: 11, color: m.color, fontFamily: "monospace", marginTop: 3, lineHeight: 1.4 }}>{m.val}</div>
                  </div>
                ))}
              </div>
            </div>
            <div style={{ display: "flex", flexDirection: "column", gap: 6 }}>
              <button style={{ background: "#1a3a2a", border: "1px solid #4ade80", color: "#4ade80", padding: "8px 16px", borderRadius: 2, fontFamily: "monospace", fontSize: 11, cursor: "pointer", fontWeight: 600 }}>⚡ EXECUTE</button>
              <button style={{ background: "#111", border: "1px solid #222", color: "#666", padding: "8px 16px", borderRadius: 2, fontFamily: "monospace", fontSize: 11, cursor: "pointer" }}>DISMISS</button>
            </div>
          </div>
        </Card>
      ))}
    </div>
  );
};

// ─────────────────── MAIN APP ───────────────────
export default function App() {
  const [activeTab, setActiveTab] = useState("Dashboard");
  const [time, setTime] = useState(new Date());
  const [pnl] = useState(1800);

  useEffect(() => {
    const t = setInterval(() => setTime(new Date()), 1000);
    return () => clearInterval(t);
  }, []);

  const renderTab = () => {
    switch (activeTab) {
      case "Dashboard": return <Dashboard />;
      case "Option Chain": return <OptionChain />;
      case "Strategy Builder": return <StrategyBuilder />;
      case "Greeks": return <Greeks />;
      case "Volatility": return <Volatility />;
      case "Backtest": return <Backtest />;
      case "AI Signals": return <AISignals />;
      default: return <Dashboard />;
    }
  };

  return (
    <div style={{ minHeight: "100vh", background: "#060606", color: "#f0e6d0", fontFamily: "'Georgia', serif" }}>
      <style>{`
        * { box-sizing: border-box; }
        ::-webkit-scrollbar { width: 4px; height: 4px; }
        ::-webkit-scrollbar-track { background: #0a0a0a; }
        ::-webkit-scrollbar-thumb { background: #222; border-radius: 2px; }
        @keyframes pulse { from { opacity: 1; } to { opacity: 0.3; } }
        @keyframes slideIn { from { opacity: 0; transform: translateY(8px); } to { opacity: 1; transform: translateY(0); } }
        .tab-content { animation: slideIn 0.2s ease; }
      `}</style>

      {/* Top Header */}
      <div style={{ background: "#080808", borderBottom: "1px solid #151515", padding: "0 24px", display: "flex", alignItems: "center", height: 52, gap: 24, position: "sticky", top: 0, zIndex: 100 }}>
        {/* Logo */}
        <div style={{ display: "flex", alignItems: "center", gap: 10, marginRight: 8 }}>
          <div style={{ width: 28, height: 28, background: "#4ade80", borderRadius: 2, display: "flex", alignItems: "center", justifyContent: "center" }}>
            <span style={{ fontSize: 14, fontWeight: 900, color: "#060606", fontFamily: "monospace" }}>Σ</span>
          </div>
          <div>
            <div style={{ fontSize: 14, fontWeight: 700, color: "#f0e6d0", letterSpacing: "0.04em", lineHeight: 1, fontFamily: "'Courier New', monospace" }}>QUANTEDGE</div>
            <div style={{ fontSize: 8, color: "#4ade80", letterSpacing: "0.18em", lineHeight: 1, fontFamily: "monospace" }}>OPTIONS ANALYTICS</div>
          </div>
        </div>

        {/* Market Tickers */}
        <div style={{ display: "flex", gap: 20, flex: 1 }}>
          <Ticker label="NIFTY 50" value={22150.35} change={0.34} />
          <Ticker label="BANKNIFTY" value={47284.60} change={-0.18} />
          <Ticker label="FINNIFTY" value={21445.80} change={0.52} />
          <Ticker label="VIX" value={15.42} change={-3.21} />
          <Ticker label="BTC/USD" value="97,420" change={1.84} />
        </div>

        {/* Right actions */}
        <div style={{ display: "flex", alignItems: "center", gap: 16 }}>
          <div style={{ fontFamily: "monospace", fontSize: 12 }}>
            <span style={{ color: "#4ade80" }}>₹</span>
            <span style={{ color: pnl >= 0 ? "#4ade80" : "#f87171", fontWeight: 700 }}>{pnl >= 0 ? "+" : ""}₹{pnl.toLocaleString("en-IN")}</span>
            <span style={{ color: "#444", fontSize: 10, display: "block", textAlign: "right" }}>Today's P&L</span>
          </div>
          <div style={{ fontFamily: "monospace", fontSize: 11, color: "#444", borderLeft: "1px solid #1a1a1a", paddingLeft: 16 }}>
            <div style={{ color: "#666" }}>{time.toLocaleTimeString("en-IN", { hour12: false })}</div>
            <div style={{ fontSize: 9, color: "#333" }}>IST</div>
          </div>
          <div style={{ width: 28, height: 28, borderRadius: "50%", background: "#1a3a2a", display: "flex", alignItems: "center", justifyContent: "center", color: "#4ade80", fontSize: 12, fontFamily: "monospace", fontWeight: 700, border: "1px solid #2a4a3a" }}>A</div>
        </div>
      </div>

      {/* Tab Navigation */}
      <div style={{ background: "#080808", borderBottom: "1px solid #111", padding: "0 24px", display: "flex", gap: 0 }}>
        {TABS.map(tab => (
          <button key={tab} onClick={() => setActiveTab(tab)} style={{
            background: "transparent",
            border: "none",
            borderBottom: `2px solid ${activeTab === tab ? "#4ade80" : "transparent"}`,
            color: activeTab === tab ? "#4ade80" : "#555",
            padding: "12px 18px",
            fontFamily: "monospace",
            fontSize: 12,
            cursor: "pointer",
            letterSpacing: "0.06em",
            transition: "all 0.15s",
            display: "flex",
            alignItems: "center",
            gap: 6,
          }}>
            {tab === "AI Signals" && <span style={{ fontSize: 8, background: "#f87171", color: "#000", borderRadius: 8, padding: "1px 5px", fontWeight: 700 }}>3</span>}
            {tab}
          </button>
        ))}
        <div style={{ marginLeft: "auto", display: "flex", gap: 6, alignItems: "center" }}>
          <button style={{ background: "#1a3a1a", border: "1px solid #2a4a2a", color: "#4ade80", padding: "6px 14px", borderRadius: 2, fontFamily: "monospace", fontSize: 11, cursor: "pointer" }}>
            🔔 Alerts
          </button>
          <button style={{ background: "#1a1a3a", border: "1px solid #2a2a4a", color: "#60a5fa", padding: "6px 14px", borderRadius: 2, fontFamily: "monospace", fontSize: 11, cursor: "pointer" }}>
            ⚡ Zerodha
          </button>
        </div>
      </div>

      {/* Main Content */}
      <div style={{ padding: "16px 24px", maxWidth: 1600 }} className="tab-content" key={activeTab}>
        {renderTab()}
      </div>

      {/* Status Bar */}
      <div style={{ position: "fixed", bottom: 0, left: 0, right: 0, background: "#050505", borderTop: "1px solid #111", padding: "4px 24px", display: "flex", gap: 20, alignItems: "center" }}>
        {[
          { label: "NSE", status: "CONNECTED", color: "#4ade80" },
          { label: "WebSocket", status: "LIVE", color: "#4ade80" },
          { label: "Data Feed", status: "22ms latency", color: "#4ade80" },
          { label: "Broker API", status: "ZERODHA", color: "#60a5fa" },
        ].map(s => (
          <div key={s.label} style={{ display: "flex", gap: 6, alignItems: "center" }}>
            <div style={{ width: 4, height: 4, borderRadius: "50%", background: s.color }} />
            <span style={{ fontSize: 9, color: "#444", fontFamily: "monospace" }}>{s.label}:</span>
            <span style={{ fontSize: 9, color: s.color, fontFamily: "monospace" }}>{s.status}</span>
          </div>
        ))}
        <div style={{ marginLeft: "auto", fontSize: 9, color: "#2a2a2a", fontFamily: "monospace" }}>
          QuantEdge v2.1.0 · NSE · BSE · CRYPTO · GLOBAL © 2025
        </div>
      </div>
    </div>
  );
}

/* Musical Chairs — chart code. Plain D3 v7, no build step.
   Every number shown on the page is read from data/site.json, which src/06_export_site_data.py
   builds from the tables in outputs/tables/. Nothing is typed in by hand except rule-change dates. */
"use strict";

// ---- Edit this line before publishing: your GitHub repository URL ----------------------
const CONFIG = {
  repo: "https://github.com/Thanishka22/love-data-2026",
};
// ----------------------------------------------------------------------------------------

const f0 = d3.format(",.0f");
const f1 = d3.format(".1f");
const f2 = d3.format(".2f");
const pct = (v) => f1(v) + "%";
const minus = (s) => String(s).replace("-", "−");
const signedPct = (v) => (v > 0 ? "+" : "−") + f0(Math.abs(v)) + "%";
const narrow = (w) => w < 520;
const sLab = (s) => `${s - 1}-${String(s).slice(2)}`;

const state = { def: "B", rise: "total", traps: {} };
let D = null;

/* ---------------------------------------------------------------- helpers */
function el(tag, attrs = {}, ...kids) {
  const n = document.createElement(tag);
  for (const [k, v] of Object.entries(attrs)) n.setAttribute(k, v);
  for (const k of kids) n.append(k instanceof Node ? k : document.createTextNode(String(k)));
  return n;
}
const b = (t) => el("strong", {}, t);

function setFact(key, text) {
  document.querySelectorAll(`[data-fact="${key}"]`).forEach((n) => (n.textContent = text));
}

function takeaways(id, items) {
  const ul = document.getElementById(id);
  ul.replaceChildren(...items.map((parts) => el("li", {}, ...parts)));
}

function table(id, caption, headers, rows) {
  const t = el("table");
  t.append(el("caption", {}, caption));
  const thead = el("thead");
  thead.append(el("tr", {}, ...headers.map((h) => el("th", { scope: "col" }, h))));
  const tb = el("tbody");
  rows.forEach((r) => tb.append(el("tr", {}, ...r.map((c, i) => (i === 0 ? el("th", { scope: "row" }, c) : el("td", {}, c))))));
  t.append(thead, tb);
  const wrap = el("div", { class: "tblwrap" }, t);
  document.getElementById(id).append(wrap);
}

/* Re-draw a chart whenever its container width changes. */
function responsive(id, draw) {
  const node = document.getElementById(id);
  let last = 0;
  const run = () => {
    const w = Math.max(280, Math.round(node.clientWidth));
    last = w;
    draw(node, w);
  };
  new ResizeObserver(() => {
    if (Math.round(node.clientWidth) !== last) run();
  }).observe(node);
  run();
  return run;
}

function svgFor(node, w, h, label) {
  d3.select(node).selectAll("*").remove();
  return d3.select(node).append("svg")
    .attr("width", w).attr("height", h).attr("viewBox", `0 0 ${w} ${h}`)
    .attr("role", "img").attr("aria-label", label);
}

/* ---------------------------------------------------------------- tooltip */
const tipNode = () => document.getElementById("tooltip");
function showTip(evt, title, rows, note) {
  const t = tipNode();
  t.replaceChildren();
  t.append(el("div", { class: "tt-title" }, title));
  rows.forEach((r) => {
    const row = el("div", { class: "tt-row" });
    if (r.key) { const k = el("span", { class: "tt-key" }); k.style.background = `var(${r.key})`; row.append(k); }
    row.append(el("span", { class: "tt-val" }, r.value), el("span", { class: "tt-lab" }, r.label || ""));
    t.append(row);
  });
  if (note) t.append(el("div", { class: "tt-note" }, note));
  t.hidden = false;
  let x, y;
  if (evt && evt.clientX !== undefined && evt.type !== "focus") { x = evt.clientX; y = evt.clientY; }
  else { const r = evt.target.getBoundingClientRect(); x = r.left + r.width / 2; y = r.top; }
  const tw = t.offsetWidth, th = t.offsetHeight, vw = window.innerWidth;
  let left = x + 14, top = y - th - 12;
  if (left + tw > vw - 8) left = Math.max(8, x - tw - 14);
  if (top < 8) top = y + 18;
  t.style.left = left + "px"; t.style.top = top + "px";
}
function hideTip() { tipNode().hidden = true; d3.selectAll(".hit.active").classed("active", false); }
document.addEventListener("pointerdown", (e) => { if (!e.target.closest || !e.target.closest(".hit")) hideTip(); });
document.addEventListener("keydown", (e) => { if (e.key === "Escape") hideTip(); });
window.addEventListener("scroll", () => { if (!tipNode().hidden) hideTip(); }, { passive: true });

/* Attach hover / tap / keyboard behaviour to a selection of hit targets. */
function bindTip(sel, content, onActive) {
  sel.attr("tabindex", 0)
    .on("pointerenter pointermove pointerdown", function (evt, d) {
      d3.selectAll(".hit.active").classed("active", false);
      d3.select(this).classed("active", true);
      const c = content(d); showTip(evt, c.title, c.rows, c.note);
      if (onActive) onActive(d);
    })
    .on("pointerleave", function (evt) { if (evt.pointerType === "mouse") { hideTip(); if (onActive) onActive(null); } })
    .on("focus", function (evt, d) {
      d3.select(this).classed("active", true);
      const c = content(d); showTip(evt, c.title, c.rows, c.note);
      if (onActive) onActive(d);
    })
    .on("blur", () => { hideTip(); if (onActive) onActive(null); });
}

function gridY(svg, y, x0, x1, ticks, fmt) {
  const g = svg.append("g").attr("class", "grid");
  ticks.forEach((t) => {
    g.append("line").attr("x1", x0).attr("x2", x1).attr("y1", y(t)).attr("y2", y(t));
    svg.append("text").attr("class", "tick-label").attr("x", x0 - 6).attr("y", y(t)).attr("dy", "0.32em")
      .attr("text-anchor", "end").text(fmt(t));
  });
}
function axisX(svg, x, y0, ticks, fmt) {
  svg.append("line").attr("class", "axis-line").attr("x1", x.range()[0]).attr("x2", x.range()[1]).attr("y1", y0).attr("y2", y0);
  ticks.forEach((t) => svg.append("text").attr("class", "tick-label").attr("x", x(t)).attr("y", y0 + 18)
    .attr("text-anchor", "middle").text(fmt(t)));
}
const yr = (w) => (s) => (narrow(w) ? "’" + String(s).slice(2) : String(s));
function roundedTop(x, y, w, h, r) {
  if (h <= 0) return "";
  r = Math.min(r, h, w / 2);
  return `M${x},${y + h}V${y + r}Q${x},${y} ${x + r},${y}H${x + w - r}Q${x + w},${y} ${x + w},${y + r}V${y + h}Z`;
}
function roundedRight(x, y, w, h, r) {
  if (w <= 0) return "";
  r = Math.min(r, w, h / 2);
  return `M${x},${y}H${x + w - r}Q${x + w},${y} ${x + w},${y + r}V${y + h - r}Q${x + w},${y + h} ${x + w - r},${y + h}H${x}Z`;
}

/* =================================================================== PANEL 1 */
function panelReshuffle() {
  const R = D.reshuffle;
  const get = (d, def) => d[def];
  const last = R[R.length - 1], y2019 = R.find((d) => d.season === 2019);
  const oneIn = Math.round(100 / last.B.rate);
  setFact("title_one_in", `1 in ${oneIn}`);
  document.title = `Musical Chairs: 1 in ${oneIn} players changed teams. What did that mean for the Big Ten?`;

  function draw(node, w) {
    const def = state.def, other = def === "A" ? "B" : "A";
    const h = narrow(w) ? 330 : 370;
    const m = { t: narrow(w) ? 44 : 52, r: narrow(w) ? 46 : 56, b: 34, l: 40 };
    const x = d3.scaleLinear().domain([2017.5, 2026.5]).range([m.l, w - m.r]);
    const y = d3.scaleLinear().domain([0, 40]).range([h - m.b, m.t]);
    const alt = `Line chart. Share of returning Division I players on a new team, 2018 to 2026, ` +
      `${def === "B" ? "allowing a one-season gap" : "consecutive seasons only"}. ` +
      R.map((d) => `${d.season}: ${pct(get(d, def).rate)}`).join(", ") + ".";
    const svg = svgFor(node, w, h, alt);

    svg.append("rect").attr("class", "band").attr("x", x(2020.5)).attr("width", x(2021.5) - x(2020.5))
      .attr("y", m.t).attr("height", h - m.b - m.t);
    gridY(svg, y, m.l, w - m.r, [0, 10, 20, 30, 40], (t) => t + "%");
    axisX(svg, x, h - m.b, R.map((d) => d.season), yr(w));

    // rule-change markers (dates supplied as context, not from the data)
    const rules = [
      { x: 2021.5, long: ["Apr 2021: one-time", "transfer exception"], short: ["Apr 2021", "rule"] },
      { x: 2024.5, long: ["Apr 2024: unlimited", "immediate eligibility"], short: ["Apr 2024", "rule"] },
    ];
    rules.forEach((r) => {
      svg.append("line").attr("class", "note-line").attr("x1", x(r.x)).attr("x2", x(r.x)).attr("y1", m.t - 4).attr("y2", h - m.b);
      const lines = narrow(w) ? r.short : r.long;
      const t = svg.append("text").attr("class", "lbl-2").attr("x", x(r.x) - 4).attr("y", m.t - 30).attr("text-anchor", "end");
      lines.forEach((s, i) => t.append("tspan").attr("x", x(r.x) - 4).attr("dy", i ? "1.2em" : 0).text(s));
    });
    svg.append("text").attr("class", "lbl-2").attr("x", x(2021)).attr("y", h - m.b - 6).attr("text-anchor", "middle").text("COVID");

    // inactive definition as a faint reference line
    const line = (def) => d3.line().x((d) => x(d.season)).y((d) => y(get(d, def).rate));
    svg.append("path").datum(R).attr("class", "ln ghost").attr("d", line(other));
    svg.append("path").datum(R).attr("class", "ln dii").attr("d", line(def));
    svg.selectAll(".pt").data(R).join("circle")
      .attr("class", (d) => "pt " + (d.covid ? "covid" : get(d, def).partial ? "hollow dii" : "dii"))
      .attr("cx", (d) => x(d.season)).attr("cy", (d) => y(get(d, def).rate)).attr("r", 5);

    // selective direct labels: 2019 and 2026
    const lab = (d, dy, anchor = "middle", dx = 0) => svg.append("text").attr("class", "lbl-strong")
      .attr("x", x(d.season) + dx).attr("y", y(get(d, def).rate) + dy).attr("text-anchor", anchor).text(pct(get(d, def).rate));
    lab(y2019, -12);
    lab(last, 4, "start", 9);
    svg.append("text").attr("class", "lbl-2").attr("x", x(last.season) + 9).attr("y", y(get(last, def).rate) + 20)
      .attr("text-anchor", "start").text(`≈1 in ${Math.round(100 / get(last, def).rate)}`);
    svg.append("text").attr("class", "axis-title").attr("x", m.l).attr("y", m.t - 36).text(narrow(w) ? "" : "% on a new team");

    // hit columns: crosshair + tooltip per season
    const cross = svg.append("line").attr("class", "cross").attr("y1", m.t).attr("y2", h - m.b).style("display", "none");
    const bw = x(2019) - x(2018);
    bindTip(svg.selectAll(".hit").data(R).join("rect").attr("class", "hit")
      .attr("x", (d) => x(d.season) - bw / 2).attr("width", bw).attr("y", m.t).attr("height", h - m.b - m.t)
      .attr("aria-label", (d) => `${d.season}: ${pct(get(d, def).rate)} of ${f0(get(d, def).n)} returning players on a new team`),
    (d) => {
      const a = get(d, def), o = get(d, other);
      const notes = [];
      if (d.covid) notes.push("COVID season: extra year of eligibility granted.");
      if (a.partial) notes.push("Partial box-score coverage in the seasons compared (hollow marker).");
      if (d.season === 2018 && def === "B") notes.push("Underestimate: a 2017 gap year can't be checked (2016 coverage is too thin).");
      return {
        title: `${d.season - 1}-${String(d.season).slice(2)} season`,
        rows: [
          { key: "--dii", value: pct(a.rate), label: `${f0(a.moved)} of ${f0(a.n)} returning players moved` },
          { value: pct(o.rate), label: other === "B" ? "if 1-season gaps count" : "consecutive seasons only" },
        ].concat(def === "B" ? [{ value: f0(a.after_gap), label: "of the movers came back after a gap year" }] : []),
        note: notes.join(" "),
      };
    }, (d) => {
      if (d) cross.style("display", null).attr("x1", x(d.season)).attr("x2", x(d.season));
      else cross.style("display", "none");
    });
  }
  const redraw = responsive("chart-reshuffle", draw);

  function words() {
    const def = state.def;
    const L = get(last, def), E = get(y2019, def);
    let jump = { d: 0, s: null };
    const ups = [], downs = [];
    R.forEach((d, i) => { if (i) { const dd = get(d, def).rate - get(R[i - 1], def).rate; (dd > 0 ? ups : downs).push(d.season); if (dd > jump.d) jump = { d: dd, s: d.season }; } });
    takeaways("tk-reshuffle", [
      [b(`${pct(L.rate)} of returning D-I players were on a new team in 2025-26`),
        ` (${f0(L.moved)} of ${f0(L.n)}), about 1 in ${Math.round(100 / L.rate)}. In 2018-19 it was ${pct(E.rate)}.`],
      [b(`The share rose in ${ups.length} of ${R.length - 1} season-to-season steps`),
        `${downs.length ? `, dipping only in ${downs.map((s) => `${s - 1}-${String(s).slice(2)}`).join(" and ")}` : ""}. ` +
        `The biggest jump came in ${jump.s - 1}-${String(jump.s).slice(2)} (+${f1(jump.d)} points). The rule changes are marked for timing only; the chart doesn't show what caused the rise.`],
      [b("How you count matters before 2021, but not after."),
        ` Counting players who sat out a year raises 2018-19 from ${pct(y2019.A.rate)} to ${pct(y2019.B.rate)}; in 2025-26 the two counts differ by only ${f1(last.B.rate - last.A.rate)} points.`],
    ]);
  }
  words();
  table("tbl-reshuffle", "Share of returning D-I players on a new team",
    ["Season", "Gap allowed", "n returning", "Consecutive only", "n returning", "Coverage"],
    R.map((d) => [d.season, pct(d.B.rate), f0(d.B.n), pct(d.A.rate), f0(d.A.n),
      d.covid ? "COVID season" : d.B.partial ? "partial" : "complete"]));

  document.querySelectorAll("[data-def]").forEach((btn) => btn.addEventListener("click", () => {
    state.def = btn.dataset.def;
    document.querySelectorAll("[data-def]").forEach((o) => o.setAttribute("aria-pressed", String(o === btn)));
    redraw(); words();
  }));
}

/* =================================================================== PANEL 2 */
function panelRise() {
  const S = D.rise.split, E = D.rise.eras, C = D.rise.conf_2026, T = D.rise.title_2026;
  const seasons = d3.range(2006, 2027);
  const bySeason = new Map(S.map((d) => [d.season, d]));
  const confs = ["Big Ten", "SEC", "ACC", "Big East", "Big 12"];
  const eraOrder = ["2006-2019", "2021-2022", "2023-2026"];

  function legend() {
    const L = document.getElementById("legend-rise");
    if (state.rise === "total") {
      L.replaceChildren(
        el("span", { class: "key" }, el("span", { class: "key-rect b10" }), "Long-time Big Ten members"),
        el("span", { class: "key" }, el("span", { class: "key-rect new" }), "Joined 2024-25 (UCLA, USC, Oregon, Washington)"));
      document.getElementById("cap-rise").textContent =
        "NCAA tournament wins by Big Ten teams per season, 2006–2026. No tournament was played in 2020. " +
        "First Four games (from 2022) count as wins.";
    } else {
      L.replaceChildren(
        el("span", { class: "key" }, el("span", { class: "key-rect b10" }), "Big Ten"),
        el("span", { class: "key" }, el("span", { class: "key-rect soft" }), "SEC, ACC, Big East, Big 12"));
      document.getElementById("cap-rise").textContent =
        "NCAA tournament wins divided by the number of the conference's teams in the field, in three periods. " +
        "Conference = membership at the time of each game.";
    }
  }

  function drawTotal(node, w) {
    const h = narrow(w) ? 300 : 340;
    const m = { t: 30, r: 12, b: 34, l: 34 };
    const x = d3.scaleBand().domain(seasons).range([m.l, w - m.r]).paddingInner(0.25);
    const ymax = d3.max(S, (d) => d.total);
    const y = d3.scaleLinear().domain([0, Math.ceil(ymax / 5) * 5]).range([h - m.b, m.t]);
    const alt = "Stacked column chart of Big Ten NCAA tournament wins per season, 2006 to 2026. " +
      S.map((d) => `${d.season}: ${d.total}${d.newcomers ? ` (${d.newcomers} by 2024-25 newcomers)` : ""}`).join(", ") +
      ". No tournament in 2020.";
    const svg = svgFor(node, w, h, alt);
    gridY(svg, y, m.l, w - m.r, y.ticks(4), f0);
    const every = narrow(w) ? 5 : 4;
    const ticks = seasons.filter((s) => (s - 2006) % every === 0 || s === 2026);
    svg.append("line").attr("class", "axis-line").attr("x1", m.l).attr("x2", w - m.r).attr("y1", h - m.b).attr("y2", h - m.b);
    ticks.forEach((s) => svg.append("text").attr("class", "tick-label").attr("x", x(s) + x.bandwidth() / 2)
      .attr("y", h - m.b + 18).attr("text-anchor", "middle").text(yr(w)(s)));
    const bwid = Math.min(24, x.bandwidth());
    const off = (x.bandwidth() - bwid) / 2;
    S.forEach((d) => {
      const x0 = x(d.season) + off;
      const yL = y(d.longtime), hL = y(0) - yL;
      const top = d.newcomers === 0;
      svg.append("path").attr("class", "bar b10").attr("d", top ? roundedTop(x0, yL, bwid, hL, 4) : `M${x0},${yL}h${bwid}v${hL}h${-bwid}Z`);
      if (d.newcomers) {
        const yN = y(d.longtime + d.newcomers), hN = yL - yN - 2;
        svg.append("path").attr("class", "bar new").attr("d", roundedTop(x0, yN, bwid, hN, 4));
      }
    });
    svg.append("text").attr("class", "lbl-2").attr("x", x(2020) + x.bandwidth() / 2).attr("y", h - m.b - 6)
      .attr("text-anchor", "middle").text("×");
    // selective labels: 2026 total, 2023
    [2023, 2026].forEach((s) => {
      const d = bySeason.get(s);
      svg.append("text").attr("class", "lbl-strong").attr("x", x(s) + x.bandwidth() / 2).attr("y", y(d.total) - 6)
        .attr("text-anchor", "middle").text(d.total);
    });
    if (!narrow(w)) {
      svg.append("text").attr("class", "lbl-2").attr("x", x(2026) - 6).attr("y", y(bySeason.get(2026).total) - 4)
        .attr("text-anchor", "end").text(`${T.winner_short}: 2026 champion`);
    }
    bindTip(svg.selectAll(".hit").data(seasons).join("rect").attr("class", "hit")
      .attr("x", (s) => x(s)).attr("width", x.step()).attr("y", m.t).attr("height", h - m.b - m.t)
      .attr("aria-label", (s) => bySeason.has(s) ? `${s}: ${bySeason.get(s).total} Big Ten tournament wins` : `${s}: no tournament`),
    (s) => {
      const d = bySeason.get(s);
      if (!d) return { title: `${s - 1}-${String(s).slice(2)}`, rows: [], note: "No NCAA tournament (COVID)." };
      const rows = [{ key: "--bigten", value: d.longtime, label: `wins by long-time members (${d.longtime_teams} teams in field)` }];
      if (d.season >= 2025) rows.push({ key: "--newcomer", value: d.newcomers, label: `wins by 2024-25 newcomers (${d.newcomer_teams} teams)` });
      rows.push({ value: d.total, label: "total Big Ten wins" });
      const note = d.season < 2025 && d.newcomers_in_pac12
        ? `The four 2024-25 newcomers won ${d.newcomers_in_pac12} that year as Pac-12 members (not counted here).` : "";
      return { title: `${s - 1}-${String(s).slice(2)} tournament`, rows, note };
    });
  }

  function drawPerTeam(node, w) {
    const rowH = 26, head = 30, labW = narrow(w) ? 70 : 84;
    const m = { t: 6, r: narrow(w) ? 40 : 50, b: 28, l: labW };
    const h = m.t + eraOrder.length * (head + confs.length * rowH) + m.b;
    const x = d3.scaleLinear().domain([0, 2.5]).range([m.l, w - m.r]);
    const lookup = new Map(E.map((d) => [d.era + "|" + d.conf, d]));
    const alt = "Bar chart of NCAA tournament wins per tournament team, by conference and period. " +
      eraOrder.map((e) => e + ": " + confs.map((c) => `${c} ${f2(lookup.get(e + "|" + c).wpt)}`).join(", ")).join("; ") + ".";
    const svg = svgFor(node, w, h, alt);
    const yBottom = h - m.b;
    [0, 0.5, 1, 1.5, 2, 2.5].forEach((t) => {
      svg.append("line").attr("class", "grid").attr("x1", x(t)).attr("x2", x(t)).attr("y1", m.t).attr("y2", yBottom)
        .style("stroke", "var(--grid)");
      svg.append("text").attr("class", "tick-label").attr("x", x(t)).attr("y", yBottom + 18).attr("text-anchor", "middle").text(t);
    });
    const items = [];
    eraOrder.forEach((e, i) => {
      const y0 = m.t + i * (head + confs.length * rowH);
      svg.append("text").attr("class", "lbl-strong").attr("x", 0).attr("y", y0 + 20).text(e.replace("-", "–"));
      confs.forEach((c, j) => {
        const d = lookup.get(e + "|" + c);
        const yy = y0 + head + j * rowH;
        svg.append("text").attr("class", "lbl").attr("x", m.l - 8).attr("y", yy + rowH / 2).attr("dy", "0.32em")
          .attr("text-anchor", "end").text(c);
        svg.append("path").attr("class", "bar " + (c === "Big Ten" ? "b10" : "soft"))
          .attr("d", roundedRight(x(0), yy + 5, x(d.wpt) - x(0), rowH - 10, 4));
        svg.append("text").attr("class", c === "Big Ten" ? "lbl-strong" : "lbl").attr("x", x(d.wpt) + 5)
          .attr("y", yy + rowH / 2).attr("dy", "0.32em").text(f2(d.wpt));
        items.push({ ...d, yy });
      });
    });
    bindTip(svg.selectAll(".hit").data(items).join("rect").attr("class", "hit")
      .attr("x", 0).attr("width", w).attr("y", (d) => d.yy).attr("height", rowH)
      .attr("aria-label", (d) => `${d.conf}, ${d.era}: ${f2(d.wpt)} wins per tournament team`),
    (d) => ({ title: `${d.conf}, ${d.era.replace("-", "–")}`,
      rows: [{ key: d.conf === "Big Ten" ? "--bigten" : "--dii-soft", value: f2(d.wpt), label: "wins per tournament team" },
        { value: f0(d.wins), label: "tournament wins" }, { value: f0(d.teams), label: "tournament bids (team-seasons)" }] }));
  }

  const redraw = responsive("chart-rise", (n, w) => (state.rise === "total" ? drawTotal(n, w) : drawPerTeam(n, w)));
  legend();

  // takeaways
  const c26 = new Map(C.map((d) => [d.conf, d]));
  const big = c26.get("Big Ten"), s26 = bySeason.get(2026);
  const others = C.filter((d) => d.conf !== "Big Ten").sort((a, b2) => b2.wins - a.wins);
  const moreBids = C.every((d) => d.conf === "Big Ten" || d.teams < big.teams);
  const mostWins = C.every((d) => d.conf === "Big Ten" || d.wins < big.wins);
  const betterPer = C.filter((d) => d.conf !== "Big Ten" && d.wpt > big.wpt).sort((a, b2) => b2.wpt - a.wpt);
  const preAvg = d3.mean(S.filter((d) => d.season <= 2019), (d) => d.total);
  const eB = (e) => E.find((d) => d.era === e && d.conf === "Big Ten");
  takeaways("tk-rise", [
    [b(`${big.wins} NCAA tournament wins in 2026${mostWins ? ", the most of any conference" : ""}`),
      ` (${others.slice(0, 2).map((d) => `${d.conf} ${d.wins}`).join(", ")}), up from an average of ${f1(preAvg)} a year in 2006–2019. ` +
      `Long-time members won ${s26.longtime} of them; the 2024-25 newcomers won ${s26.newcomers}.`],
    [b(`The deepest conference, not the best: ${big.teams} teams in the 2026 field${moreBids ? ", more than any other" : ""}`),
      `, but ${f2(big.wpt)} wins per team, behind ${betterPer.map((d) => `${d.conf} (${f2(d.wpt)})`).join(" and ")}.` +
      ` Per team, the Big Ten went from ${f2(eB("2006-2019").wpt)} (2006–19) to ${f2(eB("2023-2026").wpt)} (2023–26).`],
    [b(`${T.winner_short} won the 2026 title, ${T.winner_pts}–${T.loser_pts} over ${T.loser_short}.`),
      D.twist.teams.some((d) => d.team === T.winner_short && d.joined_2025) ? " It was one of the four teams that joined the Big Ten in 2024-25." : ""],
  ]);
  table("tbl-rise", "Big Ten NCAA tournament wins per season (conference at game time)",
    ["Season", "Long-time members", "2024-25 newcomers", "Total", "Teams in field"],
    seasons.map((s) => { const d = bySeason.get(s); return d ? [s, d.longtime, d.newcomers, d.total, d.longtime_teams + d.newcomer_teams] : [s, "—", "—", "no tournament", "—"]; }));
  table("tbl-rise", "Wins per tournament team by period",
    ["Period", ...confs], eraOrder.map((e) => [e, ...confs.map((c) => { const d = E.find((x) => x.era === e && x.conf === c); return `${f2(d.wpt)} (${d.wins}/${d.teams})`; })]));

  document.querySelectorAll("[data-rise]").forEach((btn) => btn.addEventListener("click", () => {
    state.rise = btn.dataset.rise;
    document.querySelectorAll("[data-rise]").forEach((o) => o.setAttribute("aria-pressed", String(o === btn)));
    legend(); redraw();
  }));
}

/* =================================================================== PANEL 3 */
function panelTwist() {
  const Tw = D.twist, teams = Tw.teams;
  const mx = Tw.median_x, my = Tw.median_y;
  const zoneOf = (d) => (d.x > mx ? "Reloaded" : "Homegrown") + " & " + (d.y > my ? "rolling" : "rebuilding");
  const strength = Math.abs(Tw.r) < 0.3 ? "very weak" : Math.abs(Tw.r) < 0.5 ? "weak" : "moderate";
  setFact("twist_n", Tw.n);
  const chip = document.getElementById("chip-twist");
  chip.replaceChildren(b(`r = ${minus(f2(Tw.r))}`), ` · n = ${Tw.n} teams · p ≈ ${f2(Tw.p)}: a ${strength} pattern, not a rule. Grey lines = medians (${f1(mx)}% of points from newcomers; ${f1(my)}% wins).`);

  function draw(node, w) {
    const h = Math.max(360, Math.min(520, w * 0.85));
    const m = { t: narrow(w) ? 50 : 34, r: 18, b: 48, l: 46 };
    const x = d3.scaleLinear().domain([0, 80]).range([m.l, w - m.r]);
    const y = d3.scaleLinear().domain([0, 100]).range([h - m.b, m.t]);
    const alt = `Scatter plot of the ${Tw.n} Big Ten teams in 2025-26: share of points from first-year transfers versus win percentage. ` +
      `Correlation r = ${f2(Tw.r)}. ` + teams.map((d) => `${d.team} ${f0(d.x)}% newcomers, ${f0(d.y)}% wins`).join("; ") + ".";
    const svg = svgFor(node, w, h, alt);
    gridY(svg, y, m.l, w - m.r, [0, 25, 50, 75, 100], (t) => t + "%");
    axisX(svg, x, h - m.b, [0, 20, 40, 60, 80], (t) => t + "%");
    svg.append("text").attr("class", "axis-title").attr("x", w - m.r).attr("y", h - 6).attr("text-anchor", "end")
      .text("Share of points from newcomers →");
    svg.append("text").attr("class", "axis-title").attr("x", 0).attr("y", m.t - (narrow(w) ? 40 : 22)).text(narrow(w) ? "" : "Win % ↑");
    // median lines + zone names
    svg.append("line").attr("class", "median-line").attr("x1", x(mx)).attr("x2", x(mx)).attr("y1", m.t - 10).attr("y2", h - m.b);
    svg.append("line").attr("class", "median-line").attr("x1", m.l).attr("x2", w - m.r).attr("y1", y(my)).attr("y2", y(my));
    const cnt = d3.rollup(teams, (v) => v.length, zoneOf);
    // zone names: one line on wide screens, two lines on narrow ones (top zones sit above the plot)
    const two = narrow(w);
    const zones = [
      { z: "Homegrown & rolling", x: m.l + 2, top: true, a: "start" },
      { z: "Reloaded & rolling", x: w - m.r, top: true, a: "end" },
      { z: "Homegrown & rebuilding", x: m.l + 4, top: false, a: "start" },
      { z: "Reloaded & rebuilding", x: w - m.r, top: false, a: "end" },
    ];
    zones.forEach((z) => {
      const label = `${z.z} (${cnt.get(z.z) || 0})`;
      const lines = two ? [label.split(" & ")[0] + " &", label.split(" & ")[1]] : [label];
      const y0 = z.top ? m.t - 8 - (lines.length - 1) * 15 : h - m.b - 8 - (lines.length - 1) * 15;
      const t = svg.append("text").attr("class", "zone-lbl").attr("x", z.x).attr("y", y0).attr("text-anchor", z.a);
      lines.forEach((s, i) => t.append("tspan").attr("x", z.x).attr("dy", i ? 15 : 0).text(s));
    });

    const dots = svg.append("g");
    teams.forEach((d) => dots.append("circle").attr("class", "pt b10" + (d.maryland ? " md" : ""))
      .attr("cx", x(d.x)).attr("cy", y(d.y)).attr("r", d.maryland ? 8 : 6));

    // greedy label placement: try 8 positions, skip ones that overlap other labels, dots or the zone names
    const placed = [];
    svg.selectAll(".zone-lbl").each(function () { const bb = this.getBBox(); placed.push(bb); });
    const dotBoxes = teams.map((d) => ({ x: x(d.x) - 7, y: y(d.y) - 7, width: 14, height: 14 }));
    const hit = (a, c) => a.x < c.x + c.width && a.x + a.width > c.x && a.y < c.y + c.height && a.y + a.height > c.y;
    const order = [...teams].sort((a, c) => (c.maryland - a.maryland) || (c.y - a.y));
    order.forEach((d) => {
      const t = svg.append("text").attr("class", d.maryland ? "lbl-strong" : "lbl").text(d.team);
      const bb = t.node().getBBox();
      const cx = x(d.x), cy = y(d.y), r = d.maryland ? 11 : 9;
      const base = [[r, 4, "start"], [-r, 4, "end"], [0, -r - 3, "middle"], [0, r + 12, "middle"],
        [r - 2, -r, "start"], [-r + 2, -r, "end"], [r - 2, r + 10, "start"], [-r + 2, r + 10, "end"]];
      // farther rings get a thin leader line back to the dot
      const cands = [];
      [1, 2.2, 3.4].forEach((k) => base.forEach(([dx, dy, a]) => cands.push([dx * k, dy * k + (k > 1 && dy > 0 ? 4 : 0), a, k])));
      let ok = null;
      for (const [dx, dy, a, k] of cands) {
        const bx = a === "start" ? cx + dx : a === "end" ? cx + dx - bb.width : cx + dx - bb.width / 2;
        const box = { x: bx, y: cy + dy - bb.height + 3, width: bb.width, height: bb.height - 2 };
        if (box.x < m.l + 2 || box.x + box.width > w || box.y < m.t - 4 || box.y + box.height > h - m.b) continue;
        if (placed.some((p) => hit(box, p))) continue;
        if (dotBoxes.some((p) => hit(box, p))) continue;
        ok = { dx, dy, a, box, k }; break;
      }
      if (!ok) { t.remove(); return; }   // name stays reachable in tooltip + table
      t.attr("x", cx + ok.dx).attr("y", cy + ok.dy).attr("text-anchor", ok.a);
      if (ok.k > 1) {
        const lx = Math.max(ok.box.x, Math.min(cx, ok.box.x + ok.box.width));
        const ly = Math.max(ok.box.y, Math.min(cy, ok.box.y + ok.box.height));
        svg.insert("line", "g").attr("class", "note-line").style("opacity", 0.6)
          .attr("x1", cx).attr("y1", cy).attr("x2", lx).attr("y2", ly);
      }
      placed.push(ok.box);
      if (d.maryland && !narrow(w)) {
        svg.append("text").attr("class", "lbl-2").attr("x", cx + ok.dx).attr("y", cy + ok.dy + 15).attr("text-anchor", ok.a)
          .text(`${f1(d.x)}% newcomers · ${d.W}–${d.L}`);
      }
    });

    bindTip(svg.selectAll(".hit").data(teams).join("circle").attr("class", "hit")
      .attr("cx", (d) => x(d.x)).attr("cy", (d) => y(d.y)).attr("r", 14)
      .attr("aria-label", (d) => `${d.team}: ${f1(d.x)}% of points from newcomers, ${d.W}–${d.L}`),
    (d) => ({
      title: d.full,
      rows: [
        { key: "--bigten", value: pct(d.x), label: `of points from ${d.newcomers} newcomers (of ${d.players} players)` },
        { value: pct(d.min_share), label: "of minutes from newcomers" },
        { value: `${d.W}–${d.L}`, label: `record (${pct(d.y)})` },
        { value: d.ncaa_wins, label: "NCAA tournament wins" },
      ],
      note: zoneOf(d) + (d.joined_2025 ? " · joined the Big Ten in 2024-25" : "") +
        (Math.abs(d.x - mx) < 0.5 ? ` · within 0.5 points of the median line` : ""),
    }));
  }
  responsive("chart-twist", draw);

  const md = teams.find((d) => d.maryland);
  const champ = teams.reduce((a, c) => (c.ncaa_wins > a.ncaa_wins ? c : a));
  const top = (cond) => teams.filter(cond).length;
  const reloaded = teams.filter((d) => d.x > mx), homegrown = teams.filter((d) => d.x <= mx);
  takeaways("tk-twist", [
    [b(`Of the ${homegrown.length} teams that relied less on newcomers, ${top((d) => d.x <= mx && d.y > my)} had an above-median win %;`),
      ` of the ${reloaded.length} that relied more, ${top((d) => d.x > mx && d.y > my)} did. ` +
      `The correlation is ${strength} (r = ${minus(f2(Tw.r))}, n = ${Tw.n}, p ≈ ${f2(Tw.p)}). It describes one season and doesn't show cause.`],
    [b(`${champ.team} won the title with ${pct(champ.x)} of its points from newcomers`),
      ` and went ${champ.W}–${champ.L}, in the "${zoneOf(champ)}" zone.`],
    [b(`Maryland: ${pct(md.x)} of points from ${md.newcomers} newcomers, ${md.W}–${md.L} (${pct(md.y)})`),
      `, ${md.ncaa_wins} NCAA tournament win${md.ncaa_wins === 1 ? "" : "s"}: "${zoneOf(md)}".`],
  ]);
  table("tbl-twist", "2025-26 Big Ten teams",
    ["Team", "Points from newcomers", "Minutes from newcomers", "Newcomers", "Record", "Win %", "NCAA wins", "Zone"],
    [...teams].sort((a, c) => c.x - a.x).map((d) => [d.team, pct(d.x), pct(d.min_share), d.newcomers, `${d.W}–${d.L}`, pct(d.y), d.ncaa_wins, zoneOf(d)]));
}

/* =================================================================== PANEL 4 */
function panelCrowds() {
  const C = D.crowds, B10 = C.bigten, REST = C.rest;
  const rec = D.traps.attendance_series.filter((d) => d.season >= 2014 && d.season <= 2019);
  const recMin = d3.min(rec, (d) => d.recorded), recMax = d3.max(rec, (d) => d.recorded);
  document.getElementById("cap-crowds").textContent =
    `Median of each team's median home crowd (regular season, non-neutral games). 2020–2026: the same ${C.main_set_teams} teams every season ` +
    `(${B10.find((d) => d.season === 2026).teams} long-time Big Ten members and ${REST.find((d) => d.season === 2026).teams} others), each with at least 5 recorded home games per season. ` +
    `2014–2019 (hollow): the same ${B10[0].teams} Big Ten teams, but only ${f0(recMin)}–${f0(recMax)}% of all D-I games recorded attendance, ` +
    `so no comparable rest-of-D-I line exists. Attendance of 0 is treated as "not recorded".`;

  function draw(node, w) {
    const h = narrow(w) ? 320 : 360;
    const m = { t: 22, r: narrow(w) ? 12 : 140, b: 34, l: 48 };
    const x = d3.scaleLinear().domain([2013.5, 2026.5]).range([m.l, w - m.r]);
    const y = d3.scaleLinear().domain([0, 5000]).range([h - m.b, m.t]);
    const alt = "Line chart of median home attendance for the same teams each season. Long-time Big Ten members: " +
      B10.map((d) => `${d.season} ${f0(d.median)}`).join(", ") + ". Rest of D-I: " + REST.map((d) => `${d.season} ${f0(d.median)}`).join(", ") + ".";
    const svg = svgFor(node, w, h, alt);
    svg.append("rect").attr("class", "band").attr("x", x(2013.5)).attr("width", x(2019.5) - x(2013.5)).attr("y", m.t).attr("height", h - m.b - m.t);
    svg.append("rect").attr("class", "band").attr("x", x(2020.5)).attr("width", x(2021.5) - x(2020.5)).attr("y", m.t).attr("height", h - m.b - m.t);
    gridY(svg, y, m.l, w - m.r, [0, 1000, 2000, 3000, 4000, 5000], f0);
    const ticks = narrow(w) ? [2014, 2017, 2020, 2023, 2026] : d3.range(2014, 2027, 2);
    axisX(svg, x, h - m.b, ticks, yr(w));
    svg.append("text").attr("class", "lbl-2").attr("x", x(2016.5)).attr("y", m.t + 14).attr("text-anchor", "middle").text("partial records");
    svg.append("text").attr("class", "lbl-2").attr("x", x(2021)).attr("y", m.t + 14).attr("text-anchor", "middle").text("COVID");

    const line = d3.line().defined((d) => !d.covid && d.median != null).x((d) => x(d.season)).y((d) => y(d.median));
    svg.append("path").datum(B10.filter((d) => d.season <= 2020)).attr("class", "ln b10 partial").attr("d", line);
    svg.append("path").datum(B10.filter((d) => d.season >= 2020)).attr("class", "ln b10").attr("d", line);
    svg.append("path").datum(REST).attr("class", "ln dii").attr("d", line);
    const pts = (data, cls) => svg.append("g").selectAll("circle").data(data).join("circle")
      .attr("class", (d) => "pt " + (d.covid ? "covid" : d.partial ? `hollow ${cls}` : cls))
      .attr("cx", (d) => x(d.season)).attr("cy", (d) => y(d.median)).attr("r", 4.5);
    pts(B10, "b10"); pts(REST, "dii");

    const lastB = B10[B10.length - 1], lastR = REST[REST.length - 1];
    const endLab = (d, text1, text2, dy) => {
      const t = svg.append("text").attr("class", "lbl-strong");
      if (narrow(w)) { t.attr("x", x(d.season)).attr("y", y(d.median) + dy).attr("text-anchor", "end").text(text1); }
      else {
        t.attr("x", x(d.season) + 10).attr("y", y(d.median)).attr("dy", "0.32em").text(text1);
        svg.append("text").attr("class", "lbl-2").attr("x", x(d.season) + 10).attr("y", y(d.median) + 16).text(text2);
      }
    };
    endLab(lastB, f0(lastB.median), `Big Ten (${lastB.teams} teams)`, -12);
    endLab(lastR, f0(lastR.median), `Rest of D-I (${lastR.teams})`, -12);

    const seasons = d3.range(2014, 2027);
    const bS = new Map(B10.map((d) => [d.season, d])), rS = new Map(REST.map((d) => [d.season, d]));
    const cross = svg.append("line").attr("class", "cross").attr("y1", m.t).attr("y2", h - m.b).style("display", "none");
    const bw = x(2015) - x(2014);
    bindTip(svg.selectAll(".hit").data(seasons).join("rect").attr("class", "hit")
      .attr("x", (s) => x(s) - bw / 2).attr("width", bw).attr("y", m.t).attr("height", h - m.b - m.t)
      .attr("aria-label", (s) => `${s}: Big Ten median ${bS.get(s) ? f0(bS.get(s).median) : "n/a"}`),
    (s) => {
      const bb = bS.get(s), rr = rS.get(s), rows = [];
      if (bb) rows.push({ key: "--bigten", value: f0(bb.median), label: `Big Ten long-time (${bb.teams} teams, ${f0(bb.games)} games)` });
      if (rr) rows.push({ key: "--dii", value: f0(rr.median), label: `Rest of D-I (${rr.teams} teams, ${f0(rr.games)} games)` });
      const note = s === 2021 ? "COVID season: limited or no fans; only teams with ≥5 recorded games." :
        s < 2020 ? "Partial records: few D-I games recorded attendance; no comparable rest-of-D-I line." : "";
      return { title: `${s - 1}-${String(s).slice(2)} season`, rows, note };
    }, (s) => {
      if (s) cross.style("display", null).attr("x1", x(s)).attr("x2", x(s)); else cross.style("display", "none");
    });
  }
  responsive("chart-crowds", draw);

  function mini(id, name) {
    const Cc = C.callouts[name];
    const ser = Cc.series;
    document.getElementById("cap-" + name.toLowerCase()).textContent =
      `${name}: median home crowd per season (each point = that season's recorded home games). Line = last listed arena capacity, ${f0(Cc.capacity)}.`;
    responsive(id, (node, w) => {
      const h = 220, m = { t: 30, r: 12, b: 30, l: 46 };
      const x = d3.scaleLinear().domain([2013.5, 2026.5]).range([m.l, w - m.r]);
      const top = Math.max(Cc.capacity, d3.max(ser, (d) => d.median)) * 1.08;
      const y = d3.scaleLinear().domain([0, top]).range([h - m.b, m.t]);
      const alt = `${name} median home attendance by season: ` + ser.map((d) => `${d.season} ${d.median == null ? "not recorded" : f0(d.median)}`).join(", ") +
        `. Listed capacity ${f0(Cc.capacity)}.`;
      const svg = svgFor(node, w, h, alt);
      svg.append("text").attr("class", "lbl-strong").attr("x", 0).attr("y", 14).text(name);
      const yt = y.ticks(4).filter((t) => t <= top);
      gridY(svg, y, m.l, w - m.r, yt, d3.format("~s"));
      axisX(svg, x, h - m.b, [2014, 2018, 2022, 2026], yr(w));
      svg.append("line").attr("class", "cap-line").attr("x1", m.l).attr("x2", w - m.r).attr("y1", y(Cc.capacity)).attr("y2", y(Cc.capacity));
      svg.append("text").attr("class", "lbl-2").attr("x", m.l + 4).attr("y", y(Cc.capacity) - 5).text(`capacity ${f0(Cc.capacity)}`);
      const bySea = new Map(ser.map((d) => [d.season, d]));
      const valid = d3.range(2014, 2027).map((s) => ({ season: s, median: null, games: 0, ...(bySea.get(s) || {}), covid: s === 2021 }));
      const line = d3.line().defined((d) => d.median != null && !d.covid).x((d) => x(d.season)).y((d) => y(d.median));
      svg.append("path").datum(valid).attr("class", "ln b10").attr("d", line);
      svg.append("g").selectAll("circle").data(valid.filter((d) => d.median != null)).join("circle")
        .attr("class", (d) => "pt " + (d.covid ? "covid" : "b10" + (name === "Maryland" && d.season === 2026 ? " md" : "")))
        .attr("cx", (d) => x(d.season)).attr("cy", (d) => y(d.median)).attr("r", (d) => (name === "Maryland" && d.season === 2026 ? 6 : 4.5));
      const last = valid[valid.length - 1];
      svg.append("text").attr("class", "lbl-strong").attr("x", x(last.season)).attr("y", y(last.median) + (last.median / Cc.capacity > 0.85 ? 26 : -12))
        .attr("text-anchor", "end").text(f0(last.median));
      const bw = x(2015) - x(2014);
      bindTip(svg.selectAll(".hit").data(valid).join("rect").attr("class", "hit")
        .attr("x", (d) => x(d.season) - bw / 2).attr("width", bw).attr("y", m.t).attr("height", h - m.b - m.t)
        .attr("aria-label", (d) => `${name} ${d.season}: ${d.median == null ? "not recorded" : f0(d.median)}`),
      (d) => ({ title: `${name}, ${d.season - 1}-${String(d.season).slice(2)}`,
        rows: d.median == null ? [{ value: "—", label: "no recorded home attendance" }] :
          [{ key: "--bigten", value: f0(d.median), label: `median home crowd (${d.games} games)` },
            { value: pct(100 * d.median / Cc.capacity), label: "of last listed capacity" }],
        note: d.covid ? "COVID season: limited or no fans." : "" }));
    });
  }
  mini("chart-iowa", "Iowa");
  mini("chart-maryland", "Maryland");

  const b20 = B10.find((d) => d.season === 2020), b26 = B10.find((d) => d.season === 2026);
  const r20 = REST.find((d) => d.season === 2020), r26 = REST.find((d) => d.season === 2026);
  const io = C.callouts.Iowa, mdc = C.callouts.Maryland;
  const ioFull = io.series.filter((d) => d.median != null && d.median / io.capacity > 0.99).map((d) => d.season);
  const io14 = io.series[0], io26 = io.series[io.series.length - 1];
  const md14 = mdc.series[0], md26 = mdc.series[mdc.series.length - 1];
  const mdPeak = mdc.series.reduce((a, c) => (c.median > a.median ? c : a));
  takeaways("tk-crowds", [
    [b(`Long-time Big Ten members: ${f0(b20.median)} → ${f0(b26.median)} (${signedPct(100 * (b26.median / b20.median - 1))}) from 2019-20 to 2025-26.`),
      ` The rest of D-I went from ${f0(r20.median)} to ${f0(r26.median)} (${signedPct(100 * (r26.median / r20.median - 1))}), for the same ${C.main_set_teams} teams.`],
    [b(`Iowa's typical home crowd was ${f0(io26.median)} in ${ioFull.map(sLab).join(", ")}: ${pct(100 * io26.median / io.capacity)} of its listed capacity`),
      `, up from ${f0(io14.median)} in 2013-14.`],
    [b(`Maryland: ${f0(md14.median)} (2013-14) → ${f0(md26.median)} (2025-26)`),
      `, peaking at ${f0(mdPeak.median)} in ${mdPeak.season - 1}-${String(mdPeak.season).slice(2)}; that's ${pct(100 * md26.median / mdc.capacity)} of a ${f0(mdc.capacity)}-seat arena, so there's room to grow.`],
  ]);
  const seasons = d3.range(2014, 2027);
  table("tbl-crowds", "Median home attendance, same teams each season",
    ["Season", "Big Ten long-time", "Teams", "Rest of D-I", "Teams", "Iowa", "Maryland"],
    seasons.map((s) => {
      const bb = B10.find((d) => d.season === s), rr = REST.find((d) => d.season === s);
      const i = io.series.find((d) => d.season === s), mm = mdc.series.find((d) => d.season === s);
      return [s + (s < 2020 ? " (partial)" : s === 2021 ? " (COVID)" : ""), bb ? f0(bb.median) : "—", bb ? bb.teams : "—",
        rr ? f0(rr.median) : "—", rr ? rr.teams : "—", i && i.median != null ? f0(i.median) : "—", mm && mm.median != null ? f0(mm.median) : "—"];
    }));
}

/* =================================================================== PANEL 5 */
function panelTraps() {
  const T = D.traps;
  const A = T.attendance_drop, Cf = T.conference_today, So = T.sit_out, Cv = T.coverage, Ty = T.typo;
  const g = (o, k) => o[k];
  const cov = T.coverage_series;
  const zeroComplete = cov.filter((d) => d.complete_teams === 0).map((d) => d.season);
  const firstShown = D.reshuffle[0].season;
  setFact("typo_value", f0(g(Ty, "largest recorded crowd 2006-2026").naive));

  const traps = [
    {
      id: "attendance", title: "1 · The fake 2020 attendance crash",
      naive: { big: signedPct(g(A, "pct change 2019->2020").naive), label: "change in median home crowd, 2019 → 2020",
        text: `Median of every game with a recorded crowd: ${f0(g(A, "median home attendance 2019").naive)} in 2018-19, ${f0(g(A, "median home attendance 2020").naive)} in 2019-20.` },
      careful: { big: signedPct(g(A, "pct change 2019->2020").careful), label: `same ${f0(g(A, "teams in comparison").careful)} teams, 2019 → 2020`,
        text: `${f0(g(A, "median home attendance 2019").careful)} → ${f0(g(A, "median home attendance 2020").careful)}. The share of home games with a recorded crowd jumped from ${f0(g(A, "pct of home games with attendance 2019").naive)}% to ${f0(g(A, "pct of home games with attendance 2020").naive)}%: small schools entered the data, pulling the median down.` },
      mini: "attendance",
    },
    {
      id: "conf", title: "2 · Today's conferences ≠ then",
      naive: { big: f0(g(Cf, "Big Ten NCAA tournament wins 2006-2024").naive), label: "Big Ten NCAA tournament wins, 2006–2024",
        text: "Using today's 18 members for every season credits the Big Ten with UCLA's, USC's, Oregon's and Washington's Pac-12 wins, and Maryland's and Rutgers' wins from before they joined." },
      careful: { big: f0(g(Cf, "Big Ten NCAA tournament wins 2006-2024").careful), label: "same wins, using each team's conference at game time",
        text: `The teams file lists only 2025-26 conferences. In 2014 alone the naive count is ${f0(g(Cf, "Big Ten NCAA tournament wins 2014").naive)} wins; the real Big Ten won ${f0(g(Cf, "Big Ten NCAA tournament wins 2014").careful)}.` },
    },
    {
      id: "sitout", title: "3 · Transfers hidden by the sit-out rule",
      naive: { big: pct(g(So, "transfer rate 2019 (%)").naive), label: "of returning players on a new team in 2018-19, counting only consecutive seasons",
        text: `This makes the rise to 2025-26 look like ×${f0(g(So, "ratio 2026/2019").naive)}. Before 2021 most transfers had to sit out a year, so they vanish from a season-to-season match.` },
      careful: { big: pct(g(So, "transfer rate 2019 (%)").careful), label: "same season, allowing a one-season gap",
        text: `The rise to 2025-26 (${pct(g(So, "transfer rate 2026 (%)").careful)}) is about ×${f0(g(So, "ratio 2026/2019").careful)}: still large, but far less than ×${f0(g(So, "ratio 2026/2019").naive)}.` },
    },
    {
      id: "coverage", title: "4 · Seasons with too few box scores",
      naive: { big: pct(g(Cv, "transfer rate 2015 (%)").naive), label: "a 2014-15 transfer rate from the raw files",
        text: `It looks like a real number (${f0(g(Cv, "returning players 2015").naive)} returning players). But player box scores exist for only a fraction of games before 2017, so which players we see depends on which games ESPN recorded.` },
      careful: { big: "Not reported", label: `before ${firstShown - 1}-${String(firstShown).slice(2)}`,
        text: `Only ${f0(g(Cv, "returning players 2015").careful)} of those players are on teams with complete box scores, and ${zeroComplete[0]}–${zeroComplete[zeroComplete.length - 1]} had none. The transfer chart starts in ${firstShown}.` },
      mini: "coverage",
    },
    {
      id: "typo", title: `5 · The ${f0(g(Ty, "largest recorded crowd 2006-2026").naive)}-fan typo`,
      naive: { big: f0(g(Ty, "largest recorded crowd 2006-2026").naive), label: "largest crowd in the data (Michigan State vs Michigan, 2019)",
        text: `It makes Michigan State's 2018-19 average home crowd ${f0(g(Ty, "Michigan State 2019 mean home attendance").naive)} and lifts the whole Big Ten's average to ${f0(g(Ty, "Big Ten 2019 mean home attendance").naive)}.` },
      careful: { big: f0(g(Ty, "largest recorded crowd 2006-2026").careful), label: "largest believable crowd, after removing the typo",
        text: `That is far more than the arena holds. Without the typo, Michigan State's average is ${f0(g(Ty, "Michigan State 2019 mean home attendance").careful)} and the Big Ten's ${f0(g(Ty, "Big Ten 2019 mean home attendance").careful)}. Medians barely move, which is one reason we use them.` },
    },
  ];

  const wrap = document.getElementById("traps");
  traps.forEach((t) => {
    state.traps[t.id] = "careful";
    const card = el("article", { class: "trap", "data-state": "careful", "aria-labelledby": "trap-" + t.id });
    const h = el("h3", { id: "trap-" + t.id }, t.title);
    const bN = el("button", { type: "button", "aria-pressed": "false" }, "Naive");
    const bC = el("button", { type: "button", "aria-pressed": "true" }, "Careful");
    const seg = el("div", { class: "seg", role: "group", "aria-label": "Naive or careful" }, bN, bC);
    const big = el("p", { class: "big", "aria-live": "polite" });
    const lab = el("p", { class: "big-label" });
    const ex = el("p", { class: "explain" });
    const mini = el("div", { class: "mini chart", id: "mini-" + t.id });
    card.append(h, seg, big, lab, ex);
    if (t.mini) card.append(mini);
    wrap.append(card);
    let redraw = null;
    const set = (s) => {
      state.traps[t.id] = s;
      card.dataset.state = s;
      bN.setAttribute("aria-pressed", String(s === "naive"));
      bC.setAttribute("aria-pressed", String(s === "careful"));
      big.textContent = t[s].big; lab.textContent = t[s].label; ex.textContent = t[s].text;
      if (redraw) redraw();
    };
    bN.addEventListener("click", () => set("naive"));
    bC.addEventListener("click", () => set("careful"));
    set("careful");
    if (t.mini === "attendance") redraw = responsive(mini.id, (n, w) => miniAttendance(n, w, state.traps[t.id]));
    if (t.mini === "coverage") redraw = responsive(mini.id, (n, w) => miniCoverage(n, w, state.traps[t.id]));
  });

  function miniAttendance(node, w, s) {
    const S = T.attendance_series, h = 170, m = { t: 14, r: 10, b: 26, l: 44 };
    const x = d3.scaleLinear().domain([2013.5, 2026.5]).range([m.l, w - m.r]);
    const y = d3.scaleLinear().domain([0, 4000]).range([h - m.b, m.t]);
    const key = s === "naive" ? "naive" : "careful";
    const alt = `${s === "naive" ? "All recorded games" : "Same teams"} median home attendance by season: ` +
      S.map((d) => `${d.season} ${d[key] == null ? "n/a" : f0(d[key])}`).join(", ") + ".";
    const svg = svgFor(node, w, h, alt);
    gridY(svg, y, m.l, w - m.r, [0, 2000, 4000], f0);
    axisX(svg, x, h - m.b, [2014, 2017, 2020, 2023, 2026], yr(w));
    const line = d3.line().defined((d) => d[key] != null && d.season !== 2021).x((d) => x(d.season)).y((d) => y(d[key]));
    const other = key === "naive" ? "careful" : "naive";
    svg.append("path").datum(S).attr("class", "ln ghost").attr("d", d3.line().defined((d) => d[other] != null && d.season !== 2021).x((d) => x(d.season)).y((d) => y(d[other])));
    svg.append("path").datum(S).attr("class", "ln dii").attr("d", line);
    svg.append("g").selectAll("circle").data(S.filter((d) => d[key] != null && (d.season === 2019 || d.season === 2020))).join("circle")
      .attr("class", "pt dii").attr("cx", (d) => x(d.season)).attr("cy", (d) => y(d[key])).attr("r", 4.5);
    const bw = x(2015) - x(2014);
    bindTip(svg.selectAll(".hit").data(S).join("rect").attr("class", "hit").attr("x", (d) => x(d.season) - bw / 2).attr("width", bw)
      .attr("y", m.t).attr("height", h - m.b - m.t).attr("aria-label", (d) => `${d.season}`),
    (d) => ({ title: `${d.season - 1}-${String(d.season).slice(2)}`,
      rows: [{ key: "--dii", value: d.naive == null ? "—" : f0(d.naive), label: "median, all recorded games" },
        { value: d.careful == null ? "—" : f0(d.careful), label: `median, same ${f0(g(A, "teams in comparison").careful)} teams` },
        { value: f0(d.recorded) + "%", label: "of home games with a recorded crowd" }] }));
  }

  function miniCoverage(node, w, s) {
    const h = 170, m = { t: 14, r: 10, b: 26, l: 40 };
    const x = d3.scaleBand().domain(cov.map((d) => d.season)).range([m.l, w - m.r]).paddingInner(0.2);
    const y = d3.scaleLinear().domain([0, 100]).range([h - m.b, m.t]);
    const alt = "Bar chart: share of games with player box scores, 2010 to 2026. " + cov.map((d) => `${d.season} ${f0(d.box_pct)}%`).join(", ") + ".";
    const svg = svgFor(node, w, h, alt);
    gridY(svg, y, m.l, w - m.r, [0, 50, 100], (t) => t + "%");
    svg.append("line").attr("class", "axis-line").attr("x1", m.l).attr("x2", w - m.r).attr("y1", h - m.b).attr("y2", h - m.b);
    [2010, 2014, 2018, 2022, 2026].forEach((t) => svg.append("text").attr("class", "tick-label").attr("x", x(t) + x.bandwidth() / 2)
      .attr("y", h - m.b + 18).attr("text-anchor", "middle").text(yr(w)(t)));
    const bwid = Math.min(24, x.bandwidth());
    cov.forEach((d) => {
      const used = d.season >= firstShown - 1;
      svg.append("path").attr("class", "bar " + (s === "careful" && !used ? "bad" : "dii"))
        .attr("d", roundedTop(x(d.season) + (x.bandwidth() - bwid) / 2, y(d.box_pct), bwid, y(0) - y(d.box_pct), 3));
    });
    if (s === "careful") {
      const xx = x(firstShown - 1) - x.step() * 0.1;
      svg.append("line").attr("class", "note-line").attr("x1", xx).attr("x2", xx).attr("y1", m.t).attr("y2", h - m.b);
      svg.append("text").attr("class", "lbl-2").attr("x", xx - 4).attr("y", m.t + 10).attr("text-anchor", "end").text("too thin");
    }
    bindTip(svg.selectAll(".hit").data(cov).join("rect").attr("class", "hit").attr("x", (d) => x(d.season)).attr("width", x.step())
      .attr("y", m.t).attr("height", h - m.b - m.t).attr("aria-label", (d) => `${d.season}: ${f0(d.box_pct)}% of games`),
    (d) => ({ title: `${d.season - 1}-${String(d.season).slice(2)}`,
      rows: [{ key: "--dii", value: f0(d.box_pct) + "%", label: "of games with player box scores" },
        { value: f0(d.returning_all), label: "returning players seen (raw)" },
        { value: f0(d.returning_cov), label: "on teams with complete box scores" }] }));
  }
}

/* =================================================================== boot */
function footer() {
  document.querySelectorAll('[data-link="repo"]').forEach((a) => (a.href = CONFIG.repo));
  document.querySelectorAll('[data-link="decisions"]').forEach((a) => (a.href = CONFIG.repo + "/blob/main/docs/decisions_log.md"));
  setFact("foot_games", f0(D.meta.total_games));
}

fetch("data/site.json")
  .then((r) => { if (!r.ok) throw new Error(r.status); return r.json(); })
  .then((data) => {
    D = data;
    footer();
    panelReshuffle();
    panelRise();
    panelTwist();
    panelCrowds();
    panelTraps();
  })
  .catch((err) => {
    console.error(err);
    document.getElementById("main").prepend(el("p", { class: "noscript" },
      "The chart data could not be loaded. If you opened index.html directly from your disk, run `python3 -m http.server` inside the docs folder and open http://localhost:8000 instead."));
  });

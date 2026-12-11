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

const state = { def: "B", rise: "total", traps: {}, hero: 2026 };
let setRiseView = () => {};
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

/* Re-draw a chart whenever its container width changes. Charts inside hidden tabs have width 0:
   they are skipped and drawn as soon as their tab becomes visible (ResizeObserver + redrawVisible). */
const RUNNERS = [];
function responsive(id, draw) {
  const node = document.getElementById(id);
  let last = 0;
  const run = (force) => {
    const cw = Math.round(node.clientWidth);
    if (!cw) return;                       // hidden: draw later
    if (!force && cw === last) return;
    last = cw;
    draw(node, Math.max(260, cw));
  };
  new ResizeObserver(() => run(false)).observe(node);
  run(true);
  RUNNERS.push({ node, run });
  return () => run(true);
}
function redrawVisible() { RUNNERS.forEach((r) => r.run(false)); }
/* replay the entrance animation for every chart inside a container */
function animateCharts(container) {
  RUNNERS.filter((r) => container.contains(r.node)).forEach((r) => {
    r.node.dataset.animate = "1"; r.run(true);
    // the draw-on animation needs a normalised length; only solid lines get it (dashes would be rescaled)
    d3.select(r.node).selectAll("path.ln:not(.dashed):not(.ghost)").attr("pathLength", 1);
  });
}

function svgFor(node, w, h, label) {
  d3.select(node).selectAll("*").remove();
  const svg = d3.select(node).append("svg")
    .attr("width", w).attr("height", h).attr("viewBox", `0 0 ${w} ${h}`)
    .attr("role", "img").attr("aria-label", label);
  if (node.dataset.animate) { svg.classed("enter", true); delete node.dataset.animate; }
  return svg;
}
/* diagonal hatch = COVID season (a different channel from "hollow/dashed = partial coverage") */
function covidBand(svg, x0, x1, yTop, yBot, id, labelY) {
  const pid = "hatch-" + id;
  svg.append("defs").append("pattern").attr("id", pid).attr("width", 6).attr("height", 6)
    .attr("patternUnits", "userSpaceOnUse").attr("patternTransform", "rotate(45)")
    .append("rect").attr("width", 2).attr("height", 6).style("fill", "var(--covid)");
  svg.append("rect").attr("x", x0).attr("width", x1 - x0).attr("y", yTop).attr("height", yBot - yTop)
    .attr("fill", `url(#${pid})`).style("opacity", 0.9);
  const cx = (x0 + x1) / 2, cy = labelY == null ? yBot - 8 : labelY;
  svg.append("text").attr("class", "hatch-lbl").attr("transform", `translate(${cx + 4},${cy}) rotate(-90)`).text("COVID");
}
/* a line drawn segment by segment: dashed wherever either end is "partial"; skip() breaks the line */
function segLine(svg, data, x, y, cls, isPartial, skip = () => false) {
  for (let i = 1; i < data.length; i++) {
    const a = data[i - 1], c = data[i];
    if (skip(a) || skip(c)) continue;
    svg.append("path").attr("class", `ln ${cls}` + (isPartial(a) || isPartial(c) ? " dashed" : ""))
      .attr("data-s", c.season).attr("d", `M${x(a)},${y(a)}L${x(c)},${y(c)}`);
  }
}
/* charts inside a sticky scrollytelling frame take the frame's height */
const fitH = (node, fallback) => (node.classList.contains("fit") && node.clientHeight > 200 ? node.clientHeight : fallback);

/* ---------------------------------------------------------------- scrollytelling */
const STORY = {};
function stepify(node, focus, step) {
  const svg = d3.select(node).select("svg");
  if (svg.empty()) return;
  svg.selectAll("[data-s]").classed("dimmed", function () { return focus ? !focus(this.dataset.s) : false; });
  svg.selectAll("[data-show]").classed("hidden-step", function () { return !this.dataset.show.split(" ").includes(String(step)); });
}
function applyStep(ch) {
  const S = STORY[ch];
  if (!S) return;
  if (S.onStep) S.onStep(S.i);
  stepify(document.getElementById(S.nodeId), S.steps[S.i].focus, S.i);
}
const stacked = () => matchMedia("(max-width: 767px)").matches;
function setupScrolly(ch, nodeId, steps, onStep, rest = steps.length - 1) {
  STORY[ch] = { i: stacked() ? rest : 0, nodeId, steps, onStep, rest };
  const box = document.getElementById("steps-" + ch);
  box.replaceChildren(...steps.map((st, i) => el("div", { class: "step" + (i === STORY[ch].i ? " active" : ""), "data-i": i },
    el("div", { class: "step-card" }, ...(st.num ? [el("span", { class: "num" }, st.num)] : []), el("p", {}, ...st.parts)))));
  const io = new IntersectionObserver((entries) => entries.forEach((e) => {
    if (!e.isIntersecting || stacked()) return;
    const i = +e.target.dataset.i;
    if (STORY[ch].i === i) return;
    STORY[ch].i = i;
    box.querySelectorAll(".step").forEach((n) => n.classList.toggle("active", +n.dataset.i === i));
    applyStep(ch);
  }), { rootMargin: "-48% 0px -48% 0px" });
  box.querySelectorAll(".step").forEach((n) => io.observe(n));
  applyStep(ch);
}
/* crossing the 768px line: stacked layout shows each chart's complete state */
matchMedia("(max-width: 767px)").addEventListener("change", (e) => {
  Object.entries(STORY).forEach(([ch, S]) => {
    S.i = e.matches ? S.rest : 0;
    document.querySelectorAll(`#steps-${ch} .step`).forEach((n) => n.classList.toggle("active", +n.dataset.i === S.i));
    applyStep(ch);
  });
});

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
function hideTip() {
  tipNode().hidden = true;
  d3.selectAll(".hit.active").classed("active", false);
  d3.selectAll("svg.has-pop").classed("has-pop", false).selectAll(".pop").classed("pop", false);
}
document.addEventListener("pointerdown", (e) => { if (!e.target.closest || !e.target.closest(".hit")) hideTip(); });
document.addEventListener("keydown", (e) => { if (e.key === "Escape") hideTip(); });
window.addEventListener("scroll", () => { if (!tipNode().hidden) hideTip(); }, { passive: true });

/* Attach hover / tap / keyboard behaviour to a selection of hit targets. */
const keyOf = (d) => (d == null ? null : typeof d !== "object" ? String(d) : d.era ? d.era + "|" + d.conf : d.team ? d.team : String(d.season));
function pop(svgEl, k) {
  const svg = d3.select(svgEl);
  svg.classed("has-pop", k != null);
  svg.selectAll("[data-k]").classed("pop", function () { return k != null && this.dataset.k === k; });
}
function bindTip(sel, content, onActive) {
  sel.attr("tabindex", 0)
    .on("pointerenter pointermove pointerdown", function (evt, d) {
      d3.selectAll(".hit.active").classed("active", false);
      d3.select(this).classed("active", true);
      const c = content(d); showTip(evt, c.title, c.rows, c.note);
      pop(this.ownerSVGElement, keyOf(d));
      if (onActive) onActive(d);
    })
    .on("pointerleave", function (evt) { if (evt.pointerType === "mouse") { hideTip(); pop(this.ownerSVGElement, null); if (onActive) onActive(null); } })
    .on("focus", function (evt, d) {
      d3.select(this).classed("active", true);
      const c = content(d); showTip(evt, c.title, c.rows, c.note);
      pop(this.ownerSVGElement, keyOf(d));
      if (onActive) onActive(d);
    })
    .on("blur", function () { hideTip(); pop(this.ownerSVGElement, null); if (onActive) onActive(null); });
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
  BASE_TITLE = `Musical Chairs: 1 in ${oneIn} players changed teams. What did that mean for the Big Ten?`;
  document.title = (current === "overview" ? "" : NAMES[current] + " · ") + BASE_TITLE;

  function draw(node, w) {
    const def = state.def, other = def === "A" ? "B" : "A";
    const h = fitH(node, narrow(w) ? 330 : 370);
    const m = { t: narrow(w) ? 44 : 52, r: narrow(w) ? 46 : 56, b: 34, l: 40 };
    const x = d3.scaleLinear().domain([2017.5, 2026.5]).range([m.l, w - m.r]);
    const y = d3.scaleLinear().domain([0, 40]).range([h - m.b, m.t]);
    const alt = `Line chart. Share of returning Division I players on a new team, 2018 to 2026, ` +
      `${def === "B" ? "allowing a one-season gap" : "consecutive seasons only"}. ` +
      R.map((d) => `${d.season}: ${pct(get(d, def).rate)}`).join(", ") + ".";
    const svg = svgFor(node, w, h, alt);

    gridY(svg, y, m.l, w - m.r, [0, 10, 20, 30, 40], (t) => t + "%");
    covidBand(svg, x(2020.5), x(2021.5), m.t, h - m.b, node.id);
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
    // inactive definition as a faint reference line
    const line = (def) => d3.line().x((d) => x(d.season)).y((d) => y(get(d, def).rate));
    svg.append("path").datum(R).attr("class", "ln ghost").attr("d", line(other));
    segLine(svg, R, (d) => x(d.season), (d) => y(get(d, def).rate), "dii", (d) => get(d, def).partial);
    svg.selectAll(".pt").data(R).join("circle")
      .attr("class", (d) => "pt " + (get(d, def).partial ? "hollow dii" : "dii")).attr("data-k", (d) => d.season).attr("data-s", (d) => d.season)
      .attr("cx", (d) => x(d.season)).attr("cy", (d) => y(get(d, def).rate)).attr("r", 5.5);

    // selective direct labels: 2019 and 2026
    const lab = (d, dy, anchor = "middle", dx = 0) => svg.append("text").attr("class", "lbl-strong")
      .attr("x", x(d.season) + dx).attr("y", y(get(d, def).rate) + dy).attr("text-anchor", anchor).text(pct(get(d, def).rate));
    lab(y2019, -12).attr("data-show", "0 1 4");
    lab(last, 4, "start", 9).attr("data-show", "4");
    svg.append("text").attr("class", "lbl-2").attr("x", x(last.season) + 9).attr("y", y(get(last, def).rate) + 20).attr("data-show", "4")
      .attr("text-anchor", "start").text(`≈1 in ${Math.round(100 / get(last, def).rate)}`);
    // step 1: point at the stricter count
    svg.append("text").attr("class", "ann").attr("data-show", "1").attr("x", x(2020.5) - 8).attr("y", y(get(y2019, other).rate) + 18).attr("text-anchor", "end")
      .text(`${other === "A" ? "next season only" : "gap year allowed"}: ${pct(get(y2019, other).rate)}`);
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
  const redraw = responsive("chart-reshuffle", (n, w) => { draw(n, w); applyStep("reshuffle"); });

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
    const h = fitH(node, narrow(w) ? 300 : 340);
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
      svg.append("path").attr("class", "bar b10").attr("data-k", d.season).attr("data-s", d.season).attr("d", top ? roundedTop(x0, yL, bwid, hL, 4) : `M${x0},${yL}h${bwid}v${hL}h${-bwid}Z`);
      if (d.newcomers) {
        const yN = y(d.longtime + d.newcomers), hN = yL - yN - 2;
        svg.append("path").attr("class", "bar new").attr("data-k", d.season).attr("data-s", d.season).attr("d", roundedTop(x0, yN, bwid, hN, 4));
      }
    });
    svg.append("text").attr("class", "lbl-2").attr("x", x(2020) + x.bandwidth() / 2).attr("y", h - m.b - 6)
      .attr("text-anchor", "middle").text("×");
    // selective labels: 2026 total, 2023
    [[2023, "1 3"], [2026, "2 3"]].forEach(([s, show]) => {
      const d = bySeason.get(s);
      svg.append("text").attr("class", "lbl-strong").attr("data-show", show).attr("x", x(s) + x.bandwidth() / 2).attr("y", y(d.total) - 6)
        .attr("text-anchor", "middle").text(d.total);
    });
    svg.append("text").attr("class", "ann").attr("data-show", "3").attr("x", x(2026) - 8).attr("y", y(bySeason.get(2026).total) + 4)
      .attr("text-anchor", "end").text(`${T.winner_short}: 2026 champion`);
    // step 0: the 2006-2019 average
    const avg = d3.mean(S.filter((d) => d.season <= 2019), (d) => d.total);
    svg.append("line").attr("class", "avg-line").attr("data-show", "0").attr("x1", x(2006)).attr("x2", x(2019) + x.bandwidth())
      .attr("y1", y(avg)).attr("y2", y(avg));
    const early = d3.max(S.filter((d) => d.season <= 2019), (d) => d.total);
    svg.append("text").attr("class", "ann").attr("data-show", "0").attr("x", x(2006)).attr("y", y(early) - 12).text(`Dashed line: 2006–19 average, ${f1(avg)} a year`);
    bindTip(svg.selectAll(".hit").data(seasons).join("rect").attr("class", "hit")
      .attr("x", (s) => x(s)).attr("width", x.step()).attr("y", m.t).attr("height", h - m.b - m.t)
      .attr("aria-label", (s) => bySeason.has(s) ? `${s}: ${bySeason.get(s).total} Big Ten tournament wins` : `${s}: no tournament`),
    (s) => {
      const d = bySeason.get(s);
      if (!d) return { title: `${s - 1}-${String(s).slice(2)}`, rows: [], note: "No NCAA tournament (COVID)." };
      const rows = [{ key: "--orange", value: d.longtime, label: `wins by long-time members (${d.longtime_teams} teams in field)` }];
      if (d.season >= 2025) rows.push({ key: "--newcomer", value: d.newcomers, label: `wins by 2024-25 newcomers (${d.newcomer_teams} teams)` });
      rows.push({ value: d.total, label: "total Big Ten wins" });
      const note = d.season < 2025 && d.newcomers_in_pac12
        ? `The four 2024-25 newcomers won ${d.newcomers_in_pac12} that year as Pac-12 members (not counted here).` : "";
      return { title: `${s - 1}-${String(s).slice(2)} tournament`, rows, note };
    });
  }

  function drawPerTeam(node, w) {
    const head = 30, labW = narrow(w) ? 70 : 84;
    const m = { t: 6, r: narrow(w) ? 40 : 50, b: 28, l: labW };
    const avail = fitH(node, 0);
    const rowH = avail ? Math.max(16, Math.min(26, (avail - m.t - m.b - eraOrder.length * head) / (eraOrder.length * confs.length))) : 26;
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
        svg.append("path").attr("class", "bar " + (c === "Big Ten" ? "b10" : "soft")).attr("data-k", e + "|" + c)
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
      rows: [{ key: d.conf === "Big Ten" ? "--orange" : "--dii-soft", value: f2(d.wpt), label: "wins per tournament team" },
        { value: f0(d.wins), label: "tournament wins" }, { value: f0(d.teams), label: "tournament bids (team-seasons)" }] }));
  }

  const redraw = responsive("chart-rise", (n, w) => { (state.rise === "total" ? drawTotal(n, w) : drawPerTeam(n, w)); applyStep("bigten"); });
  legend();
  setRiseView = (v) => {
    if (state.rise === v) return;
    state.rise = v;
    document.querySelectorAll("[data-rise]").forEach((o) => o.setAttribute("aria-pressed", String(o.dataset.rise === v)));
    legend(); redraw();
  };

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
    const h = fitH(node, Math.max(360, Math.min(520, w * 0.85)));
    const m = { t: narrow(w) ? 50 : 34, r: 18, b: 48, l: 46 };
    const x = d3.scaleLinear().domain([0, 80]).range([m.l, w - m.r]);
    const lo = narrow(w) ? 10 : 20; // phones start lower: the two-line zone names at the bottom need the room
    const y = d3.scaleLinear().domain([lo, 100]).range([h - m.b, m.t]);
    const alt = `Scatter plot of the ${Tw.n} Big Ten teams in 2025-26: share of points from first-year transfers versus win percentage. ` +
      `Correlation r = ${f2(Tw.r)}. ` + teams.map((d) => `${d.team} ${f0(d.x)}% newcomers, ${f0(d.y)}% wins`).join("; ") + ".";
    const svg = svgFor(node, w, h, alt);
    gridY(svg, y, m.l, w - m.r, lo === 20 ? [20, 40, 60, 80, 100] : [10, 40, 70, 100], (t) => t + "%");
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
    teams.forEach((d) => dots.append("circle").attr("class", "pt b10" + (d.maryland ? " md" : "")).attr("data-k", d.team).attr("data-s", d.team)
      .attr("cx", x(d.x)).attr("cy", y(d.y)).attr("r", d.maryland ? 7 : 5));

    // Labels: every dot gets its name. Dots with close neighbours are labelled first. Each label tries spots around
    // its own dot, nearest first, and skips any spot that would cover a dot, another label or a zone name.
    // A label set away from its dot gets a thin line back to it.
    const hit = (a, c) => a.x < c.x + c.width && a.x + a.width > c.x && a.y < c.y + c.height && a.y + a.height > c.y;
    const angles = [0, 180, -90, 90, -35, 35, -145, 145, -60, 60, -120, 120];
    const rings = [4, 16, 30, 46, 64, 84, 106];
    function placeLabels(P, bounds, placed, layer) {
      const dm = narrow(w) ? 2 : 4;
      const dotBoxes = P.map((p) => ({ x: p.cx - p.r - dm, y: p.cy - p.r - dm, width: 2 * p.r + 2 * dm, height: 2 * p.r + 2 * dm, cx: p.cx, cy: p.cy }));
      const crowd = (p) => P.filter((q) => q !== p && Math.hypot(q.cx - p.cx, q.cy - p.cy) < 40).length;
      const order = [...P].filter((p) => p.label).sort((a, c) => (c.d.maryland - a.d.maryland) || (crowd(c) - crowd(a)) || (a.cy - c.cy));
      const leaders = layer.insert("g", ":first-child");
      order.forEach((p) => {
        const { d, cx, cy, r } = p;
        const t = layer.append("text").attr("class", d.maryland ? "lbl-strong" : "lbl").attr("data-s", d.group ? null : d.team).text(d.team);
        const sub = d.maryland && !narrow(w)
          ? layer.append("text").attr("class", "lbl-2").attr("data-s", d.team).text(`${f1(d.x)}% newcomers · ${d.W}–${d.L}`) : null;
        const b1 = t.node().getBBox(), b2 = sub ? sub.node().getBBox() : { width: 0, height: 0 };
        const bw = Math.max(b1.width, b2.width), bh = b1.height + (sub ? 15 : 0);
        // its own dot(s) only need to stay uncovered; other dots also keep a margin
        const others = dotBoxes.filter((q) => Math.hypot(q.cx - cx, q.cy - cy) > r);
        const own = dotBoxes.filter((q) => Math.hypot(q.cx - cx, q.cy - cy) <= r).map((q) => ({ x: q.x + dm - 1, y: q.y + dm - 1, width: q.width - 2 * dm + 2, height: q.height - 2 * dm + 2 }));
        let ok = null;
        for (const gap of rings) {
          for (const deg of angles) {
            const a = (deg * Math.PI) / 180, dist = r + gap, c = Math.cos(a), s = Math.sin(a);
            const anchor = c > 0.3 ? "start" : c < -0.3 ? "end" : "middle";
            const ax = cx + dist * c, my = cy + dist * s;
            const bx = anchor === "start" ? ax : anchor === "end" ? ax - bw : ax - bw / 2;
            const by = s < -0.3 ? my - bh : s > 0.3 ? my : my - b1.height / 2;
            const pd = narrow(w) ? 1 : 5;   // room around each label (less on phones, where space is short)
            const box = { x: bx - pd, y: by - pd + 1, width: bw + 2 * pd, height: bh + 2 * pd - 2 };
            if (box.x < bounds.x0 || box.x + box.width > bounds.x1 || box.y < bounds.y0 || box.y + box.height > bounds.y1) continue;
            const tight = { x: bx, y: by, width: bw, height: bh };
            if (placed.some((q) => hit(box, q)) || others.some((q) => hit(box, q)) || own.some((q) => hit(tight, q))) continue;
            ok = { anchor, ax, by, box, gap };
            break;
          }
          if (ok) break;
        }
        if (!ok) { t.remove(); if (sub) sub.remove(); return; }   // name stays reachable in tooltip + table
        const base = ok.by + b1.height * 0.78;
        t.attr("x", ok.ax).attr("y", base).attr("text-anchor", ok.anchor);
        if (sub) sub.attr("x", ok.ax).attr("y", base + 15).attr("text-anchor", ok.anchor);
        if (ok.gap > 4) {
          const lx = Math.max(ok.box.x, Math.min(cx, ok.box.x + ok.box.width));
          const ly = Math.max(ok.box.y, Math.min(cy, ok.box.y + ok.box.height));
          const len = Math.hypot(lx - cx, ly - cy) || 1;
          leaders.append("line").attr("class", "note-line").attr("data-s", d.group ? null : d.team).style("opacity", 0.6)
            .attr("x1", cx + ((lx - cx) / len) * (r + 1)).attr("y1", cy + ((ly - cy) / len) * (r + 1)).attr("x2", lx).attr("y2", ly);
        }
        placed.push(ok.box);
      });
    }

    // Teams whose dots touch (their numbers are less than 1 point apart) share one label, e.g. "Michigan & Iowa",
    // so it is clear that two teams sit at that spot.
    const placed = [];
    svg.selectAll(".zone-lbl").each(function () { placed.push(this.getBBox()); });
    const MP = teams.map((d) => ({ d, cx: x(d.x), cy: y(d.y), r: d.maryland ? 7 : 5 }));
    const groups = [];
    [...MP].sort((a, c) => a.cy - c.cy).forEach((p) => {
      const g = groups.find((g) => !g.some((q) => q.d.maryland) && !p.d.maryland && g.some((q) => Math.hypot(q.cx - p.cx, q.cy - p.cy) < q.r + p.r + 3));
      if (g) g.push(p); else groups.push([p]);
    });
    const LP = groups.map((g) => g.length === 1 ? { ...g[0], label: true } : {
      // no data-s: a shared label stays visible whichever team a story step highlights
      d: { team: g.map((q) => q.d.team).join(", ").replace(/, ([^,]*)$/, " & $1"), maryland: false, group: true }, label: true,
      cx: d3.mean(g, (q) => q.cx), cy: d3.mean(g, (q) => q.cy),
      r: d3.max(g, (q) => Math.hypot(q.cx - d3.mean(g, (z) => z.cx), q.cy - d3.mean(g, (z) => z.cy))) + 5,
    });
    placeLabels(LP, { x0: m.l + 2, x1: w, y0: m.t - 4, y1: h - m.b }, placed, svg);

    const vor = d3.Delaunay.from(teams, (d) => x(d.x), (d) => y(d.y)).voronoi([m.l, m.t - 10, w - m.r, h - m.b]);
    const hitDefs = svg.append("defs");
    teams.forEach((d, i) => hitDefs.append("clipPath").attr("id", `${node.id}-hit-${i}`)
      .append("circle").attr("cx", x(d.x)).attr("cy", y(d.y)).attr("r", 22));
    bindTip(svg.selectAll(".hit").data(teams).join("path").attr("class", "hit")
      .attr("d", (d, i) => vor.renderCell(i)).attr("clip-path", (d, i) => `url(#${node.id}-hit-${i})`)
      .attr("aria-label", (d) => `${d.team}: ${f1(d.x)}% of points from newcomers, ${d.W}–${d.L}`),
    (d) => ({
      title: d.full,
      rows: [
        { key: "--orange", value: pct(d.x), label: `of points from ${d.newcomers} newcomers (of ${d.players} players)` },
        { value: pct(d.min_share), label: "of minutes from newcomers" },
        { value: `${d.W}–${d.L}`, label: `record (${pct(d.y)})` },
        { value: d.ncaa_wins, label: "NCAA tournament wins" },
      ],
      note: zoneOf(d) + (d.joined_2025 ? " · joined the Big Ten in 2024-25" : "") +
        (Math.abs(d.x - mx) < 0.5 ? ` · within 0.5 points of the median line` : ""),
    }));
  }
  responsive("chart-twist", (n, w) => { draw(n, w); applyStep("twist"); });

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
    const h = fitH(node, narrow(w) ? 320 : 360);
    const m = { t: narrow(w) ? 22 : 44, r: narrow(w) ? 12 : 140, b: 34, l: 48 };
    const x = d3.scaleLinear().domain([2013.5, 2026.5]).range([m.l, w - m.r]);
    const y = d3.scaleLinear().domain([0, 5000]).range([h - m.b, m.t]);
    const alt = "Line chart of median home attendance for the same teams each season. Long-time Big Ten members: " +
      B10.map((d) => `${d.season} ${f0(d.median)}`).join(", ") + ". Rest of D-I: " + REST.map((d) => `${d.season} ${f0(d.median)}`).join(", ") + ".";
    const svg = svgFor(node, w, h, alt);
    svg.append("rect").attr("class", "band").attr("x", x(2013.5)).attr("width", x(2019.5) - x(2013.5)).attr("y", m.t).attr("height", h - m.b - m.t);
    gridY(svg, y, m.l, w - m.r, [0, 1000, 2000, 3000, 4000, 5000], f0);
    covidBand(svg, x(2020.5), x(2021.5), m.t, h - m.b, node.id, h - m.b - 34);
    const ticks = narrow(w) ? [2014, 2017, 2020, 2023, 2026] : d3.range(2014, 2027, 2);
    axisX(svg, x, h - m.b, ticks, yr(w));
    svg.append("text").attr("class", "lbl-2").attr("x", x(2016.5)).attr("y", m.t + 14).attr("text-anchor", "middle").text("partial records");
    svg.append("text").attr("class", "axis-title").attr("x", m.l).attr("y", m.t - 16).text(narrow(w) ? "" : "Median home crowd (people per game)");

    const covid = (d) => d.covid || d.median == null;
    segLine(svg, B10, (d) => x(d.season), (d) => y(d.median), "b10", (d) => d.partial, covid);
    segLine(svg, REST, (d) => x(d.season), (d) => y(d.median), "dii", () => false, covid);
    const pts = (data, cls) => svg.append("g").selectAll("circle").data(data).join("circle")
      .attr("class", (d) => "pt " + (d.covid ? "covid" : d.partial ? `hollow ${cls}` : cls)).attr("data-k", (d) => d.season).attr("data-s", (d) => d.season)
      .attr("cx", (d) => x(d.season)).attr("cy", (d) => y(d.median)).attr("r", 5);
    pts(B10, "b10"); pts(REST, "dii");

    const lastB = B10[B10.length - 1], lastR = REST[REST.length - 1];
    const endLab = (d, text1, text2, dy) => {
      const t = svg.append("text").attr("class", "lbl-strong").attr("data-show", "2 3");
      if (narrow(w)) {
        t.attr("x", x(d.season)).attr("y", y(d.median) + dy).attr("text-anchor", "end").text(text1);
        svg.append("text").attr("class", "lbl-2").attr("x", x(d.season)).attr("y", y(d.median) + dy - 17).attr("text-anchor", "end").text(text2.replace(/ \(.*\)$/, ""));
      } else {
        t.attr("x", x(d.season) + 10).attr("y", y(d.median) - 3).attr("dy", "0.32em").text(text1);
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
      if (bb) rows.push({ key: "--orange", value: f0(bb.median), label: `Big Ten long-time (${bb.teams} teams, ${f0(bb.games)} games)` });
      if (rr) rows.push({ key: "--dii", value: f0(rr.median), label: `Rest of D-I (${rr.teams} teams, ${f0(rr.games)} games)` });
      const note = s === 2021 ? "COVID season: limited or no fans; only teams with ≥5 recorded games." :
        s < 2020 ? "Partial records: few D-I games recorded attendance; no comparable rest-of-D-I line." : "";
      return { title: `${s - 1}-${String(s).slice(2)} season`, rows, note };
    }, (s) => {
      if (s) cross.style("display", null).attr("x1", x(s)).attr("x2", x(s)); else cross.style("display", "none");
    });
  }
  responsive("chart-crowds", (n, w) => { draw(n, w); applyStep("crowds"); });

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
      covidBand(svg, x(2020.5), x(2021.5), y(Cc.capacity) + 6, h - m.b, node.id);
      svg.append("line").attr("class", "cap-line").attr("x1", m.l).attr("x2", w - m.r).attr("y1", y(Cc.capacity)).attr("y2", y(Cc.capacity));
      svg.append("text").attr("class", "lbl-2").attr("x", m.l + 4).attr("y", y(Cc.capacity) - 5).text(`capacity ${f0(Cc.capacity)}`);
      const bySea = new Map(ser.map((d) => [d.season, d]));
      const valid = d3.range(2014, 2027).map((s) => ({ season: s, median: null, games: 0, ...(bySea.get(s) || {}), covid: s === 2021 }));
      const line = d3.line().defined((d) => d.median != null && !d.covid).x((d) => x(d.season)).y((d) => y(d.median));
      svg.append("path").datum(valid).attr("class", "ln b10").attr("d", line);
      svg.append("g").selectAll("circle").data(valid.filter((d) => d.median != null)).join("circle")
        .attr("class", (d) => "pt " + (d.covid ? "covid" : "b10" + (name === "Maryland" && d.season === 2026 ? " md" : ""))).attr("data-k", (d) => d.season)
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
          [{ key: "--orange", value: f0(d.median), label: `median home crowd (${d.games} games)` },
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
    const side = (k) => el("div", { class: "side side-" + k },
      el("div", { class: "tag" }, k), el("div", { class: "v" }, t[k].big));
    const sN = side("naive"), sC = side("careful");
    const score = el("div", { class: "score" }, sN, sC);
    const lab = el("p", { class: "big-label" });
    const ex = el("p", { class: "explain", "aria-live": "polite" });
    const mini = el("div", { class: "mini chart", id: "mini-" + t.id });
    card.append(h, seg, score, lab, ex);
    if (t.mini) card.append(mini);
    wrap.append(card);
    let redraw = null;
    const set = (s) => {
      state.traps[t.id] = s;
      card.dataset.state = s;
      bN.setAttribute("aria-pressed", String(s === "naive"));
      bC.setAttribute("aria-pressed", String(s === "careful"));
      sN.classList.toggle("on", s === "naive"); sC.classList.toggle("on", s === "careful");
      lab.textContent = `${s === "naive" ? "Naive" : "Careful"}: ${t[s].big}, ${t[s].label}`; ex.textContent = t[s].text;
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
      svg.append("path").attr("class", "bar " + (s === "careful" && !used ? "bad" : "dii")).attr("data-k", d.season)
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

/* =================================================================== OVERVIEW */
function overview() {
  const R = D.reshuffle, last = R[R.length - 1], r19 = R.find((d) => d.season === 2019);
  const S = D.rise.split, s26 = S.find((d) => d.season === 2026);
  const big = D.rise.conf_2026.find((d) => d.conf === "Big Ten");
  const mostWins = D.rise.conf_2026.every((d) => d.conf === "Big Ten" || d.wins < big.wins);
  const B = D.crowds.bigten, RE = D.crowds.rest;
  const b20 = B.find((d) => d.season === 2020), b26 = B.find((d) => d.season === 2026);
  const r20 = RE.find((d) => d.season === 2020), r26 = RE.find((d) => d.season === 2026);
  const bChg = 100 * (b26.median / b20.median - 1), rChg = 100 * (r26.median / r20.median - 1);

  document.getElementById("metaline").textContent =
    `ncaa_wbb · ${R[0].season}–${last.season} · n = ${f0(last.B.n)} returning players`;

  const tile = (num, small, n, lab, exact) => {
    const numEl = el("div", { class: "num" }, el("span", { "data-final": num, "aria-hidden": "true" }, num), el("span", { class: "sr" }, num));
    if (small) numEl.append(el("small", {}, small));
    return el("div", { class: "tile", ...(exact ? { title: exact } : {}) }, numEl, el("p", { class: "lab" }, lab), el("p", { class: "n" }, n));
  };
  document.getElementById("tiles").replaceChildren(
    tile(`${f0(last.B.rate)}%`, "", `exactly ${pct(last.B.rate)} · n = ${f0(last.B.n)} returning players · ${sLab(last.season)}`,
      `of returning D-I players were on a new team in ${sLab(last.season)}, up from ${f0(r19.B.rate)}% in ${sLab(2019)}.`,
      `Exactly ${pct(last.B.rate)}: ${f0(last.B.moved)} of ${f0(last.B.n)} returning players`),
    tile(String(big.wins), "", `n = ${big.teams} Big Ten teams in the 2026 field`,
      `NCAA tournament wins for the Big Ten in 2026${mostWins ? ", the most of any conference" : ""}.`),
    tile(signedPct(bChg), `vs ${signedPct(rChg)}`, `n = ${b26.teams} Big Ten + ${r26.teams} other home teams`,
      `growth in typical Big Ten home crowds, ${sLab(2020)} → ${sLab(2026)}, against ${signedPct(rChg)} for the rest of D-I.`),
  );
  heroDots(R);

  const Tw = D.twist;
  const cards = [
    { tab: "reshuffle", n: 1, ttl: "The reshuffle", one: `${pct(r19.B.rate)} → ${pct(last.B.rate)} of returning players on a new team.`, draw: miniReshuffle },
    { tab: "bigten", n: 2, ttl: "The Big Ten's moment", one: `${s26.total} NCAA tournament wins in 2026: ${s26.longtime} by long-time members, ${s26.newcomers} by newcomers.`, draw: miniRise },
    { tab: "twist", n: 3, ttl: "The twist", one: `More newcomers, fewer wins? A weak pattern (r = ${minus(f2(Tw.r))}, n = ${Tw.n}).`, draw: miniTwist },
    { tab: "crowds", n: 4, ttl: "The crowds", one: `Same teams: Big Ten ${f0(b20.median)} → ${f0(b26.median)}; rest of D-I ${f0(r20.median)} → ${f0(r26.median)}.`, draw: miniCrowds },
  ];
  cards.forEach((c) => responsive("ov-" + c.tab, c.draw));

  function frame(node, w, label) {
    const h = 112;
    const svg = svgFor(node, w, h, label);
    return { svg, h };
  }
  function miniReshuffle(node, w) {
    const { svg, h } = frame(node, w, `Mini line chart: share of returning players on a new team, ${R.map((d) => `${d.season} ${pct(d.B.rate)}`).join(", ")}.`);
    const x = d3.scaleLinear().domain([R[0].season, last.season]).range([8, w - 56]);
    const y = d3.scaleLinear().domain([0, 40]).range([h - 18, 8]);
    svg.append("line").attr("class", "axis-line").attr("x1", 0).attr("x2", w - 50).attr("y1", h - 18).attr("y2", h - 18);
    svg.append("path").datum(R).attr("class", "ln dii").attr("d", d3.line().x((d) => x(d.season)).y((d) => y(d.B.rate)));
    svg.append("circle").attr("class", "pt dii").attr("cx", x(last.season)).attr("cy", y(last.B.rate)).attr("r", 5);
    svg.append("text").attr("class", "lbl-strong").attr("x", x(last.season) + 9).attr("y", y(last.B.rate) + 5).text(pct(last.B.rate));
    svg.append("text").attr("class", "tick-label").attr("x", 8).attr("y", h - 2).text(R[0].season);
    svg.append("text").attr("class", "tick-label").attr("x", x(last.season)).attr("y", h - 2).attr("text-anchor", "middle").text(last.season);
  }
  function miniRise(node, w) {
    const { svg, h } = frame(node, w, `Mini column chart: Big Ten NCAA tournament wins per season, ${S.map((d) => `${d.season} ${d.total}`).join(", ")}.`);
    const seasons = d3.range(2006, 2027);
    const x = d3.scaleBand().domain(seasons).range([0, w - 30]).paddingInner(0.25);
    const y = d3.scaleLinear().domain([0, d3.max(S, (d) => d.total)]).range([h - 18, 10]);
    const bw = Math.min(14, x.bandwidth());
    S.forEach((d) => {
      const x0 = x(d.season) + (x.bandwidth() - bw) / 2;
      svg.append("path").attr("class", "bar b10").attr("d", d.newcomers ? `M${x0},${y(d.longtime)}h${bw}V${y(0)}h${-bw}Z` : roundedTop(x0, y(d.longtime), bw, y(0) - y(d.longtime), 3));
      if (d.newcomers) svg.append("path").attr("class", "bar new").attr("d", roundedTop(x0, y(d.total), bw, y(d.longtime) - y(d.total) - 2, 3));
    });
    svg.append("line").attr("class", "axis-line").attr("x1", 0).attr("x2", w - 30).attr("y1", h - 18).attr("y2", h - 18);
    svg.append("text").attr("class", "lbl-strong").attr("x", x(2026) + x.bandwidth() / 2 + 8).attr("y", y(s26.total) + 4).text(s26.total);
    svg.append("text").attr("class", "tick-label").attr("x", 0).attr("y", h - 2).text(2006);
    svg.append("text").attr("class", "tick-label").attr("x", x(2026) + x.bandwidth() / 2).attr("y", h - 2).attr("text-anchor", "middle").text(2026);
  }
  function miniTwist(node, w) {
    const { svg, h } = frame(node, w, `Mini scatter plot of ${Tw.n} Big Ten teams: share of points from newcomers vs win %. r = ${f2(Tw.r)}.`);
    const x = d3.scaleLinear().domain([0, 80]).range([6, w - 6]);
    const y = d3.scaleLinear().domain([0, 100]).range([h - 6, 6]);
    svg.append("line").attr("class", "median-line").attr("x1", x(Tw.median_x)).attr("x2", x(Tw.median_x)).attr("y1", 2).attr("y2", h - 2);
    svg.append("line").attr("class", "median-line").attr("x1", 2).attr("x2", w - 2).attr("y1", y(Tw.median_y)).attr("y2", y(Tw.median_y));
    Tw.teams.forEach((d) => svg.append("circle").attr("class", "pt b10" + (d.maryland ? " md" : ""))
      .attr("cx", x(d.x)).attr("cy", y(d.y)).attr("r", d.maryland ? 6 : 4.5));
    const md = Tw.teams.find((d) => d.maryland);
    svg.append("text").attr("class", "lbl-strong").attr("x", x(md.x) + 10).attr("y", y(md.y) + 4).text("Maryland");
  }
  function miniCrowds(node, w) {
    const main = (arr) => arr.filter((d) => d.season >= 2020 && !d.covid);
    const { svg, h } = frame(node, w, `Mini line chart: median home crowd, same teams. Big Ten ${main(B).map((d) => `${d.season} ${f0(d.median)}`).join(", ")}; rest of D-I ${main(RE).map((d) => `${d.season} ${f0(d.median)}`).join(", ")}.`);
    const x = d3.scaleLinear().domain([2020, 2026]).range([8, w - 56]);
    const y = d3.scaleLinear().domain([0, 5000]).range([h - 18, 8]);
    svg.append("line").attr("class", "axis-line").attr("x1", 0).attr("x2", w - 50).attr("y1", h - 18).attr("y2", h - 18);
    const line = d3.line().defined((d) => d.season !== 2021).x((d) => x(d.season)).y((d) => y(d.median));
    svg.append("path").datum(main(RE)).attr("class", "ln dii").attr("d", line);
    svg.append("path").datum(main(B)).attr("class", "ln b10").attr("d", line);
    svg.append("text").attr("class", "lbl-strong").attr("x", x(2026) + 8).attr("y", y(b26.median) + 5).text(f0(b26.median));
    svg.append("text").attr("class", "lbl-strong").attr("x", x(2026) + 8).attr("y", y(r26.median) + 5).text(f0(r26.median));
    svg.append("text").attr("class", "tick-label").attr("x", 8).attr("y", h - 2).text(2020);
    svg.append("text").attr("class", "tick-label").attr("x", x(2026)).attr("y", h - 2).attr("text-anchor", "middle").text(2026);
  }
}

function countUpTiles() {
  if (matchMedia("(prefers-reduced-motion: reduce)").matches) return;
  document.querySelectorAll(".tile .num [data-final]").forEach((n) => {
    const final = n.dataset.final, m = final.match(/^([+−]?)(\d+)(%?)$/);
    if (!m) return;
    const target = +m[2], t0 = performance.now(), dur = 900;
    const step = (t) => {
      const p = Math.min(1, (t - t0) / dur), e = 1 - Math.pow(1 - p, 3);
      n.textContent = p < 1 ? `${m[1]}${Math.round(target * e)}${m[3]}` : final;
      if (p < 1) requestAnimationFrame(step);
    };
    requestAnimationFrame(step);
  });
}

/* small mono captions with n and data notes, all from the data */
function metaCaptions() {
  const R = D.reshuffle, S = D.rise.split, Tw = D.twist, B = D.crowds.bigten, RE = D.crowds.rest;
  const nB = R.map((d) => d.B.n);
  const field = S.map((d) => d.longtime_teams + d.newcomer_teams);
  const b26 = B.find((d) => d.season === 2026), r26 = RE.find((d) => d.season === 2026);
  const set = (id, t) => (document.getElementById(id).textContent = t);
  set("meta-reshuffle", `n = ${f0(d3.min(nB))}–${f0(d3.max(nB))} returning D-I players per season · D-I teams only · teams with ≥ 90% box-score coverage · hollow = partial coverage · source: outputs/tables/p2_transfer_rates.csv`);
  set("meta-bigten", `n = ${S.length} tournaments (none in 2020) · Big Ten teams in the field: ${d3.min(field)}–${d3.max(field)} per season · conference at game time · source: p1_big_ten_split.csv, p1_eras.csv`);
  set("meta-twist", `n = ${Tw.n} teams · 2025-26 · Pearson r = ${minus(f2(Tw.r))} · Spearman rho = ${minus(f2(Tw.spearman))} · permutation p = ${d3.format(".3f")(Tw.p)} · source: p3_big_ten_2026_teams.csv`);
  set("meta-crowds", `n = ${b26.teams} Big Ten + ${r26.teams} other home teams (same every season) · ${f0(b26.games + r26.games)} recorded home games in 2025-26 · attendance 0 = not recorded · source: p4_crowds_same_teams.csv`);
}

/* =================================================================== HERO: one dot ≈ 10 players */
function heroDots(R) {
  const PER = 10;
  const pick = { 2019: R.find((d) => d.season === 2019), 2026: R.find((d) => d.season === 2026) };
  const maxDots = Math.round(d3.max(Object.values(pick), (d) => d.B.n) / PER);
  // fixed pseudo-random order so the same seats "change hands" each time
  const order = d3.range(maxDots);
  let seed = 7;
  const rnd = () => ((seed = (seed * 16807) % 2147483647) / 2147483647);
  for (let i = order.length - 1; i > 0; i--) { const k = Math.floor(rnd() * (i + 1)); [order[i], order[k]] = [order[k], order[i]]; }
  const rank = new Map(order.map((v, i) => [v, i]));

  function caption() {
    const p = pick[state.hero], o = pick[state.hero === 2026 ? 2019 : 2026];
    const exact = `${pct(p.B.rate)}: ${f0(p.B.moved)} of ${f0(p.B.n)} returning players`;
    document.getElementById("hero-pct").textContent = `${f0(p.B.rate)}%`;
    document.getElementById("hero-big").title = "Exactly " + exact;
    document.getElementById("hero-sub").textContent =
      `of returning D-I players were on a new team in ${sLab(p.season)} (${f0(o.B.rate)}% in ${sLab(o.season)})`;
    document.getElementById("hero-cap").textContent =
      `Each dot ≈ ${PER} returning D-I players. Filled dots changed teams, counting players who sat out a year. ` +
      `Exact value: ${pct(p.B.rate)} (${f0(p.B.moved)} of n = ${f0(p.B.n)} returning players in ${sLab(p.season)}).`;
  }
  function draw(node, w) {
    const p = pick[state.hero];
    const n = Math.round(p.B.n / PER), on = Math.round(p.B.moved / PER);
    const gap = w < 420 ? 12 : 14, r = gap * 0.36;
    const cols = Math.floor((w - 4) / gap), rows = Math.ceil(maxDots / cols);
    const h = rows * gap + 4;
    const svg = svgFor(node, w, h, `Dot chart. Each dot is about ${PER} returning players; ${pct(p.B.rate)} changed teams in ${sLab(p.season)} (${f0(p.B.moved)} of ${f0(p.B.n)}).`);
    const reduce = matchMedia("(prefers-reduced-motion: reduce)").matches;
    svg.selectAll("circle").data(d3.range(maxDots)).join("circle")
      .attr("class", "dot off").attr("r", r)
      .attr("cx", (i) => (i % cols) * gap + gap / 2 + 2).attr("cy", (i) => Math.floor(i / cols) * gap + gap / 2 + 2)
      .style("opacity", (i) => (i < n ? 1 : 0.15))
      .each(function (i) {
        const lit = i < n && rank.get(i) < maxDots && order.filter((v) => v < n).indexOf(i) < on;
        const node = this;
        if (reduce) { node.setAttribute("class", "dot " + (lit ? "on" : "off")); return; }
        setTimeout(() => node.setAttribute("class", "dot " + (lit ? "on" : "off")), 120 + (rank.get(i) % 60) * 14);
      });
  }
  caption();
  const redraw = responsive("hero-dots", draw);
  document.querySelectorAll("[data-hero]").forEach((btn) => btn.addEventListener("click", () => {
    state.hero = +btn.dataset.hero;
    document.querySelectorAll("[data-hero]").forEach((o) => o.setAttribute("aria-pressed", String(o === btn)));
    caption(); redraw();
  }));
}

/* =================================================================== STEP TEXT (all numbers from the data) */
function stories() {
  const R = D.reshuffle, at = (s) => R.find((d) => d.season === s);
  setupScrolly("reshuffle", "chart-reshuffle", [
    { num: pct(at(2019).B.rate), focus: (s) => +s <= 2019,
      parts: [`In ${sLab(2019)}, `, b(`${f0(at(2019).B.moved)} of ${f0(at(2019).B.n)}`), ` returning Division I players were on a different team than the season before.`] },
    { num: `${pct(at(2019).A.rate)} vs ${pct(at(2019).B.rate)}`, focus: (s) => +s <= 2019,
      parts: [`Before 2021, most players who transferred had to sit out a year. Count only players who switched the very next season and ${sLab(2019)} shrinks to `, b(pct(at(2019).A.rate)), `. The faint line shows that stricter count; we use the one that allows a gap year.`] },
    { num: pct(at(2022).B.rate), focus: (s) => +s <= 2022,
      parts: [`${sLab(2021)} was the COVID season (hatched), with an extra year of eligibility: ${pct(at(2021).B.rate)}. After the April 2021 one-time transfer exception, the share reached `, b(pct(at(2022).B.rate)), ` in ${sLab(2022)}.`] },
    { num: pct(at(2025).B.rate), focus: (s) => +s <= 2025,
      parts: [`The April 2024 rule allowed unlimited transfers with immediate eligibility. In ${sLab(2025)} the share was `, b(pct(at(2025).B.rate)), `.`] },
    { num: pct(at(2026).B.rate), focus: null,
      parts: [`By ${sLab(2026)}: `, b(`${f0(at(2026).B.moved)} of ${f0(at(2026).B.n)}`), ` returning players had changed teams, about 1 in ${Math.round(100 / at(2026).B.rate)}. The rule changes line up in time; the chart can't show they caused it.`] },
  ]);

  const S = D.rise.split, by = (s) => S.find((d) => d.season === s), C = D.rise.conf_2026, T = D.rise.title_2026, E = D.rise.eras;
  const big = C.find((d) => d.conf === "Big Ten"), others = C.filter((d) => d.conf !== "Big Ten").sort((a, c) => c.wins - a.wins);
  const better = C.filter((d) => d.conf !== "Big Ten" && d.wpt > big.wpt).sort((a, c) => c.wpt - a.wpt);
  const eB = (e) => E.find((d) => d.era === e && d.conf === "Big Ten");
  const mid = [2021, 2022, 2023, 2024].map(by);
  setupScrolly("bigten", "chart-rise", [
    { num: `${f1(d3.mean(S.filter((d) => d.season <= 2019), (d) => d.total))} a year`, focus: (s) => +s <= 2019,
      parts: [`From 2006 to 2019 the Big Ten averaged `, b(`${f1(d3.mean(S.filter((d) => d.season <= 2019), (d) => d.total))} NCAA tournament wins a year`), ` (dotted line).`] },
    { num: mid.map((d) => d.total).join(", "), focus: (s) => +s >= 2021 && +s <= 2024,
      parts: [`From 2021 to 2024 that roughly doubled: `, b(mid.map((d) => d.total).join(", ")), ` wins, all by teams that were already members.`] },
    { num: `${by(2025).newcomers} and ${by(2026).newcomers}`, focus: (s) => +s >= 2025,
      parts: [`In 2024-25, UCLA, USC, Oregon and Washington joined from the Pac-12 (amber). They won `, b(`${by(2025).newcomers} games in 2025 and ${by(2026).newcomers} in 2026`), `; as Pac-12 members they had won up to ${d3.max(S, (d) => d.newcomers_in_pac12)} a year.`] },
    { num: `${big.wins} wins`, focus: null,
      parts: [`2026: `, b(`${big.wins} wins, the most of any conference`), ` (${others.slice(0, 2).map((d) => `${d.conf} ${d.wins}`).join(", ")}). Long-time members won ${by(2026).longtime}, and ${T.winner_short} won the title, ${T.winner_pts}–${T.loser_pts} over ${T.loser_short}.`] },
    { num: `${f2(big.wpt)} per team`, focus: null,
      parts: [`Deepest, not best: the Big Ten had ${big.teams} teams in the 2026 field, but won `, b(`${f2(big.wpt)} games per team`), `, behind ${better.map((d) => `${d.conf} (${f2(d.wpt)})`).join(" and ")}. Per team it rose from ${f2(eB("2006-2019").wpt)} (2006–19) to ${f2(eB("2023-2026").wpt)} (2023–26).`] },
  ], ((last) => (i) => {
    document.querySelector("[data-rise]").parentNode.style.display = !stacked() && i !== 4 ? "none" : "";
    if (stacked() || i === last) return;
    last = i;
    setRiseView(i === 4 ? "perteam" : "total");
  })(null), 3);

  const Tw = D.twist, mx = Tw.median_x, my = Tw.median_y;
  const zone = (d) => (d.x > mx ? "Reloaded" : "Homegrown") + " & " + (d.y > my ? "rolling" : "rebuilding");
  const inZone = (z) => Tw.teams.filter((d) => zone(d) === z).sort((a, c) => c.y - a.y);
  const team = (n) => Tw.teams.find((d) => d.team === n);
  const md = Tw.teams.find((d) => d.maryland), champ = Tw.teams.reduce((a, c) => (c.ncaa_wins > a.ncaa_wins ? c : a));
  const hr = inZone("Homegrown & rolling"), rr = inZone("Reloaded & rebuilding"), rl = inZone("Reloaded & rolling");
  const strength = Math.abs(Tw.r) < 0.3 ? "very weak" : Math.abs(Tw.r) < 0.5 ? "weak" : "moderate";
  setupScrolly("twist", "chart-twist", [
    { focus: null, parts: [`Each dot is a Big Ten team in ${sLab(2026)}. Further right: more of its points came from first-year transfers. Higher: more wins. The grey lines mark the median team (${f1(mx)}% and ${f1(my)}%).`] },
    { num: `Homegrown & rolling: ${hr.length}`, focus: (n) => zone(team(n)) === "Homegrown & rolling",
      parts: [b(hr.map((d) => d.team).join(", ")), ` relied less on newcomers and won more than the median team.`] },
    { num: `Reloaded & rebuilding: ${rr.length}`, focus: (n) => zone(team(n)) === "Reloaded & rebuilding",
      parts: [b(rr.map((d) => d.team).join(", ")), ` leaned hardest on newcomers and won less.`] },
    { num: `${champ.team}: ${champ.W}–${champ.L}`, focus: (n) => n === champ.team,
      parts: [`${champ.team} won the national title with `, b(`${pct(champ.x)} of its points from newcomers`), `: mostly a returning core.`] },
    { num: `Maryland: ${pct(md.x)}`, focus: (n) => n === md.team,
      parts: [`Maryland got `, b(`${pct(md.x)} of its points from ${md.newcomers} newcomers`), ` and went ${md.W}–${md.L}, one of only ${rl.length} teams that were "reloaded & rolling".`] },
    { num: `r = ${minus(f2(Tw.r))}`, focus: null,
      parts: [`Overall the pattern is `, b(strength), ` (r = ${minus(f2(Tw.r))}, n = ${Tw.n}, p ≈ ${f2(Tw.p)}). It describes one season, and it can't show cause: struggling teams may also recruit more transfers.`] },
  ]);

  const B = D.crowds.bigten, RE = D.crowds.rest, bAt = (s) => B.find((d) => d.season === s), rAt = (s) => RE.find((d) => d.season === s);
  const part = B.filter((d) => d.partial);
  const rec = D.traps.attendance_series.filter((d) => d.season >= 2014 && d.season <= 2019);
  const io = D.crowds.callouts.Iowa, mdc = D.crowds.callouts.Maryland, ioL = io.series[io.series.length - 1], mdL = mdc.series[mdc.series.length - 1];
  setupScrolly("crowds", "chart-crowds", [
    { num: "2014–2019", focus: (s) => +s <= 2019,
      parts: [`Only ${f0(d3.min(rec, (d) => d.recorded))}–${f0(d3.max(rec, (d) => d.recorded))}% of D-I games recorded a crowd in these years, so we follow the same ${part[0].teams} long-time Big Ten teams (dashed): `, b(`${f0(d3.min(part, (d) => d.median))}–${f0(d3.max(part, (d) => d.median))} a game`), `.`] },
    { num: "COVID", focus: (s) => +s === 2021,
      parts: [`${sLab(2021)}: most games had few or no fans. Typical crowds fell to `, b(`${f0(bAt(2021).median)} (Big Ten) and ${f0(rAt(2021).median)} (rest)`), `.`] },
    { num: `${signedPct(100 * (bAt(2026).median / bAt(2020).median - 1))} vs ${signedPct(100 * (rAt(2026).median / rAt(2020).median - 1))}`, focus: (s) => +s >= 2020 && +s !== 2021,
      parts: [`From ${sLab(2020)} to ${sLab(2026)}, the same ${bAt(2026).teams} Big Ten teams went from `, b(`${f0(bAt(2020).median)} to ${f0(bAt(2026).median)}`), `; the other ${rAt(2026).teams} teams from ${f0(rAt(2020).median)} to ${f0(rAt(2026).median)}.`] },
    { focus: null,
      parts: [`Below, two arenas: Iowa drew `, b(`${f0(ioL.median)} a game, ${pct(100 * ioL.median / io.capacity)} of its listed capacity`), `; Maryland drew ${f0(mdL.median)}, ${pct(100 * mdL.median / mdc.capacity)} of a ${f0(mdc.capacity)}-seat arena.`] },
  ]);
}

/* =================================================================== TABS */
const TABS = ["overview", "reshuffle", "bigten", "twist", "crowds", "traps"];
const ALL = [...TABS, "how"];
const NAMES = { overview: "Overview", reshuffle: "Reshuffle", bigten: "Big Ten", twist: "Twist", crowds: "Crowds", traps: "Traps", how: "How this was made" };
let current = "overview";
let BASE_TITLE = document.title;
let onePage = false;

function setScrollPad() {
  const tb = document.querySelector(".masthead").offsetHeight;
  const root = document.documentElement.style;
  root.scrollPaddingTop = (tb + 8) + "px";
  root.setProperty("--tb", tb + "px");
}

function show(id, opts = {}) {
  if (!ALL.includes(id)) id = "overview";
  current = id;
  hideTip();
  document.querySelectorAll('[role="tab"]').forEach((t) => {
    const on = t.dataset.tab === id;
    t.setAttribute("aria-selected", String(on));
    t.tabIndex = on || (id === "how" && t.dataset.tab === "overview") ? 0 : -1;
    if (on) {
      t.scrollIntoView({ inline: "center", block: "nearest" });
      if (opts.focusTab) t.focus({ preventScroll: true });
    }
  });
  document.title = (id === "overview" ? "" : NAMES[id] + " · ") + BASE_TITLE;
  if (onePage) {
    if (opts.scroll !== false) document.getElementById("panel-" + id).scrollIntoView({ block: "start" });
    return;
  }
  ALL.forEach((p) => (document.getElementById("panel-" + p).hidden = p !== id));
  if (opts.scroll !== false) window.scrollTo({ top: 0 });
  requestAnimationFrame(() => {
    const panel = document.getElementById("panel-" + id);
    if (D) { animateCharts(panel); if (id === "overview") countUpTiles(); }
    redrawVisible();
  });
}

function go(id, focusTab) {
  if (location.hash === "#" + id) show(id, { focusTab });
  else { pendingFocus = focusTab; location.hash = id; }
}
let pendingFocus = false;

function setOnePage(on) {
  onePage = on;
  document.body.classList.toggle("onepage", on);
  document.getElementById("onepage").setAttribute("aria-pressed", String(on));
  document.getElementById("onepage").textContent = on ? "Show as tabs" : "Read as one page";
  ALL.forEach((p) => (document.getElementById("panel-" + p).hidden = on ? false : p !== current));
  try { sessionStorage.setItem("onepage", on ? "1" : "0"); } catch (e) { /* private mode */ }
  redrawVisible();
  setScrollPad();
  if (on) document.getElementById("panel-" + current).scrollIntoView({ block: "start" }); else window.scrollTo({ top: 0 });
}

function pagers() {
  document.querySelectorAll("[data-pager]").forEach((p) => {
    const id = p.dataset.pager;
    const order = [...TABS, "how"];
    const i = order.indexOf(id);
    const prev = order[i - 1], next = order[i + 1];
    const kids = [];
    if (prev) kids.push(el("a", { class: "prev", href: "#" + prev }, "← Previous"));
    if (next) kids.push(el("a", { class: "next", href: "#" + next }, `Next: ${NAMES[next]} →`));
    else kids.push(el("a", { class: "next", href: "#overview" }, "Back to the overview ↑"));
    p.replaceChildren(...kids);
  });
}

function initTabs() {
  const tabs = [...document.querySelectorAll('[role="tab"]')];
  tabs.forEach((t) => t.addEventListener("click", () => go(t.dataset.tab, false)));
  document.getElementById("tablist").addEventListener("keydown", (e) => {
    const i = tabs.indexOf(document.activeElement);
    if (i < 0) return;
    let j = null;
    if (e.key === "ArrowRight") j = (i + 1) % tabs.length;
    else if (e.key === "ArrowLeft") j = (i - 1 + tabs.length) % tabs.length;
    else if (e.key === "Home") j = 0;
    else if (e.key === "End") j = tabs.length - 1;
    if (j === null) return;
    e.preventDefault();
    tabs[j].focus();
    go(tabs[j].dataset.tab, true);
  });
  window.addEventListener("hashchange", () => { show(location.hash.slice(1), { focusTab: pendingFocus }); pendingFocus = false; });
  document.getElementById("onepage").addEventListener("click", () => setOnePage(!onePage));

  window.addEventListener("resize", setScrollPad);
  // printing: show everything, draw every chart first
  window.addEventListener("beforeprint", () => { if (!onePage) { document.body.dataset.printTemp = "1"; setOnePage(true); } });
  window.addEventListener("afterprint", () => { if (document.body.dataset.printTemp) { delete document.body.dataset.printTemp; setOnePage(false); } });
  pagers();
  setScrollPad();
  let stored = false;
  try { stored = sessionStorage.getItem("onepage") === "1"; } catch (e) { /* ignore */ }
  current = ALL.includes(location.hash.slice(1)) ? location.hash.slice(1) : "overview";
  if (stored) setOnePage(true);
  show(current, { scroll: false });
}

/* =================================================================== boot */
function footer() {
  document.querySelectorAll('[data-link="repo"]').forEach((a) => (a.href = CONFIG.repo));
  document.querySelectorAll('[data-link="decisions"]').forEach((a) => (a.href = CONFIG.repo + "/blob/main/docs/decisions_log.md"));
  setFact("foot_games", f0(D.meta.total_games));
}

initTabs();   // tabs work even before the data arrives

fetch("data/site.json")
  .then((r) => { if (!r.ok) throw new Error(r.status); return r.json(); })
  .then((data) => {
    D = data;
    footer();
    overview();
    metaCaptions();
    if (current === "overview" && !onePage) countUpTiles();
    panelReshuffle();
    panelRise();
    panelTwist();
    panelCrowds();
    panelTraps();
    stories();
    requestAnimationFrame(redrawVisible);
  })
  .catch((err) => {
    console.error(err);
    document.getElementById("tabpanels").prepend(el("p", { class: "noscript" },
      "The chart data could not be loaded. If you opened index.html directly from your disk, run `python3 -m http.server` inside the docs folder and open http://localhost:8000 instead."));
  });

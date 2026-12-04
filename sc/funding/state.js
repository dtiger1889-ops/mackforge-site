// State and the page address: chart, rural, cd, system, type, margins, view, id, all.
// `cd` and `rural` mean the same as on the federal data map, so one address works for both.
// The filtering rules live here too, as plain functions the tests load without a browser.
(() => {
  "use strict";
  const FS = (window.FS = window.FS || {});

  // filter key -> the leaf node field it reads (the same table as check_catalog.py)
  FS.FILTER_FIELDS = { rural: "rural_general_cah", cd: "cd", system: "system_id", type: "facility_type", county: "county_fips" };
  FS.NO_SYSTEM = "none"; // the system filter's value for hospitals that belong to no system
  const VIEWS = ["chart", "table"];
  // the look toggles: they change how the chart is drawn, never which hospitals it holds, and setting one alone leaves
  // the default filters as they are
  FS.LOOK_KEYS = ["margins", "cut"];

  FS.readState = (search, charts) => {
    const p = new URLSearchParams(search || "");
    const chart = charts.find((c) => c.id === p.get("chart")) || charts[0];
    const keys = (chart.filters || []).map((f) => f.key);
    const st = { chart: chart.id, view: VIEWS.includes(p.get("view")) ? p.get("view") : "chart", id: null, all: p.get("all") === "1" ? 1 : 0 };
    // the margins toggle is a look, not a filter: setting it alone leaves the default filters as they are
    const anyFilter = keys.some((k) => !FS.LOOK_KEYS.includes(k) && p.has(k));
    for (const k of keys) {
      if (k === "margins") {
        st.margins = p.get("margins") === "1" ? 1 : 0; // off unless the address says so, whatever the catalog's default_filter
      } else if (k === "cut") {
        // the cut toggle (P3): the address names a stage (cut=full); absent means off, whatever the catalog's default_filter.
        // The page checks the id against the flows file's stages once it has loaded it.
        const v = p.get("cut");
        st.cut = v && /^[a-z0-9_]{1,24}$/.test(v) ? v : null;
      } else if (k === "rural") {
        const d = chart.default_filter && chart.default_filter.rural ? 1 : 0;
        st.rural = p.has("rural") ? (p.get("rural") === "1" ? 1 : 0) : anyFilter ? 0 : d;
      } else {
        const v = p.get(k);
        st[k] = v && v.length < 80 ? v : anyFilter || !(chart.default_filter || {})[k] ? null : String(chart.default_filter[k]);
      }
    }
    const id = p.get("id");
    st.id = id && /^[a-z_]+:[A-Za-z0-9_.-]{1,60}$/.test(id) ? id : null;
    return st;
  };

  FS.addressFor = (st, chart) => {
    const p = new URLSearchParams();
    if (st.chart) p.set("chart", st.chart);
    for (const f of chart.filters || []) {
      const v = st[f.key];
      if (f.key === "rural") p.set("rural", v ? "1" : "0");
      else if (f.key === "margins") {
        if (v) p.set("margins", "1"); // written only when on, so the default address stays as it was
      } else if (f.key === "cut") {
        if (v) p.set("cut", v);
      } else if (v != null && v !== "") p.set(f.key, v);
    }
    if (st.view && st.view !== "chart") p.set("view", st.view);
    if (st.id) p.set("id", st.id);
    if (st.all) p.set("all", "1");
    return "?" + p.toString();
  };

  FS.writeState = (st, chart) => {
    try {
      history.replaceState(null, "", FS.addressFor(st, chart) + location.hash);
    } catch (e) {
      /* a page opened from a file has no history to write */
    }
  };

  FS.leafLevel = (data) => data.levels[data.levels.length - 1];

  FS.nodeIndex = (data) => {
    const m = new Map();
    for (const n of data.nodes) m.set(n.id, n);
    return m;
  };

  // Does a leaf node pass every active filter?
  FS.leafPasses = (node, st, chart) => {
    for (const f of chart.filters || []) {
      const v = st[f.key];
      const field = FS.FILTER_FIELDS[f.key];
      if (!field) continue;
      if (f.key === "rural") {
        if (v && node[field] !== true) return false;
      } else if (v != null && v !== "") {
        if (f.key === "system" && v === FS.NO_SYSTEM) {
          if (node.system_id) return false;
        } else if (String(node[field]) !== String(v)) return false;
      }
    }
    return true;
  };

  // The margins toggle (P2). A hospital's S-10 line 5 in dollars, read from its supplemental Medicaid link (the link
  // from the payer, `part: supplemental`): leaf id -> dollars. A hospital with no such link is not in the map.
  FS.supplementalByLeaf = (data) => {
    const idx = FS.nodeIndex(data);
    const byCcn = FS.ccnLeaf(data);
    const first = data.levels[0];
    const m = new Map();
    for (const l of data.links) {
      if (l.part !== "supplemental" || l.flow !== "cost_report" || l.ccn == null) continue;
      if ((idx.get(l.source) || {}).level !== first) continue;
      const leaf = byCcn.get(String(l.ccn));
      if (leaf) m.set(leaf, (m.get(leaf) || 0) + l.value);
    }
    return m;
  };

  // What the margins toggle adds to one hospital: the label's few words, whether it names a loss, the mark kind
  // ("outside", "medicaid" or ""). `sup` is supplementalByLeaf's map. null when the hospital has no margin to show.
  // `cut` (P3, optional): this hospital's cut in dollars while the cut toggle is on. The words are then the after-cut
  // margin, `falls` says it goes from profit to loss, and `node` keeps the report's own figures (the marks and the
  // table's columns describe the report, not the what-if).
  FS.marginInfo = (node, sup, cut) => {
    const M = window.SCMargin;
    if (!M || !node) return null;
    const h = sup && sup.has(node.id) ? { ...node, supplemental_medicaid: sup.get(node.id) } : node;
    if (typeof cut === "number" && cut > 0) {
      const a = M.afterCut(h, cut);
      if (!a) return null; // net patient revenue minus the cut is zero or less: no margin is printed
      const g = { ...h, operating_margin: a.operating_margin, total_margin: a.total_margin == null ? null : a.total_margin };
      const text = M.short(g);
      if (!text) return null;
      return { text, loss: M.isLoss(g), kind: M.markKind(h), falls: M.fallsIntoLoss(h, cut), node: h };
    }
    const text = M.short(h);
    if (!text) return null;
    return { text, loss: M.isLoss(h), kind: M.markKind(h), node: h };
  };

  // ---- the cut toggle (P3) ----
  // data.cut (written by flows/cut.py): {method, stages: [{id, label, share, statewide_cut, statewide_cut_text, drawn_total,
  // cuts: {ccn: dollars}, ...}]}. A stage id the file does not hold is no stage.
  FS.cutStage = (data, id) => ((data && data.cut && data.cut.stages) || []).find((s) => s.id === id) || null;

  // The links with the stage's cuts taken out: every supplemental link of a hospital with a cut (the band from the payer
  // and each later step carry the same dollars) loses that hospital's cut, and notes it as `cut`. Returns {links, drawn}:
  // drawn is the sum of the cuts of the hospitals that have a supplemental link in this list, each once.
  FS.applyCut = (links, stage, firstLevel) => {
    if (!stage) return { links, drawn: 0 };
    const cuts = stage.cuts || {};
    const seen = new Set();
    let drawn = 0;
    const out = links.map((l) => {
      const c = l.part === "supplemental" && l.flow === "cost_report" && l.ccn != null ? cuts[String(l.ccn)] : 0;
      if (!c) return l;
      if (l.source && String(l.source).startsWith(firstLevel + ":") && !seen.has(String(l.ccn))) {
        seen.add(String(l.ccn));
        drawn += c;
      }
      return { ...l, value: Math.max(0, l.value - c), cut: c };
    });
    return { links: out, drawn };
  };

  FS.visibleLeaves =(data, st, chart) => {
    const leaf = FS.leafLevel(data);
    return new Set(data.nodes.filter((n) => n.level === leaf && FS.leafPasses(n, st, chart)).map((n) => n.id));
  };

  // ccn -> leaf id, read from the links themselves (a cost-report link names its leaf's ccn)
  FS.ccnLeaf = (data) => {
    const idx = FS.nodeIndex(data);
    const leaf = FS.leafLevel(data);
    const m = new Map();
    for (const l of data.links) {
      const t = idx.get(l.target);
      if (l.ccn != null && t && t.level === leaf) m.set(String(l.ccn), t.id);
    }
    return m;
  };

  // The links a view draws. Cost-report links follow their leaf. A grant link awarded to a system shows when the
  // view holds at least one of that system's leaves, and never under the district filter (the award has no
  // district); a grant awarded to one leaf follows that leaf.
  FS.selectLinks = (data, st, chart) => {
    const idx = FS.nodeIndex(data);
    const leaf = FS.leafLevel(data);
    const visible = FS.visibleLeaves(data, st, chart);
    const byCcn = FS.ccnLeaf(data);
    const systems = new Set();
    for (const id of visible) {
      const n = idx.get(id);
      if (n && n.system_id) systems.add(n.system_id);
    }
    const cdOn = st.cd != null && st.cd !== "";
    return data.links.filter((l) => {
      if (l.flow === "grant") {
        const t = idx.get(l.target);
        if (t && t.level === leaf) return visible.has(t.id);
        if (l.ccn != null && byCcn.has(String(l.ccn))) return visible.has(byCcn.get(String(l.ccn)));
        const sys = l.system_id || (t && t.level === "system" ? t.id : null);
        return !cdOn && !!sys && systems.has(sys);
      }
      const lf = l.ccn != null ? byCcn.get(String(l.ccn)) : null;
      return !!lf && visible.has(lf);
    });
  };

  // The fiscal year range under the chart comes from cost-report links only; grants are another year.
  FS.fyRange = (links) => {
    let min = null;
    let max = null;
    for (const l of links) {
      if (l.flow !== "cost_report" || !l.fiscal_year_end) continue;
      if (min === null || l.fiscal_year_end < min) min = l.fiscal_year_end;
      if (max === null || l.fiscal_year_end > max) max = l.fiscal_year_end;
    }
    return { min, max };
  };
})();

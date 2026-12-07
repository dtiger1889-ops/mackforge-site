// The hospital card: its money by program, the fields from the shared field list, and its cost report source.
// A fixed sheet (bottom of the screen on a phone, right side on a desk), so opening it never moves the page.
(() => {
  "use strict";
  const FS = (window.FS = window.FS || {});

  const fmtField = (v, format, tokens) => {
    if (v == null || v === "" || v === "None") return "–";
    if (format === "integer") return Number(v).toLocaleString("en-US");
    if (format === "percent") return (Number(v) * 100).toFixed(1) + "%";
    if (format === "date") return FS.fmtDate(String(v).slice(0, 10));
    // "yes (also on the Flex list)" still reads Yes; every answer is capitalized the same way
    if (format === "yesno") return v === true || v === 1 || /^yes\b/i.test(String(v)) ? "Yes" : "No";
    // cost reports give city names in capitals: COLUMBIA reads Columbia
    if (format === "place") return String(v).toLowerCase().replace(/(^|[\s\-'.])([a-z])/g, (m, p, c) => p + c.toUpperCase());
    if (format === "sentence") return String(v).charAt(0).toUpperCase() + String(v).slice(1);
    if (format === "money") return FS.fmtMoney(Number(v), tokens, true);
    return String(v);
  };

  const add = (parent, tag, cls, text) => {
    const e = document.createElement(tag);
    if (cls) e.className = cls;
    if (text != null) e.textContent = text;
    parent.appendChild(e);
    return e;
  };

  // The card's "Money in" rows: the hospital's own cost-report links, summed by the column just before it (program or
  // system), each with its share of the total. Grants are a different year and never enter these sums.
  // Returns {rows: [{id, value, kinds, share}], total, links}; share is a fraction of total.
  FS.cardMoney = (data, ccn, idx, tokens) => {
    const mine = data.links.filter((l) => l.flow === "cost_report" && String(l.ccn) === String(ccn));
    const progLevel = data.levels[1];
    const byProg = new Map();
    for (const l of mine) {
      const s = idx.get(l.source);
      if (!s || s.level !== progLevel) continue;
      const cur = byProg.get(l.source) || { value: 0, kinds: new Set() };
      cur.value += l.value;
      cur.kinds.add(l.kind);
      byProg.set(l.source, cur);
    }
    const order = FS.sortRule(progLevel, tokens);
    const keys = [...byProg.keys()].sort((a, b) => (Array.isArray(order) ? order.indexOf(a) - order.indexOf(b) : byProg.get(b).value - byProg.get(a).value));
    const total = keys.reduce((s, k) => s + byProg.get(k).value, 0);
    const rows = keys.map((k) => ({ id: k, value: byProg.get(k).value, kinds: byProg.get(k).kinds, share: total > 0 ? byProg.get(k).value / total : 0 }));
    return { rows, total, links: mine };
  };
  // "15.0%", with the decimals the token card.percent_decimals sets
  FS.fmtShare = (share, tokens) => (100 * share).toFixed(FS.tok("card.percent_decimals", tokens)) + "%";

  // The card's one table layout (.ctab): three fixed columns (label 38%, two values 31% each, so every card's columns
  // line up), an optional header row of column names (each with an optional muted second line), then rows of a label
  // (with an optional muted second line) and value cells. A value that answers once for the row spans both value
  // columns. A value the hospital lacks shows FS.DASH; a cell marked blank stays empty (a column that does not apply to
  // that row). Numbers are right-aligned and never wrap; a cell marked wrap holds words and may wrap.
  FS.DASH = "—";
  FS.cardTable = (parent, cls, head) => {
    const t = add(parent, "table", "ctab" + (cls ? " " + cls : ""));
    const cg = add(t, "colgroup");
    for (const w of ["38%", "31%", "31%"]) add(cg, "col").style.width = w;
    if (head) {
      const tr = add(add(t, "thead"), "tr");
      add(tr, "td");
      for (const [name, sub] of head) {
        const th = add(tr, "th", null, name);
        th.setAttribute("scope", "col");
        if (sub) add(th, "span", "sub", sub);
      }
    }
    const tb = add(t, "tbody");
    // label: the row's name; cells: [{text, loss, span, blank, wrap}]; sub: the label's muted second line
    const row = (label, cells, rowCls, sub) => {
      const tr = add(tb, "tr", rowCls || null);
      const th = add(tr, "th", null, label);
      th.setAttribute("scope", "row");
      if (sub) add(th, "span", "sub", sub);
      for (const c of cells) {
        const td = add(tr, "td", (c.wrap ? "txt" : "num") + (c.loss ? " loss" : ""), c.blank ? "" : c.text || FS.DASH);
        if (c.span) td.colSpan = c.span;
      }
      return tr;
    };
    // a heading row across the whole table, for a group of rows
    const group = (label, cols) => {
      const th = add(add(tb, "tr", "grp"), "th", null, label);
      th.setAttribute("scope", "colgroup");
      th.colSpan = cols;
      return th;
    };
    return { table: t, row, group };
  };

  // The card's profit table (phase 2's margin block, as rows): every hospital gets the same rows in the same order,
  // columns Latest year and Year before, each dated by its fiscal year end. Cells come from the shared margin words
  // (margin_words.js), so a figure reads the same as the chart's margin labels.
  //   Patient care / All income         operating and total margin, each year
  //   Profit only from outside money    "Yes, both years" / "Yes, latest year only" / "No"
  //   Profit only from extra Medicaid   only while the margins toggle is on (ctx.margins), with S-10 line 5 from the links
  //   Directed payment as other income  only for a hospital whose flag says so today
  //   With the Medicaid cut             only when ctx.cutAmount (dollars, set by the cut toggle) is a number
  FS.marginBlock = (body, node, ctx) => {
    const M = window.SCMargin;
    if (!M) return null;
    ctx = ctx || {};
    const ending = (d) => ({ text: d ? FS.fmtDate(String(d).slice(0, 10)) : "" });
    add(body, "h3", null, "Profit or loss");
    const T = FS.cardTable(body, "margin", [["Latest year"], ["Year before"]]);
    // a figure never wraps; "about broke even" (no number in it) may, so it fits the column
    const m = (v) => ({ text: M.cell(v), loss: M.cellLoss(v), wrap: !/\d/.test(M.cell(v)) && M.cell(v) !== "" });
    const hasPrior = !!node.prior_fy_end;
    T.row("Fiscal year ending", [ending(node.fy_end), ending(node.prior_fy_end)], "margin-year");
    T.row("Patient care", [m(node.operating_margin), m(hasPrior ? node.prior_operating_margin : null)], "margin-op");
    T.row("All income", [m(node.total_margin), m(hasPrior ? node.prior_total_margin : null)], "margin-tot",
      "adds investments, gifts, grants");
    T.row("Profit only from outside money", [{ text: M.outsideCell(node), span: 2 }], "margin-flag",
      "such as local tax support, grants or investment income");
    if (ctx.margins) {
      const h = ctx.supplemental && ctx.supplemental.has(node.id) ? { ...node, supplemental_medicaid: ctx.supplemental.get(node.id) } : node;
      T.row("Profit only from extra Medicaid", [{ text: M.medicaidCell(h), span: 2 }], "margin-flag margin-flag-medicaid",
        "patient care, latest year");
    }
    if (M.flagYears(node) && node.directed_payment_in_other_income) {
      T.row("Medicaid directed payment booked as other income", [{ text: "Yes", span: 2 }], "margin-directed");
    }
    if (typeof ctx.cutAmount === "number") {
      const a = M.afterCut(node, ctx.cutAmount) || {};
      T.group("With the Medicaid cut, latest year", 3);
      T.row("Medicaid cut", [{ text: "−" + FS.fmtMoney(ctx.cutAmount, ctx.tokens, true), span: 2 }], "margin-cut-amount",
        "taken out of Money in");
      T.row("Patient care", [m(a.operating_margin), { blank: true }], "margin-cut");
      T.row("All income", [m(a.total_margin), { blank: true }], "margin-cut");
    }
    return T.table;
  };

  // node: the leaf; links: every link of the data file; fields: the card field list
  FS.fillCard = (sheet, node, ctx) => {
    const { data, chart, fields, tokens, idx, ccn } = ctx;
    const body = sheet.querySelector(".sheet-body");
    body.textContent = "";
    sheet.querySelector(".sheet-title").textContent = node.label;
    const sub = [node.county, node.facility_type].filter(Boolean).join(" · ");
    add(body, "p", "sub", sub);

    // money into this leaf, by the column just before it (program or system), with each row's share
    const progLevel = data.levels[1];
    const money = FS.cardMoney(data, ccn, idx, tokens);
    const mine = money.links;
    const grants = data.links.filter((l) => l.flow === "grant" && (l.target === node.id || (node.system_id && l.system_id === node.system_id && idx.get(l.target) && idx.get(l.target).level !== progLevel)));
    if (money.rows.length) {
      add(body, "h3", null, "Money in");
      const dl = add(body, "dl", "money");
      const fy = FS.fyRange(mine);
      if (fy.max) {
        const yr = add(dl, "div", "frow money-year");
        add(yr, "dt", null, "Fiscal year ending");
        add(yr, "dd", "num", FS.fmtDate(fy.max));
      }
      for (const r of money.rows) {
        const row = add(dl, "div", "mrow");
        const dt = add(row, "dt");
        const sw = add(dt, "i", "sw");
        sw.style.background = FS.nodeColor(idx.get(r.id), tokens);
        add(dt, "span", null, idx.get(r.id).label);
        const dd = add(row, "dd");
        add(dd, "span", "num", FS.fmtMoney(r.value, tokens, true));
        add(dd, "span", "num pct", FS.fmtShare(r.share, tokens));
        for (const kd of r.kinds) if (kd !== "reported") add(dd, "span", "kind k-" + kd, kd);
      }
      const row = add(dl, "div", "mrow total");
      add(row, "dt", null, "Total");
      const tdd = add(row, "dd");
      add(tdd, "span", "num", FS.fmtMoney(money.total, tokens, true));
      add(tdd, "span", "num pct", money.total > 0 ? "100%" : "");
      // a hospital's own note (flows/curated/other_income_notes.json), once, with its sources
      const noted = mine.find((l) => l.note);
      if (noted) {
        const p = add(body, "p", "note", noted.note);
        const srcs = (noted.source_ref && noted.source_ref.note_sources) || [];
        srcs.forEach((s, i) => {
          p.appendChild(document.createTextNode(i ? ", " : " Sources: "));
          const a = add(p, "a", null, String(i + 1));
          a.href = s.url;
          a.title = s.what;
          a.rel = "noopener";
          a.target = "_blank";
        });
        if (srcs.length) p.appendChild(document.createTextNode("."));
      }
    }
    // grants: a different year from the cost report, so their own rows (amount, fiscal year end, and who got it when the
    // award went to the whole system)
    if (grants.length) {
      add(body, "h3", null, "Grants");
      const G = FS.cardTable(body, "grants");
      for (const g of grants) {
        const sys = g.system_id && idx.get(g.system_id);
        const gs = idx.get(g.source) || { label: "" };
        const name = gs.level === progLevel ? gs.label : `Grant from ${gs.label}`;
        const tr = G.row(name, [{ text: FS.grantAmount(g, tokens, true), span: 2 }], "grant");
        G.row("Fiscal year ending", [{ text: FS.fmtDate(g.fiscal_year_end), span: 2 }], "grant-year");
        if (sys && g.target !== node.id) G.row("Awarded to", [{ text: `${sys.label}, as a whole system`, span: 2, wrap: true }], "grant-to");
        if (g.source_ref && g.source_ref.url) {
          const a = add(add(tr.children[0], "span", "sub"), "a", null, "Source");
          a.href = g.source_ref.url;
          a.rel = "noopener";
          a.target = "_blank";
        }
      }
    }

    FS.marginBlock(body, node, ctx);

    // the shared field list, in the token's order
    const order = FS.tok("card.field_order", tokens) || [];
    const sorted = [...fields].sort((a, b) => {
      const ia = order.indexOf(a.key);
      const ib = order.indexOf(b.key);
      return (ia < 0 ? 1e6 : ia) - (ib < 0 ? 1e6 : ib);
    });
    // fy_end stays in the field list so the node carries it, but the money and profit tables already show it
    const shown = sorted.filter((f) => f.key !== "fy_end" && !(f.key === "name" && (node.name || node.label) === node.label));
    if (shown.length) {
      add(body, "h3", null, "About this hospital");
      const dl = add(body, "dl", "facts");
      for (const f of shown) {
        const row = add(dl, "div", "frow");
        add(row, "dt", null, f.label);
        const v = node[f.key] !== undefined ? node[f.key] : node.card ? node.card[f.key] : undefined;
        add(row, "dd", null, fmtField(v, f.format, tokens));
      }
    }

    // where the numbers come from
    const ref = (mine.find((l) => l.source_ref && l.source_ref.rpt_rec_num != null) || {}).source_ref;
    const src = (chart.sources || [])[0];
    if (ref || src) {
      add(body, "h3", null, "Source");
      const p = add(body, "p", "src");
      if (ref) p.appendChild(document.createTextNode(`Medicare cost report ${ref.rpt_rec_num}${ccn ? ", provider " + ccn : ""}. `));
      if (src) {
        const a = add(p, "a", null, src.name);
        a.href = src.url;
        a.rel = "noopener";
        a.target = "_blank";
      }
    }
  };

  FS.openSheet = (sheet, focus) => {
    sheet.hidden = false;
    sheet.querySelector(".sheet-body").scrollTop = 0;
    if (focus) sheet.querySelector(".sheet-close").focus({ preventScroll: true });
  };
  FS.closeSheet = (sheet) => {
    sheet.hidden = true;
  };
})();

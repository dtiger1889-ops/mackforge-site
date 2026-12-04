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
    if (format === "yesno") return v === true || v === "yes" || v === "Yes" || v === 1 ? "Yes" : "No";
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

  // The card's margin block (phase 2, P1), in this order: the latest year in the shared words (margin_words.js, the same
  // sentence the map's card says), its year, the year before, then the places phase 2's other packages fill:
  //   .margin-flag  the outside-money flag sentence, shown with the margins toggle off too (P2 adds the second mark's line)
  //   .margin-cut   the "With the cut" sentence, only when ctx.cutAmount (dollars, set by P3's toggle) is a number
  // Missing figures leave their line out; a hospital with no margin at all gets no block.
  FS.marginBlock = (body, node, ctx) => {
    const M = window.SCMargin;
    const latest = M ? M.line(node) : "";
    if (!latest) return null;
    add(body, "h3", null, "Profit margin");
    const box = add(body, "div", "margin");
    add(box, "p", "margin-latest", latest);
    if (node.fy_end) add(box, "p", "muted margin-year", `Year ending ${FS.fmtDate(String(node.fy_end).slice(0, 10))}.`);
    const prior = M.priorLine(node);
    if (prior) add(box, "p", "muted margin-prior", prior);
    const flag = M.flag(node);
    if (flag) add(box, "p", "margin-flag", flag);
    // D6: the second mark's sentence, only while the margins toggle is on (ctx.margins) and with S-10 line 5 from the links
    if (ctx && ctx.margins) {
      const h = ctx.supplemental && ctx.supplemental.has(node.id) ? { ...node, supplemental_medicaid: ctx.supplemental.get(node.id) } : node;
      const second = M.supplementalFlag(h);
      if (second) add(box, "p", "margin-flag margin-flag-medicaid", second);
    }
    const cut = ctx && typeof ctx.cutAmount === "number" ? M.cutLine(node, ctx.cutAmount) : "";
    if (cut) add(box, "p", "margin-cut", cut);
    return box;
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
      const fy = FS.fyRange(mine);
      if (fy.max) add(body, "p", "muted", `Fiscal year ending ${FS.fmtDate(fy.max)}.`);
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
    for (const g of grants) {
      const sys = g.system_id && idx.get(g.system_id);
      const p = add(body, "p", "grant");
      const gs = idx.get(g.source) || { label: "" };
      const name = gs.level === progLevel ? gs.label : `Grant from ${gs.label}`;
      p.textContent = `${name}: ${FS.grantAmount(g, tokens, true)}, fiscal year ending ${FS.fmtDate(g.fiscal_year_end)}` +
        (sys && g.target !== node.id ? `, awarded to ${sys.label} as a whole system.` : ".");
      if (g.source_ref && g.source_ref.url) {
        p.appendChild(document.createTextNode(" "));
        const a = add(p, "a", null, "Source");
        a.href = g.source_ref.url;
        a.rel = "noopener";
        a.target = "_blank";
      }
    }

    if (ctx && typeof ctx.cutAmount === "number") {
      add(body, "p", "cut-amount", `The money above has an estimated ${FS.fmtMoney(ctx.cutAmount, tokens, true)} of supplemental Medicaid taken out, as if the cut were already in place. It does not predict what this hospital will get.`);
    }
    FS.marginBlock(body, node, ctx);

    // the shared field list, in the token's order
    const order = FS.tok("card.field_order", tokens) || [];
    const sorted = [...fields].sort((a, b) => {
      const ia = order.indexOf(a.key);
      const ib = order.indexOf(b.key);
      return (ia < 0 ? 1e6 : ia) - (ib < 0 ? 1e6 : ib);
    });
    const shown = sorted.filter((f) => !(f.key === "name" && (node.name || node.label) === node.label));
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

// The words for a hospital's profit margin, shared by the federal data map and the funding chart so the two never
// word a margin differently. Loaded as a plain script before the page's
// own code; both build scripts ship it. Pure functions of one hospital record, no page code.
//
// A hospital record carries (names as in the hospital master CSV): operating_margin (patient-care margin),
// total_margin (all-income margin), fy_end, prior_fy_end, prior_operating_margin, prior_total_margin, and for the cut
// and the second flag: net_patient_revenue, total_operating_expenses, total_other_income, net_income and, from the
// chart's links, supplemental_medicaid (S-10 line 5, dollars). The map's `money` field, when present, keeps
// hospitals with no cost report of their own out of every sentence.
(() => {
  "use strict";
  const SCMargin = {};

  const MONTHS = ["Jan.", "Feb.", "March", "April", "May", "June", "July", "Aug.", "Sept.", "Oct.", "Nov.", "Dec."];
  SCMargin.date = (iso) => {
    const m = /^(\d{4})-(\d{2})-(\d{2})/.exec(iso || "");
    return m ? MONTHS[+m[2] - 1] + " " + +m[3] + ", " + m[1] : "";
  };

  const cap = (s) => s.charAt(0).toUpperCase() + s.slice(1);
  const pc = (m) => Math.round(Math.abs(m) * 100);
  // the margin named: "29% profit", "5% loss", "about broke even"
  const say = (m) => (pc(m) === 0 ? "about broke even" : pc(m) + "% " + (m > 0 ? "profit" : "loss"));
  // then what it means in dollars
  const mean = (m, base) => (pc(m) === 0 ? "it spent about what " + base
    : m > 0 ? "of every $100 " + base + ", $" + pc(m) + " was left after paying its costs"
      : "for every $100 " + base + ", it spent $" + (100 + pc(m)));
  const has = (v) => v != null && !Number.isNaN(v);
  const noReport = (h) => h.money === "no_report" || h.money === "shared_number";

  // Latest year, said once: the patient-care figure (operating margin) and the all-income figure (total margin, adding
  // investments, gifts and grants) are both shown only when they round differently.
  SCMargin.line = (h) => {
    if (noReport(h)) return "";
    const op = h.operating_margin, tot = h.total_margin;
    if (!has(op) && !has(tot)) return "";
    if (!has(tot)) return "On patient care: " + say(op) + ". " + cap(mean(op, "patient care brought in")) + ".";
    if (!has(op) || say(op) === say(tot)) return cap(say(tot)) + ". " + cap(mean(tot, "it took in")) + ".";
    return "On patient care: " + say(op) + " (" + mean(op, "patient care brought in") + "). Counting its other income too " +
      "(investments, gifts, grants): " + say(tot) + ".";
  };

  // The year before, short. "" when the cost report has no earlier year (never "0%").
  SCMargin.priorLine = (h) => {
    if (noReport(h) || !h.prior_fy_end) return "";
    const op = h.prior_operating_margin, tot = h.prior_total_margin;
    if (!has(op) && !has(tot)) return "";
    let s;
    if (!has(tot)) s = "patient care " + say(op);
    else if (!has(op) || say(op) === say(tot)) s = say(tot);
    else s = "patient care " + say(op) + ", counting other income too " + say(tot);
    return "Year before (ending " + SCMargin.date(h.prior_fy_end) + "): " + s + ".";
  };

  // Profit only from outside patient care: patient-care margin at or below zero and all-income margin above zero in
  // the latest year. Returns "both", "latest" or "" (not flagged). A hospital with no prior year is judged on the latest.
  SCMargin.flagYears = (h) => {
    if (noReport(h)) return "";
    if (!(has(h.operating_margin) && has(h.total_margin) && h.operating_margin <= 0 && h.total_margin > 0)) return "";
    const p = h.prior_operating_margin, t = h.prior_total_margin;
    return has(p) && has(t) && p <= 0 && t > 0 ? "both" : "latest";
  };

  SCMargin.flag = (h) => {
    const y = SCMargin.flagYears(h);
    if (!y) return "";
    return "In the black only because of money from outside patient care, such as local tax support, grants or investment " +
      "income. Patient care alone did not make money, but all income did (" + (y === "both" ? "both years" : "latest year only") + ")." +
      (h.directed_payment_in_other_income ? " Its Medicaid directed payment is booked as other income." : "");
  };

  // Profit on patient care only because of supplemental Medicaid (S-10 line 5, sitting inside patient revenue): the
  // patient-care margin is above zero but at or below zero with line 5 taken out. Needs h.supplemental_medicaid > 0.
  SCMargin.supplementalMargin = (h) => {
    const sup = h.supplemental_medicaid;
    if (!(has(sup) && sup > 0 && has(h.net_patient_revenue) && has(h.total_operating_expenses))) return null;
    const rev = h.net_patient_revenue - sup;
    return rev > 0 ? (rev - h.total_operating_expenses) / rev : null;
  };
  SCMargin.supplementalFlag = (h) => {
    if (noReport(h) || !has(h.operating_margin) || h.operating_margin <= 0) return "";
    const m = SCMargin.supplementalMargin(h);
    return m !== null && m <= 0
      ? "Made money on patient care only because of extra Medicaid payments. Without them it would not have made money on patient care."
      : "";
  };

  // The funding chart's "Show profit margins" toggle (P2). The label form: the all-income margin in a few words
  // ("11% profit", "4% loss"), the patient-care margin when the hospital has no all-income one; "" with neither.
  SCMargin.short = (h) => {
    if (noReport(h)) return "";
    const m = has(h.total_margin) ? h.total_margin : has(h.operating_margin) ? h.operating_margin : null;
    return m === null ? "" : say(m);
  };
  // Does the short form name a loss (the page colors it and always keeps the word)?
  SCMargin.isLoss = (h) => {
    const m = has(h.total_margin) ? h.total_margin : has(h.operating_margin) ? h.operating_margin : null;
    return !noReport(h) && m !== null && m < 0 && pc(m) > 0;
  };
  // The mark a hospital carries: "outside" (profit only from money outside patient care), "medicaid" (patient-care
  // profit only because of S-10 line 5) or "". The two never overlap: the first needs a patient-care margin at or
  // below zero, the second one above zero.
  SCMargin.markKind = (h) => (SCMargin.flagYears(h) ? "outside" : SCMargin.supplementalFlag(h) ? "medicaid" : "");
  // The key entry for each mark, and the table's words
  SCMargin.markWords = {
    outside: "Profit only from money outside patient care, such as local tax support, grants or investment income",
    medicaid: "Patient care made money only because of extra Medicaid payments",
  };
  SCMargin.outsideCell = (h) => {
    if (noReport(h) || !has(h.operating_margin) || !has(h.total_margin)) return "";
    const y = SCMargin.flagYears(h);
    return y === "both" ? "Yes, both years" : y === "latest" ? "Yes, latest year only" : "No";
  };
  SCMargin.medicaidCell = (h) => {
    if (noReport(h) || !has(h.operating_margin)) return "";
    return SCMargin.supplementalFlag(h) ? "Yes" : "No";
  };

  // The margins with the Medicaid cut taken out (P3). cut: dollars. Net patient revenue minus the cut must stay above
  // zero, else "" (no margin is printed).
  SCMargin.afterCut = (h, cut) => {
    if (!(has(cut) && has(h.net_patient_revenue) && has(h.total_operating_expenses))) return null;
    const rev = h.net_patient_revenue - cut;
    if (rev <= 0) return null;
    const op = (rev - h.total_operating_expenses) / rev;
    let tot = null;
    if (has(h.net_income) && has(h.total_other_income)) {
      const base = h.net_patient_revenue + h.total_other_income - cut;
      if (base > 0) tot = (h.net_income - cut) / base;
    }
    return { operating_margin: op, total_margin: tot };
  };
  // A hospital that made money on all income in its report and loses money on it with the cut taken out (P3's "falls
  // into a loss" mark, drawn only while the cut and margins toggles are both on).
  SCMargin.fallsIntoLoss = (h, cut) => {
    if (noReport(h) || !has(h.total_margin) || h.total_margin <= 0) return false;
    const a = SCMargin.afterCut(h, cut);
    return !!a && a.total_margin !== null && a.total_margin < 0;
  };
  SCMargin.markWords.falls = "Falls into a loss with the Medicaid cut";

  // Table cells for the funding chart's card: one margin in a few words ("29% profit", "5% loss", "about broke even"),
  // "" when the figure is missing; and whether that cell names a loss (the page colors it and keeps the word).
  SCMargin.cell = (m) => (has(m) ? say(m) : "");
  SCMargin.cellLoss = (m) => has(m) && m < 0 && pc(m) > 0;
  SCMargin.cutLine = (h, cut) => {
    const a = SCMargin.afterCut(h, cut);
    if (!a) return "";
    return "With the cut: patient care " + say(a.operating_margin) +
      (a.total_margin === null ? "" : ", counting other income too " + say(a.total_margin)) + ".";
  };

  window.SCMargin = SCMargin;
})();

// Project-only preview of the expense actions exposed by Cutroom's workspace menu.
// Private data stays outside both the editor payload and Portal's general view.
export function projectCosts(c, x) {
  const { p, d, u, scope, manager } = c;
  const require = (
    v,
    message = "Only project managers may review expenses.",
    status = 403,
  ) => {
    if (!v) throw Object.assign(Error(message), { status });
  };
  const ledger = d.studio?.costs?.[p.id] || {
    rows: [],
    history: [],
    receipts: {},
    revision: 0,
  };
  const { op, id, price, kind, qty, token, receipt } = x;
  const read = op === "read" || op === "receipt";
  require(manager || op === "submit" || op === "undo");
  require(!x.scope || x.scope === scope, "Use this project’s budget.");
  const row = ledger.rows.find((r) => r.id === id);
  if (read) {
    if (op === "read")
      return {
        local42: true,
        setup: true,
        admin: false,
        scope,
        revision: ledger.revision,
        rows: ledger.rows,
        rates: [],
        grants: [],
      };
    require(row?.receipt && ledger.receipts[id], "Receipt unavailable.", 404);
    return { receipt: ledger.receipts[id] };
  }
  require(typeof token === "string" &&
    token.length > 0, "Missing operation.", 400);
  if (op !== "submit")
    require(x.revision ===
      ledger.revision, "Budget changed. Reopen it first.", 409);
  const before = structuredClone(ledger.rows);
  if (op === "undo") {
    const last = ledger.history.at(-1);
    require(last &&
      last.actor === u &&
      last.token === token, "Only your last change can be undone.");
    ledger.rows = ledger.history.pop().before;
  } else {
    if (op === "submit" || op === "labor") {
      const item = String(x.item || "").trim(),
        date = String(x.date || "");
      require(item &&
        /^\d{4}-\d\d-\d\d$/.test(date) &&
        Number.isFinite(qty) &&
        qty > 0, "Enter the item, date and quantity.", 400);
      const entry = {
        id: crypto.randomUUID(),
        by: c.v.people[u].name,
        scope,
        date,
        item,
        kind,
        qty,
      };
      if (op === "submit") {
        require(["Item", "Service"].includes(kind) &&
          Number.isFinite(price * qty) &&
          Number.isFinite(price) &&
          price >= 0, "Check price.", 400);
        require(!receipt ||
          (receipt.length <= 1800000 &&
            /^data:image\/(jpeg|png|webp);base64,[A-Za-z0-9+/=]+$/.test(
              receipt,
            )), "Check receipt image.", 400);
        if (receipt) ledger.receipts[entry.id] = receipt;
        Object.assign(entry, {
          price,
          pending: true,
          receipt: !!receipt,
          request: x.request === true,
        });
      } else
        require(["Hours", "Days"].includes(kind) &&
          c.members.some(
            (m) => m.name === item,
          ), "Choose a project member and unit.", 400);
      ledger.rows.push(entry);
    } else if (op === "remove" && row)
      ledger.rows = ledger.rows.filter((r) => r !== row);
    else if (row?.pending && ["approve", "decline"].includes(op))
      Object.assign(row, { pending: false, declined: op === "decline" });
    else require(false, "Unknown project budget action.", 400);
    ledger.history = [
      ...ledger.history.slice(-11),
      { before, actor: u, token },
    ];
  }
  const keep = new Set(
    [...ledger.rows, ...ledger.history.flatMap((h) => h.before)].map(
      (r) => r.id,
    ),
  );
  for (const key of Object.keys(ledger.receipts))
    if (!keep.has(key)) delete ledger.receipts[key];
  ledger.revision++;
  ((d.studio ??= {}).costs ??= {})[p.id] = ledger;
  d.rev++;
  return { revision: ledger.revision };
}

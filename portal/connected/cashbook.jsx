import { useState } from "react";
import { Btn, Field } from "../form-controls";
import { accessProblem, usePortalSession } from "../session-ui";
import { useCommand } from "./tasks";

export function Export({ initial, format = "CSV" }) {
  const { client } = usePortalSession();
  const [job, show] = useState(initial);
  const [error, warn] = useState("");
  async function check() {
    try {
      show(await client.getExport(job.id));
      warn("");
    } catch (e) {
      warn(accessProblem(e));
    }
  }
  return (
    <div className="row wrap">
      {job.state === "ready" ? (
        <a
          download
          href={
            "/api/v1/files/" +
            job.file_id +
            "/versions/" +
            job.version_id +
            "/content"
          }
        >
          Download {format}
        </a>
      ) : (
        <span role="status">Export {job.state}</span>
      )}
      {job.state === "queued" && <Btn onClick={check}>Check export</Btn>}
      {error && <p role="alert">{error}</p>}
    </div>
  );
}

export function Cashbook({ initial, refresh }) {
  const { client } = usePortalSession();
  const [book, setBook] = useState(initial);
  const [filter, setFilter] = useState({});
  const [busy, wait] = useState(false);
  const [form, select] = useState(null);
  const [error, warn] = useState("");
  const [job, setJob] = useState(null);
  const { submit, notice, blocked } = useCommand((result) => {
    if (form === "export") {
      select(null);
      setJob(result);
    } else refresh();
  });
  const disabled = busy || blocked;
  async function query(filters, more = false) {
    if (disabled) return;
    wait(true);
    warn("");
    try {
      const result = await client.getCashbook({
        ...filters,
        cursor: more ? book.next_cursor : undefined,
      });
      if (more && book.version !== result.version) {
        warn("The journal changed. Apply the filters again.");
        return;
      }
      if (more) result.entries = [...book.entries, ...result.entries];
      setBook(result);
      setFilter(filters);
      setJob(null);
    } catch (e) {
      warn(accessProblem(e));
    } finally {
      wait(false);
    }
  }
  function save(event) {
    event.preventDefault();
    const values = Object.fromEntries(new FormData(event.currentTarget));
    const body = { ...values, base_version: book.version };
    if (form !== "new")
      event.currentTarget.elements.current_password.value = "";
    submit((options) =>
      form === "new"
        ? client.postCashEntry(body, options)
        : form === "export"
          ? client.exportCashbook(
              { ...body, ...filter, format: "csv" },
              options,
            )
          : client.voidCashEntry(form.id, body, options),
    );
  }
  return (
    <>
      <h1>Accounts</h1>
      <div className="connectedPhaseRow">
        <strong>Balance · BDT {book.balance}</strong>
        <span>Income · {book.income}</span>
        <span>Expenses · {book.expenses}</span>
      </div>
      {form ? (
        <form key={form.id || form} className="stack" onSubmit={save}>
          <h2>
            {form === "new"
              ? "New entry"
              : form === "export"
                ? "Export matching entries"
                : "Void entry " + form.number}
          </h2>
          {form === "new" ? (
            <>
              <Field label="Date">
                <input
                  required
                  name="entry_date"
                  type="date"
                  defaultValue={book.business_date}
                  max={book.business_date}
                />
              </Field>
              <Field label="Type">
                <select name="kind">
                  <option>Income</option>
                  <option>Expense</option>
                </select>
              </Field>
              <Field label="Category">
                <input required name="category" maxLength={52} />
              </Field>
              <Field label="Description">
                <input required name="note" maxLength={160} />
              </Field>
              <Field label="Amount (BDT)">
                <input
                  inputMode="decimal"
                  required
                  name="amount"
                  placeholder="0.00"
                />
              </Field>
            </>
          ) : (
            <>
              {form === "export" ? (
                <p>
                  This CSV includes all pages of the applied filters, including
                  voided rows. It expires in one hour or when this session ends.
                </p>
              ) : (
                <>
                  <p>
                    {form.kind} · BDT {form.amount} · {form.note}
                  </p>
                  <Field label="Reason">
                    <input required name="reason" maxLength={160} />
                  </Field>
                </>
              )}
              <Field label="Current password">
                <input
                  required
                  type="password"
                  name="current_password"
                  autoComplete="current-password"
                />
              </Field>
            </>
          )}
          <div className="row wrap">
            <Btn type="submit" className="primary" disabled={disabled}>
              {form === "new"
                ? "Post entry"
                : form === "export"
                  ? "Prepare export"
                  : "Confirm void"}
            </Btn>
            <Btn disabled={disabled} onClick={() => select(null)}>
              Cancel
            </Btn>
          </div>
        </form>
      ) : (
        <div className="row wrap">
          <Btn
            className="primary"
            disabled={disabled}
            onClick={() => select("new")}
          >
            New entry
          </Btn>
          <Btn
            disabled={disabled || !book.entries.length}
            onClick={() => select("export")}
          >
            Export CSV
          </Btn>
        </div>
      )}
      {notice}
      {job && <Export key={job.id} initial={job} />}
      <form
        className="row wrap"
        onSubmit={(event) => {
          event.preventDefault();
          if (!form)
            query(
              Object.fromEntries(
                [...new FormData(event.currentTarget)].filter(([, v]) => v),
              ),
            );
        }}
      >
        <Field label="From">
          <input name="start" type="date" disabled={!!form} />
        </Field>
        <Field label="Through">
          <input name="end" type="date" disabled={!!form} />
        </Field>
        <Field label="Match category">
          <input name="category" maxLength={52} disabled={!!form} />
        </Field>
        <Field label="Entry type">
          <select name="kind" disabled={!!form}>
            <option value="">All</option>
            <option>Income</option>
            <option>Expense</option>
          </select>
        </Field>
        <Btn type="submit" disabled={disabled || !!form}>
          Apply filters
        </Btn>
      </form>
      <p>
        {Object.values(filter).length
          ? "Applied filters · " + Object.values(filter).join(" · ")
          : "All entries"}{" "}
        · Totals exclude voids
      </p>
      {error && <p role="alert">{error}</p>}
      <div className="connectedList">
        {book.entries.map((e) => (
          <div key={e.id}>
            <span>
              {e.entry_date} · #{e.number} · {e.category}
            </span>
            <strong>{e.note}</strong>
            <span>
              {e.kind} · BDT {e.amount}
            </span>
            {e.voided_at ? (
              <span>Voided · {e.reason}</span>
            ) : (
              <Btn
                disabled={disabled || !!form}
                label={"Void entry " + e.number}
                onClick={() => select(e)}
              >
                Void
              </Btn>
            )}
          </div>
        ))}
      </div>
      {!book.entries.length && <p>No matching entries.</p>}
      {book.next_cursor && (
        <Btn disabled={disabled || !!form} onClick={() => query(filter, true)}>
          More entries
        </Btn>
      )}
    </>
  );
}

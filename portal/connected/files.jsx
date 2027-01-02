import { useEffect, useRef, useState } from "react";
import { usePortalSession, ConfirmChange } from "../khp3";
import { Btn, Field } from "../form-controls";
import { accessProblem } from "../session-ui";
import { allPages } from "./client.mjs";
import { VerificationJob } from "./status";
import { Library, Versions } from "./library";
import { ImageSequences } from "./image-sequences";

async function matches(file, upload) {
  if (file.size !== upload.length) return false;
  for (const part of upload.parts) {
    const bytes = await file
      .slice(part.start, part.start + part.length)
      .arrayBuffer();
    const digest = await crypto.subtle.digest("SHA-256", bytes);
    if (
      Array.from(new Uint8Array(digest), (x) =>
        x.toString(16).padStart(2, "0"),
      ).join("") !== part.sha256
    )
      return false;
  }
  return true;
}

export function FileAccess({ project, people, refresh }) {
  const { client, session } = usePortalSession();
  const [review, show] = useState(null);
  const [error, warn] = useState("");
  const [person, choose] = useState("");
  async function change(upload) {
    try {
      const org = await client.getOrganization();
      show(
        await client.previewAccess({
          kind: "entry.grants",
          base_version: org.version,
          project_id: project.id,
          person_id: person,
          upload,
        }),
      );
    } catch (e) {
      warn(accessProblem(e));
    }
  }
  return (
    <details>
      <summary>Upload permissions</summary>
      {review ? (
        <ConfirmChange
          review={review}
          back={() => show(null)}
          complete={refresh}
          confirm={(body, options) =>
            client.confirmAccess(review.review_id, body, options)
          }
        />
      ) : (
        <div className="row wrap">
          <Field label="Member">
            <select value={person} onChange={(e) => choose(e.target.value)}>
              <option value="">Choose a member</option>
              {people.map((p) => (
                <option key={p.id} value={p.id}>
                  {p.display_name}
                </option>
              ))}
            </select>
          </Field>
          <Btn
            disabled={!person || person === session.person_id}
            onClick={() => change(true)}
          >
            Allow uploads
          </Btn>
          <Btn disabled={!person} onClick={() => change(false)}>
            Remove upload access
          </Btn>
        </div>
      )}
      {error && <p role="alert">{error}</p>}
    </details>
  );
}

export function Files({
  space,
  canUpload = true,
  receipts = false,
  evidence = false,
}) {
  const { client } = usePortalSession();
  const purpose = evidence ? "evidence" : receipts ? "receipt" : "file";
  const [list, show] = useState(null);
  const [current, progress] = useState(null);
  const [revision, update] = useState(0);
  const [busy, working] = useState(false);
  const [error, warn] = useState("");
  const control = useRef(null);
  const refresh = () => update((n) => n + 1);
  useEffect(() => () => control.current?.abort(), []);
  useEffect(() => {
    const controller = new AbortController();
    const signal = controller.signal;
    Promise.all([
      purpose === "file"
        ? allPages(client.listResources, { space_id: space }, signal)
        : [],
      allPages(client.listTransfers, {}, signal),
    ])
      .then(([files, uploads]) => {
        if (!signal.aborted)
          show({
            files,
            ready: uploads.filter(
              (u) =>
                u.space_id === space &&
                u.purpose === purpose &&
                u.state === "published" &&
                !u.attached,
            ),
            uploads: uploads.filter(
              (u) =>
                u.space_id === space &&
                u.purpose === purpose &&
                !["published", "canceled"].includes(u.state),
            ),
          });
      })
      .catch((e) => {
        if (!signal.aborted) {
          show(null);
          warn(accessProblem(e));
        }
      });
    return () => controller.abort();
  }, [client, space, revision, purpose]);

  async function upload(file, resume, existing) {
    if (busy || !file) return;
    warn("");
    if (!file.size || file.size > 2000000000)
      return warn("Choose a nonempty file up to 2 GB.");
    working(true);
    const controller = new AbortController();
    control.current = controller;
    const signal = controller.signal;
    try {
      const transfer = resume
        ? await client.getUpload(resume.id, { signal })
        : await client.startUpload(
            {
              purpose,
              space_id: space,
              name: existing?.name || file.name,
              length: file.size,
              media_type: file.type || "application/octet-stream",
              file_id: existing?.id,
              expected_head: existing?.head,
            },
            { signal },
          );
      if (!(await matches(file, transfer)))
        return warn(
          "The selected file differs from the accepted parts. Choose the original file.",
        );
      let offset = transfer.offset;
      let errors = 0;
      progress({ ...transfer, offset });
      while (offset < file.size) {
        signal.throwIfAborted();
        const chunk = file.slice(offset, offset + (errors ? 262144 : 1048576));
        try {
          const accepted = await client.part(
            transfer.id,
            offset,
            chunk,
            signal,
          );
          if (accepted !== offset + chunk.size) throw new Error();
          offset = accepted;
          errors = 0;
        } catch (e) {
          if (
            signal.aborted ||
            errors >= 5 ||
            (e.status && ![408, 409, 429, 503].includes(e.status))
          )
            throw e;
          const delay = Math.max(2 ** errors++, Number(e.retryAfter) || 0);
          await new Promise((resolve) =>
            setTimeout(resolve, delay * 1000 + Math.random() * 300),
          );
          signal.throwIfAborted();
          const latest = await client.getUpload(transfer.id, { signal });
          if (!(await matches(file, latest)))
            return warn(
              "The accepted upload changed. Check the original file.",
            );
          offset = latest.offset;
        }
        progress({ ...transfer, offset });
      }
      const ready = await client.getUpload(transfer.id, { signal });
      await client.completeUpload(
        transfer.id,
        { base_version: ready.version },
        { signal },
      );
    } catch (e) {
      if (!signal.aborted)
        warn(
          e.code === "head_changed"
            ? "That name is in use. Add a version or choose a different name."
            : accessProblem(e),
        );
    } finally {
      working(false);
      progress(null);
      refresh();
    }
  }
  async function cancel(u) {
    try {
      await client.cancelUpload(u.id, { base_version: u.version });
      refresh();
    } catch (e) {
      warn(accessProblem(e));
    }
  }
  const pick = (title, resume, existing) => (
    <Field label={title}>
      <input
        type="file"
        disabled={busy}
        onChange={(e) => {
          const file = e.target.files[0];
          e.target.value = "";
          upload(file, resume, existing);
        }}
      />
    </Field>
  );
  return (
    <div className="stack">
      <div className="connectedHead">
        <h2>
          {evidence
            ? "Private evidence"
            : receipts
              ? "Private receipts"
              : "Files"}
        </h2>
        <Btn disabled={busy} onClick={refresh}>
          {evidence
            ? "Refresh evidence"
            : receipts
              ? "Refresh receipts"
              : "Refresh files"}
        </Btn>
      </div>
      {error && <p role="alert">{error}</p>}
      {canUpload &&
        pick(
          evidence
            ? "Upload evidence"
            : receipts
              ? "Upload a receipt"
              : "Upload a file",
        )}
      {current && (
        <div role="status" className="row wrap">
          <progress value={current.offset} max={current.length} />
          {current.offset} of {current.length} bytes
          <Btn onClick={() => control.current.abort()}>Pause</Btn>
        </div>
      )}
      {!list ? (
        <p>Loading files…</p>
      ) : (
        <>
          {list.uploads.map((u) => (
            <div key={u.id} className="stack">
              <strong>
                {u.name} ·{" "}
                {u.state === "verifying"
                  ? "Waiting for verification"
                  : u.failure || u.state}
              </strong>
              {u.state === "receiving" && pick("Resume with original file", u)}
              {u.state === "verifying" && <VerificationJob id={u.id} />}
              {u.state !== "failed" && (
                <Btn disabled={busy} onClick={() => cancel(u)}>
                  Cancel transfer
                </Btn>
              )}
            </div>
          ))}
          {(receipts || evidence) &&
            list.ready.map((item) => (
              <label key={item.id}>
                <input
                  type="checkbox"
                  name={evidence ? "evidence_versions" : "receipt_versions"}
                  value={item.version_id}
                />
                Attach {item.name}
              </label>
            ))}
          {!evidence && !receipts && !list.files.length && (
            <p>No files available.</p>
          )}
          {!evidence && !receipts && (
            <ImageSequences
              key={"images" + space}
              space={space}
              files={list.files}
              canUpload={canUpload}
            />
          )}
          {!evidence && !receipts && (
            <Library
              key={space}
              files={list.files}
              space={space}
              canUpload={canUpload}
            />
          )}
          {list.files.length > 0 && (
            <p>
              Original attachments may contain material that the scanner cannot
              inspect. Only open files you trust.
            </p>
          )}
          {list.files.map((file) => (
            <div className="stack" key={file.id}>
              <a
                href={
                  "/api/v1/files/" +
                  file.id +
                  "/versions/" +
                  file.head +
                  "/content"
                }
                download
              >
                {file.name}
              </a>
              <Versions file={file} />
              {canUpload && (
                <details>
                  <summary>Add version</summary>
                  {pick("New version of " + file.name, null, file)}
                </details>
              )}
            </div>
          ))}
        </>
      )}
    </div>
  );
}

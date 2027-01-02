import { useState } from "react";
import { X } from "lucide-react";
import { Btn, Field, Select } from "./form-controls";
import { ChoicePicker } from "./choice-picker";

// Only these fields belong to the create command. Production setup lives in settings.
export function ProjectCreateForm({
  parents,
  root,
  initialParent,
  choices,
  departments,
  busy,
  onCreate,
  onParent,
  loadChoices,
  loading = false,
  blocked = false,
}) {
  const [name, setName] = useState("");
  const [parent, setParent] = useState(initialParent);
  const [description, describe] = useState("");
  const [selected, select] = useState([]);
  const destination = parent ? parents.some(([id]) => id === parent) : root;
  const labels = new Map(choices);
  const unavailable = selected.some((key) => !labels.has(key));
  const assign = departments ? "Assign people or departments" : "Assign people";
  const canCreate =
    name.trim() && destination && !unavailable && !busy && !blocked;
  function submit(event) {
    event.preventDefault();
    if (!canCreate) return;
    onCreate({
      name: name.trim(),
      parent_id: parent || null,
      description: description.trim(),
      person_ids: selected
        .filter((key) => key.startsWith("user:"))
        .map((key) => key.slice(5)),
      department_ids: selected
        .filter((key) => key.startsWith("team:"))
        .map((key) => key.slice(5)),
    });
  }
  return (
    <form onSubmit={submit}>
      <fieldset className="stack spForm newProject" disabled={busy}>
        <Field label="Name">
          <input
            required
            autoFocus
            maxLength={120}
            value={name}
            onChange={(event) => setName(event.target.value)}
          />
        </Field>
        <Field label="Inside">
          <Select
            label="Inside"
            value={parent}
            options={[
              ...(!destination ? [[parent, "Choose a location"]] : []),
              ...(root ? [["", "Projects root"]] : []),
              ...parents,
            ]}
            onChange={(id) => {
              setParent(id);
              onParent?.(id);
            }}
          />
        </Field>
        {!destination && (
          <small role="alert">Choose an available parent project.</small>
        )}
        <Field label="Description">
          <textarea
            rows={3}
            maxLength={3000}
            placeholder="Optional"
            value={description}
            onChange={(event) => describe(event.target.value)}
          />
        </Field>
        {(!!choices.length || !!loadChoices) && (
          <Field label={assign}>
            <ChoicePicker
              label={assign}
              onFocus={loadChoices}
              loading={loading}
              placeholder={
                departments ? "Search people or departments" : "Search people"
              }
              options={choices.filter(([key]) => !selected.includes(key))}
              value=""
              onChange={(key) => select([...selected, key])}
            />
          </Field>
        )}
        {loading && !!selected.length && (
          <small role="status">Checking selections…</small>
        )}
        {!!selected.length && !loading && (
          <div className="spBar" role="group" aria-label="Selected access">
            {selected.map((key) => {
              const text = labels.get(key) || "Unavailable";
              return (
                <Btn
                  key={key}
                  label={"Remove " + text}
                  onClick={() => select(selected.filter((id) => id !== key))}
                >
                  {text}
                  <X size={14} aria-hidden="true" />
                </Btn>
              );
            })}
          </div>
        )}
        {unavailable && !loading && (
          <small role="alert">
            Remove unavailable selections before creating.
          </small>
        )}
        <div className="row end">
          <button className="btn primary" disabled={!canCreate}>
            {busy ? "Creating…" : "Create"}
          </button>
        </div>
      </fieldset>
    </form>
  );
}

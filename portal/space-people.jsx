import { useState, useRef } from "react";
import {
  Plus,
  ArrowUp,
  ArrowDown,
  Settings2,
  Trash2,
  MessageSquare,
  Link2,
  Share2,
  GripVertical,
  Maximize2,
} from "lucide-react";
import {
  use,
  id,
  name,
  people,
  Avatar,
  Faces,
  Btn,
  Select,
  Field,
  pick,
  plural,
  matches,
  unique,
  MemberLink,
} from "./shared";
import { StaffLine } from "./staff";
import { modules, positions } from "./spaces.mjs";

import { scopeData, SmallSearch, isDone } from "./space-shared";
export function TeamForm() {
  const { d, send, show, modal, busy } = use(),
    ctx = scopeData(d, modal.space);
  const [team, set] = useState(
    () =>
      modal.team || pick(ctx.space.groups, modal.group) || {
        name: "",
        symbol: "",
        description: "",
        visible: true,
        members: [],
        lead: "",
        roles: {},
      },
  );
  const [q, find] = useState(""),
    [focus, select] = useState(team.members[0] || "");
  const patch = (x) => set({ ...team, ...x }),
    role = team.roles[focus] || {
      title: "",
      preset: "Use module settings",
      writer: "View",
      flow: "View",
    };
  const adjust = (x) =>
    patch({ roles: { ...team.roles, [focus]: { ...role, ...x } } });
  async function save(action) {
    if (
      await send(
        { op: "space", action, space: ctx.key, value: {
          ...team, roles:Object.fromEntries(team.members.map(k=>[k,team.roles[k]||{writer:"View",flow:"View"}]))
        } },
        action === "group" ? "Team saved" : "Team removed",
      ) && !process.env.KHP_AUTH
    )
      show(null);
  }
  function toggle(k) {
    const old = team.members.includes(k);
    const members = old
      ? team.members.filter((a) => a !== k)
      : [...team.members, k];
    patch({ members, lead: members.includes(team.lead) ? team.lead : "" });
    select(old ? members[0] || "" : k);
  }
  return (
    <form
      className="stack spForm"
      onSubmit={(e) => {
        e.preventDefault();
        save("group");
      }}
    >
      <div className="spFields symbol">
        <Field label="Icon">
          <input
            maxLength={8}
            value={team.symbol}
            placeholder="◇"
            onChange={(e) => patch({ symbol: e.target.value })}
          />
        </Field>
        <Field label="Team name">
          <input
            required
            value={team.name}
            onChange={(e) => patch({ name: e.target.value })}
          />
        </Field>
      </div>
      <Field label="Description">
        <input
          value={team.description}
          onChange={(e) => patch({ description: e.target.value })}
        />
      </Field>
      <div className="spFields">
        <Field label="Lead">
          <Select
            value={team.lead}
            first="Choose a lead"
            options={team.members.map((k) => [k, name(k)])}
            onChange={(lead) => patch({ lead })}
          />
        </Field>
        <Field label="Show team">
          <Select
            value={team.visible ? "yes" : "no"}
            options={[
              ["yes", "In selectors"],
              ["no", "Inside only"],
            ]}
            onChange={(x) => patch({ visible: x === "yes" })}
          />
        </Field>
      </div>
      <div className="between">
        <h3>Members · {team.members.length}</h3>
        <SmallSearch value={q} set={find} placeholder="Find people" />
      </div>
      {!ctx.members.some((k) => matches(name(k) + " " + people[k].team, q)) && (
        <small>
          No matching members. Check spelling or add them to this{" "}
          {ctx.division ? "division" : "project"} first.
        </small>
      )}
      <div className="spRoster">
        {ctx.members
          .filter((k) => matches(name(k) + " " + people[k].team, q))
          .map((k) => (
            <label key={k}>
              <input
                type="checkbox"
                aria-label={name(k)}
                checked={team.members.includes(k)}
                onChange={() => toggle(k)}
              />
              <Avatar u={k} s={19} />
              {name(k)}
            </label>
          ))}
      </div>
      {!!team.members.length && (
        <section className="spRole spStack">
          <h3>Positions & access</h3>
          <small>
            Editing {name(focus)}. Change the member below to set each person’s
            position.
          </small>
          <div className="spFields">
            <Field label="Member">
              <Select
                value={focus}
                options={team.members.map((k) => [k, name(k)])}
                onChange={select}
              />
            </Field>
            <Field label="Position">
              <input
                placeholder="e.g. Lead artist"
                value={role.title || ""}
                onChange={(e) => adjust({ title: e.target.value })}
              />
            </Field>
          </div>
          {ctx.division ? (
            <small>
              Project access is managed inside each project. Positions here
              describe this division’s team.
            </small>
          ) : (
            <>
              <Field label="Tab preset">
                <Select
                  options={Object.keys(positions)}
                  value={role.preset}
                  onChange={(preset) =>
                    adjust({ preset, tabs: positions[preset] })
                  }
                />
              </Field>
              <div className="spFields">
                {Object.entries(modules).map(([k, areas]) => (
                  <div key={k}>
                    <Field label={k === "writer" ? "Cutroom" : "SceneFlow"}>
                      <Select
                        value={role[k]}
                        options={["Edit", "View", "Off"]}
                        onChange={(val) => adjust({ [k]: val })}
                      />
                    </Field>
                    {role.tabs &&
                      Object.entries(areas).map(([t, n]) => {
                        const tab = k + "/" + t,
                          on = role.tabs.includes(tab);
                        return (
                          <label key={t} className="spCheck">
                            <input
                              type="checkbox"
                              checked={on}
                              onChange={() =>
                                adjust({
                                  preset: "Custom",
                                  tabs: on
                                    ? role.tabs.filter((a) => a !== tab)
                                    : [...role.tabs, tab],
                                })
                              }
                            />
                            {n}
                          </label>
                        );
                      })}
                  </div>
                ))}
              </div>
              <small>
                Tab grants combine across teams. Project managers, supervisors
                and team leads keep edit access. Only members with project
                access are listed.
              </small>
            </>
          )}
        </section>
      )}
      <div className="between wrap">
        {team.id ? (
          <Btn
            icon={Trash2}
            onClick={() => {
              if (
                confirm(
                  "Remove this team and its positions? Project membership stays the same.",
                )
              )
                save("removeGroup");
            }}
          >
            Remove team
          </Btn>
        ) : (
          <span />
        )}
        <div className="row wrap">
          <Btn onClick={() => show(null)}>Cancel</Btn>
          <button disabled={busy || !team.name.trim()} className="btn primary">
            Save team
          </button>
        </div>
      </div>
    </form>
  );
}
export function PeoplePane({ ctx, compact = false }) {
  const { go, d, open, send, sub, refresh, remote } = use();
  const { space, members, tasks, division, target } = ctx;
  const [q, find] = useState(""),
    [group, set] = useState(!compact && pick(space.groups, sub) ? sub : ""),
    [arrange, edit] = useState(false);
  const team = pick(space.groups, group);
  async function move(k, by) {
    const order = [...members],
      i = members.indexOf(k);
    [order[i], order[i + by]] = [order[i + by], order[i]];
    await send({
      op: "space",
      space: ctx.key,
      action: "order",
      value: { order },
    });
  }
  return (
    <div className="panel box spStack">
      <div className="between">
        <h2>
          People <em>{members.length}</em>
        </h2>
        <div className="spBar">
          {!division ? (
            <Btn onClick={() => open("Members", { project: target.id })}>
              {d.admin || (d.rights.includes("share") && target.parent)
                ? "Manage members"
                : "View members"}
            </Btn>
          ) : (
            d.admin && (
              <Btn onClick={() => go("Admin", "Departments", target.id)}>
                Manage members
              </Btn>
            )
          )}
          {space.manage && (
            <Btn
              icon={Plus}
              onClick={() => open("New team", { space: ctx.key })}
            >
              New team
            </Btn>
          )}
        </div>
      </div>
      {!division && !compact && space.manage && (
        <section className="spStack" aria-label="Project tools">
          <h3>Project tools</h3>
          <small>Turning a tool off preserves its documents and tasks. {process.env.KHP_AUTH ? "" : d.browserDemo?"This applies to every demo profile.":"This setting applies to this browser only."}</small>
          <div className="spBar">
          {[["writer","Cutroom"],["flow","SceneFlow and Storyboard"]].map(([key,label])=>{
            const enabled=target.moduleFlags?.[key]!==false;
            return <button key={key} className="btn" type="button" aria-pressed={enabled}
              onClick={()=>send({op:"moduleSwitch",project:target.id,flags:{[key]:!enabled}},label+(!enabled?" enabled":" disabled"))}>
              {label} · {enabled?"On":"Off"}
            </button>
          })}
          </div>
          {process.env.KHP_AUTH && (
            <remote.ToolAccess key={target.policyVersion} embedded project={target} refresh={refresh}
              people={target.participants.map(k => ({id:k,display_name:name(k)}))} />
          )}
        </section>
      )}
      {!!space.groups.length && (
        <div className="spCards">
          {space.groups.map((t) => (
            <div className="spTile" key={t.id}>
              <div className="between">
                <button onClick={() => set(t.id === group ? "" : t.id)}>
                  <b>
                    {t.symbol || "◇"} {t.name}
                  </b>
                  <small>
                    {t.description || plural(t.members.length, "member")}
                    {!t.visible ? " · Inside only" : ""}
                  </small>
                </button>
                {space.manage && (
                  <Btn
                    icon={Settings2}
                    label={"Edit " + t.name}
                    className="ghost"
                    onClick={() =>
                      open("Edit team", { space: ctx.key, group: t.id })
                    }
                  />
                )}
              </div>
              <div className="between">
                <small>{t.lead ? <>Lead · <MemberLink u={t.lead} space={ctx.key} /></> : "No lead"}</small>
                <Faces links ids={t.members} />
              </div>
            </div>
          ))}
        </div>
      )}
      {!compact && (
        <div className="spBar">
          <SmallSearch value={q} set={find} placeholder="Find members" />
          <Select
            label="Filter team"
            first="All members"
            options={space.groups.map((t) => [t.id, t.name])}
            value={group}
            onChange={set}
          />
          {space.manage && (
            <Btn
              className="ghost"
              icon={GripVertical}
              onClick={() => {
                edit(!arrange);
                find("");
                set("");
              }}
            >
              {arrange ? "Done" : "Reorder"}
            </Btn>
          )}
        </div>
      )}
      <div>
        {(team?.members || members)
          .filter((k) => matches(name(k) + " " + people[k].team, q))
          .map((k) => {
            const list = tasks.filter((t) => t.owner === k);
            const titles = (team ? [team] : space.groups)
              .filter((t) => t.members.includes(k))
              .map((t) => t.roles[k]?.title || t.name);
            return (
              <div className="spLine" key={k}>
                <Avatar u={k} s={25} link space={ctx.key} />
                <button
                  className="spFill"
                  onClick={() =>
                    go("Members", k, ctx.key)
                  }
                >
                  {name(k)}
                  {ctx.lead === k && <em> · Lead</em>}
                  <small>
                    {titles.join(" · ") ||
                      [people[k].team, people[k].role]
                        .filter(Boolean)
                        .join(" · ")}
                  </small>
                  {!compact && <StaffLine person={k} />}
                </button>
                {arrange ? (
                  <>
                    <Btn
                      icon={ArrowUp}
                      label={"Move up " + name(k)}
                      disabled={members[0] === k}
                      onClick={() => move(k, -1)}
                    />
                    <Btn
                      icon={ArrowDown}
                      label={"Move down " + name(k)}
                      disabled={members.at(-1) === k}
                      onClick={() => move(k, 1)}
                    />
                  </>
                ) : (
                  <>
                    <small>
                      {plural(
                        list.filter((t) => !isDone(d, t)).length,
                        "open task",
                      )}
                    </small>
                    {k !== id && d.contacts.includes(k) ? (
                      <Btn
                        icon={MessageSquare}
                        label={"Message " + name(k)}
                        className="ghost"
                        onClick={() =>
                          go("Messages", "dm:" + [id, k].sort().join(":"))
                        }
                      />
                    ) : (
                      <span style={{ width: 32 }} />
                    )}
                  </>
                )}
              </div>
            );
          })}
      </div>
    </div>
  );
}
export function ChartPane({ ctx }) {
  const { send, say } = use(),
    { space, members, lead } = ctx;
  const [draft, set] = useState(null),
    [active, select] = useState(""),
    [zoom, scale] = useState(0.9),
    [connect, wire] = useState(false);
  const box = useRef(null),
    drag = useRef(null);
  const ids = unique([lead, ...members].filter(Boolean));
  const starter = ids.map((k, i) => ({
    id: k,
    person: k,
    title: name(k),
    role: i === 0 ? "Lead" : people[k].team,
    x: i === 0 ? 224 : 20 + ((i - 1) % 3) * 204,
    y: i === 0 ? 24 : 148 + Math.floor((i - 1) / 3) * 116,
    links: i === 0 ? ids.slice(1) : [],
  }));
  const nodes = draft ?? (space.chart.length || (process.env.KHP_AUTH && Number(space.chartRecord?.version)>1) ? space.chart : starter),
    current = pick(nodes, active);
  const width = Math.max(625, ...nodes.map((n) => n.x + 212)),
    height = Math.max(325, ...nodes.map((n) => n.y + 98));
  const change = (k, v) =>
    set(nodes.map((n) => (n.id === k ? { ...n, ...v } : n)));
  const fit = () =>
    scale(Math.min(1, box.current.clientWidth / width, 500 / height));
  function down(e, n) {
    if (!space.manage) return;
    if (connect && current && n.id !== current.id) {
      change(active, {
        links: current.links.includes(n.id)
          ? current.links.filter((k) => k !== n.id)
          : [...current.links, n.id],
      });
      wire(false);
      return;
    }
    select(n.id);
    e.currentTarget.setPointerCapture(e.pointerId);
    drag.current = { x: e.clientX, y: e.clientY, n };
  }
  function move(e) {
    const s = drag.current;
    if (!s || !e.currentTarget.hasPointerCapture(e.pointerId)) return;
    const pos = (k, n) => Math.max(0, Math.round(s.n[k] + (n - s[k]) / zoom));
    change(s.n.id, { x: pos("x", e.clientX), y: pos("y", e.clientY) });
  }
  return (
    <div className="panel box spStack">
      <div className="between">
        <h2>Org chart</h2>
        <div className="spBar">
          <Btn icon={Maximize2} onClick={fit}>
            Fit
          </Btn>
          <input
            type="range"
            min=".2"
            max="1.5"
            step=".05"
            value={zoom}
            aria-label="Chart zoom"
            onChange={(e) => scale(+e.target.value)}
          />
          <Btn
            icon={Share2}
            onClick={() =>
              navigator.clipboard
                .writeText(
                  location.origin +
                    location.pathname +
                    "#/" +
                    [...ctx.route, "Production", "Org chart"]
                      .join("/")
                      .replaceAll(" ", "%20"),
                )
                .then(() => say("Chart link copied"))
            }
          >
            Share
          </Btn>
          {space.manage && (
            <>
              <Btn
                icon={Plus}
                onClick={() => {
                  const key = crypto.randomUUID();
                  set([
                    ...nodes,
                    {
                      id: key,
                      title: "New position",
                      role: "",
                      person: "",
                      x: 16,
                      y: height - 8,
                      links: [],
                    },
                  ]);
                  select(key);
                }}
              >
                Position
              </Btn>
              <Btn
                onClick={() => {
                  set(starter);
                  select("");
                }}
              >
                Auto layout
              </Btn>
              <Btn disabled={!draft} onClick={() => set(null)}>
                Cancel
              </Btn>
              <Btn
                disabled={!draft}
                className="primary"
                onClick={async () => {
                  if (
                    await send(
                      {
                        op: "space",
                        action: "chart",
                        space: ctx.key,
                        value: { nodes },
                      },
                      "Chart saved",
                    )
                  )
                    set(null);
                }}
              >
                Save chart
              </Btn>
            </>
          )}
        </div>
      </div>
      {current && space.manage && (
        <div className="spBar">
          <input
            aria-label="Position name"
            value={current.title}
            onChange={(e) => change(active, { title: e.target.value })}
          />
          <input
            aria-label="Position role"
            value={current.role}
            placeholder="Role"
            onChange={(e) => change(active, { role: e.target.value })}
          />
          <Select
            first="No member"
            label="Assign member"
            options={members.map((k) => [k, name(k)])}
            value={current.person}
            onChange={(person) =>
              change(active, {
                person,
                ...(person ? { title: name(person) } : {}),
              })
            }
          />
          <Btn icon={Link2} onClick={() => wire(!connect)}>
            {connect ? "Select a position to toggle link" : "Connect"}
          </Btn>
          <Btn
            icon={Trash2}
            label="Remove position"
            onClick={() => {
              set(
                nodes
                  .filter((n) => n !== current)
                  .map((n) => ({
                    ...n,
                    links: n.links.filter((k) => k !== active),
                  })),
              );
              select("");
            }}
          />
        </div>
      )}
      <div ref={box} className="spCanvas">
        <div style={{ width: width * zoom, height: height * zoom }}>
          <div
            style={{
              position: "relative",
              width,
              height,
              transformOrigin: "top left",
              transform: "scale(" + zoom + ")",
            }}
          >
            <svg width={width} height={height}>
              {nodes.map((n) =>
                n.links.map((k) => {
                  const dest = pick(nodes, k);
                  if (!dest) return null;
                  const x = n.x + 90,
                    y = n.y + 64,
                    mid = (y + dest.y) / 2;
                  return (
                    <path
                      key={n.id + k}
                      d={[
                        "M",
                        x,
                        y,
                        "V",
                        mid,
                        "H",
                        dest.x + 90,
                        "V",
                        dest.y,
                      ].join(" ")}
                      fill="none"
                      stroke={n === current ? "var(--action)" : "#b0afbd"}
                      strokeWidth="2"
                    />
                  );
                }),
              )}
            </svg>
            {nodes.map((n) => (
              <div
                key={n.id}
                className={"spNode " + (n === current ? "active" : "")}
                style={{ left: n.x, top: n.y }}
                onPointerDown={(e) => { if (!e.target.closest("a")) down(e, n); }}
                onPointerMove={move}
                onPointerUp={() => (drag.current = null)}
                onPointerCancel={() => (drag.current = null)}
              >
                {n.person && <Avatar link u={n.person} space={ctx.key} />}
                <span>
                  {n.person && n.title === name(n.person) ? <MemberLink u={n.person} space={ctx.key} /> : n.title}
                  {space.manage ? (
                    <button aria-label={"Select " + n.title} onClick={() => select(n.id)}>
                      <small>{n.role || "Edit position"}</small>
                    </button>
                  ) : <small>{n.role}</small>}
                </span>
              </div>
            ))}
          </div>
        </div>
      </div>
      {space.manage && (
        <small>
          Drag positions to arrange them. Select a position to edit or connect
          it. Reporting lines for approvals stay in Admin.
        </small>
      )}
    </div>
  );
}

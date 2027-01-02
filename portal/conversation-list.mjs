// @ts-check
export const sortOptions = ["Group by type", "Newer messages"];

export function savedMessageSort(user) {
  try {
    const value = localStorage.getItem("khp/messages/sort/v1/" + user);
    if (sortOptions.includes(value)) return value;
  } catch {
    // Storage may be unavailable in private browsing.
  }
  return "Newer messages";
}

export function conversationList(d, user, name, sort, favorites = {}) {
  // Replies and edits can arrive out of order. Use the most recent post
  // timestamp in each visible conversation, independent of transport order.
  const latest = new Map();
  for (const [key, channel] of Object.entries(d.conversations || {})) {
    if (channel.last_at) latest.set(key, Date.parse(channel.last_at));
  }
  for (const { project, at } of d.posts) {
    if (at > (latest.get(project) || 0)) latest.set(project, at);
  }
  const newest = ([a], [b]) => (latest.get(b) || 0) - (latest.get(a) || 0);
  const grouped = [
    [
      "Project threads",
      d.projects.map((p) => [p.id, p.name, p.path]).sort(newest),
    ],
    ["Team channels", d.teams.map((t) => ["team:" + t.id, "# " + t.name])],
    [
      "Direct messages",
      d.contacts
        .filter((k) => k !== user)
        .map((k) => ["dm:" + [user, k].sort().join(":"), name(k), "", k]),
    ],
  ];
  const entries = grouped.flatMap(([, rows]) => rows);
  if (sort === "Newer messages") {
    entries.sort(newest);
    return { entries, groups: [["", entries]] };
  }
  const starred = ([key]) => favorites[key];
  return {
    entries,
    groups: [
      ["Starred", entries.filter(starred)],
      ...grouped.map(([title, rows]) => [
        title,
        rows.filter((row) => !starred(row)),
      ]),
    ],
  };
}

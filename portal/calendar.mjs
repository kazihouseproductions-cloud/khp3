// Calendar keys are Dhaka civil dates. Arithmetic uses UTC to avoid host timezone shifts.
const dateOf = (key) => new Date(key + "T12:00:00Z");
const civil = (y, m, d) =>
  new Date(Date.UTC(y, m, d, 12)).toISOString().slice(0, 10);
export const addDays = (key, n) =>
  new Date(+dateOf(key) + n * 86400000).toISOString().slice(0, 10);
export function shiftDate(key, mode, n) {
  if (mode === "Day" || mode === "Week")
    return addDays(key, n * (mode === "Day" ? 1 : 7));
  const d = dateOf(key),
    m = d.getUTCMonth() + (mode === "Month" ? n : 0),
    y = d.getUTCFullYear() + (mode === "Year" ? n : 0);
  return civil(
    y,
    m,
    Math.min(d.getUTCDate(), Number(civil(y, m + 1, 0).slice(-2))),
  );
}
export function weeksFor(key, mode = "Month") {
  const d = dateOf(key),
    m = d.getUTCMonth(),
    y = d.getUTCFullYear();
  const first = mode === "Week" ? key : civil(y, m, 1);
  const monday = addDays(first, -((dateOf(first).getUTCDay() + 6) % 7));
  const count =
    mode === "Week"
      ? 1
      : Math.ceil(
          ((dateOf(civil(y, m + 1, 0)) - dateOf(monday)) / 86400000 + 1) / 7,
        );
  return Array.from({ length: count }, (_, w) =>
    Array.from({ length: 7 }, (_, i) => addDays(monday, w * 7 + i)),
  );
}
export const begins = (t) => t.start || t.due;
export const ends = (t) => t.due || t.start;
export const intersects = (t, from, to = from) =>
  !!begins(t) && begins(t) <= to && ends(t) >= from;

// A task contributes one interval per visible week. Only one interval carries its title.
export function schedule(tasks, weeks, priority = () => 0) {
  const labelled = new Set();
  return weeks.map((days) => {
    const lanes = [],
      bars = [];
    const inView = tasks
      .filter((t) => intersects(t, days[0], days[6]))
      .sort(
        (a, b) =>
          priority(a) - priority(b) ||
          begins(a).localeCompare(begins(b)) ||
          ends(b).localeCompare(ends(a)) ||
          a.title.localeCompare(b.title),
      );
    for (const task of inView) {
      const start = begins(task),
        end = ends(task);
      const left = start < days[0] ? 0 : days.indexOf(start);
      const right = end > days[6] ? 6 : days.indexOf(end);
      let lane = lanes.findIndex((used) =>
        used.every(([a, b]) => b < left || a > right),
      );
      if (lane < 0) lane = lanes.length;
      (lanes[lane] ??= []).push([left, right]);
      bars.push({
        task,
        left,
        right,
        lane,
        first: start >= days[0],
        last: end <= days[6],
        label: !labelled.has(task.id),
      });
      labelled.add(task.id);
    }
    return { days, bars, rows: lanes.length };
  });
}

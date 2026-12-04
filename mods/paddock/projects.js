// Projects: named groups of spaces, kept per machine in the sidebar's order until
// removed. A project has no folder: a space is in one only when it was put there
// (dragged onto it, or made from its +); every other space is in none.
// Pure: no herdr imports, so node can test it.

// A machine's key in the store: "" for this computer.
export const machineKey = (machine) => machine ?? "";

// The store: { [machineKey]: { list: [{ id, name }], of: { [spaceId]: projectId } } }.
const entry = (store, machine) => {
  const e = store?.[machineKey(machine)] ?? {};
  return { list: e.list ?? [], of: e.of ?? {} };
};
const put = (store, machine, { list, of }) => ({ ...store, [machineKey(machine)]: { list, of } });
export const projectList = (store, machine) => entry(store, machine).list;
export const placedOf = (store, machine) => entry(store, machine).of;

// An id not in the list yet.
const newId = (list, rand = Math.random) => {
  let id;
  do id = "p" + Math.floor(rand() * 36 ** 6).toString(36); while (list.some((p) => p.id === id));
  return id;
};

// Names are unique per machine, compared trimmed and ignoring case.
const same = (a, b) => String(a ?? "").trim().toLowerCase() === String(b ?? "").trim().toLowerCase();
// Whether another project of the machine (not `except`) has this name already.
export const nameTaken = (store, machine, name, except = null) =>
  entry(store, machine).list.some((p) => p.id !== except && same(p.name, name));

// The store with a project added at the end; a name is required and must be free
// (no change otherwise).
export function addProject(store, machine, name, { rand } = {}) {
  name = String(name ?? "").trim();
  if (!name || nameTaken(store, machine, name)) return store;
  const e = entry(store, machine);
  return put(store, machine, { ...e, list: [...e.list, { id: newId(e.list, rand), name }] });
}

// Removed from the list; its spaces are in no project again.
export function removeProject(store, machine, id) {
  const e = entry(store, machine);
  if (!e.list.some((p) => p.id === id)) return store;
  const of = Object.fromEntries(Object.entries(e.of).filter(([, v]) => v !== id));
  return put(store, machine, { list: e.list.filter((p) => p.id !== id), of });
}

// A new name (no change when empty or another project's).
export function renameProject(store, machine, id, name) {
  name = String(name ?? "").trim();
  const e = entry(store, machine);
  if (!name || !e.list.some((p) => p.id === id) || nameTaken(store, machine, name, id)) return store;
  return put(store, machine, { ...e, list: e.list.map((p) => (p.id === id ? { ...p, name } : p)) });
}

// The project `id` moved to where `to` is (before it when moving up, after it down).
export function reorderProject(store, machine, id, to) {
  const e = entry(store, machine), list = [...e.list];
  const i = list.findIndex((p) => p.id === id), j = list.findIndex((p) => p.id === to);
  if (i < 0 || j < 0 || i === j) return store;
  list.splice(j, 0, ...list.splice(i, 1));
  return put(store, machine, { ...e, list });
}

// A space put into a project (`id`), or taken out of its project (null).
export function placeSpace(store, machine, spaceId, id) {
  const e = entry(store, machine), of = { ...e.of };
  if (id && e.list.some((p) => p.id === id)) of[spaceId] = id;
  else if (!id) delete of[spaceId];
  else return store;
  return put(store, machine, { ...e, of });
}

// Placements of spaces that are gone (`live`: the ids that still exist on the machine).
// The same store back when nothing goes.
export function prunePlaced(store, machine, live) {
  const e = entry(store, machine), of = Object.fromEntries(Object.entries(e.of).filter(([id]) => live.has(id)));
  return Object.keys(of).length === Object.keys(e.of).length ? store : put(store, machine, { ...e, of });
}

// rows: [{ w, i, g }] of one machine in Herdr's space order; g the space's git info
// ({ linked, ... }) or null; `of` where spaces were put (see placeSpace).
// Returns { projects: [{ ...project, rows }], loose } in the list's order, empty
// projects included; within a project its main checkouts come before worktrees
// (`worktree: true`). A space put into a project that's gone is loose.
export function groupRows(list, rows, of = {}) {
  const by = new Map(list.map((p) => [p.id, { main: [], linked: [] }])), loose = [];
  for (const r of rows) {
    const p = by.get(of[r.w.id]);
    if (!p) { loose.push(r); continue; }
    p[r.g?.linked ? "linked" : "main"].push({ ...r, worktree: Boolean(r.g?.linked) });
  }
  return { projects: list.map((p) => ({ ...p, rows: [...by.get(p.id).main, ...by.get(p.id).linked] })), loose };
}

// A project's + asks Herdr for a space, which doesn't say which one it made. The
// claim remembers { machine, project, ids: the machine's spaces then, at }; the first
// space on that machine not among them is the new one. Returns { id } for it,
// { expired: true } once CLAIM_MAX_AGE has passed without one, else null (wait).
export const CLAIM_MAX_AGE = 30000;
export function claimNew(claim, spaces, now) {
  if (!claim) return null;
  const had = new Set(claim.ids ?? []);
  const made = spaces.find((s) => (s.machine ?? null) === (claim.machine ?? null) && !had.has(s.id));
  if (made) return { id: made.id };
  return now - (claim.at ?? 0) > CLAIM_MAX_AGE ? { expired: true } : null;
}

const RANK = { blocked: 4, done: 3, working: 2, idle: 1 };
// The most urgent status among a project's spaces, as Herdr ranks them.
export function urgent(statuses) {
  let best = null;
  for (const s of statuses) if ((RANK[s] ?? 0) > (RANK[best] ?? 0)) best = s;
  return best;
}

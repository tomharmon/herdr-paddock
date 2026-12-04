// node tests/projects.test.mjs: the project list and grouping spaces into it.
import { addProject, removeProject, renameProject, prunePlaced, reorderProject, placeSpace, placedOf, projectList, groupRows, nameTaken, claimNew, CLAIM_MAX_AGE, urgent } from "../mods/paddock/projects.js";
import { byParent, tree, kidStatus, duration, hookSubs, joinSubs, sameApp, HOOK_MAX_AGE, spaceTabs, tabLabel } from "../mods/paddock/agents-data.js";

let bad = 0, count = 0;
const check = (what, got, want) => {
  count++;
  const g = JSON.stringify(got), w = JSON.stringify(want);
  if (g !== w) { bad++; console.log(`FAIL ${what}:\n  got  ${g}\n  want ${w}`); }
};

// The list: a project is a name, nothing else.
let s = {};
s = addProject(s, null, "Web");
s = addProject(s, null, "  Notes  ");
s = addProject(s, "vps", "Server");
check("added, names trimmed", projectList(s, null).map((p) => p.name), ["Web", "Notes"]);
check("only an id and a name", Object.keys(projectList(s, null)[0]).sort(), ["id", "name"]);
check("per machine", projectList(s, "vps").map((p) => p.name), ["Server"]);
check("no name, no project", addProject(s, null, "   "), s);
check("a name taken: no project", addProject(s, null, "Web"), s);
check("taken ignores case and spaces", addProject(s, null, "  web "), s);
check("same name on another machine is fine", projectList(addProject(s, "vps", "Web"), "vps").map((p) => p.name), ["Server", "Web"]);
check("nameTaken", [nameTaken(s, null, "WEB"), nameTaken(s, null, "Site"), nameTaken(s, "vps", "Web")], [true, false, false]);
check("unique ids", new Set(projectList(addProject(addProject(s, null, "a"), null, "b"), null).map((p) => p.id)).size, 4);
let seq = [0.5, 0.5, 0.25];
const clash = addProject(addProject({}, null, "x", { rand: () => seq.shift() }), null, "y", { rand: () => seq.shift() });
check("an id already in the list is drawn again", new Set(projectList(clash, null).map((p) => p.id)).size, 2);
const [web, notes] = projectList(s, null);
check("renamed", projectList(renameProject(s, null, web.id, " Site "), null)[0], { ...web, name: "Site" });
check("rename to empty does nothing", renameProject(s, null, web.id, ""), s);
check("rename to another project's name does nothing", renameProject(s, null, web.id, "notes"), s);
check("rename to its own name, new case", projectList(renameProject(s, null, web.id, "WEB"), null)[0].name, "WEB");
check("nameTaken skips the project itself", nameTaken(s, null, "web", web.id), false);
check("rename a missing project does nothing", renameProject(s, null, "zzz", "X"), s);
const gone = removeProject(s, null, web.id);
check("removed", projectList(gone, null).map((p) => p.name), ["Notes"]);
check("remove a missing project does nothing", removeProject(s, null, "zzz"), s);
check("other machine untouched", projectList(gone, "vps").length, 1);

// Belonging: only where a space was put.
const git = (linked = false) => ({ name: "app", repo: JSON.stringify([null, "/w/app/.git"]), linked });
const row = (i, name, g = null, status = "idle") => ({ w: { id: `s${i}`, name, status }, i, g });
const rows = [row(0, "scratch"), row(1, "fix-login", git(true)), row(2, "app", git()), row(3, "notes")];
const projects = [{ id: "a", name: "App" }, { id: "n", name: "Notes" }, { id: "e", name: "Empty" }];
check("nothing put anywhere: all loose", groupRows(projects, rows).loose.map((r) => r.w.name), ["scratch", "fix-login", "app", "notes"]);
check("nothing put anywhere: projects kept, empty", groupRows(projects, rows).projects.map((p) => [p.name, p.rows.length]), [["App", 0], ["Notes", 0], ["Empty", 0]]);
const g = groupRows(projects, rows, { s1: "a", s2: "a", s3: "n" });
check("grouped in list order, main before worktree", g.projects.map((p) => [p.name, p.rows.map((r) => r.w.name)]), [["App", ["app", "fix-login"]], ["Notes", ["notes"]], ["Empty", []]]);
check("worktree flag", g.projects[0].rows.map((r) => r.worktree), [false, true]);
check("loose", g.loose.map((r) => r.w.name), ["scratch"]);
check("put in a project that's gone: loose", groupRows(projects, rows, { s0: "zzz" }).loose.map((r) => r.w.name), ["scratch", "fix-login", "app", "notes"]);
check("an old store's \"\" placement: loose", groupRows(projects, rows, { s0: "" }).loose.length, 4);

let d = addProject(addProject({}, null, "App"), null, "Notes");
const [pa, pn] = projectList(d, null);
d = placeSpace(d, null, "s0", pn.id);
check("place into", placedOf(d, null), { s0: pn.id });
check("move to another project", placedOf(placeSpace(d, null, "s0", pa.id), null), { s0: pa.id });
check("take out", placedOf(placeSpace(d, null, "s0", null), null), {});
check("take out a space in none: still none", placedOf(placeSpace(d, null, "s5", null), null), { s0: pn.id });
check("place into a missing project does nothing", placeSpace(d, null, "s9", "zzz"), d);
check("removing a project frees its spaces", placedOf(removeProject(d, null, pn.id), null), {});
check("an old store's fields aren't written back", Object.keys(placeSpace({ "": { list: [{ id: "p1", name: "x", root: "/x", auto: true }], removed: ["/y"], of: {} } }, null, "s1", "p1")[""]).sort(), ["list", "of"]);

// Order
let o = addProject(d, null, "C");
const pc = projectList(o, null)[2];
check("move down", projectList(reorderProject(o, null, pa.id, pc.id), null).map((p) => p.name), ["Notes", "C", "App"]);
check("move up", projectList(reorderProject(o, null, pc.id, pa.id), null).map((p) => p.name), ["C", "App", "Notes"]);
check("move onto itself", reorderProject(o, null, pa.id, pa.id), o);

check("urgent", urgent(["idle", "working", "done"]), "done");
check("urgent blocked", urgent(["done", "blocked"]), "blocked");
check("urgent none", urgent([undefined, null]), null);

// Pruning placements of spaces that are gone.
let pl = placeSpace(placeSpace(d, null, "s1", pa.id), null, "s2", pn.id);
check("prune keeps live", placedOf(prunePlaced(pl, null, new Set(["s0", "s1", "s2"])), null), { s0: pn.id, s1: pa.id, s2: pn.id });
check("prune drops gone", placedOf(prunePlaced(pl, null, new Set(["s1"])), null), { s1: pa.id });
check("prune with nothing gone is the same store", prunePlaced(pl, null, new Set(["s0", "s1", "s2"])), pl);

// A project's +: the next space on its machine goes into it.
const claim = { machine: null, project: "p1", ids: ["s1", "s2"], at: 1000 };
check("no claim", claimNew(null, [{ id: "s1" }], 1000), null);
check("nothing new yet", claimNew(claim, [{ id: "s1" }, { id: "s2" }], 2000), null);
check("the new one", claimNew(claim, [{ id: "s1" }, { id: "s3" }, { id: "s2" }], 2000), { id: "s3" });
check("not one on another machine", claimNew(claim, [{ id: "vps/s9", machine: "vps" }, { id: "s1" }, { id: "s2" }], 2000), null);
check("on its machine", claimNew({ ...claim, machine: "vps", ids: ["vps/s1"] }, [{ id: "s7" }, { id: "vps/s1", machine: "vps" }, { id: "vps/s2", machine: "vps" }], 2000), { id: "vps/s2" });
check("expired", claimNew(claim, [{ id: "s1" }, { id: "s2" }], 1001 + CLAIM_MAX_AGE), { expired: true });

// Another machine: its own list, prefixed space ids.
let vps = addProject({}, "vps", "Server");
const pv = projectList(vps, "vps")[0];
vps = placeSpace(vps, "vps", "vps/sp1", pv.id);
check("remote placement by prefixed id", placedOf(vps, "vps"), { "vps/sp1": pv.id });
check("this computer untouched", projectList(vps, null), []);
check("remote row belongs", groupRows(projectList(vps, "vps"), [{ w: { id: "vps/sp1" }, i: 0, g: null }], placedOf(vps, "vps")).projects[0].rows.map((r) => r.w.id), ["vps/sp1"]);

// The agent rows' data.
const kidsOf = byParent([
  { address: "t2", parent: "t1", state: "live" },
  { address: "t3", parent: "t2", state: "live" },
  { address: "t4", parent: "t1", state: "finished" },
  { address: "t5", parent: "t1", state: "live" },
  { address: "t1", parent: "t3", state: "live" },
]);
check("sub-agent tree", tree(kidsOf, "t1").map((s) => [s.k.address, s.lines.join("")]), [["t2", "├"], ["t3", "│└"], ["t5", "└"]]);
check("kid status", ["error", "done", "working"].map((st) => kidStatus({ address: "x", status: st }, new Map())), ["blocked", "idle", "working"]);
check("kid status from agents()", kidStatus({ address: "x", status: "idle" }, new Map([["x", "blocked"]])), "blocked");
check("durations", [0, 59999, 60000, 3599999, 3600000, 86400000 * 2].map(duration), ["<1m", "<1m", "1m", "59m", "1h", "2d"]);

// Sub-agents an agent runs inside itself, from its hooks' labels.
const labels = {
  "herdr.space": "sp1",
  "paddock.sub.claude.a2": '{"app":"claude","type":"Explore","at":200}',
  "paddock.sub.claude.a1": '{"app":"claude","type":"general-purpose","at":100}',
  "paddock.sub.codex.x": "not json",
  "paddock.sub.claude.empty": "",
};
check("hook subs", hookSubs(labels).map((h) => [h.id, h.app, h.type, h.at]), [["a1", "claude", "general-purpose", 100], ["a2", "claude", "Explore", 200]]);
check("hook subs, no labels", hookSubs(undefined), []);
const treeOnly = tree(kidsOf, "t1");
const joined = joinSubs(treeOnly, hookSubs(labels));
check("joined lines", joined.map((s) => (s.k ? s.k.address : s.hook.id) + ":" + s.lines.join("")), ["t2:├", "t3:│└", "t5:├", "a1:├", "a2:└"]);
check("joined, no hooks keeps the tree", joinSubs(treeOnly, []).map((s) => s.lines.join("")), ["├", "│└", "└"]);

// Hook sub-agents: age cap, app matching, lines under a last top-level terminal with children.
check("hook subs, old ones hidden", hookSubs({ "paddock.sub.codex.o": '{"app":"codex","at":1000}', "paddock.sub.codex.n": '{"app":"codex","at":5000}' }, 1000 + HOOK_MAX_AGE).map((h) => h.id), ["n"]);
check("hook subs, no time kept", hookSubs({ "paddock.sub.codex.z": '{"app":"codex"}' }, 1e15).map((h) => h.id), ["z"]);
check("hook sub type with an escaped space", hookSubs({ "paddock.sub.codex.s": '{"app":"codex","type":"general\u0020purpose","at":1}' })[0].type, "general purpose");
check("same app", [sameApp("claude-code", "claude"), sameApp("codex", "codex"), sameApp("codex", "claude"), sameApp("pi", "claude"), sameApp(null, "codex")], [true, true, false, false, false]);
const deeper = byParent([
  { address: "u2", parent: "u1", state: "live" },
  { address: "u3", parent: "u1", state: "live" },
  { address: "u4", parent: "u3", state: "live" },
]);
check("joined under a last child with children", joinSubs(tree(deeper, "u1"), [{ id: "h", app: "codex", type: "", at: 1 }]).map((s) => (s.k ? s.k.address : s.hook.id) + ":" + s.lines.join("")), ["u2:├", "u3:├", "u4:│└", "h:└"]);


// A space's tabs and what runs in them.
const shell = { name: "zsh", agent: false }, claude = { name: "Claude Code", agent: true };
const sp1 = { id: "s1", tabs: [{ id: "t1", name: "1", named: false }, { id: "t2", name: "api", named: true }, { id: "t3", name: "3", named: false }, { id: "t4", name: "4", named: false }] };
const paneRows = [
  { pane: "p1", tab: "t1", program: shell, focused: false },
  { pane: "p2", tab: "t1", program: claude, focused: true },
  { pane: "p3", tab: "t2", program: claude },
  { pane: "p4", tab: "t2", program: claude },
  { pane: "p5", tab: "t3", program: shell, focused: false },
  { pane: "p6", tab: "t3", program: { name: "Neovim", agent: false }, focused: true },
  { pane: "p9", tab: "other", program: shell },
];
const agentRows = [{ address: "a2", tab: "t1", pane: "p2" }, { address: "a3", tab: "t2", pane: "p3" }, { address: "a4", tab: "t2", pane: "p4" }];
const st = spaceTabs(sp1, paneRows, agentRows);
check("every tab, in order", st.map((x) => x.tab.id), ["t1", "t2", "t3", "t4"]);
check("lead: the agent's pane, else the focused one, else none", st.map((x) => x.lead?.pane ?? null), ["p2", "p3", "p6", null]);
check("agents by tab", st.map((x) => x.agents.map((a) => a.address)), [["a2"], ["a3", "a4"], [], []]);
check("no tabs", spaceTabs({ id: "s" }, paneRows, agentRows), []);
check("label: one agent, its program and session", tabLabel(st[0].tab, st[0].lead, st[0].agents, "Fix login"), { name: "Claude Code", session: "Fix login" });
check("label: a named tab keeps its name", tabLabel(st[1].tab, st[1].lead, st[1].agents, "x"), { name: "api", session: "" });
check("label: no agent, its program", tabLabel(st[2].tab, st[2].lead, st[2].agents), { name: "Neovim", session: "" });
check("label: nothing in it", tabLabel(st[3].tab, st[3].lead, st[3].agents), { name: "Terminal", session: "" });
check("label: a session that repeats the name", tabLabel({ name: "Fix", named: true }, null, [{}], "Fix"), { name: "Fix", session: "" });

console.log(bad ? `${bad} of ${count} failed` : `all ${count} passed`);
process.exit(bad ? 1 : 0);

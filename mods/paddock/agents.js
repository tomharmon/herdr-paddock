// A space's tabs, under it in the sidebar, and the agents in them as Orca shows
// agents: a traffic light (red: needs you, amber: working, green: done, a ring:
// idle), the program and the session it's on, and how long it has been in that
// state. A click goes to it. Folded, the space's row says only the most urgent
// state (see main.js).
import { div, svg, image } from "gpui-kit";
import { h_flex } from "gpui-base";
import { run } from "herdr";
import { session } from "./session.js";
import { duration, kidStatus, tabLabel } from "./agents-data.js";
export { duration, kidStatus, tree, byParent, hookSubs, joinSubs, sameApp, spaceTabs } from "./agents-data.js";

// Left padding of a row under a space (`inset`: the space is inside a project): its
// 13px icon under the space's 18px tile, flush with the tile's 12px glyph (8px row
// padding, 18px more inside a project, the 11px chevron and a 9px gap put the tile at
// 28 or 46). One step further in per `depth` (an agent under a tab with several) puts
// its icon under the tab's name.
export const indent = (inset, depth = 0) => (inset ? 49 : 31) + depth * 20;
// A sub-agent's tree line drops from the middle of its parent's icon.
export const subIndent = (pl) => pl + 6;

// What a row says: "Pi · Fix login redirect", or the program alone.
export function label(a) {
  const name = a.program?.name || a.app || "Agent", s = session(a);
  return s ? { name, session: s } : { name, session: "" };
}

// The light: a filled dot for needs-you and done, a pulsing one while working, a ring idle.
export function light(status, t, size = 8) {
  const dot = div().size(size).flex_none().rounded(size / 2);
  if (status === "blocked") return dot.bg(t.blocked);
  if (status === "done") return dot.bg(t.done);
  if (status === "working") return dot.bg(t.working).loop("opacity", { from: 0.35, to: 1, period: 1200 });
  return dot.border(1.5).border_color(t.idle ?? t.dim);
}

function icon(p, size, color) {
  if (!p?.icon) return null;
  return p.tint ? svg(p.icon).size(size).flex_none().text_color(color) : image(p.icon).w(size).h(size).flex_none();
}

// At a row's right end, after its light: the time in that state in a fixed slot (empty
// without one), so the lights of the rows under a space line up.
const clock = (t, ms) => div().w(24).flex_none().text_right().text_size(11).text_color(t.dim)
  .when(ms !== null, (el) => el.child(duration(ms)));

// One tab's row under its space: its lead pane's program icon, its name (see tabLabel),
// and at the right end, when an agent runs in it, a light (its own with one agent, the
// most urgent with several) and with one agent the time it has been in its state. A click shows it:
// with one agent, focuses that agent's pane. Right-click opens Herdr's tab menu.
export function tabRow({ tab, lead, agents }, space, t, { pl, since = 0, now = Date.now(), session: s = "", menu }) {
  const one = agents.length === 1 ? agents[0] : null;
  const { name, session: detail } = tabLabel(tab, lead, agents, s);
  const status = one ? one.status : agents.length ? tab.status : null;
  const pic = icon(lead?.program, 13, t.muted);
  const on = tab.active && space.active;
  return h_flex().id(`space-tab-${tab.id}`).h(24).flex_none().pl(pl).pr(8).gap(7).items_center().rounded(6)
    .text_size(12).cursor_pointer()
    .when(tab.settled, (el) => el.opacity(0.55))
    .when(on, (el) => el.bg(t.selected))
    .when(!on, (el) => el.hover((st) => st.bg(t.hover)))
    .on_mouse_down("left", (_e, cx) => cx.stop_propagation())
    .on_mouse_down("right", (_e, cx) => { cx.stop_propagation(); menu(); })
    .on_click((_e, cx) => {
      cx.stop_propagation();
      if (one) run("pane.focus", { pane: one.pane });
      else { if (!space.active) run("space.select", { id: space.id }); run("tab.select", { id: tab.id }); }
    })
    .child(pic ?? div().w(13).flex_none())
    .child(div().flex_none().max_w(110).truncate().text_color(status === "idle" || tab.settled ? t.muted : t.foreground).child(name))
    .when(Boolean(detail), (el) => el.child(div().flex_none().text_color(t.dim).child("·"))
      .child(div().min_w(0).flex_1().truncate().text_color(t.muted).child(detail)))
    .when(!detail, (el) => el.child(div().flex_1()))
    .when(tab.panes > 1, (el) => el.child(h_flex().id(`space-tab-panes-${tab.id}`).flex_none().gap(3).items_center().text_size(11).text_color(t.dim)
      .tooltip(`${tab.panes} panes`).child(svg("mods/paddock/icons/panels-top-left.svg").size(11)).child(String(tab.panes))))
    .when(Boolean(status), (el) => el.child(light(status, t)).child(clock(t, one && since > 0 ? now - since : null)));
}

// One agent's row, under its tab when the tab has several; `pl` from indent().
export function agentRow(a, t, { pl, since = 0, now = Date.now() } = {}) {
  const { name, session: s } = label(a);
  const pic = icon(a.program, 13, t.muted);
  return h_flex().id(`space-agent-${a.address}`).h(24).flex_none().pl(pl).pr(8).gap(7).items_center().rounded(6)
    .text_size(12).cursor_pointer()
    .when(a.focused, (el) => el.bg(t.selected))
    .when(!a.focused, (el) => el.hover((st) => st.bg(t.hover)))
    .on_mouse_down("left", (_e, cx) => cx.stop_propagation())
    .on_click((_e, cx) => { cx.stop_propagation(); run("pane.focus", { pane: a.pane }); })
    .child(pic ?? div().w(13).flex_none())
    .child(div().flex_none().max_w(110).truncate().text_color(a.status === "idle" ? t.muted : t.foreground).child(name))
    .when(Boolean(s), (el) => el.child(div().flex_none().text_color(t.dim).child("·"))
      .child(div().min_w(0).flex_1().truncate().text_color(t.muted).child(s)))
    .when(!s, (el) => el.child(div().flex_1()))
    .child(light(a.status, t))
    .child(clock(t, since > 0 ? now - since : null));
}

const treeLines = (lines, t) => lines.map((l) => div().self_start().mt(-4).w(9).h(15).mr(3).flex_none()
  .when(Boolean(l), (el) => el.border_l(1.5).border_color(t.input))
  .when(l === "└" || l === "├", (el) => el.border_b(1.5).rounded_bl(5)));

const subBox = (id, t, pl) => h_flex().id(id).h(22).flex_none().pl(pl).pr(8).items_center().rounded(6)
  .text_size(11.5).cursor_pointer().hover((st) => st.bg(t.hover))
  .on_mouse_down("left", (_e, cx) => cx.stop_propagation());

// A sub-agent's row under its parent's: tree lines, what it runs, and at the right end
// its light (and, from hooks, its time) in line with the rows above.
// A terminal sub-agent (hc run) peeks open on a click; one an agent runs inside itself
// (from its hooks) has no terminal, so a click goes to its parent.
export function subRow(item, t, { pl, listed, parent, now = Date.now() }) {
  const { lines } = item;
  if (item.hook) {
    const h = item.hook, pic = icon(parent?.program, 12, t.muted);
    return subBox(`space-hook-${parent?.address}-${h.app}-${h.id}`, t, pl)
      .tooltip(`${parent?.program?.name || h.app} subagent${h.type ? `: ${h.type}` : ""}`)
      .on_click((_e, cx) => { cx.stop_propagation(); if (parent?.pane) run("pane.focus", { pane: parent.pane }); })
      .children(treeLines(lines, t))
      .when(Boolean(pic), (el) => el.child(div().mr(6).child(pic)))
      .child(div().flex_1().min_w(0).truncate().text_color(t.muted).child(h.type || "subagent"))
      .child(div().ml(7).child(light("working", t, 7)))
      .child(div().ml(7).child(clock(t, h.at > 0 ? now - h.at : null)));
  }
  const { k } = item, pic = icon(k.program, 12, t.muted);
  return subBox(`space-sub-${k.address}`, t, pl)
    .on_click((_e, cx) => { cx.stop_propagation(); run("terminal.peek", { terminal: k.address }); })
    .children(treeLines(lines, t))
    .when(Boolean(pic), (el) => el.child(div().mr(6).child(pic)))
    .child(div().flex_1().min_w(0).truncate().text_color(t.muted).child(k.name || k.template || k.program?.name || k.address))
    .child(div().ml(7).child(light(kidStatus(k, listed), t, 7)))
    .child(div().ml(7).child(clock(t, null)));
}

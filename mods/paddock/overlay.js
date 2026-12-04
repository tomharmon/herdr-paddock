// The sidebar's own popups, opened as overlays of this mod (props.role):
//   "project-menu"  a project's right-click menu: New space here, Rename project…,
//                   Remove project
//   "edit"          a project's name
//   "add"           a new project: its name
// Styled like Herdr's menu and prompt.
import { div, svg } from "gpui-kit";
import { v_flex, h_flex, InputState, Input } from "gpui-base";
import { props, closeOverlay, openOverlay, run, theme, shared, setShared, spaces } from "herdr";
import { projectList, addProject, removeProject, renameProject, nameTaken } from "./projects.js";

export const STORE = "paddock.projects";
export const store = () => shared(STORE) ?? {};
export const project = (machine, id) => projectList(store(), machine).find((p) => p.id === id);
// A space a project's + asked for, waiting to be put in it (see claimNew).
export const CLAIM = "paddock.claim";

// A new space, put into the project once it shows up. Without a folder Herdr starts it
// in the focused terminal's folder on that machine, else in the machine's home.
export function newSpaceIn(p, machine) {
  const m = machine ?? null;
  const ids = spaces().filter((s) => (s.machine ?? null) === m).map((s) => s.id);
  setShared(CLAIM, { machine: m, project: p.id, ids, at: Date.now() });
  run("space.new", { machine: m ?? "" });
}

export class Overlay {
  init(cx) {
    const p = props();
    this.at = 0;
    this.error = null;
    this.handle = cx.focus_handle();
    if (p.role === "project-menu") { this.handle.focus(); return; }
    const was = p.role === "edit" ? project(p.machine, p.id) : null;
    this.name = InputState.new({ value: was?.name ?? "", placeholder: "" });
    this.name.on("change", (_e, cx) => { this.error = null; cx.notify(); });
    this.name.on("submit", (_e, cx) => this.submit(cx));
    const value = this.name.value();
    if (value) this.name.set_selected_range({ start: 0, end: value.length });
    this.name.focus();
    cx.timer.after(600, () => this.name.focus());
  }

  items() {
    const { machine, id } = props();
    return [
      { label: "New space here", icon: "plus", run: () => { const p = project(machine, id); if (p) newSpaceIn(p, machine); } },
      { label: "Rename project…", icon: "square-pen", run: () => openEdit(machine, id) },
      { label: "Remove project", icon: "x", line: true, run: () => setShared(STORE, removeProject(store(), machine, id)) },
    ];
  }

  choose(i) {
    const it = this.items()[i];
    if (!it) return;
    closeOverlay(props().overlay);
    it.run();
  }

  submit(cx) {
    const p = props();
    const name = this.name.value().trim();
    if (!name) { this.error = "Type a name."; cx.notify(); return; }
    if (nameTaken(store(), p.machine, name, p.role === "edit" ? p.id : null)) { this.error = "A project has that name already."; cx.notify(); return; }
    setShared(STORE, p.role === "edit" ? renameProject(store(), p.machine, p.id, name) : addProject(store(), p.machine, name));
    closeOverlay(p.overlay);
  }

  menuView(t, p) {
    const list = this.items();
    return v_flex().id("project-menu").track_focus(this.handle).w_full().min_h(0).p(5).bg(t.popover).text_size(12.8)
      .on_key_down((e, cx) => {
        if (e.key === "down") this.at = (this.at + 1) % list.length;
        else if (e.key === "up") this.at = (this.at + list.length - 1) % list.length;
        else if (e.key === "enter") this.choose(this.at);
        else if (e.key === "escape") closeOverlay(p.overlay);
        else return;
        cx.notify();
      })
      .children(list.map((it, i) => v_flex()
        .when(Boolean(it.line), (el) => el.child(div().mx(7).my(4).h(1).bg(t.border)))
        .child(h_flex().id(`pm-${i}`).h(31).px(8).gap(9).rounded(7).items_center().text_color(t.foreground)
          .when(i === this.at, (el) => el.bg(t.selected)).hover((s) => s.bg(t.hover))
          .on_click(() => this.choose(i))
          .child(it.icon ? svg(`mods/workspace-chrome/${it.icon}.svg`).size(14).flex_none().text_color(t.muted) : div().size(14).flex_none())
          .child(div().flex_1().child(it.label)))));
  }

  render() {
    const t = theme(), p = props();
    if (p.role === "project-menu") return this.menuView(t, p);
    const edit = p.role === "edit";
    const button = (id, text, primary, action) => h_flex().id(id).h(32).px(14).flex_none().items_center().rounded(8)
      .border_1().border_color(primary ? t.solid : t.input).bg(primary ? t.solid : t.raised)
      .text_color(primary ? t.solid_foreground : t.foreground).text_size(12.5).font_medium().cursor_pointer()
      .hover((s) => s.opacity(0.88)).on_click(action).child(text);
    return v_flex().id("project-dialog").track_focus(this.handle)
      .on_key_down((e, cx) => { if (e.key === "escape") { closeOverlay(p.overlay); cx.stop_propagation(); } })
      .w_full().min_h(0).p(20).gap(16).bg(t.popover).text_color(t.foreground)
      .child(h_flex().items_center()
        .child(div().flex_1().text_size(15).font_semibold().child(edit ? "Rename project" : p.machine ? `New project on ${p.machine}` : "New project"))
        .child(div().text_size(11).text_color(t.dim).child("Esc")))
      .child(v_flex().gap(6)
        .child(div().text_size(12).font_medium().text_color(t.muted).child("Name"))
        .child(div().h(34).px(10).flex().items_center().rounded(8).border_1().border_color(t.accent).bg(t.background)
          .child(Input.new(this.name).w_full().text_size(13).text_color(t.foreground)))
        .when(!edit, (el) => el.child(div().text_size(11.5).text_color(t.dim).child("Drag spaces onto it, or use its + for a new one."))))
      .when(Boolean(this.error), (el) => el.child(div().text_size(12).text_color(t.blocked).child(this.error)))
      .child(h_flex().pt(4).gap(8).justify_end()
        .child(button("pd-cancel", "Cancel", false, () => closeOverlay(p.overlay)))
        .child(button("pd-save", edit ? "Save" : "Add", true, (_e, cx) => this.submit(cx))));
  }
}

const open = (p, how) => openOverlay({ mod: "paddock", ...how, props: p });
export const openMenu = (machine, id) => open({ role: "project-menu", machine, id }, { kind: "popup", width: 200, height: 112 });
export const openEdit = (machine, id) => open({ role: "edit", machine, id }, { kind: "dialog", width: 420, height: 210 });
export const openAdd = (machine) => open({ role: "add", machine }, { kind: "dialog", width: 420, height: 230 });

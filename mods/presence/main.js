// Presence: who else is looking at which terminal.
//
// Each Herdr window marks the terminal it has focused with a core label,
// `presence.<id>=<name>|<unix seconds>`. Labels live in herdr-core, so every
// window connected to that machine sees them. A heartbeat refreshes the time;
// marks older than STALE_S are ignored (a window that crashed or lost its link).
//
// Strip: you, then everyone else. Click someone to jump to their terminal,
// right-click to follow them (jump whenever they move). Click your own name to rename.
import { View, div } from "gpui-kit";
import { h_flex, InputState, Input } from "gpui-base";
import {
  run, theme, focused, terminals, panes, spaces, hc, exec, checking, layout, window as appWindow,
} from "herdr";

const PREFIX = "presence.";
const HEARTBEAT_MS = 30_000;
const STALE_S = 95;
const REFRESH_MS = 4_000;
const BAR_PX = 28;
const PALETTE = ["ansi1", "ansi2", "ansi3", "ansi4", "ansi5", "ansi6", "ansi9", "ansi10", "ansi11", "ansi12", "ansi13", "ansi14"];

const nowS = () => Math.floor(Date.now() / 1000);
const clean = (s) => String(s ?? "").replace(/[|\n\r\t=]/g, " ").trim().slice(0, 32);

// This mod's block in the shown layout: { id, hidden }, or null.
function ownBlock(node) {
  if (!node || typeof node !== "object") return null;
  if (node.type === "block" && node.content?.mod === "presence")
    return { id: node.id, hidden: !!node.hidden, px: node.size?.px ?? null };
  for (const k of ["root", "children", "child", "sidebar", "main"]) {
    const v = node[k];
    for (const c of Array.isArray(v) ? v : v ? [v] : []) {
      const found = ownBlock(c);
      if (found) return found;
    }
  }
  return null;
}

function colorFor(id, t) {
  let h = 0;
  for (const ch of id) h = (h * 31 + ch.charCodeAt(0)) >>> 0;
  return t[PALETTE[h % PALETTE.length]] ?? t.accent;
}

export default class Presence extends View {
  init(_props, cx) {
    this.id = localStorage.getItem("presence.id");
    if (!this.id) {
      this.id = Math.random().toString(36).slice(2, 10);
      localStorage.setItem("presence.id", this.id);
    }
    this.key = PREFIX + this.id;
    this.name = localStorage.getItem("presence.name") || "";
    this.cur = null;          // terminal our mark is on
    this.following = null;    // id of the person we follow
    this.followedAt = null;   // their terminal when we last jumped
    this.editing = false;
    this.input = null;

    if (checking()) return;

    if (!this.name) {
      cx.spawn(async (cx) => {
        try {
          const [u, h] = await Promise.all([exec("whoami"), exec("hostname", ["-s"])]);
          this.setName(`${u.stdout.trim()}@${h.stdout.trim()}`, cx);
        } catch { this.setName("someone", cx); }
      });
    }
    this.syncShown(this.others());
    cx.timer.every(HEARTBEAT_MS, (cx) => this.heartbeat(cx));
    // Label-only changes don't wake render, so look again every few seconds while shown.
    // A hidden block isn't drawn, so the timer also decides when to show it again.
    cx.timer.every(REFRESH_MS, (cx) => {
      if (appWindow()?.visible === false) return;
      this.syncShown(this.others());
      cx.notify();
    });
  }

  setName(name, cx) {
    this.name = clean(name) || "someone";
    localStorage.setItem("presence.name", this.name);
    this.mark(this.cur, cx);
    cx.notify();
  }

  // Where this window should be marked: its focused terminal, nowhere while hidden.
  wanted() {
    if (appWindow()?.visible === false) return null;
    return focused()?.terminal ?? null;
  }

  label(terminal, value) {
    return hc(["label", terminal, `${this.key}=${value}`]).catch(() => {});
  }

  // Put our mark on `terminal` (null: nowhere) and take it off the old one.
  mark(terminal, cx) {
    const old = this.cur;
    this.cur = terminal;
    if (!this.name) return;
    cx.spawn(async () => {
      if (old && old !== terminal) await this.label(old, "");
      if (terminal) await this.label(terminal, `${this.name}|${nowS()}`);
    });
  }

  heartbeat(cx) {
    // Drop leftovers from an earlier run of this window (same id, other terminal).
    for (const t of terminals()) {
      if (t.labels?.[this.key] !== undefined && t.address !== this.cur) this.label(t.address, "");
    }
    this.mark(this.wanted(), cx);
    cx.notify(); // re-check staleness of others
  }

  others() {
    const now = nowS();
    const out = [];
    for (const t of terminals()) {
      for (const [k, v] of Object.entries(t.labels ?? {})) {
        if (!k.startsWith(PREFIX) || k === this.key) continue;
        const [name, ts] = String(v).split("|");
        if (!(now - Number(ts) < STALE_S)) continue;
        out.push({ id: k.slice(PREFIX.length), name, terminal: t.address, where: t.labels?.where ?? t.where ?? t.address });
      }
    }
    return out.sort((a, b) => a.name.localeCompare(b.name));
  }

  // Collapse the bar to 0 px while nobody else is around. Not layout.hide: Herdr
  // never starts a hidden block's mod, so after a restart nobody would be marked.
  syncShown(others) {
    if (this.editing) return;
    const block = ownBlock(layout());
    if (!block?.id) return;
    if (block.hidden) run("layout.show", { id: block.id }); // undo the old way of hiding
    const px = others.length === 0 ? 0 : BAR_PX;
    if (block.px !== px) run("layout.resize", { id: block.id, px });
  }

  jump(terminal) {
    const pane = panes().find((p) => p.terminal === terminal);
    if (!pane) { run("terminal.peek", { terminal }); return; }
    const space = spaces().find((s) => s.tabs.some((tb) => tb.id === pane.tab));
    if (space) run("space.select", { id: space.id });
    run("tab.select", { id: pane.tab });
    run("pane.focus", { terminal });
  }

  startEdit(cx) {
    this.editing = true;
    this.input = InputState.new({ value: this.name });
    this.input.set_selected_range({ start: 0, end: this.name.length });
    this.input.on("submit", (_e, cx) => this.finishEdit(true, cx));
    this.input.on("blur", (_e, cx) => this.finishEdit(false, cx));
    this.input.focus();
    cx.notify();
  }

  finishEdit(save, cx) {
    if (!this.editing) return;
    const value = this.input?.value();
    this.editing = false;
    this.input?.release();
    this.input = null;
    if (save && clean(value)) this.setName(value, cx);
    cx.notify();
  }

  async close() {
    if (this.cur && !checking()) await this.label(this.cur, "");
  }

  render(cx) {
    const t = theme();
    if (!checking()) {
      const want = this.wanted();
      if (want !== this.cur) this.mark(want, cx);
    }
    const others = this.others();

    // Follow: jump when the followed person moves to another terminal.
    if (this.following) {
      const p = others.find((o) => o.id === this.following);
      if (!p) { this.following = null; this.followedAt = null; }
      else if (p.terminal !== this.followedAt) {
        this.followedAt = p.terminal;
        if (p.terminal !== this.cur) this.jump(p.terminal);
      }
    }

    if (!checking()) this.syncShown(others);

    const dot = (c) => div().w(7).h(7).rounded(4).bg(c);

    const me = this.editing
      ? Input.new(this.input).w(160).h(20).px(6).rounded(5).border_1().border_color(t.accent)
          .bg(t.background).text_size(12).text_color(t.foreground)
      : h_flex().id("pr-me").gap(6).items_center().px(6).h(20).rounded(5).cursor_pointer()
          .hover((s) => s.bg(t.hover))
          .on_click((_e, cx) => this.startEdit(cx))
          .child(dot(colorFor(this.id, t)))
          .child(div().text_color(t.foreground).child(this.name || "…"))
          .child(div().text_color(t.dim).child("(you)"));

    const chip = (o) => {
      const here = o.terminal === this.cur;
      const following = o.id === this.following;
      return h_flex().id(`pr-${o.id}`).gap(6).items_center().px(6).h(20).rounded(5).cursor_pointer()
        .when(here || following, (el) => el.bg(t.selected))
        .hover((s) => s.bg(t.hover))
        .on_click(() => this.jump(o.terminal))
        .on_mouse_down("right", (_e, cx) => {
          this.following = following ? null : o.id;
          this.followedAt = null;
          cx.notify();
        })
        .child(dot(colorFor(o.id, t)))
        .child(div().text_color(t.foreground).child(o.name))
        .child(div().text_color(t.dim).truncate().max_w(220)
          .child(following ? `following · ${o.where}` : here ? "here with you" : o.where));
    };

    return h_flex().id("presence").size_full().px(8).gap(6).items_center()
      .bg(t.chrome).border_t_1().border_color(t.border).text_size(12).overflow_hidden()
      .child(me)
      .child(div().w(1).h(14).bg(t.border))
      .when(others.length === 0, (el) => el.child(div().text_color(t.dim).child("No one else here")))
      .children(others.map(chip))
      .when(others.length > 0, (el) => el.child(div().flex_1())
        .child(div().text_color(t.dim).text_size(11).child("click: go · right-click: follow")));
  }
}

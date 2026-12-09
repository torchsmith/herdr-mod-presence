# Presence

A thin bar along the bottom of the window that shows who else is looking at
this machine's terminals, and where. Each Herdr window marks the terminal it
has focused with the person's name; everyone connected to that machine sees
the marks. Click a person to jump to their terminal, right-click to follow
them. When nobody else is around, the bar hides itself.

![Presence](preview.png)

## What you see

One row, 28 px tall, docked at the bottom (`mod.json`: `"place": "bottom"`,
`"size": 28`). `chrome` background, 1 px top border in `border`, 12 px text,
8 px side padding, 6 px gaps, items vertically centred.

Left to right:

1. **You**: a 7 px round dot in your colour, your name in `foreground`, then
   "(you)" in `dim`. 20 px tall, 6 px padding, radius 5, `hover` background
   on hover.
2. A 1 × 14 px divider in `border`.
3. **One chip per other person**, sorted by name: their dot, their name in
   `foreground`, then where they are in `dim` (truncated at 220 px). "Where"
   is the terminal's `where` label (e.g. "api / fix login"), or
   "here with you" when they're on your terminal, or "following · <where>"
   while you follow them. Chips for people on your terminal or that you
   follow get a `selected` background.
4. A flexible gap, then "click: go · right-click: follow" in `dim`, 11 px.

Colours: each person's dot colour comes from a hash of their id, picked from
`ansi1`–`ansi6` and `ansi9`–`ansi14`, so a person keeps the same colour in
everyone's window.

## How it behaves

- **Marking:** whenever this window's focused terminal changes, the mod
  removes its mark from the old terminal and puts it on the new one. The mark
  is a core label: `presence.<id>=<name>|<unix seconds>`. With no focused
  terminal (a mod pane) or the window hidden, there's no mark.
- **Heartbeat:** every 30 s the mod rewrites its mark with a fresh time, and
  removes any leftover mark with its own id on other terminals (from a
  previous run).
- **Staleness:** marks older than 95 s are ignored, so a window that crashed
  or lost its connection drops off without anyone cleaning up.
- **Refresh:** every 4 s while the window is visible it reads the marks again
  (changing only a label doesn't redraw mods).
- **Collapsing:** when there are no other fresh marks, the mod shrinks its
  own layout block to 0 px (`layout.resize {id, px: 0}`); when someone
  appears it sizes it back to 28 px. This runs at start and in the 4 s
  timer. It never uses `layout.hide`, and shows the block if it finds it
  hidden. It doesn't collapse while you're renaming.
- **Click a person:** jump to their terminal: select its space and tab, then
  focus the pane. A terminal with no pane (a sub-agent) opens in a peek.
- **Right-click a person:** follow them; right-click again to stop. While
  following, every time their terminal changes you jump there. Following
  ends when they leave.
- **Click your own name:** it becomes a 160 px text field (accent border).
  Enter saves, clicking away cancels. Names are cut to 32 characters and lose
  `|`, `=`, tabs and newlines.
- **Identity:** a random 8-character id and the name are kept in the mod's
  `localStorage`. The default name is `<whoami>@<hostname -s>`.
- **Closing:** the window's mark is removed when the mod closes.
- Agent statuses (working, blocked, done, idle) aren't shown; the bar is
  about people, not agents.

## Built from

- One mod, `mods/presence/` (`main.js`, `mod.json`), a `View` subclass. No
  layout of its own and no props.
- `herdr` functions: `focused()` (the terminal to mark), `terminals()` (every
  terminal's `labels` and `address`), `panes()` and `spaces()` (to find a
  terminal's tab and space), `layout()` (to find its own block: the `block`
  node whose `content.mod` is `"presence"`, whether it's `hidden`, and its `size.px`),
  `window()` (`visible`), `theme()`, `hc()`, `exec()`, `checking()`.
- Commands: `space.select {id}`, `tab.select {id}`, `pane.focus {terminal}`,
  `terminal.peek {terminal}`, `layout.resize {id, px}`, `layout.show {id}`.
- Programs: `hc label <terminal> presence.<id>=<value>` (and `presence.<id>=`
  to remove), `whoami`, `hostname -s`.
- `gpui-base`: `h_flex`, `InputState`, `Input`.

## Watch out

- `terminals()` doesn't change when only a label changes, so without the 4 s
  `cx.notify()` new people only appear on the next heartbeat.
- Don't hide the bar with `layout.hide`. Herdr never starts a hidden
  block's mod, and the hidden state is saved: after a restart the mod never
  runs, never marks you, and never shows itself again. Collapse to 0 px.
- Drive the resize from the timer, not from `render`, so it doesn't depend
  on the bar being drawn.
- The block's size is saved like a click on the layout, so another layout
  with the bar starts collapsed until someone arrives.
- Remote terminals have `machine/` addresses (`vps/t7`); `hc label` takes
  those as they are.
- Everyone must be connected to the same machine to see each other: marks
  live in that machine's herdr-core.
- No `setTimeout`; use `cx.timer.every`. Skip every side effect when
  `checking()` is true.
- While nobody else is around the bar is collapsed, so you can only rename
  yourself while someone is there.

## Done when

- `herdr-app check mods/presence` passes.
- With nobody else around, the bar is collapsed to 0 px, and your mark is
  still on your focused terminal after quitting and reopening Herdr.
- `hc label <t> "presence.test=Alice|$(date +%s)"` on a live terminal shows
  the bar within ~4 s with an "Alice" chip naming that terminal's `where`;
  `hc label <t> presence.test=` collapses it again within ~4 s.
- `hc get <your focused terminal> --json` shows a `presence.<id>` label with
  your name, and it moves when you focus another terminal.
- Clicking the Alice chip focuses that terminal; right-clicking it shows
  "following · …".

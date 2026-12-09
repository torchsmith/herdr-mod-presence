# Presence for Herdr

A [Herdr](https://herdr.dev) bar that shows who else is looking at the same machine's terminals: each person's name and where they are. Click someone to jump to their terminal, right-click to follow them. The bar hides itself when nobody else is around.

![Presence bar](preview.png)

## Install

Ask your agent in Herdr to add `herdr.dev/mods/torchsmith/herdr-mod-presence`, or copy `mods/presence/` into `~/.config/herdr-app/mods/` yourself. It docks along the bottom the first time Herdr sees it.

Everyone who wants to show up needs it installed. People see each other when their Herdr windows are connected to the same machine (Settings → Machines, over ssh).

**Before installing:** this mod runs `hc label` to mark the terminal you're looking at with your name, and `whoami` and `hostname -s` once to pick a default name. It does not reach the network itself and reads no files.

See [RECIPE.md](RECIPE.md) for the full description.

## License

MIT

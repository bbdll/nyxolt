# Nyxolt

Nyxolt is a small top-down survival arcade game. You fly a white geometric craft on a black field and hold off waves of grey and white hostiles. Fallen enemies drop shards. Collecting them fills a level meter and opens a choice of three upgrades. Every third wave a Warden arrives. The game runs in the browser on HTML5 canvas. It has no dependencies and no network calls.

## Run

Open `index.html` in a browser, or serve the folder:

```bash
python3 -m http.server 8080
```

Then visit `http://127.0.0.1:8080/`.

Useful URLs:

- `index.html` title screen
- `index.html?demo=1` seeded late-wave fight, frozen for screenshots
- `index.html?demo=upgrade`, `?demo=pause`, `?demo=over` open those screens
- `index.html?selftest=1` pool, combo, XP, and boss checks

## Controls

| Action | Input |
| --- | --- |
| Move | WASD or arrow keys |
| Aim | Mouse. If the mouse has not moved, shots go to the nearest hostile |
| Fire | Automatic |
| Dash | Space |
| Pause | Esc or P |
| Mute | M |
| Start / restart | Enter |
| Choose an upgrade | 1, 2, 3, or click a card |

Dash has a short cooldown. A thin ring around the craft fills as the dash returns.

## Play

Waves escalate. Early waves are mostly drifters. Splitters, dashers, and orbiters join later. Every third wave a Warden enters: a large outlined octagon with its own health bar. It pauses, then fires a ring of hollow bolts. Below half health it fires a second, offset ring.

- Drifters: hexagons that weave toward you
- Splitters: outlined squares that break into two shards
- Dashers: triangles that pause, then dash on a line
- Orbiters: rings that circle, then collapse inward
- Warden: octagon boss on waves 3, 6, 9, and so on

Most kills drop white diamond shards. Nearby shards pull toward the craft. Shards fill the level meter. On level up the field pauses and you pick one of three upgrades: fire rate, pierce, shield, speed, dash cooldown, damage, split barrel, pickup range, or repair.

Kills in a short window raise the combo multiplier. Waves advance on their own after the field is clear.

Health is five pips. A shield charge absorbs one hit. Contact with a hostile or a Warden bolt costs a pip unless you are dashing or still in the post-hit window.

The game-over screen shows score, best score, waves survived, best wave, and time. Best score, best wave, mute, and craft outline stay in `localStorage`. After a best wave of 5 or higher, the title screen offers a second craft outline named Frame.

## Tech notes

- Fixed 60 Hz update with a capped accumulator so a hitch does not explode the simulation
- Object pools for player shots, Warden bolts, particles, and score popups
- Drawing uses shape, size, outline weight, and motion. The palette is black, white, and grey
- Sound is synthesized with Web Audio: short tones and noise bursts. No audio files
- System fonts only
- Layout is built for laptop widths and stays usable down to 900px
- Keyboard focus rings are visible on menus and upgrade cards

## Files

- `index.html` structure and screens
- `css/nyxolt.css` layout and OLED black-and-white theme
- `js/game.js` loop, combat, waves, shards, upgrades, HUD
- `js/audio.js` Web Audio cues
- `preview.png` late-wave capture
- `preview-title.png` title screen capture
- `preview-upgrade.png` upgrade choice capture

## License

MIT. See [LICENSE](LICENSE).

Part of my [portfolio](https://github.com/bbdll/portfolio).

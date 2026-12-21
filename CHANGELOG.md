# Changelog

## 3.0.3

- Attack rolls now trigger in worlds without Midi-QOL. Plain dnd5e 6.1 posts the attack roll as its own `attack` message, which was not recognised.

## 3.0.2

- The death sound now plays once. Only one GM client acts at a time, so a second GM tab or device no longer layers its own random sound, and duplicate "dead" effects on the same actor within five seconds are ignored.
- Restores the "Add a character" strip and collapsible character cards from 2.11.0, which were missing from 3.0.0 and 3.0.1.

## 3.0.1

- Splash images now default to `assets/critical-splash-screen/`, which is created automatically. Foundry deletes everything inside `modules/critical-splash-screen/` on each update, so images saved there were lost. Move any existing images to the new folder and re-pick them in Per-Character Setup.
- If a character's image or sound is missing, the GM gets a warning naming the file and the default image is used instead of an error.

## 3.0.0

- Updated for Foundry 14.371 and dnd5e 6.1. dnd5e 6 moved chat message data out of flags, so roll detection now reads the typed messages (usage, check, save).
- Crits now also honour the roll's own critical threshold, so Improved Critical works even when the actor flag is not set.
- Now requires Foundry 14 and dnd5e 6.0 or newer. Use 2.11.0 for older versions.

## 2.11.0

- Per-Character Setup now shows each character as a collapsible card with their token image and name.
- Added an "Add a character" strip: drag an actor in, paste a UUID, pick from a list of player characters, add them all at once, or add a blank card.
- Adding an actor that already has a card opens that card instead of duplicating it.

## 2.10.0

- Rebranded as a Fenestra Games module, with an MIT licence.
- The manifest now declares `type`, `license`, `readme`, `bugs`, `changelog`, `styles`, and `media`.
- Settings windows use a shared stylesheet (`styles/critical-splash-screen.css`) with section cards and a row layout that matches DND QuickPay.
- Added a README and wiki documentation.
- All settings text now comes from `lang/en.json`, so the module can be translated.
- The default crit and fumble images now point at the bundled `DefaultCritP4.webp` and `DefaultFumbleP4.webp`.

## 2.9.1

- Per-character setup and global settings are now two separate menus.
- Characters are added by dragging an actor in or pasting an Actor UUID.
- Crit and fumble sounds play independently of the splash image.

# Changelog

## 3.0.1

- Splash images now default to `assets/critical-splash-screen/`, which is created automatically. Foundry deletes everything inside `modules/critical-splash-screen/` on each update, so images saved there were lost. Move any existing images to the new folder and re-pick them in Per-Character Setup.
- If a character's image or sound is missing, the GM gets a warning naming the file and the default image is used instead of an error.

## 3.0.0

- Updated for Foundry 14.371 and dnd5e 6.1. dnd5e 6 moved chat message data out of flags, so roll detection now reads the typed messages (usage, check, save).
- Crits now also honour the roll's own critical threshold, so Improved Critical works even when the actor flag is not set.
- Now requires Foundry 14 and dnd5e 6.0 or newer. Use 2.11.0 for older versions.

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

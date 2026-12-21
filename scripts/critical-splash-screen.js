/**
 * CRITICAL SPLASH SCREENS MODULE — dnd5e + Sequencer
 *
 * Detects a natural 20 (crit) or natural 1 (fumble) on:
 *   - attack rolls
 *   - death saving throws
 *   - ability checks
 *   - skill checks
 * and displays a per-character static image as a screen-space overlay
 * (always visible regardless of vision or fog of war), optionally
 * with a sound that plays alongside it. The image is chosen by which
 * character rolled, not which user account triggered the roll (useful
 * since a GM often rolls on a player's behalf).
 *
 * Also plays a random sound from a configured folder whenever a token
 * gets the "dead" status effect, and universal crit/fumble sound
 * folders used as a fallback when a character has no custom sound set.
 *
 * IMPORTANT: all of this logic runs on the GM's client only. Document
 * hooks (createChatMessage, updateChatMessage, createActiveEffect)
 * fire on every connected client, so without this restriction, each
 * player's client would independently pick its own random sound and
 * broadcast it, causing multiple different sounds to overlap.
 *
 * CONFIGURATION
 * Go to Game Settings > Configure Settings > Module Settings, find
 * "Critical Splash Screens". Two separate buttons: "Global Settings"
 * and "Per-Character Setup".
 */

const MODULE_ID = "critical-splash-screen";

// User images live outside modules/ because Foundry deletes and replaces the
// whole module folder on every update.
const USER_IMAGES_PATH = "assets/critical-splash-screen";

const DEFAULT_ANIMATION_ENTRY = {
  duration: 2000,
  fadeIn: 300,
  fadeOut: 300
};

// No seed data, add characters via the config menu after installing.
const SEED_ANIMATIONS = {};
const SEED_FUMBLE_ANIMATIONS = {};

/**
 * Pulls an Actor id out of a dropped or pasted value. Accepts a bare
 * Actor id, a full UUID like "Actor.abc123", or a Compendium UUID.
 * Returns null if nothing resolvable was found.
 */
function resolveActorIdFromInput(value) {
  if (!value) return null;
  const trimmed = value.trim();
  if (!trimmed) return null;

  if (trimmed.includes(".") || trimmed.startsWith("Compendium")) {
    const doc = fromUuidSync(trimmed);
    return doc?.id ?? null;
  }

  // Bare id — confirm it actually resolves to a real actor
  return game.actors.get(trimmed)?.id ?? null;
}

/**
 * GLOBAL SETTINGS menu — scale, default images, sound folders.
 */
class GlobalSettingsConfig extends foundry.applications.api.HandlebarsApplicationMixin(
  foundry.applications.api.ApplicationV2
) {
  static DEFAULT_OPTIONS = {
    id: "css-global-settings",
    classes: ["css-settings"],
    tag: "form",
    window: {
      title: "CSS.Global.Title",
      icon: "fas fa-sliders-h",
      resizable: true
    },
    position: {
      width: 560,
      height: "auto"
    },
    form: {
      handler: GlobalSettingsConfig.onSubmit,
      submitOnChange: false,
      closeOnSubmit: true
    },
    actions: {
      pickImage: GlobalSettingsConfig.onPickImage
    }
  };

  static PARTS = {
    form: {
      template: `modules/${MODULE_ID}/templates/global-config.hbs`,
      scrollable: [""]
    }
  };

  async _prepareContext() {
    return {
      scale: game.settings.get(MODULE_ID, "screenScale"),
      defaultCrit: game.settings.get(MODULE_ID, "defaultAnimation").file,
      defaultFumble: game.settings.get(MODULE_ID, "defaultFumbleAnimation").file,
      deathSoundFolder: game.settings.get(MODULE_ID, "deathSoundFolder"),
      critSoundFolder: game.settings.get(MODULE_ID, "critSoundFolder"),
      fumbleSoundFolder: game.settings.get(MODULE_ID, "fumbleSoundFolder")
    };
  }

  static onPickImage(event, target) {
    const targetName = target.dataset.target;
    const pickerType = target.dataset.pickerType || "image";
    const input = this.element.querySelector(`[name="${targetName}"]`);
    const current = input?.value || (pickerType === "image" ? USER_IMAGES_PATH : "");

    const FP = foundry.applications?.apps?.FilePicker?.implementation ?? FilePicker;
    new FP({
      type: pickerType,
      current,
      callback: (path) => {
        if (input) input.value = path;
      }
    }).render(true);
  }

  static async onSubmit(event, form, formData) {
    const data = foundry.utils.expandObject(formData.object);
    const scale = Number(data.scale) || 1;

    await game.settings.set(MODULE_ID, "screenScale", scale);
    await game.settings.set(MODULE_ID, "defaultAnimation", {
      file: data.defaultCrit ?? "",
      ...DEFAULT_ANIMATION_ENTRY
    });
    await game.settings.set(MODULE_ID, "defaultFumbleAnimation", {
      file: data.defaultFumble ?? "",
      ...DEFAULT_ANIMATION_ENTRY
    });
    await game.settings.set(MODULE_ID, "deathSoundFolder", data.deathSoundFolder ?? "/sound/Dying");
    await game.settings.set(MODULE_ID, "critSoundFolder", data.critSoundFolder ?? "");
    await game.settings.set(MODULE_ID, "fumbleSoundFolder", data.fumbleSoundFolder ?? "");

    ui.notifications.info(game.i18n.localize("CSS.Global.Saved"));
  }
}

/**
 * PER-CHARACTER SETUP menu — images, sounds, crit thresholds.
 */
class CharacterConfig extends foundry.applications.api.HandlebarsApplicationMixin(
  foundry.applications.api.ApplicationV2
) {
  constructor(options = {}) {
    super(options);

    const animations = game.settings.get(MODULE_ID, "animations");
    const fumbleAnimations = game.settings.get(MODULE_ID, "fumbleAnimations");
    const criticalThresholds = game.settings.get(MODULE_ID, "criticalThresholds");
    const actorIds = new Set([
      ...Object.keys(animations),
      ...Object.keys(fumbleAnimations),
      ...Object.keys(criticalThresholds)
    ]);

    this.rows = [...actorIds].map((id) => ({
      actorId: id,
      critFile: animations[id]?.file ?? "",
      critSound: animations[id]?.sound ?? "",
      fumbleFile: fumbleAnimations[id]?.file ?? "",
      fumbleSound: fumbleAnimations[id]?.sound ?? "",
      critThreshold: criticalThresholds[id] ?? "",
      open: false
    }));
  }

  static DEFAULT_OPTIONS = {
    id: "css-character-config",
    classes: ["css-settings"],
    tag: "form",
    window: {
      title: "CSS.Character.Title",
      icon: "fas fa-users",
      resizable: true
    },
    position: {
      width: 720,
      height: 700
    },
    form: {
      handler: CharacterConfig.onSubmit,
      submitOnChange: false,
      closeOnSubmit: true
    },
    actions: {
      addRow: CharacterConfig.onAddRow,
      addSelected: CharacterConfig.onAddSelected,
      addFromInput: CharacterConfig.onAddFromInput,
      addAllPlayers: CharacterConfig.onAddAllPlayers,
      deleteRow: CharacterConfig.onDeleteRow,
      pickImage: CharacterConfig.onPickImage
    }
  };

  static PARTS = {
    form: {
      template: `modules/${MODULE_ID}/templates/character-config.hbs`,
      scrollable: [""]
    }
  };

  async _prepareContext() {
    const rows = this.rows.map((row) => {
      const actor = row.actorId ? game.actors.get(row.actorId) : null;
      return {
        ...row,
        actorName: actor?.name
          ?? (row.actorId ? game.i18n.localize("CSS.Character.UnresolvedActor") : game.i18n.localize("CSS.Character.NewCharacter")),
        actorImg: actor?.prototypeToken?.texture?.src ?? actor?.img ?? "icons/svg/mystery-man.svg"
      };
    });

    const used = new Set(this.rows.map((row) => row.actorId));
    const available = game.actors
      .filter((a) => a.type === "character" && a.hasPlayerOwner && !used.has(a.id))
      .map((a) => ({ id: a.id, name: a.name }))
      .sort((a, b) => a.name.localeCompare(b.name));

    return { rows, available };
  }

  /**
   * Reads whatever is currently typed/set in the DOM back into this.rows,
   * so that re-rendering (add/delete a row) never wipes unsaved input.
   */
  _syncRowsFromDOM() {
    if (!this.element) return;
    const form = this.element;

    this.rows = this.rows.map((row, index) => {
      const get = (field) => form.querySelector(`[name="rows.${index}.${field}"]`)?.value ?? row[field];
      return {
        actorId: get("actorId"),
        critFile: get("critFile"),
        critSound: get("critSound"),
        fumbleFile: get("fumbleFile"),
        fumbleSound: get("fumbleSound"),
        critThreshold: get("critThreshold"),
        open: form.querySelector(`details[data-row="${index}"]`)?.open ?? row.open
      };
    });
  }

  /**
   * Adds a card for an actor id, or opens and scrolls to the existing card
   * if that actor is already set up.
   */
  _addActor(actorId) {
    this._syncRowsFromDOM();
    const existing = this.rows.find((row) => row.actorId === actorId);
    if (existing) {
      existing.open = true;
    } else {
      this.rows.push({
        actorId, critFile: "", critSound: "", fumbleFile: "", fumbleSound: "", critThreshold: "", open: true
      });
    }
    this._scrollToActor = actorId;
    return this.render();
  }

  static onAddSelected() {
    const select = this.element.querySelector("select.css-add-select");
    const id = select?.value;
    if (id) this._addActor(id);
  }

  static onAddFromInput() {
    const input = this.element.querySelector("input.css-add-input");
    const id = resolveActorIdFromInput(input?.value);
    if (!id) {
      ui.notifications.warn(game.i18n.localize("CSS.Character.DropFailed"));
      return;
    }
    this._addActor(id);
  }

  static onAddAllPlayers() {
    this._syncRowsFromDOM();
    const used = new Set(this.rows.map((row) => row.actorId));
    for (const actor of game.actors) {
      if (actor.type !== "character" || !actor.hasPlayerOwner || used.has(actor.id)) continue;
      this.rows.push({
        actorId: actor.id, critFile: "", critSound: "", fumbleFile: "", fumbleSound: "", critThreshold: "", open: false
      });
    }
    this.render();
  }

  static onAddRow() {
    this._syncRowsFromDOM();
    this.rows.push({ actorId: "", critFile: "", critSound: "", fumbleFile: "", fumbleSound: "", critThreshold: "", open: true });
    this.render();
  }

  static onDeleteRow(event, target) {
    this._syncRowsFromDOM();
    const index = Number(target.dataset.index);
    this.rows.splice(index, 1);
    this.render();
  }

  static onPickImage(event, target) {
    const targetName = target.dataset.target;
    const pickerType = target.dataset.pickerType || "image";
    const input = this.element.querySelector(`[name="${targetName}"]`);
    const current = input?.value || (pickerType === "image" ? USER_IMAGES_PATH : "");

    const FP = foundry.applications?.apps?.FilePicker?.implementation ?? FilePicker;
    new FP({
      type: pickerType,
      current,
      callback: (path) => {
        if (input) input.value = path;
      }
    }).render(true);
  }

  /**
   * Wires up drag-and-drop-an-actor and live name resolution on every
   * actor-id input, since these aren't part of the standard actions system.
   */
  _onRender(context, options) {
    super._onRender?.(context, options);

    // Add-a-character strip: drop an actor, or paste an id/UUID and press Enter.
    const drop = this.element.querySelector(".css-add-drop");
    const addInput = this.element.querySelector("input.css-add-input");
    if (drop) {
      drop.addEventListener("dragover", (event) => event.preventDefault());
      drop.addEventListener("drop", (event) => {
        event.preventDefault();
        let data;
        try {
          data = JSON.parse(event.dataTransfer.getData("text/plain"));
        } catch (err) {
          return;
        }
        if (data?.type !== "Actor" || !data.uuid) return;
        const actor = fromUuidSync(data.uuid);
        if (!actor) {
          ui.notifications.warn(game.i18n.localize("CSS.Character.DropFailed"));
          return;
        }
        this._addActor(actor.id);
      });
    }
    if (addInput) {
      addInput.addEventListener("keydown", (event) => {
        if (event.key !== "Enter") return;
        event.preventDefault();
        CharacterConfig.onAddFromInput.call(this);
      });
    }

    if (this._scrollToActor) {
      const target = this.element.querySelector(`details[data-actor="${this._scrollToActor}"]`);
      target?.scrollIntoView({ block: "nearest" });
      this._scrollToActor = null;
    }

    const inputs = this.element.querySelectorAll("input[data-actor-drop]");
    for (const input of inputs) {
      const card = input.closest("details");
      const nameDisplay = card?.querySelector(".css-card-name");
      const imgDisplay = card?.querySelector(".css-card-img");

      const updateName = () => {
        if (!nameDisplay) return;
        const id = resolveActorIdFromInput(input.value);
        const actor = id ? game.actors.get(id) : null;
        nameDisplay.textContent = actor?.name
          ?? (input.value ? game.i18n.localize("CSS.Character.NotFound") : game.i18n.localize("CSS.Character.NewCharacter"));
        if (imgDisplay) imgDisplay.src = actor?.prototypeToken?.texture?.src ?? actor?.img ?? "icons/svg/mystery-man.svg";
      };

      input.addEventListener("input", updateName);
      input.addEventListener("blur", () => {
        const id = resolveActorIdFromInput(input.value);
        if (id) input.value = id;
        updateName();
      });

      input.addEventListener("dragover", (event) => {
        event.preventDefault();
      });

      input.addEventListener("drop", (event) => {
        event.preventDefault();
        let data;
        try {
          data = JSON.parse(event.dataTransfer.getData("text/plain"));
        } catch (err) {
          return;
        }
        if (data?.type !== "Actor" || !data.uuid) return;

        const actor = fromUuidSync(data.uuid);
        if (!actor) {
          ui.notifications.warn(game.i18n.localize("CSS.Character.DropFailed"));
          return;
        }

        input.value = actor.id;
        updateName();
      });
    }
  }

  static async onSubmit(event, form, formData) {
    const data = foundry.utils.expandObject(formData.object);
    const rows = data.rows ? Object.values(data.rows) : [];

    const animations = {};
    const fumbleAnimations = {};
    const criticalThresholds = {};

    for (const row of rows) {
      const actorId = resolveActorIdFromInput(row.actorId);
      if (!actorId) continue;

      if (row.critFile) {
        animations[actorId] = { file: row.critFile, ...DEFAULT_ANIMATION_ENTRY };
        if (row.critSound) animations[actorId].sound = row.critSound;
      }
      if (row.fumbleFile) {
        fumbleAnimations[actorId] = { file: row.fumbleFile, ...DEFAULT_ANIMATION_ENTRY };
        if (row.fumbleSound) fumbleAnimations[actorId].sound = row.fumbleSound;
      }
      const threshold = Number(row.critThreshold);
      if (row.critThreshold && Number.isInteger(threshold) && threshold >= 2 && threshold <= 20) {
        criticalThresholds[actorId] = threshold;
      }
    }

    await game.settings.set(MODULE_ID, "animations", animations);
    await game.settings.set(MODULE_ID, "fumbleAnimations", fumbleAnimations);
    await game.settings.set(MODULE_ID, "criticalThresholds", criticalThresholds);

    ui.notifications.info(game.i18n.localize("CSS.Character.Saved"));
  }
}

Hooks.once("init", () => {
  game.settings.register(MODULE_ID, "screenScale", {
    scope: "world",
    config: false,
    type: Number,
    default: 1
  });

  game.settings.register(MODULE_ID, "animations", {
    scope: "world",
    config: false,
    type: Object,
    default: SEED_ANIMATIONS
  });

  game.settings.register(MODULE_ID, "fumbleAnimations", {
    scope: "world",
    config: false,
    type: Object,
    default: SEED_FUMBLE_ANIMATIONS
  });

  game.settings.register(MODULE_ID, "criticalThresholds", {
    scope: "world",
    config: false,
    type: Object,
    default: {}
  });

  game.settings.register(MODULE_ID, "defaultAnimation", {
    scope: "world",
    config: false,
    type: Object,
    default: { file: "modules/critical-splash-screen/images/DefaultCritP4.webp", ...DEFAULT_ANIMATION_ENTRY }
  });

  game.settings.register(MODULE_ID, "defaultFumbleAnimation", {
    scope: "world",
    config: false,
    type: Object,
    default: { file: "modules/critical-splash-screen/images/DefaultFumbleP4.webp", ...DEFAULT_ANIMATION_ENTRY }
  });

  game.settings.register(MODULE_ID, "deathSoundFolder", {
    scope: "world",
    config: false,
    type: String,
    default: "/sound/Dying"
  });

  game.settings.register(MODULE_ID, "critSoundFolder", {
    scope: "world",
    config: false,
    type: String,
    default: ""
  });

  game.settings.register(MODULE_ID, "fumbleSoundFolder", {
    scope: "world",
    config: false,
    type: String,
    default: ""
  });

  game.settings.registerMenu(MODULE_ID, "globalSettingsMenu", {
    name: "CSS.Global.MenuName",
    label: "CSS.Global.MenuLabel",
    hint: "CSS.Global.MenuHint",
    icon: "fas fa-sliders-h",
    type: GlobalSettingsConfig,
    restricted: true
  });

  game.settings.registerMenu(MODULE_ID, "characterConfigMenu", {
    name: "CSS.Character.MenuName",
    label: "CSS.Character.MenuLabel",
    hint: "CSS.Character.MenuHint",
    icon: "fas fa-users",
    type: CharacterConfig,
    restricted: true
  });
});

// dnd5e v14 splits roll type info across two different flag locations
// depending on the roll: attacks go through the activity system, while
// skill checks, ability checks and death saves use flags.dnd5e.roll.type
const ELIGIBLE_ROLL_TYPES = ["attack", "skill", "ability", "death"];

function getRollType(message) {
  const sys = message.system ?? {};

  // dnd5e 6.x: chat messages are typed and carry their data in message.system.
  // Vanilla dnd5e posts the attack roll as its own "attack" message. With
  // Midi-QOL the roll sits on the "usage" card instead.
  if (message.type === "attack") return "attack";
  if (message.type === "usage" && sys.activity?.type === "attack") return "attack";
  if (message.type === "check") {
    if (sys.skill || sys.type === "skill") return "skill";
    if (sys.type === "ability") return "ability";
    return null;
  }
  if (message.type === "save" && sys.type === "death") return "death";

  // Last resort: the roll itself says what it is.
  const kind = message.rolls?.[0]?.options?.rollType;
  if (kind === "attack" || kind === "death") return kind;

  // dnd5e 5.x fallback: roll info lived in flags.
  if (message.flags?.dnd5e?.activity?.type === "attack") return "attack";
  return message.flags?.dnd5e?.roll?.type ?? null;
}

function isNaturalTwenty(roll) {
  if (!roll?.dice?.length) return false;
  const d20 = roll.dice.find((d) => d.faces === 20);
  if (!d20) return false;
  // Handles advantage/disadvantage: only the "active" (counted) die matters
  return d20.results.some((r) => r.active && r.result === 20);
}

function isNaturalOne(roll) {
  if (!roll?.dice?.length) return false;
  const d20 = roll.dice.find((d) => d.faces === 20);
  if (!d20) return false;
  return d20.results.some((r) => r.active && r.result === 1);
}

function isNaturalAtLeast(roll, threshold) {
  if (!roll?.dice?.length) return false;
  const d20 = roll.dice.find((d) => d.faces === 20);
  if (!d20) return false;
  return d20.results.some((r) => r.active && r.result >= threshold);
}

async function pickRandomFileFromFolder(folderPath) {
  if (!folderPath) return null;
  try {
    const FP = foundry.applications?.apps?.FilePicker?.implementation ?? FilePicker;
    const folder = await FP.browse("data", folderPath);
    if (!folder.files.length) return null;
    return folder.files[Math.floor(Math.random() * folder.files.length)];
  } catch (err) {
    console.warn(`Critical Splash Screens: could not browse folder "${folderPath}".`, err);
    return null;
  }
}

/**
 * Makes sure assets/critical-splash-screen exists, so the file picker has
 * somewhere safe to land when a GM saves a new splash image. Unlike the
 * module's own folder, it survives module updates.
 */
async function ensureImagesFolder() {
  const FP = foundry.applications?.apps?.FilePicker?.implementation ?? FilePicker;
  for (const path of ["assets", USER_IMAGES_PATH]) {
    try {
      await FP.browse("data", path);
    } catch (err) {
      try {
        await FP.createDirectory("data", path);
        console.log(`Critical Splash Screens | Created missing folder: ${path}`);
      } catch (createErr) {
        console.warn(`Critical Splash Screens: could not create ${path}.`, createErr);
      }
    }
  }
}

const warnedMissingFiles = new Set();

/**
 * Returns the path if the file exists on the server, otherwise null. The GM
 * is told once per file per session, since only the GM client runs this.
 */
async function existingFileOrNull(path, label) {
  if (!path) return null;
  let exists = false;
  try {
    exists = await foundry.canvas.srcExists(path);
  } catch (err) {
    exists = true; // could not check, let Sequencer try
  }
  if (exists) return path;

  if (!warnedMissingFiles.has(path)) {
    warnedMissingFiles.add(path);
    ui.notifications.warn(`Critical Splash Screens: ${label} not found: ${path}`, { permanent: true });
    console.warn(`Critical Splash Screens | ${label} not found: ${path}`);
  }
  return null;
}

/**
 * True only on the one client that should act. Several GM clients can be
 * connected at once (two tabs, a second device, an assistant GM), and each
 * would otherwise run the same handler and play its own random sound.
 */
function isActingGM() {
  return game.user.isGM && game.users.activeGM?.id === game.user.id;
}

Hooks.once("ready", () => {
  const handledMessageIds = new Set();
  const recentDeaths = new Map();

  if (game.user.isGM) {
    ensureImagesFolder();
  }

  async function handleMessage(message) {
    // Only the GM's client runs this. createChatMessage/updateChatMessage
    // fire on every connected client, and Sequencer's .play() already
    // broadcasts to everyone from a single call, so running this on
    // every client would multiply effects/sounds.
    if (!isActingGM()) return;

    if (handledMessageIds.has(message.id)) return;

    const rollType = getRollType(message);
    if (!ELIGIBLE_ROLL_TYPES.includes(rollType)) return;

    const roll = message.rolls?.[0];
    if (!roll) return;

    const actor = message.speaker?.actor
      ? game.actors.get(message.speaker.actor)
      : (message.author ?? game.users.get(message.user))?.character;
    if (!actor) {
      console.warn("Critical Splash Screens: could not resolve an actor for this roll.");
      return;
    }

    // Crit threshold priority: manual override from the config menu, then
    // the actual dnd5e flag a feature like Improved Critical sets on the
    // actor (flags.dnd5e.weaponCriticalThreshold), then plain nat 20.
    const criticalThresholds = game.settings.get(MODULE_ID, "criticalThresholds");
    const manualThreshold = criticalThresholds[actor.id];
    const flagThreshold = actor.flags?.dnd5e?.weaponCriticalThreshold;
    const effectiveThreshold =
      manualThreshold ?? (typeof flagThreshold === "number" && flagThreshold < 20 ? flagThreshold : null);

    // roll.isCritical already respects the roll's own criticalSuccess option,
    // which dnd5e sets from things like Improved Critical, so it is checked
    // alongside the manual and flag thresholds.
    const isCrit = manualThreshold
      ? isNaturalAtLeast(roll, manualThreshold)
      : ((roll.isCritical ?? isNaturalTwenty(roll))
        || (effectiveThreshold ? isNaturalAtLeast(roll, effectiveThreshold) : false));
    const isFumble = roll.isFumble ?? isNaturalOne(roll);
    if (!isCrit && !isFumble) return;

    // Mark as handled now that we have a roll and know its outcome,
    // so a later updateChatMessage for the same message doesn't fire twice
    handledMessageIds.add(message.id);

    const animations = game.settings.get(MODULE_ID, isCrit ? "animations" : "fumbleAnimations");
    const fallback = game.settings.get(MODULE_ID, isCrit ? "defaultAnimation" : "defaultFumbleAnimation");
    const anim = animations[actor.id] ?? fallback;
    const scale = game.settings.get(MODULE_ID, "screenScale");

    // Custom sound takes priority. If there's no custom sound set, fall
    // back to a random pick from the universal crit/fumble sound folder.
    // This runs regardless of whether an image is set, so a character
    // with no custom image (falling back to the default splash) still
    // gets a sound.
    let soundFile = await existingFileOrNull(anim?.sound, "custom sound");
    if (!soundFile) {
      const folderSetting = isCrit ? "critSoundFolder" : "fumbleSoundFolder";
      const soundFolder = game.settings.get(MODULE_ID, folderSetting);
      soundFile = await pickRandomFileFromFolder(soundFolder);
    }

    // If the character's own image is missing, fall back to the default
    // splash rather than failing silently.
    let imageFile = await existingFileOrNull(anim?.file, "splash image");
    if (!imageFile && anim?.file && fallback?.file && fallback.file !== anim.file) {
      imageFile = await existingFileOrNull(fallback.file, "default splash image");
    }

    // Nothing to show and nothing to play, genuinely nothing to do.
    if (!imageFile && !soundFile) return;

    const sequence = new Sequence();

    if (imageFile) {
      sequence
        .effect()
        .file(imageFile)
        .screenSpace()
        .screenSpaceAnchor({ x: 0.5, y: 0.5 })
        .screenSpaceScale({ x: scale, y: scale, fitX: true, fitY: true })
        .duration(anim.duration ?? 2000)
        .fadeIn(anim.fadeIn ?? 300)
        .fadeOut(anim.fadeOut ?? 300);
    }

    if (soundFile) {
      sequence.sound().file(soundFile).volume(0.8);
    }

    sequence.play();
  }

  Hooks.on("createChatMessage", handleMessage);
  Hooks.on("updateChatMessage", handleMessage);

  Hooks.on("createActiveEffect", async (effect) => {
    // Same reasoning as above: GM client only, or every connected
    // player's client would each pick and broadcast their own
    // random death sound.
    if (!isActingGM()) return;
    if (!effect.statuses?.has("dead")) return;

    // The same death can create more than one "dead" effect (linked and
    // unlinked tokens, other modules re-applying it), so only play once per
    // actor within a few seconds.
    const deathKey = effect.parent?.uuid ?? effect.uuid;
    const now = Date.now();
    if (now - (recentDeaths.get(deathKey) ?? 0) < 5000) return;
    recentDeaths.set(deathKey, now);

    const folderPath = game.settings.get(MODULE_ID, "deathSoundFolder");
    const chosen = await pickRandomFileFromFolder(folderPath);
    if (!chosen) return;

    console.log(`Critical Splash Screens | Death sound: ${chosen}`);
    const AH = foundry.audio?.AudioHelper ?? AudioHelper;
    AH.play({ src: chosen, volume: 0.8, autoplay: true, loop: false }, true);
  });

  console.log("Critical Splash Screens | Ready, listening for natural 20s and 1s.");
});

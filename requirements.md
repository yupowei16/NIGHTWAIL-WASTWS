# Nightwail Wastes — Product Requirements

## Player-facing experience

- All player-visible game copy is English, including menus, HUD, inventory, map, shop, settings, controls, notifications, item/enemy/region labels, and page/share metadata.
- The interface should retain the dark field-terminal visual direction while remaining legible and usable on desktop and mobile screens.

## Gameplay and world interaction

- A new game starts with exactly **$2,000**. Continuing a saved game preserves its saved balance.
- The player and living zombies must not overlap in the horizontal play space; dead zombies do not block movement.
- Solid environment props must block both the player and zombies across wild, city, and landmark placements. Rectangular footprints follow their actual yaw, and spawned zombies must not appear inside obstacles.
- When a collidable prop is destroyed or launched from its original location, its old static collider must be removed so it cannot block an empty space.
- The lake surface is traversable: the player can walk across deep water while remaining supported at the waterline.
- The expanded world map keeps terrain, exploration fog, world bounds, landmarks, and actor markers aligned at the same scale.
- Animated zombie models remain pinned to their logical actor/collision root; locomotion translation and yaw are driven by gameplay rather than baked root-motion tracks.

## Existing game direction

- Preserve the open-world first-person zombie-survival loop, animated zombie models, and existing 3D environment and weapon assets while refining gameplay and presentation.

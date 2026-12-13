/**
 * Issue #11: the backpack key closed the bag instead of moving an item.
 *
 * `SWAP_INVENTORY` funnels through `TryPlayerUnwell`, whose first line is the
 * C#'s `BlockAction(checkBackpack: true)` auto-close. That is right for every
 * other command — the bag snaps shut when you do something else — but wrong for
 * the one command whose entire purpose is to act on an *open* bag: pressing the
 * key closed it, and the item never moved.
 *
 * The fix is a parameter on `TryPlayerUnwell`, defaulting to the C# behaviour so
 * every other call site is unchanged, and `false` at the swap arm.
 */

import { beforeEach, describe, expect, it } from "vitest";
import { readFileSync } from "node:fs";
import { join } from "node:path";

import { Actor } from "@data/Actor";
import { DollPart } from "@data/Doll";
import { Faction } from "@data/Faction";
import { Map as GameMap } from "@data/Map";
import { Models } from "@data/Models";
import { PlayerController } from "@data/PlayerController";
import { Point } from "@engine/Point";
import { RogueGame } from "@engine/RogueGame";
import { Ruleset, Session } from "@engine/Session";
import { ItemBackpack } from "@engine/items/ItemBackpack";
import { ActorID, GameActors } from "@gameplay/GameActors";
import { GameItems, ItemID } from "@gameplay/GameItems";
import { GameTiles } from "@gameplay/GameTiles";
import { isBackpackOpen, openBackpack } from "@gameplay/Backpacks";
import { NullRogueUI } from "@ui/NullRogueUI";

const survivors = new Faction("The Survivors", "survivor");

let game: RogueGame;
let player: Actor;
let pack: ItemBackpack;

const wearAndOpen = (): void => {
  pack.equippedPart = DollPart.BACK;
  expect(openBackpack(player).ok).toBe(true);
  expect(isBackpackOpen(player)).toBe(true);
};

beforeEach(() => {
  new GameActors();
  new GameItems();
  new GameTiles();
  Session.useSeed(1);
  Session.get().ruleset = Ruleset.STILL_ALIVE;
  game = new RogueGame(new NullRogueUI());
  (game as unknown as { RedrawPlayScreen(): void }).RedrawPlayScreen = () => {};

  const map = new GameMap(1, "test", 20, 20);
  player = new Actor(Models.actors.get(ActorID.MALE_CIVILIAN)!, survivors, "you");
  player.controller = new PlayerController();
  map.placeActor(player, new Point(10, 10));
  game.m_Player = player;
  Session.get().currentMap = map;

  pack = new ItemBackpack(Models.items.get(ItemID.BACKPACK_SATCHEL));
  player.inventory!.addAll(pack);
});

describe("issue #11: the swap command keeps the bag open", () => {
  it("still auto-closes the bag for an ordinary command", async () => {
    wearAndOpen();

    await game.TryPlayerUnwell();

    expect(isBackpackOpen(player), "BlockAction's default behaviour").toBe(false);
  });

  it("leaves the bag open when the swap command opts out", async () => {
    wearAndOpen();

    await game.TryPlayerUnwell(false);

    expect(isBackpackOpen(player), "the bag must survive the keypress").toBe(
      true,
    );
  });

  it("wires the opt-out to SWAP_INVENTORY and nowhere else", () => {
    // Behaviour test above plus this one: the parameter could exist and no call
    // site could use it, which is the failure mode a unit test of the parameter
    // alone cannot see.
    const src = readFileSync(join(__dirname, "../src/engine/RogueGame.ts"), "utf8");
    const swapAt = src.indexOf("case PlayerCommand.SWAP_INVENTORY");
    expect(swapAt).toBeGreaterThan(0);
    const arm = src.slice(swapAt, swapAt + 400);
    expect(arm).toContain("TryPlayerUnwell(false)");
    expect(src).toContain("autoCloseBackpackOnUnwell: boolean = true");
  });
});

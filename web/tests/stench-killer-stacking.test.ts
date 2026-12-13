/**
 * Issue #15: odor suppressor layers stacked instead of resetting.
 *
 * The C# sets the counter (`sprayOn.OdorSuppressorCounter = suppressor.Strength`,
 * `RogueGame.cs:16105`) and this port added to it, so two sprays of the same
 * stench killer gave twice the duration — and a second player could keep a target
 * permanently suppressed. The issue's wording is the rule: "should only be able
 * to get 1 layer on and reset that layer if the player re-apply the supressant".
 */

import { beforeEach, describe, expect, it } from "vitest";

import { Actor } from "@data/Actor";
import { Faction } from "@data/Faction";
import { Map as GameMap } from "@data/Map";
import { Models } from "@data/Models";
import { PlayerController } from "@data/PlayerController";
import { Point } from "@engine/Point";
import { RogueGame } from "@engine/RogueGame";
import { Ruleset, Session } from "@engine/Session";
import { ItemSprayScent } from "@engine/items/ItemMisc";
import { ActorID, GameActors } from "@gameplay/GameActors";
import { GameItems, ItemID } from "@gameplay/GameItems";
import { GameTiles } from "@gameplay/GameTiles";
import { NullRogueUI } from "@ui/NullRogueUI";

const survivors = new Faction("The Survivors", "survivor");

let game: RogueGame;
let sprayer: Actor;
let target: Actor;
let spray: ItemSprayScent;
let map: GameMap;

beforeEach(() => {
  new GameActors();
  new GameItems();
  new GameTiles();
  Session.useSeed(1);
  Session.get().ruleset = Ruleset.STILL_ALIVE;
  game = new RogueGame(new NullRogueUI());
  (game as unknown as { RedrawPlayScreen(): void }).RedrawPlayScreen = () => {};

  map = new GameMap(1, "test", 20, 20);
  sprayer = new Actor(Models.actors.get(ActorID.MALE_CIVILIAN)!, survivors, "you");
  sprayer.controller = new PlayerController();
  map.placeActor(sprayer, new Point(10, 10));
  target = new Actor(Models.actors.get(ActorID.MALE_CIVILIAN)!, survivors, "friend");
  target.controller = new PlayerController();
  map.placeActor(target, new Point(10, 11));
  game.m_Player = sprayer;
  Session.get().currentMap = map;

  spray = new ItemSprayScent(
    Models.items.get(ItemID.SCENT_SPRAY_STENCH_KILLER)!,
  );
  sprayer.inventory!.addAll(spray);
  spray.equippedPart = spray.model.equipmentPart;
});

describe("issue #15: one layer of odor suppressor", () => {
  it("sets the layer to the spray's strength, not above it", () => {
    game.DoSprayOdorSuppressor(sprayer, spray, target);
    expect(target.odorSuppressorCounter).toBe(spray.strength);
  });

  it("refreshes the layer rather than stacking a second one", () => {
    game.DoSprayOdorSuppressor(sprayer, spray, target);
    game.DoSprayOdorSuppressor(sprayer, spray, target);
    game.DoSprayOdorSuppressor(sprayer, spray, target);

    expect(target.odorSuppressorCounter).toBe(spray.strength);
    expect(target.odorSuppressorCounter).not.toBe(spray.strength * 3);
  });

  it("resets a partly-decayed layer back up to full", () => {
    // The point of "reset": a player who tops up halfway through the hour gets
    // a full hour again, not the remainder plus a fresh layer.
    target.odorSuppressorCounter = Math.floor(spray.strength / 2);

    game.DoSprayOdorSuppressor(sprayer, spray, target);

    expect(target.odorSuppressorCounter).toBe(spray.strength);
  });

  it("does not touch anyone else on the map", () => {
    const bystander = new Actor(
      Models.actors.get(ActorID.MALE_CIVILIAN)!,
      survivors,
      "bystander",
    );
    bystander.controller = new PlayerController();
    map.placeActor(bystander, new Point(12, 12));

    game.DoSprayOdorSuppressor(sprayer, spray, target);

    expect(bystander.odorSuppressorCounter).toBe(0);
  });
});

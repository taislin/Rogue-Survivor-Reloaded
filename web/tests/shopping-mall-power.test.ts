/**
 * Issue #12, both halves: restoring power to the mall, and the mall's row in
 * the city screen's notable-locations list.
 *
 * The C# reaches both through `Session.UniqueMaps.ShoppingMall_{GroundFloor,
 * Parking,UpperLevel}` (`RogueGame.cs:27600`, `:16978`). This port does not carry
 * those slots — `makeShoppingMall`'s header explains why — so the maps are
 * recognised by the two names `District.addUniqueMap` puts in `District.maps`.
 * That is the whole reason these two behaviours are tested together: they share
 * the same handle, and a rename on one side would silently break both.
 */

import { beforeAll, beforeEach, describe, expect, it } from "vitest";

import { Actor } from "@data/Actor";
import { District, DistrictKind } from "@data/District";
import { Faction } from "@data/Faction";
import { Lighting, Map as GameMap } from "@data/Map";
import { Models } from "@data/Models";
import { PlayerController } from "@data/PlayerController";
import { World } from "@data/World";
import { Point } from "@engine/Point";
import { RogueGame } from "@engine/RogueGame";
import { Ruleset, Session } from "@engine/Session";
import { PowerGenerator } from "@engine/mapobjects/MapObjects";
import { ActorID, GameActors } from "@gameplay/GameActors";
import { GameFactions } from "@gameplay/GameFactions";
import { GameImages } from "@gameplay/GameImages";
import { GameItems } from "@gameplay/GameItems";
import { GameTiles, TileID } from "@gameplay/GameTiles";
import {
  SHOPPING_MALL_PARKING_NAME,
  SHOPPING_MALL_UPPER_LEVEL_NAME,
} from "@gameplay/generators/buildings/makeShoppingMall";
import { NullRogueUI } from "@ui/NullRogueUI";

const survivors = new Faction("The Survivors", "survivor");

let game: RogueGame;
let ui: NullRogueUI;
let district: District;
let ground: GameMap;
let parking: GameMap;
let upper: GameMap;
let player: Actor;
let generator: PowerGenerator;

const fillFloor = (map: GameMap, size: number): void => {
  for (let x = 0; x < size; x++) {
    for (let y = 0; y < size; y++) {
      map.setTileModelAt(x, y, Models.tiles.get(TileID.FLOOR_CONCRETE)!);
    }
  }
};

/** Every message text still in the live feed, oldest first. */
const messages = (): string[] =>
  (
    game as unknown as {
      m_MessageManager: { history: readonly { text: string }[] };
    }
  ).m_MessageManager.history.map((m) => m.text);

beforeAll(() => {
  new GameTiles();
  new GameActors();
  new GameItems();
  new GameFactions();
});

beforeEach(() => {
  Session.useSeed(1);
  Session.get().ruleset = Ruleset.STILL_ALIVE;
  ui = new NullRogueUI();
  game = new RogueGame(ui);
  (game as unknown as { RedrawPlayScreen(): void }).RedrawPlayScreen = () => {};

  district = new District(new Point(0, 0), DistrictKind.SHOPPING);
  ground = new GameMap(1, "mall ground floor", 10, 10);
  parking = new GameMap(2, SHOPPING_MALL_PARKING_NAME, 10, 10);
  upper = new GameMap(3, SHOPPING_MALL_UPPER_LEVEL_NAME, 10, 10);
  for (const m of [ground, parking, upper]) fillFloor(m, 10);

  district.entryMap = ground;
  ground.district = district;
  district.addUniqueMap(upper);
  district.addUniqueMap(parking);

  parking.lighting = Lighting.DARKNESS;
  upper.lighting = Lighting.DARKNESS;
  ground.lighting = Lighting.OUTSIDE;

  generator = new PowerGenerator(
    "power generator",
    GameImages.OBJ_POWERGEN_OFF,
    GameImages.OBJ_POWERGEN_ON,
  );
  parking.placeMapObject(generator, new Point(2, 2));

  player = new Actor(Models.actors.get(ActorID.MALE_CIVILIAN)!, survivors, "you");
  player.controller = new PlayerController();
  ground.placeActor(player, new Point(5, 5));
  game.m_Player = player;

  Session.get().currentMap = ground;
  Session.get().world = new World(2);
  Session.get().world!.setDistrict(0, 0, district);
});

const switchPower = (): Promise<void> =>
  game.OnMapPowerGeneratorSwitch(generator.location, generator);

describe("issue #12: mall power", () => {
  it("lights the parking level and the upper level once every generator is on", async () => {
    generator.togglePower();
    expect(generator.isOn).toBe(true);

    await switchPower();

    expect(parking.lighting).toBe(Lighting.LIT);
    expect(upper.lighting).toBe(Lighting.LIT);
    // The C# deliberately leaves the ground floor alone: `:27620`/`:27637` are
    // commented out because a LIT/OUTSIDE surface map hides the sky.
    expect(ground.lighting).toBe(Lighting.OUTSIDE);
  });

  it("returns both levels to darkness when the generators go off again", async () => {
    generator.togglePower();
    await switchPower();
    expect(parking.lighting).toBe(Lighting.LIT);

    generator.togglePower();
    expect(generator.isOn).toBe(false);
    await switchPower();

    expect(parking.lighting).toBe(Lighting.DARKNESS);
    expect(upper.lighting).toBe(Lighting.DARKNESS);
  });

  it("says the C#'s two lines when the player is on the parking level", async () => {
    parking.placeActor(player, new Point(4, 4));
    Session.get().currentMap = parking;

    game.ClearMessagesHistory();
    generator.togglePower();
    await switchPower();
    expect(messages().some((m) => m.endsWith("The lights turn on in parts of the mall."))).toBe(true);

    game.ClearMessagesHistory();
    generator.togglePower();
    await switchPower();
    expect(messages().some((m) => m.endsWith("The lights turn off in parts of the mall."))).toBe(true);
  });
});

describe("issue #12: the mall in notable locations", () => {
  it("lists the district as a shopping mall on the city screen", async () => {
    ui.recordText = true;
    ui.pushKeys("Escape");
    await game.HandleCityInfo();

    // `World.CoordToString(0, 0)` is "A0", not "0,0".
    expect(ui.drawnLines).toContain("at A0 : Shopping mall.");
  });

  it("does not call a district without the mall's levels a mall", async () => {
    // The negative control: a second district with no `Shopping Mall - Upper
    // Level` map must not produce the row. Without this, a row printed
    // unconditionally would pass the test above.
    const plain = new District(new Point(1, 0), DistrictKind.GENERAL);
    const plainMap = new GameMap(4, "plain", 10, 10);
    fillFloor(plainMap, 10);
    plain.entryMap = plainMap;
    plainMap.district = plain;
    Session.get().world!.setDistrict(1, 0, plain);

    ui.recordText = true;
    ui.pushKeys("Escape");
    await game.HandleCityInfo();

    const mallRows = ui.drawnLines.filter((line) =>
      line.endsWith(": Shopping mall."),
    );
    expect(mallRows).toEqual(["at A0 : Shopping mall."]);
  });
});

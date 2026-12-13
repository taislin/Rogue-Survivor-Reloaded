/**
 * Issue #14: breaking furniture that someone has pushed onto a staircase, while
 * standing on the other side of it.
 *
 * The reference's mechanism is the *neutral* direction in break mode
 * (`RogueGame.cs:12776-12823`): standing on an exit, pressing the neutral key
 * breaks whatever stands on the tile the exit leads to. The port's keyboard path
 * (`BreakFrom`) has always had that arm, but the mouse path did not — the tile
 * the player stands on holds no object, so `BreakLegality` answered "nothing
 * here" and clicking the staircase silently did nothing. That is the stuck
 * situation the issue describes: the player can see the furniture, is standing
 * on the stairs, and has no way to act on it with the mouse.
 *
 * Both paths are pinned here, plus the guard that only the player's *own* tile
 * is treated as a staircase.
 */

import { beforeEach, describe, expect, it } from "vitest";

import { Actor } from "@data/Actor";
import { Faction } from "@data/Faction";
import { Exit, Map as GameMap } from "@data/Map";
import { MapObject, MapObjectBreak } from "@data/MapObject";
import { Models } from "@data/Models";
import { PlayerController } from "@data/PlayerController";
import { Direction } from "@engine/Direction";
import { Point } from "@engine/Point";
import { RogueGame } from "@engine/RogueGame";
import { Ruleset, Session } from "@engine/Session";
import { ActorID, GameActors } from "@gameplay/GameActors";
import { TileID } from "@gameplay/GameTiles";
import { NullRogueUI } from "@ui/NullRogueUI";

const survivors = new Faction("The Survivors", "survivor");

let game: RogueGame;
let upstairs: GameMap;
let downstairs: GameMap;
let player: Actor;
let furniture: MapObject;

const UPSTAIRS_STAIRS = new Point(5, 5);
const DOWNSTAIRS_STAIRS = new Point(6, 6);

/** The `BREAK_NOTHING_THERE` sentinel, which is private in `RogueGame`. */
const NOTHING_THERE = "break-nothing-there";

const breakLegality = (pos: Point) => game.BreakLegality(player, pos);
const breakThroughExit = () =>
  (
    game as unknown as {
      BreakFrom: (a: Actor, d: Direction) => Promise<{ done: boolean }>;
    }
  ).BreakFrom(player, Direction.NEUTRAL);

beforeEach(() => {
  new GameActors();
  Session.useSeed(1);
  game = new RogueGame(new NullRogueUI());
  Session.get().ruleset = Ruleset.STILL_ALIVE;
  // `DoBreak` redraws; the headless UI has no view rect until a turn has run.
  (game as unknown as { RedrawPlayScreen(): void }).RedrawPlayScreen = () => {};

  upstairs = new GameMap(1, "upstairs", 12, 12);
  downstairs = new GameMap(2, "downstairs", 12, 12);
  for (const map of [upstairs, downstairs]) {
    for (let x = 0; x < 12; x++) {
      for (let y = 0; y < 12; y++) {
        map.setTileModelAt(x, y, Models.tiles.get(TileID.FLOOR_CONCRETE)!);
      }
    }
  }

  // The stair pair: both directions, as every generator in the port adds them.
  upstairs.addExit(UPSTAIRS_STAIRS, new Exit(downstairs, DOWNSTAIRS_STAIRS));
  downstairs.addExit(DOWNSTAIRS_STAIRS, new Exit(upstairs, UPSTAIRS_STAIRS));

  furniture = new MapObject(
    "furniture",
    "test",
    MapObjectBreak.BREAKABLE,
    0,
    20,
  );
  upstairs.placeMapObject(furniture, UPSTAIRS_STAIRS);

  player = new Actor(Models.actors.get(ActorID.MALE_CIVILIAN)!, survivors, "you");
  player.controller = new PlayerController();
  downstairs.placeActor(player, DOWNSTAIRS_STAIRS);
  game.m_Player = player;
  Session.get().currentMap = downstairs;
});

describe("issue #14: breaking through a staircase", () => {
  it("targets the far side when the player clicks the staircase under them", () => {
    // The mouse path: the player's own tile holds no object, but it does hold
    // the exit, and the object that blocks the way is on the other side.
    expect(breakLegality(DOWNSTAIRS_STAIRS).ok).toBe(true);
  });

  it("breaks the furniture through the stairs with the neutral direction", async () => {
    // The keyboard path, which the C# has had all along.
    const res = await breakThroughExit();
    expect(res.done).toBe(true);
    expect(furniture.hitPoints).toBeLessThan(20);
  });

  it("does not reach through a staircase the player is not standing on", () => {
    // A staircase two tiles away is still just an empty tile for break mode;
    // reaching through it would let the player break things on another Z level
    // from across the room.
    const other = new Point(8, 8);
    upstairs.addExit(other, new Exit(downstairs, new Point(9, 9)));
    downstairs.addExit(other, new Exit(upstairs, new Point(9, 9)));
    upstairs.placeMapObject(
      new MapObject("far furniture", "test", MapObjectBreak.BREAKABLE, 0, 20),
      new Point(9, 9),
    );

    const res = breakLegality(other);
    expect(res.ok).toBe(false);
    expect(res.reason).toBe(NOTHING_THERE);
  });
});

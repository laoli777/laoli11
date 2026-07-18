import { describe, expect, it } from "vitest";
import { publicRoomSummarySchema } from "./public-rooms";

describe("public collaboration room contracts", () => {
  it("accepts a numbered ten-seat public room", () => {
    expect(publicRoomSummarySchema.parse({
      roomId: "collab-room-001",
      zone: "collab-room",
      roomNumber: 1,
      displayName: "协作室-001",
      memberCount: 7,
      capacity: 10,
      isFull: false,
      isMember: true,
      nextAvailableRoomId: "collab-room-002"
    }).capacity).toBe(10);
  });

  it("rejects a public room with a non-ten seat capacity or empty zone", () => {
    const room = {
      roomId: "collab-room-001",
      zone: "collab-room",
      roomNumber: 1,
      displayName: "协作室-001",
      memberCount: 7,
      capacity: 12,
      isFull: false,
      isMember: false,
      nextAvailableRoomId: null
    };

    expect(() => publicRoomSummarySchema.parse(room)).toThrow();
    expect(() => publicRoomSummarySchema.parse({ ...room, capacity: 10, zone: "" })).toThrow();
  });
});

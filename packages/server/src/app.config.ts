import { defineServer, defineRoom, playground } from "colyseus";
import { ARENA_ROOM_NAME } from "@chakibreak/shared";
import { ArenaRoom } from "./rooms/ArenaRoom.js";

const server = defineServer({
  rooms: {
    [ARENA_ROOM_NAME]: defineRoom(ArenaRoom),
  },

  express: (app) => {
    app.get("/health", (_req, res) => {
      res.json({ ok: true });
    });

    if (process.env.NODE_ENV !== "production") {
      app.use("/", playground());
    }
  },
});

export default server;

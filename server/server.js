import express from "express";
import { createServer } from "http";
import { Server } from "socket.io";
import cors from "cors";
import dotenv from "dotenv";
import {
  AccessToken,
  RoomServiceClient,
} from "livekit-server-sdk";

dotenv.config();

const app = express();

const CLIENT_URL =
  process.env.CLIENT_URL || "http://localhost:5173";

app.use(cors({ origin: CLIENT_URL }));
app.use(express.json());

const httpServer = createServer(app);

const io = new Server(httpServer, {
  cors: {
    origin: CLIENT_URL,
    methods: ["GET", "POST"],
  },
});

const livekitHost = process.env.LIVEKIT_URL;
const apiKey = process.env.LIVEKIT_API_KEY;
const apiSecret = process.env.LIVEKIT_API_SECRET;

const roomService =
  livekitHost && apiKey && apiSecret
    ? new RoomServiceClient(
        livekitHost,
        apiKey,
        apiSecret
      )
    : null;

// LIVEKIT TOKEN
app.post("/api/livekit/token", async (req, res) => {
  try {
    if (!roomService) {
      return res.status(500).json({
        error: "LiveKit environment variables are missing",
      });
    }

    const { roomName, participantName } = req.body;

    if (!roomName || !participantName) {
      return res.status(400).json({
        error: "Room name and participant name are required",
      });
    }

    const safeRoomName = String(roomName)
      .trim()
      .slice(0, 100);

    const safeName = String(participantName)
      .trim()
      .slice(0, 50);

    if (!safeRoomName || !safeName) {
      return res.status(400).json({
        error: "Invalid room name or participant name",
      });
    }

    // CREATE ROOM WITH FIVE PARTICIPANTS
    try {
      await roomService.createRoom({
        name: safeRoomName,
        maxParticipants: 5,
      });
    } catch (error) {
      console.log("Room already exists or creation failed:", error.message);
    }

    // CHECK PARTICIPANTS
    const participants =
      await roomService.listParticipants(safeRoomName);

    if (participants.length >= 5) {
      return res.status(403).json({
        error: "Meeting is full. Maximum 5 participants allowed.",
      });
    }

    const identity = `${safeName}-${Date.now()}`;

    const token = new AccessToken(
      apiKey,
      apiSecret,
      {
        identity,
        name: safeName,
        ttl: "1h",
      }
    );

    token.addGrant({
      roomJoin: true,
      room: safeRoomName,
      canPublish: true,
      canSubscribe: true,
    });

    const jwt = await token.toJwt();

    return res.json({
      serverUrl: livekitHost,
      participantToken: jwt,
    });

  } catch (error) {
    console.error("LiveKit token error:", error);

    return res.status(500).json({
      error: "Could not generate meeting token",
    });
  }
});

// SOCKET.IO CHAT
io.on("connection", (socket) => {
  console.log("User connected:", socket.id);

  socket.on("join-room", ({ roomId, username }) => {
    if (!roomId || !username) return;

    const room = io.sockets.adapter.rooms.get(roomId);

    if (room && room.size >= 5) {
      socket.emit("room-full");
      return;
    }

    socket.join(roomId);

    socket.data.roomId = roomId;
    socket.data.username = username;

    console.log(username, "joined", roomId);
  });

  // SEND CHAT MESSAGE
  socket.on("chat-message", (message) => {
    const roomId = socket.data.roomId;

    if (!roomId || !message?.text?.trim()) return;

    io.to(roomId).emit("chat-message", {
      id: `${Date.now()}-${socket.id}`,
      username: socket.data.username || "Guest",
      text: message.text.trim().slice(0, 1000),
      time: new Date().toLocaleTimeString([], {
        hour: "2-digit",
        minute: "2-digit",
      }),
    });
  });

  // DISCONNECT
  socket.on("disconnect", () => {
    console.log("User disconnected:", socket.id);
  });
});

// SERVER STATUS
app.get("/", (req, res) => {
  res.send("VideoMeet Server is Running");
});

const PORT = process.env.PORT || 5000;

httpServer.listen(PORT, () => {
  console.log(
    `VideoMeet Server running on port ${PORT}`
  );
});
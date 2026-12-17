import express from "express";
import http from "http";
import { Server } from "socket.io";

const app = express();
const server = http.createServer(app);
const io = new Server(server, {
  cors: { origin: process.env.CLIENT_ORIGIN?.split(",") || "*", methods: ["GET", "POST"] }
});
app.use(express.static("dist"));
app.get("/health", (_req, res) => res.json({ ok: true, service: "flinch-signaling" }));

const waiting = [];
const paired = new Map();
const blocked = new Set();

function removeFromQueue(id) {
  const i = waiting.findIndex(x => x.id === id);
  if (i >= 0) waiting.splice(i, 1);
}
function unpair(id, notify = true) {
  const peer = paired.get(id);
  if (!peer) return;
  paired.delete(id);
  paired.delete(peer);
  if (notify && io.sockets.sockets.has(peer)) io.to(peer).emit("peer-left");
}
function compatible(a, b) {
  if (a.country !== "any" && b.country !== "any" && a.country !== b.country) return false;
  if (a.genderPreference !== "any" && a.genderPreference !== b.gender) return false;
  if (b.genderPreference !== "any" && b.genderPreference !== a.gender) return false;
  return !blocked.has([a.id, b.id].sort().join(":"));
}
function match(socket, prefs) {
  removeFromQueue(socket.id);
  const me = { id: socket.id, gender: prefs.gender || "unspecified",
    genderPreference: prefs.genderPreference || "any", country: prefs.country || "any" };
  const index = waiting.findIndex(other => compatible(me, other));
  if (index === -1) {
    waiting.push(me);
    socket.emit("waiting");
    return;
  }
  const [other] = waiting.splice(index, 1);
  paired.set(socket.id, other.id);
  paired.set(other.id, socket.id);
  io.to(socket.id).emit("matched", { initiator: true });
  io.to(other.id).emit("matched", { initiator: false });
}
io.on("connection", socket => {
  socket.on("find", prefs => {
    unpair(socket.id);
    match(socket, prefs || {});
  });
  socket.on("cancel-search", () => removeFromQueue(socket.id));
  socket.on("signal", payload => {
    const peer = paired.get(socket.id);
    if (peer) io.to(peer).emit("signal", payload);
  });
  socket.on("skip", () => {
    unpair(socket.id);
    const s = io.sockets.sockets.get(socket.id);
    if (s) s.emit("peer-left");
  });
  socket.on("report", () => {
    const peer = paired.get(socket.id);
    if (peer) {
      blocked.add([socket.id, peer].sort().join(":"));
      io.to(peer).emit("peer-reported");
      unpair(socket.id);
    }
  });
  socket.on("disconnect", () => {
    removeFromQueue(socket.id);
    unpair(socket.id);
  });
});

const port = Number(process.env.PORT || 3001);
server.listen(port, () => console.log(`Flinch signaling server listening on ${port}`));
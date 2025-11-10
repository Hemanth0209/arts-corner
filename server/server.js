const express = require('express');
const { createServer } = require('http');
const { Server } = require('socket.io');
const { RoomManager } = require('./rooms');
const { DrawingState } = require('./drawing-state');
const fs = require('fs');
const path = require('path');

// --- Persistence Setup ---
const DB_PATH = path.join(__dirname, 'db');
if (!fs.existsSync(DB_PATH)) {
  fs.mkdirSync(DB_PATH);
  console.log(`Created database directory at ${DB_PATH}`);
}

/**
 * Saves the full state of a room to a JSON file.
 * @param {string} roomId
 * @param {DrawingState} state
 */
function saveState(roomId, state) {
  try {
    const filePath = path.join(DB_PATH, `${roomId}.json`);
    const stateData = state.getFullState();
    fs.writeFileSync(filePath, JSON.stringify(stateData, null, 2));
  } catch (err) {
    console.error(`Failed to save state for room ${roomId}:`, err);
  }
}

/**
 * Loads a room's state from a JSON file.
 * If no file exists, returns a new DrawingState.
 * @param {string} roomId
 * @returns {DrawingState}
 */
function loadState(roomId) {
  try {
    const filePath = path.join(DB_PATH, `${roomId}.json`);
    if (fs.existsSync(filePath)) {
      const data = fs.readFileSync(filePath);
      const stateData = JSON.parse(data);
      const state = new DrawingState();
      state.loadState(stateData);
      console.log(`Loaded state for room ${roomId}`);
      return state;
    }
  } catch (err) {
    console.error(`Failed to load state for room ${roomId}:`, err);
  }
  // If load fails or file doesn't exist, create a new state
  return new DrawingState();
}
// --- End Persistence ---

const app = express();
const httpServer = createServer(app);
const io = new Server(httpServer, {
  cors: {
    origin: '*',
    methods: ['GET', 'POST']
  }
});

const roomManager = new RoomManager();
const drawingStates = new Map(); // Global map for room states

// Serve static files
app.use(express.static('client'));

// WebSocket connection handling
io.on('connection', (socket) => {
  console.log(`User connected: ${socket.id}`);

  // --- Latency Ping/Pong ---
  socket.on('ping-event', (startTime) => {
    socket.emit('pong-event', startTime);
  });

  socket.on('join-room', (roomId, username) => {
    socket.join(roomId);
    
    // Initialize room if it doesn't exist
    if (!drawingStates.has(roomId)) {
      // Load from disk or create new
      drawingStates.set(roomId, loadState(roomId));
    }

    const user = roomManager.addUser(socket.id, roomId, username);
    const state = drawingStates.get(roomId);

    // Send current canvas state to new user
    socket.emit('canvas-state', state.getState());
    
    // Send user list to all users in room
    const users = roomManager.getRoomUsers(roomId);
    io.to(roomId).emit('users-updated', users);

    // Notify others of new user
    socket.to(roomId).emit('user-joined', user);

    console.log(`User ${username} (${socket.id}) joined room ${roomId}`);
  });

  socket.on('draw-start', (data) => {
    const { roomId, operationId, ...drawData } = data;
    const state = drawingStates.get(roomId);
    if (!state) {
      console.warn(`draw-start: Room ${roomId} not found`);
      return;
    }

    // Include operationId in drawData for startStroke
    const strokeData = { ...drawData, operationId };
    const strokeId = state.startStroke(socket.id, strokeData);
    
    console.log(`draw-start: User ${socket.id} in room ${roomId}, strokeId: ${strokeId}`);
    
    // Send strokeId back to sender
    socket.emit('draw-start', { ...drawData, strokeId, userId: socket.id, operationId });
    
    // Broadcast to others
    socket.to(roomId).emit('draw-start', { ...drawData, strokeId, userId: socket.id, operationId });
  });

  socket.on('draw-move', (data) => {
    const { roomId, ...drawData } = data;
    const state = drawingStates.get(roomId);
    if (!state) {
      console.warn(`draw-move: Room ${roomId} not found`);
      return;
    }

    state.addPoint(socket.id, drawData.strokeId, drawData.x, drawData.y);
    socket.to(roomId).emit('draw-move', { ...drawData, userId: socket.id });
  });

  socket.on('draw-end', (data) => {
    const { roomId, strokeId } = data;
    const state = drawingStates.get(roomId);
    if (!state) return;

    state.endStroke(socket.id, strokeId);
    socket.to(roomId).emit('draw-end', { strokeId, userId: socket.id });
    
    // Save state
    saveState(roomId, state);
  });

  socket.on('cursor-move', (data) => {
    socket.to(data.roomId).emit('cursor-move', { userId: socket.id, ...data });
  });

  socket.on('undo', (data) => {
    const { roomId, operationId } = data;
    const state = drawingStates.get(roomId);
    if (!state) {
      console.warn(`undo: Room ${roomId} not found`);
      return;
    }

    const undone = state.undo(operationId, socket.id);
    if (undone) {
      console.log(`undo: Operation ${operationId} undone by user ${socket.id} in room ${roomId}`);
      // Broadcast to all clients in room (including sender for consistency)
      io.to(roomId).emit('undo', { operationId, userId: socket.id });
      
      // Save state
      saveState(roomId, state);
    } else {
      console.warn(`undo: Operation ${operationId} could not be undone (already undone or not found)`);
    }
  });

  socket.on('redo', (data) => {
    const { roomId, operationId } = data;
    const state = drawingStates.get(roomId);
    if (!state) {
      console.warn(`redo: Room ${roomId} not found`);
      return;
    }

    const redone = state.redo(operationId, socket.id);
    if (redone) {
      console.log(`redo: Operation ${operationId} redone by user ${socket.id} in room ${roomId}`);
      // Broadcast to all clients in room (including sender for consistency)
      io.to(roomId).emit('redo', { operationId, userId: socket.id });

      // Save state
      saveState(roomId, state);
    } else {
      console.warn(`redo: Operation ${operationId} could not be redone (not undone or not found)`);
    }
  });

  socket.on('clear-canvas', (data) => {
    const { roomId, operationId } = data; // OperationId now comes from client
    const state = drawingStates.get(roomId);
    if (!state) return;

    state.clear(operationId); // Pass client-generated opId
    io.to(roomId).emit('clear-canvas', { userId: socket.id, operationId });

    // Save state
    saveState(roomId, state);
  });

  socket.on('disconnect', () => {
    const user = roomManager.removeUser(socket.id);
    if (user) {
      io.to(user.roomId).emit('user-left', { userId: socket.id });
      const users = roomManager.getRoomUsers(user.roomId);
      io.to(user.roomId).emit('users-updated', users);
      
      // Clean up empty rooms from memory
      if (users.length === 0 && drawingStates.has(user.roomId)) {
        const state = drawingStates.get(user.roomId);
        saveState(user.roomId, state);
        drawingStates.delete(user.roomId);
        console.log(`Room ${user.roomId} is empty, saving state and clearing from memory.`);
      }
      
      console.log(`User ${user.username} (${socket.id}) left room ${user.roomId}`);
    }
  });
});

const PORT = process.env.PORT || 3001;
httpServer.listen(PORT, () => {
  console.log(`Server running on http://localhost:${PORT}`);
});
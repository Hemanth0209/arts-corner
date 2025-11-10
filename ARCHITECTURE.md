# 🏗️ Architecture Documentation

## Overview

This document describes the technical architecture, data flow, and design decisions for the Art's Corner application.

## System Architecture

```
┌─────────────┐         ┌─────────────┐         ┌─────────────┐
│   Client 1  │         │   Client 2  │         │   Client N  │
│  (Browser)  │         │  (Browser)  │         │  (Browser)  │
└──────┬──────┘         └──────┬──────┘         └──────┬──────┘
       │                       │                       │
       │  WebSocket (Socket.io)│                       │
       └───────────────────────┼───────────────────────┘
                                │
                       ┌────────▼────────┐
                       │  Node.js Server │
                       │  (Socket.io)    │
                       └────────┬────────┘
                                │
                ┌───────────────┼───────────────┐
                │               │               │
        ┌───────▼────┐  ┌───────▼────┐  ┌───────▼────┐
        │ Room Mgr   │  │ Draw State │  │  Express   │
        │            │  │            │  │  (Static)  │
        └────────────┘  └────────────┘  └────────────┘
```

## Data Flow

### Drawing Event Flow

```
User Action → Canvas Manager → WebSocket Client → Server → Broadcast → Other Clients → Canvas Manager → Render
```

#### Detailed Flow:

1. **User starts drawing** (mousedown/touchstart)
   - `CanvasManager.startDrawing()` captures coordinates
   - Creates local stroke object with operationId
   - Draws point immediately (optimistic update)
   - Emits `draw-start` event via WebSocket

2. **Server receives draw-start**
   - `DrawingState.startStroke()` creates stroke with unique strokeId
   - Stores stroke in room's state
   - Sends strokeId back to sender
   - Broadcasts to all other users in room

3. **Client receives strokeId**
   - Updates local stroke with server-assigned strokeId
   - Can now send draw-move events

4. **User continues drawing** (mousemove/touchmove)
   - `CanvasManager.draw()` adds points to stroke
   - Draws line segments locally
   - Emits `draw-move` events (throttled by browser)

5. **Server broadcasts draw-move**
   - Updates stroke points in state
   - Broadcasts to other clients

6. **Remote clients receive draw-move**
   - `CanvasManager.handleRemoteDrawMove()` updates remote stroke
   - Draws line segment immediately

7. **User stops drawing** (mouseup/touchend)
   - `CanvasManager.stopDrawing()` finalizes stroke
   - Emits `draw-end` event
   - Stroke is complete

## WebSocket Protocol

### Client → Server Events

#### `join-room`
```javascript
socket.emit('join-room', roomId, username)
```
- **Purpose**: Join a drawing room
- **Response**: `canvas-state`, `users-updated`

#### `draw-start`
```javascript
socket.emit('draw-start', {
  roomId: string,
  x: number,
  y: number,
  color: string,
  lineWidth: number,
  tool: string,
  operationId: string
})
```
- **Purpose**: Start a new drawing stroke
- **Response**: `draw-start` (with strokeId)

#### `draw-move`
```javascript
socket.emit('draw-move', {
  roomId: string,
  x: number,
  y: number,
  strokeId: string
})
```
- **Purpose**: Add point to ongoing stroke
- **Frequency**: High (every mousemove event)

#### `draw-end`
```javascript
socket.emit('draw-end', {
  roomId: string,
  strokeId: string
})
```
- **Purpose**: Finalize a stroke

#### `cursor-move`
```javascript
socket.emit('cursor-move', {
  roomId: string,
  x: number,
  y: number
})
```
- **Purpose**: Update cursor position for other users

#### `undo`
```javascript
socket.emit('undo', {
  roomId: string,
  operationId: string
})
```
- **Purpose**: Undo a specific operation

#### `redo`
```javascript
socket.emit('redo', {
  roomId: string,
  operationId: string
})
```
- **Purpose**: Redo a previously undone operation

#### `clear-canvas`
```javascript
socket.emit('clear-canvas', {
  roomId: string
})
```
- **Purpose**: Clear entire canvas

### Server → Client Events

#### `canvas-state`
```javascript
socket.on('canvas-state', {
  strokes: Stroke[],
  undoneOperations: string[]
})
```
- **Purpose**: Initial state when joining room
- **Contains**: All active strokes and undone operations

#### `draw-start`
```javascript
socket.on('draw-start', {
  x: number,
  y: number,
  color: string,
  lineWidth: number,
  tool: string,
  strokeId: string,
  userId: string,
  operationId: string
})
```
- **Purpose**: Notify of new stroke (own or remote)

#### `draw-move`
```javascript
socket.on('draw-move', {
  x: number,
  y: number,
  strokeId: string,
  userId: string
})
```
- **Purpose**: Add point to remote stroke

#### `draw-end`
```javascript
socket.on('draw-end', {
  strokeId: string,
  userId: string
})
```
- **Purpose**: Stroke completed

#### `users-updated`
```javascript
socket.on('users-updated', User[])
```
- **Purpose**: Update list of online users

#### `cursor-move`
```javascript
socket.on('cursor-move', {
  x: number,
  y: number,
  userId: string
})
```
- **Purpose**: Update remote cursor position

#### `undo` / `redo`
```javascript
socket.on('undo', { operationId: string, userId: string })
socket.on('redo', { operationId: string, userId: string })
```
- **Purpose**: Global undo/redo synchronization

## Undo/Redo Strategy

### Problem
Global undo/redo is challenging because:
- Multiple users can undo different operations
- Operations must be synchronized across all clients
- Need to maintain consistent state

### Solution

#### Operation-Based System
- Each stroke has a unique `operationId` (client-generated)
- Server maintains operation history per room
- Undone operations are tracked in a Set

#### Implementation

1. **Client Side**:
   ```javascript
   // When drawing starts
   operationId = `op-${Date.now()}-${Math.random()}`
   operationHistory.push({ id: operationId, strokeId, type: 'draw' })
   
   // When undoing
   undoneOperations.add(operationId)
   emit('undo', { operationId })
   redraw() // Excludes undone operations
   ```

2. **Server Side**:
   ```javascript
   // Track undone operations
   undoneOperations = new Set()
   
   // On undo request
   if (!undoneOperations.has(operationId)) {
     undoneOperations.add(operationId)
     broadcast('undo', { operationId })
   }
   ```

3. **Redraw Logic**:
   ```javascript
   // Filter out undone strokes
   activeStrokes = allStrokes.filter(stroke => 
     !undoneOperations.has(stroke.operationId)
   )
   ```

#### Conflict Resolution
- **Last Write Wins**: If multiple users undo the same operation, first request wins
- **Idempotent**: Undoing an already-undone operation has no effect
- **Order Independence**: Undo order doesn't matter for different operations

## Performance Decisions

### 1. Optimistic Updates
- **Decision**: Draw immediately on local canvas before server confirmation
- **Rationale**: Reduces perceived latency, provides instant feedback
- **Trade-off**: May need to handle conflicts if server rejects

### 2. Point Batching
- **Decision**: Send individual `draw-move` events (not batched)
- **Rationale**: Simpler implementation, browser throttles naturally
- **Alternative Considered**: Batch points and send periodically
- **Trade-off**: Higher message count but lower complexity

### 3. Canvas Redraw Strategy
- **Decision**: Full redraw on undo/redo, incremental for drawing
- **Rationale**: 
  - Incremental drawing is fast and smooth
  - Full redraw ensures consistency for undo/redo
- **Optimization**: Could use layers for better performance

### 4. State Storage
- **Decision**: In-memory state (no database)
- **Rationale**: Simpler, faster, sufficient for demo
- **Trade-off**: State lost on server restart

### 5. Room Isolation
- **Decision**: Separate state per room
- **Rationale**: Allows multiple independent drawing sessions
- **Implementation**: Map<roomId, DrawingState>

## Conflict Resolution

### Simultaneous Drawing
- **Strategy**: Last-write-wins per point
- **Implementation**: Each point is independent, no locking
- **Result**: Natural blending of strokes

### Overlapping Strokes
- **Strategy**: Draw in order received
- **Implementation**: Strokes sorted by timestamp
- **Result**: Later strokes appear on top

### Undo Conflicts
- **Strategy**: First undo wins, idempotent
- **Implementation**: Server checks if operation already undone
- **Result**: Consistent state across clients

### Network Latency
- **Strategy**: Optimistic updates + eventual consistency
- **Implementation**: Draw locally immediately, sync via server
- **Result**: Smooth experience even with latency

## Canvas Operations

### Drawing Implementation

#### Brush Tool
```javascript
ctx.globalCompositeOperation = 'source-over'
ctx.strokeStyle = color
ctx.lineWidth = lineWidth
ctx.lineCap = 'round'
ctx.lineJoin = 'round'
```

#### Eraser Tool
```javascript
ctx.globalCompositeOperation = 'destination-out'
ctx.strokeStyle = 'rgba(0,0,0,1)'
```

### Path Optimization
- **Current**: Draw line segments between consecutive points
- **Optimization**: Could use quadratic/cubic curves for smoother paths
- **Trade-off**: More complex but smoother results

### Layer Management
- **Current**: Single layer, redraw all strokes
- **Future**: Could implement layers for better performance
- **Benefit**: Only redraw affected layers

## Security Considerations

### Current State
- No authentication
- No input validation
- No rate limiting
- Room IDs are public

### Potential Improvements
- User authentication
- Input sanitization
- Rate limiting per user
- Room access control
- Drawing size limits

## Scalability

### Current Limitations
- In-memory state (single server)
- No horizontal scaling
- Designed for ~10-20 concurrent users per room

### Scaling Strategies

1. **Horizontal Scaling**:
   - Use Redis for shared state
   - Sticky sessions or pub/sub
   - Load balancer

2. **Database Persistence**:
   - Store strokes in database
   - Periodic snapshots
   - Replay on join

3. **Message Batching**:
   - Batch draw-move events
   - Reduce WebSocket overhead
   - Trade latency for throughput

## Testing Strategy

### Manual Testing
- Multiple browser windows
- Different devices
- Network conditions (throttling)
- Edge cases (rapid drawing, disconnects)

### Automated Testing (Future)
- Unit tests for state management
- Integration tests for WebSocket events
- E2E tests for drawing flow
- Performance tests for concurrent users

## Future Enhancements

1. **Drawing Tools**:
   - Shapes (rectangles, circles)
   - Text tool
   - Image paste

2. **Features**:
   - Layers
   - Export/Import (PNG, JSON)
   - Drawing history playback
   - User permissions

3. **Performance**:
   - WebGL rendering
   - Offscreen canvas
   - Worker threads for processing

4. **UX**:
   - Drawing preview
   - Smooth path interpolation
   - Touch gesture support

## Code Organization

### Separation of Concerns

- **canvas.js**: Canvas operations, drawing logic
- **websocket.js**: WebSocket communication, event handling
- **main.js**: UI initialization, event binding
- **server.js**: WebSocket server, routing
- **rooms.js**: User and room management
- **drawing-state.js**: Canvas state, undo/redo logic

### Design Patterns

- **Observer Pattern**: WebSocket events
- **State Pattern**: Drawing state management
- **Singleton Pattern**: Room and state managers
- **Factory Pattern**: Stroke creation

## Conclusion

This architecture prioritizes:
1. **Simplicity**: Easy to understand and modify
2. **Real-time Performance**: Low latency drawing
3. **Consistency**: Synchronized state across clients
4. **Extensibility**: Easy to add new features

The system is designed for demonstration purposes but can be extended for production use with additional features like persistence, authentication, and scaling mechanisms.


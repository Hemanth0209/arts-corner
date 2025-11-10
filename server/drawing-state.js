const { v4: uuidv4 } = require('uuid');

class DrawingState {
  constructor() {
    this.strokes = new Map();
    this.operations = []; // List of all operations (draw, clear)
    this.undoneOperations = new Set();
  }

  startStroke(userId, data) {
    const strokeId = uuidv4();
    // Use provided operationId or generate new one
    const operationId = data.operationId || uuidv4();

    const stroke = {
      id: strokeId,
      userId,
      points: [{
        x: data.x,
        y: data.y,
        timestamp: Date.now()
      }],
      color: data.color,
      lineWidth: data.lineWidth,
      tool: data.tool,
      timestamp: Date.now(),
      operationId
    };

    this.strokes.set(strokeId, stroke);
    
    const operation = {
      id: operationId,
      type: 'draw',
      strokeId,
      userId,
      timestamp: Date.now()
    };

    this.operations.push(operation);
    this.undoneOperations.delete(operationId);

    return strokeId;
  }

  addPoint(userId, strokeId, x, y) {
    const stroke = this.strokes.get(strokeId);
    if (!stroke || stroke.userId !== userId) return;

    stroke.points.push({
      x,
      y,
      timestamp: Date.now()
    });
  }

  endStroke(userId, strokeId) {
    const stroke = this.strokes.get(strokeId);
    if (!stroke || stroke.userId !== userId) return;
    // Stroke is already complete, no additional action needed
  }

  undo(operationId, userId) {
    const operation = this.operations.find(op => op.id === operationId);
    if (!operation || this.undoneOperations.has(operationId)) {
      return false;
    }

    this.undoneOperations.add(operationId);
    return true;
  }

  redo(operationId, userId) {
    if (!this.undoneOperations.has(operationId)) {
      return false;
    }

    this.undoneOperations.delete(operationId);
    return true;
  }

  clear(operationId) {
    const opId = operationId || uuidv4();
    const operation = {
      id: opId,
      type: 'clear',
      userId: 'system', // Or associate with the user who triggered it
      timestamp: Date.now()
    };

    this.operations.push(operation);
    // Note: We DO NOT clear strokes. 'getState' will filter them.
    // We clear the undone set, as 'clear' is a new checkpoint.
    this.undoneOperations.clear();
    return opId;
  }

  getState() {
    // Find the timestamp of the most recent *active* clear operation
    const lastClearOp = this.operations
      .filter(op => op.type === 'clear' && !this.undoneOperations.has(op.id))
      .sort((a, b) => b.timestamp - a.timestamp)[0];
    
    const lastClearTime = lastClearOp ? lastClearOp.timestamp : 0;

    const activeStrokes = Array.from(this.strokes.values())
      .filter(stroke => {
        // Filter out strokes drawn *before* the last clear
        if (stroke.timestamp < lastClearTime) {
          return false;
        }
        // Filter out strokes that are undone
        return !this.undoneOperations.has(stroke.operationId);
      });

    return {
      strokes: activeStrokes,
      undoneOperations: Array.from(this.undoneOperations)
    };
  }

  // --- Persistence Methods ---

  /**
   * Loads a full state from a serialized object.
   * @param {object} stateData - The object from getFullState()
   */
  loadState(stateData) {
    // Convert array of [key, value] pairs back into a Map
    this.strokes = new Map(stateData.strokes);
    this.operations = stateData.operations;
    this.undoneOperations = new Set(stateData.undoneOperations);
  }

  /**
   * Returns a serializable full state of the room.
   * @returns {object}
   */
  getFullState() {
    return {
      // Convert Map to array of [key, value] pairs for JSON serialization
      strokes: Array.from(this.strokes.entries()),
      operations: this.operations,
      undoneOperations: Array.from(this.undoneOperations)
    };
  }
}

module.exports = { DrawingState };
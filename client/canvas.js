class CanvasManager {
    constructor(canvasId) {
        this.canvas = document.getElementById(canvasId);
        this.ctx = this.canvas.getContext('2d');
        
        this.isDrawing = false;
        this.currentStroke = null;
        this.currentTool = 'brush';
        this.currentColor = '#000000';
        this.currentLineWidth = 5;
        
        // Local stroke storage for undo/redo
        this.localStrokes = new Map();
        this.operationHistory = [];
        this.undoneOperations = new Set();
        
        // Remote strokes being drawn
        this.remoteStrokes = new Map();
        
        // Setup canvas after Maps are initialized
        this.setupCanvas();
        this.setupEventListeners();
    }

    setupCanvas() {
        // Make resizeCanvas a class method so it can be called externally
        this.resizeCanvas = () => { 
            const container = this.canvas.parentElement;
            if (!container) return; // Safety check
            const rect = container.getBoundingClientRect();
            this.canvas.width = rect.width;
            this.canvas.height = rect.height;
            this.redraw();
        };
        
        this.resizeCanvas(); // Runs at start (sets to 0x0, which is fine)
        window.addEventListener('resize', this.resizeCanvas);
    }

    setupEventListeners() {
        // Mouse events
        this.canvas.addEventListener('mousedown', (e) => this.startDrawing(e));
        this.canvas.addEventListener('mousemove', (e) => this.draw(e));
        this.canvas.addEventListener('mouseup', (e) => this.stopDrawing(e)); // Pass event
        this.canvas.addEventListener('mouseleave', (e) => this.stopDrawing(e)); // Pass event
        
        // Touch events
        this.canvas.addEventListener('touchstart', (e) => {
            e.preventDefault();
            const touch = e.touches[0];
            const mouseEvent = new MouseEvent('mousedown', {
                clientX: touch.clientX,
                clientY: touch.clientY
            });
            this.canvas.dispatchEvent(mouseEvent);
        });
        
        this.canvas.addEventListener('touchmove', (e) => {
            e.preventDefault();
            const touch = e.touches[0];
            const mouseEvent = new MouseEvent('mousemove', {
                clientX: touch.clientX,
                clientY: touch.clientY
            });
            this.canvas.dispatchEvent(mouseEvent);
        });
        
        this.canvas.addEventListener('touchend', (e) => {
            e.preventDefault();
            // Create a fake mouse event for stopDrawing to get coords
             const touch = e.changedTouches[0];
             const mouseEvent = new MouseEvent('mouseup', {
                clientX: touch.clientX,
                clientY: touch.clientY
            });
            this.canvas.dispatchEvent(mouseEvent);
        });
    }

    getCanvasCoordinates(e) {
        const rect = this.canvas.getBoundingClientRect();
        return {
            x: e.clientX - rect.left,
            y: e.clientY - rect.top
        };
    }

    startDrawing(e) {
        if (!window.websocketManager || !window.websocketManager.isConnected()) {
            console.warn('Cannot draw: WebSocket not connected');
            return;
        }
        
        if (!window.websocketManager.roomId) {
            console.warn('Cannot draw: Not in a room. Please join a room first.');
            return;
        }
        
        this.isDrawing = true;
        const coords = this.getCanvasCoordinates(e);
        
        const operationId = `op-${Date.now()}-${Math.random()}`;
        
        // Create temporary stroke for all tools
        this.currentStroke = {
            id: null, // Will be set when server responds
            operationId,
            points: [coords], // Always start with one point
            color: this.currentTool === 'eraser' ? '#FFFFFF' : this.currentColor,
            lineWidth: this.currentLineWidth,
            tool: this.currentTool,
            timestamp: Date.now()
        };
        
        this.operationHistory.push({ id: operationId, strokeId: null, type: 'draw', timestamp: Date.now() });
        this.undoneOperations.delete(operationId);
        
        // Emit to server - will receive strokeId back
        window.websocketManager.emitDrawStart(coords, this.currentStroke.color, this.currentStroke.lineWidth, this.currentTool, operationId);
        
        // Only draw point for brush/eraser
        if (this.currentTool === 'brush' || this.currentTool === 'eraser') {
            this.drawPoint(coords.x, coords.y, this.currentStroke.color, this.currentStroke.lineWidth, this.currentTool);
        }
    }

    handleDrawStartResponse(strokeId, operationId) {
        if (this.currentStroke && this.currentStroke.operationId === operationId) {
            this.currentStroke.id = strokeId;
            // Don't add to localStrokes yet, only on stopDrawing
            
            // Update operation history
            const op = this.operationHistory.find(o => o.id === operationId);
            if (op) {
                op.strokeId = strokeId;
            }
            
            // Send any pending draw-move events
            if (this.currentTool === 'brush' || this.currentTool === 'eraser') {
                if (this.currentStroke.points.length > 1) {
                    const points = this.currentStroke.points;
                    for (let i = 1; i < points.length; i++) {
                        window.websocketManager.emitDrawMove(points[i], strokeId);
                    }
                }
            }
        }
    }

    draw(e) {
        if (!this.isDrawing || !this.currentStroke) return;
        
        const coords = this.getCanvasCoordinates(e);
        
        if (this.currentTool === 'brush' || this.currentTool === 'eraser') {
            this.currentStroke.points.push(coords);
            
            // Draw locally
            const lastPoint = this.currentStroke.points[this.currentStroke.points.length - 2];
            if (lastPoint) {
                this.drawLine(
                    lastPoint.x, lastPoint.y,
                    coords.x, coords.y,
                    this.currentStroke.color,
                    this.currentStroke.lineWidth,
                    this.currentTool
                );
            }
            
            // Emit to server (only if we have strokeId)
            if (this.currentStroke.id) {
                window.websocketManager.emitDrawMove(coords, this.currentStroke.id);
            }
        } else if (this.currentTool === 'rectangle' || this.currentTool === 'circle') {
            // For shapes, we don't emit 'draw-move' here.
            // We just draw a preview.
            this.redraw(); // Redraw all committed strokes
            // Draw the shape preview on top
            this.drawShape(
                this.currentStroke.points[0], // start point
                coords, // current point
                this.currentStroke.color,
                this.currentStroke.lineWidth,
                this.currentTool
            );
        }
    }

    stopDrawing(e) {
        if (!this.isDrawing) return;
        
        this.isDrawing = false;
        if (!this.currentStroke || !this.currentStroke.id) {
            // Drawing was stopped before server responded (e.g., mouseleave)
            this.currentStroke = null;
            return;
        }

        const coords = this.getCanvasCoordinates(e);
        
        if (this.currentTool === 'brush' || this.currentTool === 'eraser') {
            // Normal brush/eraser stroke end
            this.localStrokes.set(this.currentStroke.id, this.currentStroke);
            window.websocketManager.emitDrawEnd(this.currentStroke.id);
        } else if (this.currentTool === 'rectangle' || this.currentTool === 'circle') {
            // This is the end of the shape.
            // Add the final point to the stroke.
            this.currentStroke.points.push(coords);
            this.localStrokes.set(this.currentStroke.id, this.currentStroke);

            // We only send TWO points for shapes: start (in emitDrawStart) and end.
            // We use 'draw-move' to send the end point.
            window.websocketManager.emitDrawMove(coords, this.currentStroke.id);
            window.websocketManager.emitDrawEnd(this.currentStroke.id);
            
            this.redraw(); // Do a final redraw to show the committed shape
        }
        
        this.currentStroke = null;
    }

    // --- Drawing Primitives ---

    drawPoint(x, y, color, lineWidth, tool) {
        this.ctx.save();
        
        if (tool === 'eraser') {
            this.ctx.globalCompositeOperation = 'destination-out';
            this.ctx.fillStyle = 'rgba(0,0,0,1)';
            this.ctx.beginPath();
            this.ctx.arc(x, y, lineWidth / 2, 0, Math.PI * 2);
            this.ctx.fill();
        } else {
            this.ctx.globalCompositeOperation = 'source-over';
            this.ctx.fillStyle = color;
            this.ctx.beginPath();
            this.ctx.arc(x, y, lineWidth / 2, 0, Math.PI * 2);
            this.ctx.fill();
        }
        
        this.ctx.restore();
    }

    drawLine(x1, y1, x2, y2, color, lineWidth, tool) {
        this.ctx.save();
        
        if (tool === 'eraser') {
            this.ctx.globalCompositeOperation = 'destination-out';
            this.ctx.strokeStyle = 'rgba(0,0,0,1)';
        } else {
            this.ctx.globalCompositeOperation = 'source-over';
            this.ctx.strokeStyle = color;
        }
        
        this.ctx.lineWidth = lineWidth;
        this.ctx.lineCap = 'round';
        this.ctx.lineJoin = 'round';
        this.ctx.beginPath();
        this.ctx.moveTo(x1, y1);
        this.ctx.lineTo(x2, y2);
        this.ctx.stroke();
        
        this.ctx.restore();
    }
    
    drawShape(start, end, color, lineWidth, tool) {
        this.ctx.save();
        this.ctx.globalCompositeOperation = 'source-over';
        this.ctx.strokeStyle = color;
        this.ctx.lineWidth = lineWidth;
        this.ctx.lineCap = 'round';
        this.ctx.lineJoin = 'round';
        
        this.ctx.beginPath();
        
        if (tool === 'rectangle') {
            this.ctx.rect(start.x, start.y, end.x - start.x, end.y - start.y);
        } else if (tool === 'circle') {
            const dx = end.x - start.x;
            const dy = end.y - start.y;
            const radius = Math.sqrt(dx * dx + dy * dy);
            this.ctx.arc(start.x, start.y, radius, 0, Math.PI * 2);
        }
        
        this.ctx.stroke();
        this.ctx.restore();
    }

    // --- Remote Event Handlers ---

    handleRemoteDrawStart(data) {
        const { x, y, color, lineWidth, tool, strokeId, userId, operationId } = data;
        
        if (!strokeId) {
            console.error('handleRemoteDrawStart: Missing strokeId', data);
            return;
        }
        
        const opId = operationId || `op-${Date.now()}-${Math.random()}`;
        
        const stroke = {
            id: strokeId,
            userId,
            operationId: opId,
            points: [{ x, y }],
            color,
            lineWidth,
            tool,
            timestamp: Date.now()
        };
        
        this.remoteStrokes.set(strokeId, stroke);
        
        // Track remote operation in history for undo/redo
        if (!this.operationHistory.find(op => op.id === opId)) {
            this.operationHistory.push({ 
                id: opId, 
                strokeId, 
                type: 'draw', 
                timestamp: Date.now() 
            });
        }
        
        // Only draw point for brush/eraser
        if (tool === 'brush' || tool === 'eraser') {
            this.drawPoint(x, y, color, lineWidth, tool);
        }
    }

    handleRemoteDrawMove(data) {
        const { x, y, strokeId } = data;
        
        if (!strokeId) {
            console.error('handleRemoteDrawMove: Missing strokeId', data);
            return;
        }
        
        const stroke = this.remoteStrokes.get(strokeId);
        
        if (!stroke) {
            console.warn('handleRemoteDrawMove: Stroke not found', strokeId);
            return;
        }
        
        const lastPoint = stroke.points[stroke.points.length - 1];
        stroke.points.push({ x, y });
        
        if (stroke.tool === 'brush' || stroke.tool === 'eraser') {
            if (lastPoint) {
                this.drawLine(
                    lastPoint.x, lastPoint.y,
                    x, y,
                    stroke.color,
                    stroke.lineWidth,
                    stroke.tool
                );
            }
        } else if (stroke.tool === 'rectangle' || stroke.tool === 'circle') {
            // This is the final point of the shape.
            // We must redraw to show the completed shape.
            this.redraw();
        }
    }

    handleRemoteDrawEnd(data) {
        const { strokeId } = data;
        // Stroke is complete, keep it in remoteStrokes for redraw
    }

    // --- State Management ---

    loadCanvasState(state) {
        this.clearCanvas(null); // Clear without creating a new op
        
        state.strokes.forEach(stroke => {
            if (stroke.points.length === 0) return;
            
            if (!stroke.operationId) {
                stroke.operationId = stroke.id;
            }
            
            // Store in remote strokes
            this.remoteStrokes.set(stroke.id, stroke);
            
            // Track in operation history for undo/redo
            if (!this.operationHistory.find(op => op.id === stroke.operationId)) {
                this.operationHistory.push({ 
                    id: stroke.operationId, 
                    strokeId: stroke.id, 
                    type: 'draw', 
                    timestamp: stroke.timestamp || Date.now() 
                });
            }
        });
        
        // Load undone operations
        if (state.undoneOperations) {
            state.undoneOperations.forEach(opId => {
                this.undoneOperations.add(opId);
            });
        }
        
        this.redraw();
    }

    // --- Undo/Redo/Clear ---

    undo() {
        if (!window.websocketManager || !window.websocketManager.roomId) {
            console.warn('Cannot undo: Not in a room');
            return null;
        }
        
        // Find the most recent non-undone operation
        const activeOps = this.operationHistory
            .filter(op => !this.undoneOperations.has(op.id))
            .sort((a, b) => (b.timestamp || 0) - (a.timestamp || 0));
        
        if (activeOps.length === 0) {
            console.log('No operations to undo');
            return null;
        }
        
        const lastOp = activeOps[0];
        this.undoneOperations.add(lastOp.id);
        
        console.log('Undoing operation:', lastOp.id);
        
        window.websocketManager.emitUndo(lastOp.id);
        this.redraw();
        
        return lastOp.id;
    }

    redo() {
        if (!window.websocketManager || !window.websocketManager.roomId) {
            console.warn('Cannot redo: Not in a room');
            return null;
        }
        
        if (this.undoneOperations.size === 0) {
            console.log('No operations to redo');
            return null;
        }
        
        // Find the earliest undone operation (LIFO)
        const undoneOps = Array.from(this.undoneOperations)
            .map(id => this.operationHistory.find(op => op.id === id))
            .filter(op => op !== undefined)
            .sort((a, b) => (a.timestamp || 0) - (b.timestamp || 0)); // Correct LIFO sort
        
        if (undoneOps.length === 0) return null;
        
        const opToRedo = undoneOps[0];
        this.undoneOperations.delete(opToRedo.id);
        
        console.log('Redoing operation:', opToRedo.id);
        
        window.websocketManager.emitRedo(opToRedo.id);
        this.redraw();
        
        return opToRedo.id;
    }

    handleRemoteUndo(operationId) {
        this.undoneOperations.add(operationId);
        
        // If this operation isn't in our history, add it (for remote operations)
        const op = this.operationHistory.find(o => o.id === operationId);
        if (!op) {
            // Find the stroke by operationId
            const stroke = Array.from(this.remoteStrokes.values()).find(s => s.operationId === operationId);
            if (stroke) {
                this.operationHistory.push({ 
                    id: operationId, 
                    strokeId: stroke.id, 
                    type: 'draw', 
                    timestamp: stroke.timestamp || Date.now() 
                });
            } else {
                // It might be a 'clear' op we don't have
                this.operationHistory.push({ id: operationId, type: 'unknown', timestamp: Date.now() });
            }
        }
        
        this.redraw();
    }

    handleRemoteRedo(operationId) {
        this.undoneOperations.delete(operationId);
        this.redraw();
    }

    redraw() {
        // Clear canvas
        this.ctx.clearRect(0, 0, this.canvas.width, this.canvas.height);
        
        if (!this.localStrokes || !this.remoteStrokes || !this.operationHistory) {
            return;
        }
        
        // Find the last active clear operation
        const lastClearOp = this.operationHistory
            .filter(op => op.type === 'clear' && !this.undoneOperations.has(op.id))
            .sort((a, b) => b.timestamp - a.timestamp)[0];
        const lastClearTime = lastClearOp ? lastClearOp.timestamp : 0;

        // Collect all strokes
        const allStrokes = [
            ...Array.from(this.localStrokes.values()),
            ...Array.from(this.remoteStrokes.values())
        ];
        
        // Sort by timestamp to maintain drawing order
        allStrokes.sort((a, b) => (a.timestamp || 0) - (b.timestamp || 0));
        
        // Draw all active strokes
        allStrokes.forEach(stroke => {
            // Skip if stroke is undone
            if (this.undoneOperations.has(stroke.operationId)) {
                return;
            }
            // Skip if stroke was before the last clear
            if (stroke.timestamp < lastClearTime) {
                return;
            }
            
            if (!stroke || stroke.points.length === 0) return;
            
            const tool = stroke.tool;

            if (tool === 'brush' || tool === 'eraser') {
                const firstPoint = stroke.points[0];
                this.drawPoint(
                    firstPoint.x, firstPoint.y,
                    stroke.color,
                    stroke.lineWidth,
                    tool
                );
                for (let i = 1; i < stroke.points.length; i++) {
                    const prev = stroke.points[i - 1];
                    const curr = stroke.points[i];
                    this.drawLine(
                        prev.x, prev.y,
                        curr.x, curr.y,
                        stroke.color,
                        stroke.lineWidth,
                        tool
                    );
                }
            } else if ((tool === 'rectangle' || tool === 'circle') && stroke.points.length >= 2) {
                const start = stroke.points[0];
                const end = stroke.points[stroke.points.length - 1]; // Use last point
                this.drawShape(start, end, stroke.color, stroke.lineWidth, tool);
            }
        });
        
        // If user is currently drawing a shape, draw its preview
        if (this.isDrawing && this.currentStroke && (this.currentTool === 'rectangle' || this.currentTool === 'circle')) {
            // This case is handled in the `draw` method, which calls redraw
            // and then draws the preview.
        }
    }

    /**
     * Clears the canvas locally and returns an operationId for syncing.
     * @param {string | null} operationId - Optional ID, null if internal call
     * @returns {string | null} The operationId
     */
    clearCanvas(operationId = `op-${Date.now()}-${Math.random()}`) {
        this.ctx.clearRect(0, 0, this.canvas.width, this.canvas.height);
        
        if (operationId) {
            // This is a new clear operation
            this.operationHistory.push({ 
                id: operationId, 
                type: 'clear', 
                timestamp: Date.now() 
            });
            this.undoneOperations.clear();
        } else {
            // This is an internal call (e.g., loadCanvasState), just wipe
            this.localStrokes.clear();
            this.remoteStrokes.clear();
            this.operationHistory = [];
            this.undoneOperations.clear();
        }
        
        this.redraw();
        return operationId;
    }

    handleRemoteClear(data) {
        const opId = data.operationId;
        if (!this.operationHistory.find(op => op.id === opId)) {
            this.operationHistory.push({ 
                id: opId, 
                type: 'clear', 
                timestamp: Date.now() 
            });
        }
        this.undoneOperations.clear();
        this.redraw();
    }

    setTool(tool) {
        this.currentTool = tool;
        this.canvas.className = tool === 'eraser' ? 'eraser' : '';
    }

    setColor(color) {
        this.currentColor = color;
    }

    setLineWidth(width) {
        this.currentLineWidth = width;
    }
}
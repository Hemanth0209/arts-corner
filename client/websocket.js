class WebSocketManager {
    constructor() {
        this.socket = null;
        this.roomId = null;
        this.username = null;
        this.currentStrokeId = null;
        this.connected = false;
    }

    connect() {
        try {
            this.socket = io({
                transports: ['websocket', 'polling'],
                reconnection: true,
                reconnectionDelay: 1000,
                reconnectionAttempts: 5
            });
            
            this.socket.on('connect', () => {
                this.connected = true;
                if (window.mainApp) {
                    window.mainApp.updateConnectionStatus(true);
                }
                console.log('Connected to server');
            });

            this.socket.on('disconnect', () => {
                this.connected = false;
                if (window.mainApp) {
                    window.mainApp.updateConnectionStatus(false);
                }
                console.log('Disconnected from server');
            });

            this.socket.on('connect_error', (error) => {
                console.error('Connection error:', error);
                this.connected = false;
                if (window.mainApp) {
                    window.mainApp.updateConnectionStatus(false);
                }
            });

            // Set up all event handlers
            this.socket.on('canvas-state', (state) => {
                if (window.canvasManager) {
                    window.canvasManager.loadCanvasState(state);
                }
            });

            this.socket.on('draw-start', (data) => {
                if (!data || !data.strokeId) {
                    console.error('draw-start: Invalid data', data);
                    return;
                }
                
                if (data.userId === this.socket.id) {
                    // This is our own draw-start response
                    if (window.canvasManager) {
                        window.canvasManager.handleDrawStartResponse(data.strokeId, data.operationId);
                    }
                    this.currentStrokeId = data.strokeId;
                } else {
                    // Remote user drawing
                    if (window.canvasManager) {
                        window.canvasManager.handleRemoteDrawStart(data);
                    }
                }
            });

            this.socket.on('draw-move', (data) => {
                if (!data || !data.strokeId) {
                    console.error('draw-move: Invalid data', data);
                    return;
                }
                
                if (window.canvasManager && data.userId !== this.socket.id) {
                    window.canvasManager.handleRemoteDrawMove(data);
                }
            });

            this.socket.on('draw-end', (data) => {
                if (window.canvasManager && data.userId !== this.socket.id) {
                    window.canvasManager.handleRemoteDrawEnd(data);
                }
            });

            this.socket.on('cursor-move', (data) => {
                if (window.mainApp && data.userId !== this.socket.id) {
                    window.mainApp.updateRemoteCursor(data);
                }
            });

            this.socket.on('users-updated', (users) => {
                if (window.mainApp) {
                    window.mainApp.updateUsersList(users);
                }
            });

            this.socket.on('user-joined', (user) => {
                console.log('User joined:', user);
            });

            this.socket.on('user-left', (data) => {
                if (window.mainApp) {
                    window.mainApp.removeRemoteCursor(data.userId);
                }
            });

            this.socket.on('undo', (data) => {
                if (!data || !data.operationId) {
                    console.error('undo: Invalid data', data);
                    return;
                }
                
                // Handle undo for both local and remote operations
                if (window.canvasManager) {
                    if (data.userId === this.socket.id) {
                        // This is our own undo - already handled locally, but sync state
                        console.log('Received own undo event, syncing state');
                    } else {
                        // Remote user undo
                        window.canvasManager.handleRemoteUndo(data.operationId);
                    }
                }
            });

            this.socket.on('redo', (data) => {
                if (!data || !data.operationId) {
                    console.error('redo: Invalid data', data);
                    return;
                }
                
                // Handle redo for both local and remote operations
                if (window.canvasManager) {
                    if (data.userId === this.socket.id) {
                        // This is our own redo - already handled locally, but sync state
                        console.log('Received own redo event, syncing state');
                    } else {
                        // Remote user redo
                        window.canvasManager.handleRemoteRedo(data.operationId);
                    }
                }
            });

            this.socket.on('clear-canvas', (data) => {
                if (window.canvasManager && data.userId !== this.socket.id) {
                    window.canvasManager.handleRemoteClear(data);
                }
            });
            
            // --- Latency Listener ---
            this.socket.on('pong-event', (startTime) => {
                const latency = Date.now() - startTime;
                if (window.mainApp) {
                    window.mainApp.updateLatency(latency);
                }
            });
            
        } catch (error) {
            console.error('Failed to initialize socket:', error);
            this.connected = false;
            if (window.mainApp) {
                window.mainApp.updateConnectionStatus(false);
            }
        }
    }

    joinRoom(roomId, username) {
        if (!this.socket || !this.connected) {
            console.error('Socket not connected');
            return;
        }

        this.roomId = roomId;
        this.username = username;
        this.socket.emit('join-room', roomId, username);
    }

    emitDrawStart(coords, color, lineWidth, tool, operationId) {
        if (!this.socket || !this.roomId) return;
        
        this.socket.emit('draw-start', {
            roomId: this.roomId,
            x: coords.x,
            y: coords.y,
            color,
            lineWidth,
            tool,
            operationId
        });
    }

    emitDrawMove(coords, strokeId) {
        if (!this.socket || !this.roomId || !strokeId) return;
        
        this.socket.emit('draw-move', {
            roomId: this.roomId,
            x: coords.x,
            y: coords.y,
            strokeId
        });
    }

    emitDrawEnd(strokeId) {
        if (!this.socket || !this.roomId || !strokeId) return;
        
        this.socket.emit('draw-end', {
            roomId: this.roomId,
            strokeId
        });
        
        this.currentStrokeId = null;
    }

    emitCursorMove(x, y) {
        if (!this.socket || !this.roomId) return;
        
        this.socket.emit('cursor-move', {
            roomId: this.roomId,
            x,
            y
        });
    }

    emitUndo(operationId) {
        if (!this.socket || !this.roomId) return;
        
        this.socket.emit('undo', {
            roomId: this.roomId,
            operationId
        });
    }

    emitRedo(operationId) {
        if (!this.socket || !this.roomId) return;
        
        this.socket.emit('redo', {
            roomId: this.roomId,
            operationId
        });
    }

    emitClear(operationId) { // Updated to send operationId
        if (!this.socket || !this.roomId) return;
        
        this.socket.emit('clear-canvas', {
            roomId: this.roomId,
            operationId
        });
    }
    
    emitPing() {
        if (!this.socket || !this.roomId) return;
        this.socket.emit('ping-event', Date.now());
    }

    isConnected() {
        return this.connected && this.socket !== null;
    }
}
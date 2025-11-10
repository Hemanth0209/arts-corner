class MainApp {
    constructor() {
        this.websocketManager = new WebSocketManager();
        this.canvasManager = null;
        this.remoteCursors = new Map();
        this.currentUsers = [];
        
        // For performance metrics
        this.fps = 0;
        this.lastFrameTime = performance.now();
        this.frameCount = 0;
        
        this.init();
    }

    init() {
        // Initialize canvas manager
        this.canvasManager = new CanvasManager('drawing-canvas');
        window.canvasManager = this.canvasManager;
        
        // Initialize WebSocket
        this.websocketManager.connect();
        window.websocketManager = this.websocketManager;
        
        // Setup UI event listeners
        this.setupUIListeners();
        
        // Setup cursor tracking
        this.setupCursorTracking();
        
        // Setup performance metrics
        this.initPerformanceMetrics();
    }

    setupUIListeners() {
        // --- MODIFIED: Login Flow ---
        const joinBtn = document.getElementById('join-btn');
        const usernameInput = document.getElementById('username-input');
        const roomInput = document.getElementById('room-input');

        const joinRoomAction = () => {
            const username = usernameInput.value.trim() || 'Anonymous';
            const roomId = roomInput.value.trim() || 'main';
            
            // 1. Join the websocket room
            this.websocketManager.joinRoom(roomId, username);
            
            // 2. Hide login screen
           // 2. Hide login screen
           document.getElementById('login-screen').style.display = 'none';
            
           // 3. Show main app
           document.getElementById('main-app').style.display = 'flex';
           
           // 4. Force canvas to resize AFTER it is visible
           this.canvasManager.resizeCanvas();
           
           // 5. Re-enable body scrolling
           document.body.style.overflow = 'auto';
       };

        // Join room button
        joinBtn.addEventListener('click', joinRoomAction);

        // Enter key to join
        usernameInput.addEventListener('keypress', (e) => {
            if (e.key === 'Enter') {
                roomInput.focus();
            }
        });

        roomInput.addEventListener('keypress', (e) => {
            if (e.key === 'Enter') {
                joinRoomAction();
            }
        });
        // --- End Login Flow ---


        // Tool buttons
        document.querySelectorAll('.tool-btn').forEach(btn => {
            btn.addEventListener('click', () => {
                document.querySelectorAll('.tool-btn').forEach(b => b.classList.remove('active'));
                btn.classList.add('active');
                const tool = btn.dataset.tool;
                this.canvasManager.setTool(tool);
            });
        });

        // Color picker
        document.getElementById('color-picker').addEventListener('input', (e) => {
            this.canvasManager.setColor(e.target.value);
        });

        // Color presets
        document.querySelectorAll('.color-preset').forEach(preset => {
            preset.addEventListener('click', () => {
                const color = preset.dataset.color;
                document.getElementById('color-picker').value = color;
                this.canvasManager.setColor(color);
            });
        });

        // Stroke width
        const strokeWidthSlider = document.getElementById('stroke-width');
        const strokeWidthValue = document.getElementById('stroke-width-value');
        
        strokeWidthSlider.addEventListener('input', (e) => {
            const width = parseInt(e.target.value);
            strokeWidthValue.textContent = width;
            this.canvasManager.setLineWidth(width);
        });

        // Action buttons
        document.getElementById('undo-btn').addEventListener('click', () => {
            this.canvasManager.undo();
        });

        document.getElementById('redo-btn').addEventListener('click', () => {
            this.canvasManager.redo();
        });

        document.getElementById('clear-btn').addEventListener('click', () => {
            if (confirm('Are you sure you want to clear the entire canvas?')) {
                // Generate a local operationId for clear
                const operationId = this.canvasManager.clearCanvas();
                // Emit the clear event with this ID
                this.websocketManager.emitClear(operationId);
            }
        });
    }

    setupCursorTracking() {
        const canvas = document.getElementById('drawing-canvas');
        const overlay = document.getElementById('cursors-overlay');
        
        canvas.addEventListener('mousemove', (e) => {
            if (!this.websocketManager.isConnected()) return;
            
            const rect = canvas.getBoundingClientRect();
            const x = e.clientX - rect.left;
            const y = e.clientY - rect.top;
            
            this.websocketManager.emitCursorMove(x, y);
            this.updateLocalCursor(x, y);
        });

        canvas.addEventListener('mouseleave', () => {
            this.removeLocalCursor();
        });
    }
    
    // --- Performance Metrics ---
    
    initPerformanceMetrics() {
        // Start FPS counter
        const showFPS = () => {
            const now = performance.now();
            this.frameCount++;
            
            if (now - this.lastFrameTime > 1000) {
                this.fps = this.frameCount;
                this.frameCount = 0;
                this.lastFrameTime = now;
                document.getElementById('fps-counter').textContent = `FPS: ${this.fps}`;
            }
            requestAnimationFrame(showFPS);
        };
        showFPS();

        // Start Ping interval
        setInterval(() => {
            if (this.websocketManager.isConnected()) {
                this.websocketManager.emitPing();
            }
        }, 3000); // Ping every 3 seconds
    }
    
    updateLatency(ms) {
        document.getElementById('latency-display').textContent = `Ping: ${ms} ms`;
    }
    
    // --- End Performance Metrics ---

    updateLocalCursor(x, y) {
        const overlay = document.getElementById('cursors-overlay');
        let cursor = overlay.querySelector('.local-cursor');
        
        if (!cursor) {
            cursor = document.createElement('div');
            cursor.className = 'cursor-indicator local-cursor';
            cursor.style.background = '#667eea';
            overlay.appendChild(cursor);
        }
        
        cursor.style.left = `${x}px`;
        cursor.style.top = `${y}px`;
    }

    removeLocalCursor() {
        const overlay = document.getElementById('cursors-overlay');
        const cursor = overlay.querySelector('.local-cursor');
        if (cursor) {
            cursor.remove();
        }
    }

    updateRemoteCursor(data) {
        const { userId, x, y } = data;
        const overlay = document.getElementById('cursors-overlay');

        let cursor = this.remoteCursors.get(userId);
        
        if (!cursor) {
            cursor = document.createElement('div');
            cursor.className = 'cursor-indicator';
            overlay.appendChild(cursor);
            this.remoteCursors.set(userId, cursor);
            
            // Find user color
            const user = this.currentUsers.find(u => u.id === userId);
            if (user) {
                cursor.style.background = user.color;
                
                const label = document.createElement('div');
                label.className = 'cursor-label';
                label.textContent = user.username;
                cursor.appendChild(label);
            }
        }
        
        cursor.style.left = `${x}px`;
        cursor.style.top = `${y}px`;
    }

    removeRemoteCursor(userId) {
        const cursor = this.remoteCursors.get(userId);
        if (cursor) {
            cursor.remove();
            this.remoteCursors.delete(userId);
        }
    }

    updateUsersList(users) {
        this.currentUsers = users;
        const usersList = document.getElementById('users-list');
        usersList.innerHTML = '';
        
        users.forEach(user => {
            const userItem = document.createElement('div');
            userItem.className = 'user-item';
            
            const colorIndicator = document.createElement('div');
            colorIndicator.className = 'user-color-indicator';
            colorIndicator.style.background = user.color;
            
            const userName = document.createElement('div');
            userName.className = 'user-name';
            // Show "(You)"
            userName.textContent = user.id === this.websocketManager.socket.id ? `${user.username} (You)` : user.username;
            
            userItem.appendChild(colorIndicator);
            userItem.appendChild(userName);
            usersList.appendChild(userItem);
            
            // Update cursor colors if they exist
            const cursor = this.remoteCursors.get(user.id);
            if (cursor) {
                cursor.style.background = user.color;
                // Also update label in case username changed
                const label = cursor.querySelector('.cursor-label');
                if (label) {
                    label.textContent = user.username;
                }
            }
        });
    }

    updateConnectionStatus(connected) {
        const status = document.getElementById('connection-status');
        if (connected) {
            status.textContent = '● Connected';
            status.className = 'status-indicator connected';
        } else {
            status.textContent = '● Disconnected';
            status.className = 'status-indicator disconnected';
        }
    }
}

// Initialize app when DOM is ready
document.addEventListener('DOMContentLoaded', () => {
    window.mainApp = new MainApp();
});
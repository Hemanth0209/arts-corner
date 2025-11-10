https://arts-corner.onrender.com
# 🎨 Art's Corner

A real-time multi-user drawing application where multiple people can draw simultaneously on the same canvas with live synchronization.

## ✨ Features

- **Real-time Drawing**: See other users' drawings as they draw (not after they finish)
- **Multiple Drawing Tools**: Brush and eraser with customizable colors and stroke width
- **User Management**: See who's online, assign unique colors to each user
- **Cursor Tracking**: Visual indicators showing where other users are currently drawing
- **Global Undo/Redo**: Undo and redo operations work across all users
- **Room System**: Join different rooms to collaborate with specific groups
- **Conflict Resolution**: Handles simultaneous drawing in overlapping areas gracefully

## 🚀 Quick Start

### Prerequisites

- Node.js (v14 or higher)
- npm (comes with Node.js)

### Installation

1. Clone or download this repository
2. Install dependencies:

```bash
npm install
```

3. Start the server:

```bash
npm start
```

4. Open your browser and navigate to:

```
http://localhost:3000
```

The application should now be running!

## 🧪 Testing with Multiple Users

To test the collaborative features:

1. **Open multiple browser windows/tabs** or use different devices
2. **Enter different usernames** in each window
3. **Join the same room** (default is "main")
4. **Start drawing** - you should see:
   - Other users' drawings appear in real-time
   - Cursor positions of other users
   - User list showing all online participants
   - Each user assigned a unique color

### Testing Scenarios

- **Simultaneous Drawing**: Have multiple users draw at the same time
- **Undo/Redo**: One user draws, another user undoes it - should sync across all clients
- **Overlapping Strokes**: Multiple users draw in the same area
- **User Join/Leave**: Users joining or leaving should update the user list
- **Different Rooms**: Join different room IDs to test room isolation

## 📁 Project Structure

```
collaborative-canvas/
├── client/
│   ├── index.html          # Main HTML file
│   ├── style.css           # Styling
│   ├── canvas.js           # Canvas drawing logic
│   ├── websocket.js        # WebSocket client
│   └── main.js             # App initialization
├── server/
│   ├── server.js           # Express + Socket.io server
│   ├── rooms.js            # Room management
│   └── drawing-state.js    # Canvas state management
├── package.json
├── README.md
└── ARCHITECTURE.md
```

## 🎮 Usage

1. **Enter your name** in the username field
2. **Optionally change the room ID** (default: "main")
3. **Click "Join Room"** to connect
4. **Select a tool** (Brush or Eraser)
5. **Choose a color** from the color picker or presets
6. **Adjust stroke width** with the slider
7. **Start drawing** on the canvas
8. **Use Undo/Redo** to manage your drawing history
9. **Clear canvas** to start fresh (affects all users)

## 🔧 Technical Details

- **Frontend**: Vanilla JavaScript, HTML5 Canvas, CSS3
- **Backend**: Node.js, Express, Socket.io
- **Real-time Communication**: WebSockets (Socket.io)
- **No external drawing libraries** - all canvas operations implemented from scratch

## ⚠️ Known Limitations

1. **No persistence**: Canvas state is lost when server restarts
2. **Limited scalability**: Designed for small to medium groups (10-20 users)
3. **No authentication**: Anyone can join any room
4. **Browser compatibility**: Requires modern browsers with Canvas and WebSocket support
5. **Mobile touch**: Basic touch support but may have some limitations

## 🐛 Troubleshooting

- **Can't connect**: Make sure the server is running on port 3000
- **Drawings not syncing**: Check browser console for errors, ensure WebSocket connection is established
- **Canvas not visible**: Check browser console, ensure canvas element is properly initialized
- **Users not appearing**: Verify room ID matches across all clients

## 📝 Development

### Running in Development Mode

```bash
npm run dev
```

This uses `nodemon` to automatically restart the server on file changes.

### Environment Variables

- `PORT`: Server port (default: 3000)

## ⏱️ Time Spent

This project was developed as a demonstration of:
- Real-time WebSocket communication
- Canvas API mastery
- State synchronization across multiple clients
- Conflict resolution strategies
- Global undo/redo implementation

## 📄 License

MIT License - feel free to use this project for learning or as a starting point for your own collaborative applications.

## 🤝 Contributing

This is a demonstration project. Feel free to fork and extend it with additional features like:
- Drawing shapes (rectangles, circles)
- Text tool
- Layers
- Export/Import functionality
- User authentication
- Database persistence


const USER_COLORS = [
  '#FF6B6B', '#4ECDC4', '#45B7D1', '#FFA07A', 
  '#98D8C8', '#F7DC6F', '#BB8FCE', '#85C1E2',
  '#F8B739', '#6C5CE7', '#A29BFE', '#FD79A8'
];

class RoomManager {
  constructor() {
    this.users = new Map();
    this.roomUsers = new Map();
    this.colorIndex = 0;
  }

  addUser(socketId, roomId, username) {
    const color = USER_COLORS[this.colorIndex % USER_COLORS.length];
    this.colorIndex++;

    const user = {
      id: socketId,
      roomId,
      username: username || `User-${socketId.substring(0, 6)}`,
      color,
      joinedAt: Date.now()
    };

    this.users.set(socketId, user);

    if (!this.roomUsers.has(roomId)) {
      this.roomUsers.set(roomId, new Set());
    }
    this.roomUsers.get(roomId).add(socketId);

    return user;
  }

  removeUser(socketId) {
    const user = this.users.get(socketId);
    if (!user) return null;

    this.users.delete(socketId);
    const roomSet = this.roomUsers.get(user.roomId);
    if (roomSet) {
      roomSet.delete(socketId);
      if (roomSet.size === 0) {
        this.roomUsers.delete(user.roomId);
      }
    }

    return user;
  }

  getRoomUsers(roomId) {
    const socketIds = this.roomUsers.get(roomId);
    if (!socketIds) return [];

    return Array.from(socketIds)
      .map(id => this.users.get(id))
      .filter(user => user !== undefined);
  }

  getUser(socketId) {
    return this.users.get(socketId);
  }
}

module.exports = { RoomManager };


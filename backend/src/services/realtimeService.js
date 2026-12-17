let ioInstance = null;

export function setSocketIO(io) {
  ioInstance = io;
}

export function disconnectUserSockets(userId) {
  ioInstance?.in(`user:${userId}`).disconnectSockets(true);
}

export function emitRealtime(eventName, payload) {
  if (ioInstance) {
    ioInstance.to('admin').emit(eventName, {
      ...payload,
      serverTimestamp: new Date().toISOString()
    });
  }
}

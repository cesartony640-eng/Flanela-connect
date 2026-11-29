
const express = require('express');
const http = require('http');
const { Server } = require('socket.io');
const path = require('path');

const app = express();
const server = http.createServer(app);
const io = new Server(server);

const PORT = process.env.PORT || 3000;

// Página inicial
app.get('/', (_req, res) => {
  res.sendFile(path.join(__dirname, 'index.html'));
});

// Arquivos do aplicativo que podem ser acessados pelo navegador
const arquivosPermitidos = new Set([
  'index.html',
  'app.js',
  'style.css',
  'manifest.webmanifest',
  'sw.js',
  'icon-192.png',
  'icon-512.png'
]);

app.use((req, res, next) => {
  const arquivo = path.basename(req.path);

  if (!arquivosPermitidos.has(arquivo)) {
    return next();
  }

  express.static(__dirname)(req, res, next);
});

// Verificação do servidor
app.get('/health', (_req, res) => {
  res.json({
    ok: true,
    app: 'Flanela Connect'
  });
});

// Estrutura das salas
const rooms = new Map();

function safeRoom(value) {
  return String(value || 'sala-geral')
    .trim()
    .toLowerCase()
    .replace(/[^a-z0-9_-]/g, '')
    .slice(0, 32) || 'sala-geral';
}

function safeName(value) {
  return String(value || 'Amigo')
    .trim()
    .replace(/[<>]/g, '')
    .slice(0, 24) || 'Amigo';
}

function roomUsers(room) {
  return [...(rooms.get(room)?.values() || [])]
    .map(u => ({
      id: u.id,
      name: u.name
    }));
}

io.on('connection', socket => {

  // Entrar em uma sala
  socket.on('join-room', ({ room: rawRoom, name: rawName } = {}) => {
    if (socket.data.room) return;

    const room = safeRoom(rawRoom);
    const name = safeName(rawName);

    if (!rooms.has(room)) {
      rooms.set(room, new Map());
    }

    const members = rooms.get(room);
    const existing = roomUsers(room);

    socket.data.room = room;
    socket.data.name = name;

    socket.join(room);

    members.set(socket.id, {
      id: socket.id,
      name
    });

    socket.emit('room-joined', {
      room,
      users: existing
    });

    socket.to(room).emit('peer-joined', {
      id: socket.id,
      name
    });

    io.to(room).emit('users-updated', roomUsers(room));

    io.to(room).emit(
      'system-message',
      `${name} entrou na sala.`
    );
  });

  // Mensagens do chat
  socket.on('chat-message', text => {
    const room = socket.data.room;

    if (!room) return;

    const message = String(text || '')
      .trim()
      .slice(0, 800);

    if (!message) return;

    io.to(room).emit('chat-message', {
      id: socket.id,
      name: socket.data.name,
      text: message,
      time: Date.now()
    });
  });

  // Sinalização WebRTC
  for (const event of [
    'webrtc-offer',
    'webrtc-answer',
    'webrtc-ice'
  ]) {
    socket.on(event, ({ to, data } = {}) => {
      if (!socket.data.room || !to || !data) return;

      io.to(to).emit(event, {
        from: socket.id,
        data
      });
    });
  }

  // Quando alguém desconectar
  socket.on('disconnect', () => {
    const room = socket.data.room;

    if (!room || !rooms.has(room)) return;

    rooms.get(room).delete(socket.id);

    socket.to(room).emit('peer-left', {
      id: socket.id,
      name: socket.data.name
    });

    io.to(room).emit(
      'users-updated',
      roomUsers(room)
    );

    io.to(room).emit(
      'system-message',
      `${socket.data.name || 'Alguém'} saiu da sala.`
    );

    if (rooms.get(room).size === 0) {
      rooms.delete(room);
    }
  });

});

server.listen(PORT, '0.0.0.0', () => {
  console.log(`Flanela Connect rodando na porta ${PORT}`);
});

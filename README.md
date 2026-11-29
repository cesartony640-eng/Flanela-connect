
const express = require('express');
const http = require('http');
const { Server } = require('socket.io');
const path = require('path');

const app = express();
const server = http.createServer(app);
const io = new Server(server);

app.use(express.static(__dirname));;

app.get('/', (req, res) => {
    res.sendFile(path.join(__dirname, 'index.html'));
});

io.on('connection', socket => {
    socket.on('join-room', room => {
        room = String(room || 'resenha').trim().slice(0, 60) || 'resenha';

        socket.join(room);
        socket.emit('joined', room);
        socket.to(room).emit('peer-joined', socket.id);

        socket.on('chat-message', msg => {
            io.to(room).emit('chat-message', {
                name: String(msg.name || 'Amigo').slice(0, 30),
                text: String(msg.text || '').slice(0, 500)
            });
        });

        socket.on('disconnect', () => {
            socket.to(room).emit('peer-left', socket.id);
        });
    });
});

const port = process.env.PORT || 3000;

server.listen(port, '0.0.0.0', () => {
    console.log('Flanela Connect rodando na porta ' + port);
});

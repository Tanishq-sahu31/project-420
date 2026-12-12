import 'dotenv/config';
import { createServer } from 'node:http';
import { Server } from 'socket.io';
import { createApp } from './app.js';
import { registerSocketHandlers } from './sockets/index.js';

const port = Number(process.env.PORT ?? 4000);
const app = createApp();
const httpServer = createServer(app);
const io = new Server(httpServer, { cors: { origin: process.env.CLIENT_ORIGIN?.split(',') ?? 'http://localhost:5173', methods: ['GET', 'POST'] } });
registerSocketHandlers(io);
httpServer.listen(port, () => console.log(`PROJECT 420 server listening on http://localhost:${port}`));

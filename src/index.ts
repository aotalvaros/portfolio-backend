import { createServer } from 'http';
import { app } from './app';
import { initSocket } from './sockets';
import { connectDB } from './config/db';
import { KeepAliveService } from './services/keep-alive.service';

const PORT = process.env.PORT ?? 4000;

const server = createServer(app);

initSocket(server);

const start = async () => {
  // Esperar a MongoDB antes de aceptar conexiones (bufferCommands: false)
  await connectDB();

  server.listen(PORT, () => {
    console.log(`Servidor con sockets escuchando en el puerto ${PORT}`);

    // Iniciar servicios de keep-alive
    const keepAliveService = KeepAliveService.getInstance();
    keepAliveService.startMongoDBKeepAlive();
    keepAliveService.startHealthCheck();

    console.log('Keep-alive services started');
  });
};

start();

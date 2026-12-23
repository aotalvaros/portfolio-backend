import express from 'express';
import cors from 'cors';
import { contactRouter } from './routes/contact.route';
import { moduleRouter } from './routes/module.route';
import { authRouter } from './routes/auth.route';
import { timingMiddleware } from './middleware/timing';
import { KeepAliveService } from './services/keep-alive.service';
import userRoutes from './routes/user.routes';
import { getAllowedOrigins } from './config/cors';

// App de Express sin arrancar el servidor: index.ts la levanta y las pruebas la usan directamente.
export const app = express();

app.use(cors({ origin: getAllowedOrigins(), credentials: true }));

app.use(timingMiddleware);
app.use(express.json({ limit: '10mb' }));

// Health check endpoint optimizado
app.get('/health', (req, res) => {
  const keepAliveService = KeepAliveService.getInstance();

  res.status(200).json({ 
    status: 'ok', 
    timestamp: new Date().toISOString(),
    uptime: process.uptime(),
    memory: process.memoryUsage(),
    jobs: keepAliveService.getJobsStatus()
  });
});

// Endpoint específico para external keep-alive services
app.get('/ping', async (req, res) => {
  try {
    // Realizar ping ligero a MongoDB cuando se recibe ping externo
    const { MongoDBKeepAliveService } = await import('./services/mongodb-keepalive.service');
    const dbStatus = await MongoDBKeepAliveService.pingDatabase();
    
    res.status(200).json({ 
      status: 'pong',
      database: dbStatus ? 'connected' : 'disconnected',
      timestamp: new Date().toISOString(),
      source: 'external-ping'
    });
  } catch (error) {
    res.status(500).json({ 
      status: 'error',
      timestamp: new Date().toISOString()
    });
  }
});

app.use('/contact', contactRouter);
app.use('/modules', moduleRouter);
app.use('/auth', authRouter);
app.use('/user', userRoutes);

app.get('/', (req, res) => {
  res.send('🚀 API del portafolio corriendo correctamente.');
});

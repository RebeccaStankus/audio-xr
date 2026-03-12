import * as dotenv from 'dotenv';
// CRITICAL: Load .env FIRST before any other imports
dotenv.config();

console.log('🔍 Environment check:');
console.log('   MONGODB_URI:', process.env.MONGODB_URI ? '✅ Set' : '❌ Not set');
console.log('   PORT:', process.env.PORT || '3001 (default)');
console.log('   Working directory:', process.cwd());

import express, { Request, Response } from 'express';
import cors from 'cors';
import { MongoClient } from 'mongodb';
import { createServer } from 'http';
import songsRouter from './routes/songs';
import stemsRouter from './routes/stems';
import stemsUploadRouter from './routes/stems-upload';
import usersRouter from './routes/users';
import { extractUser } from './middleware/auth';
import { setupWebSocket } from './websocket';

const app = express();
const PORT = Number(process.env.PORT) || 3001;
const MONGODB_URI = process.env.MONGODB_URI || 'mongodb://localhost:27017';

// Middleware
const allowedOrigins = [
     'http://localhost:5173',
     'https://audio-xr.vercel.app',
     process.env.CLIENT_URL
].filter(isString);

function isString(value: unknown): value is string {
     return typeof value === "string";
}

app.use(cors({
     origin: (origin, callback) => {
          // Early return if undefined
          if (!origin) return callback(null, true);

          // Assert that origin is a string
          const originStr = origin!;

          // Allow all vercel.app and audioxr.dev subdomains
          if (originStr.includes('.vercel.app') ||
              originStr.includes('audioxr.dev') ||
              allowedOrigins.some(allowed => originStr.startsWith(allowed))) {
               callback(null, true);
          } else {
               callback(new Error('Not allowed by CORS'));
          }
     },
     credentials: true
}));

app.use(express.json());
app.use(extractUser); // Extract user info from headers


// Health check
app.get('/health', (_req: Request, res: Response) => {
     res.json({
          ok: true,
          service: 'audio-xr-api',
          timestamp: new Date().toISOString()
     });
});

// Database connection test endpoint
app.get('/api/db-test', async (req: Request, res: Response) => {
     const client = new MongoClient(MONGODB_URI);
     try {
          await client.connect();
          await client.db('audioxr').command({ ping: 1 });
          res.json({
               ok: true,
               message: 'MongoDB connected successfully',
               database: 'audioxr'
          });
     } catch (error: any) {
          res.status(500).json({
               ok: false,
               error: error.message,
               // Hide password in connection string for security
               uri: MONGODB_URI.replace(/\/\/([^:]+):([^@]+)@/, '//***:***@')
          });
     } finally {
          await client.close();
     }
});

// Audio-XR API routes
// FIXED: Mount stems-upload under /api/songs to match frontend expectations
app.use('/api/users', usersRouter);        // Handles /api/users (registration, password reset)
app.use('/api/songs', stemsUploadRouter); // Handles /api/songs/:id/stems
app.use('/api/songs', songsRouter);        // Handles /api/songs and /api/songs/:id
app.use('/api/stems', stemsRouter);        // Handles /api/stems/:fileId (streaming)

// 404 handler
app.use((req, res) => {
     res.status(404).json({
          error: 'Not found',
          path: req.path,
          method: req.method
     });
});

// Error handler
app.use((err: any, req: express.Request, res: express.Response, next: express.NextFunction) => {
     console.error('Server error:', err);
     res.status(500).json({
          error: 'Internal server error',
          message: err.message
     });
});

// Create HTTP server and attach WebSocket
const server = createServer(app);
setupWebSocket(server);

// Start server
server.listen(PORT, () => {
     console.log(`\n🎵 Audio-XR Server running on http://localhost:${PORT}`);
     console.log(`   Health check:    http://localhost:${PORT}/health`);
     console.log(`   DB test:         http://localhost:${PORT}/api/db-test`);
     console.log(`   Songs API:       http://localhost:${PORT}/api/songs`);
     console.log(`   Stems API:       http://localhost:${PORT}/api/stems/:fileId`);
     console.log(`   Upload stems:    http://localhost:${PORT}/api/songs/:id/stems`);
     console.log(`   WebSocket:       ws://localhost:${PORT}/ws\n`);
});
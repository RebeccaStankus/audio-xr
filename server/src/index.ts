import * as dotenv from 'dotenv';
dotenv.config();

console.log('🔍 MONGODB_URI:', process.env.MONGODB_URI);
console.log('🔍 Current directory:', process.cwd());


import express, { Request, Response } from 'express';
import cors from 'cors';
import songsRouter from './routes/songs';
import stemsRouter from './routes/stems';
import stemsUploadRouter from './routes/stems-upload';

const app = express();
const PORT = Number(process.env.PORT) || 3001;

// Middleware
app.use(cors());
app.use(express.json());

// Health check
app.get('/health', (_req: Request, res: Response) => {
     res.json({
          ok: true,
          service: 'audio-xr-api'
     });
});

// Audio-XR API routes
app.use('/api/songs', songsRouter);
app.use('/api/stems', stemsRouter);
app.use('/api/stems-upload', stemsUploadRouter);

// 404 handler
app.use((req, res) => {
     res.status(404).json({ error: 'Not found' });
});

// Start server
app.listen(PORT, () => {
     console.log(`🎵 Audio-XR Server running on http://localhost:${PORT}`);
     console.log(`   Health: http://localhost:${PORT}/health`);
     console.log(`   Songs API: http://localhost:${PORT}/api/songs`);
});
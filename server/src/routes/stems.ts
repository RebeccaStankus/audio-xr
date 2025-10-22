import express from 'express';
import { MongoClient, GridFSBucket, ObjectId } from 'mongodb';

const router = express.Router();

const MONGODB_URI = process.env.MONGODB_URI || 'mongodb://localhost:27017';
const DB_NAME = 'audioxr';

// GET /api/stems/:fileId - Stream a stem audio file from GridFS
router.get('/:fileId', async (req, res) => {
     const client = new MongoClient(MONGODB_URI);

     try {
          await client.connect();
          const db = client.db(DB_NAME);
          const bucket = new GridFSBucket(db, { bucketName: 'stems' });

          const fileId = new ObjectId(req.params.fileId);

          // Check if file exists
          const files = await bucket.find({ _id: fileId }).toArray();
          if (files.length === 0) {
               return res.status(404).json({ error: 'Stem not found' });
          }

          const file = files[0];

          // Handle range requests for seeking
          const range = req.headers.range;

          if (range) {
               // Parse range header
               const parts = range.replace(/bytes=/, "").split("-");
               const start = parseInt(parts[0], 10);
               const end = parts[1] ? parseInt(parts[1], 10) : file.length - 1;
               const chunksize = (end - start) + 1;

               res.status(206); // Partial Content
               res.set({
                    'Content-Range': `bytes ${start}-${end}/${file.length}`,
                    'Accept-Ranges': 'bytes',
                    'Content-Length': chunksize,
                    'Content-Type': 'audio/mpeg',
                    'Cache-Control': 'public, max-age=31536000'
               });

               // Stream the requested range
               const downloadStream = bucket.openDownloadStream(fileId, {
                    start,
                    end: end + 1
               });

               downloadStream.pipe(res);

               downloadStream.on('error', (error) => {
                    console.error('Stream error:', error);
                    if (!res.headersSent) {
                         res.status(500).json({ error: 'Error streaming file' });
                    }
               });

          } else {
               // No range request - stream entire file
               res.set({
                    'Content-Type': 'audio/mpeg',
                    'Content-Length': file.length,
                    'Accept-Ranges': 'bytes',
                    'Cache-Control': 'public, max-age=31536000'
               });

               const downloadStream = bucket.openDownloadStream(fileId);
               downloadStream.pipe(res);

               downloadStream.on('error', (error) => {
                    console.error('Stream error:', error);
                    if (!res.headersSent) {
                         res.status(500).json({ error: 'Error streaming file' });
                    }
               });
          }

     } catch (error) {
          console.error('Error serving stem:', error);

          // Handle invalid ObjectId format
          if (error instanceof Error && error.message.includes('ObjectId')) {
               return res.status(400).json({ error: 'Invalid file ID format' });
          }

          if (!res.headersSent) {
               res.status(500).json({ error: 'Internal server error' });
          }
     }
});

export default router;
import express from 'express';
import { MongoClient, GridFSBucket, ObjectId } from 'mongodb';
import type { Song } from '@audio-xr/shared';
import { requireAuth } from '../middleware/auth';

const router = express.Router();

const MONGODB_URI = process.env.MONGODB_URI || 'mongodb://localhost:27017';
const DB_NAME = 'audioxr';

// GET /api/songs - List all songs
router.get('/', async (req, res) => {
     const client = new MongoClient(MONGODB_URI);

     try {
          await client.connect();
          const db = client.db(DB_NAME);
          const songs = await db.collection<Song>('songs')
               .find({})
               .project({
                    title: 1,
                    artist: 1,
                    album: 1,
                    year: 1,
                    'stems.id': 1,
                    'stems.name': 1,
                    userId: 1,
                    createdAt: 1
               })
               .toArray();

          res.json(songs);
     } catch (error) {
          console.error('Error fetching songs:', error);
          res.status(500).json({ error: 'Internal server error' });
     } finally {
          await client.close();
     }
});

// GET /api/songs/:id - Get specific song with all stem data
router.get('/:id', async (req, res) => {
     const client = new MongoClient(MONGODB_URI);

     try {
          await client.connect();
          const db = client.db(DB_NAME);

          const songId = new ObjectId(req.params.id);
          const song = await db.collection<Song>('songs').findOne({ _id: songId });

          if (!song) {
               return res.status(404).json({ error: 'Song not found' });
          }

          res.json(song);
     } catch (error) {
          console.error('Error fetching song:', error);

          // Handle invalid ObjectId format
          if (error instanceof Error && error.message.includes('ObjectId')) {
               return res.status(400).json({ error: 'Invalid song ID format' });
          }

          res.status(500).json({ error: 'Internal server error' });
     } finally {
          await client.close();
     }
});

// POST /api/songs - Create new song (requires authentication)
router.post('/', requireAuth, async (req, res) => {
     const client = new MongoClient(MONGODB_URI);

     try {
          await client.connect();
          const db = client.db(DB_NAME);

          const { title, artist, album, year } = req.body;

          // Validation
          if (!title || !artist) {
               return res.status(400).json({ error: 'Title and artist are required' });
          }

          const newSong: Song = {
               title,
               artist,
               album: album || undefined,
               year: year ? parseInt(year) : undefined,
               stems: [], // Empty initially - stems added via map editor
               userId: req.userId,           // Set owner
               createdBy: req.userEmail,     // Set creator email
               isPublic: true,               // Default to public (can listen, not edit)
               createdAt: new Date(),
               updatedAt: new Date()
          };

          const result = await db.collection<Song>('songs').insertOne(newSong);

          res.status(201).json({
               _id: result.insertedId,
               ...newSong
          });

     } catch (error) {
          console.error('Error creating song:', error);
          res.status(500).json({ error: 'Internal server error' });
     } finally {
          await client.close();
     }
});

// DELETE /api/songs/:id - Delete song (requires authentication and ownership)
router.delete('/:id', requireAuth, async (req, res) => {
     const client = new MongoClient(MONGODB_URI);

     try {
          await client.connect();
          const db = client.db(DB_NAME);

          const songId = new ObjectId(req.params.id);

          // Check if song exists and user owns it
          const song = await db.collection<Song>('songs').findOne({ _id: songId });

          if (!song) {
               return res.status(404).json({ error: 'Song not found' });
          }

          if (song.userId !== req.userId) {
               return res.status(403).json({ error: 'You do not have permission to delete this song' });
          }

          // Collect fileIds from all stems before deleting
          const fileIds = song.stems
               .map(s => s.fileId)
               .filter(Boolean)
               .map(id => id.toString());

          // Delete the song
          await db.collection<Song>('songs').deleteOne({ _id: songId });

          // Clean up orphaned GridFS files (skip any still referenced by other songs)
          if (fileIds.length > 0) {
               const bucket = new GridFSBucket(db, { bucketName: 'stems' });
               for (const fileId of fileIds) {
                    const refCount = await db.collection<Song>('songs').countDocuments({
                         'stems.fileId': fileId
                    });
                    if (refCount === 0) {
                         try {
                              await bucket.delete(new ObjectId(fileId));
                         } catch {
                              // File may already be gone — not fatal
                         }
                    }
               }
          }

          res.json({ success: true, message: 'Song deleted successfully' });

     } catch (error) {
          console.error('Error deleting song:', error);

          // Handle invalid ObjectId format
          if (error instanceof Error && error.message.includes('ObjectId')) {
               return res.status(400).json({ error: 'Invalid song ID format' });
          }

          res.status(500).json({ error: 'Internal server error' });
     } finally {
          await client.close();
     }
});

export default router;
import express from 'express';
import { MongoClient, GridFSBucket, ObjectId } from 'mongodb';
import multer from 'multer';
import crypto from 'crypto';
import type { Song, Stem } from '@audio-xr/shared';

const router = express.Router();
const upload = multer({ storage: multer.memoryStorage() });

const MONGODB_URI = process.env.MONGODB_URI || 'mongodb://localhost:27017';
const DB_NAME = 'audioxr';

// POST /api/songs/:songId/stems - Upload stem and add to song
router.post('/:songId/stems', upload.single('audio'), async (req, res) => {
     const client = new MongoClient(MONGODB_URI);

     try {
          if (!req.file) {
               return res.status(400).json({ error: 'No audio file provided' });
          }

          await client.connect();
          const db = client.db(DB_NAME);
          const bucket = new GridFSBucket(db, { bucketName: 'stems' });
          const songsCollection = db.collection<Song>('songs');

          const songId = new ObjectId(req.params.songId);
          const { name, mx, my, mz, gain } = req.body;

          // Calculate hash for deduplication
          const hash = crypto.createHash('md5').update(req.file.buffer).digest('hex');

          // Check if this file already exists
          const existingFile = await bucket.find({ 'metadata.hash': hash }).toArray();

          let fileId: ObjectId;

          if (existingFile.length > 0) {
               // File already exists, reuse it
               fileId = existingFile[0]._id as ObjectId;
               console.log(`Reusing existing stem with hash ${hash}`);
          } else {
               // Upload new file to GridFS
               const uploadStream = bucket.openUploadStream(req.file.originalname, {
                    metadata: {
                         hash,
                         contentType: req.file.mimetype,
                         uploadDate: new Date()
                    }
               });

               await new Promise<void>((resolve, reject) => {
                    uploadStream.end(req.file!.buffer, (error) => {
                         if (error) reject(error);
                         else resolve();
                    });
               });

               fileId = uploadStream.id;
               console.log(`Uploaded new stem with hash ${hash}, fileId ${fileId}`);
          }

          // Create stem object
          const newStem: Stem = {
               id: crypto.randomBytes(8).toString('hex'),
               name: name || req.file.originalname.replace(/\.(mp3|wav|flac|ogg|m4a)$/i, ''),
               fileId,
               gain: parseFloat(gain) || 0,
               az: 0,  // Will be calculated from x,y,z
               el: 0,
               r: 0,
          };

          // Add stem to song
          const result = await songsCollection.updateOne(
               { _id: songId },
               {
                    $push: { stems: newStem },
                    $set: { updatedAt: new Date() }
               }
          );

          if (result.matchedCount === 0) {
               return res.status(404).json({ error: 'Song not found' });
          }

          res.status(201).json(newStem);

     } catch (error) {
          console.error('Error uploading stem:', error);
          res.status(500).json({ error: 'Internal server error' });
     } finally {
          await client.close();
     }
});

// PATCH /api/songs/:songId/stems/:stemId - Update stem position
router.patch('/:songId/stems/:stemId', async (req, res) => {
     const client = new MongoClient(MONGODB_URI);

     try {
          await client.connect();
          const db = client.db(DB_NAME);
          const songsCollection = db.collection<Song>('songs');

          const songId = new ObjectId(req.params.songId);
          const { stemId } = req.params;
          const { mx, my, mz, az, el, r, gain } = req.body;

          // Build update object
          const updateFields: any = {};
          if (mx !== undefined) updateFields['stems.$.mx'] = parseFloat(mx);
          if (my !== undefined) updateFields['stems.$.my'] = parseFloat(my);
          if (mz !== undefined) updateFields['stems.$.mz'] = parseFloat(mz);
          if (az !== undefined) updateFields['stems.$.az'] = parseFloat(az);
          if (el !== undefined) updateFields['stems.$.el'] = parseFloat(el);
          if (r !== undefined) updateFields['stems.$.r'] = parseFloat(r);
          if (gain !== undefined) updateFields['stems.$.gain'] = parseFloat(gain);

          updateFields.updatedAt = new Date();

          const result = await songsCollection.updateOne(
               { _id: songId, 'stems.id': stemId },
               { $set: updateFields }
          );

          if (result.matchedCount === 0) {
               return res.status(404).json({ error: 'Song or stem not found' });
          }

          res.json({ success: true });

     } catch (error) {
          console.error('Error updating stem position:', error);
          res.status(500).json({ error: 'Internal server error' });
     } finally {
          await client.close();
     }
});

export default router;
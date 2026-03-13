import express from 'express';
import { MongoClient, GridFSBucket, ObjectId, Db } from 'mongodb';
import multer from 'multer';
import crypto from 'crypto';
import type { Song, Stem } from '@audio-xr/shared';
import { requireAuth } from '../middleware/auth';

const router = express.Router();
const upload = multer({ storage: multer.memoryStorage() });

const MONGODB_URI = process.env.MONGODB_URI || 'mongodb://localhost:27017';
const DB_NAME = 'audioxr';

// Helper function to check if user owns the song
async function checkSongOwnership(db: Db, songId: ObjectId, userId: string): Promise<boolean> {
     const song = await db.collection<Song>('songs').findOne({ _id: songId });
     if (!song) return false;
     return song.userId === userId;
}

// Helper function to calculate spherical coords from Cartesian
function cartesianToSpherical(mx: number, my: number, mz: number) {
     const rHorizontal = Math.sqrt(mx * mx + my * my);
     const r = Math.sqrt(mx * mx + my * my + mz * mz);

     let az = (Math.atan2(mx, -my) * 180) / Math.PI;
     if (az < 0) az += 360;

     const el = (Math.atan2(mz, rHorizontal) * 180) / Math.PI;

     return { az, el, r };
}

// POST /api/songs/:id/stems - Upload stem and add to song (requires ownership)
router.post('/:id/stems', requireAuth, upload.single('audio'), async (req, res) => {
     const client = new MongoClient(MONGODB_URI);

     try {
          if (!req.file) {
               return res.status(400).json({ error: 'No audio file provided' });
          }

          await client.connect();
          const db = client.db(DB_NAME);
          const bucket = new GridFSBucket(db, { bucketName: 'stems' });
          const songsCollection = db.collection<Song>('songs');

          const songId = new ObjectId(req.params.id);

          // Check ownership
          const hasOwnership = await checkSongOwnership(db, songId, req.userId!);
          if (!hasOwnership) {
               return res.status(403).json({ error: 'You do not have permission to edit this song' });
          }

          const { name, mx, my, mz, gain } = req.body;

          // Parse coordinates with defaults
          const mxVal = parseFloat(mx) || 0;
          const myVal = parseFloat(my) || 0;
          const mzVal = parseFloat(mz) || 0;
          const gainVal = parseFloat(gain) || 0;

          // Calculate hash for deduplication
          const hash = crypto.createHash('md5').update(req.file.buffer).digest('hex');

          // Check if this file already exists
          const existingFile = await bucket.find({ 'metadata.hash': hash }).toArray();

          let fileId: string;

          if (existingFile.length > 0) {
               fileId = existingFile[0]._id.toString();
          } else {
               // Upload new file to GridFS
               const uploadStream = bucket.openUploadStream(req.file.originalname, {
                    metadata: {
                         hash,
                         contentType: req.file.mimetype,
                         size: req.file.size,
                         uploadDate: new Date()
                    }
               });

               await new Promise<void>((resolve, reject) => {
                    uploadStream.on('finish', () => {
                         resolve();
                    });
                    uploadStream.on('error', reject);
                    uploadStream.end(req.file!.buffer);
               });


               fileId = uploadStream.id.toString();
          }

          // Calculate spherical coordinates
          const { az, el, r } = cartesianToSpherical(mxVal, myVal, mzVal);

          // Create stem object with ALL required coordinates
          const newStem: Stem = {
               id: crypto.randomBytes(8).toString('hex'),
               name: name || req.file.originalname.replace(/\.(mp3|wav|flac|m4a)$/i, ''),
               fileId,
               gain: gainVal,
               // Cartesian (meters from center)
               mx: mxVal,
               my: myVal,
               mz: mzVal,
               // Spherical (calculated from Cartesian)
               az: Math.round(az * 100) / 100,
               el: Math.round(el * 100) / 100,
               r: Math.round(r * 100) / 100,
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

     } catch (error: any) {
          console.error('Error uploading stem:', error);
          res.status(500).json({
               error: 'Internal server error',
               message: error.message
          });
     } finally {
          await client.close();
     }
});

// PATCH /api/songs/:songId/stems/:stemId - Update stem position (requires ownership)
router.patch('/:songId/stems/:stemId', requireAuth, async (req, res) => {
     const client = new MongoClient(MONGODB_URI);

     try {
          await client.connect();
          const db = client.db(DB_NAME);
          const songsCollection = db.collection<Song>('songs');

          const songId = new ObjectId(req.params.songId);

          // Check ownership
          const hasOwnership = await checkSongOwnership(db, songId, req.userId!);
          if (!hasOwnership) {
               return res.status(403).json({ error: 'You do not have permission to edit this song' });
          }

          const { stemId } = req.params;
          const { mx, my, mz, az, el, r, gain, loop } = req.body;

          console.log('📝 PATCH request received:', {
               songId: songId.toString(),
               stemId,
               position: { mx, my, mz }
          });

          // Build update object
          const updateFields: any = {};
          if (mx !== undefined) updateFields['stems.$.mx'] = parseFloat(mx);
          if (my !== undefined) updateFields['stems.$.my'] = parseFloat(my);
          if (mz !== undefined) updateFields['stems.$.mz'] = parseFloat(mz);
          if (az !== undefined) updateFields['stems.$.az'] = parseFloat(az);
          if (el !== undefined) updateFields['stems.$.el'] = parseFloat(el);
          if (r !== undefined) updateFields['stems.$.r'] = parseFloat(r);
          if (gain !== undefined) updateFields['stems.$.gain'] = parseFloat(gain);
          if (loop !== undefined) updateFields['stems.$.loop'] = loop === true || loop === 'true';
          updateFields['updatedAt'] = new Date();

          console.log('📝 Update fields:', updateFields);

          // CRITICAL: Use 'stems.id' not 'stems._id'
          const result = await songsCollection.updateOne(
               {
                    _id: songId,
                    'stems.id': stemId  // Match by string ID, not ObjectId
               },
               { $set: updateFields }
          );

          console.log('📝 Update result:', {
               matched: result.matchedCount,
               modified: result.modifiedCount
          });

          if (result.matchedCount === 0) {
               console.error('❌ Song or stem not found');
               return res.status(404).json({
                    error: 'Song or stem not found',
                    songId: songId.toString(),
                    stemId
               });
          }

          if (result.modifiedCount === 0) {
               console.warn('⚠️ No changes made (values same as before)');
          }

          res.json({
               success: true,
               modified: result.modifiedCount > 0
          });

     } catch (error) {
          console.error('❌ Error updating stem position:', error);
          res.status(500).json({ error: 'Internal server error' });
     } finally {
          await client.close();
     }
});

// DELETE /api/songs/:id/stems/:stemId - Delete a stem (requires ownership)
router.delete('/:id/stems/:stemId', requireAuth, async (req, res) => {
     const client = new MongoClient(MONGODB_URI);

     try {
          await client.connect();
          const db = client.db(DB_NAME);
          const songsCollection = db.collection<Song>('songs');

          const songId = new ObjectId(req.params.id);

          // Check ownership
          const hasOwnership = await checkSongOwnership(db, songId, req.userId!);
          if (!hasOwnership) {
               return res.status(403).json({ error: 'You do not have permission to edit this song' });
          }

          const { stemId } = req.params;

          const result = await songsCollection.updateOne(
               { _id: songId },
               {
                    $pull: { stems: { id: stemId } } as any,
                    $set: { updatedAt: new Date() }
               }
          );

          if (result.matchedCount === 0) {
               return res.status(404).json({ error: 'Song not found' });
          }

          if (result.modifiedCount === 0) {
               return res.status(404).json({ error: 'Stem not found' });
          }

          res.json({ success: true, message: 'Stem deleted' });

     } catch (error: any) {
          console.error('Error deleting stem:', error);
          res.status(500).json({
               error: 'Internal server error',
               message: error.message
          });
     } finally {
          await client.close();
     }
});

export default router;
import express, { Request, Response } from 'express';
import { MongoClient, ObjectId } from 'mongodb';
import bcrypt from 'bcryptjs';

const router = express.Router();
const MONGODB_URI = process.env.MONGODB_URI || 'mongodb://localhost:27017';

async function getDb() {
     const client = new MongoClient(MONGODB_URI);
     await client.connect();
     return client.db('audioxr');
}

// Register new user
router.post('/register', async (req: Request, res: Response) => {
     try {
          const { email, password, name, phoneNumber } = req.body;

          if (!email || !password) {
               res.status(400).json({ error: 'Email and password are required' });
               return;
          }

          const db = await getDb();

          // Check if user already exists
          const existingUser = await db.collection('users').findOne({ email });
          if (existingUser) {
               res.status(409).json({ error: 'User already exists' });
               return;
          }

          // Hash password
          const hashedPassword = await bcrypt.hash(password, 10);

          // Create user
          const result = await db.collection('users').insertOne({
               email,
               password: hashedPassword,
               name: name || email.split('@')[0],
               phoneNumber: phoneNumber || null,
               provider: 'credentials',
               createdAt: new Date()
          });

          res.status(201).json({
               ok: true,
               userId: result.insertedId.toString(),
               message: 'User created successfully'
          });
     } catch (error: any) {
          console.error('Registration error:', error);
          res.status(500).json({ error: 'Failed to create user' });
     }
});

// Update phone number
router.put('/:userId/phone', async (req: Request, res: Response) => {
     try {
          const { userId } = req.params;
          const { phoneNumber } = req.body;

          if (!phoneNumber) {
               res.status(400).json({ error: 'Phone number is required' });
               return;
          }

          const db = await getDb();

          const result = await db.collection('users').updateOne(
               { _id: new ObjectId(userId) },
               { $set: { phoneNumber, phoneVerified: false } }
          );

          if (result.matchedCount === 0) {
               res.status(404).json({ error: 'User not found' });
               return;
          }

          res.json({ ok: true, message: 'Phone number updated' });
     } catch (error: any) {
          console.error('Update phone error:', error);
          res.status(500).json({ error: 'Failed to update phone number' });
     }
});

// Request password reset code via SMS
router.post('/reset-password/request', async (req: Request, res: Response) => {
     try {
          const { phoneNumber } = req.body;

          if (!phoneNumber) {
               res.status(400).json({ error: 'Phone number is required' });
               return;
          }

          const db = await getDb();

          const user = await db.collection('users').findOne({ phoneNumber });
          if (!user) {
               // Don't reveal if user exists
               res.json({ ok: true, message: 'If this phone number is registered, you will receive a reset code' });
               return;
          }

          // Generate 6-digit code
          const resetCode = Math.floor(100000 + Math.random() * 900000).toString();
          const resetExpires = new Date(Date.now() + 15 * 60 * 1000); // 15 minutes

          // Store reset code
          await db.collection('users').updateOne(
               { _id: user._id },
               {
                    $set: {
                         resetCode,
                         resetExpires
                    }
               }
          );

          // TODO: Send SMS with Twilio
          // For now, just log it (in production, send actual SMS)
          console.log(`Password reset code for ${phoneNumber}: ${resetCode}`);

          res.json({ ok: true, message: 'Reset code sent to phone' });
     } catch (error: any) {
          console.error('Password reset request error:', error);
          res.status(500).json({ error: 'Failed to request password reset' });
     }
});

// Verify reset code and set new password
router.post('/reset-password/verify', async (req: Request, res: Response) => {
     try {
          const { phoneNumber, resetCode, newPassword } = req.body;

          if (!phoneNumber || !resetCode || !newPassword) {
               res.status(400).json({ error: 'Phone number, reset code, and new password are required' });
               return;
          }

          const db = await getDb();

          const user = await db.collection('users').findOne({
               phoneNumber,
               resetCode,
               resetExpires: { $gt: new Date() }
          });

          if (!user) {
               res.status(400).json({ error: 'Invalid or expired reset code' });
               return;
          }

          // Hash new password
          const hashedPassword = await bcrypt.hash(newPassword, 10);

          // Update password and clear reset code
          await db.collection('users').updateOne(
               { _id: user._id },
               {
                    $set: { password: hashedPassword },
                    $unset: { resetCode: '', resetExpires: '' }
               }
          );

          res.json({ ok: true, message: 'Password reset successful' });
     } catch (error: any) {
          console.error('Password reset verify error:', error);
          res.status(500).json({ error: 'Failed to reset password' });
     }
});

export default router;

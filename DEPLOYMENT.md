# Audio-XR Deployment Guide

## Quick Summary
- **Frontend**: Already deployed on Vercel ✅
- **Backend**: Needs to be deployed (Railway recommended)
- **Database**: MongoDB Atlas already set up ✅

## Step 1: Deploy Backend to Railway

### 1.1 Create Railway Account
1. Go to [railway.app](https://railway.app)
2. Sign up with GitHub

### 1.2 Create New Project
1. Click "New Project"
2. Choose "Deploy from GitHub repo"
3. Select your `audio-xr` repository
4. Railway will auto-detect it's a Node.js project

### 1.3 Configure Build Settings
1. In Railway dashboard, go to your project
2. Click "Settings"
3. Set **Root Directory**: `server`
4. Set **Build Command**: `npm run build`
5. Set **Start Command**: `npm start`

### 1.4 Add Environment Variables
In Railway dashboard, go to "Variables" and add:

```
MONGODB_URI=mongodb+srv://<user>:<password>@<cluster>.mongodb.net/audioxr?retryWrites=true&w=majority
PORT=3001
NODE_ENV=production
```

### 1.5 Get Your Railway URL
After deployment, Railway will give you a URL like:
`https://audio-xr-production.up.railway.app`

Copy this URL!

## Step 2: Update Vercel Environment Variables

1. Go to [vercel.com](https://vercel.com)
2. Select your `audio-xr` project
3. Go to "Settings" → "Environment Variables"
4. Add a new variable:
   - **Name**: `VITE_API_URL`
   - **Value**: `https://your-railway-url.up.railway.app` (paste your Railway URL)
   - **Environments**: Production, Preview, Development

5. **Redeploy** your Vercel site to pick up the new environment variable

## Step 3: Update Client Code (Required)

You need to update all API calls in the client to use the `API_URL` constant instead of hardcoded localhost URLs.

### Files to update:
- `client/src/lib/components/MapEditor.svelte`
- `client/src/routes/songs/+page.svelte`
- `client/src/routes/songs/[id]/edit/+page.svelte`
- `client/src/lib/components/UploadSongForm.svelte`

### Example change:
```typescript
// Before:
fetch('http://localhost:3001/api/songs')

// After:
import { API_URL } from '$lib/api';
fetch(`${API_URL}/api/songs`)
```

## Step 4: Test Everything

1. Visit your Vercel site: `https://audio-xr.vercel.app`
2. Test uploading a song
3. Test spatial audio playback
4. Check browser console for any CORS errors

## Alternative Hosting Options

If you don't want to use Railway:

### Option 1: Render.com
- Free tier available
- Similar to Railway
- Root Directory: `server`
- Build Command: `npm install && npm run build`
- Start Command: `npm start`

### Option 2: Fly.io
- Good performance
- Requires a `fly.toml` config file
- Free tier: 3 shared VMs

### Option 3: Vercel Serverless (Requires Refactoring)
- Keep everything on Vercel
- Need to convert Express app to serverless functions
- More complex but fewer services to manage

## Troubleshooting

### CORS Errors
- Make sure Railway URL is in the allowed origins (already configured in `server/src/index.ts`)
- Check browser console for exact error

### Database Connection Issues
- Test the connection: `https://your-railway-url.up.railway.app/api/db-test`
- Verify MongoDB URI in Railway environment variables

### File Upload Issues
- Railway has a 100MB request limit
- For larger files, consider using AWS S3 or Cloudflare R2

## Cost Estimate

- MongoDB Atlas: **FREE** (512MB storage)
- Railway: **$5/month** credit (should be enough for low traffic)
- Vercel: **FREE** (bandwidth limits apply)

**Total: $0/month** (until you exceed Railway's $5 credit)

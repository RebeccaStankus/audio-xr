<!-- client/src/routes/upload/+page.svelte -->

<script lang="ts">
   import "./upload.css";
   import UploadSongForm from "$lib/components/UploadSongForm.svelte";
   import type { PageData } from './$types';

   export let data: PageData;

   $: session = data.session;

   let showForm = false;

   function handleStartClick() {
      if (session) {
         showForm = true;
      } else {
         window.location.href = '/auth/signin?callbackUrl=/upload';
      }
   }
</script>

<svelte:head>
   <title>Upload - Audio-XR</title>
</svelte:head>

<div class="upload-page">
   <section class="hero">
      <h1>Create Your Spatial Mix</h1>
      <p class="tagline">Transform your stems into an immersive 3D audio experience</p>
   </section>

   <section class="how-it-works">
      <h2>How it works</h2>

      <div class="steps">
         <div class="step">
            <div class="step-icon">📝</div>
            <h3>1. Enter Song Info</h3>
            <p>Start by adding your song title, artist, and basic metadata</p>
         </div>

         <div class="step">
            <div class="step-icon">🎵</div>
            <h3>2. Drop Your Stems</h3>
            <p>Drag & drop individual instrument/vocal tracks onto the spatial map</p>
         </div>

         <div class="step">
            <div class="step-icon">🎚️</div>
            <h3>3. Position in 3D Space</h3>
            <p>Place each stem around the listener - adjust distance and height</p>
         </div>

         <div class="step">
            <div class="step-icon">▶️</div>
            <h3>4. Play & Adjust</h3>
            <p>Move stems in real-time while the song plays - hear your changes instantly!</p>
         </div>
      </div>
   </section>

   <section class="cta-section">
      <button class="start-button" on:click={handleStartClick}>
         {session ? 'Start New Mix' : 'Sign in to Upload'}
      </button>
      <p class="cta-hint">Free • {session ? 'Auto-saved to your account' : 'Sign in to create • Auto-saved to your account'}</p>
   </section>

   <section class="features">
      <div class="feature">
         <h3>🎧 True 3D Audio</h3>
         <p>Not stereo widening - actual spatial positioning with azimuth, elevation, and distance</p>
      </div>

      <div class="feature">
         <h3>🎮 Real-Time Control</h3>
         <p>Drag stems while audio plays and hear position changes instantly</p>
      </div>

      <div class="feature">
         <h3>♿ Accessibility First</h3>
         <p>Create comfortable listening experiences with adjustable intensity and positioning</p>
      </div>

      <div class="feature">
         <h3>💾 Auto-Save</h3>
         <p>Your spatial mixes are automatically saved - come back anytime to edit</p>
      </div>
   </section>

   <section class="tips">
      <h3>💡 Tips for Great Results</h3>
      <ul>
         <li><strong>Wear headphones to listen</strong> - spatial audio is binaural and requires stereo headphones (earbuds, over-ear, IEMs all work)</li>
         <li>Use separate files for each instrument (vocals, drums, bass, guitars, etc.)</li>
         <li><strong>Upload mono stems</strong> - stereo files will play back in stereo rather than true spatial audio</li>
         <li>Supported formats: WAV, FLAC, MP3, M4A — WAV or FLAC recommended for best quality</li>
         <li>Start with vocals front-center, then arrange instruments around</li>
         <li>Experiment with height - overhead elements add depth and space</li>
         <li>Try moving instruments during playback for real-time feedback</li>
      </ul>
   </section>
</div>

<UploadSongForm open={showForm} onClose={() => (showForm = false)} session={session} />

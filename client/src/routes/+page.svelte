<!-- client/src/routes/+page.svelte -->

<script lang="ts">
   import "./home.css";
</script>

<svelte:head>
   <title>What is Audio XR? - Spatial Audio Explained</title>
</svelte:head>

<div class="home-page">
   <section class="hero">
      <h1>What is Audio-XR?</h1>
      <p class="tagline">True spatial audio. Not stereo tricks.</p>
   </section>

   <section class="content-section">
      <h2>The Spatial Audio Lie</h2>
      <p>
         You've probably heard "spatial audio" on Spotify, Apple Music, or YouTube. Here's the uncomfortable truth:
         <strong>you're not actually hearing spatial audio.</strong>
      </p>

      <p>
         What you're hearing is <strong>stereo</strong>—just two channels (left and right)—with some clever processing that makes it <em>feel</em> wider. It's like looking at a 3D movie on a 2D screen with red-blue glasses. It's an illusion, not true three-dimensional sound.
      </p>

      <div class="callout callout-warning">
         <h3>⚠️ Why Most "Spatial Audio" Isn't Spatial</h3>
         <ul>
            <li><strong>Streaming limitations:</strong> Spotify, YouTube, and most platforms deliver stereo files (2 channels max)</li>
            <li><strong>Codec restrictions:</strong> Dolby Atmos and Sony 360RA require proprietary hardware and locked ecosystems</li>
            <li><strong>Headphone dependence:</strong> "Spatial audio" features often just apply head-tracking to stereo files</li>
            <li><strong>Fixed mixes:</strong> Even true Atmos tracks are pre-rendered—you can't change where instruments are positioned</li>
         </ul>
      </div>
   </section>

   <section class="content-section">
      <h2>What True Spatial Audio Actually Means</h2>
      <p>
         Real spatial audio means sound sources have actual <strong>positions in 3D space</strong> around you:
      </p>

      <div class="spatial-coords">
         <div class="coord-item">
            <div class="coord-icon">↔️</div>
            <h4>Azimuth (Left/Right)</h4>
            <p>0° = front, 90° = left, 180° = back, 270° = right</p>
         </div>
         <div class="coord-item">
            <div class="coord-icon">↕️</div>
            <h4>Elevation (Up/Down)</h4>
            <p>+90° = directly overhead, 0° = ear level, -90° = below</p>
         </div>
         <div class="coord-item">
            <div class="coord-icon">📏</div>
            <h4>Distance (Near/Far)</h4>
            <p>Measured in meters from your listening position</p>
         </div>
      </div>

      <p>
         Your brain uses timing differences, volume differences, and frequency filtering to locate sounds in 3D space. This is called <strong>binaural audio</strong> or <strong>HRTF (Head-Related Transfer Function)</strong>. With proper spatial audio, drums can be behind you, vocals in front,
         guitars to your left—and your brain perceives them as truly positioned in space, not just "panned left or right."
      </p>
   </section>

   <section class="content-section">
      <h2>Can Your Headphones Play Spatial Audio?</h2>
      <p>
         Good news: <strong>any stereo headphones can play true spatial audio.</strong> You don't need special hardware.
      </p>

      <div class="callout callout-success">
         <h3>✅ What Works</h3>
         <ul>
            <li><strong>Any stereo headphones:</strong> Over-ear, on-ear, earbuds, IEMs—if it has left/right channels, it works</li>
            <li><strong>Regular wired/wireless:</strong> AirPods, Sony, Sennheiser, cheap earbuds—all work the same</li>
            <li><strong>The magic is in the math:</strong> Spatial audio is rendered using binaural processing (HRTF), not special drivers</li>
         </ul>
      </div>

      <div class="callout callout-error">
         <h3>❌ What Doesn't Work</h3>
         <ul>
            <li><strong>Speakers (usually):</strong> Room acoustics interfere; spatial audio is designed for headphones</li>
            <li><strong>Mono headphones:</strong> You need left and right channels for binaural positioning</li>
            <li><strong>Built-in laptop speakers:</strong> Same issue—needs isolated left/right channels to your ears</li>
         </ul>
      </div>

      <p class="tech-note">
         <strong>Technical note:</strong> Some high-end systems can do spatial audio with speakers using beamforming (like Dolby Atmos home theaters), but that requires precise speaker placement, room calibration, and hardware most people don't have. Headphones give you perfect spatial audio anywhere.
      </p>
   </section>

   <section class="content-section">
      <h2>What Makes Audio-XR Different</h2>

      <div class="features-grid">
         <div class="feature-card">
            <div class="feature-icon">🎵</div>
            <h3>True 3D Positioning</h3>
            <p>Every stem (vocal, drum, guitar) has real spherical coordinates. Not stereo panning—actual spatial placement.</p>
         </div>

         <div class="feature-card">
            <div class="feature-icon">🎮</div>
            <h3>Real-Time Editing</h3>
            <p>Move instruments while the song plays. Drag vocals from front to back, lift guitars overhead—hear changes instantly.</p>
         </div>

         <div class="feature-card">
            <div class="feature-icon">🌐</div>
            <h3>Open & Free</h3>
            <p>No proprietary codecs, no locked ecosystems. Uses Web Audio API—works in any modern browser with any headphones.</p>
         </div>

         <div class="feature-card">
            <div class="feature-icon">♿</div>
            <h3>Accessibility First</h3>
            <p>Create comfortable listening experiences. Adjust intensity, control sensory input—concerts at home, your way.</p>
         </div>

         <div class="feature-card">
            <div class="feature-icon">🎸</div>
            <h3>For Musicians & Fans</h3>
            <p>Artists can release spatial versions of their songs. Fans can explore and remix spatial mixes.</p>
         </div>

         <div class="feature-card">
            <div class="feature-icon">🔬</div>
            <h3>Built on Web Standards</h3>
            <p>Uses PannerNode (Web Audio API) with HRTF spatialisation. No plugins, no apps—just open web tech.</p>
         </div>
      </div>
   </section>

   <section class="content-section cta-section">
      <h2>Experience It Yourself</h2>
      <p>
         The only way to understand spatial audio is to <em>hear</em> it. Put on any stereo headphones and explore our spatial mixes—you'll instantly hear the difference between true 3D positioning and stereo tricks.
      </p>

      <div class="cta-buttons">
         <a href="/songs" class="btn btn-primary">Listen to Spatial Mixes</a>
         <a href="/upload" class="btn btn-secondary">Create Your Own</a>
      </div>
   </section>

   <section class="content-section faq-section">
      <h2>Common Questions</h2>

      <details class="faq-item">
         <summary>Do I need expensive headphones?</summary>
         <p>No! Any stereo headphones work—$20 earbuds or $500 studio monitors. The spatial effect comes from binaural processing (math), not special drivers. Better headphones will sound clearer, but the 3D positioning works the same.</p>
      </details>

      <details class="faq-item">
         <summary>Why can't Spotify do this?</summary>
         <p>
            Spotify streams stereo files (2 channels). True spatial audio needs each instrument as a separate stem positioned individually in 3D space. That requires either multi-channel formats (like stems) or real-time processing—neither of which Spotify's infrastructure supports for regular
            streaming.
         </p>
      </details>

      <details class="faq-item">
         <summary>What about Dolby Atmos Music?</summary>
         <p>
            Dolby Atmos Music <em>is</em> spatial audio, but it's a closed, proprietary system. You need Atmos-compatible hardware, the mix is fixed (you can't reposition instruments), and it's locked to specific ecosystems (Apple Music, Tidal). Audio-XR is open, editable, and works everywhere.
         </p>
      </details>

      <details class="faq-item">
         <summary>Can I use this with speakers?</summary>
         <p>
            Spatial audio is designed for headphones because it needs isolated left/right channels directly at your ears. With speakers, room acoustics and crosstalk interfere. Some advanced systems (like Atmos home theaters) can do spatial audio with speakers, but that requires precise calibration
            and 7+ speakers. Headphones are simpler and work perfectly.
         </p>
      </details>

      <details class="faq-item">
         <summary>Is this VR audio?</summary>
         <p>Audio-XR uses the same spatial audio technology as VR, but you don't need a headset. It's "XR" (extended reality) because it creates immersive 3D audio experiences—just without the visual component.</p>
      </details>
   </section>
</div>

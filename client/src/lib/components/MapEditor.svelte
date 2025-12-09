<script lang="ts">
   import "./map-editor.css";
   import { onMount, onDestroy } from "svelte";
   import { Application, Graphics, Text, Container, Sprite, Texture, Assets } from "pixi.js";
   export let songId: string;
   export let onStemCountChange: (count: number) => void = () => {};

   // Ensure only one PixiJS app exists
   let pixiAppInstance: Application | null = null;

   let canvasContainer: HTMLDivElement;
   let app: Application;
   let isDraggingOver = false;
   let selectedStem: any = null;
   let hoveredStem: any = null;
   let coordinateMode: "cartesian" | "spherical" = "cartesian";
   let mapScale = 0.6;
   let isResizing = false;
   let allStems: Array<any> = [];
   let clickedOnStem = false;

   // Audio playback
   let isPlaying = false;
   let isPaused = false;
   let isRestarting = false;
   let isBuffering = false;
   let isLooping = false;
   let audioContext: AudioContext | null = null;
   let audioSources: Map<string, AudioBufferSourceNode> = new Map();
   let audioPanners: Map<string, PannerNode> = new Map();
   let audioGains: Map<string, GainNode> = new Map();
   let audioBaseGains: Map<string, number> = new Map(); // Store original gain values
   let audioBuffers: Map<string, AudioBuffer> = new Map();
   let audioAnalysers: Map<string, AnalyserNode> = new Map();
   let audioFilters: Map<string, { highpass: BiquadFilterNode; lowpass: BiquadFilterNode; presence: BiquadFilterNode }> = new Map();
   let playbackStartTime = 0;
   let pausedAtTime = 0;
   let currentTime = 0;
   let duration = 0;
   let animationFrameId: number | null = null;

   const BASE_MAP_SIZE = 1000;
   $: MAP_SIZE = Math.round(BASE_MAP_SIZE * mapScale);
   $: CENTER = MAP_SIZE / 2;

   function pixelsToMeters(x: number, y: number) {
      const dx = (x - CENTER) / (100 * mapScale);
      const dy = (y - CENTER) / (100 * mapScale);
      return { x: dx, y: dy };
   }

   function metersToPixels(mx: number, my: number) {
      return {
         x: CENTER + mx * 100 * mapScale,
         y: CENTER + my * 100 * mapScale,
      };
   }

   function cartesianToSpherical(mx: number, my: number, mz: number = 0) {
      const r = Math.sqrt(mx * mx + my * my + mz * mz);
      let az = (Math.atan2(mx, -my) * 180) / Math.PI;
      if (az < 0) az += 360;
      const el = (Math.atan2(mz, Math.sqrt(mx * mx + my * my)) * 180) / Math.PI;
      return { az, el, r };
   }

   function sphericalToCartesian(az: number, el: number, r: number) {
      const azRad = (az * Math.PI) / 180;
      const elRad = (el * Math.PI) / 180;
      const rHorizontal = r * Math.cos(elRad);
      const mx = rHorizontal * Math.sin(azRad);
      const my = -rHorizontal * Math.cos(azRad);
      const mz = r * Math.sin(elRad);
      return { mx, my, mz };
   }

   function updateStemPosition() {
      if (!selectedStem?.container) return;
      const { x, y } = metersToPixels(selectedStem.mx, selectedStem.my);
      selectedStem.container.x = x;
      selectedStem.container.y = y;

      // Update in allStems array
      const stemInArray = allStems.find((s) => s.stemId === selectedStem.stemId);
      if (stemInArray) {
         stemInArray.mx = selectedStem.mx;
         stemInArray.my = selectedStem.my;
         stemInArray.mz = selectedStem.mz;
      }

      selectedStem = { ...selectedStem };

      if (isPlaying && selectedStem.stemId) {
         updateAudioPosition(selectedStem.stemId, selectedStem.mx, selectedStem.my, selectedStem.mz);
      }
   }

   function updateFromSpherical() {
      if (!selectedStem) return;
      const { mx, my, mz } = sphericalToCartesian(selectedStem.az, selectedStem.el, selectedStem.r);
      selectedStem.mx = mx;
      selectedStem.my = my;
      selectedStem.mz = mz;
      updateStemPosition();
      saveStemPosition();
   }

   function updateFromCartesian() {
      if (!selectedStem) return;
      const { az, el, r } = cartesianToSpherical(selectedStem.mx, selectedStem.my, selectedStem.mz);
      selectedStem.az = az;
      selectedStem.el = el;
      selectedStem.r = r;
      updateStemPosition();
      saveStemPosition();
   }

   async function saveStemPosition() {
      if (!selectedStem?.stemId) return;

      try {
         const res = await fetch(`http://localhost:3001/api/songs/${songId}/stems/${selectedStem.stemId}`, {
            method: "PATCH",
            headers: { "Content-Type": "application/json" },
            body: JSON.stringify({
               mx: selectedStem.mx,
               my: selectedStem.my,
               mz: selectedStem.mz,
               az: selectedStem.az,
               el: selectedStem.el,
               r: selectedStem.r,
            }),
         });

         if (!res.ok) throw new Error("Save failed");
      } catch (error) {
         console.error("Error saving position:", error);
      }
   }

   async function deleteStem(stemId: string) {
      if (!confirm("Delete this stem?")) return;

      try {
         const res = await fetch(`http://localhost:3001/api/songs/${songId}/stems/${stemId}`, {
            method: "DELETE",
         });

         if (!res.ok) throw new Error("Delete failed");

         // Remove from allStems
         allStems = allStems.filter((s) => s.stemId !== stemId);
         onStemCountChange(allStems.length);

         // Remove from stage
         const stem = allStems.find((s) => s.stemId === stemId);
         if (stem?.container) {
            app.stage.removeChild(stem.container);
         }

         // Close panel if this stem was selected
         if (selectedStem?.stemId === stemId) {
            selectedStem = null;
         }

         // Stop audio if playing
         if (isPlaying) {
            const source = audioSources.get(stemId);
            if (source) source.stop();
            audioSources.delete(stemId);
            audioPanners.delete(stemId);
            audioGains.delete(stemId);
            audioAnalysers.delete(stemId);
         }
      } catch (error) {
         console.error("Error deleting stem:", error);
         alert("Failed to delete stem");
      }
   }

   async function redrawMap() {
      app.stage.removeChildren();
      drawGrid();
      await drawListener();

      allStems.forEach((stem) => {
         const { x, y } = metersToPixels(stem.mx, stem.my);
         const container = addStemSprite(stem.name, x, y, stem.stemId, false);
         stem.container = container;
         stem.x = x;
         stem.y = y;
      });
   }

   async function handleResize(e: PointerEvent) {
      if (!isResizing) return;
      const rect = canvasContainer.parentElement!.getBoundingClientRect();
      const newWidth = e.clientX - rect.left;
      const newScale = Math.max(0.3, Math.min(1.5, newWidth / BASE_MAP_SIZE));
      mapScale = newScale;
      app.renderer.resize(MAP_SIZE, MAP_SIZE);
      await redrawMap();
   }

   async function loadExistingStems() {
      try {
         const res = await fetch(`http://localhost:3001/api/songs/${songId}`);
         if (!res.ok) throw new Error(`Failed to load song: ${res.status}`);

         const song = await res.json();

         if (song.stems && song.stems.length > 0) {
            onStemCountChange(song.stems.length);

            allStems = song.stems.map((stem: any) => {
               let mx = stem.mx ?? 0;
               let my = stem.my ?? 0;
               let mz = stem.mz ?? 0;

               if (stem.mx === undefined && stem.az !== undefined) {
                  const cart = sphericalToCartesian(stem.az, stem.el || 0, stem.r || 1);
                  mx = cart.mx;
                  my = cart.my;
                  mz = cart.mz;
               }

               const { x, y } = metersToPixels(mx, my);
               const spher = cartesianToSpherical(mx, my, mz);

               return {
                  name: stem.name,
                  x,
                  y,
                  stemId: stem.id,
                  fileId: stem.fileId,
                  mx,
                  my,
                  mz,
                  az: spher.az,
                  el: spher.el,
                  r: spher.r,
               };
            });

            allStems.forEach((stem) => {
               const container = addStemSprite(stem.name, stem.x, stem.y, stem.stemId, false);
               stem.container = container;
            });
         }
      } catch (error) {
         console.error("Error loading stems:", error);
      }
   }

   onMount(async () => {
      console.log("🎨 MapEditor mounting");

      // Destroy any existing instance first
      if (pixiAppInstance) {
         console.log("⚠️ Destroying existing PixiJS app");
         pixiAppInstance.destroy(true, { children: true, texture: true, textureSource: true });
         pixiAppInstance = null;
      }

      console.log("✨ Creating new PixiJS app");
      app = new Application();
      pixiAppInstance = app;

      await app.init({
         width: MAP_SIZE,
         height: MAP_SIZE,
         backgroundColor: 0x000000,
         antialias: true,
         preference: "webgl", // Force WebGL (not WebGPU)
         powerPreference: "low-power", // Don't request high-performance GPU
      });
      console.log("✅ PixiJS app initialized");

      canvasContainer.appendChild(app.canvas);
      drawGrid();
      await drawListener();
      setupDragAndDrop();
      await loadExistingStems();

      document.addEventListener("pointermove", handleResize);
      document.addEventListener("pointerup", () => (isResizing = false));
   });

   onDestroy(() => {
      stopPlayback();
      if (animationFrameId) cancelAnimationFrame(animationFrameId);
      document.removeEventListener("pointermove", handleResize);

      if (app) {
         app.destroy(true, { children: true, texture: true, textureSource: true });
         pixiAppInstance = null;
      }
   });

   function setupDragAndDrop() {
      const canvas = app.canvas as HTMLCanvasElement;

      canvas.addEventListener("dragover", (e) => {
         e.preventDefault();
         isDraggingOver = true;
      });

      canvas.addEventListener("dragleave", (e) => {
         if (e.target === canvas) {
            isDraggingOver = false;
         }
      });

      canvas.addEventListener("drop", async (e) => {
         e.preventDefault();
         isDraggingOver = false;

         const files = Array.from(e.dataTransfer?.files || []);
         const audioFiles = files.filter((f) => f.type.startsWith("audio/") || f.name.match(/\.(mp3|wav|flac|ogg|m4a)$/i));

         if (audioFiles.length === 0) {
            alert("Please drop audio files only");
            return;
         }

         const rect = canvas.getBoundingClientRect();
         const x = e.clientX - rect.left;
         const y = e.clientY - rect.top;

         for (const file of audioFiles) {
            await uploadStem(file, x, y);
         }
      });

      canvas.addEventListener("click", () => {
         if (!clickedOnStem) {
            selectedStem = null;
         }
         clickedOnStem = false;
      });

      canvas.addEventListener("contextmenu", (e) => {
         e.preventDefault();
      });
   }

   async function uploadStem(file: File, x: number, y: number) {
      const meters = pixelsToMeters(x, y);
      const cleanName = file.name.replace(/\.(mp3|wav|flac|ogg|m4a)$/i, "");

      const formData = new FormData();
      formData.append("audio", file);
      formData.append("name", cleanName);
      formData.append("mx", meters.x.toString());
      formData.append("my", meters.y.toString());
      formData.append("mz", "0");
      formData.append("gain", "0");

      try {
         const res = await fetch(`http://localhost:3001/api/songs/${songId}/stems`, {
            method: "POST",
            body: formData,
         });

         if (!res.ok) throw new Error("Upload failed");

         const newStem = await res.json();
         const container = addStemSprite(cleanName, x, y, newStem.id, true);
         const spher = cartesianToSpherical(meters.x, meters.y, 0);

         const stemData = {
            name: cleanName,
            x,
            y,
            stemId: newStem.id,
            fileId: newStem.fileId,
            mx: meters.x,
            my: meters.y,
            mz: 0,
            az: spher.az,
            el: spher.el,
            r: spher.r,
            container,
         };

         allStems.push(stemData);
         allStems = allStems; // Trigger reactivity
         onStemCountChange(allStems.length);

         if (isPlaying && audioContext) {
            await loadAndPlayStemAtTime(stemData, currentTime);
         }
      } catch (error) {
         console.error("Error uploading stem:", error);
      }
   }

   function addStemSprite(name: string, x: number, y: number, stemId?: string, incrementCount: boolean = true): Container {
      const stemContainer = new Container();
      const cleanName = name.replace(/\.(mp3|wav|flac|ogg|m4a)$/i, "");

      const glow = new Graphics();
      glow.circle(0, 0, 25 * mapScale);
      glow.fill({ color: 0x8de1ec, alpha: 0 });
      stemContainer.addChild(glow);
      (stemContainer as any).glowCircle = glow;

      const circle = new Graphics();
      circle.circle(0, 0, 20 * mapScale);
      circle.fill({ color: 0x667eea, alpha: 0.8 });
      circle.stroke({ width: 2, color: 0x8de1ec });
      stemContainer.addChild(circle);

      const label = new Text({
         text: cleanName,
         style: { fontSize: 10 * mapScale, fill: 0xffffff, align: "center" },
      });
      label.anchor.set(0.5, 0);
      label.y = 25 * mapScale;
      stemContainer.addChild(label);

      stemContainer.x = x;
      stemContainer.y = y;
      stemContainer.eventMode = "static";
      stemContainer.cursor = "pointer";

      let isDragging = false;
      let dragStartX = 0;
      let dragStartY = 0;

      stemContainer.on("pointerover", () => {
         if (!isDragging) {
            const meters = pixelsToMeters(stemContainer.x, stemContainer.y);
            const spherical = cartesianToSpherical(meters.x, meters.y, 0);
            hoveredStem = {
               name: cleanName,
               stemId: stemId,
               x: stemContainer.x,
               y: stemContainer.y,
               mx: meters.x,
               my: meters.y,
               az: spherical.az,
               r: spherical.r,
            };
         }
      });

      stemContainer.on("pointerout", () => {
         hoveredStem = null;
      });

      stemContainer.on("pointerdown", (event) => {
         isDragging = true;
         dragStartX = stemContainer.x;
         dragStartY = stemContainer.y;
         stemContainer.alpha = 0.7;
         hoveredStem = null;
      });

      stemContainer.on("pointerup", async (event) => {
         event.stopPropagation();
         const wasDragged = Math.abs(stemContainer.x - dragStartX) > 5 || Math.abs(stemContainer.y - dragStartY) > 5;

         isDragging = false;
         stemContainer.alpha = 1;

         if (!wasDragged) {
            clickedOnStem = true;
            const meters = pixelsToMeters(stemContainer.x, stemContainer.y);
            const spher = cartesianToSpherical(meters.x, meters.y, 0);
            selectStem(cleanName, stemContainer, stemContainer.x, stemContainer.y, stemId, meters.x, meters.y, 0, spher.az, spher.el, spher.r);
         } else {
            // Stem was dragged - save new position
            const meters = pixelsToMeters(stemContainer.x, stemContainer.y);
            const spher = cartesianToSpherical(meters.x, meters.y, 0);

            // Update in allStems
            const stem = allStems.find((s) => s.stemId === stemId);
            if (stem) {
               stem.mx = meters.x;
               stem.my = meters.y;
               stem.x = stemContainer.x;
               stem.y = stemContainer.y;
               stem.az = spher.az;
               stem.el = spher.el;
               stem.r = spher.r;
            }

            // Update selected stem if it's the one being dragged
            if (selectedStem?.stemId === stemId) {
               selectedStem.mx = meters.x;
               selectedStem.my = meters.y;
               selectedStem.az = spher.az;
               selectedStem.el = spher.el;
               selectedStem.r = spher.r;
               selectedStem = { ...selectedStem };
            }

            // Save to server
            if (stemId) {
               try {
                  await fetch(`http://localhost:3001/api/songs/${songId}/stems/${stemId}`, {
                     method: "PATCH",
                     headers: { "Content-Type": "application/json" },
                     body: JSON.stringify({
                        mx: meters.x,
                        my: meters.y,
                        mz: 0,
                        az: spher.az,
                        el: spher.el,
                        r: spher.r,
                     }),
                  });
               } catch (error) {
                  console.error("Error saving drag position:", error);
               }
            }

            // Update audio position if playing
            if (isPlaying && stemId) {
               updateAudioPosition(stemId, meters.x, meters.y, 0);
            }
         }
      });

      stemContainer.on("globalpointermove", (event) => {
         if (isDragging && stemContainer.parent) {
            const pos = event.data.getLocalPosition(stemContainer.parent);
            stemContainer.x = pos.x;
            stemContainer.y = pos.y;

            // Update audio position in real-time while dragging
            if (isPlaying && stemId) {
               const meters = pixelsToMeters(pos.x, pos.y);
               const stemInArray = allStems.find((s) => s.stemId === stemId);
               const mz = stemInArray?.mz || 0;
               updateAudioPosition(stemId, meters.x, meters.y, mz);
            }
         }
      });

      app.stage.addChild(stemContainer);
      return stemContainer;
   }

   function selectStem(name: string, container: any, x: number, y: number, stemId?: string, mx?: number, my?: number, mz?: number, az?: number, el?: number, r?: number) {
      const meters = mx !== undefined ? { x: mx, y: my! } : pixelsToMeters(x, y);
      const spherical = az !== undefined ? { az, el: el!, r: r! } : cartesianToSpherical(meters.x, meters.y, mz || 0);

      selectedStem = {
         name,
         container,
         stemId,
         mx: meters.x,
         my: meters.y,
         mz: mz || 0,
         az: spherical.az,
         el: spherical.el,
         r: spherical.r,
      };
      console.log("Selected stem:", selectedStem);
   }

   function drawListener() {
      const listenerGroup = new Container();

      // Forward direction arrow (green)
      const arrow = new Graphics();
      arrow.moveTo(0, -30);
      arrow.lineTo(-5, -20);
      arrow.lineTo(0, -35);
      arrow.lineTo(5, -20);
      arrow.lineTo(0, -30);
      arrow.fill({ color: 0x00ff00 });
      arrow.moveTo(0, -30);
      arrow.lineTo(0, -20);
      arrow.stroke({ width: 3, color: 0x00ff00 });
      listenerGroup.addChild(arrow);

      // Head (blue circle)
      const head = new Graphics();
      head.circle(0, 0, 20);
      head.fill({ color: 0x667eea });
      head.stroke({ width: 2, color: 0x8de1ec });
      listenerGroup.addChild(head);

      // Headband (orange arc)
      const headband = new Graphics();
      headband.arc(0, 0, 22, Math.PI, 0, false);
      headband.stroke({ width: 6, color: 0x8de1ec, cap: "round" });
      listenerGroup.addChild(headband);

      // Left ear cup (orange)
      const leftEar = new Graphics();
      leftEar.ellipse(-22, 0, 8, 12);
      leftEar.fill({ color: 0x8de1ec });
      listenerGroup.addChild(leftEar);

      // Right ear cup (orange)
      const rightEar = new Graphics();
      rightEar.ellipse(22, 0, 8, 12);
      rightEar.fill({ color: 0x8de1ec });
      listenerGroup.addChild(rightEar);

      // Position at center
      listenerGroup.x = CENTER;
      listenerGroup.y = CENTER;
      listenerGroup.scale.set(mapScale);

      app.stage.addChildAt(listenerGroup, 1);
   }

   function drawGrid() {
      const grid = new Graphics();
      for (let i = 0; i <= BASE_MAP_SIZE; i += 100) {
         const pos = i * mapScale;
         grid.moveTo(pos, 0);
         grid.lineTo(pos, MAP_SIZE);
         grid.moveTo(0, pos);
         grid.lineTo(MAP_SIZE, pos);
      }
      grid.stroke({ width: 1, color: 0x667eea, alpha: 0.3 });
      app.stage.addChildAt(grid, 0);

      [1, 2, 3, 4, 5].forEach((dist) => {
         const px = dist * 100 * mapScale;
         const label = new Text({
            text: `${dist}m`,
            style: { fontSize: 10 * mapScale, fill: 0x8de1ec },
         });
         label.x = CENTER + px + 5 * mapScale;
         label.y = CENTER - 15 * mapScale;
         app.stage.addChild(label);
      });
   }

   function applyPsychoacousticFilters(
      stemId: string,
      mx: number,
      my: number,
      mz: number,
      highpassFilter: BiquadFilterNode,
      lowpassFilter: BiquadFilterNode,
      presenceFilter: BiquadFilterNode,
      gainNode: GainNode
   ) {
      // Calculate distance from listener
      const distance = Math.sqrt(mx * mx + my * my + mz * mz);
      const audioZ = -my; // In audio coords, +Z is front, -Z is back

      // Front/Back psychoacoustic cues:
      // Front (negative Z in audio): Brighter, more presence, slightly louder
      // Back (positive Z in audio): Duller, less highs, quieter

      // Normalize Z to -1 (front) to +1 (back)
      const normalizedZ = Math.max(-1, Math.min(1, audioZ / 5));

      // Lowpass frequency: Lower for back, higher for front
      // Back = 6000Hz, Center = 12000Hz, Front = 20000Hz (no cut)
      lowpassFilter.frequency.value = 6000 + (1 - normalizedZ) * 7000;

      // Presence boost: More for front, less for back
      // Front = +3dB presence boost, Back = -3dB presence cut
      presenceFilter.gain.value = -normalizedZ * 3;

      // Elevation psychoacoustic cues:
      // Overhead (positive Y): Boost presence frequencies
      // Below (negative Y): Cut mids slightly
      const elevationBoost = Math.max(-2, Math.min(2, mz / 2)); // mz is elevation
      presenceFilter.gain.value += elevationBoost;

      // Distance-based gain adjustment (more aggressive than HRTF alone)
      // Close sounds are louder, far sounds are quieter
      const distanceGain = Math.max(0.3, Math.min(1.5, 2 / (distance + 1)));
      const baseGain = gainNode.gain.value;
      gainNode.gain.value = baseGain * distanceGain;

      console.log(`🎨 Psychoacoustic filters for stem ${stemId}:`, {
         position: { mx, my, mz, audioZ },
         normalizedZ,
         lowpass: lowpassFilter.frequency.value.toFixed(0) + "Hz",
         presence: presenceFilter.gain.value.toFixed(1) + "dB",
         distance,
         distanceGain: distanceGain.toFixed(2),
      });
   }

   async function togglePlayback() {
      if (isPlaying && !isPaused) {
         pausePlayback();
      } else if (isPaused) {
         resumePlayback();
      } else {
         await startPlayback();
      }
   }

   async function startPlayback() {
      if (allStems.length === 0) {
         alert("No stems to play!");
         return;
      }

      isBuffering = true;

      try {
         audioContext = new AudioContext();

         // Resume the audio context if it's suspended (required by browser autoplay policy)
         if (audioContext.state === "suspended") {
            await audioContext.resume();
         }

         console.log(`🔊 AudioContext created:`, {
            sampleRate: audioContext.sampleRate,
            state: audioContext.state,
            destination: {
               maxChannelCount: audioContext.destination.maxChannelCount,
               channelCount: audioContext.destination.channelCount,
               channelCountMode: audioContext.destination.channelCountMode,
               channelInterpretation: audioContext.destination.channelInterpretation,
            },
         });
         isPlaying = true;
         isPaused = false;

         const res = await fetch(`http://localhost:3001/api/songs/${songId}`);
         const song = await res.json();

         // CRITICAL FIX: Load all audio buffers in parallel FIRST
         console.log(`⏳ Loading ${allStems.length} stems in parallel...`);
         await Promise.all(allStems.map(async (stemData) => {
            const stem = song.stems.find((s: any) => s.id === stemData.stemId);
            if (stem && !audioBuffers.has(stem.id)) {
               const response = await fetch(`http://localhost:3001/api/stems/${stem.fileId}`);
               const arrayBuffer = await response.arrayBuffer();
               const audioBuffer = await audioContext!.decodeAudioData(arrayBuffer);
               audioBuffers.set(stem.id, audioBuffer);
               if (duration === 0 || audioBuffer.duration > duration) {
                  duration = audioBuffer.duration;
               }
               console.log(`✅ Loaded: ${stem.name} (${audioBuffer.duration.toFixed(2)}s)`);
            }
         }));

         // Set playback start time AFTER all buffers are loaded
         playbackStartTime = audioContext.currentTime;

         // Schedule all stems to start at exactly the same time (50ms from now)
         const syncStartTime = audioContext.currentTime + 0.05;
         console.log(`🎬 Starting all ${allStems.length} stems at t=${syncStartTime.toFixed(3)}s`);

         for (const stemData of allStems) {
            const stem = song.stems.find((s: any) => s.id === stemData.stemId);
            if (stem) await loadAndPlayStem(stem, stemData, 0, syncStartTime);
         }

         startVisualization();
         isBuffering = false;
      } catch (error) {
         console.error("Playback error:", error);
         isBuffering = false;
         stopPlayback();
      }
   }

   function pausePlayback() {
      if (!audioContext) return;

      // Capture current time before stopping
      currentTime = audioContext.currentTime - playbackStartTime;
      pausedAtTime = currentTime;
      isPaused = true;

      console.log("⏸️ Paused at:", pausedAtTime.toFixed(2), "s");

      audioSources.forEach((s) => {
         try {
            s.stop();
         } catch {}
      });
      audioSources.clear();

      if (animationFrameId) {
         cancelAnimationFrame(animationFrameId);
         animationFrameId = null;
      }
   }

   async function resumePlayback() {
      if (!audioContext) {
         console.error("No audio context - cannot resume");
         return;
      }

      isBuffering = true;
      isPlaying = true;
      isPaused = false;
      playbackStartTime = audioContext.currentTime - pausedAtTime;

      console.log("▶️ Resuming at:", pausedAtTime.toFixed(2), "s", "playbackStartTime:", playbackStartTime.toFixed(2));

      const res = await fetch(`http://localhost:3001/api/songs/${songId}`);
      const song = await res.json();

      for (const stemData of allStems) {
         const stem = song.stems.find((s: any) => s.id === stemData.stemId);
         if (stem) await loadAndPlayStem(stem, stemData, pausedAtTime);
      }

      startVisualization();
      isBuffering = false;
   }

   async function loadAndPlayStem(stem: any, stemData: any, startOffset: number = 0) {
      if (!audioContext) return;

      try {
         if (!audioBuffers.has(stem.id)) {
            isBuffering = true; // Show loading
            const response = await fetch(`http://localhost:3001/api/stems/${stem.fileId}`);
            const arrayBuffer = await response.arrayBuffer();
            const audioBuffer = await audioContext.decodeAudioData(arrayBuffer);
            audioBuffers.set(stem.id, audioBuffer);
            isBuffering = false; // Hide loading

            if (duration === 0 || audioBuffer.duration > duration) {
               duration = audioBuffer.duration;
            }
         }

         const audioBuffer = audioBuffers.get(stem.id)!;
         const source = audioContext.createBufferSource();
         const panner = audioContext.createPanner();
         const gainNode = audioContext.createGain();
         const analyser = audioContext.createAnalyser();

         analyser.fftSize = 256;

         console.log(`🎵 Audio buffer info:`, {
            name: stem.name,
            channels: audioBuffer.numberOfChannels,
            sampleRate: audioBuffer.sampleRate,
            duration: audioBuffer.duration,
         });

         // Downmix stereo to mono for proper spatial audio
         const merger = audioContext.createChannelMerger(1);
         const splitter = audioContext.createChannelSplitter(audioBuffer.numberOfChannels);

         panner.panningModel = "HRTF";
         panner.distanceModel = "inverse";
         panner.refDistance = 1;
         panner.maxDistance = 10000;
         panner.rolloffFactor = 0.5;
         panner.coneInnerAngle = 360;
         panner.coneOuterAngle = 360;
         panner.coneOuterGain = 0;

         panner.positionX.value = stemData.mx;
         panner.positionY.value = stemData.mz;
         panner.positionZ.value = -stemData.my;

         console.log(`🎵 Stem "${stem.name}" positioned at:`, {
            cartesian: { mx: stemData.mx, my: stemData.my, mz: stemData.mz },
            audioPosition: { X: panner.positionX.value, Y: panner.positionY.value, Z: panner.positionZ.value },
            panningModel: panner.panningModel,
            distanceModel: panner.distanceModel,
         });

         // Use ORIGINAL orientation (face -Z)
         if (audioContext.listener.positionX) {
            audioContext.listener.positionX.value = 0;
            audioContext.listener.positionY.value = 0;
            audioContext.listener.positionZ.value = 0;
            audioContext.listener.forwardX.value = 0;
            audioContext.listener.forwardY.value = 0;
            audioContext.listener.forwardZ.value = -1; // Face -Z (original)
            audioContext.listener.upX.value = 0;
            audioContext.listener.upY.value = 1;
            audioContext.listener.upZ.value = 0;

            console.log(`🎧 Listener configured:`, {
               position: { X: 0, Y: 0, Z: 0 },
               forward: { X: 0, Y: 0, Z: -1 },
               up: { X: 0, Y: 1, Z: 0 },
            });
         } else {
            audioContext.listener.setPosition(0, 0, 0);
            audioContext.listener.setOrientation(0, 0, -1, 0, 1, 0);
            console.log(`🎧 Listener configured (legacy API)`);
         }

         gainNode.gain.value = Math.pow(10, (stem.gain || 0) / 20);

         source.buffer = audioBuffer;

         // Create psychoacoustic filters for enhanced front/back/elevation perception
         const highpassFilter = audioContext.createBiquadFilter();
         highpassFilter.type = "highpass";
         highpassFilter.frequency.value = 200;

         const lowpassFilter = audioContext.createBiquadFilter();
         lowpassFilter.type = "lowpass";
         lowpassFilter.frequency.value = 20000;

         const presenceFilter = audioContext.createBiquadFilter();
         presenceFilter.type = "peaking";
         presenceFilter.frequency.value = 3000;
         presenceFilter.Q.value = 1;
         presenceFilter.gain.value = 0;

         // Apply initial psychoacoustic filtering based on position
         applyPsychoacousticFilters(stem.id, stemData.mx, stemData.my, stemData.mz, highpassFilter, lowpassFilter, presenceFilter, gainNode);

         // Connect: source → splitter → merger (mono) → analyser → panner → filters → gain → destination
         source.connect(splitter);
         // Connect both stereo channels to the mono merger (averages them)
         for (let i = 0; i < audioBuffer.numberOfChannels; i++) {
            splitter.connect(merger, i, 0);
         }
         merger.connect(analyser);
         analyser.connect(panner);
         panner.connect(highpassFilter);
         highpassFilter.connect(lowpassFilter);
         lowpassFilter.connect(presenceFilter);
         presenceFilter.connect(gainNode);
         gainNode.connect(audioContext.destination);

         console.log(`✅ Audio graph: source → splitter → merger (mono) → analyser → panner → filters → gain → destination`);

         audioSources.set(stem.id, source);
         audioPanners.set(stem.id, panner);
         audioGains.set(stem.id, gainNode);
         audioAnalysers.set(stem.id, analyser);
         audioFilters.set(stem.id, { highpass: highpassFilter, lowpass: lowpassFilter, presence: presenceFilter });

         source.start(0, startOffset);

         source.onended = () => {
            audioSources.delete(stem.id);
            if (audioSources.size === 0 && isPlaying && !isPaused) stopPlayback();
         };
      } catch (error) {
         console.error(`Error loading ${stem.name}:`, error);
      }
   }

   async function loadAndPlayStemAtTime(stemData: any, startTime: number) {
      const res = await fetch(`http://localhost:3001/api/songs/${songId}`);
      const song = await res.json();
      const stem = song.stems.find((s: any) => s.id === stemData.stemId);
      if (stem) await loadAndPlayStem(stem, stemData, startTime);
   }

   function startVisualization() {
      const animate = () => {
         if (!isPlaying || isPaused || isSeeking || isRestarting) return; // Add isRestarting

         currentTime = audioContext ? audioContext.currentTime - playbackStartTime : 0;

         allStems.forEach((stem) => {
            const analyser = audioAnalysers.get(stem.stemId);
            const glow = (stem.container as any)?.glowCircle;

            if (analyser && glow) {
               const dataArray = new Uint8Array(analyser.frequencyBinCount);
               analyser.getByteFrequencyData(dataArray);

               const average = dataArray.reduce((a, b) => a + b, 0) / dataArray.length;
               const normalized = average / 255;

               glow.clear();
               glow.circle(0, 0, (20 + normalized * 15) * mapScale);
               glow.fill({ color: 0x8de1ec, alpha: normalized * 0.6 });
            }
         });

         animationFrameId = requestAnimationFrame(animate);
      };

      animate();
   }

   function updateAudioPosition(stemId: string, mx: number, my: number, mz: number) {
      const panner = audioPanners.get(stemId);
      if (panner) {
         panner.positionX.value = mx;
         panner.positionY.value = mz;
         panner.positionZ.value = -my;
         console.log(`🔄 Updated audio position for stem ${stemId}:`, {
            cartesian: { mx, my, mz },
            audioPosition: { X: panner.positionX.value, Y: panner.positionY.value, Z: panner.positionZ.value },
         });
      }

      // Update psychoacoustic filters based on new position
      const filters = audioFilters.get(stemId);
      const gainNode = audioGains.get(stemId);
      if (filters && gainNode) {
         applyPsychoacousticFilters(stemId, mx, my, mz, filters.highpass, filters.lowpass, filters.presence, gainNode);
      }
   }

   function stopPlayback() {
      audioSources.forEach((s) => {
         try {
            s.stop();
         } catch {}
      });
      audioSources.clear();
      audioPanners.clear();
      audioGains.clear();
      audioAnalysers.clear();

      if (audioContext) {
         audioContext.close();
         audioContext = null;
      }

      isPlaying = false;
      isPaused = false;

      if (animationFrameId) {
         cancelAnimationFrame(animationFrameId);
         animationFrameId = null;
      }

      allStems.forEach((stem) => {
         const glow = (stem.container as any)?.glowCircle;
         if (glow) glow.clear();
      });
   }

   let isSeeking = false;
   let wasPlayingBeforeSeeking = false;

   function startSeeking() {
      wasPlayingBeforeSeeking = isPlaying && !isPaused;
      isSeeking = true;
   }

   function seekTo(time: number) {
      currentTime = time;
      pausedAtTime = time;
   }

   async function finishSeeking() {
      if (!isSeeking) return;

      isSeeking = false;

      if (wasPlayingBeforeSeeking) {
         wasPlayingBeforeSeeking = false;
         // Restart playback at the new position
         stopPlayback();
         audioContext = new AudioContext();
         isPlaying = true;
         isPaused = false;
         await resumePlayback();
      } else {
         wasPlayingBeforeSeeking = false;
      }
   }

   function formatTime(s: number) {
      const m = Math.floor(s / 60);
      const sec = Math.floor(s % 60);
      return `${m}:${sec.toString().padStart(2, "0")}`;
   }
</script>

<div class="map-editor">
   <div class="layout">
      <div class="map-wrapper">
         <div class="controls-overlay">
            <button
               class="control-btn"
               on:click={async () => {
                  if (isPaused) {
                     await resumePlayback();
                  } else if (isPlaying) {
                     pausePlayback();
                  } else {
                     await startPlayback();
                  }
               }}
               disabled={allStems.length === 0}
               title={isPaused ? "Play" : isPlaying ? "Pause" : "Play"}
            >
               {isPaused ? "▶" : isPlaying ? "⏸" : "▶"}
            </button>

            <button class="control-btn" on:click={stopPlayback} disabled={!isPlaying && !isPaused} title="Stop"> ⏹ </button>

            <div class="seek-container">
               <span class="time-display">{formatTime(currentTime)}</span>
               <input
                  type="range"
                  class="seek-bar"
                  min="0"
                  max={duration || 1}
                  step="0.1"
                  value={currentTime}
                  disabled={duration === 0}
                  on:pointerdown={startSeeking}
                  on:input={(e) => seekTo(parseFloat(e.currentTarget.value))}
                  on:pointerup={finishSeeking}
                  on:click|stopPropagation
                  on:pointerdown|stopPropagation
                  on:pointerup|stopPropagation
               />
               <span class="time-display">{formatTime(duration)}</span>
            </div>

            <span class="status-indicator">
               {#if isBuffering}
                  ⏳
               {:else if isPlaying && !isPaused}
                  🔊 {allStems.length}
               {:else}
                  &nbsp;
               {/if}
            </span>
         </div>
         <div class="map-container {isDraggingOver ? 'dragging-over' : ''}">
            <div bind:this={canvasContainer}></div>
            <div class="resize-handle" on:pointerdown|stopPropagation={() => (isResizing = true)}>⇲</div>

            {#if isBuffering}
               <div class="loading-overlay">
                  <div class="spinner"></div>
                  <p>Loading audio...</p>
               </div>
            {/if}
         </div>
      </div>

      <div class="stems-list">
         <h3>Stems ({allStems.length})</h3>
         {#if allStems.length === 0}
            <p class="empty-text">Drag audio files onto the map to add stems</p>
         {:else}
            {#each allStems as stem}
               <div
                  class="stem-item {selectedStem?.stemId === stem.stemId ? 'selected' : ''}"
                  on:click={() => {
                     const spher = cartesianToSpherical(stem.mx, stem.my, stem.mz);
                     selectStem(stem.name, stem.container, 0, 0, stem.stemId, stem.mx, stem.my, stem.mz, spher.az, spher.el, spher.r);
                  }}
               >
                  <span class="stem-name">{stem.name}</span>
               </div>
            {/each}
         {/if}
      </div>
   </div>

   {#if hoveredStem}
      <div class="hover-tooltip" style="left: {hoveredStem.x + 150}px; top: {hoveredStem.y + 300}px;">
         <div class="tooltip-content">
            <strong>{hoveredStem.name}</strong>
            <small>XY: ({hoveredStem.mx.toFixed(2)}, {hoveredStem.my.toFixed(2)})m</small>
            <small>Az: {hoveredStem.az.toFixed(0)}° • R: {hoveredStem.r.toFixed(2)}m</small>
         </div>
      </div>
   {/if}

   {#if selectedStem}
      <div class="floating-panel">
         <div class="panel-header">
            <strong>{selectedStem.name}</strong>
            <button class="close-btn" on:click={() => (selectedStem = null)}>×</button>
         </div>

         <div class="coordinate-toggle">
            <button class="toggle-btn {coordinateMode === 'cartesian' ? 'active' : ''}" on:click={() => (coordinateMode = "cartesian")}> XYZ </button>
            <button class="toggle-btn {coordinateMode === 'spherical' ? 'active' : ''}" on:click={() => (coordinateMode = "spherical")}> Az/El/R </button>
         </div>

         {#if coordinateMode === "cartesian"}
            <div class="input-row">
               <label>
                  <span>X (m)</span>
                  <input type="number" step="0.1" bind:value={selectedStem.mx} on:input={updateFromCartesian} />
               </label>
               <label>
                  <span>Y (m)</span>
                  <input type="number" step="0.1" bind:value={selectedStem.my} on:input={updateFromCartesian} />
               </label>
               <label>
                  <span>Z (m)</span>
                  <input type="number" step="0.1" bind:value={selectedStem.mz} on:input={updateFromCartesian} />
               </label>
            </div>
            <div class="readout">
               <small>Az {selectedStem.az.toFixed(0)}° · El {selectedStem.el.toFixed(0)}° · R {selectedStem.r.toFixed(2)}m</small>
            </div>
         {:else}
            <div class="input-row">
               <label>
                  <span>Az (°)</span>
                  <input type="number" step="1" min="0" max="360" bind:value={selectedStem.az} on:input={updateFromSpherical} />
               </label>
               <label>
                  <span>El (°)</span>
                  <input type="number" step="1" min="-90" max="90" bind:value={selectedStem.el} on:input={updateFromSpherical} />
               </label>
               <label>
                  <span>R (m)</span>
                  <input type="number" step="0.1" min="0" bind:value={selectedStem.r} on:input={updateFromSpherical} />
               </label>
            </div>
            <div class="readout">
               <small>X {selectedStem.mx.toFixed(2)}m · Y {selectedStem.my.toFixed(2)}m · Z {selectedStem.mz.toFixed(2)}m</small>
            </div>
         {/if}

         <button class="delete-stem-btn" on:click={() => selectedStem && deleteStem(selectedStem.stemId)}>🗑️</button>
      </div>
   {/if}
</div>

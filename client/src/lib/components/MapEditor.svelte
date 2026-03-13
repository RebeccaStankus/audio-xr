<script lang="ts">
   import "./map-editor.css";
   import { onMount, onDestroy } from "svelte";
   import { Application, Graphics, Text, Container, Sprite, Texture, Assets } from "pixi.js";
   import { API_URL } from "$lib/api";
   import * as ResonanceAudioModule from "resonance-audio";
   import type { Session } from "@auth/core/types";
   export let songId: string;
   export let onStemCountChange: (count: number) => void = () => {};
   export let session: Session | null = null;
   export let isOwner: boolean = false;

   // Helper to build authenticated headers
   function buildHeaders(additionalHeaders: Record<string, string> = {}): Record<string, string> {
      const headers: Record<string, string> = { ...additionalHeaders };
      if (session?.user) {
         headers["X-User-Id"] = session.user.id || '';
         headers["X-User-Email"] = session.user.email || '';
      }
      return headers;
   }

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

   // Listener position and orientation
   let listenerX = 0; // meters
   let listenerY = 0; // meters
   let listenerZ = 0; // meters
   let listenerRotation = 0; // degrees (azimuth)
   let listenerElevation = 0; // degrees
   const MOVE_SPEED = 0.1; // meters per frame
   const ROTATE_SPEED = 2; // degrees per frame
   let keysPressed = new Set<string>();
   let listenerGraphic: Container | null = null;
   let movementUpdateInterval: number | null = null;

   // Joystick drag state
   let joystickX = 20;
   let joystickY = 400;
   let isDraggingJoystick = false;
   let joystickDragOffsetX = 0;
   let joystickDragOffsetY = 0;
   let joystickMinimized = false;

   // Multiplayer WebSocket (for signaling only)
   let ws: WebSocket | null = null;
   let myUserId: string | null = null;
   let roomId: string;

   // Get room ID from URL or generate a new one
   if (typeof window !== 'undefined') {
      const urlParams = new URLSearchParams(window.location.search);
      const roomParam = urlParams.get('room');
      roomId = roomParam || crypto.randomUUID();
   } else {
      roomId = crypto.randomUUID();
   }

   // WebRTC peer connections
   let peerConnections = new Map<string, RTCPeerConnection>();
   let dataChannels = new Map<string, RTCDataChannel>();

   let otherUsers = new Map<string, {
      id: string;
      name: string;
      x: number;
      y: number;
      z: number;
      rotation: number;
      graphic: Container | null;
   }>();
   let lastPositionUpdate = 0;
   const POSITION_UPDATE_INTERVAL = 50; // ms, send position max 20 times/second

   // STUN servers for NAT traversal
   const ICE_SERVERS = {
      iceServers: [
         { urls: 'stun:stun.l.google.com:19302' },
         { urls: 'stun:stun1.l.google.com:19302' }
      ]
   };

   // Audio playback
   let isPlaying = false;
   let isPaused = false;
   let isRestarting = false;
   let isBuffering = false;
   let isLooping = false;
   let mutedStems = new Set<string>();
   let soloedStemId: string | null = null;
   let audioContext: AudioContext | null = null;
   let resonanceAudioScene: any = null; // ResonanceAudio scene
   let audioSources: Map<string, AudioBufferSourceNode> = new Map();
   let resonanceSources: Map<string, any> = new Map(); // Resonance audio sources
   let audioGains: Map<string, GainNode> = new Map();
   let audioBaseGains: Map<string, number> = new Map(); // Store original gain values
   let audioBuffers: Map<string, AudioBuffer> = new Map();
   let audioAnalysers: Map<string, AnalyserNode> = new Map();
   let playbackStartTime = 0;
   let pausedAtTime = 0;
   let currentTime = 0;
   let duration = 0;
   let animationFrameId: number | null = null;

   const BASE_MAP_SIZE = 1000;
   $: MAP_SIZE = Math.round(BASE_MAP_SIZE * mapScale);
   $: CENTER = MAP_SIZE / 2;

   // Update hover ring visibility when hoveredStem changes
   $: {
      allStems.forEach((stem) => {
         const hoverRing = (stem.container as any)?.hoverRing;
         if (hoverRing) {
            if (hoveredStem?.stemId === stem.stemId) {
               hoverRing.stroke({ width: 3, color: 0xffd700, alpha: 1 });
            } else {
               hoverRing.stroke({ width: 3, color: 0xffd700, alpha: 0 });
            }
         }
      });
   }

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
      if (!selectedStem?.stemId || !isOwner) return;

      try {
         const res = await fetch(`${API_URL}/api/songs/${songId}/stems/${selectedStem.stemId}`, {
            method: "PATCH",
            headers: buildHeaders({ "Content-Type": "application/json" }),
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

   function toggleMute(stemId: string) {
      if (mutedStems.has(stemId)) {
         mutedStems.delete(stemId);
         // Restore gain
         const gainNode = audioGains.get(stemId);
         const baseGain = audioBaseGains.get(stemId) ?? 1;
         if (gainNode) gainNode.gain.value = baseGain;
      } else {
         mutedStems.add(stemId);
         // Silence
         const gainNode = audioGains.get(stemId);
         if (gainNode) gainNode.gain.value = 0;
      }
      mutedStems = mutedStems; // trigger reactivity
   }

   async function soloStem(stemId: string) {
      if (soloedStemId === stemId) {
         // Unsolo — restore each stem based on mute state
         soloedStemId = null;
         allStems.forEach((s) => {
            const gainNode = audioGains.get(s.stemId);
            if (gainNode) {
               const baseGain = audioBaseGains.get(s.stemId) ?? 1;
               gainNode.gain.value = mutedStems.has(s.stemId) ? 0 : baseGain;
            }
         });
      } else {
         soloedStemId = stemId;
         if (!isPlaying) await startPlayback();
         // Apply solo gains
         allStems.forEach((s) => {
            const gainNode = audioGains.get(s.stemId);
            if (gainNode) {
               const baseGain = audioBaseGains.get(s.stemId) ?? 1;
               gainNode.gain.value = s.stemId === stemId ? baseGain : 0;
            }
         });
      }
   }

   async function saveLoop(stemId: string, loop: boolean) {
      const stemInArray = allStems.find((s) => s.stemId === stemId);
      if (stemInArray) stemInArray.loop = loop;
      allStems = allStems;

      const source = audioSources.get(stemId);
      if (source) source.loop = loop;

      try {
         await fetch(`${API_URL}/api/songs/${songId}/stems/${stemId}`, {
            method: "PATCH",
            headers: buildHeaders({ "Content-Type": "application/json" }),
            body: JSON.stringify({ loop }),
         });
      } catch (error) {
         console.error("Error saving loop:", error);
      }
   }

   async function deleteStem(stemId: string) {
      if (!confirm("Delete this stem?")) return;

      try {
         const res = await fetch(`${API_URL}/api/songs/${songId}/stems/${stemId}`, {
            method: "DELETE",
            headers: buildHeaders(),
         });

         if (!res.ok) throw new Error("Delete failed");

         // Remove from stage before filtering
         const stem = allStems.find((s) => s.stemId === stemId);
         if (stem?.container) {
            app.stage.removeChild(stem.container);
         }

         allStems = allStems.filter((s) => s.stemId !== stemId);
         onStemCountChange(allStems.length);

         // Close panel if this stem was selected
         if (selectedStem?.stemId === stemId) {
            selectedStem = null;
         }

         // Stop audio if playing
         if (isPlaying) {
            const source = audioSources.get(stemId);
            if (source) source.stop();
            audioSources.delete(stemId);
            resonanceSources.delete(stemId);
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
         const res = await fetch(`${API_URL}/api/songs/${songId}`);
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
                  loop: stem.loop ?? false,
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

      // Add keyboard listeners for movement
      window.addEventListener("keydown", handleKeyDown);
      window.addEventListener("keyup", handleKeyUp);
      startMovementLoop();

      // Connect to multiplayer WebSocket
      connectWebSocket();

      document.addEventListener("pointermove", handleResize);
      document.addEventListener("pointerup", () => (isResizing = false));
   });

   onDestroy(() => {
      stopPlayback();
      stopMovementLoop();
      if (animationFrameId) cancelAnimationFrame(animationFrameId);

      // Disconnect WebSocket
      if (ws) {
         ws.send(JSON.stringify({ type: 'leave' }));
         ws.close();
      }

      window.removeEventListener("keydown", handleKeyDown);
      window.removeEventListener("keyup", handleKeyUp);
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
         const audioFiles = files.filter((f) => f.type.startsWith("audio/") || f.name.match(/\.(mp3|wav|flac|m4a)$/i));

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
      const cleanName = file.name.replace(/\.(mp3|wav|flac|m4a)$/i, "");

      const formData = new FormData();
      formData.append("audio", file);
      formData.append("name", cleanName);
      formData.append("mx", meters.x.toString());
      formData.append("my", meters.y.toString());
      formData.append("mz", "0");
      formData.append("gain", "0");

      try {
         // Build auth headers without Content-Type (FormData sets it automatically with boundary)
         const headers: Record<string, string> = {};
         if (session?.user) {
            headers["X-User-Id"] = session.user.id || '';
            headers["X-User-Email"] = session.user.email || '';
         }

         const res = await fetch(`${API_URL}/api/songs/${songId}/stems`, {
            method: "POST",
            headers,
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
            loop: false,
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
      const cleanName = name.replace(/\.(mp3|wav|flac|m4a)$/i, "");

      const glow = new Graphics();
      glow.circle(0, 0, 50 * mapScale);
      glow.fill({ color: 0x8de1ec, alpha: 0 });
      stemContainer.addChild(glow);
      (stemContainer as any).glowCircle = glow;

      // Hover highlight ring
      const hoverRing = new Graphics();
      hoverRing.circle(0, 0, 25 * mapScale);
      hoverRing.stroke({ width: 3, color: 0xffd700, alpha: 0 }); // Gold ring, initially invisible
      stemContainer.addChild(hoverRing);
      (stemContainer as any).hoverRing = hoverRing;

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
                  await fetch(`${API_URL}/api/songs/${songId}/stems/${stemId}`, {
                     method: "PATCH",
                     headers: buildHeaders({ "Content-Type": "application/json" }),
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

      // Store reference for updates
      listenerGraphic = listenerGroup;
      updateListenerPosition();

      app.stage.addChildAt(listenerGroup, 1);
   }

   function updateListenerPosition() {
      if (!listenerGraphic) return;

      const { x, y } = metersToPixels(listenerX, listenerY);
      listenerGraphic.x = x;
      listenerGraphic.y = y;
      listenerGraphic.rotation = (listenerRotation * Math.PI) / 180;
      listenerGraphic.scale.set(mapScale);

      // Update ResonanceAudio listener
      if (resonanceAudioScene) {
         resonanceAudioScene.setListenerPosition(listenerX, listenerZ, -listenerY);

         // Update listener orientation
         const rotRad = (listenerRotation * Math.PI) / 180;
         const elRad = (listenerElevation * Math.PI) / 180;
         const forward = {
            x: Math.sin(rotRad) * Math.cos(elRad),
            y: Math.sin(elRad),
            z: -Math.cos(rotRad) * Math.cos(elRad)
         };
         const up = { x: 0, y: 1, z: 0 };
         resonanceAudioScene.setListenerOrientation(
            forward.x, forward.y, forward.z,
            up.x, up.y, up.z
         );
      }

      // Send position to other users
      sendPositionUpdate();
   }

   function handleKeyDown(e: KeyboardEvent) {
      keysPressed.add(e.key.toLowerCase());
   }

   function handleKeyUp(e: KeyboardEvent) {
      keysPressed.delete(e.key.toLowerCase());
   }

   function updateMovement() {
      if (keysPressed.size === 0) return;

      let moveX = 0;
      let moveY = 0;
      let moved = false;

      // Calculate movement direction (support both WASD and arrow keys)
      if (keysPressed.has('w') || keysPressed.has('arrowup')) {
         moveY -= MOVE_SPEED; // Forward
         moved = true;
      }
      if (keysPressed.has('s') || keysPressed.has('arrowdown')) {
         moveY += MOVE_SPEED; // Backward
         moved = true;
      }
      if (keysPressed.has('a') || keysPressed.has('arrowleft')) {
         moveX -= MOVE_SPEED; // Left
         moved = true;
      }
      if (keysPressed.has('d') || keysPressed.has('arrowright')) {
         moveX += MOVE_SPEED; // Right
         moved = true;
      }

      // Vertical movement
      if (keysPressed.has(' ')) {
         listenerZ += MOVE_SPEED;
         moved = true;
      }
      if (keysPressed.has('control')) {
         listenerZ -= MOVE_SPEED;
         moved = true;
      }

      if (moved && (moveX !== 0 || moveY !== 0)) {
         // Update position
         listenerX += moveX;
         listenerY += moveY;

         // Update rotation to face movement direction
         listenerRotation = (Math.atan2(moveX, -moveY) * 180) / Math.PI;
         if (listenerRotation < 0) listenerRotation += 360;

         updateListenerPosition();
      } else if (moved) {
         // Just vertical movement, no rotation change
         updateListenerPosition();
      }
   }

   function startMovementLoop() {
      if (movementUpdateInterval) return;
      movementUpdateInterval = window.setInterval(updateMovement, 16); // ~60fps
   }

   function stopMovementLoop() {
      if (movementUpdateInterval) {
         clearInterval(movementUpdateInterval);
         movementUpdateInterval = null;
      }
   }

   function startJoystickDrag(e: PointerEvent) {
      isDraggingJoystick = true;
      joystickDragOffsetX = e.clientX - joystickX;
      joystickDragOffsetY = e.clientY - joystickY;
      (e.target as HTMLElement).setPointerCapture(e.pointerId);
   }

   function handleJoystickDrag(e: PointerEvent) {
      if (!isDraggingJoystick) return;
      joystickX = e.clientX - joystickDragOffsetX;
      joystickY = e.clientY - joystickDragOffsetY;
   }

   function stopJoystickDrag(e: PointerEvent) {
      isDraggingJoystick = false;
      (e.target as HTMLElement).releasePointerCapture(e.pointerId);
   }

   // WebSocket / WebRTC Multiplayer Functions
   function connectWebSocket() {
      const wsUrl = API_URL.replace('http', 'ws') + '/ws';
      ws = new WebSocket(wsUrl);

      ws.onopen = () => {
         console.log('WebSocket signaling connected');
         myUserId = session?.user?.id || 'guest-' + Math.random().toString(36).substr(2, 9);

         // Join the private room
         ws?.send(JSON.stringify({
            type: 'join',
            roomId,
            songId,
            userId: myUserId,
            userName: session?.user?.name || session?.user?.email || 'Guest'
         }));
         console.log(`Joined private room: ${roomId}`);
      };

      ws.onmessage = (event) => {
         try {
            const message = JSON.parse(event.data);
            handleSignalingMessage(message);
         } catch (error) {
            console.error('WebSocket message error:', error);
         }
      };

      ws.onclose = () => {
         console.log('WebSocket disconnected');
         // Close all peer connections
         peerConnections.forEach((pc) => pc.close());
         peerConnections.clear();
         dataChannels.clear();

         // Try to reconnect after 3 seconds
         setTimeout(() => {
            if (ws?.readyState === WebSocket.CLOSED) {
               connectWebSocket();
            }
         }, 3000);
      };

      ws.onerror = (error) => {
         console.error('WebSocket error:', error);
      };
   }

   async function handleSignalingMessage(message: any) {
      switch (message.type) {
         case 'users':
            // Initial list of existing users - create peer connections to each
            for (const user of message.users) {
               await createPeerConnection(user.id, user.name, true); // We initiate
            }
            break;

         case 'user-joined':
            // New user joined - they will send us an offer, we just track them
            console.log(`User ${message.userName} (${message.userId}) joined`);
            otherUsers.set(message.userId, {
               id: message.userId,
               name: message.userName,
               x: 0,
               y: 0,
               z: 0,
               rotation: 0,
               graphic: null
            });
            drawOtherUser(message.userId);
            break;

         case 'user-left':
            removeOtherUser(message.userId);
            // Close peer connection
            const pc = peerConnections.get(message.userId);
            if (pc) {
               pc.close();
               peerConnections.delete(message.userId);
               dataChannels.delete(message.userId);
            }
            break;

         case 'offer':
            await handleOffer(message.fromUserId, message.offer);
            break;

         case 'answer':
            await handleAnswer(message.fromUserId, message.answer);
            break;

         case 'ice-candidate':
            await handleIceCandidate(message.fromUserId, message.candidate);
            break;
      }
   }

   async function createPeerConnection(userId: string, userName: string, initiator: boolean) {
      if (peerConnections.has(userId)) return;

      console.log(`Creating peer connection to ${userName} (${userId}), initiator: ${initiator}`);

      const pc = new RTCPeerConnection(ICE_SERVERS);
      peerConnections.set(userId, pc);

      // Add user to tracking
      if (!otherUsers.has(userId)) {
         otherUsers.set(userId, {
            id: userId,
            name: userName,
            x: 0,
            y: 0,
            z: 0,
            rotation: 0,
            graphic: null
         });
         drawOtherUser(userId);
      }

      // Handle ICE candidates
      pc.onicecandidate = (event) => {
         if (event.candidate && ws?.readyState === WebSocket.OPEN) {
            ws.send(JSON.stringify({
               type: 'ice-candidate',
               targetUserId: userId,
               candidate: event.candidate
            }));
         }
      };

      // Handle connection state changes
      pc.onconnectionstatechange = () => {
         console.log(`Peer connection to ${userId} state: ${pc.connectionState}`);
         if (pc.connectionState === 'failed' || pc.connectionState === 'disconnected') {
            // Try to reconnect or clean up
            setTimeout(() => {
               if (pc.connectionState === 'failed' || pc.connectionState === 'closed') {
                  peerConnections.delete(userId);
                  dataChannels.delete(userId);
               }
            }, 3000);
         }
      };

      if (initiator) {
         // Create data channel
         const dataChannel = pc.createDataChannel('position');
         setupDataChannel(dataChannel, userId);
         dataChannels.set(userId, dataChannel);

         // Create and send offer
         const offer = await pc.createOffer();
         await pc.setLocalDescription(offer);

         ws?.send(JSON.stringify({
            type: 'offer',
            targetUserId: userId,
            offer: offer
         }));
      } else {
         // Wait for data channel from remote peer
         pc.ondatachannel = (event) => {
            const dataChannel = event.channel;
            setupDataChannel(dataChannel, userId);
            dataChannels.set(userId, dataChannel);
         };
      }
   }

   function setupDataChannel(dataChannel: RTCDataChannel, userId: string) {
      dataChannel.onopen = () => {
         console.log(`Data channel to ${userId} opened`);
      };

      dataChannel.onclose = () => {
         console.log(`Data channel to ${userId} closed`);
      };

      dataChannel.onmessage = (event) => {
         try {
            const data = JSON.parse(event.data);
            if (data.type === 'position') {
               updateOtherUser(userId, data.x, data.y, data.z, data.rotation);
            }
         } catch (error) {
            console.error('Data channel message error:', error);
         }
      };
   }

   async function handleOffer(fromUserId: string, offer: RTCSessionDescriptionInit) {
      let pc = peerConnections.get(fromUserId);

      if (!pc) {
         // Create peer connection for this user (we're not the initiator)
         await createPeerConnection(fromUserId, fromUserId, false);
         pc = peerConnections.get(fromUserId);
      }

      if (!pc) return;

      await pc.setRemoteDescription(new RTCSessionDescription(offer));
      const answer = await pc.createAnswer();
      await pc.setLocalDescription(answer);

      ws?.send(JSON.stringify({
         type: 'answer',
         targetUserId: fromUserId,
         answer: answer
      }));
   }

   async function handleAnswer(fromUserId: string, answer: RTCSessionDescriptionInit) {
      const pc = peerConnections.get(fromUserId);
      if (!pc) return;

      await pc.setRemoteDescription(new RTCSessionDescription(answer));
   }

   async function handleIceCandidate(fromUserId: string, candidate: RTCIceCandidateInit) {
      const pc = peerConnections.get(fromUserId);
      if (!pc) return;

      await pc.addIceCandidate(new RTCIceCandidate(candidate));
   }


   function removeOtherUser(userId: string) {
      const user = otherUsers.get(userId);
      if (user && user.graphic) {
         app.stage.removeChild(user.graphic);
      }
      otherUsers.delete(userId);
      console.log(`User ${userId} left`);
   }

   async function shareRoom() {
      const roomUrl = `${window.location.origin}${window.location.pathname}?room=${roomId}`;
      try {
         await navigator.clipboard.writeText(roomUrl);
         alert('Room link copied! Share this with others to listen together.');
      } catch (err) {
         console.error('Failed to copy room link:', err);
         prompt('Copy this link to share your room:', roomUrl);
      }
   }

   function updateOtherUser(userId: string, x: number, y: number, z: number, rotation: number) {
      const user = otherUsers.get(userId);
      if (!user) return;

      user.x = x;
      user.y = y;
      user.z = z;
      user.rotation = rotation;

      if (user.graphic) {
         const { x: px, y: py } = metersToPixels(x, y);
         user.graphic.x = px;
         user.graphic.y = py;
         user.graphic.rotation = (rotation * Math.PI) / 180;
      }
   }

   function drawOtherUser(userId: string) {
      const user = otherUsers.get(userId);
      if (!user || !app) return;

      const userGroup = new Container();
      const { x, y } = metersToPixels(user.x, user.y);
      userGroup.x = x;
      userGroup.y = y;
      userGroup.rotation = (user.rotation * Math.PI) / 180;
      userGroup.scale.set(mapScale);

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
      userGroup.addChild(arrow);

      // Head (green circle)
      const head = new Graphics();
      head.circle(0, 0, 20);
      head.fill(0x00ff00); // Green for other users
      head.stroke({ width: 2, color: 0x00dd00 });
      userGroup.addChild(head);

      user.graphic = userGroup;
      // Add at index 0 so it's behind the main listener
      app.stage.addChildAt(userGroup, 0);
   }

   function sendPositionUpdate() {
      const now = Date.now();
      if (now - lastPositionUpdate < POSITION_UPDATE_INTERVAL) return;

      // Send position to all connected peers via data channels
      const positionData = JSON.stringify({
         type: 'position',
         x: listenerX,
         y: listenerY,
         z: listenerZ,
         rotation: listenerRotation
      });

      dataChannels.forEach((channel, userId) => {
         if (channel.readyState === 'open') {
            channel.send(positionData);
         }
      });

      lastPositionUpdate = now;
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

         // Initialize Resonance Audio Scene
         resonanceAudioScene = new (ResonanceAudioModule as any).ResonanceAudio(audioContext);
         resonanceAudioScene.output.connect(audioContext.destination);

         console.log(`🔊 AudioContext created with Resonance Audio:`, {
            sampleRate: audioContext.sampleRate,
            state: audioContext.state,
            resonanceAudio: 'initialized',
            destination: {
               maxChannelCount: audioContext.destination.maxChannelCount,
               channelCount: audioContext.destination.channelCount,
               channelCountMode: audioContext.destination.channelCountMode,
               channelInterpretation: audioContext.destination.channelInterpretation,
            },
         });
         isPlaying = true;
         isPaused = false;

         const res = await fetch(`${API_URL}/api/songs/${songId}`);
         const song = await res.json();

         // CRITICAL FIX: Load all audio buffers in parallel FIRST
         console.log(`⏳ Loading ${allStems.length} stems in parallel...`);
         await Promise.all(allStems.map(async (stemData) => {
            const stem = song.stems.find((s: any) => s.id === stemData.stemId);
            if (stem && !audioBuffers.has(stem.id)) {
               const response = await fetch(`${API_URL}/api/stems/${stem.fileId}`);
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

         console.log(`🎬 Starting all ${allStems.length} stems synchronized`);

         for (const stemData of allStems) {
            const stem = song.stems.find((s: any) => s.id === stemData.stemId);
            if (stem) await loadAndPlayStem(stem, stemData, 0);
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

      const res = await fetch(`${API_URL}/api/songs/${songId}`);
      const song = await res.json();

      for (const stemData of allStems) {
         const stem = song.stems.find((s: any) => s.id === stemData.stemId);
         if (stem) await loadAndPlayStem(stem, stemData, pausedAtTime);
      }

      startVisualization();
      isBuffering = false;
   }

   async function loadAndPlayStem(stem: any, stemData: any, startOffset: number = 0) {
      if (!audioContext || !resonanceAudioScene) return;

      try {
         if (!audioBuffers.has(stem.id)) {
            isBuffering = true;
            const response = await fetch(`${API_URL}/api/stems/${stem.fileId}`);
            const arrayBuffer = await response.arrayBuffer();
            const audioBuffer = await audioContext.decodeAudioData(arrayBuffer);
            audioBuffers.set(stem.id, audioBuffer);
            isBuffering = false;

            if (duration === 0 || audioBuffer.duration > duration) {
               duration = audioBuffer.duration;
            }
         }

         const audioBuffer = audioBuffers.get(stem.id)!;
         const source = audioContext.createBufferSource();
         const gainNode = audioContext.createGain();
         const analyser = audioContext.createAnalyser();

         analyser.fftSize = 256;

         console.log(`🎵 Audio buffer info (Resonance Audio):`, {
            name: stem.name,
            channels: audioBuffer.numberOfChannels,
            sampleRate: audioBuffer.sampleRate,
            duration: audioBuffer.duration,
         });

         // Create Resonance Audio source (handles HRTF spatialisation)
         const resonanceSource = resonanceAudioScene.createSource();

         // Set position in Resonance Audio (uses same coordinate system)
         resonanceSource.setPosition(stemData.mx, stemData.mz, -stemData.my);

         console.log(`🎵 Stem "${stem.name}" positioned with Resonance Audio:`, {
            cartesian: { mx: stemData.mx, my: stemData.my, mz: stemData.mz },
            resonancePosition: { x: stemData.mx, y: stemData.mz, z: -stemData.my },
         });

         const baseGain = Math.pow(10, (stem.gain || 0) / 20);
         const isSilenced = mutedStems.has(stem.id) || (soloedStemId !== null && soloedStemId !== stem.id);
         gainNode.gain.value = isSilenced ? 0 : baseGain;
         audioBaseGains.set(stem.id, baseGain);

         source.buffer = audioBuffer;
         source.loop = stemData.loop ?? stem.loop ?? false;

         // Connect: source → analyser → gain → resonance source (spatial) → scene output → destination
         source.connect(analyser);
         analyser.connect(gainNode);
         gainNode.connect(resonanceSource.input);

         console.log(`✅ Audio graph: source → analyser → gain → Resonance Audio source → output`);

         audioSources.set(stem.id, source);
         resonanceSources.set(stem.id, resonanceSource);
         audioGains.set(stem.id, gainNode);
         audioAnalysers.set(stem.id, analyser);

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
      const res = await fetch(`${API_URL}/api/songs/${songId}`);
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
               glow.circle(0, 0, (20 + normalized * 30) * mapScale);
               glow.fill({ color: 0x8de1ec, alpha: normalized * 1.0 });
            }
         });

         animationFrameId = requestAnimationFrame(animate);
      };

      animate();
   }

   function updateAudioPosition(stemId: string, mx: number, my: number, mz: number) {
      const resonanceSource = resonanceSources.get(stemId);
      if (resonanceSource) {
         resonanceSource.setPosition(mx, mz, -my);
         console.log(`🔄 Updated Resonance Audio position for stem ${stemId}:`, {
            cartesian: { mx, my, mz },
            resonancePosition: { x: mx, y: mz, z: -my },
         });
      } else {
         console.warn(`⚠️ No Resonance source found for stem ${stemId}. Available sources:`, Array.from(resonanceSources.keys()));
      }
   }

   function stopPlayback() {
      audioSources.forEach((s) => {
         try {
            s.stop();
         } catch {}
      });
      audioSources.clear();
      resonanceSources.clear();
      audioGains.clear();
      audioAnalysers.clear();

      if (audioContext) {
         audioContext.close();
         audioContext = null;
      }

      resonanceAudioScene = null;
      isPlaying = false;
      isPaused = false;
      soloedStemId = null;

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

            <!-- Visual Joystick -->
            <div
               class="joystick-container {joystickMinimized ? 'minimized' : ''}"
               style="left: {joystickX}px; top: {joystickY}px;"
               on:pointermove={handleJoystickDrag}
            >
               <div
                  class="joystick-header"
                  on:pointerdown={startJoystickDrag}
                  on:pointerup={stopJoystickDrag}
               >
                  <span class="joystick-title">🎮 Move</span>
                  <button
                     class="joystick-minimize-btn"
                     on:click|stopPropagation={() => joystickMinimized = !joystickMinimized}
                     title={joystickMinimized ? "Expand" : "Minimize"}
                  >
                     {joystickMinimized ? '▢' : '−'}
                  </button>
               </div>
               {#if !joystickMinimized}
                  <div class="joystick-base">
                     <button
                        class="joystick-btn joystick-up"
                        on:pointerdown|stopPropagation={() => keysPressed.add('w')}
                        on:pointerup={() => keysPressed.delete('w')}
                        on:pointerleave={() => keysPressed.delete('w')}
                        title="Move Forward (W/↑)"
                     >
                        ▲
                     </button>
                     <button
                        class="joystick-btn joystick-left"
                        on:pointerdown|stopPropagation={() => keysPressed.add('a')}
                        on:pointerup={() => keysPressed.delete('a')}
                        on:pointerleave={() => keysPressed.delete('a')}
                        title="Move Left (A/←)"
                     >
                        ◀
                     </button>
                     <div class="joystick-center"></div>
                     <button
                        class="joystick-btn joystick-right"
                        on:pointerdown|stopPropagation={() => keysPressed.add('d')}
                        on:pointerup={() => keysPressed.delete('d')}
                        on:pointerleave={() => keysPressed.delete('d')}
                        title="Move Right (D/→)"
                     >
                        ▶
                     </button>
                     <button
                        class="joystick-btn joystick-down"
                        on:pointerdown|stopPropagation={() => keysPressed.add('s')}
                        on:pointerup={() => keysPressed.delete('s')}
                        on:pointerleave={() => keysPressed.delete('s')}
                        title="Move Backward (S/↓)"
                     >
                        ▼
                     </button>
                  </div>
               {/if}
            </div>

            {#if isBuffering}
               <div class="loading-overlay">
                  <div class="spinner"></div>
                  <p>Loading audio...</p>
               </div>
            {/if}
         </div>
      </div>

      <div class="sidebar">
         <div class="stems-list">
            <h3>Stems ({allStems.length})</h3>
            {#if allStems.length === 0}
               <p class="empty-text">Drag audio files onto the map to add stems</p>
            {:else}
               {#each allStems as stem}
                  <div
                     class="stem-item {selectedStem?.stemId === stem.stemId ? 'selected' : ''} {hoveredStem?.stemId === stem.stemId ? 'hovered' : ''}"
                     on:click={() => {
                        const spher = cartesianToSpherical(stem.mx, stem.my, stem.mz);
                        selectStem(stem.name, stem.container, 0, 0, stem.stemId, stem.mx, stem.my, stem.mz, spher.az, spher.el, spher.r);
                     }}
                     on:mouseenter={() => {
                        const spher = cartesianToSpherical(stem.mx, stem.my, stem.mz);
                        hoveredStem = {
                           name: stem.name,
                           stemId: stem.stemId,
                           x: stem.x,
                           y: stem.y,
                           mx: stem.mx,
                           my: stem.my,
                           az: spher.az,
                           r: spher.r,
                        };
                     }}
                     on:mouseleave={() => {
                        hoveredStem = null;
                     }}
                  >
                     <span class="stem-name">{stem.name}</span>
                  <!-- svelte-ignore a11y-click-events-have-key-events -->
                  <button
                     class="solo-btn {soloedStemId === stem.stemId ? 'active' : ''}"
                     title="{soloedStemId === stem.stemId ? 'Stop solo' : 'Solo'}"
                     on:click|stopPropagation={() => soloStem(stem.stemId)}
                  >▶</button>
                  <!-- svelte-ignore a11y-click-events-have-key-events -->
                  <button
                     class="mute-btn {mutedStems.has(stem.stemId) ? 'muted' : ''}"
                     title="{mutedStems.has(stem.stemId) ? 'Unmute' : 'Mute'}"
                     on:click|stopPropagation={() => toggleMute(stem.stemId)}
                  >{mutedStems.has(stem.stemId) ? '🔇' : '🔊'}</button>
                  {#if isOwner}
                     <!-- svelte-ignore a11y-click-events-have-key-events -->
                     <button
                        class="loop-btn {stem.loop ? 'active' : ''}"
                        title="{stem.loop ? 'Loop on' : 'Loop off'}"
                        on:click|stopPropagation={() => saveLoop(stem.stemId, !stem.loop)}
                     >⟳</button>
                  {/if}
                  </div>
               {/each}
            {/if}
         </div>

         <div class="movement-controls">
            <h3>Listener Position</h3>
            <div class="position-display">
               <small>X: {listenerX.toFixed(1)}m  Y: {listenerY.toFixed(1)}m  Z: {listenerZ.toFixed(1)}m</small>
               <small>Heading: {listenerRotation.toFixed(0)}°</small>
            </div>
            {#if otherUsers.size > 0}
               <div class="users-online">
                  <small>👥 {otherUsers.size + 1} listening together</small>
               </div>
            {/if}
            <button class="share-room-btn" on:click={shareRoom}>
               🔗 Share Room
            </button>
         </div>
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
      <!-- svelte-ignore a11y-click-events-have-key-events -->
      <!-- svelte-ignore a11y-no-static-element-interactions -->
      <div class="panel-backdrop" on:click={() => (selectedStem = null)}>
         <!-- svelte-ignore a11y-click-events-have-key-events -->
         <!-- svelte-ignore a11y-no-static-element-interactions -->
         <div class="floating-panel" on:click|stopPropagation>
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
      </div>
   {/if}
</div>

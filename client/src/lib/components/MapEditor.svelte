<script lang="ts">
   import "./map-editor.css";
   import { onMount } from "svelte";
   import { Application, Graphics, Text, Container } from "pixi.js";

   export let songId: string;

   let canvasContainer: HTMLDivElement;
   let app: Application;
   let isDraggingOver = false;
   let selectedStem: any = null;
   let hoveredStem: any = null;
   let coordinateMode: "cartesian" | "spherical" = "cartesian";
   let mapScale = 0.6;
   let isResizing = false;
   let panelPosition = { x: 0, y: 0 };
   let isDraggingPanel = false;
   let panelDragOffset = { x: 0, y: 0 };

   const BASE_MAP_SIZE = 1000;
   $: MAP_SIZE = BASE_MAP_SIZE * mapScale;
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
      const r = Math.sqrt(mx * mx + my * my);
      let az = (Math.atan2(mx, -my) * 180) / Math.PI;
      if (az < 0) az += 360;
      const el = (Math.atan2(mz, r) * 180) / Math.PI;
      const distance = Math.sqrt(mx * mx + my * my + mz * mz);
      return { az, el, r: distance };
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
      selectedStem = { ...selectedStem };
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
         console.log("Position saved");
      } catch (error) {
         console.error("Error saving position:", error);
      }
   }

   function redrawMap() {
      app.stage.removeChildren();
      drawFloor();
      drawListener();
      drawGrid();
   }

   function handleResize(e: PointerEvent) {
      if (!isResizing) return;
      const rect = canvasContainer.parentElement!.getBoundingClientRect();
      const newWidth = e.clientX - rect.left;
      const newScale = Math.max(0.3, Math.min(1.5, newWidth / BASE_MAP_SIZE));
      mapScale = newScale;
      app.renderer.resize(MAP_SIZE, MAP_SIZE);
      redrawMap();
   }

   onMount(async () => {
      app = new Application();
      await app.init({
         width: MAP_SIZE,
         height: MAP_SIZE,
         backgroundColor: 0x1a1a1a,
         antialias: true,
      });

      canvasContainer.appendChild(app.canvas);
      drawFloor();
      drawListener();
      drawGrid();
      setupDragAndDrop();

      document.addEventListener("pointermove", handleResize);
      document.addEventListener("pointerup", () => (isResizing = false));

      return () => {
         document.removeEventListener("pointermove", handleResize);
         document.removeEventListener("pointerup", () => (isResizing = false));
         app.destroy(true, { children: true });
      };
   });

   function setupDragAndDrop() {
      const canvas = app.canvas as HTMLCanvasElement;

      canvas.addEventListener("dragover", (e) => {
         e.preventDefault();
         e.stopPropagation();
         isDraggingOver = true;
         console.log("Drag over canvas");
      });

      canvas.addEventListener("dragenter", (e) => {
         e.preventDefault();
         e.stopPropagation();
         isDraggingOver = true;
         console.log("Drag enter canvas");
      });

      canvas.addEventListener("dragleave", (e) => {
         e.preventDefault();
         e.stopPropagation();
         isDraggingOver = false;
         console.log("Drag leave canvas");
      });

      canvas.addEventListener("drop", async (e) => {
         e.preventDefault();
         e.stopPropagation();
         isDraggingOver = false;

         console.log("Drop event!", e.dataTransfer?.files);

         const files = Array.from(e.dataTransfer?.files || []);
         console.log("Files:", files);

         const audioFiles = files.filter((f) => f.type.startsWith("audio/") || f.name.match(/\.(mp3|wav|flac|ogg|m4a)$/i));

         console.log("Audio files:", audioFiles);

         if (audioFiles.length === 0) {
            alert("Please drop audio files only");
            return;
         }

         const rect = canvas.getBoundingClientRect();
         const x = e.clientX - rect.left;
         const y = e.clientY - rect.top;

         console.log("Drop position:", x, y);
         console.log("Song ID:", songId);

         for (const file of audioFiles) {
            await uploadStem(file, x, y);
         }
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
         console.log("Stem uploaded:", newStem);
         addStemSprite(cleanName, x, y, newStem.id);
      } catch (error) {
         console.error("Error uploading stem:", error);
         alert("Failed to upload stem");
      }
   }

   function addStemSprite(name: string, x: number, y: number, stemId?: string) {
      const stemContainer = new Container();
      const cleanName = name.replace(/\.(mp3|wav|flac|ogg|m4a)$/i, "");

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

      stemContainer.on("pointerover", () => {
         if (!isDragging) {
            const meters = pixelsToMeters(stemContainer.x, stemContainer.y);
            const spherical = cartesianToSpherical(meters.x, meters.y, 0);
            hoveredStem = {
               name: cleanName,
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
         stemContainer.alpha = 0.7;
         hoveredStem = null;
         selectStem(cleanName, stemContainer, stemContainer.x, stemContainer.y, stemId);

         const rect = canvasContainer.getBoundingClientRect();
         panelPosition = {
            x: rect.left + stemContainer.x + 40,
            y: rect.top + stemContainer.y,
         };
      });

      stemContainer.on("pointerup", () => {
         isDragging = false;
         stemContainer.alpha = 1;
         if (selectedStem?.stemId) {
            saveStemPosition();
         }
      });

      stemContainer.on("globalpointermove", (event) => {
         if (isDragging) {
            const pos = event.data.getLocalPosition(stemContainer.parent);
            stemContainer.x = pos.x;
            stemContainer.y = pos.y;

            if (selectedStem?.container === stemContainer) {
               const rect = canvasContainer.getBoundingClientRect();
               panelPosition = {
                  x: rect.left + pos.x + 40,
                  y: rect.top + pos.y,
               };
            }

            if (selectedStem?.container === stemContainer) {
               const meters = pixelsToMeters(pos.x, pos.y);
               selectedStem.mx = meters.x;
               selectedStem.my = meters.y;
               const spherical = cartesianToSpherical(meters.x, meters.y, selectedStem.mz);
               selectedStem.az = spherical.az;
               selectedStem.el = spherical.el;
               selectedStem.r = spherical.r;
               selectedStem = { ...selectedStem };
            }
         }
      });

      app.stage.addChild(stemContainer);
   }

   function selectStem(name: string, container: any, x: number, y: number, stemId?: string) {
      const meters = pixelsToMeters(x, y);
      const spherical = cartesianToSpherical(meters.x, meters.y, 0);

      selectedStem = {
         name,
         container,
         stemId,
         mx: meters.x,
         my: meters.y,
         mz: 0,
         az: spherical.az,
         el: spherical.el,
         r: spherical.r,
      };
   }

   function drawFloor() {
      const floor = new Graphics();
      floor.moveTo(CENTER - 20 * mapScale, CENTER);
      floor.lineTo(CENTER + 20 * mapScale, CENTER);
      floor.moveTo(CENTER, CENTER - 20 * mapScale);
      floor.lineTo(CENTER, CENTER + 20 * mapScale);
      floor.stroke({ width: 1, color: 0x666666, alpha: 0.5 });
      app.stage.addChild(floor);
   }

   function drawListener() {
      const listener = new Graphics();
      const cubeSize = 40 * mapScale;
      const x = CENTER,
         y = CENTER;

      listener.rect(x - cubeSize / 2 + 10 * mapScale, y - cubeSize / 2 + 10 * mapScale, cubeSize, cubeSize);
      listener.fill({ color: 0x4a90e2, alpha: 0.6 });
      listener.rect(x - cubeSize / 2, y - cubeSize / 2, cubeSize, cubeSize);
      listener.fill({ color: 0x5fa3ef });
      listener.moveTo(x - cubeSize / 2, y - cubeSize / 2);
      listener.lineTo(x, y - cubeSize / 2 - 10 * mapScale);
      listener.lineTo(x + cubeSize / 2, y - cubeSize / 2);
      listener.lineTo(x - cubeSize / 2, y - cubeSize / 2);
      listener.fill({ color: 0x7ab8f5 });
      app.stage.addChild(listener);

      const label = new Text({
         text: "👤",
         style: { fontSize: 12 * mapScale, fill: 0xffffff },
      });
      label.x = x;
      label.y = y + cubeSize;
      label.anchor.set(0.5, 0);
      app.stage.addChild(label);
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
      grid.stroke({ width: 1, color: 0x333333, alpha: 0.2 });
      app.stage.addChild(grid);

      [1, 2, 3, 4, 5].forEach((dist) => {
         const px = dist * 100 * mapScale;
         const label = new Text({
            text: `${dist}m`,
            style: { fontSize: 10 * mapScale, fill: 0x666666 },
         });
         label.x = CENTER + px + 5 * mapScale;
         label.y = CENTER - 15 * mapScale;
         app.stage.addChild(label);
      });
   }
</script>

<div class="map-editor">
   <div class="map-wrapper">
      <div class="map-container {isDraggingOver ? 'dragging-over' : ''}" on:click={() => (selectedStem = null)}>
         <div bind:this={canvasContainer}></div>
         <div class="resize-handle" on:pointerdown|stopPropagation={() => (isResizing = true)} title="Drag to resize map">⇲</div>
      </div>

      <div class="map-scale-info">
         Map scale: {(mapScale * 100).toFixed(0)}%
      </div>
   </div>

   {#if hoveredStem}
      <div class="hover-tooltip" style="position: fixed; left: {hoveredStem.x}px; top: {hoveredStem.y - 50}px;">
         <div class="tooltip-content">
            <strong>{hoveredStem.name}</strong>
            <small>XY: ({hoveredStem.mx.toFixed(2)}, {hoveredStem.my.toFixed(2)})m</small>
            <small>Az: {hoveredStem.az.toFixed(0)}° • R: {hoveredStem.r.toFixed(2)}m</small>
         </div>
      </div>
   {/if}

   {#if selectedStem}
      <div
         class="floating-panel"
         style="left: {panelPosition.x}px; top: {panelPosition.y}px;"
         on:pointerdown|stopPropagation={(e) => {
            if (e.target.classList.contains("panel-header")) {
               isDraggingPanel = true;
               panelDragOffset = {
                  x: e.clientX - panelPosition.x,
                  y: e.clientY - panelPosition.y,
               };
            }
         }}
      >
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
      </div>
   {/if}

   <div class="map-info">
      <p>🎵 Hover stem for coords • Click to edit • Drag corner to resize</p>
      <p class="scale">Center = Listener • 0° = Front • Drag panel to reposition</p>
   </div>
</div>

<svelte:window
   on:pointermove={(e) => {
      if (isDraggingPanel) {
         panelPosition = {
            x: e.clientX - panelDragOffset.x,
            y: e.clientY - panelDragOffset.y,
         };
      }
   }}
   on:pointerup={() => {
      isDraggingPanel = false;
   }}
/>

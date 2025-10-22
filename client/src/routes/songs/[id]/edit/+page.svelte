<script lang="ts">
   import "./edit.css";
   import { page } from "$app/stores";
   import { onMount } from "svelte";
   import MapEditor from "$lib/components/MapEditor.svelte";
   import type { SongDTO } from "@audio-xr/shared";

   let song: SongDTO | null = null;
   let loading = true;
   let error = "";

   const songId = $page.params.id;

   onMount(async () => {
      try {
         const res = await fetch(`http://localhost:3001/api/songs/${songId}`);

         if (!res.ok) {
            throw new Error("Failed to load song");
         }

         song = await res.json();
         loading = false;
      } catch (e: any) {
         error = e.message || "Failed to load song";
         loading = false;
      }
   });
</script>

<svelte:head>
   <title>{song ? `${song.title} - Edit` : "Loading..."} - Audio-XR</title>
</svelte:head>

<div class="edit-page">
   {#if loading}
      <div class="loading">
         <div class="spinner"></div>
         <p>Loading song...</p>
      </div>
   {:else if error}
      <div class="error-box">
         <h2>⚠️ Error</h2>
         <p>{error}</p>
         <a href="/upload" class="btn">← Back to Upload</a>
      </div>
   {:else if song}
      <header class="song-header">
         <div class="song-info">
            <h1>{song.title}</h1>
            <p class="artist">{song.artist}</p>
            {#if song.album}
               <p class="album">{song.album} {song.year ? `(${song.year})` : ""}</p>
            {/if}
         </div>

         <div class="song-stats">
            <div class="stat">
               <span class="stat-value">{song.stems?.length || 0}</span>
               <span class="stat-label">Stems</span>
            </div>
         </div>
      </header>

      <div class="editor-container">
         <MapEditor songId={song._id} />

         <aside class="controls-panel">
            <h3>🎚️ Controls</h3>

            <div class="help-text">
               <p><strong>Add Stems:</strong></p>
               <p>Drag & drop audio files onto the map</p>

               <p><strong>Position:</strong></p>
               <p>Drag stems to move them around the listener</p>

               <p><strong>Height:</strong></p>
               <p>Use sliders to adjust vertical position</p>
            </div>

            <div class="action-buttons">
               <button class="btn btn-primary" disabled> ▶️ Play (Coming Soon) </button>
               <button class="btn btn-secondary"> 💾 Save Mix </button>
            </div>
         </aside>
      </div>
   {/if}
</div>

<!-- client/src/routes/songs/[id]/edit/+page.svelte -->

<script lang="ts">
   import "./edit.css";
   import { page } from "$app/stores";
   import { onMount } from "svelte";
   import MapEditor from "$lib/components/MapEditor.svelte";
   import type { SongDTO } from "@audio-xr/shared";
   import { API_URL } from "$lib/api";

   let song: SongDTO | null = null;
   let loading = true;
   let error = "";
   let stemCount = 0;

   const songId = $page.params.id;

   function handleStemCountChange(count: number) {
      stemCount = count;
   }

   onMount(async () => {
      try {
         const res = await fetch(`${API_URL}/api/songs/${songId}`);

         if (!res.ok) {
            throw new Error("Failed to load song");
         }

         song = await res.json();
         stemCount = song.stems?.length || 0;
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
               <span class="stat-value">{stemCount}</span>
               <span class="stat-label">Stems</span>
            </div>
         </div>
      </header>

      <div class="editor-container">
         <MapEditor songId={song._id} onStemCountChange={handleStemCountChange} />
      </div>
   {/if}
</div>

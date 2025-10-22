<script lang="ts">
   import "./songs.css";
   import { onMount } from "svelte";
   import type { SongDTO } from "@audio-xr/shared";

   let songs: SongDTO[] = [];
   let loading = true;
   let error = "";

   onMount(async () => {
      try {
         const res = await fetch("http://localhost:3001/api/songs");

         if (!res.ok) {
            throw new Error("Failed to load songs");
         }

         songs = await res.json();
         loading = false;
      } catch (e: any) {
         error = e.message || "Failed to load songs";
         loading = false;
      }
   });

   // Separate featured demos from regular songs
   $: featuredSongs = songs.filter((s) => s.stems && s.stems.length > 0);
   $: regularSongs = songs.filter((s) => !s.stems || s.stems.length === 0);
</script>

<svelte:head>
   <title>Songs - Audio-XR</title>
</svelte:head>

<div class="songs-page">
   <header class="page-header">
      <h1>Spatial Mixes</h1>
      <p class="subtitle">Experience music in three dimensions</p>
   </header>

   {#if loading}
      <div class="loading">
         <div class="spinner"></div>
         <p>Loading songs...</p>
      </div>
   {:else if error}
      <div class="error-box">
         <p>⚠️ {error}</p>
         <a href="/" class="btn">← Back to Home</a>
      </div>
   {:else}
      <!-- Featured Demos Section -->
      {#if featuredSongs.length > 0}
         <section class="featured-section">
            <h2>🌟 Featured Experiences</h2>
            <div class="featured-grid">
               {#each featuredSongs as song}
                  <a href="/songs/{song._id}" class="featured-card">
                     <div class="card-content">
                        <h3>{song.title}</h3>
                        <p class="artist">{song.artist}</p>
                        {#if song.album}
                           <p class="album">{song.album}</p>
                        {/if}
                        <div class="stem-count">
                           🎵 {song.stems?.length || 0} stems
                        </div>
                     </div>
                     <div class="play-overlay">
                        <div class="play-button">▶️</div>
                     </div>
                  </a>
               {/each}
            </div>
         </section>
      {/if}

      <!-- All Songs Section -->
      <section class="all-songs-section">
         <div class="section-header">
            <h2>All Spatial Mixes</h2>
            <a href="/upload" class="btn btn-create">+ Create New</a>
         </div>

         {#if songs.length === 0}
            <div class="empty-state">
               <div class="empty-icon">🎵</div>
               <h3>No songs yet</h3>
               <p>Be the first to create a spatial mix!</p>
               <a href="/upload" class="btn btn-primary">Create Your First Song</a>
            </div>
         {:else}
            <div class="songs-grid">
               {#each songs as song}
                  <div class="song-card">
                     <div class="card-header">
                        <h3>{song.title}</h3>
                        <p class="artist">{song.artist}</p>
                     </div>

                     {#if song.album || song.year}
                        <p class="meta">
                           {song.album || ""}{song.year ? ` (${song.year})` : ""}
                        </p>
                     {/if}

                     <div class="card-footer">
                        <span class="stem-badge">
                           {song.stems?.length || 0} stems
                        </span>

                        <div class="card-actions">
                           <a href="/songs/{song._id}" class="btn-icon" title="Play"> ▶️ </a>
                           <a href="/songs/{song._id}/edit" class="btn-icon" title="Edit"> ✏️ </a>
                        </div>
                     </div>
                  </div>
               {/each}
            </div>
         {/if}
      </section>
   {/if}
</div>

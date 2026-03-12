<!-- client/src/routes/songs/[id]/edit/+page.svelte -->

<script lang="ts">
   import "./edit.css";
   import { page } from "$app/stores";
   import { onMount } from "svelte";
   import MapEditor from "$lib/components/MapEditor.svelte";
   import type { SongDTO } from "@audio-xr/shared";
   import type { PageData } from './$types';
   import { API_URL } from "$lib/api";

   export let data: PageData;

   $: session = data.session;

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
      {#if !session}
         <div style="background: #667eea; color: white; padding: 0.5rem; text-align: center; font-size: 0.9rem;">
            <a href="/auth/signin" style="color: white; text-decoration: underline;">Sign in</a> to create your own mixes
         </div>
      {/if}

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
            {#if !session || (session && song.userId && session.user?.id !== song.userId)}
               <div style="background: rgba(26, 26, 26, 0.6); border: 1px solid #333; border-radius: 8px; padding: 1rem 1.5rem; max-width: 240px;">
                  <p style="color: #aaa; font-size: 0.85rem; line-height: 1.5; margin: 0;">
                     {#if !session}
                        Sign in to save your changes.
                     {:else}
                        You may edit another artist's work but changes will not be saved.
                     {/if}
                  </p>
               </div>
            {/if}
         </div>
      </header>

      <div class="editor-container">
         <MapEditor songId={song._id} onStemCountChange={handleStemCountChange} session={session} isOwner={session?.user?.id === song.userId} />
      </div>
   {/if}
</div>

<!-- client/src/routes/my-work/+page.svelte -->

<script lang="ts">
   import { onMount } from "svelte";
   import type { SongDTO } from "@audio-xr/shared";
   import { API_URL } from "$lib/api";
   import type { PageData } from './$types';

   export let data: PageData;

   $: session = data.session;

   let songs: SongDTO[] = [];
   let loading = true;
   let error = "";
   let sortBy: 'title' | 'createdAt' | 'stems' = 'createdAt';
   let sortOrder: 'asc' | 'desc' = 'desc';
   let searchQuery = "";

   // Redirect if not logged in
   $: if (!loading && !session) {
      window.location.href = '/auth/signin?callbackUrl=/my-work';
   }

   onMount(async () => {
      if (!session) {
         loading = false;
         return;
      }

      console.log('My Work - Current user ID:', session.user?.id);

      try {
         const res = await fetch(`${API_URL}/api/songs`, {
            headers: {
               'X-User-Id': session.user?.id || '',
               'X-User-Email': session.user?.email || ''
            }
         });

         if (!res.ok) {
            throw new Error("Failed to load songs");
         }

         const allSongs = await res.json();
         console.log('All songs:', allSongs);
         console.log('Songs with userId:', allSongs.map((s: SongDTO) => ({ title: s.title, userId: s.userId })));

         // Filter to only user's songs
         songs = allSongs.filter((s: SongDTO) => s.userId === session.user?.id);
         console.log('Filtered to user songs:', songs.length);
         loading = false;
      } catch (e: any) {
         error = e.message || "Failed to load songs";
         loading = false;
      }
   });

   async function deleteSong(songId: string, title: string) {
      if (!confirm(`Delete "${title}"? This cannot be undone.`)) return;

      try {
         const res = await fetch(`${API_URL}/api/songs/${songId}`, {
            method: 'DELETE',
            headers: {
               'X-User-Id': session?.user?.id || '',
               'X-User-Email': session?.user?.email || ''
            }
         });

         if (!res.ok) throw new Error("Failed to delete song");

         songs = songs.filter(s => s._id !== songId);
      } catch (e: any) {
         alert(`Error deleting song: ${e.message}`);
      }
   }

   $: filteredSongs = songs.filter(song => {
      if (!searchQuery) return true;
      const query = searchQuery.toLowerCase();
      return (
         song.title.toLowerCase().includes(query) ||
         song.artist.toLowerCase().includes(query) ||
         song.album?.toLowerCase().includes(query)
      );
   });

   $: sortedSongs = [...filteredSongs].sort((a, b) => {
      let comparison = 0;

      if (sortBy === 'title') {
         comparison = a.title.localeCompare(b.title);
      } else if (sortBy === 'createdAt') {
         comparison = new Date(a.createdAt).getTime() - new Date(b.createdAt).getTime();
      } else if (sortBy === 'stems') {
         comparison = (a.stems?.length || 0) - (b.stems?.length || 0);
      }

      return sortOrder === 'asc' ? comparison : -comparison;
   });

   function formatDate(dateStr: string) {
      const date = new Date(dateStr);
      return date.toLocaleDateString('en-US', { month: 'short', day: 'numeric', year: 'numeric' });
   }
</script>

<svelte:head>
   <title>My Work - Audio-XR</title>
</svelte:head>

<div class="my-work-page">
   <header class="page-header">
      <h1>My Work</h1>
      <p class="subtitle">Manage your spatial mixes</p>
   </header>

   {#if loading}
      <div class="loading">
         <div class="spinner"></div>
         <p>Loading your songs...</p>
      </div>
   {:else if error}
      <div class="error-box">
         <p>⚠️ {error}</p>
      </div>
   {:else}
      <div class="controls-bar">
         <div class="search-box">
            <input
               type="text"
               placeholder="Search your songs..."
               bind:value={searchQuery}
               class="search-input"
            />
         </div>

         <div class="sort-controls">
            <label>
               Sort by:
               <select bind:value={sortBy} class="sort-select">
                  <option value="createdAt">Date Created</option>
                  <option value="title">Title</option>
                  <option value="stems">Stem Count</option>
               </select>
            </label>
            <button
               class="sort-order-btn"
               on:click={() => sortOrder = sortOrder === 'asc' ? 'desc' : 'asc'}
               title={sortOrder === 'asc' ? 'Ascending' : 'Descending'}
            >
               {sortOrder === 'asc' ? '↑' : '↓'}
            </button>
         </div>
      </div>

      {#if sortedSongs.length === 0}
         <div class="empty-state">
            {#if searchQuery}
               <div class="empty-icon">🔍</div>
               <h3>No songs found</h3>
               <p>Try a different search term</p>
            {:else}
               <div class="empty-icon">🎵</div>
               <h3>No songs yet</h3>
               <p>Create your first spatial mix to get started</p>
               <a href="/upload" class="btn btn-primary">Create Your First Song</a>
            {/if}
         </div>
      {:else}
         <div class="songs-table">
            <div class="table-header">
               <div class="col-title">Title</div>
               <div class="col-artist">Artist</div>
               <div class="col-stems">Stems</div>
               <div class="col-date">Created</div>
               <div class="col-actions">Actions</div>
            </div>
            {#each sortedSongs as song}
               <div class="table-row">
                  <div class="col-title">
                     <a href="/songs/{song._id}/edit" class="song-title">{song.title}</a>
                  </div>
                  <div class="col-artist">{song.artist}</div>
                  <div class="col-stems">{song.stems?.length || 0}</div>
                  <div class="col-date">{formatDate(song.createdAt)}</div>
                  <div class="col-actions">
                     <a href="/songs/{song._id}/edit" class="btn-icon" title="Edit">✏️</a>
                     <button
                        class="btn-icon btn-delete"
                        title="Delete"
                        on:click={() => deleteSong(song._id, song.title)}
                     >
                        🗑️
                     </button>
                  </div>
               </div>
            {/each}
         </div>
      {/if}
   {/if}
</div>

<style>
   .my-work-page {
      max-width: 1200px;
      margin: 0 auto;
      padding: 2rem;
   }

   .page-header {
      text-align: center;
      margin-bottom: 3rem;
   }

   .page-header h1 {
      font-size: 3rem;
      background: linear-gradient(135deg, #667eea 0%, #764ba2 100%);
      -webkit-background-clip: text;
      -webkit-text-fill-color: transparent;
      margin: 0 0 0.5rem 0;
   }

   .subtitle {
      color: #aaa;
      font-size: 1.1rem;
      margin: 0;
   }

   .loading {
      display: flex;
      flex-direction: column;
      align-items: center;
      justify-content: center;
      min-height: 400px;
      gap: 1rem;
   }

   .spinner {
      width: 50px;
      height: 50px;
      border: 4px solid #333;
      border-top-color: #8de1ec;
      border-radius: 50%;
      animation: spin 1s linear infinite;
   }

   @keyframes spin {
      to { transform: rotate(360deg); }
   }

   .loading p {
      color: #888;
      font-size: 1.1rem;
   }

   .error-box {
      background: rgba(255, 107, 107, 0.1);
      border: 2px solid #ff6b6b;
      border-radius: 12px;
      padding: 2rem;
      text-align: center;
      max-width: 500px;
      margin: 4rem auto;
      color: #ff6b6b;
   }

   .controls-bar {
      display: flex;
      justify-content: space-between;
      align-items: center;
      margin-bottom: 2rem;
      gap: 1rem;
      flex-wrap: wrap;
   }

   .search-box {
      flex: 1;
      min-width: 250px;
   }

   .search-input {
      width: 100%;
      padding: 0.75rem 1rem;
      background: rgba(26, 26, 26, 0.6);
      border: 1px solid #333;
      border-radius: 8px;
      color: #ccc;
      font-size: 1rem;
   }

   .search-input:focus {
      outline: none;
      border-color: #667eea;
   }

   .sort-controls {
      display: flex;
      gap: 0.5rem;
      align-items: center;
   }

   .sort-controls label {
      color: #aaa;
      font-size: 0.9rem;
      display: flex;
      align-items: center;
      gap: 0.5rem;
   }

   .sort-select {
      padding: 0.5rem;
      background: rgba(26, 26, 26, 0.6);
      border: 1px solid #333;
      border-radius: 6px;
      color: #ccc;
      cursor: pointer;
   }

   .sort-select:focus {
      outline: none;
      border-color: #667eea;
   }

   .sort-order-btn {
      width: 40px;
      height: 40px;
      background: rgba(26, 26, 26, 0.6);
      border: 1px solid #333;
      border-radius: 6px;
      color: #8de1ec;
      font-size: 1.2rem;
      cursor: pointer;
      transition: all 0.2s;
   }

   .sort-order-btn:hover {
      border-color: #667eea;
      background: rgba(102, 126, 234, 0.2);
   }

   .empty-state {
      text-align: center;
      padding: 4rem 2rem;
   }

   .empty-icon {
      font-size: 4rem;
      margin-bottom: 1rem;
   }

   .empty-state h3 {
      color: #8de1ec;
      margin: 0 0 0.5rem 0;
   }

   .empty-state p {
      color: #888;
      margin: 0 0 2rem 0;
   }

   .btn {
      padding: 0.75rem 1.5rem;
      border: none;
      border-radius: 8px;
      font-size: 1rem;
      cursor: pointer;
      text-decoration: none;
      display: inline-block;
      transition: all 0.2s;
   }

   .btn-primary {
      background: linear-gradient(135deg, #667eea 0%, #764ba2 100%);
      color: white;
   }

   .btn-primary:hover {
      transform: translateY(-2px);
      box-shadow: 0 4px 12px rgba(102, 126, 234, 0.4);
   }

   .songs-table {
      background: rgba(0, 0, 0, 0.3);
      border: 1px solid #333;
      border-radius: 12px;
      overflow: hidden;
   }

   .table-header {
      display: grid;
      grid-template-columns: 2fr 1.5fr 0.8fr 1fr 1fr;
      gap: 1rem;
      padding: 1rem 1.5rem;
      background: rgba(26, 26, 26, 0.6);
      border-bottom: 1px solid #333;
      font-weight: 600;
      color: #8de1ec;
      font-size: 0.9rem;
   }

   .table-row {
      display: grid;
      grid-template-columns: 2fr 1.5fr 0.8fr 1fr 1fr;
      gap: 1rem;
      padding: 1.25rem 1.5rem;
      border-bottom: 1px solid #222;
      align-items: center;
      transition: background 0.2s;
   }

   .table-row:hover {
      background: rgba(102, 126, 234, 0.1);
   }

   .table-row:last-child {
      border-bottom: none;
   }

   .song-title {
      color: #ccc;
      text-decoration: none;
      font-weight: 500;
      transition: color 0.2s;
   }

   .song-title:hover {
      color: #8de1ec;
   }

   .col-artist {
      color: #aaa;
   }

   .col-stems {
      color: #ccc;
   }

   .col-date {
      color: #888;
      font-size: 0.9rem;
   }

   .col-actions {
      display: flex;
      gap: 0.5rem;
      justify-content: flex-end;
   }

   .btn-icon {
      background: none;
      border: none;
      font-size: 1.2rem;
      cursor: pointer;
      padding: 0.25rem 0.5rem;
      opacity: 0.7;
      transition: all 0.2s;
      text-decoration: none;
   }

   .btn-icon:hover {
      opacity: 1;
      transform: scale(1.1);
   }

   .btn-delete:hover {
      filter: brightness(1.5);
   }

   @media (max-width: 768px) {
      .table-header,
      .table-row {
         grid-template-columns: 1fr;
      }

      .table-header {
         display: none;
      }

      .table-row {
         padding: 1rem;
      }

      .col-title::before {
         content: 'Title: ';
         font-weight: 600;
         color: #8de1ec;
      }

      .col-artist::before {
         content: 'Artist: ';
         font-weight: 600;
         color: #8de1ec;
      }

      .col-stems::before {
         content: 'Stems: ';
         font-weight: 600;
         color: #8de1ec;
      }

      .col-date::before {
         content: 'Created: ';
         font-weight: 600;
         color: #8de1ec;
      }

      .col-actions {
         justify-content: flex-start;
         margin-top: 0.5rem;
      }
   }
</style>

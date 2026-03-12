<script lang="ts">
   import "./upload-song-form.css";
   import { goto } from "$app/navigation";
   import { API_URL } from "$lib/api";
   import type { Session } from "@auth/core/types";

   export let open = false;
   export let onClose: () => void;
   export let session: Session | null = null;

   let saving = false;
   let error = "";

   let songData = {
      title: "",
      artist: "",
      album: "",
      year: new Date().getFullYear(),
   };

   const close = () => {
      open = false;
      songData = {
         title: "",
         artist: "",
         album: "",
         year: new Date().getFullYear(),
      };
      onClose();
   };

   const onKey = (e: KeyboardEvent) => {
      if (e.key === "Escape") close();
   };

   async function createSong() {
      saving = true;
      error = "";

      try {
         // Build headers with user info if authenticated
         const headers: Record<string, string> = {
            "Content-Type": "application/json"
         };

         if (session?.user) {
            headers["X-User-Id"] = session.user.id || '';
            headers["X-User-Email"] = session.user.email || '';
         }

         const res = await fetch(`${API_URL}/api/songs`, {
            method: "POST",
            headers,
            body: JSON.stringify(songData),
         });

         if (!res.ok) {
            const msg = await res.json().catch(() => ({}));
            throw new Error(msg.error || "Failed to create song");
         }

         const newSong = await res.json();

         // Redirect to map editor
         await goto(`/songs/${newSong._id}/edit`);
      } catch (e: any) {
         error = e.message || "Save failed";
      } finally {
         saving = false;
      }
   }
</script>

{#if open}
   <div class="backdrop" on:click|self={close} on:keydown={onKey} tabindex="-1" role="button" aria-label="Close dialog">
      <div class="modal" role="dialog" aria-modal="true" aria-label="Upload new song">
         <h2>🎵 Upload New Song</h2>

         <form class="form" on:submit|preventDefault={createSong}>
            <label class="field">
               <span class="label">Song Title *</span>
               <input class="input" bind:value={songData.title} placeholder="Song Title" required />
            </label>

            <label class="field">
               <span class="label">Artist *</span>
               <input class="input" bind:value={songData.artist} placeholder="Artist Name" required />
            </label>

            <label class="field">
               <span class="label">Album</span>
               <input class="input" bind:value={songData.album} placeholder="Album Name (optional)" />
            </label>

            <label class="field">
               <span class="label">Year</span>
               <input class="input" type="number" bind:value={songData.year} min="1900" max="2100" />
            </label>

            {#if error}
               <p class="error">{error}</p>
            {/if}

            <div class="button-group">
               <button class="btn btn-primary" type="submit" disabled={saving}>
                  {saving ? "Creating…" : "Create & Add Stems →"}
               </button>
               <button class="btn btn-secondary" type="button" on:click={close}> Cancel </button>
            </div>
         </form>
      </div>
   </div>
{/if}

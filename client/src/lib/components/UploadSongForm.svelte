<script lang="ts">
   import "./upload-song-form.css";
   import { goto } from "$app/navigation";

   export let open = false;
   export let onClose: () => void;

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
         const res = await fetch("http://localhost:3001/api/songs", {
            method: "POST",
            headers: { "Content-Type": "application/json" },
            body: JSON.stringify(songData),
         });

         if (!res.ok) {
            const msg = await res.json().catch(() => ({}));
            throw new Error(msg.error || "Failed to create song");
         }

         const newSong = await res.json();
         console.log("Created song:", newSong);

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
               <input class="input" bind:value={songData.title} placeholder="When You Go Quiet" required />
            </label>

            <label class="field">
               <span class="label">Artist *</span>
               <input class="input" bind:value={songData.artist} placeholder="Guster" required />
            </label>

            <label class="field">
               <span class="label">Album</span>
               <input class="input" bind:value={songData.album} placeholder="Look Alive" />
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

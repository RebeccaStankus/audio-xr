<script lang="ts">
   import "./page.css";
   import type { PageData } from './$types';

   export let data: PageData;

   $: session = data.session;
</script>

<svelte:head>
   <link rel="icon" type="image/svg+xml" href="/favicon.svg" />
   <link rel="shortcut icon" href="/favicon.ico" />
</svelte:head>

<header class="top-nav">
   <div class="top-nav-container">
      <h1 class="site-title">Audio-XR</h1>
      <nav class="nav-links">
         <a href="/" class="nav-link">What is Audio XR?</a>
         <a href="/songs" class="nav-link">Songs</a>
         {#if session}
            <a href="/my-work" class="nav-link">My Work</a>
         {/if}
         <a href="/upload" class="nav-link">Upload</a>
         {#if session}
            <a href="/auth/signout" class="nav-link">Sign Out</a>
         {:else}
            <a href="/auth/signin" class="nav-link">Sign In</a>
         {/if}
      </nav>
   </div>
</header>

<main class="page-content">
   <slot />
</main>

<footer class="site-footer">
   <p>&copy; {new Date().getFullYear()} Rebecca Stankus - Audio-XR. All rights reserved.</p>
</footer>

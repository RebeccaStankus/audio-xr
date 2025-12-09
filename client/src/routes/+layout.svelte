<script>
   import "./page.css";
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
         <a href="/upload" class="nav-link">Upload</a>
      </nav>
   </div>
</header>

<main class="page-content">
   <slot />
</main>

<footer class="site-footer">
   <p>&copy; {new Date().getFullYear()} Rebecca Stankus - Audio-XR. All rights reserved.</p>
</footer>

<script lang="ts">
	import { signIn } from "@auth/sveltekit/client"

	let loading = false

	async function handleGoogleAuth() {
		loading = true
		await signIn('google', { callbackUrl: '/songs' })
	}
</script>

<div class="auth-container">
	<div class="auth-card">
		<h1>Audio XR</h1>
		<p class="subtitle">Sign in to continue</p>

		<button on:click={handleGoogleAuth} class="google-btn" disabled={loading}>
			<svg width="18" height="18" xmlns="http://www.w3.org/2000/svg">
				<g fill="none" fill-rule="evenodd">
					<path d="M17.6 9.2l-.1-1.8H9v3.4h4.8C13.6 12 13 13 12 13.6v2.2h3a8.8 8.8 0 0 0 2.6-6.6z" fill="#4285F4"/>
					<path d="M9 18c2.4 0 4.5-.8 6-2.2l-3-2.2a5.4 5.4 0 0 1-8-2.9H1V13a9 9 0 0 0 8 5z" fill="#34A853"/>
					<path d="M4 10.7a5.4 5.4 0 0 1 0-3.4V5H1a9 9 0 0 0 0 8l3-2.3z" fill="#FBBC05"/>
					<path d="M9 3.6c1.3 0 2.5.4 3.4 1.3L15 2.3A9 9 0 0 0 1 5l3 2.4a5.4 5.4 0 0 1 5-3.7z" fill="#EA4335"/>
				</g>
			</svg>
			{loading ? 'Signing in...' : 'Continue with Google'}
		</button>
	</div>
</div>

<style>
	.auth-container {
		min-height: 100vh;
		display: flex;
		align-items: center;
		justify-content: center;
		background: linear-gradient(135deg, #667eea 0%, #764ba2 100%);
		padding: 1rem;
	}

	.auth-card {
		background: white;
		border-radius: 12px;
		padding: 2rem;
		max-width: 420px;
		width: 100%;
		box-shadow: 0 10px 40px rgba(0, 0, 0, 0.2);
	}

	h1 {
		font-size: 2rem;
		margin: 0 0 0.5rem;
		color: #333;
		text-align: center;
	}

	.subtitle {
		color: #666;
		text-align: center;
		margin: 0 0 2rem;
	}

	.google-btn {
		width: 100%;
		padding: 0.75rem;
		border: 1px solid #ddd;
		background: white;
		border-radius: 6px;
		display: flex;
		align-items: center;
		justify-content: center;
		gap: 0.75rem;
		font-size: 0.95rem;
		font-weight: 500;
		cursor: pointer;
		transition: background 0.2s;
	}

	.google-btn:hover:not(:disabled) {
		background: #f8f8f8;
	}

	.google-btn:disabled {
		opacity: 0.6;
		cursor: not-allowed;
	}
</style>

<script lang="ts">
     import { signIn } from "@auth/sveltekit/client"
     import { goto } from "$app/navigation"
     import { API_URL } from "$lib/api"

     let mode: 'signin' | 'signup' = 'signin'
     let email = ''
     let password = ''
     let name = ''
     let phoneNumber = ''
     let error = ''
     let loading = false

     async function handleCredentialsAuth() {
          loading = true
          error = ''

          try {
               if (mode === 'signup') {
                    // Register new user
                    const res = await fetch(`${API_URL}/api/users/register`, {
                         method: 'POST',
                         headers: { 'Content-Type': 'application/json' },
                         body: JSON.stringify({ email, password, name, phoneNumber })
                    })

                    const data = await res.json()

                    if (!res.ok) {
                         error = data.error || 'Registration failed'
                         loading = false
                         return
                    }
               }

               // Sign in with credentials
               const result = await signIn('credentials', {
                    email,
                    password,
                    redirect: false
               })

               if (result?.error) {
                    error = 'Invalid email or password'
               } else {
                    goto('/songs')
               }
          } catch (err: any) {
               error = err.message || 'Authentication failed'
          } finally {
               loading = false
          }
     }

     async function handleGoogleAuth() {
          await signIn('google', { callbackUrl: '/songs' })
     }
</script>

<div class="auth-container">
     <div class="auth-card">
          <h1>Audio XR</h1>
          <p class="subtitle">{mode === 'signin' ? 'Sign in to continue' : 'Create your account'}</p>

          {#if error}
               <div class="error">{error}</div>
          {/if}

          <button on:click={handleGoogleAuth} class="google-btn" disabled={loading}>
               <svg width="18" height="18" xmlns="http://www.w3.org/2000/svg">
                    <g fill="none" fill-rule="evenodd">
                         <path d="M17.6 9.2l-.1-1.8H9v3.4h4.8C13.6 12 13 13 12 13.6v2.2h3a8.8 8.8 0 0 0 2.6-6.6z" fill="#4285F4"/>
                         <path d="M9 18c2.4 0 4.5-.8 6-2.2l-3-2.2a5.4 5.4 0 0 1-8-2.9H1V13a9 9 0 0 0 8 5z" fill="#34A853"/>
                         <path d="M4 10.7a5.4 5.4 0 0 1 0-3.4V5H1a9 9 0 0 0 0 8l3-2.3z" fill="#FBBC05"/>
                         <path d="M9 3.6c1.3 0 2.5.4 3.4 1.3L15 2.3A9 9 0 0 0 1 5l3 2.4a5.4 5.4 0 0 1 5-3.7z" fill="#EA4335"/>
                    </g>
               </svg>
               Continue with Google
          </button>

          <div class="divider">
               <span>or</span>
          </div>

          <form on:submit|preventDefault={handleCredentialsAuth}>
               {#if mode === 'signup'}
                    <div class="form-group">
                         <label for="name">Name</label>
                         <input
                              id="name"
                              type="text"
                              bind:value={name}
                              placeholder="Your name"
                         />
                    </div>
               {/if}

               <div class="form-group">
                    <label for="email">Email</label>
                    <input
                         id="email"
                         type="email"
                         bind:value={email}
                         required
                         placeholder="you@example.com"
                    />
               </div>

               <div class="form-group">
                    <label for="password">Password</label>
                    <input
                         id="password"
                         type="password"
                         bind:value={password}
                         required
                         minlength="6"
                         placeholder="••••••••"
                    />
               </div>

               {#if mode === 'signup'}
                    <div class="form-group">
                         <label for="phone">Phone Number (for account recovery)</label>
                         <input
                              id="phone"
                              type="tel"
                              bind:value={phoneNumber}
                              placeholder="+1234567890"
                         />
                         <small>Optional, but recommended for password recovery</small>
                    </div>
               {/if}

               <button type="submit" class="submit-btn" disabled={loading}>
                    {loading ? 'Loading...' : mode === 'signin' ? 'Sign In' : 'Create Account'}
               </button>
          </form>

          <div class="toggle-mode">
               {#if mode === 'signin'}
                    <p>Don't have an account? <button on:click={() => mode = 'signup'}>Sign up</button></p>
               {:else}
                    <p>Already have an account? <button on:click={() => mode = 'signin'}>Sign in</button></p>
               {/if}
          </div>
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

     .error {
          background: #fee;
          color: #c33;
          padding: 0.75rem;
          border-radius: 6px;
          margin-bottom: 1rem;
          font-size: 0.9rem;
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

     .divider {
          display: flex;
          align-items: center;
          margin: 1.5rem 0;
          color: #999;
          font-size: 0.9rem;
     }

     .divider::before,
     .divider::after {
          content: '';
          flex: 1;
          height: 1px;
          background: #ddd;
     }

     .divider span {
          padding: 0 1rem;
     }

     .form-group {
          margin-bottom: 1rem;
     }

     label {
          display: block;
          margin-bottom: 0.5rem;
          font-weight: 500;
          color: #333;
          font-size: 0.9rem;
     }

     input {
          width: 100%;
          padding: 0.75rem;
          border: 1px solid #ddd;
          border-radius: 6px;
          font-size: 0.95rem;
          box-sizing: border-box;
          transition: border-color 0.2s;
     }

     input:focus {
          outline: none;
          border-color: #667eea;
     }

     small {
          display: block;
          margin-top: 0.25rem;
          color: #666;
          font-size: 0.8rem;
     }

     .submit-btn {
          width: 100%;
          padding: 0.75rem;
          background: #667eea;
          color: white;
          border: none;
          border-radius: 6px;
          font-size: 0.95rem;
          font-weight: 600;
          cursor: pointer;
          transition: background 0.2s;
          margin-top: 0.5rem;
     }

     .submit-btn:hover:not(:disabled) {
          background: #5568d3;
     }

     .submit-btn:disabled {
          opacity: 0.6;
          cursor: not-allowed;
     }

     .toggle-mode {
          margin-top: 1.5rem;
          text-align: center;
          font-size: 0.9rem;
          color: #666;
     }

     .toggle-mode button {
          background: none;
          border: none;
          color: #667eea;
          font-weight: 600;
          cursor: pointer;
          padding: 0;
          text-decoration: underline;
     }

     .toggle-mode button:hover {
          color: #5568d3;
     }
</style>

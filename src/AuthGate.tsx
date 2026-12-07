
import { useEffect, useState, type FormEvent } from 'react'
import App from './App'
import './AuthGate.css'

const API_URL = import.meta.env.VITE_API_URL || 'http://localhost:8788'

type AuthUser = {
  id?: string
  name: string
  username?: string
  email: string
}

type AuthResponse = {
  user?: AuthUser
  message?: string
  error?: {
    message?: string
  }
}

type AuthMode = 'login' | 'register'

function AuthGate() {
  const [user, setUser] = useState<AuthUser | null>(null)
  const [mode, setMode] = useState<AuthMode>('login')
  const [loading, setLoading] = useState(true)
  const [submitting, setSubmitting] = useState(false)
  const [error, setError] = useState('')

  const [name, setName] = useState('')
  const [username, setUsername] = useState('')
  const [identifier, setIdentifier] = useState('')
  const [email, setEmail] = useState('')
  const [password, setPassword] = useState('')

  async function checkSession() {
    try {
      const response = await fetch(`${API_URL}/api/auth/get-session`, {
        method: 'GET',
        credentials: 'include',
      })

      if (!response.ok) {
        setUser(null)
        return
      }

      const data = await response.json() as AuthResponse | null
      setUser(data?.user ?? null)
    } catch {
      setUser(null)
      setError(
        'No pudimos conectar con POUMI. Verificá que el servidor esté iniciado.'
      )
    } finally {
      setLoading(false)
    }
  }

  useEffect(() => {
    void checkSession()
  }, [])

  async function handleSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault()
    setError('')
    setSubmitting(true)

    const isRegister = mode === 'register'
    const cleanIdentifier = identifier.trim()
    const isEmail = cleanIdentifier.includes('@')

    let endpoint: string
    let body: Record<string, string>

    if (isRegister) {
      endpoint = '/api/auth/sign-up/email'

      body = {
        name: name.trim(),
        username: username.trim().toLowerCase(),
        email: email.trim().toLowerCase(),
        password,
      }
    } else if (isEmail) {
      endpoint = '/api/auth/sign-in/email'

      body = {
        email: cleanIdentifier.toLowerCase(),
        password,
      }
    } else {
      endpoint = '/api/auth/sign-in/username'

      body = {
        username: cleanIdentifier.toLowerCase(),
        password,
      }
    }

    try {
      const response = await fetch(`${API_URL}${endpoint}`, {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
        },
        credentials: 'include',
        body: JSON.stringify(body),
      })

      const data = await response.json() as AuthResponse

      if (!response.ok || data.error) {
        throw new Error(
          data.error?.message ||
          data.message ||
          'No se pudo completar la operación.'
        )
      }

      await checkSession()

    } catch (err) {
      setError(
        err instanceof Error
          ? err.message
          : 'Ocurrió un error. Intentá nuevamente.'
      )
    } finally {
      setSubmitting(false)
    }
  }

  async function handleLogout() {
    try {
      await fetch(`${API_URL}/api/auth/sign-out`, {
        method: 'POST',
        credentials: 'include',
      })
    } finally {
      setUser(null)
      setPassword('')
      setIdentifier('')
      setMode('login')
      setError('')
    }
  }

  function changeMode(nextMode: AuthMode) {
    setMode(nextMode)
    setError('')
    setPassword('')
    setIdentifier('')
  }

  if (loading) {
    return (
      <div className="auth-loading">
        <span className="auth-logo">poumi<span>.</span></span>
        <p>Preparando tu espacio...</p>
      </div>
    )
  }

  if (user) {
    return (
      <div className="authenticated-shell">
        <div className="auth-user-bar">
          <span>
            Sesión iniciada como{' '}
            <strong>{user.username || user.name || user.email}</strong>
          </span>

          <button type="button" onClick={handleLogout}>
            Cerrar sesión
          </button>
        </div>

        <App />
      </div>
    )
  }

  return (
    <main className="auth-page">
      <section className="auth-card">
        <div className="auth-brand">
          <h1>poumi<span>.</span></h1>
          <p>GESTIÓN</p>
        </div>

        <div className="auth-heading">
          <p className="auth-eyebrow">TU ESPACIO DE TRABAJO</p>

          <h2>
            {mode === 'login'
              ? 'Qué bueno tenerte de vuelta'
              : 'Creá tu cuenta'}
          </h2>

          <p>
            {mode === 'login'
              ? 'Ingresá para continuar con POUMI.'
              : 'Empezá a organizar tu pequeño refugio dulce.'}
          </p>
        </div>

        <form className="auth-form" onSubmit={handleSubmit}>
          {mode === 'register' && (
            <>
              <label>
                Nombre
                <input
                  type="text"
                  value={name}
                  onChange={(event) => setName(event.target.value)}
                  placeholder="Tu nombre"
                  autoComplete="name"
                  required
                />
              </label>

              <label>
                Username
                <input
                  type="text"
                  value={username}
                  onChange={(event) => setUsername(event.target.value)}
                  placeholder="Ej: ramavelasco"
                  autoComplete="username"
                  minLength={3}
                  maxLength={30}
                  required
                />
              </label>

              <label>
                Correo electrónico
                <input
                  type="email"
                  value={email}
                  onChange={(event) => setEmail(event.target.value)}
                  placeholder="tu@correo.com"
                  autoComplete="email"
                  required
                />
              </label>
            </>
          )}

          {mode === 'login' && (
            <label>
              Usuario o correo electrónico
              <input
                type="text"
                value={identifier}
                onChange={(event) => setIdentifier(event.target.value)}
                placeholder="Tu username o tu correo"
                autoComplete="username"
                required
              />
            </label>
          )}

          <label>
            Contraseña
            <input
              type="password"
              value={password}
              onChange={(event) => setPassword(event.target.value)}
              placeholder="Tu contraseña"
              autoComplete={
                mode === 'login' ? 'current-password' : 'new-password'
              }
              minLength={8}
              required
            />
          </label>

          {error && (
            <p className="auth-error" role="alert">
              {error}
            </p>
          )}

          <button
            className="auth-submit"
            type="submit"
            disabled={submitting}
          >
            {submitting
              ? 'Un momento...'
              : mode === 'login'
                ? 'Iniciar sesión'
                : 'Crear mi cuenta'}
          </button>
        </form>

        <div className="auth-switch">
          {mode === 'login' ? (
            <>
              ¿Todavía no tenés una cuenta?{' '}
              <button
                type="button"
                onClick={() => changeMode('register')}
              >
                Registrate
              </button>
            </>
          ) : (
            <>
              ¿Ya tenés una cuenta?{' '}
              <button
                type="button"
                onClick={() => changeMode('login')}
              >
                Iniciá sesión
              </button>
            </>
          )}
        </div>

        <p className="auth-footer">Un pequeño refugio dulce.</p>
      </section>
    </main>
  )
}

export default AuthGate

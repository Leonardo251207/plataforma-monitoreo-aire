import { useState, type FormEvent } from 'react';
import { Wind } from 'lucide-react';
import { useAuth } from '../auth/AuthContext';

export default function LoginPage() {
  const { login } = useAuth();
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);

  const submit = async (e: FormEvent) => {
    e.preventDefault();
    setBusy(true); setError('');
    try { await login(email, password); }
    catch (err) { setError(err instanceof Error ? err.message : 'Error al iniciar sesión'); }
    finally { setBusy(false); }
  };

  return (
    <div className="center">
      <form className="login" onSubmit={submit}>
        <span className="brand big"><Wind size={22} /> AireMX</span>
        <h1>Iniciar sesión</h1>
        <p className="muted">Monitoreo de la calidad del aire</p>
        <label>Correo electrónico
          <input type="email" value={email} onChange={(e) => setEmail(e.target.value)} placeholder="usuario@aire.local" required />
        </label>
        <label>Contraseña
          <input type="password" value={password} onChange={(e) => setPassword(e.target.value)} required />
        </label>
        {error && <div className="error">{error}</div>}
        <button className="primary" disabled={busy}>{busy ? 'Entrando…' : 'Entrar'}</button>
      </form>
    </div>
  );
}

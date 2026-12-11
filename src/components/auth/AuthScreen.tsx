import { useState } from 'react';
import {
  Box,
  Building2,
  Eye,
  EyeOff,
  KeyRound,
  Loader2,
  LogIn,
  ShieldCheck,
  User,
  UserPlus,
} from 'lucide-react';
import { api } from '../../api/client';
import type { AuthUser } from '../../types/sheep';

interface AuthScreenProps {
  setupRequired: boolean;
  pinRequired: boolean;
  rememberedUsername?: string;
  onAuthenticated: (user: AuthUser | null) => void;
}

export function AuthScreen({
  setupRequired,
  pinRequired,
  rememberedUsername = '',
  onAuthenticated,
}: AuthScreenProps) {
  const initialUsername = setupRequired
    ? ''
    : localStorage.getItem('akkor_remembered_username') || rememberedUsername || '';

  const [mode, setMode] = useState<'login' | 'register'>(setupRequired ? 'register' : 'login');
  const [username, setUsername] = useState(initialUsername);
  const [password, setPassword] = useState('');
  const [confirmPassword, setConfirmPassword] = useState('');
  const [displayName, setDisplayName] = useState('');
  const [farmName, setFarmName] = useState('');
  const [pin, setPin] = useState('');
  const [showPassword, setShowPassword] = useState(false);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setError(null);

    if (pinRequired) {
      if (!pin.trim()) return;
      setLoading(true);
      try {
        const res = await api.loginPin(pin.trim());
        onAuthenticated(res.user ?? null);
      } catch (err) {
        setError(err instanceof Error ? err.message : 'Giriş başarısız.');
      } finally {
        setLoading(false);
      }
      return;
    }

    if (mode === 'register') {
      if (username.trim().length < 3) {
        setError('Kullanıcı adı en az 3 karakter olmalıdır.');
        return;
      }
      if (password.length < 4) {
        setError('Şifre en az 4 karakter olmalıdır.');
        return;
      }
      if (password !== confirmPassword) {
        setError('Şifreler birbiriyle eşleşmiyor.');
        return;
      }

      setLoading(true);
      try {
        const res = await api.registerUser({
          username: username.trim(),
          password,
          display_name: displayName.trim() || undefined,
          farm_name: farmName.trim() || undefined,
        });
        if (res.user?.username) {
          localStorage.setItem('akkor_remembered_username', res.user.username);
        }
        onAuthenticated(res.user);
      } catch (err) {
        setError(err instanceof Error ? err.message : 'Hesap oluşturulamadı.');
      } finally {
        setLoading(false);
      }
      return;
    }

    // Login mode
    if (!username.trim() || !password) {
      setError('Kullanıcı adı ve şifrenizi girin.');
      return;
    }

    setLoading(true);
    try {
      const res = await api.loginUser(username.trim(), password);
      if (res.user?.username) {
        localStorage.setItem('akkor_remembered_username', res.user.username);
      }
      onAuthenticated(res.user);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Giriş başarısız.');
    } finally {
      setLoading(false);
    }
  };

  return (
    <div className="flex min-h-screen items-center justify-center bg-[radial-gradient(ellipse_at_top,_rgba(16,185,129,0.16),_rgba(2,6,23,1)_65%)] p-4 text-slate-100">
      <div className="w-full max-w-md overflow-hidden rounded-2xl border border-emerald-500/30 bg-slate-900/92 shadow-2xl backdrop-blur-md">
        {/* Brand Header */}
        <div className="border-b border-slate-800/90 bg-slate-950/60 px-6 py-5 text-center">
          <div className="mx-auto mb-3 flex h-12 w-12 items-center justify-center rounded-2xl bg-gradient-to-br from-emerald-500 to-teal-700 text-slate-950 shadow-lg shadow-emerald-500/25">
            <Box className="h-6 w-6" />
          </div>
          <h1 className="text-xl font-extrabold tracking-tight text-white">AKKOR 3D</h1>
          <p className="mt-0.5 text-xs text-slate-400">
            3 Boyutlu Koyun Takip & Profesyonel Pedigri Sistemi
          </p>

          {setupRequired && !pinRequired && (
            <div className="mt-3 inline-flex items-center gap-1.5 rounded-full border border-emerald-400/40 bg-emerald-500/15 px-3 py-1 text-[11px] font-semibold text-emerald-200">
              <ShieldCheck className="h-3.5 w-3.5 text-emerald-400" />
              İlk Kurulum — Kendi Kullanıcı Adı ve Şifrenizi Belirleyin
            </div>
          )}
        </div>

        {/* Mode Switcher (when at least 1 account already exists on this PC) */}
        {!setupRequired && !pinRequired && (
          <div className="grid grid-cols-2 gap-1.5 border-b border-slate-800 bg-slate-950/40 p-2">
            <button
              type="button"
              onClick={() => {
                setMode('login');
                setUsername(localStorage.getItem('akkor_remembered_username') || rememberedUsername || '');
                setPassword('');
                setError(null);
              }}
              className={`flex items-center justify-center gap-1.5 rounded-xl py-2 text-xs font-bold transition cursor-pointer ${
                mode === 'login'
                  ? 'bg-emerald-500/20 text-emerald-200 border border-emerald-500/40'
                  : 'text-slate-400 hover:text-slate-200'
              }`}
            >
              <LogIn className="h-3.5 w-3.5" />
              Giriş Yap
            </button>
            <button
              type="button"
              onClick={() => {
                setMode('register');
                setUsername('');
                setPassword('');
                setConfirmPassword('');
                setError(null);
              }}
              className={`flex items-center justify-center gap-1.5 rounded-xl py-2 text-xs font-bold transition cursor-pointer ${
                mode === 'register'
                  ? 'bg-cyan-500/20 text-cyan-200 border border-cyan-500/40'
                  : 'text-slate-400 hover:text-slate-200'
              }`}
            >
              <UserPlus className="h-3.5 w-3.5" />
              Yeni Hesap Oluştur
            </button>
          </div>
        )}

        {/* Form Body */}
        <form onSubmit={handleSubmit} className="space-y-4 p-6">
          {error && (
            <div className="rounded-xl border border-rose-500/40 bg-rose-500/10 px-3.5 py-2.5 text-xs font-medium text-rose-200">
              {error}
            </div>
          )}

          {pinRequired ? (
            <label className="block space-y-1.5">
              <span className="flex items-center gap-1.5 text-[11px] font-semibold text-slate-300">
                <KeyRound className="h-3.5 w-3.5 text-emerald-400" />
                Çiftlik Giriş Şifresi (PIN)
              </span>
              <input
                type="password"
                autoFocus
                value={pin}
                onChange={(e) => setPin(e.target.value)}
                placeholder="PIN kodunuzu girin..."
                className="w-full rounded-xl border border-slate-700 bg-slate-950 px-3.5 py-2.5 text-center text-sm font-semibold tracking-widest text-white focus:border-emerald-400 focus:outline-none"
              />
            </label>
          ) : (
            <>
              {mode === 'register' && (
                <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
                  <label className="space-y-1">
                    <span className="flex items-center gap-1 text-[11px] font-medium text-slate-300">
                      <User className="h-3 w-3 text-emerald-400" />
                      Ad Soyad
                    </span>
                    <input
                      type="text"
                      value={displayName}
                      onChange={(e) => setDisplayName(e.target.value)}
                      placeholder="Örn. Ahmet Yılmaz"
                      className="w-full rounded-xl border border-slate-700 bg-slate-950 px-3 py-2 text-xs text-white focus:border-emerald-400 focus:outline-none"
                    />
                  </label>
                  {setupRequired && (
                    <label className="space-y-1">
                      <span className="flex items-center gap-1 text-[11px] font-medium text-slate-300">
                        <Building2 className="h-3 w-3 text-emerald-400" />
                        Çiftlik Adı (Opsiyonel)
                      </span>
                      <input
                        type="text"
                        value={farmName}
                        onChange={(e) => setFarmName(e.target.value)}
                        placeholder="Örn. Yılmaz Çiftliği"
                        className="w-full rounded-xl border border-slate-700 bg-slate-950 px-3 py-2 text-xs text-white focus:border-emerald-400 focus:outline-none"
                      />
                    </label>
                  )}
                </div>
              )}

              <label className="block space-y-1">
                <span className="flex items-center gap-1.5 text-[11px] font-semibold text-slate-300">
                  <User className="h-3.5 w-3.5 text-emerald-400" />
                  Kullanıcı Adı *
                </span>
                <input
                  type="text"
                  required
                  autoFocus={mode === 'register' || !initialUsername}
                  autoComplete="username"
                  value={username}
                  onChange={(e) => setUsername(e.target.value)}
                  placeholder="Örn. ahmet42"
                  className="w-full rounded-xl border border-slate-700 bg-slate-950 px-3.5 py-2.5 text-sm text-white focus:border-emerald-400 focus:outline-none"
                />
              </label>

              <label className="block space-y-1">
                <span className="flex items-center gap-1.5 text-[11px] font-semibold text-slate-300">
                  <KeyRound className="h-3.5 w-3.5 text-emerald-400" />
                  Şifre *
                </span>
                <div className="relative">
                  <input
                    type={showPassword ? 'text' : 'password'}
                    required
                    autoFocus={mode === 'login' && Boolean(initialUsername)}
                    autoComplete={mode === 'register' ? 'new-password' : 'current-password'}
                    value={password}
                    onChange={(e) => setPassword(e.target.value)}
                    placeholder={mode === 'register' ? 'En az 4 karakter şifre belirleyin' : 'Şifrenizi girin'}
                    className="w-full rounded-xl border border-slate-700 bg-slate-950 py-2.5 pl-3.5 pr-10 text-sm text-white focus:border-emerald-400 focus:outline-none"
                  />
                  <button
                    type="button"
                    onClick={() => setShowPassword((v) => !v)}
                    className="absolute right-2.5 top-1/2 -translate-y-1/2 rounded-lg p-1 text-slate-400 hover:text-white cursor-pointer"
                  >
                    {showPassword ? <EyeOff className="h-4 w-4" /> : <Eye className="h-4 w-4" />}
                  </button>
                </div>
              </label>

              {mode === 'register' && (
                <label className="block space-y-1">
                  <span className="flex items-center gap-1.5 text-[11px] font-semibold text-slate-300">
                    <KeyRound className="h-3.5 w-3.5 text-emerald-400" />
                    Şifre Tekrar *
                  </span>
                  <input
                    type={showPassword ? 'text' : 'password'}
                    required
                    autoComplete="new-password"
                    value={confirmPassword}
                    onChange={(e) => setConfirmPassword(e.target.value)}
                    placeholder="Şifrenizi tekrar girin"
                    className="w-full rounded-xl border border-slate-700 bg-slate-950 px-3.5 py-2.5 text-sm text-white focus:border-emerald-400 focus:outline-none"
                  />
                </label>
              )}
            </>
          )}

          <button
            type="submit"
            disabled={loading}
            className="flex w-full items-center justify-center gap-2 rounded-xl bg-emerald-500 px-4 py-2.5 text-sm font-bold text-slate-950 shadow-lg shadow-emerald-500/20 transition hover:bg-emerald-400 disabled:opacity-50 cursor-pointer"
          >
            {loading && <Loader2 className="h-4 w-4 animate-spin" />}
            <span>
              {pinRequired
                ? 'Giriş Yap'
                : mode === 'register'
                ? setupRequired
                  ? 'Hesabı Oluştur ve Uygulamayı Başlat'
                  : 'Yeni Hesabı Oluştur'
                : 'Giriş Yap'}
            </span>
          </button>

          <p className="text-center text-[10px] leading-relaxed text-slate-500">
            Kullanıcı adınız bu bilgisayarda hatırlanır; güvenliğiniz için uygulama her kapatılıp
            açıldığında şifreniz tekrar istenir.
          </p>
        </form>
      </div>
    </div>
  );
}

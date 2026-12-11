import { useState } from 'react';
import { KeyRound, Loader2, ShieldCheck } from 'lucide-react';
import { api } from '../../api/client';

interface PinGateProps {
  onAuthenticated: () => void;
}

export function PinGate({ onAuthenticated }: PinGateProps) {
  const [pin, setPin] = useState('');
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!pin.trim()) return;
    setLoading(true);
    setError(null);
    try {
      await api.loginPin(pin.trim());
      onAuthenticated();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Giriş başarısız.');
    } finally {
      setLoading(false);
    }
  };

  return (
    <div className="flex min-h-screen items-center justify-center bg-slate-950 p-4 text-slate-100">
      <form
        onSubmit={handleSubmit}
        className="w-full max-w-sm space-y-5 rounded-2xl border border-emerald-500/30 bg-slate-900/90 p-6 shadow-2xl backdrop-blur-md"
      >
        <div className="flex flex-col items-center text-center">
          <div className="mb-3 flex h-12 w-12 items-center justify-center rounded-2xl border border-emerald-400/40 bg-emerald-500/15 text-emerald-300">
            <ShieldCheck className="h-6 w-6" />
          </div>
          <h1 className="text-lg font-bold tracking-tight text-white">AKKOR 3D Bulut Girişi</h1>
          <p className="mt-1 text-xs text-slate-400">
            Sürü kayıtlarına erişmek için çiftlik giriş şifrenizi (PIN) girin.
          </p>
        </div>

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
            className="w-full rounded-xl border border-slate-700 bg-slate-950 px-3.5 py-2.5 text-center text-sm font-semibold tracking-widest text-white placeholder:tracking-normal placeholder:font-normal focus:border-emerald-400 focus:outline-none"
          />
        </label>

        {error && (
          <div className="rounded-xl border border-rose-500/40 bg-rose-500/10 px-3 py-2 text-center text-xs font-medium text-rose-300">
            {error}
          </div>
        )}

        <button
          type="submit"
          disabled={loading || !pin.trim()}
          className="flex w-full items-center justify-center gap-2 rounded-xl bg-emerald-500 px-4 py-2.5 text-sm font-bold text-slate-950 transition hover:bg-emerald-400 disabled:opacity-50 cursor-pointer"
        >
          {loading && <Loader2 className="h-4 w-4 animate-spin" />}
          <span>Giriş Yap</span>
        </button>

        <p className="text-center text-[10px] text-slate-500">
          Girişiniz bu cihazda 30 gün boyunca güvenle hatırlanır.
        </p>
      </form>
    </div>
  );
}

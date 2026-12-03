'use client';

import { useState } from 'react';
import { useRouter } from 'next/navigation';
import { Card, CardHeader, CardTitle, CardContent, Input, Button } from '@/components/ui/DesignSystem';

export default function LoginPage() {
  const [password, setPassword] = useState('');
  const [error, setError] = useState(false);
  const [loading, setLoading] = useState(false);
  const router = useRouter();

  const handleLogin = async (e: React.FormEvent) => {
    e.preventDefault();
    setLoading(true);
    setError(false);

    try {
      const res = await fetch('/api/auth/login', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ password }),
      });

      if (res.ok) {
        router.push('/');
        router.refresh();
      } else {
        setError(true);
      }
    } catch (err) {
      setError(true);
    } finally {
      setLoading(false);
    }
  };

  return (
    <div className="min-h-screen bg-bg-primary flex items-center justify-center p-4" dir="rtl">
      <Card className="w-full max-w-md border-border-primary shadow-glow-primary/10">
        <CardHeader className="text-center">
          <div className="w-16 h-16 rounded-2xl bg-brand-primary flex items-center justify-center text-bg-primary font-bold text-2xl mx-auto mb-4 shadow-glow-primary">
            MT
          </div>
          <CardTitle className="text-2xl font-bold text-fg-primary">دخول المالك</CardTitle>
          <p className="text-sm text-fg-tertiary mt-2">يرجى إدخال كلمة المرور للوصول إلى غرفة عمليات السلطان</p>
        </CardHeader>
        <CardContent>
          <form onSubmit={handleLogin} className="space-y-4">
            <div className="space-y-1.5">
              <label className="text-xs font-bold text-fg-secondary">كلمة المرور</label>
              <Input
                type="password"
                placeholder="••••••••"
                value={password}
                onChange={(e) => setPassword(e.target.value)}
                className={error ? 'border-destructive' : ''}
                autoFocus
              />
              {error && <p className="text-xs text-destructive mt-1">كلمة المرور غير صحيحة</p>}
            </div>
            <Button type="submit" variant="primary" className="w-full py-6 text-lg" loading={loading}>
              دخول النظام
            </Button>
          </form>
        </CardContent>
      </Card>
    </div>
  );
}

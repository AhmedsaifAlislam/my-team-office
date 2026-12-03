'use client';

import { useEffect, useState } from 'react';
import Link from 'next/link';
import { Card, CardHeader, CardTitle, CardContent, Avatar, Badge, Button } from '@/components/ui/DesignSystem';
import type { OfficeAgentItem } from '@/components/office/OfficeMap';

export default function AgentsListPage() {
  const [agents, setAgents] = useState<OfficeAgentItem[]>([]);
  const [loading, setLoading] = useState(true);

  const loadAgents = async () => {
    setLoading(true);
    try {
      const res = await fetch('/api/agents', { cache: 'no-store' });
      if (res.ok) {
        const data = await res.json();
        setAgents(data.agents ?? []);
      }
    } catch (err) {
      console.error('Failed to load agents:', err);
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    loadAgents();
  }, []);

  const getStatusBadge = (status: string) => {
    const variants: Record<string, 'primary' | 'success' | 'warning' | 'error' | 'info' | 'default'> = {
      working: 'success',
      discussing: 'primary',
      chilling: 'info',
      idle: 'default',
    };
    const labels: Record<string, string> = {
      working: 'يعمل',
      discussing: 'في اجتماع',
      chilling: 'استراحة',
      idle: 'انتظار',
    };
    return (
      <Badge variant={variants[status] ?? 'default'} size="sm">
        {labels[status] ?? status}
      </Badge>
    );
  };

  const handleMessage = (e: React.MouseEvent, agentId: string) => {
    e.preventDefault();
    e.stopPropagation();
    window.location.href = `/chat?agent=${agentId}`;
  };

  return (
    <div className="container mx-auto p-4 md:p-6 space-y-6" dir="rtl">
      <div className="flex items-center justify-between">
        <div>
          <h1 className="text-xl font-bold text-fg-primary">قائمة الموظفين</h1>
          <p className="text-sm text-fg-secondary">إدارة ومتابعة وكلاء الذكاء الاصطناعي في الفريق</p>
        </div>
        <Button variant="secondary" size="sm" onClick={loadAgents}>
          ↻ تحديث
        </Button>
      </div>

      {loading ? (
        <div className="grid gap-4 md:grid-cols-2 lg:grid-cols-3">
          {[1, 2, 3, 4].map((i) => (
            <div key={i} className="card animate-pulse h-32 bg-bg-secondary" />
          ))}
        </div>
      ) : (
        <div className="grid gap-4 md:grid-cols-2 lg:grid-cols-3">
          {agents.map((agent) => (
            <Card key={agent.id} className="hover:border-brand-primary transition-colors cursor-pointer group">
              <CardContent className="p-4 flex items-center gap-4">
                <Link href={`/agent/${agent.id}`}>
                  <Avatar
                    size="lg"
                    fallback={agent.name.charAt(0)}
                    className="group-hover:ring-2 ring-brand-primary transition-all"
                    style={{ border: `2px solid ${agent.color}` }}
                  />
                  <div className="flex-1 min-w-0">
                    <h3 className="font-bold text-fg-primary truncate">{agent.name}</h3>
                    <p className="text-xs text-fg-tertiary truncate">{agent.roleTitle}</p>
                    <div className="flex items-center gap-2 mt-2">
                      {getStatusBadge(agent.status)}
                      <span className="text-[10px] text-fg-tertiary">📍 {agent.zone}</span>
                    </div>
                  </div>
                </Link>
                <Button
                  variant="primary"
                  size="sm"
                  onClick={(e) => handleMessage(e, agent.id)}
                  className="shrink-0"
                >
                  💬 مراسلة
                </Button>
              </CardContent>
            </Card>
          ))}
          
          <Link href="/">
            <Card className="h-full border-dashed border-border-primary hover:bg-bg-secondary transition-colors cursor-pointer flex flex-col items-center justify-center p-6 text-fg-tertiary gap-2">
              <span className="text-2xl">+</span>
              <span className="text-sm">تعيين موظف جديد</span>
            </Card>
          </Link>
        </div>
      )}
    </div>
  );
}

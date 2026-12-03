'use client';

import { useEffect, useState } from 'react';
import Link from 'next/link';
import { Button, Badge, Card, CardHeader, CardTitle, CardContent, Input, Textarea, Tabs, TabsList, TabsTrigger, TabsContent, Avatar } from '@/components/ui/DesignSystem';
import type { OfficeAgentItem } from '@/components/office/OfficeMap';
import { formatEventDateTime } from '@/lib/utils';

interface Discussion {
  id: string;
  title: string;
  topic: string;
  status: 'open' | 'closed' | 'archived';
  participants: string;
  createdAt: string;
  updatedAt: string;
  messageCount: number;
}

interface DiscussionMessage {
  id: string;
  discussionId: string;
  agentId: string;
  role: string;
  content: string;
  seq: number;
  createdAt: string;
  agent?: OfficeAgentItem;
}

interface Proposal {
  id: string;
  discussionId: string;
  title: string;
  description: string;
  status: 'pending_saif' | 'approved' | 'rejected' | 'needs_revision' | 'implemented' | 'converted_to_task';
  proposedBy: string;
  decidedBy: string | null;
  decidedAt: string | null;
  createdAt: string;
  updatedAt: string;
  agent?: Agent;
}

interface Agent {
  id: string;
  name: string;
  roleCode: string;
  roleTitle: string;
  color: string;
  status: string;
  zone: string;
}

function parseAgentIds(raw: unknown): string[] {
  if (Array.isArray(raw)) return raw as string[];
  if (typeof raw === 'string') {
    try {
      const parsed = JSON.parse(raw);
      return Array.isArray(parsed) ? parsed : [];
    } catch {
      return [];
    }
  }
  return [];
}

/** Normalize a Drizzle proposals row into the shape this page renders. */
function mapProposal(row: any, agentList: Agent[]): Proposal {
  const ids = parseAgentIds(row.proposedByAgentIds);
  const agent = agentList.find((a) => ids.includes(a.id));
  return {
    id: row.id,
    discussionId: row.discussionId ?? '',
    title: row.title ?? 'بدون عنوان',
    description: row.summary ?? row.description ?? '',
    status: row.decisionStatus ?? row.status ?? 'pending_saif',
    proposedBy: agent?.name ?? (ids.join(', ') || 'غير محدد'),
    decidedBy: row.decidedBy ?? null,
    decidedAt: row.updatedAt ?? null,
    createdAt: row.createdAt ?? new Date().toISOString(),
    updatedAt: row.updatedAt ?? new Date().toISOString(),
    agent,
  };
}

export default function BoardroomPage() {
  const [discussions, setDiscussions] = useState<Discussion[]>([]);
  const [messages, setMessages] = useState<DiscussionMessage[]>([]);
  const [proposals, setProposals] = useState<Proposal[]>([]);
  const [agents, setAgents] = useState<Agent[]>([]);
  const [loading, setLoading] = useState(true);
  const [activeTab, setActiveTab] = useState<string>('discussions');
  const [selectedDiscussion, setSelectedDiscussion] = useState<Discussion | null>(null);
  const [showNewDiscussion, setShowNewDiscussion] = useState(false);
  const [showNewProposal, setShowNewProposal] = useState(false);

  // Form states
  const [newDiscussionTitle, setNewDiscussionTitle] = useState('');
  const [newDiscussionTopic, setNewDiscussionTopic] = useState('');
  const [newDiscussionParticipants, setNewDiscussionParticipants] = useState<string[]>([]);
  const [newProposalTitle, setNewProposalTitle] = useState('');
  const [newProposalDescription, setNewProposalDescription] = useState('');
  const [newProposalDiscussionId, setNewProposalDiscussionId] = useState('');
  const [chatInput, setChatInput] = useState('');
  const [sending, setSending] = useState(false);

  useEffect(() => {
    loadInitialData();
  }, []);

  const loadInitialData = async () => {
    setLoading(true);
    try {
      const [discRes, agentsRes, proposalsRes] = await Promise.all([
        fetch('/api/discussions', { cache: 'no-store' }),
        fetch('/api/agents', { cache: 'no-store' }),
        fetch('/api/proposals', { cache: 'no-store' }),
      ]);

      if (discRes.ok) {
        const data = await discRes.json();
        setDiscussions(data.discussions ?? []);
      }

      let agentList: Agent[] = [];
      if (agentsRes.ok) {
        const data = await agentsRes.json();
        agentList = data.agents ?? [];
        setAgents(agentList);
      }

      if (proposalsRes.ok) {
        const data = await proposalsRes.json();
        setProposals((data.proposals ?? []).map((p: any) => mapProposal(p, agentList)));
      }
    } catch (err) {
      console.error('Failed to load data:', err);
    } finally {
      setLoading(false);
    }
  };

  const loadDiscussionMessages = async (discussionId: string) => {
    try {
      const res = await fetch(`/api/discussions/${discussionId}`, { cache: 'no-store' });
      if (res.ok) {
        const data = await res.json();
        setMessages(data.messages ?? []);
      }
    } catch (err) {
      console.error('Failed to load messages:', err);
    }
  };

  const handleSelectDiscussion = (discussion: Discussion) => {
    setSelectedDiscussion(discussion);
    loadDiscussionMessages(discussion.id);
    setActiveTab('discussions');
  };

  const handleCreateDiscussion = async () => {
    if (!newDiscussionTitle.trim() || !newDiscussionTopic.trim()) return;
    if (newDiscussionParticipants.length === 0) return;

    try {
      const res = await fetch('/api/discussions', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          title: newDiscussionTitle,
          topic: newDiscussionTopic,
          participants: newDiscussionParticipants,
        }),
      });

      if (res.ok) {
        const data = await res.json();
        setDiscussions((prev) => [data.discussion, ...prev]);
        handleSelectDiscussion(data.discussion);
        setShowNewDiscussion(false);
        setNewDiscussionTitle('');
        setNewDiscussionTopic('');
        setNewDiscussionParticipants([]);
      }
    } catch (err) {
      console.error('Failed to create discussion:', err);
    }
  };

  const handleSendDiscussionMessage = async () => {
    if (!chatInput.trim() || sending || !selectedDiscussion) return;

    const userMessage = chatInput.trim();
    setChatInput('');
    setSending(true);

    try {
      const res = await fetch(`/api/discussions/${selectedDiscussion.id}/messages`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ content: userMessage, agentId: 'owner' }),
      });

      if (res.ok) {
        const data = await res.json();
        setMessages((prev) => [...prev, data.message]);
        await loadInitialData(); // Refresh discussions list
      }
    } catch (err) {
      console.error('Failed to send message:', err);
    } finally {
      setSending(false);
    }
  };

  const handleCreateProposal = async () => {
    if (!newProposalTitle.trim() || !newProposalDescription.trim() || !newProposalDiscussionId) return;

    try {
      const res = await fetch('/api/proposals', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          discussionId: newProposalDiscussionId,
          title: newProposalTitle,
          description: newProposalDescription,
        }),
      });

      if (res.ok) {
        const data = await res.json();
        setProposals((prev) => [mapProposal(data.proposal, agents), ...prev]);
        setShowNewProposal(false);
        setNewProposalTitle('');
        setNewProposalDescription('');
        setNewProposalDiscussionId('');
      }
    } catch (err) {
      console.error('Failed to create proposal:', err);
    }
  };

  const handleProposalAction = async (proposalId: string, action: 'approve' | 'reject' | 'needs_revision' | 'convert_to_task') => {
    try {
      let decisionStatus: string;
      switch (action) {
        case 'approve':
          decisionStatus = 'approved';
          break;
        case 'reject':
          decisionStatus = 'rejected';
          break;
        case 'needs_revision':
          decisionStatus = 'needs_revision';
          break;
        case 'convert_to_task':
          decisionStatus = 'converted_to_task';
          break;
        default:
          decisionStatus = 'pending_saif';
      }

      const res = await fetch(`/api/proposals/${proposalId}`, {
        method: 'PATCH',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ decisionStatus, action, saifNote: action === 'needs_revision' ? 'يحتاج مراجعة وتعديل' : action === 'convert_to_task' ? 'تحويل إلى مهمة' : null }),
      });

      if (res.ok) {
        const data = await res.json();
        setProposals((prev) => prev.map((p) => (p.id === proposalId ? mapProposal(data.proposal, agents) : p)));
      }
    } catch (err) {
      console.error('Failed to update proposal:', err);
    }
  };

  const getStatusBadge = (status: string) => {
    const variants: Record<string, 'primary' | 'success' | 'warning' | 'error' | 'info' | 'default'> = {
      open: 'success',
      closed: 'default',
      archived: 'default',
      pending_saif: 'warning',
      approved: 'success',
      rejected: 'error',
      needs_revision: 'info',
      implemented: 'primary',
      converted_to_task: 'primary',
    };
    const labels: Record<string, string> = {
      open: 'مفتوح',
      closed: 'مغلق',
      archived: 'مؤرشف',
      pending_saif: 'بانتظار قرار المالك',
      approved: 'موافق عليه',
      rejected: 'مرفوض',
      needs_revision: 'يحتاج مراجعة',
      implemented: 'منفذ',
      converted_to_task: 'محوّل إلى مهمة',
    };
    return (
      <Badge variant={variants[status] ?? 'default'} size="sm">
        {labels[status] ?? status}
      </Badge>
    );
  };

  const getZoneLabel = (zone: string) => {
    const labels: Record<string, string> = {
      desk: '🏠 المكتب',
      boardroom: '🤝 قاعة الاجتماعات',
      cafeteria: '☕ الكافيتريا',
      lazy_room: '🛋️ اللايزي روم',
    };
    return labels[zone] ?? zone;
  };

  if (loading) {
    return (
      <div className="mx-auto max-w-6xl p-4 space-y-4" dir="rtl">
        <div className="flex items-center gap-4">
          <Link href="/" className="btn btn-ghost btn-sm">← العودة</Link>
          <div className="flex-1" />
        </div>
        <div className="card animate-pulse-slow p-8 text-center">
          <div className="h-8 w-64 mx-auto bg-slate-800 rounded" />
        </div>
      </div>
    );
  }

  const discussionParticipants = selectedDiscussion
    ? selectedDiscussion.participants.split(',').map((id) => id.trim()).filter(Boolean)
    : [];

  return (
    <div className="container mx-auto p-4 md:p-6 space-y-6" dir="rtl">
      {/* Page Actions */}
      <div className="flex flex-wrap items-center justify-between gap-4">
        <div>
          <h1 className="text-xl font-bold text-fg-primary">قاعة الاجتماعات (Boardroom)</h1>
          <p className="text-sm text-fg-secondary">نقاشات متعددة الموظفين، قرارات، ومقترحات</p>
        </div>

        <div className="flex items-center gap-2">
          <Button variant="secondary" size="sm" onClick={loadInitialData}>
            ↻ تحديث
          </Button>
          <Button variant="primary" size="sm" onClick={() => setShowNewDiscussion(true)}>
            + نقاش جديد
          </Button>
        </div>
      </div>

      {/* Tabs */}
      <Tabs defaultValue="discussions" onValueChange={setActiveTab} className="w-full">
        <TabsList className="grid w-full grid-cols-3">
          <TabsTrigger value="discussions">💬 النقاشات ({discussions.length})</TabsTrigger>
          <TabsTrigger value="proposals">📋 المقترحات ({proposals.length})</TabsTrigger>
          <TabsTrigger value="new">➕ جديد</TabsTrigger>
        </TabsList>

        {/* Discussions Tab */}
        <TabsContent value="discussions" className="mt-4">
          <div className="grid gap-4 lg:grid-cols-[280px_1fr]">
            {/* Discussions List */}
            <Card variant="outlined" className="h-fit">
              <CardHeader>
                <CardTitle className="text-base">قائمة النقاشات</CardTitle>
              </CardHeader>
              <CardContent className="p-0">
                {discussions.length === 0 ? (
                  <div className="p-6 text-center text-fg-tertiary">
                    <p>لا توجد نقاشات بعد</p>
                    <Button variant="ghost" size="sm" className="mt-2" onClick={() => setShowNewDiscussion(true)}>
                      إنشاء أول نقاش
                    </Button>
                  </div>
                ) : (
                  <div className="divide-y divide-border-primary max-h-[600px] overflow-y-auto">
                    {discussions.map((disc) => (
                      <button
                        key={disc.id}
                        onClick={() => handleSelectDiscussion(disc)}
                        className={`w-full p-4 text-right hover:bg-bg-tertiary/50 transition-colors ${
                          selectedDiscussion?.id === disc.id ? 'bg-brand-primary/10 border-r-2 border-brand-primary' : ''
                        }`}
                      >
                        <div className="flex items-start justify-between gap-2">
                          <div className="flex-1 min-w-0">
                            <h4 className="font-medium text-fg-primary truncate">{disc.title}</h4>
                            <p className="text-sm text-fg-secondary mt-1 line-clamp-1">{disc.topic}</p>
                            <div className="flex items-center gap-2 mt-2">
                              {getStatusBadge(disc.status)}
                              <span className="text-[11px] text-fg-tertiary">{disc.messageCount} رسائل</span>
                            </div>
                          </div>
                        </div>
                        <p className="text-[10px] text-fg-tertiary mt-2">
                          {formatEventDateTime(disc.updatedAt)}
                        </p>
                      </button>
                    ))}
                  </div>
                )}
              </CardContent>
            </Card>

            {/* Discussion Detail / Chat */}
            <Card variant="outlined" className="flex flex-col h-[600px]">
              {selectedDiscussion ? (
                <>
                  <CardHeader className="pb-2">
                    <div className="flex items-center justify-between">
                      <CardTitle className="text-base">{selectedDiscussion.title}</CardTitle>
                      <div className="flex items-center gap-2">
                        {getStatusBadge(selectedDiscussion.status)}
                        <Button variant="ghost" size="sm" onClick={() => setShowNewProposal(true)}>
                          + مقترح
                        </Button>
                      </div>
                    </div>
                    <p className="text-sm text-fg-secondary mt-1">{selectedDiscussion.topic}</p>
                    <div className="flex flex-wrap gap-1 mt-2">
                      {discussionParticipants.map((agentId) => {
                        const agent = agents.find((a) => a.id === agentId);
                        return agent ? (
                          <Badge key={agentId} variant="office" size="sm" className="gap-1">
                            <span className="w-2 h-2 rounded-full" style={{ backgroundColor: agent.color }} />
                            {agent.name}
                          </Badge>
                        ) : null;
                      })}
                    </div>
                  </CardHeader>
                  <CardContent className="flex-1 overflow-y-auto space-y-3 p-0">
                    {messages.length === 0 ? (
                      <div className="flex h-full items-center justify-center text-fg-tertiary p-4">
                        <p className="text-center">لا توجد رسائل. ابدأ النقاش أدناه.</p>
                      </div>
                    ) : (
                      messages.map((msg) => (
                        <div key={msg.id} className={`flex gap-3 px-4 py-3 ${msg.role === 'owner' ? 'flex-row-reverse' : ''}`}>
                          <Avatar
                            size="sm"
                            fallback={msg.role === 'owner' ? 'أنت' : msg.agent?.name?.charAt(0) ?? '؟'}
                            className={msg.role === 'owner' ? 'bg-brand-primary/20' : 'bg-brand-secondary/20'}
                          />
                          <div
                            className={`max-w-[75%] rounded-2xl p-3 ${
                              msg.role === 'owner'
                                ? 'bg-brand-primary text-fg-inverse rounded-tr-none'
                                : 'bg-bg-tertiary border border-border-primary rounded-tl-none'
                            }`}
                          >
                            <div className="flex items-center gap-2 mb-1">
                              <span className="text-xs font-medium">
                                {msg.role === 'owner' ? 'أنت (المالك)' : msg.agent?.name ?? msg.agentId}
                              </span>
                              <Badge variant="default" size="sm">{msg.role}</Badge>
                            </div>
                            <p className="text-sm whitespace-pre-wrap">{msg.content}</p>
                            <p className="text-[10px] text-fg-tertiary mt-1 text-right">
                              {formatEventDateTime(msg.createdAt)}
                            </p>
                          </div>
                        </div>
                      ))
                    )}
                  </CardContent>
                  <div className="border-t border-border-primary p-4">
                    <div className="flex gap-2">
                      <Input
                        type="text"
                        value={chatInput}
                        onChange={(e) => setChatInput(e.target.value)}
                        onKeyDown={(e) => e.key === 'Enter' && !e.shiftKey && (e.preventDefault(), handleSendDiscussionMessage())}
                        placeholder="اكتب رسالتك في النقاش..."
                        className="flex-1"
                        disabled={sending}
                      />
                      <Button variant="primary" onClick={handleSendDiscussionMessage} disabled={sending || !chatInput.trim()} loading={sending}>
                        إرسال
                      </Button>
                    </div>
                  </div>
                </>
              ) : (
                <div className="flex items-center justify-center h-full text-fg-tertiary">
                  <p>اختر نقاشاً من القائمة لبدء المحادثة</p>
                </div>
              )}
            </Card>
          </div>
        </TabsContent>

        {/* Proposals Tab */}
        <TabsContent value="proposals" className="mt-4">
          <Card variant="outlined">
            <CardHeader>
              <div className="flex items-center justify-between">
                <CardTitle className="text-base">مقترحات للقرار</CardTitle>
                <Button variant="primary" size="sm" onClick={() => setShowNewProposal(true)}>
                  + مقترح جديد
                </Button>
              </div>
            </CardHeader>
            <CardContent className="p-0">
              {proposals.length === 0 ? (
                <div className="p-8 text-center text-fg-tertiary">
                  <p>لا توجد مقترحات بعد</p>
                  <Button variant="ghost" size="sm" className="mt-2" onClick={() => setShowNewProposal(true)}>
                    إنشاء أول مقترح
                  </Button>
                </div>
              ) : (
                <div className="divide-y divide-border-primary">
                  {proposals.map((proposal) => (
                    <div key={proposal.id} className="p-4 hover:bg-bg-tertiary/50 transition-colors">
                      <div className="flex flex-wrap items-start justify-between gap-4">
                        <div className="flex-1 min-w-0">
                          <div className="flex items-center gap-2 mb-2">
                            <h4 className="font-medium text-fg-primary">{proposal.title}</h4>
                            {getStatusBadge(proposal.status)}
                          </div>
                          <p className="text-sm text-fg-secondary mb-2">{proposal.description}</p>
                          <div className="flex flex-wrap items-center gap-4 text-[11px] text-fg-tertiary">
                            <span>مقترح من: {proposal.agent?.name ?? proposal.proposedBy}</span>
                            <span>نقاش: {proposals.find((p) => p.id === proposal.id)?.discussionId ?? proposal.discussionId}</span>
                            <span>{formatEventDateTime(proposal.createdAt)}</span>
                          </div>
                        </div>
                        <div className="flex items-center gap-2 flex-shrink-0">
                          {proposal.status === 'pending_saif' && (
                            <>
                              <Button variant="success" size="sm" onClick={() => handleProposalAction(proposal.id, 'approve')}>
                                ✓ موافقة
                              </Button>
                              <Button variant="destructive" size="sm" onClick={() => handleProposalAction(proposal.id, 'reject')}>
                                ✗ رفض
                              </Button>
                              <Button variant="outline" size="sm" onClick={() => handleProposalAction(proposal.id, 'needs_revision')}>
                                ↻ يحتاج مراجعة
                              </Button>
                              <Button variant="primary" size="sm" onClick={() => handleProposalAction(proposal.id, 'convert_to_task')}>
                                ⚙ تحويل لمهمة
                              </Button>
                            </>
                          )}
                          {proposal.status === 'needs_revision' && (
                            <>
                              <Button variant="success" size="sm" onClick={() => handleProposalAction(proposal.id, 'approve')}>
                                ✓ موافقة بعد المراجعة
                              </Button>
                              <Button variant="destructive" size="sm" onClick={() => handleProposalAction(proposal.id, 'reject')}>
                                ✗ رفض
                              </Button>
                            </>
                          )}
                          {proposal.status === 'approved' && (
                            <Button variant="primary" size="sm" onClick={() => handleProposalAction(proposal.id, 'convert_to_task')}>
                              ⚙ تحويل لمهمة
                            </Button>
                          )}
                          {proposal.status === 'rejected' && (
                            <span className="text-[10px] text-fg-tertiary">مرفوض - لا يمكن التعديل</span>
                          )}
                        </div>
                      </div>
                    </div>
                  ))}
                </div>
              )}
            </CardContent>
          </Card>
        </TabsContent>

        {/* New Tab */}
        <TabsContent value="new" className="mt-4">
          <div className="grid gap-6 md:grid-cols-2">
            {/* New Discussion Form */}
            <Card variant="outlined">
              <CardHeader>
                <CardTitle className="text-base">إنشاء نقاش جديد</CardTitle>
              </CardHeader>
              <CardContent className="space-y-4">
                <div>
                  <label className="text-ui-label text-fg-secondary">العنوان</label>
                  <Input
                    value={newDiscussionTitle}
                    onChange={(e) => setNewDiscussionTitle(e.target.value)}
                    placeholder="عنوان النقاش..."
                  />
                </div>
                <div>
                  <label className="text-ui-label text-fg-secondary">الموضوع / السياق</label>
                  <Textarea
                    value={newDiscussionTopic}
                    onChange={(e) => setNewDiscussionTopic(e.target.value)}
                    placeholder="صف موضوع النقاش..."
                    rows={3}
                  />
                </div>
                <div>
                  <label className="text-ui-label text-fg-secondary">المشاركون</label>
                  <div className="flex flex-wrap gap-2 mt-2">
                    {agents.map((agent) => (
                      <label key={agent.id} className="flex items-center gap-2 cursor-pointer">
                        <input
                          type="checkbox"
                          checked={newDiscussionParticipants.includes(agent.id)}
                          onChange={(e) =>
                            setNewDiscussionParticipants(
                              e.target.checked
                                ? [...newDiscussionParticipants, agent.id]
                                : newDiscussionParticipants.filter((id) => id !== agent.id)
                            )
                          }
                          className="rounded border-slate-600 text-brand-primary focus:ring-brand-primary"
                        />
                        <span className="flex items-center gap-1 text-sm">
                          <span className="w-2 h-2 rounded-full" style={{ backgroundColor: agent.color }} />
                          {agent.name} ({agent.roleCode})
                        </span>
                      </label>
                    ))}
                  </div>
                </div>
                <Button variant="primary" onClick={handleCreateDiscussion} disabled={!newDiscussionTitle.trim() || !newDiscussionTopic.trim() || newDiscussionParticipants.length === 0}>
                  إنشاء النقاش
                </Button>
              </CardContent>
            </Card>

            {/* New Proposal Form */}
            <Card variant="outlined">
              <CardHeader>
                <CardTitle className="text-base">إنشاء مقترح جديد</CardTitle>
              </CardHeader>
              <CardContent className="space-y-4">
                <div>
                  <label className="text-ui-label text-fg-secondary">العنوان</label>
                  <Input
                    value={newProposalTitle}
                    onChange={(e) => setNewProposalTitle(e.target.value)}
                    placeholder="عنوان المقترح..."
                  />
                </div>
                <div>
                  <label className="text-ui-label text-fg-secondary">الوصف</label>
                  <Textarea
                    value={newProposalDescription}
                    onChange={(e) => setNewProposalDescription(e.target.value)}
                    placeholder="وصف المقترح بالتفصيل..."
                    rows={4}
                  />
                </div>
                <div>
                  <label className="text-ui-label text-fg-secondary">النقاش المرتبط</label>
                  <select
                    value={newProposalDiscussionId}
                    onChange={(e) => setNewProposalDiscussionId(e.target.value)}
                    className="input input-sm w-full"
                  >
                    <option value="">اختر نقاشاً...</option>
                    {discussions.map((disc) => (
                      <option key={disc.id} value={disc.id}>
                        {disc.title}
                      </option>
                    ))}
                  </select>
                </div>
                <Button variant="primary" onClick={handleCreateProposal} disabled={!newProposalTitle.trim() || !newProposalDescription.trim() || !newProposalDiscussionId}>
                  إنشاء المقترح
                </Button>
              </CardContent>
            </Card>
          </div>
        </TabsContent>
      </Tabs>

      {/* New Discussion Modal */}
      {showNewDiscussion && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/50 p-4" onClick={() => setShowNewDiscussion(false)}>
          <Card className="w-full max-w-md max-h-[90vh] overflow-y-auto" onClick={(e) => e.stopPropagation()}>
            <CardHeader>
              <div className="flex items-center justify-between">
                <CardTitle className="text-base">نقاش جديد</CardTitle>
                <Button variant="ghost" size="sm" onClick={() => setShowNewDiscussion(false)}>✕</Button>
              </div>
            </CardHeader>
            <CardContent className="space-y-4">
              <div>
                <label className="text-ui-label text-fg-secondary">العنوان</label>
                <Input value={newDiscussionTitle} onChange={(e) => setNewDiscussionTitle(e.target.value)} placeholder="عنوان النقاش..." autoFocus />
              </div>
              <div>
                <label className="text-ui-label text-fg-secondary">الموضوع</label>
                <Textarea value={newDiscussionTopic} onChange={(e) => setNewDiscussionTopic(e.target.value)} placeholder="صف موضوع النقاش..." rows={3} />
              </div>
              <div>
                <label className="text-ui-label text-fg-secondary">المشاركون</label>
                <div className="flex flex-wrap gap-2 mt-2 max-h-40 overflow-y-auto">
                  {agents.map((agent) => (
                    <label key={agent.id} className="flex items-center gap-2 cursor-pointer">
                      <input
                        type="checkbox"
                        checked={newDiscussionParticipants.includes(agent.id)}
                        onChange={(e) =>
                          setNewDiscussionParticipants(
                            e.target.checked ? [...newDiscussionParticipants, agent.id] : newDiscussionParticipants.filter((id) => id !== agent.id)
                          )
                        }
                        className="rounded border-slate-600 text-brand-primary focus:ring-brand-primary"
                      />
                      <span className="flex items-center gap-1 text-sm">
                        <span className="w-2 h-2 rounded-full" style={{ backgroundColor: agent.color }} />
                        {agent.name} ({agent.roleCode})
                      </span>
                    </label>
                  ))}
                </div>
              </div>
              <div className="flex justify-end gap-2 pt-2">
                <Button variant="ghost" onClick={() => setShowNewDiscussion(false)}>إلغاء</Button>
                <Button variant="primary" onClick={handleCreateDiscussion} disabled={!newDiscussionTitle.trim() || !newDiscussionTopic.trim() || newDiscussionParticipants.length === 0}>
                  إنشاء
                </Button>
              </div>
            </CardContent>
          </Card>
        </div>
      )}

      {/* New Proposal Modal */}
      {showNewProposal && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/50 p-4" onClick={() => setShowNewProposal(false)}>
          <Card className="w-full max-w-md max-h-[90vh] overflow-y-auto" onClick={(e) => e.stopPropagation()}>
            <CardHeader>
              <div className="flex items-center justify-between">
                <CardTitle className="text-base">مقترح جديد</CardTitle>
                <Button variant="ghost" size="sm" onClick={() => setShowNewProposal(false)}>✕</Button>
              </div>
            </CardHeader>
            <CardContent className="space-y-4">
              <div>
                <label className="text-ui-label text-fg-secondary">العنوان</label>
                <Input value={newProposalTitle} onChange={(e) => setNewProposalTitle(e.target.value)} placeholder="عنوان المقترح..." autoFocus />
              </div>
              <div>
                <label className="text-ui-label text-fg-secondary">الوصف</label>
                <Textarea value={newProposalDescription} onChange={(e) => setNewProposalDescription(e.target.value)} placeholder="وصف المقترح بالتفصيل..." rows={4} />
              </div>
              <div>
                <label className="text-ui-label text-fg-secondary">النقاش المرتبط</label>
                <select
                  value={newProposalDiscussionId}
                  onChange={(e) => setNewProposalDiscussionId(e.target.value)}
                  className="input input-sm w-full"
                >
                  <option value="">اختر نقاشاً...</option>
                  {discussions.map((disc) => (
                    <option key={disc.id} value={disc.id}>
                      {disc.title}
                    </option>
                  ))}
                </select>
              </div>
              <div className="flex justify-end gap-2 pt-2">
                <Button variant="ghost" onClick={() => setShowNewProposal(false)}>إلغاء</Button>
                <Button variant="primary" onClick={handleCreateProposal} disabled={!newProposalTitle.trim() || !newProposalDescription.trim() || !newProposalDiscussionId}>
                  إنشاء
                </Button>
              </div>
            </CardContent>
          </Card>
        </div>
      )}
    </div>
  );
}
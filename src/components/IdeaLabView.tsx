import React, { useMemo, useState } from 'react';
import {
  ArrowBigUp,
  Hash,
  Plus,
  Rocket,
  Send,
  Sparkles,
} from 'lucide-react';
import type {
  ChatMessage,
  Idea,
  IdeaChannel,
  Profile,
} from '../types/vantage';

interface IdeaLabViewProps {
  channels: IdeaChannel[];
  ideas: Idea[];
  messages: ChatMessage[];
  profiles: Profile[];
  currentUserId: string;
  onCreateIdea: (input: {
    channel_id: string;
    title: string;
    problem: string;
    solution: string;
    tech_stack: string[];
  }) => Promise<void>;
  onToggleUpvote: (ideaId: string) => Promise<void>;
  onPromoteIdea: (idea: Idea) => Promise<void>;
  onSendMessage: (channelId: string, content: string) => Promise<void>;
  onInspectMember: (member: Profile) => void;
}

export const IdeaLabView: React.FC<IdeaLabViewProps> = ({
  channels,
  ideas,
  messages,
  profiles,
  currentUserId,
  onCreateIdea,
  onToggleUpvote,
  onPromoteIdea,
  onSendMessage,
  onInspectMember,
}) => {
  const [activeChannelId, setActiveChannelId] = useState<string>(
    channels[0]?.id ?? ''
  );
  const [showPitchForm, setShowPitchForm] = useState(false);
  const [title, setTitle] = useState('');
  const [problem, setProblem] = useState('');
  const [solution, setSolution] = useState('');
  const [stack, setStack] = useState('React, Supabase, TypeScript');
  const [chatInput, setChatInput] = useState('');

  const activeChannel =
    channels.find((c) => c.id === activeChannelId) ?? channels[0];

  const channelIdeas = useMemo(
    () => ideas.filter((i) => i.channel_id === activeChannel?.id),
    [ideas, activeChannel]
  );

  const channelMessages = useMemo(
    () => messages.filter((m) => m.channel_id === activeChannel?.id),
    [messages, activeChannel]
  );

  const handlePitch = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!activeChannel || !title.trim()) return;
    await onCreateIdea({
      channel_id: activeChannel.id,
      title: title.trim(),
      problem: problem.trim(),
      solution: solution.trim(),
      tech_stack: stack
        .split(',')
        .map((s) => s.trim())
        .filter(Boolean),
    });
    setTitle('');
    setProblem('');
    setSolution('');
    setShowPitchForm(false);
  };

  const handleSend = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!activeChannel || !chatInput.trim()) return;
    const msg = chatInput;
    setChatInput('');
    await onSendMessage(activeChannel.id, msg);
  };

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-center justify-between gap-4">
        <div>
          <h1 className="font-display text-2xl font-extrabold tracking-tight">
            Idea Lab & Brainstorming Chat
          </h1>
          <p className="text-sm text-[var(--text-secondary)]">
            Discuss concepts, upvote pitches, and promote ideas into tracked projects (queues offline).
          </p>
        </div>
        <button
          onClick={() => setShowPitchForm((v) => !v)}
          className="inline-flex items-center gap-2 rounded-xl bg-[var(--accent)] px-4 py-2.5 text-xs font-semibold text-[var(--accent-fg)]"
        >
          <Plus className="h-4 w-4" />
          Pitch New Idea
        </button>
      </div>

      {/* Channel Tabs */}
      <div className="flex gap-2 overflow-x-auto pb-1">
        {channels.map((ch) => {
          const active = activeChannel?.id === ch.id;
          return (
            <button
              key={ch.id}
              onClick={() => setActiveChannelId(ch.id)}
              className={`inline-flex items-center gap-1.5 rounded-xl px-3.5 py-2 text-xs font-semibold whitespace-nowrap border transition ${
                active
                  ? 'border-[var(--border-strong)] bg-[var(--accent)] text-[var(--accent-fg)]'
                  : 'border-[var(--border)] bg-[var(--bg-card)] text-[var(--text-secondary)]'
              }`}
            >
              <Hash className="h-3.5 w-3.5" />
              {ch.name}
            </button>
          );
        })}
      </div>

      {showPitchForm && (
        <form onSubmit={handlePitch} className="vantage-card rounded-3xl p-6 space-y-3">
          <h2 className="font-display text-base font-bold">
            Pitch to #{activeChannel?.name}
          </h2>
          <input
            required
            value={title}
            onChange={(e) => setTitle(e.target.value)}
            placeholder="Idea title"
            className="w-full rounded-xl border border-[var(--border)] bg-[var(--bg-elevated)] px-3.5 py-2.5 text-sm outline-none"
          />
          <input
            value={problem}
            onChange={(e) => setProblem(e.target.value)}
            placeholder="What real business problem does it solve?"
            className="w-full rounded-xl border border-[var(--border)] bg-[var(--bg-elevated)] px-3.5 py-2.5 text-sm outline-none"
          />
          <textarea
            rows={2}
            value={solution}
            onChange={(e) => setSolution(e.target.value)}
            placeholder="Proposed product / architecture..."
            className="w-full rounded-xl border border-[var(--border)] bg-[var(--bg-elevated)] px-3.5 py-2.5 text-sm outline-none"
          />
          <input
            value={stack}
            onChange={(e) => setStack(e.target.value)}
            placeholder="Suggested stack (comma separated)"
            className="w-full rounded-xl border border-[var(--border)] bg-[var(--bg-elevated)] px-3.5 py-2.5 text-sm outline-none"
          />
          <div className="flex justify-end gap-2">
            <button
              type="button"
              onClick={() => setShowPitchForm(false)}
              className="rounded-xl border border-[var(--border)] px-4 py-2 text-xs font-semibold"
            >
              Cancel
            </button>
            <button
              type="submit"
              className="rounded-xl bg-[var(--accent)] px-4 py-2 text-xs font-semibold text-[var(--accent-fg)]"
            >
              Publish Pitch
            </button>
          </div>
        </form>
      )}

      <div className="grid lg:grid-cols-12 gap-6">
        {/* Idea Pitches */}
        <div className="lg:col-span-5 space-y-4">
          <p className="text-xs font-bold uppercase tracking-wider text-[var(--text-muted)]">
            Idea Pitches ({channelIdeas.length})
          </p>
          {channelIdeas.map((idea) => {
            const author = profiles.find((p) => p.id === idea.author_id);
            const voted = idea.upvotes.includes(currentUserId);
            return (
              <div key={idea.id} className="vantage-card rounded-3xl p-5 space-y-3">
                <div className="flex items-start justify-between gap-3">
                  <div>
                    <h3 className="font-display text-base font-bold">{idea.title}</h3>
                    {author && (
                      <button
                        onClick={() => onInspectMember(author)}
                        className="text-[11px] text-[var(--text-muted)] hover:underline"
                      >
                        by {author.full_name}
                      </button>
                    )}
                  </div>
                  <button
                    onClick={() => onToggleUpvote(idea.id)}
                    className={`inline-flex items-center gap-1 rounded-xl px-2.5 py-1.5 text-xs font-bold border transition ${
                      voted
                        ? 'border-[var(--border-strong)] bg-[var(--accent-soft)] text-[var(--accent-bright)]'
                        : 'border-[var(--border)] text-[var(--text-secondary)]'
                    }`}
                  >
                    <ArrowBigUp className="h-4 w-4" />
                    {idea.upvotes.length}
                  </button>
                </div>

                <p className="text-xs text-[var(--text-secondary)]">
                  <strong>Problem:</strong> {idea.problem}
                </p>
                <p className="text-xs text-[var(--text-secondary)]">
                  <strong>Solution:</strong> {idea.solution}
                </p>

                <div className="flex flex-wrap items-center justify-between gap-2 pt-1">
                  <div className="flex flex-wrap gap-1">
                    {idea.tech_stack.map((t) => (
                      <span
                        key={t}
                        className="rounded-md bg-[var(--bg-subtle)] px-2 py-0.5 text-[10px] font-medium"
                      >
                        {t}
                      </span>
                    ))}
                  </div>
                  {idea.status === 'promoted' ? (
                    <span className="inline-flex items-center gap-1 rounded-full bg-emerald-500/15 px-2.5 py-1 text-[10px] font-bold text-emerald-500">
                      <Sparkles className="h-3 w-3" /> Promoted
                    </span>
                  ) : (
                    <button
                      onClick={() => onPromoteIdea(idea)}
                      className="inline-flex items-center gap-1 rounded-xl border border-[var(--border-strong)] px-2.5 py-1 text-[11px] font-semibold text-[var(--accent-bright)] hover:bg-[var(--accent-soft)] transition"
                    >
                      <Rocket className="h-3 w-3" /> Promote to Project
                    </button>
                  )}
                </div>
              </div>
            );
          })}
        </div>

        {/* Live Brainstorming Chat */}
        <div className="lg:col-span-7 vantage-card rounded-3xl flex flex-col h-[560px] overflow-hidden">
          <div className="border-b border-[var(--border)] px-5 py-3.5">
            <p className="font-display text-sm font-bold">#{activeChannel?.name}</p>
            <p className="text-xs text-[var(--text-muted)]">{activeChannel?.description}</p>
          </div>

          <div className="flex-1 overflow-y-auto p-5 space-y-3">
            {channelMessages.map((msg) => {
              const author = profiles.find((p) => p.id === msg.author_id);
              const isMe = msg.author_id === currentUserId;
              return (
                <div
                  key={msg.id}
                  className={`flex flex-col ${isMe ? 'items-end' : 'items-start'}`}
                >
                  <div className="flex items-center gap-2 mb-1 px-1">
                    <button
                      onClick={() => author && onInspectMember(author)}
                      className="text-[11px] font-semibold text-[var(--text-muted)] hover:underline"
                    >
                      {author?.full_name ?? 'Member'}
                    </button>
                    {msg.pending_sync && (
                      <span className="text-[10px] text-amber-500 font-semibold">
                        Queued offline
                      </span>
                    )}
                  </div>
                  <div
                    className={`max-w-[82%] rounded-2xl px-4 py-2.5 text-sm leading-relaxed ${
                      isMe
                        ? 'bg-[var(--accent)] text-[var(--accent-fg)]'
                        : 'border border-[var(--border)] bg-[var(--bg-elevated)]'
                    }`}
                  >
                    {msg.content}
                  </div>
                </div>
              );
            })}
          </div>

          <form
            onSubmit={handleSend}
            className="border-t border-[var(--border)] p-3.5 flex gap-2"
          >
            <input
              value={chatInput}
              onChange={(e) => setChatInput(e.target.value)}
              placeholder={`Message #${activeChannel?.name ?? 'channel'} (works offline)...`}
              className="flex-1 rounded-xl border border-[var(--border)] bg-[var(--bg-elevated)] px-3.5 py-2.5 text-sm outline-none focus:border-[var(--border-strong)]"
            />
            <button
              type="submit"
              className="inline-flex items-center gap-1.5 rounded-xl bg-[var(--accent)] px-4 py-2.5 text-xs font-semibold text-[var(--accent-fg)]"
            >
              <Send className="h-4 w-4" />
              Send
            </button>
          </form>
        </div>
      </div>
    </div>
  );
};

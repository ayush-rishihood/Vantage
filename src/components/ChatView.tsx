import React, { useEffect, useMemo, useRef, useState } from 'react';
import {
  ArrowDown,
  ArrowLeft,
  Hash,
  MessageSquarePlus,
  Pencil,
  Plus,
  Reply,
  Search,
  Send,
  SmilePlus,
  Trash2,
  Users,
  X,
} from 'lucide-react';
import { canManageChannels, getRemainingDailyChannels } from '../lib/syncEngine';
import { ConfirmDialog } from './ui/ConfirmDialog';
import type {
  ChatMessage,
  ChatRoomTarget,
  Idea,
  IdeaChannel,
  Profile,
  SendChatMessageFn,
} from '../types/vantage';

interface ChatViewProps {
  channels: IdeaChannel[];
  ideas: Idea[];
  messages: ChatMessage[];
  profiles: Profile[];
  currentUser: Profile;
  activeRoom: ChatRoomTarget;
  initialMobilePane?: 'list' | 'thread';
  readTimestamps: Record<string, string>;
  onSelectRoom: (room: ChatRoomTarget) => void;
  onMarkRoomRead: (roomKey: string, latestIso?: string) => void;
  onSendMessage: SendChatMessageFn;
  onToggleReaction: (messageId: string, emoji: string) => Promise<void>;
  onCreateChannel: (name: string, description: string) => Promise<IdeaChannel | null>;
  onUpdateChannel?: (id: string, input: { name: string; description: string }) => Promise<boolean>;
  onDeleteChannel?: (id: string) => Promise<boolean>;
  onInspectMember: (member: Profile) => void;
  onJumpToIdea?: (ideaId: string) => void;
}

const REACTION_EMOJIS = ['👍', '🔥', '💡', '🚀', '❤️'];

function getRoomKey(room: ChatRoomTarget): string {
  return room.kind === 'channel' ? `channel:${room.channelId}` : `dm:${room.peerId}`;
}

function formatTime(iso: string): string {
  try {
    return new Date(iso).toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' });
  } catch {
    return '';
  }
}

function formatDateLabel(iso: string): string {
  const d = new Date(iso);
  const now = new Date();
  const today = new Date(now.getFullYear(), now.getMonth(), now.getDate()).getTime();
  const target = new Date(d.getFullYear(), d.getMonth(), d.getDate()).getTime();
  const diffDays = Math.round((today - target) / 86400000);
  if (diffDays === 0) return 'Today';
  if (diffDays === 1) return 'Yesterday';
  return d.toLocaleDateString([], { month: 'short', day: 'numeric' });
}

export const ChatView: React.FC<ChatViewProps> = ({
  channels,
  ideas,
  messages,
  profiles,
  currentUser,
  activeRoom,
  initialMobilePane = 'list',
  readTimestamps,
  onSelectRoom,
  onMarkRoomRead,
  onSendMessage,
  onToggleReaction,
  onCreateChannel,
  onUpdateChannel,
  onDeleteChannel,
  onInspectMember,
  onJumpToIdea,
}) => {
  const [mobilePane, setMobilePane] = useState<'list' | 'thread'>(initialMobilePane);
  const [roomSearch, setRoomSearch] = useState('');
  const [msgSearch, setMsgSearch] = useState('');
  const [draft, setDraft] = useState('');
  const [replyTo, setReplyTo] = useState<ChatMessage | null>(null);
  const [reactionPickerId, setReactionPickerId] = useState<string | null>(null);
  const [showNewChannel, setShowNewChannel] = useState(false);
  const [newChName, setNewChName] = useState('');
  const [newChDesc, setNewChDesc] = useState('');
  const [editingChannel, setEditingChannel] = useState<IdeaChannel | null>(null);
  const [editChName, setEditChName] = useState('');
  const [editChDesc, setEditChDesc] = useState('');
  const [deletingChannel, setDeletingChannel] = useState<IdeaChannel | null>(null);
  const [showNewDm, setShowNewDm] = useState(false);
  const [isNearBottom, setIsNearBottom] = useState(true);
  const [highlightedId, setHighlightedId] = useState<string | null>(null);

  const canManage = useMemo(() => canManageChannels(currentUser), [currentUser]);
  const channelQuota = useMemo(
    () => getRemainingDailyChannels(channels, currentUser),
    [channels, currentUser]
  );

  const scrollRef = useRef<HTMLDivElement | null>(null);
  const composerRef = useRef<HTMLTextAreaElement | null>(null);

  const approvedPeers = useMemo(
    () => profiles.filter((p) => p.status === 'approved' && p.id !== currentUser.id),
    [profiles, currentUser.id]
  );

  // Compute unread counts per channel & DM
  const channelRows = useMemo(() => {
    const q = roomSearch.trim().toLowerCase();
    return channels
      .filter((c) => !q || c.name.toLowerCase().includes(q))
      .map((ch) => {
        const key = `channel:${ch.id}`;
        const lastRead = readTimestamps[key] ?? '';
        const chMsgs = messages.filter((m) => m.channel_id === ch.id && !m.recipient_id);
        const unread = chMsgs.filter(
          (m) => m.author_id !== currentUser.id && (!lastRead || m.created_at > lastRead)
        ).length;
        return { channel: ch, unread, latest: chMsgs[chMsgs.length - 1] };
      });
  }, [channels, messages, readTimestamps, currentUser.id, roomSearch]);

  const dmRows = useMemo(() => {
    const q = roomSearch.trim().toLowerCase();
    return approvedPeers
      .filter((p) => !q || p.full_name.toLowerCase().includes(q))
      .map((peer) => {
        const key = `dm:${peer.id}`;
        const lastRead = readTimestamps[key] ?? '';
        const dmMsgs = messages.filter(
          (m) =>
            (m.author_id === currentUser.id && m.recipient_id === peer.id) ||
            (m.author_id === peer.id && m.recipient_id === currentUser.id)
        );
        const unread = dmMsgs.filter(
          (m) => m.author_id === peer.id && (!lastRead || m.created_at > lastRead)
        ).length;
        return { peer, unread, latest: dmMsgs[dmMsgs.length - 1] };
      })
      .filter((row) => row.latest || (activeRoom.kind === 'dm' && activeRoom.peerId === row.peer.id));
  }, [approvedPeers, messages, readTimestamps, currentUser.id, roomSearch, activeRoom]);

  // Active room messages
  const roomMessages = useMemo(() => {
    const q = msgSearch.trim().toLowerCase();
    const list = messages.filter((m) => {
      if (activeRoom.kind === 'channel') {
        return m.channel_id === activeRoom.channelId && !m.recipient_id;
      }
      return (
        (m.author_id === currentUser.id && m.recipient_id === activeRoom.peerId) ||
        (m.author_id === activeRoom.peerId && m.recipient_id === currentUser.id)
      );
    });
    const sorted = [...list].sort((a, b) => a.created_at.localeCompare(b.created_at));
    return q ? sorted.filter((m) => m.content.toLowerCase().includes(q)) : sorted;
  }, [messages, activeRoom, currentUser.id, msgSearch]);

  const activeRoomKey = getRoomKey(activeRoom);
  const lastReadAt = readTimestamps[activeRoomKey] ?? '';

  // Mark room read when viewing
  useEffect(() => {
    const latest = roomMessages[roomMessages.length - 1];
    if (latest) {
      onMarkRoomRead(activeRoomKey, latest.created_at);
    }
  }, [activeRoomKey, roomMessages, onMarkRoomRead]);

  // Auto-scroll when near bottom
  useEffect(() => {
    if (isNearBottom && scrollRef.current) {
      scrollRef.current.scrollTop = scrollRef.current.scrollHeight;
    }
  }, [roomMessages.length, activeRoomKey, isNearBottom]);

  const handleScroll = () => {
    const el = scrollRef.current;
    if (!el) return;
    const dist = el.scrollHeight - el.scrollTop - el.clientHeight;
    setIsNearBottom(dist < 90);
  };

  const scrollToLatest = () => {
    if (scrollRef.current) {
      scrollRef.current.scrollTo({ top: scrollRef.current.scrollHeight, behavior: 'smooth' });
      setIsNearBottom(true);
    }
  };

  const handleSend = async () => {
    if (!draft.trim()) return;
    const content = draft.trim();
    setDraft('');
    if (composerRef.current) composerRef.current.style.height = 'auto';

    await onSendMessage({
      channelId: activeRoom.kind === 'channel' ? activeRoom.channelId : null,
      recipientId: activeRoom.kind === 'dm' ? activeRoom.peerId : null,
      content,
      ideaId: activeRoom.kind === 'channel' ? activeRoom.ideaId ?? null : null,
      replyToId: replyTo?.id ?? null,
    });
    setReplyTo(null);
    setIsNearBottom(true);
  };

  const handleCreateChannel = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!newChName.trim()) return;
    const created = await onCreateChannel(newChName.trim(), newChDesc.trim());
    setNewChName('');
    setNewChDesc('');
    setShowNewChannel(false);
    if (created) {
      onSelectRoom({ kind: 'channel', channelId: created.id });
      setMobilePane('thread');
    }
  };

  const activeChannel =
    activeRoom.kind === 'channel'
      ? channels.find((c) => c.id === activeRoom.channelId) ?? channels[0]
      : null;
  const activePeer =
    activeRoom.kind === 'dm'
      ? profiles.find((p) => p.id === activeRoom.peerId) ?? null
      : null;

  const firstUnreadIndex = useMemo(() => {
    if (!lastReadAt) return -1;
    return roomMessages.findIndex(
      (m) => m.author_id !== currentUser.id && m.created_at > lastReadAt
    );
  }, [roomMessages, lastReadAt, currentUser.id]);

  return (
    <div className="vantage-card rounded-3xl overflow-hidden flex h-[calc(100dvh-11rem)] md:h-[calc(100vh-8.5rem)] min-h-[480px]">
      {/* Left Room Sidebar (Desktop always visible; Mobile visible when mobilePane === 'list') */}
      <aside
        className={`${
          mobilePane === 'list' ? 'flex' : 'hidden'
        } md:flex flex-col w-full md:w-72 lg:w-80 border-r border-[var(--border)] bg-[var(--bg-glass)] shrink-0`}
      >
        <div className="p-3.5 border-b border-[var(--border)] space-y-2.5">
          <div className="flex items-center justify-between">
            <h1 className="font-display text-base font-extrabold">Conversations</h1>
            <div className="flex gap-1">
              <button
                onClick={() => setShowNewDm((v) => !v)}
                title="New Direct Message"
                aria-label="New Direct Message"
                className="rounded-lg p-1.5 text-[var(--text-secondary)] hover:bg-[var(--accent-soft)]"
              >
                <MessageSquarePlus className="h-4 w-4" />
              </button>
              <button
                onClick={() => setShowNewChannel((v) => !v)}
                title="Create Channel"
                aria-label="Create Channel"
                className="rounded-lg p-1.5 text-[var(--text-secondary)] hover:bg-[var(--accent-soft)]"
              >
                <Plus className="h-4 w-4" />
              </button>
            </div>
          </div>

          <div className="flex items-center gap-2 rounded-xl border border-[var(--border)] bg-[var(--bg-elevated)] px-2.5 py-1.5">
            <Search className="h-3.5 w-3.5 text-[var(--text-muted)]" />
            <input
              value={roomSearch}
              onChange={(e) => setRoomSearch(e.target.value)}
              placeholder="Filter rooms or people..."
              className="w-full bg-transparent text-xs outline-none placeholder:text-[var(--text-muted)]"
            />
          </div>

          {showNewChannel && (
            <form
              onSubmit={handleCreateChannel}
              className="rounded-xl border border-[var(--border-strong)] bg-[var(--bg-elevated)] p-2.5 space-y-2"
            >
              {channelQuota.limit !== null && (
                <p
                  className={`text-[10px] font-semibold ${
                    channelQuota.remaining === 0 ? 'text-rose-400' : 'text-[var(--text-muted)]'
                  }`}
                >
                  {channelQuota.remaining === 0
                    ? 'Daily limit reached: Builders can create 2 channels per 24h.'
                    : `${channelQuota.remaining} of ${channelQuota.limit} channels remaining today`}
                </p>
              )}
              <input
                required
                disabled={channelQuota.remaining <= 0}
                value={newChName}
                onChange={(e) => setNewChName(e.target.value)}
                placeholder="Channel name (e.g. rust-club)"
                className="w-full rounded-lg border border-[var(--border)] bg-transparent px-2.5 py-1.5 text-xs outline-none disabled:opacity-50"
              />
              <input
                disabled={channelQuota.remaining <= 0}
                value={newChDesc}
                onChange={(e) => setNewChDesc(e.target.value)}
                placeholder="Topic description"
                className="w-full rounded-lg border border-[var(--border)] bg-transparent px-2.5 py-1.5 text-xs outline-none disabled:opacity-50"
              />
              <div className="flex justify-end gap-1.5">
                <button
                  type="button"
                  onClick={() => setShowNewChannel(false)}
                  className="rounded-lg px-2 py-1 text-[11px] text-[var(--text-muted)]"
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  disabled={channelQuota.remaining <= 0 || !newChName.trim()}
                  className="rounded-lg bg-[var(--accent)] px-2.5 py-1 text-[11px] font-semibold text-[var(--accent-fg)] disabled:opacity-40"
                >
                  Create
                </button>
              </div>
            </form>
          )}

          {showNewDm && (
            <div className="rounded-xl border border-[var(--border-strong)] bg-[var(--bg-elevated)] p-2 space-y-1 max-h-40 overflow-y-auto">
              <p className="px-1.5 text-[10px] font-bold uppercase tracking-wider text-[var(--text-muted)]">
                Start 1:1 Direct Message
              </p>
              {approvedPeers.map((peer) => (
                <button
                  key={peer.id}
                  onClick={() => {
                    onSelectRoom({ kind: 'dm', peerId: peer.id });
                    setShowNewDm(false);
                    setMobilePane('thread');
                  }}
                  className="flex w-full items-center justify-between rounded-lg px-2 py-1.5 text-xs hover:bg-[var(--accent-soft)]"
                >
                  <span className="font-medium truncate">{peer.full_name}</span>
                  <span className="text-[10px] text-[var(--text-muted)]">{peer.availability}</span>
                </button>
              ))}
            </div>
          )}
        </div>

        <div className="flex-1 overflow-y-auto p-2.5 space-y-4">
          <div className="space-y-1">
            <p className="px-2 text-[10px] font-bold uppercase tracking-wider text-[var(--text-muted)]">
              Channels
            </p>
            {channelRows.map(({ channel, unread }) => {
              const selected =
                activeRoom.kind === 'channel' && activeRoom.channelId === channel.id;
              return (
                <button
                  key={channel.id}
                  onClick={() => {
                    onSelectRoom({ kind: 'channel', channelId: channel.id });
                    setMobilePane('thread');
                  }}
                  className={`flex w-full items-center justify-between rounded-xl px-3 py-2 text-left text-xs font-medium ${
                    selected
                      ? 'bg-[var(--accent)] text-[var(--accent-fg)]'
                      : 'text-[var(--text-secondary)] hover:bg-[var(--accent-soft)]'
                  }`}
                >
                  <span className="flex items-center gap-2 truncate">
                    <Hash className="h-3.5 w-3.5 shrink-0 opacity-80" />
                    <span className="truncate">{channel.name}</span>
                  </span>
                  {unread > 0 && (
                    <span className="rounded-full bg-blue-500 px-1.5 py-0.5 text-[10px] font-bold text-white tabular-nums">
                      {unread}
                    </span>
                  )}
                </button>
              );
            })}
          </div>

          <div className="space-y-1">
            <p className="px-2 text-[10px] font-bold uppercase tracking-wider text-[var(--text-muted)]">
              Direct Messages
            </p>
            {dmRows.length === 0 ? (
              <p className="px-2 py-1 text-[11px] text-[var(--text-muted)]">
                Tap <MessageSquarePlus className="inline h-3 w-3" /> to message a peer
              </p>
            ) : (
              dmRows.map(({ peer, unread }) => {
                const selected = activeRoom.kind === 'dm' && activeRoom.peerId === peer.id;
                return (
                  <button
                    key={peer.id}
                    onClick={() => {
                      onSelectRoom({ kind: 'dm', peerId: peer.id });
                      setMobilePane('thread');
                    }}
                    className={`flex w-full items-center justify-between rounded-xl px-3 py-2 text-left text-xs font-medium ${
                      selected
                        ? 'bg-[var(--accent)] text-[var(--accent-fg)]'
                        : 'text-[var(--text-secondary)] hover:bg-[var(--accent-soft)]'
                    }`}
                  >
                    <span className="flex items-center gap-2 truncate">
                      <Users className="h-3.5 w-3.5 shrink-0 opacity-80" />
                      <span className="truncate">{peer.full_name}</span>
                    </span>
                    {unread > 0 && (
                      <span className="rounded-full bg-blue-500 px-1.5 py-0.5 text-[10px] font-bold text-white tabular-nums">
                        {unread}
                      </span>
                    )}
                  </button>
                );
              })
            )}
          </div>
        </div>
      </aside>

      {/* Right Thread Canvas */}
      <section
        className={`${
          mobilePane === 'thread' ? 'flex' : 'hidden'
        } md:flex flex-1 flex-col min-w-0 relative`}
      >
        {/* Thread Header */}
        <div className="border-b border-[var(--border)] px-4 py-3 flex items-center justify-between gap-3">
          <div className="flex items-center gap-2.5 min-w-0">
            <button
              onClick={() => setMobilePane('list')}
              aria-label="Back to rooms"
              className="md:hidden rounded-lg p-1.5 hover:bg-[var(--accent-soft)]"
            >
              <ArrowLeft className="h-4 w-4" />
            </button>
            <div className="min-w-0">
              <h2 className="font-display text-sm font-extrabold truncate flex items-center gap-1.5">
                {activeChannel ? (
                  <>
                    <Hash className="h-4 w-4 text-[var(--accent-bright)]" />
                    {activeChannel.name}
                  </>
                ) : (
                  activePeer?.full_name ?? 'Direct Message'
                )}
              </h2>
              <p className="text-[11px] text-[var(--text-muted)] truncate">
                {activeChannel
                  ? activeChannel.description
                  : activePeer?.role_title ?? '1:1 Conversation'}
              </p>
            </div>
          </div>

          <div className="flex items-center gap-2 shrink-0">
            {activeChannel && canManage && onUpdateChannel && (
              <button
                type="button"
                onClick={() => {
                  setEditingChannel(activeChannel);
                  setEditChName(activeChannel.name);
                  setEditChDesc(activeChannel.description || '');
                }}
                title="Edit channel"
                aria-label="Edit channel"
                className="rounded-lg p-1.5 text-[var(--text-secondary)] hover:bg-[var(--accent-soft)]"
              >
                <Pencil className="h-3.5 w-3.5" />
              </button>
            )}
            {activeChannel && canManage && onDeleteChannel && channels.length > 1 && (
              <button
                type="button"
                onClick={() => setDeletingChannel(activeChannel)}
                title="Remove channel"
                aria-label="Remove channel"
                className="rounded-lg p-1.5 text-rose-400 hover:bg-rose-500/10"
              >
                <Trash2 className="h-3.5 w-3.5" />
              </button>
            )}
            <div className="hidden sm:flex items-center gap-1.5 rounded-xl border border-[var(--border)] bg-[var(--bg-elevated)] px-2.5 py-1.5 w-44">
              <Search className="h-3 w-3 text-[var(--text-muted)]" />
              <input
                value={msgSearch}
                onChange={(e) => setMsgSearch(e.target.value)}
                placeholder="Find in thread..."
                className="w-full bg-transparent text-[11px] outline-none"
              />
            </div>
          </div>
        </div>

        {editingChannel && activeChannel?.id === editingChannel.id && onUpdateChannel && (
          <form
            onSubmit={async (e) => {
              e.preventDefault();
              if (!editChName.trim()) return;
              const ok = await onUpdateChannel(editingChannel.id, {
                name: editChName.trim(),
                description: editChDesc.trim(),
              });
              if (ok) setEditingChannel(null);
            }}
            className="border-b border-[var(--border)] bg-[var(--bg-elevated)] px-4 py-2.5 flex flex-wrap items-center gap-2"
          >
            <input
              required
              value={editChName}
              onChange={(e) => setEditChName(e.target.value)}
              placeholder="Channel name"
              className="rounded-lg border border-[var(--border)] bg-transparent px-2.5 py-1 text-xs outline-none flex-1 min-w-[140px]"
            />
            <input
              value={editChDesc}
              onChange={(e) => setEditChDesc(e.target.value)}
              placeholder="Topic description"
              className="rounded-lg border border-[var(--border)] bg-transparent px-2.5 py-1 text-xs outline-none flex-[2] min-w-[180px]"
            />
            <div className="flex items-center gap-1.5">
              <button
                type="button"
                onClick={() => setEditingChannel(null)}
                className="rounded-lg px-2.5 py-1 text-xs text-[var(--text-muted)]"
              >
                Cancel
              </button>
              <button
                type="submit"
                className="rounded-lg bg-[var(--accent)] px-3 py-1 text-xs font-semibold text-[var(--accent-fg)]"
              >
                Save
              </button>
            </div>
          </form>
        )}

        {/* Message Stream */}
        <div
          ref={scrollRef}
          onScroll={handleScroll}
          className="flex-1 overflow-y-auto px-4 py-4 space-y-1.5"
        >
          {roomMessages.length === 0 ? (
            <div className="h-full flex flex-col items-center justify-center text-center px-6">
              <p className="text-sm font-semibold">Start the conversation</p>
              <p className="text-xs text-[var(--text-muted)] mt-1">
                Messages work offline and sync automatically when reconnected.
              </p>
            </div>
          ) : (
            roomMessages.map((msg, idx) => {
              const prev = roomMessages[idx - 1];
              const dateLabel = formatDateLabel(msg.created_at);
              const prevDateLabel = prev ? formatDateLabel(prev.created_at) : null;
              const showDateDivider = dateLabel !== prevDateLabel;

              const sameAuthor =
                prev &&
                prev.author_id === msg.author_id &&
                !showDateDivider &&
                new Date(msg.created_at).getTime() -
                  new Date(prev.created_at).getTime() <
                  5 * 60 * 1000;

              const author = profiles.find((p) => p.id === msg.author_id);
              const isMe = msg.author_id === currentUser.id;
              const quoted = msg.reply_to_id
                ? roomMessages.find((m) => m.id === msg.reply_to_id)
                : null;
              const linkedIdea = msg.idea_id
                ? ideas.find((i) => i.id === msg.idea_id)
                : null;
              const reactions = Object.entries(msg.reactions ?? {}).filter(
                ([, users]) => users.length > 0
              );

              return (
                <React.Fragment key={msg.id}>
                  {showDateDivider && (
                    <div className="flex justify-center py-2">
                      <span className="rounded-full border border-[var(--border)] bg-[var(--bg-elevated)] px-3 py-0.5 text-[10px] font-semibold text-[var(--text-muted)]">
                        {dateLabel}
                      </span>
                    </div>
                  )}

                  {idx === firstUnreadIndex && (
                    <div className="flex items-center gap-2 py-1.5">
                      <div className="h-px flex-1 bg-blue-500/40" />
                      <span className="text-[10px] font-bold uppercase tracking-wider text-blue-500">
                        New Messages
                      </span>
                      <div className="h-px flex-1 bg-blue-500/40" />
                    </div>
                  )}

                  <div
                    id={`msg-${msg.id}`}
                    className={`group flex flex-col ${isMe ? 'items-end' : 'items-start'} ${
                      sameAuthor ? 'mt-0.5' : 'mt-3'
                    } ${highlightedId === msg.id ? 'ring-2 ring-blue-500/50 rounded-2xl p-1' : ''}`}
                  >
                    {!sameAuthor && (
                      <div className="flex items-center gap-2 mb-1 px-1">
                        <button
                          onClick={() => author && onInspectMember(author)}
                          className="text-[11px] font-bold text-[var(--text-secondary)] hover:underline"
                        >
                          {author?.full_name ?? 'Member'}
                        </button>
                        <span className="text-[10px] text-[var(--text-muted)] tabular-nums">
                          {formatTime(msg.created_at)}
                        </span>
                        {msg.pending_sync && (
                          <span className="rounded bg-amber-500/15 px-1.5 py-0.2 text-[10px] font-semibold text-amber-500">
                            Queued offline
                          </span>
                        )}
                      </div>
                    )}

                    <div className="relative max-w-[85%] sm:max-w-[72%]">
                      {linkedIdea && (
                        <button
                          onClick={() => onJumpToIdea?.(linkedIdea.id)}
                          className="mb-1 inline-flex items-center gap-1 rounded-lg bg-[var(--accent-soft)] px-2 py-0.5 text-[10px] font-semibold text-[var(--accent-bright)]"
                        >
                          💡 Idea: {linkedIdea.title}
                        </button>
                      )}

                      {quoted && (
                        <button
                          onClick={() => {
                            const el = document.getElementById(`msg-${quoted.id}`);
                            el?.scrollIntoView({ behavior: 'smooth', block: 'center' });
                            setHighlightedId(quoted.id);
                            setTimeout(() => setHighlightedId(null), 1600);
                          }}
                          className="mb-1 block w-full rounded-xl border-l-2 border-[var(--accent-bright)] bg-[var(--bg-subtle)] px-2.5 py-1 text-left text-[11px] text-[var(--text-muted)] truncate"
                        >
                          Replying to: {quoted.content}
                        </button>
                      )}

                      <div
                        className={`rounded-2xl px-3.5 py-2 text-sm leading-relaxed break-words ${
                          isMe
                            ? 'bg-[var(--accent)] text-[var(--accent-fg)]'
                            : 'border border-[var(--border)] bg-[var(--bg-elevated)]'
                        }`}
                      >
                        {msg.content}
                      </div>

                      {/* Hover Quick Actions */}
                      <div
                        className={`absolute -top-3 ${
                          isMe ? 'left-0 -translate-x-full pr-1.5' : 'right-0 translate-x-full pl-1.5'
                        } hidden group-hover:flex items-center gap-0.5`}
                      >
                        <button
                          onClick={() => setReplyTo(msg)}
                          title="Reply"
                          aria-label="Reply to message"
                          className="rounded-lg border border-[var(--border)] bg-[var(--bg-elevated)] p-1 text-[var(--text-muted)] hover:text-[var(--text-primary)]"
                        >
                          <Reply className="h-3 w-3" />
                        </button>
                        <button
                          onClick={() =>
                            setReactionPickerId(
                              reactionPickerId === msg.id ? null : msg.id
                            )
                          }
                          title="React"
                          aria-label="Add reaction"
                          className="rounded-lg border border-[var(--border)] bg-[var(--bg-elevated)] p-1 text-[var(--text-muted)] hover:text-[var(--text-primary)]"
                        >
                          <SmilePlus className="h-3 w-3" />
                        </button>
                      </div>

                      {reactionPickerId === msg.id && (
                        <div className="mt-1 inline-flex gap-1 rounded-full border border-[var(--border)] bg-[var(--bg-elevated)] px-2 py-1 shadow-md">
                          {REACTION_EMOJIS.map((emoji) => (
                            <button
                              key={emoji}
                              onClick={() => {
                                void onToggleReaction(msg.id, emoji);
                                setReactionPickerId(null);
                              }}
                              className="hover:scale-125 transition text-xs px-0.5"
                            >
                              {emoji}
                            </button>
                          ))}
                        </div>
                      )}

                      {reactions.length > 0 && (
                        <div className="mt-1 flex flex-wrap gap-1">
                          {reactions.map(([emoji, users]) => {
                            const reacted = users.includes(currentUser.id);
                            return (
                              <button
                                key={emoji}
                                onClick={() => void onToggleReaction(msg.id, emoji)}
                                className={`inline-flex items-center gap-1 rounded-full border px-2 py-0.5 text-[11px] tabular-nums transition ${
                                  reacted
                                    ? 'border-[var(--border-strong)] bg-[var(--accent-soft)] text-[var(--accent-bright)] font-semibold'
                                    : 'border-[var(--border)] bg-[var(--bg-elevated)]'
                                }`}
                              >
                                <span>{emoji}</span>
                                <span>{users.length}</span>
                              </button>
                            );
                          })}
                        </div>
                      )}
                    </div>
                  </div>
                </React.Fragment>
              );
            })
          )}
        </div>

        {/* Jump to Latest FAB */}
        {!isNearBottom && (
          <button
            onClick={scrollToLatest}
            className="absolute bottom-20 right-5 inline-flex items-center gap-1.5 rounded-full bg-[var(--accent)] px-3 py-1.5 text-xs font-semibold text-[var(--accent-fg)] shadow-lg"
          >
            <ArrowDown className="h-3.5 w-3.5" /> Jump to latest
          </button>
        )}

        {/* Composer */}
        <div className="border-t border-[var(--border)] p-3 space-y-2 bg-[var(--bg-glass)]">
          {replyTo && (
            <div className="flex items-center justify-between rounded-xl bg-[var(--accent-soft)] px-3 py-1.5 text-xs">
              <span className="truncate text-[var(--text-secondary)]">
                Replying to: <strong>{replyTo.content}</strong>
              </span>
              <button onClick={() => setReplyTo(null)} aria-label="Cancel reply">
                <X className="h-3.5 w-3.5" />
              </button>
            </div>
          )}

          <div className="flex items-end gap-2">
            <textarea
              ref={composerRef}
              rows={1}
              value={draft}
              onChange={(e) => {
                setDraft(e.target.value);
                e.target.style.height = 'auto';
                e.target.style.height = `${Math.min(e.target.scrollHeight, 120)}px`;
              }}
              onKeyDown={(e) => {
                if (e.key === 'Enter' && !e.shiftKey) {
                  e.preventDefault();
                  void handleSend();
                }
              }}
              placeholder={
                activeChannel
                  ? `Message #${activeChannel.name} (Enter to send)...`
                  : `Message ${activePeer?.full_name ?? ''}...`
              }
              className="flex-1 resize-none rounded-xl border border-[var(--border)] bg-[var(--bg-elevated)] px-3.5 py-2.5 text-sm outline-none focus:border-[var(--border-strong)]"
            />
            <button
              onClick={() => void handleSend()}
              aria-label="Send message"
              className="inline-flex items-center gap-1.5 rounded-xl bg-[var(--accent)] px-4 py-2.5 text-xs font-semibold text-[var(--accent-fg)] hover:opacity-95 shrink-0"
            >
              <Send className="h-4 w-4" />
              <span className="hidden sm:inline">Send</span>
            </button>
          </div>
        </div>
      </section>

      <ConfirmDialog
        open={Boolean(deletingChannel)}
        title="Remove channel"
        description={
          deletingChannel
            ? `Remove #${deletingChannel.name} from the community?`
            : ''
        }
        confirmLabel="Remove channel"
        variant="danger"
        subject={
          deletingChannel
            ? {
                name: `#${deletingChannel.name}`,
                subtitle: deletingChannel.description || 'Community channel',
              }
            : undefined
        }
        consequences={[
          'All messages and ideas inside this channel will be permanently removed.',
          'Only Stewards and the Founder can remove channels.',
        ]}
        onConfirm={async () => {
          if (!deletingChannel || !onDeleteChannel) return;
          const targetId = deletingChannel.id;
          const ok = await onDeleteChannel(targetId);
          if (ok) {
            setDeletingChannel(null);
            const fallback = channels.find((c) => c.id !== targetId);
            if (fallback) {
              onSelectRoom({ kind: 'channel', channelId: fallback.id });
            }
          }
        }}
        onClose={() => setDeletingChannel(null)}
      />
    </div>
  );
};

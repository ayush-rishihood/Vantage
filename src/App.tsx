import React, { useMemo, useState } from 'react';
import { AdminConsoleView } from './components/AdminConsoleView';
import { AppShell } from './components/AppShell';
import { AuthGate } from './components/AuthGate';
import { ChatView } from './components/ChatView';
import { CommandPalette } from './components/CommandPalette';
import { CommunityView } from './components/CommunityView';
import { InstallAppModal } from './components/InstallAppModal';
import { MemberProfileModal, MyProfileView } from './components/ProfileView';
import { ProjectsView } from './components/ProjectsView';
import { ThemeBackdrop } from './components/ThemeBackdrop';
import { SkeletonCard } from './components/ui/GlassPrimitives';
import { ToastContainer, type ToastItem } from './components/ui/Toast';
import { useThemeAndPwa } from './hooks/useThemeAndPwa';
import { useVantageStore } from './hooks/useVantageStore';
import { ADMIN_EMAIL, ENABLE_CHAT } from './lib/supabase';
import type { ChatRoomTarget, NavTab, Profile } from './types/vantage';

function getInitialTab(): NavTab {
  if (typeof window === 'undefined') return 'profile';
  const param = new URLSearchParams(window.location.search).get('tab');
  if (
    (param === 'chat' && ENABLE_CHAT) ||
    param === 'projects' ||
    param === 'community' ||
    param === 'profile'
  ) {
    return param;
  }
  return 'profile';
}

export function App() {
  const {
    theme,
    toggleTheme,
    platform,
    isInstalled,
    canInstall,
    canShowInstallCta,
    promptInstall,
    needRefresh,
    applyUpdate,
  } = useThemeAndPwa();

  const {
    snapshot,
    currentUser,
    isAdmin,
    canModerate,
    isOnline,
    isSyncing,
    outboxCount,
    loading,
    isSupabaseConfigured,
    authError,
    readTimestamps,
    signInWithGoogle,
    signOut,
    updateMyProfile,
    createProject,
    reviewProjectProposal,
    updateProject,
    deleteProject,
    addProjectTask,
    updateProjectTask,
    deleteProjectTask,
    toggleProjectTask,
    verifyProjectTask,
    setContributionOverride,
    createIdea,
    deleteIdea,
    toggleIdeaUpvote,
    promoteIdeaToProject,
    createChannel,
    updateChannel,
    deleteChannel,
    sendChatMessage,
    toggleMessageReaction,
    markRoomRead,
    setMemberStatus,
    setMemberRole,
    setProjectMemberRole,
    removeProjectMember,
    requestProjectJoin,
    reviewProjectJoinRequest,
    flushOutbox,
  } = useVantageStore();

  // Profile-first landing screen (or PWA shortcut ?tab=...)
  const [activeTab, setActiveTab] = useState<NavTab>(getInitialTab);
  const [commandOpen, setCommandOpen] = useState(false);
  const [installModalOpen, setInstallModalOpen] = useState(false);
  const [inspectedMember, setInspectedMember] = useState<Profile | null>(null);
  const [toasts, setToasts] = useState<ToastItem[]>([]);

  const pushToast = (kind: ToastItem['kind'], message: string) => {
    const id = `toast-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`;
    setToasts((prev) => [...prev.slice(-3), { id, kind, message }]);
    setTimeout(() => {
      setToasts((prev) => prev.filter((t) => t.id !== id));
    }, 4000);
  };
  const [focusedProjectId, setFocusedProjectId] = useState<string | undefined>(undefined);
  const [activeRoom, setActiveRoom] = useState<ChatRoomTarget>({
    kind: 'channel',
    channelId: snapshot.channels[0]?.id ?? 'ch-saas',
  });
  const [chatInitialPane, setChatInitialPane] = useState<'list' | 'thread'>('list');

  const pendingCount = snapshot.profiles.filter((p) => p.status === 'pending').length;

  const unreadChatCount = useMemo(() => {
    if (!currentUser) return 0;
    let total = 0;
    for (const ch of snapshot.channels) {
      const lastRead = readTimestamps[`channel:${ch.id}`] ?? '';
      total += snapshot.messages.filter(
        (m) =>
          m.channel_id === ch.id &&
          !m.recipient_id &&
          m.author_id !== currentUser.id &&
          (!lastRead || m.created_at > lastRead)
      ).length;
    }
    return total;
  }, [snapshot.channels, snapshot.messages, readTimestamps, currentUser]);

  const resolvedRoom: ChatRoomTarget = useMemo(() => {
    if (activeRoom.kind === 'channel') {
      const exists = snapshot.channels.some((c) => c.id === activeRoom.channelId);
      if (!exists && snapshot.channels[0]) {
        return { kind: 'channel', channelId: snapshot.channels[0].id };
      }
    }
    return activeRoom;
  }, [activeRoom, snapshot.channels]);

  const openChatRoom = (target: ChatRoomTarget) => {
    if (!ENABLE_CHAT) return;
    setActiveRoom(target);
    setChatInitialPane('thread');
    setActiveTab('chat');
  };

  return (
    <div className="min-h-screen relative">
      <ThemeBackdrop theme={theme} />

      {loading ? (
        <div className="relative z-10 min-h-screen flex items-center justify-center p-6">
          <div className="w-full max-w-2xl space-y-4">
            <SkeletonCard lines={2} />
            <div className="grid sm:grid-cols-2 gap-4">
              <SkeletonCard lines={3} />
              <SkeletonCard lines={3} />
            </div>
          </div>
        </div>
      ) : !currentUser || currentUser.status !== 'approved' ? (
        <AuthGate
          theme={theme}
          onToggleTheme={toggleTheme}
          isSupabaseConfigured={isSupabaseConfigured}
          currentUser={currentUser}
          authError={authError}
          onGoogleSignIn={signInWithGoogle}
          onSignOut={signOut}
        />
      ) : (
        <AppShell
          theme={theme}
          onToggleTheme={toggleTheme}
          activeTab={activeTab}
          onSelectTab={setActiveTab}
          currentUser={currentUser}
          isAdmin={isAdmin}
          unreadChatCount={unreadChatCount}
          pendingCount={pendingCount}
          isOnline={isOnline}
          isSyncing={isSyncing}
          outboxCount={outboxCount}
          canInstallPwa={canShowInstallCta}
          onInstallPwa={() => setInstallModalOpen(true)}
          needPwaRefresh={needRefresh}
          onApplyPwaRefresh={applyUpdate}
          onOpenCommandPalette={() => setCommandOpen(true)}
          onFlushOutbox={flushOutbox}
          onSignOut={signOut}
        >
          {activeTab === 'profile' && (
            <MyProfileView
              profile={currentUser}
              profiles={snapshot.profiles}
              projects={snapshot.projects}
              projectMembers={snapshot.projectMembers ?? []}
              tasks={snapshot.tasks}
              overrides={snapshot.overrides}
              channels={snapshot.channels}
              messages={snapshot.messages}
              readTimestamps={readTimestamps}
              onSave={updateMyProfile}
              onOpenChatRoom={openChatRoom}
              onOpenProjects={(pid) => {
                setFocusedProjectId(pid);
                setActiveTab('projects');
              }}
              onInspectMember={setInspectedMember}
            />
          )}

          {ENABLE_CHAT && activeTab === 'chat' && (
            <ChatView
              channels={snapshot.channels}
              ideas={snapshot.ideas}
              messages={snapshot.messages}
              profiles={snapshot.profiles}
              currentUser={currentUser}
              activeRoom={resolvedRoom}
              initialMobilePane={chatInitialPane}
              readTimestamps={readTimestamps}
              onSelectRoom={setActiveRoom}
              onMarkRoomRead={markRoomRead}
              onSendMessage={sendChatMessage}
              onToggleReaction={toggleMessageReaction}
              onCreateChannel={(name, description) =>
                createChannel({ name, description })
              }
              onUpdateChannel={updateChannel}
              onDeleteChannel={deleteChannel}
              onInspectMember={setInspectedMember}
              onJumpToIdea={() => setActiveTab('projects')}
            />
          )}

          {activeTab === 'projects' && (
            <ProjectsView
              projects={snapshot.projects}
              projectMembers={snapshot.projectMembers ?? []}
              projectJoinRequests={snapshot.projectJoinRequests ?? []}
              tasks={snapshot.tasks}
              profiles={snapshot.profiles}
              overrides={snapshot.overrides}
              ideas={snapshot.ideas}
              channels={snapshot.channels}
              currentUserId={currentUser.id}
              isAdmin={isAdmin}
              canModerate={canModerate}
              initialProjectId={focusedProjectId}
              onCreateProject={createProject}
              onReviewProjectProposal={reviewProjectProposal}
              onUpdateProject={updateProject}
              onDeleteProject={deleteProject}
              onSetProjectMemberRole={setProjectMemberRole}
              onRemoveProjectMember={removeProjectMember}
              onRequestProjectJoin={requestProjectJoin}
              onReviewProjectJoinRequest={reviewProjectJoinRequest}
              onAddTask={addProjectTask}
              onUpdateTask={updateProjectTask}
              onDeleteTask={deleteProjectTask}
              onToggleTask={toggleProjectTask}
              onVerifyTask={verifyProjectTask}
              onSetOverride={setContributionOverride}
              onCreateIdea={createIdea}
              onDeleteIdea={deleteIdea}
              onToggleUpvote={toggleIdeaUpvote}
              onPromoteIdea={promoteIdeaToProject}
              onDiscussIdeaInChat={(idea) => {
                openChatRoom({
                  kind: 'channel',
                  channelId: idea.channel_id || snapshot.channels[0]?.id || '',
                  ideaId: idea.id,
                });
              }}
              onInspectMember={setInspectedMember}
            />
          )}

          {activeTab === 'community' && (
            <CommunityView
              profiles={snapshot.profiles}
              projects={snapshot.projects}
              tasks={snapshot.tasks}
              ideas={snapshot.ideas}
              onInspectMember={setInspectedMember}
            />
          )}

          {activeTab === 'admin' && canModerate && (
            <AdminConsoleView
              profiles={snapshot.profiles}
              adminEmail={ADMIN_EMAIL}
              isFounder={isAdmin}
              onSetMemberStatus={setMemberStatus}
              onSetMemberRole={setMemberRole}
              onNotify={pushToast}
            />
          )}
        </AppShell>
      )}

      <CommandPalette
        open={commandOpen}
        onToggleOpen={() => setCommandOpen((o) => !o)}
        onClose={() => setCommandOpen(false)}
        theme={theme}
        onToggleTheme={toggleTheme}
        profiles={snapshot.profiles}
        projects={snapshot.projects}
        channels={snapshot.channels}
        onNavigate={setActiveTab}
        onOpenChannel={(channelId) => openChatRoom({ kind: 'channel', channelId })}
        onInspectMember={setInspectedMember}
      />

      <MemberProfileModal
        member={inspectedMember}
        onClose={() => setInspectedMember(null)}
        onMessageMember={(peerId) => openChatRoom({ kind: 'dm', peerId })}
      />

      <InstallAppModal
        open={installModalOpen}
        onClose={() => setInstallModalOpen(false)}
        theme={theme}
        platform={platform}
        canNativePrompt={canInstall}
        isInstalled={isInstalled}
        onTriggerNativeInstall={promptInstall}
      />

      <ToastContainer
        toasts={toasts}
        onDismiss={(id) => setToasts((prev) => prev.filter((t) => t.id !== id))}
      />
    </div>
  );
}

export default App;

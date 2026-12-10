import { useEffect } from 'react';
import { OfficeScene } from './office/OfficeScene';
import { TopBar } from './components/TopBar';
import { TeamDock } from './components/TeamDock';
import { InspectorPanel } from './components/InspectorPanel';
import { CompanyModals } from './components/CompanyModals';
import { CompanyDesigner } from './components/CompanyDesigner';
import { WorkspaceSetupModal } from './components/WorkspaceSetupModal';
import { FileShelfModal } from './components/FileShelfModal';
import { DeliveryHandoffBanner } from './components/DeliveryHandoffBanner';
import { InteractiveFolder3D } from './components/InteractiveFolder3D';
import { useCompanyStore } from './store/useCompanyStore';

export function App() {
  const {
    connect,
    loading,
    workspaceReady,
    agents,
    tasks,
    questions,
    deliveries,
    workspaceFiles,
    lighting,
    selectedAgentId,
    followSelected,
    panelOpen,
    openModal,
    arrivedDelivery,
    activeFolder,
    toast,
    setToast,
    selectAgent,
    setActiveTab,
    setOpenModal,
    notifyDeliveryArrived,
    dismissHandoffBanner,
    openDeliveryFolder,
    openAgentDelivery,
    openFileInFolder,
    closeActiveFolder,
    readWorkspaceFile,
    resolveSandboxWebsiteHtml,
  } = useCompanyStore();

  useEffect(() => {
    return connect();
  }, [connect]);

  useEffect(() => {
    if (!toast) return;
    const t = setTimeout(() => setToast(null), 4800);
    return () => clearTimeout(t);
  }, [toast, setToast]);

  const pendingQuestionsCount = questions.filter((q) => q.status === 'pending').length;
  const unopenedDeliveries = deliveries.filter((d) => !d.opened);
  const workspaceGateRequired = !loading && !workspaceReady;
  const showWorkspaceModal = workspaceGateRequired || openModal === 'workspace';

  return (
    <div className="app-shell">
      <TopBar />

      <main className="stage-viewport" aria-label="3D Virtual Startup Office">
        <OfficeScene
          agents={agents}
          tasks={tasks}
          workspaceFiles={workspaceFiles}
          lighting={lighting}
          selectedAgentId={selectedAgentId}
          followSelected={followSelected}
          panelOpen={panelOpen}
          hasPendingQuestions={pendingQuestionsCount > 0}
          pendingDeliveriesCount={unopenedDeliveries.length}
          onSelectAgent={(id) => selectAgent(id, Boolean(id))}
          onQuestionClick={(agentId) => {
            selectAgent(agentId, true);
            setOpenModal('questions');
          }}
          onDeliveryClick={(agentId) => void openAgentDelivery(agentId)}
          onDeliveryArrived={(agentId) => notifyDeliveryArrived(agentId)}
          onCeoDeskClick={() => {
            if (unopenedDeliveries.length > 0 && pendingQuestionsCount === 0) {
              void openDeliveryFolder(unopenedDeliveries[0]);
            } else {
              setOpenModal('questions');
            }
          }}
          onDeliveryTrayClick={() => {
            const next = unopenedDeliveries[0] ?? deliveries[0];
            if (next) void openDeliveryFolder(next);
          }}
          onTaskBoardClick={() => setActiveTab('board')}
          onFileShelfClick={() => setOpenModal('shelf')}
        />

        <TeamDock />
        <InspectorPanel />

        {/* Physical "Agent Handed You Work" Desk Card when agent arrives at CEO Desk */}
        <DeliveryHandoffBanner
          delivery={arrivedDelivery}
          onTakeAndOpen={(del) => void openDeliveryFolder(del)}
          onLeaveOnDesk={dismissHandoffBanner}
        />

        {/* Subtle interactive studio floor legend */}
        {!arrivedDelivery && (
          <div className="office-hint-bar" aria-hidden="true">
            <span>Drag to orbit · Scroll to zoom · Click the 3D File Shelf, Kanban Wall, CEO Desk, or any Employee</span>
          </div>
        )}

        {/* Live accessible toast notifications */}
        <div className="toast-region" role="status" aria-live="polite">
          {toast && <div className="toast-pill">{toast}</div>}
        </div>
      </main>

      {/* Modals & Interactive Physical Studio Overlays */}
      <CompanyModals />
      <CompanyDesigner />

      <WorkspaceSetupModal
        open={showWorkspaceModal}
        required={workspaceGateRequired}
        onClose={() => {
          if (openModal === 'workspace') setOpenModal(null);
        }}
      />

      <FileShelfModal
        open={openModal === 'shelf'}
        onClose={() => setOpenModal(null)}
        onInspectFile={(file) => openFileInFolder(file.path, { title: file.name, startOpen: false })}
        onSwitchFolder={() => setOpenModal('workspace')}
      />

      <InteractiveFolder3D
        target={activeFolder}
        onClose={closeActiveFolder}
        loadFile={readWorkspaceFile}
        resolveSandboxWebsiteHtml={resolveSandboxWebsiteHtml}
      />
    </div>
  );
}

export default App;

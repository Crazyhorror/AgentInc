import { useEffect, useMemo, useRef } from 'react';
import { Canvas, useFrame, useThree } from '@react-three/fiber';
import { OrbitControls } from '@react-three/drei';
import * as THREE from 'three';
import type { OrbitControls as OrbitControlsImpl } from 'three-stdlib';
import type {
  AgentProfile,
  LightingPreset,
  TaskItem,
  WorkspaceFileEntry,
} from '../../shared/types';
import { OfficeEnvironment } from './OfficeEnvironment';
import { AgentCharacter } from './AgentCharacter';
import { buildOfficeLayout, type Vec2 } from './navigation';

interface OfficeSceneProps {
  agents: AgentProfile[];
  tasks: TaskItem[];
  workspaceFiles: WorkspaceFileEntry[];
  lighting: LightingPreset;
  selectedAgentId: string | null;
  followSelected: boolean;
  /** The side panel covers the right of the canvas; keep the office in the visible part. */
  panelOpen: boolean;
  hasPendingQuestions: boolean;
  pendingDeliveriesCount: number;
  onSelectAgent: (agentId: string | null) => void;
  onQuestionClick: (agentId: string) => void;
  onDeliveryClick: (agentId: string) => void;
  onDeliveryArrived: (agentId: string) => void;
  onCeoDeskClick: () => void;
  onDeliveryTrayClick: () => void;
  onTaskBoardClick: () => void;
  onFileShelfClick: () => void;
}

const _projVec = new THREE.Vector3();

function CameraRigAndProjector({
  selectedAgentId,
  followSelected,
  positionsRef,
  tagNodesRef,
  landmarkNodesRef,
  wingWidth,
  panelOpen,
}: {
  wingWidth: number;
  panelOpen: boolean;
  selectedAgentId: string | null;
  followSelected: boolean;
  positionsRef: React.MutableRefObject<Record<string, Vec2>>;
  tagNodesRef: React.MutableRefObject<Record<string, HTMLDivElement | null>>;
  landmarkNodesRef: React.MutableRefObject<Record<string, HTMLDivElement | null>>;
}) {
  const controlsRef = useRef<OrbitControlsImpl>(null);
  // Centre the camera on the whole floor, including the east desk wing when the team is big.
  const centerX = wingWidth / 2;
  const desiredTarget = useRef(new THREE.Vector3(centerX, 0.7, -0.35));
  const { camera, size } = useThree();
  const fitKeyRef = useRef<string | null>(null);

  // Width hidden behind the side panel (368px + 14px margin); on narrow screens it overlays everything anyway.
  const rightInset = panelOpen && size.width > 900 ? 382 : 0;

  // Shift the rendered view so the office is centred in the part of the canvas you can see.
  useEffect(() => {
    if (!(camera instanceof THREE.OrthographicCamera)) return;
    if (rightInset > 0) camera.setViewOffset(size.width, size.height, rightInset / 2, 0, size.width, size.height);
    else camera.clearViewOffset();
    camera.updateProjectionMatrix();
  }, [camera, size.width, size.height, rightInset]);

  // Auto-fit orthographic zoom cleanly to viewport dimensions on mount & resize
  useEffect(() => {
    if (camera instanceof THREE.OrthographicCamera) {
      const visibleWidth = size.width - rightInset;
      const fitZoom = Math.max(14, Math.min(44, Math.min(visibleWidth / (22 + wingWidth), size.height / (16 + wingWidth * 0.55))));
      // Re-fit on first load and whenever the visible floor changes (team size, panel open/closed);
      // a plain window resize only clamps, so the user's own zoom survives.
      const fitKey = `${wingWidth}|${rightInset}`;
      if (fitKeyRef.current !== fitKey) {
        camera.zoom = fitZoom;
        camera.updateProjectionMatrix();
        fitKeyRef.current = fitKey;
      } else {
        camera.zoom = Math.max(18, Math.min(camera.zoom, fitZoom * 1.45));
        camera.updateProjectionMatrix();
      }
    }
  }, [camera, size.width, size.height, wingWidth, rightInset]);

  useFrame((_, rawDelta) => {
    const controls = controlsRef.current;
    const delta = Math.min(rawDelta, 0.05);

    if (controls && followSelected && selectedAgentId && positionsRef.current[selectedAgentId]) {
      const p = positionsRef.current[selectedAgentId];
      desiredTarget.current.set(p.x, 0.9, p.z);
      controls.target.lerp(desiredTarget.current, Math.min(1, delta * 4.5));
      controls.update();
    }

    // Project each character's overhead world point into crisp 2D screen coordinates
    const halfW = size.width * 0.5;
    const halfH = size.height * 0.5;
    const positions = positionsRef.current;
    const nodes = tagNodesRef.current;
    for (const id of Object.keys(nodes)) {
      const el = nodes[id];
      const pos = positions[id];
      if (!el || !pos) continue;
      _projVec.set(pos.x, 1.95, pos.z);
      _projVec.project(camera);
      const sx = _projVec.x * halfW + halfW;
      const sy = -_projVec.y * halfH + halfH;
      el.style.transform = `translate3d(${sx.toFixed(1)}px, ${sy.toFixed(1)}px, 0) translate(-50%, -100%)`;
      el.style.opacity = '1';
    }

    // Project interactive 3D office landmarks (File Shelf & CEO Delivery Tray)
    const landmarks: Record<string, [number, number, number]> = {
      file_shelf: [-6.32, 2.66, 1.65],
      ceo_tray: [4.0, 1.5, 4.4],
    };
    const lNodes = landmarkNodesRef.current;
    for (const key of Object.keys(landmarks)) {
      const el = lNodes[key];
      if (!el) continue;
      const [lx, ly, lz] = landmarks[key];
      _projVec.set(lx, ly, lz);
      _projVec.project(camera);
      const sx = _projVec.x * halfW + halfW;
      const sy = -_projVec.y * halfH + halfH;
      el.style.transform = `translate3d(${sx.toFixed(1)}px, ${sy.toFixed(1)}px, 0) translate(-50%, -100%)`;
      el.style.opacity = '1';
    }
  });

  return (
    <OrbitControls
      ref={controlsRef}
      makeDefault
      enableDamping
      dampingFactor={0.07}
      minZoom={12}
      maxZoom={85}
      minPolarAngle={Math.PI / 6}
      maxPolarAngle={Math.PI / 2.35}
      minAzimuthAngle={-Math.PI / 2.2}
      maxAzimuthAngle={Math.PI / 1.4}
      target={[centerX, 0.7, -0.35]}
    />
  );
}

export function OfficeScene({
  agents,
  tasks,
  workspaceFiles,
  lighting,
  selectedAgentId,
  followSelected,
  panelOpen,
  hasPendingQuestions,
  pendingDeliveriesCount,
  onSelectAgent,
  onQuestionClick,
  onDeliveryClick,
  onDeliveryArrived,
  onCeoDeskClick,
  onDeliveryTrayClick,
  onTaskBoardClick,
  onFileShelfClick,
}: OfficeSceneProps) {
  const agentIdsKey = agents.map((a) => a.id).join('|');
  // eslint-disable-next-line react-hooks/exhaustive-deps -- rebuild only when the roster changes, not on every state tick
  const layout = useMemo(() => buildOfficeLayout(agents.map((a) => a.id)), [agentIdsKey]);
  const positionsRef = useRef<Record<string, Vec2>>({});
  const tagNodesRef = useRef<Record<string, HTMLDivElement | null>>({});
  const landmarkNodesRef = useRef<Record<string, HTMLDivElement | null>>({});

  const bgByPreset: Record<LightingPreset, string> = {
    day: '#1e1915',
    sunset: '#271a19',
    night: '#100d0b',
  };

  const sunColor = lighting === 'sunset' ? '#fdba74' : lighting === 'night' ? '#818cf8' : '#fff8ed';
  const sunIntensity = lighting === 'night' ? 0.85 : lighting === 'sunset' ? 1.85 : 2.15;
  const ambientIntensity = lighting === 'night' ? 0.55 : lighting === 'sunset' ? 0.75 : 0.95;

  return (
    <div className="office-canvas-shell">
      <Canvas
        shadows
        orthographic
        dpr={[1, 2]}
        camera={{
          position: [16, 13.5, 16],
          zoom: 32,
          near: 0.1,
          far: 140,
        }}
        onPointerMissed={() => onSelectAgent(null)}
      >
        <color attach="background" args={[bgByPreset[lighting]]} />

        {/* Studio Isometric Lighting */}
        <hemisphereLight
          args={[lighting === 'night' ? '#4338ca' : '#f0f9ff', '#475569', ambientIntensity]}
        />
        <directionalLight
          position={[11, 18, 10]}
          intensity={sunIntensity}
          color={sunColor}
          castShadow
          shadow-mapSize={[2048, 2048]}
          shadow-camera-left={-11 - layout.wingWidth * 0.6}
          shadow-camera-right={11 + layout.wingWidth * 0.6}
          shadow-camera-top={11 + layout.wingWidth * 0.6}
          shadow-camera-bottom={-11 - layout.wingWidth * 0.6}
          shadow-bias={-0.0005}
        />
        <directionalLight
          position={[-10, 9, -8]}
          intensity={lighting === 'night' ? 0.5 : 0.55}
          color={lighting === 'sunset' ? '#f472b6' : '#bae6fd'}
        />

        {/* Actual 3D Startup Office Environment */}
        <OfficeEnvironment
          agents={agents}
          layout={layout}
          tasks={tasks}
          workspaceFiles={workspaceFiles}
          lighting={lighting}
          hasPendingQuestions={hasPendingQuestions}
          pendingDeliveriesCount={pendingDeliveriesCount}
          onCeoDeskClick={onCeoDeskClick}
          onDeliveryTrayClick={onDeliveryTrayClick}
          onTaskBoardClick={onTaskBoardClick}
          onFileShelfClick={onFileShelfClick}
        />

        {/* Animated Startup Employees (PM, Engineer, Designer, QA) */}
        {agents.map((agent, i) => (
          <AgentCharacter
            key={agent.id}
            agent={agent}
            slotIndex={i}
            layout={layout}
            isSelected={selectedAgentId === agent.id}
            onSelect={(id) => onSelectAgent(id)}
            onQuestionClick={(id) => onQuestionClick(id)}
            onDeliveryClick={(id) => onDeliveryClick(id)}
            onDeliveryArrived={(id) => onDeliveryArrived(id)}
            onPositionReport={(id, pos) => {
              positionsRef.current[id] = pos;
            }}
          />
        ))}

        <CameraRigAndProjector
          selectedAgentId={selectedAgentId}
          followSelected={followSelected}
          positionsRef={positionsRef}
          tagNodesRef={tagNodesRef}
          landmarkNodesRef={landmarkNodesRef}
          wingWidth={layout.wingWidth}
          panelOpen={panelOpen}
        />
      </Canvas>

      {/* Crisp 2D Projected Overhead Status & Name Badges + Interactive Office Landmarks */}
      <div className="agent-overlay-layer" aria-hidden="false">
        {/* Interactive 3D File Shelf Brass Plaque */}
        <div
          ref={(el) => {
            landmarkNodesRef.current.file_shelf = el;
          }}
          className="agent-3d-tag-wrap projected-tag"
        >
          <button
            type="button"
            className="office-landmark-plaque shelf-plaque"
            onClick={onFileShelfClick}
            title="Open the Office File Shelf to inspect all workspace files"
          >
            <span className="landmark-icon" aria-hidden="true">▤</span>
            <span>FILE SHELF</span>
            <span className="landmark-count">{workspaceFiles.length}</span>
          </button>
        </div>

        {/* Interactive CEO Desk Delivered Dossier Plaque */}
        {pendingDeliveriesCount > 0 && (
          <div
            ref={(el) => {
              landmarkNodesRef.current.ceo_tray = el;
            }}
            className="agent-3d-tag-wrap projected-tag"
          >
            <button
              type="button"
              className="office-landmark-plaque delivery-plaque"
              onClick={onDeliveryTrayClick}
              title="Open delivered dossier waiting on your desk"
            >
              <span className="landmark-icon" aria-hidden="true">📁</span>
              <span>
                {pendingDeliveriesCount} Delivered {pendingDeliveriesCount === 1 ? 'File' : 'Files'}
              </span>
            </button>
          </div>
        )}

        {agents.map((agent) => {
          const isSelected = selectedAgentId === agent.id;
          const showStatusBubble = agent.visualState !== 'IDLE' || isSelected;
          return (
            <div
              key={agent.id}
              ref={(el) => {
                tagNodesRef.current[agent.id] = el;
              }}
              className="agent-3d-tag-wrap projected-tag"
            >
              {showStatusBubble && (
                <button
                  type="button"
                  className={`agent-3d-bubble state-${agent.visualState.toLowerCase()}`}
                  onClick={() => {
                    if (agent.visualState === 'HAS_QUESTION') {
                      onQuestionClick(agent.id);
                    } else if (agent.visualState === 'DELIVERING') {
                      onDeliveryClick(agent.id);
                    } else {
                      onSelectAgent(agent.id);
                    }
                  }}
                >
                  {agent.visualState === 'HAS_QUESTION' && (
                    <>
                      <span>?</span>
                      <span>Question for CEO</span>
                    </>
                  )}
                  {agent.visualState === 'DELIVERING' && (
                    <>
                      <span>📁</span>
                      <span>Handing File — Take</span>
                    </>
                  )}
                  {agent.visualState === 'TASK_RECEIVED' && (
                    <>
                      <span>!</span>
                      <span>New Task!</span>
                    </>
                  )}
                  {agent.visualState === 'THINKING' && (
                    <>
                      <span>•••</span>
                      <span>Thinking</span>
                    </>
                  )}
                  {agent.visualState === 'WORKING' && (
                    <>
                      <span>⚡</span>
                      <span>{agent.activeTool ?? 'Working'}</span>
                    </>
                  )}
                  {agent.visualState === 'COLLABORATING' && (
                    <>
                      <span>💬</span>
                      <span>Syncing</span>
                    </>
                  )}
                  {agent.visualState === 'TASK_FINISHED' && (
                    <>
                      <span>✓</span>
                      <span>Done!</span>
                    </>
                  )}
                  {agent.visualState === 'ERROR' && (
                    <>
                      <span>!</span>
                      <span>Needs Check</span>
                    </>
                  )}
                  {agent.visualState === 'IDLE' && <span>{agent.statusDetail.slice(0, 26)}</span>}
                </button>
              )}
              <button
                type="button"
                className={`agent-3d-nameplate ${isSelected ? 'selected' : ''}`}
                style={{ borderColor: isSelected ? agent.accentColor : undefined }}
                onClick={() => onSelectAgent(agent.id)}
              >
                <span className="dot" style={{ backgroundColor: agent.accentColor }} />
                <span className="name">{agent.name.split(' ')[0]}</span>
                <span className="role">{agent.title}</span>
              </button>
            </div>
          );
        })}
      </div>
    </div>
  );
}

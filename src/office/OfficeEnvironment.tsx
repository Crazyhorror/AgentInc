import { useMemo, useState } from 'react';
import * as THREE from 'three';
import type { OfficeLayout } from './navigation';
import type {
  AgentProfile,
  AgentRole,
  LightingPreset,
  TaskItem,
  WorkspaceFileEntry,
  WorkspaceFileKind,
} from '../../shared/types';

interface OfficeEnvironmentProps {
  agents: AgentProfile[];
  layout: OfficeLayout;
  tasks: TaskItem[];
  workspaceFiles: WorkspaceFileEntry[];
  lighting: LightingPreset;
  hasPendingQuestions: boolean;
  pendingDeliveriesCount: number;
  onCeoDeskClick: () => void;
  onDeliveryTrayClick: () => void;
  onTaskBoardClick: () => void;
  onFileShelfClick: () => void;
}

const FILE_KIND_SPINE_COLORS: Record<WorkspaceFileKind, string> = {
  website: '#10b981',
  image: '#f43f5e',
  document: '#e6b15c',
  code: '#3b82f6',
  pdf: '#dc2626',
  binary: '#94a3b8',
};

function FileShelf3D({
  files,
  isNight,
  onClick,
}: {
  files: WorkspaceFileEntry[];
  isNight: boolean;
  onClick: () => void;
}) {
  const [hovered, setHovered] = useState(false);

  // Build up to 24 physical file spines / folders distributed across 3 open walnut tiers
  const shelfItems = useMemo(() => {
    const sample =
      files.length > 0
        ? files.slice(0, 24)
        : [
            { path: 'a', kind: 'document' as const },
            { path: 'b', kind: 'website' as const },
            { path: 'c', kind: 'code' as const },
            { path: 'd', kind: 'image' as const },
          ];
    return sample.map((f, idx) => {
      const tier = idx % 3; // 0 = bottom, 1 = middle, 2 = top
      const slot = Math.floor(idx / 3); // 0..7
      const z = -0.84 + slot * 0.235;
      const y = 0.56 + tier * 0.56;
      const height = 0.34 + ((idx * 17) % 10) * 0.011;
      const tilt = slot === 7 ? 0.14 : ((idx % 5) - 2) * 0.025;
      return {
        key: `${f.path}_${idx}`,
        y,
        z,
        height,
        tilt,
        color: FILE_KIND_SPINE_COLORS[f.kind] ?? '#d4a359',
      };
    });
  }, [files]);

  return (
    <group
      position={[-6.46, 0, 1.65]}
      onClick={(e) => {
        e.stopPropagation();
        onClick();
      }}
      onPointerOver={(e) => {
        e.stopPropagation();
        setHovered(true);
        document.body.style.cursor = 'pointer';
      }}
      onPointerOut={() => {
        setHovered(false);
        document.body.style.cursor = 'auto';
      }}
    >
      {/* Back walnut panel */}
      <mesh position={[-0.24, 1.18, 0]} castShadow receiveShadow>
        <boxGeometry args={[0.08, 2.36, 2.16]} />
        <meshStandardMaterial color="#3b2618" roughness={0.68} />
      </mesh>
      {/* Side walnut uprights */}
      {[-1.05, 1.05].map((sz, i) => (
        <mesh key={i} position={[0, 1.18, sz]} castShadow receiveShadow>
          <boxGeometry args={[0.56, 2.36, 0.08]} />
          <meshStandardMaterial color="#4a3020" roughness={0.62} />
        </mesh>
      ))}
      {/* Base plinth & 4 horizontal walnut shelves + top crown */}
      {[0.14, 0.36, 0.92, 1.48, 2.04, 2.34].map((sy, i) => (
        <mesh key={i} position={[0, sy, 0]} castShadow receiveShadow>
          <boxGeometry args={[i === 0 || i === 5 ? 0.62 : 0.54, i === 0 ? 0.24 : 0.06, 2.18]} />
          <meshStandardMaterial
            color={i === 5 ? '#593926' : '#4f3322'}
            roughness={0.55}
            emissive={hovered ? '#c88a32' : '#000000'}
            emissiveIntensity={hovered ? 0.25 : 0}
          />
        </mesh>
      ))}
      {/* Brushed brass corner trim pillars & header nameplate */}
      {[-1.06, 1.06].map((bz, i) => (
        <mesh key={i} position={[0.27, 1.24, bz]} castShadow>
          <cylinderGeometry args={[0.02, 0.02, 2.24, 8]} />
          <meshStandardMaterial
            color="#d4a359"
            metalness={0.78}
            roughness={0.26}
            emissive={hovered ? '#f59e0b' : '#000000'}
            emissiveIntensity={hovered ? 0.55 : 0}
          />
        </mesh>
      ))}
      {/* Brass ARCHIVE / WORK FILES top plaque */}
      <mesh position={[0.29, 2.2, 0]} castShadow>
        <boxGeometry args={[0.04, 0.14, 0.88]} />
        <meshStandardMaterial
          color="#d4a359"
          metalness={0.75}
          roughness={0.25}
          emissive="#f59e0b"
          emissiveIntensity={hovered ? 0.85 : isNight ? 0.35 : 0.15}
        />
      </mesh>
      {/* Dynamic physical folders, binders & portfolios representing workspace files */}
      {shelfItems.map((item) => (
        <group key={item.key} position={[0.04, item.y, item.z]} rotation={[item.tilt, 0, 0]}>
          <mesh castShadow receiveShadow>
            <boxGeometry args={[0.38, item.height, 0.11]} />
            <meshStandardMaterial
              color={item.color}
              roughness={0.55}
              emissive={hovered ? item.color : '#000000'}
              emissiveIntensity={hovered ? 0.25 : 0}
            />
          </mesh>
          {/* Cream spine label strip */}
          <mesh position={[0.195, item.height * 0.16, 0]}>
            <boxGeometry args={[0.012, 0.1, 0.085]} />
            <meshStandardMaterial color="#fef3c7" roughness={0.7} />
          </mesh>
        </group>
      ))}
      {/* Top decorative archive box & rolled blueprint tubes */}
      <mesh position={[0.02, 2.18, -0.58]} castShadow>
        <boxGeometry args={[0.38, 0.22, 0.54]} />
        <meshStandardMaterial color="#c89f74" roughness={0.78} />
      </mesh>
      <mesh position={[0.04, 2.13, 0.55]} rotation={[0, 0, Math.PI / 2]} castShadow>
        <cylinderGeometry args={[0.055, 0.055, 0.42, 10]} />
        <meshStandardMaterial color="#e0f2fe" roughness={0.6} />
      </mesh>
      <mesh position={[0.04, 2.13, 0.69]} rotation={[0, 0, Math.PI / 2]} castShadow>
        <cylinderGeometry args={[0.055, 0.055, 0.42, 10]} />
        <meshStandardMaterial color="#fde68a" roughness={0.6} />
      </mesh>
      {/* Warm gallery glow on hover or at night */}
      {(hovered || isNight) && (
        <pointLight
          position={[0.85, 1.55, 0]}
          color="#fbbf24"
          intensity={hovered ? 2.4 : 0.8}
          distance={4.2}
        />
      )}
    </group>
  );
}

function WallLogoEmblem({ isNight }: { isNight: boolean }) {
  return (
    <group position={[0, 3.38, -5.88]}>
      {/* Dark walnut mounting plaque */}
      <mesh castShadow>
        <boxGeometry args={[2.1, 0.56, 0.07]} />
        <meshStandardMaterial color="#1f1713" roughness={0.5} metalness={0.2} />
      </mesh>
      {/* Brass border trim */}
      <mesh position={[0, 0, 0.032]}>
        <boxGeometry args={[2.0, 0.46, 0.015]} />
        <meshStandardMaterial color="#2a201a" roughness={0.6} />
      </mesh>
      {/* Stylized Isometric 'A' prism emblem */}
      <mesh position={[-0.64, 0, 0.06]} rotation={[0, 0, Math.PI / 4]}>
        <octahedronGeometry args={[0.14, 0]} />
        <meshStandardMaterial
          color="#f59e0b"
          metalness={0.7}
          roughness={0.25}
          emissive="#f59e0b"
          emissiveIntensity={isNight ? 1.0 : 0.45}
        />
      </mesh>
      {/* Orbital ring around apex */}
      <mesh position={[-0.64, 0.02, 0.07]} rotation={[1.15, 0.35, 0]}>
        <torusGeometry args={[0.17, 0.016, 8, 24]} />
        <meshStandardMaterial
          color="#38bdf8"
          emissive="#38bdf8"
          emissiveIntensity={isNight ? 1.2 : 0.55}
        />
      </mesh>
      {/* Brass engraved wordmark bars */}
      <mesh position={[0.18, 0.06, 0.05]}>
        <boxGeometry args={[1.18, 0.1, 0.02]} />
        <meshStandardMaterial
          color="#e8c484"
          metalness={0.75}
          roughness={0.25}
          emissive="#d4a359"
          emissiveIntensity={isNight ? 0.5 : 0.15}
        />
      </mesh>
      <mesh position={[0.04, -0.09, 0.05]}>
        <boxGeometry args={[0.88, 0.045, 0.02]} />
        <meshStandardMaterial color="#94a3b8" roughness={0.5} />
      </mesh>
    </group>
  );
}

function PottedPlant({
  position,
  scale = 1,
}: {
  position: [number, number, number];
  scale?: number;
}) {
  return (
    <group position={position} scale={scale}>
      <mesh position={[0, 0.28, 0]} castShadow receiveShadow>
        <cylinderGeometry args={[0.26, 0.2, 0.56, 12]} />
        <meshStandardMaterial color="#d4845a" roughness={0.78} />
      </mesh>
      <mesh position={[0, 0.55, 0]} receiveShadow>
        <cylinderGeometry args={[0.23, 0.23, 0.04, 12]} />
        <meshStandardMaterial color="#4a3728" roughness={0.95} />
      </mesh>
      {[
        [0, 0.95, 0, 0.2, 0.4, 0],
        [-0.22, 0.85, 0.14, 0.45, 0.8, 0.5],
        [0.24, 0.88, -0.1, -0.3, -0.6, -0.45],
        [0.14, 0.98, 0.22, 0.35, -0.4, -0.35],
        [-0.16, 0.92, -0.2, -0.4, 0.5, 0.4],
      ].map(([x, y, z, rx, ry, rz], idx) => (
        <mesh key={idx} position={[x, y, z]} rotation={[rx, ry, rz]} castShadow>
          <dodecahedronGeometry args={[0.24, 0]} />
          <meshStandardMaterial color={idx % 2 === 0 ? '#2e8b57' : '#3ca367'} roughness={0.68} />
        </mesh>
      ))}
    </group>
  );
}

function SwivelChair({
  position,
  rotationY = 0,
  accent,
}: {
  position: [number, number, number];
  rotationY?: number;
  accent: string;
}) {
  return (
    <group position={position} rotation={[0, rotationY, 0]}>
      {/* Base star + stem */}
      <mesh position={[0, 0.08, 0]} castShadow>
        <cylinderGeometry args={[0.28, 0.32, 0.06, 5]} />
        <meshStandardMaterial color="#27272a" roughness={0.4} metalness={0.5} />
      </mesh>
      <mesh position={[0, 0.24, 0]} castShadow>
        <cylinderGeometry args={[0.045, 0.045, 0.32, 8]} />
        <meshStandardMaterial color="#3f3f46" metalness={0.6} roughness={0.35} />
      </mesh>
      {/* Seat */}
      <mesh position={[0, 0.43, 0]} castShadow receiveShadow>
        <boxGeometry args={[0.56, 0.1, 0.54]} />
        <meshStandardMaterial color="#2c3340" roughness={0.75} />
      </mesh>
      {/* Backrest */}
      <mesh position={[0, 0.78, 0.24]} castShadow>
        <boxGeometry args={[0.52, 0.62, 0.09]} />
        <meshStandardMaterial color="#2c3340" roughness={0.75} />
      </mesh>
      {/* Accent stripe on backrest */}
      <mesh position={[0, 0.98, 0.29]}>
        <boxGeometry args={[0.38, 0.07, 0.02]} />
        <meshStandardMaterial color={accent} emissive={accent} emissiveIntensity={0.25} />
      </mesh>
    </group>
  );
}

function Workstation({
  position,
  role,
  accent,
  isWorking,
  isNight,
}: {
  position: [number, number, number];
  role: AgentRole;
  accent: string;
  isWorking: boolean;
  isNight: boolean;
}) {
  const screenGlow = isWorking ? 1.35 : isNight ? 0.55 : 0.22;
  const screenColor = isWorking ? accent : '#334155';

  return (
    <group position={position}>
      {/* Desk tabletop */}
      <mesh position={[0, 0.76, 0]} castShadow receiveShadow>
        <boxGeometry args={[2.3, 0.09, 1.05]} />
        <meshStandardMaterial color="#e6ccb2" roughness={0.62} />
      </mesh>
      {/* Desk legs */}
      {[
        [-1.02, 0.37, -0.42],
        [1.02, 0.37, -0.42],
        [-1.02, 0.37, 0.42],
        [1.02, 0.37, 0.42],
      ].map(([x, y, z], i) => (
        <mesh key={i} position={[x, y, z]} castShadow>
          <boxGeometry args={[0.09, 0.74, 0.09]} />
          <meshStandardMaterial color="#334155" metalness={0.35} roughness={0.5} />
        </mesh>
      ))}
      {/* Colored desk mat */}
      <mesh position={[0, 0.812, 0.1]} receiveShadow>
        <boxGeometry args={[1.15, 0.012, 0.54]} />
        <meshStandardMaterial color={accent} roughness={0.85} opacity={0.9} />
      </mesh>
      {/* Keyboard + mouse */}
      <mesh position={[-0.08, 0.83, 0.14]} castShadow>
        <boxGeometry args={[0.52, 0.028, 0.18]} />
        <meshStandardMaterial color="#1e293b" roughness={0.45} />
      </mesh>
      <mesh position={[0.34, 0.83, 0.15]} castShadow>
        <boxGeometry args={[0.09, 0.025, 0.13]} />
        <meshStandardMaterial color="#1e293b" roughness={0.4} />
      </mesh>

      {/* Role-specific monitors & props */}
      {role === 'engineer' ? (
        <>
          {/* Dual ultrawide monitors for Engineer */}
          {[-0.42, 0.42].map((mx, idx) => (
            <group key={idx} position={[mx, 1.15, -0.22]} rotation={[0, idx === 0 ? 0.14 : -0.14, 0]}>
              <mesh castShadow>
                <boxGeometry args={[0.78, 0.46, 0.04]} />
                <meshStandardMaterial color="#0f172a" roughness={0.35} metalness={0.3} />
              </mesh>
              <mesh position={[0, 0, 0.024]}>
                <planeGeometry args={[0.71, 0.39]} />
                <meshStandardMaterial
                  color={screenColor}
                  emissive={accent}
                  emissiveIntensity={screenGlow}
                />
              </mesh>
              <mesh position={[0, -0.28, -0.02]}>
                <boxGeometry args={[0.09, 0.18, 0.05]} />
                <meshStandardMaterial color="#475569" metalness={0.5} roughness={0.4} />
              </mesh>
            </group>
          ))}
        </>
      ) : (
        <group position={[0, 1.16, -0.22]}>
          {/* Single wide studio monitor */}
          <mesh castShadow>
            <boxGeometry args={[role === 'designer' ? 0.96 : 0.82, 0.48, 0.04]} />
            <meshStandardMaterial color="#1e293b" roughness={0.35} metalness={0.3} />
          </mesh>
          <mesh position={[0, 0, 0.024]}>
            <planeGeometry args={[role === 'designer' ? 0.88 : 0.74, 0.41]} />
            <meshStandardMaterial
              color={screenColor}
              emissive={accent}
              emissiveIntensity={screenGlow}
            />
          </mesh>
          <mesh position={[0, -0.29, -0.02]}>
            <boxGeometry args={[0.1, 0.18, 0.05]} />
            <meshStandardMaterial color="#94a3b8" metalness={0.6} roughness={0.3} />
          </mesh>
          <mesh position={[0, -0.35, 0.02]}>
            <boxGeometry args={[0.28, 0.02, 0.18]} />
            <meshStandardMaterial color="#94a3b8" metalness={0.6} roughness={0.3} />
          </mesh>
        </group>
      )}

      {/* Unique role desk accessories */}
      {role === 'pm' && (
        <group position={[-0.84, 0.83, -0.08]}>
          {/* Stacked roadmap notebooks & sticky pad */}
          <mesh castShadow>
            <boxGeometry args={[0.3, 0.05, 0.36]} />
            <meshStandardMaterial color="#8b5cf6" roughness={0.7} />
          </mesh>
          <mesh position={[0.04, 0.045, 0.05]} rotation={[0, 0.25, 0]} castShadow>
            <boxGeometry args={[0.15, 0.03, 0.15]} />
            <meshStandardMaterial color="#fde047" roughness={0.8} />
          </mesh>
        </group>
      )}

      {role === 'designer' && (
        <group position={[-0.84, 0.83, 0.05]}>
          {/* Drawing tablet + color swatch cards */}
          <mesh castShadow>
            <boxGeometry args={[0.38, 0.025, 0.28]} />
            <meshStandardMaterial color="#18181b" roughness={0.4} />
          </mesh>
          <mesh position={[0.05, 0.025, 0.0]} rotation={[0, 0.4, 0]}>
            <cylinderGeometry args={[0.012, 0.012, 0.24, 6]} />
            <meshStandardMaterial color="#fb7185" />
          </mesh>
        </group>
      )}

      {role === 'qa' && (
        <group position={[0.82, 0.88, -0.1]}>
          {/* Vertical device test stand + lucky rubber ducky */}
          <mesh rotation={[-0.25, -0.3, 0]} castShadow>
            <boxGeometry args={[0.16, 0.28, 0.025]} />
            <meshStandardMaterial color="#0f172a" roughness={0.3} />
          </mesh>
          <mesh position={[-1.62, -0.01, 0.18]} castShadow>
            <sphereGeometry args={[0.075, 10, 10]} />
            <meshStandardMaterial color="#facc15" roughness={0.45} />
          </mesh>
          <mesh position={[-1.62, 0.07, 0.21]} castShadow>
            <sphereGeometry args={[0.052, 10, 10]} />
            <meshStandardMaterial color="#facc15" roughness={0.45} />
          </mesh>
        </group>
      )}

      {role === 'writer' && (
        <group position={[-0.8, 0.83, 0.05]}>
          {/* Manuscript stack + pen */}
          {[0, 1, 2].map((i) => (
            <mesh key={i} position={[0, i * 0.012, 0]} rotation={[0, i * 0.08, 0]} castShadow>
              <boxGeometry args={[0.3, 0.01, 0.4]} />
              <meshStandardMaterial color="#fffbeb" roughness={0.9} />
            </mesh>
          ))}
          <mesh position={[0.06, 0.05, 0.02]} rotation={[Math.PI / 2, 0, 0.5]}>
            <cylinderGeometry args={[0.012, 0.012, 0.26, 6]} />
            <meshStandardMaterial color={accent} />
          </mesh>
        </group>
      )}

      {role === 'analyst' && (
        <group position={[-0.82, 0.83, -0.05]}>
          {/* Little desk bar chart */}
          {[0.12, 0.22, 0.16, 0.3].map((h, i) => (
            <mesh key={i} position={[-0.12 + i * 0.08, h / 2, 0]} castShadow>
              <boxGeometry args={[0.06, h, 0.06]} />
              <meshStandardMaterial color={i === 3 ? accent : '#94a3b8'} roughness={0.5} />
            </mesh>
          ))}
        </group>
      )}

      {role === 'marketer' && (
        <group position={[-0.82, 0.83, -0.02]}>
          {/* Phone on a stand + megaphone */}
          <mesh position={[0, 0.1, 0]} rotation={[-0.3, 0.3, 0]} castShadow>
            <boxGeometry args={[0.1, 0.2, 0.015]} />
            <meshStandardMaterial color="#0f172a" />
          </mesh>
          <mesh position={[0.16, 0.06, 0.12]} rotation={[0, 0, Math.PI / 2]} castShadow>
            <coneGeometry args={[0.07, 0.2, 12, 1, true]} />
            <meshStandardMaterial color={accent} side={THREE.DoubleSide} />
          </mesh>
        </group>
      )}

      {role === 'support' && (
        <group position={[-0.82, 0.86, 0.02]}>
          {/* Headset resting on the desk */}
          <mesh rotation={[Math.PI / 2, 0, 0]} castShadow>
            <torusGeometry args={[0.1, 0.014, 8, 16, Math.PI]} />
            <meshStandardMaterial color="#1e293b" />
          </mesh>
          {[-0.1, 0.1].map((x) => (
            <mesh key={x} position={[x, 0, 0]} castShadow>
              <cylinderGeometry args={[0.04, 0.04, 0.03, 12]} />
              <meshStandardMaterial color={accent} />
            </mesh>
          ))}
        </group>
      )}

      {/* Coffee mug on every desk */}
      <mesh position={[0.85, 0.86, 0.22]} castShadow>
        <cylinderGeometry args={[0.055, 0.05, 0.12, 10]} />
        <meshStandardMaterial color="#f8fafc" roughness={0.35} />
      </mesh>

      {/* Small desk lamp lighting up when working or at night */}
      <group position={[-0.92, 0.81, -0.3]}>
        <mesh position={[0, 0.02, 0]} castShadow>
          <cylinderGeometry args={[0.09, 0.1, 0.04, 10]} />
          <meshStandardMaterial color="#334155" />
        </mesh>
        <mesh position={[0, 0.22, 0]} rotation={[0.15, 0, -0.15]} castShadow>
          <cylinderGeometry args={[0.018, 0.018, 0.4, 6]} />
          <meshStandardMaterial color="#475569" />
        </mesh>
        <mesh position={[0.07, 0.39, 0.05]} rotation={[0.3, 0, -0.45]} castShadow>
          <coneGeometry args={[0.11, 0.15, 10]} />
          <meshStandardMaterial color={accent} roughness={0.5} />
        </mesh>
        {(isWorking || isNight) && (
          <pointLight
            position={[0.15, 0.3, 0.12]}
            color={isWorking ? accent : '#fde68a'}
            intensity={isWorking ? 1.4 : 0.7}
            distance={3.2}
          />
        )}
      </group>

      {/* Office Swivel Chair */}
      <SwivelChair position={[0, 0, 0.82]} accent={accent} />
    </group>
  );
}

export function OfficeEnvironment({
  agents,
  layout,
  tasks,
  workspaceFiles,
  lighting,
  hasPendingQuestions,
  pendingDeliveriesCount,
  onCeoDeskClick,
  onDeliveryTrayClick,
  onTaskBoardClick,
  onFileShelfClick,
}: OfficeEnvironmentProps) {
  const isNight = lighting === 'night';
  const isSunset = lighting === 'sunset';

  const workingMap = useMemo(() => {
    const map: Record<string, boolean> = {};
    for (const a of agents) {
      map[a.id] = a.visualState === 'WORKING' || a.visualState === 'THINKING';
    }
    return map;
  }, [agents]);

  // Bucket tasks into 3 columns for physical 3D sticky notes on the North Wall Kanban board
  const stickyNotes = useMemo(() => {
    const todo = tasks.filter((t) => t.status === 'backlog' || t.status === 'assigned').slice(0, 6);
    const doing = tasks
      .filter((t) => t.status === 'in_progress' || t.status === 'waiting_for_human' || t.status === 'in_review')
      .slice(0, 6);
    const done = tasks.filter((t) => t.status === 'done').slice(0, 6);
    return { todo, doing, done };
  }, [tasks]);

  const accentById = useMemo(() => Object.fromEntries(agents.map((a) => [a.id, a.accentColor])), [agents]);
  const roleColor = (id: string | null) => (id && accentById[id]) || '#fde047';

  // The room is x ∈ [-7, 7] plus the east desk wing.
  const wing = layout.wingWidth;
  const roomCenterX = wing / 2;
  const wingColumns = Array.from({ length: Math.round(wing / 3.2) }, (_, i) => 7.6 + i * 3.2);

  const windowSkyColor = isNight ? '#0f172a' : isSunset ? '#fb923c' : '#bae6fd';
  const windowEmissive = isNight ? '#1e293b' : isSunset ? '#f97316' : '#7dd3fc';
  const wallColor = isNight ? '#cbd5e1' : '#f1ece1';
  const floorColor = isNight ? '#9c7b5c' : '#c89f74';

  return (
    <group>
      {/* ==================== STUDIO BASE SLAB & WOOD FLOOR ==================== */}
      <mesh position={[roomCenterX, -0.25, 0]} receiveShadow>
        <boxGeometry args={[14.4 + wing, 0.5, 12.4]} />
        <meshStandardMaterial color="#1e293b" roughness={0.85} />
      </mesh>
      <mesh position={[roomCenterX, 0.005, 0]} receiveShadow>
        <boxGeometry args={[14 + wing, 0.04, 12]} />
        <meshStandardMaterial color={floorColor} roughness={0.78} />
      </mesh>

      {/* Subtle decorative wooden floor plank seams */}
      {Array.from({ length: 11 }, (_, i) => -5.0 + i * 1.0).map((zPos) => (
        <mesh key={zPos} position={[roomCenterX, 0.027, zPos]} receiveShadow>
          <boxGeometry args={[13.9 + wing, 0.004, 0.025]} />
          <meshStandardMaterial color="#9a7450" roughness={0.9} transparent opacity={0.35} />
        </mesh>
      ))}

      {/* Zone Area Rugs */}
      {/* Meeting Room Rug */}
      <mesh position={[-0.2, 0.032, -1.1]} receiveShadow>
        <boxGeometry args={[4.4, 0.015, 3.6]} />
        <meshStandardMaterial color="#334e68" roughness={0.92} />
      </mesh>
      {/* Coffee Lounge Rug */}
      <mesh position={[-4.3, 0.032, 4.1]} receiveShadow>
        <boxGeometry args={[4.2, 0.015, 3.2]} />
        <meshStandardMaterial color="#9a5b46" roughness={0.92} />
      </mesh>
      {/* CEO Desk Rug */}
      <mesh position={[4.0, 0.032, 4.2]} receiveShadow>
        <boxGeometry args={[3.9, 0.015, 3.1]} />
        <meshStandardMaterial color="#27303f" roughness={0.92} />
      </mesh>

      {/* ==================== CUTAWAY ARCHITECTURE WALLS ==================== */}
      {/* North Wall */}
      <mesh position={[roomCenterX, 2.05, -6.05]} receiveShadow castShadow>
        <boxGeometry args={[14.3 + wing, 4.1, 0.28]} />
        <meshStandardMaterial color={wallColor} roughness={0.85} />
      </mesh>
      {/* West Wall */}
      <mesh position={[-7.05, 2.05, 0]} receiveShadow castShadow>
        <boxGeometry args={[0.28, 4.1, 12.2]} />
        <meshStandardMaterial color={wallColor} roughness={0.85} />
      </mesh>
      {/* Baseboards */}
      <mesh position={[roomCenterX, 0.14, -5.89]}>
        <boxGeometry args={[14.0 + wing, 0.22, 0.05]} />
        <meshStandardMaterial color="#475569" roughness={0.6} />
      </mesh>
      <mesh position={[-6.89, 0.14, 0]}>
        <boxGeometry args={[0.05, 0.22, 12.0]} />
        <meshStandardMaterial color="#475569" roughness={0.6} />
      </mesh>

      {/* Panoramic Loft Windows on North Wall (left & right of Kanban board) */}
      {[-4.3, 4.3, ...wingColumns].map((wx, idx) => (
        <group key={idx} position={[wx, 2.25, -5.89]}>
          <mesh>
            <boxGeometry args={[3.2, 2.1, 0.08]} />
            <meshStandardMaterial color="#1e293b" roughness={0.4} metalness={0.4} />
          </mesh>
          <mesh position={[0, 0, 0.045]}>
            <planeGeometry args={[2.95, 1.85]} />
            <meshStandardMaterial
              color={windowSkyColor}
              emissive={windowEmissive}
              emissiveIntensity={isNight ? 0.3 : isSunset ? 0.65 : 0.45}
            />
          </mesh>
          {/* Window mullions */}
          <mesh position={[0, 0, 0.055]}>
            <boxGeometry args={[0.06, 1.9, 0.04]} />
            <meshStandardMaterial color="#1e293b" />
          </mesh>
          <mesh position={[0, 0, 0.055]}>
            <boxGeometry args={[3.0, 0.06, 0.04]} />
            <meshStandardMaterial color="#1e293b" />
          </mesh>
        </group>
      ))}

      {/* Tall Studio Window on West Wall */}
      <group position={[-6.89, 2.25, -1.3]} rotation={[0, Math.PI / 2, 0]}>
        <mesh>
          <boxGeometry args={[3.8, 2.1, 0.08]} />
          <meshStandardMaterial color="#1e293b" roughness={0.4} metalness={0.4} />
        </mesh>
        <mesh position={[0, 0, 0.045]}>
          <planeGeometry args={[3.55, 1.85]} />
          <meshStandardMaterial
            color={windowSkyColor}
            emissive={windowEmissive}
            emissiveIntensity={isNight ? 0.3 : isSunset ? 0.65 : 0.45}
          />
        </mesh>
        <mesh position={[-0.6, 0, 0.055]}>
          <boxGeometry args={[0.06, 1.9, 0.04]} />
          <meshStandardMaterial color="#1e293b" />
        </mesh>
        <mesh position={[0.6, 0, 0.055]}>
          <boxGeometry args={[0.06, 1.9, 0.04]} />
          <meshStandardMaterial color="#1e293b" />
        </mesh>
      </group>

      {/* Startup Framed Wall Art on West Wall (beside PM studio) */}
      <group position={[-6.88, 2.45, -4.35]} rotation={[0, Math.PI / 2, 0]}>
        <mesh castShadow>
          <boxGeometry args={[1.25, 1.5, 0.06]} />
          <meshStandardMaterial color="#0f172a" />
        </mesh>
        <mesh position={[0, 0, 0.036]}>
          <planeGeometry args={[1.08, 1.32]} />
          <meshStandardMaterial color="#6366f1" emissive="#4f46e5" emissiveIntensity={0.22} />
        </mesh>
        <mesh position={[0, 0.16, 0.042]}>
          <circleGeometry args={[0.26, 20]} />
          <meshStandardMaterial color="#fbbf24" />
        </mesh>
        <mesh position={[0, -0.32, 0.042]}>
          <boxGeometry args={[0.68, 0.12, 0.01]} />
          <meshStandardMaterial color="#f8fafc" />
        </mesh>
      </group>

      {/* ==================== INTERACTIVE 3D WORKSPACE FILE SHELF (WEST WALL) ==================== */}
      <FileShelf3D files={workspaceFiles} isNight={isNight} onClick={onFileShelfClick} />

      {/* ==================== BACKLIT 3D AGENTINC ARCHITECTURAL EMBLEM ==================== */}
      <WallLogoEmblem isNight={isNight} />

      {/* ==================== LIVE 3D KANBAN TASK BOARD (NORTH WALL) ==================== */}
      <group
        position={[0, 2.05, -5.85]}
        onClick={(e) => {
          e.stopPropagation();
          onTaskBoardClick();
        }}
        onPointerOver={() => {
          document.body.style.cursor = 'pointer';
        }}
        onPointerOut={() => {
          document.body.style.cursor = 'auto';
        }}
      >
        {/* Outer frame */}
        <mesh castShadow>
          <boxGeometry args={[3.3, 1.85, 0.09]} />
          <meshStandardMaterial color="#334155" roughness={0.4} metalness={0.3} />
        </mesh>
        {/* Whiteboard surface */}
        <mesh position={[0, 0, 0.05]}>
          <planeGeometry args={[3.1, 1.65]} />
          <meshStandardMaterial color="#f8fafc" roughness={0.3} />
        </mesh>
        {/* 3 Column divider lines */}
        {[-0.52, 0.52].map((lx) => (
          <mesh key={lx} position={[lx, 0, 0.056]}>
            <boxGeometry args={[0.025, 1.55, 0.008]} />
            <meshStandardMaterial color="#cbd5e1" />
          </mesh>
        ))}
        {/* Column headers */}
        {[
          { x: -1.02, color: '#64748b' },
          { x: 0, color: '#38bdf8' },
          { x: 1.02, color: '#10b981' },
        ].map((col, idx) => (
          <mesh key={idx} position={[col.x, 0.68, 0.058]}>
            <boxGeometry args={[0.78, 0.12, 0.01]} />
            <meshStandardMaterial color={col.color} />
          </mesh>
        ))}
        {/* Live sticky notes for Todo / Doing / Done */}
        {[
          { list: stickyNotes.todo, baseX: -1.2 },
          { list: stickyNotes.doing, baseX: -0.18 },
          { list: stickyNotes.done, baseX: 0.84 },
        ].map(({ list, baseX }) =>
          list.map((t, idx) => {
            const colOffset = (idx % 2) * 0.36;
            const rowOffset = Math.floor(idx / 2) * 0.38;
            return (
              <mesh
                key={t.id}
                position={[baseX + colOffset, 0.34 - rowOffset, 0.068]}
                rotation={[0, 0, ((idx % 3) - 1) * 0.06]}
                castShadow
              >
                <boxGeometry args={[0.28, 0.26, 0.012]} />
                <meshStandardMaterial color={roleColor(t.assigneeId)} roughness={0.7} />
              </mesh>
            );
          })
        )}
      </group>

      {/* ==================== ONE WORKSTATION PER EMPLOYEE ==================== */}
      {agents.map((a, i) => {
        const desk = layout.desks[i];
        if (!desk) return null;
        return (
          <Workstation
            key={a.id}
            position={[desk.x, 0, desk.z]}
            role={a.role}
            accent={a.accentColor}
            isWorking={Boolean(workingMap[a.id])}
            isNight={isNight}
          />
        );
      })}

      {/* ==================== CENTRAL MEETING ROOM AREA ==================== */}
      <group position={[-0.2, 0, -1.1]}>
        {/* Oval / Rounded Conference Table */}
        <mesh position={[0, 0.74, 0]} castShadow receiveShadow>
          <cylinderGeometry args={[1.05, 1.05, 0.09, 28]} />
          <meshStandardMaterial color="#d4b483" roughness={0.55} />
        </mesh>
        <mesh position={[0, 0.36, 0]} castShadow>
          <cylinderGeometry args={[0.22, 0.38, 0.72, 16]} />
          <meshStandardMaterial color="#334155" metalness={0.4} roughness={0.45} />
        </mesh>
        {/* Centerpiece notepad & speaker puck */}
        <mesh position={[0, 0.81, 0]} castShadow>
          <cylinderGeometry args={[0.16, 0.18, 0.05, 16]} />
          <meshStandardMaterial color="#1e293b" roughness={0.35} />
        </mesh>
        <mesh position={[0, 0.84, 0]}>
          <ringGeometry args={[0.08, 0.12, 16]} />
          <meshStandardMaterial color="#38bdf8" emissive="#38bdf8" emissiveIntensity={0.9} side={THREE.DoubleSide} />
        </mesh>
        {/* 4 compact meeting stools */}
        {[
          [0, 0, -1.35],
          [1.35, 0, 0],
          [-1.35, 0, 0],
          [0, 0, 1.35],
        ].map(([cx, cy, cz], idx) => (
          <group key={idx} position={[cx, cy, cz]}>
            <mesh position={[0, 0.22, 0]} castShadow>
              <cylinderGeometry args={[0.04, 0.2, 0.42, 8]} />
              <meshStandardMaterial color="#475569" />
            </mesh>
            <mesh position={[0, 0.45, 0]} castShadow>
              <cylinderGeometry args={[0.24, 0.24, 0.07, 14]} />
              <meshStandardMaterial color="#3b4d63" roughness={0.8} />
            </mesh>
          </group>
        ))}
      </group>

      {/* ==================== COFFEE & BREAK LOUNGE (SW CORNER) ==================== */}
      <group position={[-6.2, 0, 4.1]}>
        {/* Coffee credenza cabinet */}
        <mesh position={[0, 0.45, 0]} castShadow receiveShadow>
          <boxGeometry args={[0.92, 0.9, 2.1]} />
          <meshStandardMaterial color="#5c4033" roughness={0.7} />
        </mesh>
        {/* Espresso machine */}
        <mesh position={[0.05, 1.12, -0.45]} castShadow>
          <boxGeometry args={[0.42, 0.45, 0.42]} />
          <meshStandardMaterial color="#dc2626" roughness={0.3} metalness={0.45} />
        </mesh>
        <mesh position={[0.27, 1.18, -0.45]}>
          <boxGeometry args={[0.04, 0.12, 0.22]} />
          <meshStandardMaterial color="#e2e8f0" metalness={0.8} roughness={0.2} />
        </mesh>
        {/* Stacked mugs */}
        {[0.25, 0.45, 0.65].map((mz, i) => (
          <mesh key={i} position={[0.06, 0.96, mz]} castShadow>
            <cylinderGeometry args={[0.055, 0.05, 0.12, 10]} />
            <meshStandardMaterial color={i === 1 ? '#38bdf8' : '#f8fafc'} roughness={0.3} />
          </mesh>
        ))}
      </group>
      {/* Cozy Lounge Sofa */}
      <group position={[-4.1, 0, 5.15]}>
        <mesh position={[0, 0.26, 0]} castShadow receiveShadow>
          <boxGeometry args={[2.1, 0.42, 0.85]} />
          <meshStandardMaterial color="#3b6e6c" roughness={0.88} />
        </mesh>
        <mesh position={[0, 0.62, 0.32]} castShadow>
          <boxGeometry args={[2.1, 0.56, 0.22]} />
          <meshStandardMaterial color="#325e5c" roughness={0.88} />
        </mesh>
        {[-0.96, 0.96].map((ax, i) => (
          <mesh key={i} position={[ax, 0.46, 0]} castShadow>
            <boxGeometry args={[0.18, 0.42, 0.85]} />
            <meshStandardMaterial color="#325e5c" roughness={0.88} />
          </mesh>
        ))}
        {/* Throw pillows */}
        <mesh position={[-0.65, 0.56, 0.12]} rotation={[0.2, 0.3, 0.15]} castShadow>
          <boxGeometry args={[0.34, 0.3, 0.14]} />
          <meshStandardMaterial color="#f59e0b" roughness={0.85} />
        </mesh>
        <mesh position={[0.62, 0.56, 0.12]} rotation={[0.2, -0.35, -0.15]} castShadow>
          <boxGeometry args={[0.34, 0.3, 0.14]} />
          <meshStandardMaterial color="#fb7185" roughness={0.85} />
        </mesh>
      </group>
      {/* Low coffee table */}
      <group position={[-4.2, 0, 3.85]}>
        <mesh position={[0, 0.34, 0]} castShadow receiveShadow>
          <boxGeometry args={[1.0, 0.06, 0.58]} />
          <meshStandardMaterial color="#d4a373" roughness={0.6} />
        </mesh>
        {[
          [-0.42, 0.17, -0.22],
          [0.42, 0.17, -0.22],
          [-0.42, 0.17, 0.22],
          [0.42, 0.17, 0.22],
        ].map(([x, y, z], i) => (
          <mesh key={i} position={[x, y, z]} castShadow>
            <cylinderGeometry args={[0.025, 0.025, 0.34, 6]} />
            <meshStandardMaterial color="#1e293b" />
          </mesh>
        ))}
      </group>

      {/* ==================== CEO EXECUTIVE DESK (SE CORNER) ==================== */}
      <group
        position={[4.05, 0, 4.4]}
        onClick={(e) => {
          e.stopPropagation();
          onCeoDeskClick();
        }}
        onPointerOver={() => {
          document.body.style.cursor = 'pointer';
        }}
        onPointerOut={() => {
          document.body.style.cursor = 'auto';
        }}
      >
        <mesh position={[0, 0.42, 0]} castShadow receiveShadow>
          <boxGeometry args={[2.1, 0.78, 1.08]} />
          <meshStandardMaterial color="#3f2e21" roughness={0.55} />
        </mesh>
        <mesh position={[0, 0.83, 0]} castShadow receiveShadow>
          <boxGeometry args={[2.26, 0.08, 1.18]} />
          <meshStandardMaterial color="#593f2b" roughness={0.45} />
        </mesh>
        {/* Gold CEO Nameplate */}
        <mesh position={[-0.4, 0.93, -0.36]} rotation={[0.35, 0, 0]} castShadow>
          <boxGeometry args={[0.52, 0.14, 0.08]} />
          <meshStandardMaterial color="#f59e0b" metalness={0.7} roughness={0.25} />
        </mesh>
        {/* Golden Inbox Tray — pulses when an agent has a question! */}
        <mesh position={[0.62, 0.91, -0.1]} castShadow>
          <boxGeometry args={[0.42, 0.08, 0.34]} />
          <meshStandardMaterial
            color={hasPendingQuestions ? '#fbbf24' : '#475569'}
            emissive={hasPendingQuestions ? '#f59e0b' : '#000000'}
            emissiveIntensity={hasPendingQuestions ? 1.1 : 0}
            roughness={0.4}
          />
        </mesh>
        {hasPendingQuestions && (
          <pointLight position={[0.62, 1.3, -0.1]} color="#fbbf24" intensity={2.2} distance={4.0} />
        )}
        {/* Delivered 3D File Folder Stack on CEO blotter — click to open! */}
        {pendingDeliveriesCount > 0 && (
          <group
            position={[-0.08, 0.9, 0.08]}
            rotation={[0, -0.18, 0]}
            onClick={(e) => {
              e.stopPropagation();
              onDeliveryTrayClick();
            }}
          >
            {Array.from({ length: Math.min(3, pendingDeliveriesCount) }, (_, idx) => (
              <group key={idx} position={[idx * 0.025, idx * 0.032, idx * 0.02]} rotation={[0, idx * 0.1, 0]}>
                {/* Manila folder body */}
                <mesh castShadow>
                  <boxGeometry args={[0.42, 0.024, 0.32]} />
                  <meshStandardMaterial
                    color="#e6ba74"
                    emissive="#f59e0b"
                    emissiveIntensity={0.45}
                    roughness={0.62}
                  />
                </mesh>
                {/* Index tab */}
                <mesh position={[0.12, 0, -0.175]} castShadow>
                  <boxGeometry args={[0.16, 0.022, 0.04]} />
                  <meshStandardMaterial color="#f59e0b" roughness={0.5} />
                </mesh>
                {/* Crisp white paper peek */}
                <mesh position={[0, 0.013, 0]}>
                  <boxGeometry args={[0.37, 0.008, 0.27]} />
                  <meshStandardMaterial color="#fffbeb" roughness={0.8} />
                </mesh>
              </group>
            ))}
            <pointLight position={[0, 0.35, 0]} color="#fbbf24" intensity={1.8} distance={3.2} />
          </group>
        )}
        {/* Executive Chair */}
        <SwivelChair position={[0, 0, 0.92]} accent="#f59e0b" />
      </group>

      {/* ==================== OFFICE GREENERY & BOOKSHELF ==================== */}
      <PottedPlant position={[-6.15, 0, -5.05]} scale={1.15} />
      <PottedPlant position={[6.1, 0, -5.1]} scale={1.1} />
      <PottedPlant position={[-6.15, 0, -0.12]} scale={0.9} />
      <PottedPlant position={[6.05, 0, 2.75]} scale={1.0} />
      <PottedPlant position={[-1.9, 0, 5.25]} scale={0.95} />

      {/* Warm Overhead Pendant Lamps */}
      {[-4.2, -0.2, 3.8, ...wingColumns].map((px, idx) => (
        <group key={idx} position={[px, 3.7, -1.6]}>
          <mesh>
            <cylinderGeometry args={[0.02, 0.02, 0.7, 6]} />
            <meshStandardMaterial color="#1e293b" />
          </mesh>
          <mesh position={[0, -0.4, 0]}>
            <coneGeometry args={[0.32, 0.25, 16]} />
            <meshStandardMaterial color="#1e293b" roughness={0.4} />
          </mesh>
          <mesh position={[0, -0.5, 0]}>
            <sphereGeometry args={[0.1, 10, 10]} />
            <meshStandardMaterial
              color="#fef3c7"
              emissive="#fde68a"
              emissiveIntensity={isNight ? 2.0 : 0.7}
            />
          </mesh>
        </group>
      ))}
    </group>
  );
}

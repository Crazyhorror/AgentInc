import { useEffect, useMemo, useRef, useState } from 'react';
import { useFrame } from '@react-three/fiber';
import * as THREE from 'three';
import type { AgentProfile } from '../../shared/types';
import { findOfficePath, getZoneSlot, type OfficeLayout, type Vec2 } from './navigation';

interface AgentCharacterProps {
  agent: AgentProfile;
  /** Position in the roster; picks this employee's desk and their spot in shared areas. */
  slotIndex: number;
  layout: OfficeLayout;
  isSelected: boolean;
  onSelect: (agentId: string) => void;
  onQuestionClick: (agentId: string) => void;
  onDeliveryClick: (agentId: string) => void;
  onDeliveryArrived?: (agentId: string) => void;
  onPositionReport?: (agentId: string, pos: Vec2) => void;
}

const CONFETTI_COLORS = ['#fbbf24', '#38bdf8', '#fb7185', '#34d399', '#a78bfa', '#f97316'];

function ConfettiBurst({ active }: { active: boolean }) {
  const groupRef = useRef<THREE.Group>(null);
  const particles = useMemo(
    () =>
      Array.from({ length: 18 }, (_, i) => ({
        angle: (i / 18) * Math.PI * 2 + (i % 3) * 0.2,
        speed: 0.7 + (i % 5) * 0.22,
        vy: 1.4 + (i % 4) * 0.35,
        spin: (i % 2 === 0 ? 1 : -1) * (4 + (i % 3) * 2),
        color: CONFETTI_COLORS[i % CONFETTI_COLORS.length],
        phase: (i % 7) * 0.14,
      })),
    []
  );

  useFrame(({ clock }) => {
    if (!groupRef.current || !active) return;
    const t = clock.getElapsedTime();
    groupRef.current.children.forEach((child, idx) => {
      const p = particles[idx];
      const cycle = (t + p.phase) % 1.45;
      child.position.set(
        Math.cos(p.angle) * p.speed * cycle,
        1.75 + p.vy * cycle - 1.3 * cycle * cycle,
        Math.sin(p.angle) * p.speed * cycle
      );
      child.rotation.set(t * p.spin, t * p.spin * 0.7, t * 2);
      const scale = Math.max(0.01, 1 - cycle / 1.45);
      child.scale.setScalar(scale);
    });
  });

  if (!active) return null;
  return (
    <group ref={groupRef}>
      {particles.map((p, idx) => (
        <mesh key={idx}>
          <boxGeometry args={[0.08, 0.08, 0.015]} />
          <meshStandardMaterial color={p.color} emissive={p.color} emissiveIntensity={0.4} />
        </mesh>
      ))}
    </group>
  );
}

function shortestAngleDiff(from: number, to: number): number {
  let diff = ((to - from + Math.PI) % (Math.PI * 2)) - Math.PI;
  if (diff < -Math.PI) diff += Math.PI * 2;
  return diff;
}

export function AgentCharacter({
  agent,
  slotIndex,
  layout,
  isSelected,
  onSelect,
  onQuestionClick,
  onDeliveryClick,
  onDeliveryArrived,
  onPositionReport,
}: AgentCharacterProps) {
  // eslint-disable-next-line react-hooks/exhaustive-deps -- only the spawn point; movement is handled below
  const initialSlot = useMemo(() => getZoneSlot(agent.targetZone, slotIndex, layout), []);
  const rootRef = useRef<THREE.Group>(null);
  const bodyRef = useRef<THREE.Group>(null);
  const headRef = useRef<THREE.Group>(null);
  const leftArmRef = useRef<THREE.Group>(null);
  const rightArmRef = useRef<THREE.Group>(null);
  const leftLegRef = useRef<THREE.Group>(null);
  const rightLegRef = useRef<THREE.Group>(null);
  const eyesRef = useRef<THREE.Group>(null);
  const heldFolderRef = useRef<THREE.Group>(null);

  const posRef = useRef<Vec2>({ x: initialSlot.x, z: initialSlot.z });
  const yawRef = useRef<number>(initialSlot.facingYaw);
  const pathRef = useRef<Vec2[]>([]);
  const targetSlotRef = useRef(initialSlot);
  const isMovingRef = useRef(false);
  const deliveryNotifiedRef = useRef(false);
  const [hovered, setHovered] = useState(false);

  // Reset delivery arrival trigger whenever state leaves DELIVERING
  useEffect(() => {
    if (agent.visualState !== 'DELIVERING') {
      deliveryNotifiedRef.current = false;
    }
  }, [agent.visualState]);

  // Recompute A* path whenever targetZone changes
  useEffect(() => {
    const slot = getZoneSlot(agent.targetZone, slotIndex, layout);
    targetSlotRef.current = slot;
    const dist = Math.hypot(slot.x - posRef.current.x, slot.z - posRef.current.z);
    if (dist > 0.12) {
      pathRef.current = findOfficePath(posRef.current, { x: slot.x, z: slot.z }, layout.count);
      isMovingRef.current = true;
    } else {
      pathRef.current = [];
      isMovingRef.current = false;
    }
  }, [agent.targetZone, slotIndex, layout]);

  useFrame(({ clock }, rawDelta) => {
    const delta = Math.min(rawDelta, 0.05);
    const t = clock.getElapsedTime();
    const phaseOffset = slotIndex * 1.37;
    const st = t + phaseOffset;

    // 1. Follow A* waypoints smoothly
    let walking = false;
    if (pathRef.current.length > 0) {
      const nextWp = pathRef.current[0];
      const dx = nextWp.x - posRef.current.x;
      const dz = nextWp.z - posRef.current.z;
      const dist = Math.hypot(dx, dz);
      const speed = agent.visualState === 'TASK_RECEIVED' ? 3.2 : 2.55;
      const step = speed * delta;

      if (dist <= step) {
        posRef.current.x = nextWp.x;
        posRef.current.z = nextWp.z;
        pathRef.current.shift();
      } else {
        posRef.current.x += (dx / dist) * step;
        posRef.current.z += (dz / dist) * step;
        const desiredYaw = Math.atan2(dx, dz);
        yawRef.current += shortestAngleDiff(yawRef.current, desiredYaw) * Math.min(1, delta * 11);
      }
      walking = true;
      isMovingRef.current = pathRef.current.length > 0;
    } else {
      isMovingRef.current = false;
      const desiredYaw = targetSlotRef.current.facingYaw;
      yawRef.current += shortestAngleDiff(yawRef.current, desiredYaw) * Math.min(1, delta * 8);

      // Fire handoff arrival once the agent physically reaches the CEO desk carrying the dossier!
      if (
        agent.visualState === 'DELIVERING' &&
        agent.targetZone === 'ceo_desk' &&
        !deliveryNotifiedRef.current
      ) {
        deliveryNotifiedRef.current = true;
        onDeliveryArrived?.(agent.id);
      }
    }

    if (rootRef.current) {
      rootRef.current.position.set(posRef.current.x, 0.03, posRef.current.z);
      rootRef.current.rotation.y = yawRef.current;
    }
    if (onPositionReport) {
      onPositionReport(agent.id, posRef.current);
    }

    // 2. Expressive Articulated Animation State Machine
    const body = bodyRef.current;
    const head = headRef.current;
    const lArm = leftArmRef.current;
    const rArm = rightArmRef.current;
    const lLeg = leftLegRef.current;
    const rLeg = rightLegRef.current;
    if (!body || !head || !lArm || !rArm || !lLeg || !rLeg) return;

    const atDesk = Boolean(targetSlotRef.current.seated) && !walking;
    const seatedState =
      atDesk &&
      (agent.visualState === 'WORKING' ||
        agent.visualState === 'THINKING' ||
        agent.visualState === 'IDLE' ||
        agent.visualState === 'ERROR');

    // Blink eyes naturally every ~3.8s
    if (eyesRef.current) {
      const blinkCycle = st % 3.8;
      eyesRef.current.scale.y = blinkCycle > 3.68 ? 0.12 : 1;
    }

    // Reset helper lerp target values
    let bodyY = seatedState ? -0.14 : 0;
    let bodyTiltX = 0;
    let headRotX = 0;
    let headRotY = 0;
    let headRotZ = 0;
    let lArmX = 0;
    let lArmZ = 0.08;
    let rArmX = 0;
    let rArmZ = -0.08;
    let lLegX = seatedState ? -1.42 : 0;
    let rLegX = seatedState ? -1.42 : 0;

    if (walking) {
      const stride = Math.sin(t * 11.5);
      bodyY = Math.abs(Math.sin(t * 11.5)) * 0.07;
      bodyTiltX = 0.08;
      lLegX = stride * 0.65;
      rLegX = -stride * 0.65;
      if (agent.visualState === 'DELIVERING') {
        // Carrying the physical 3D dossier carefully with both arms forward while walking to CEO!
        lArmX = -0.95 + Math.sin(t * 11.5) * 0.06;
        rArmX = -0.95 + Math.sin(t * 11.5) * 0.06;
        lArmZ = -0.18;
        rArmZ = 0.18;
      } else {
        lArmX = -stride * 0.55;
        rArmX = stride * 0.55;
      }
      headRotY = Math.sin(t * 5.75) * 0.08;
    } else {
      switch (agent.visualState) {
        case 'DELIVERING': {
          // Arrived at CEO Desk! Leaning warmly forward and presenting the 3D dossier with both hands!
          bodyY = Math.sin(t * 3.8) * 0.03;
          bodyTiltX = 0.14;
          lArmX = -1.48 + Math.sin(t * 3.8) * 0.08;
          rArmX = -1.48 + Math.sin(t * 3.8) * 0.08;
          lArmZ = -0.22;
          rArmZ = 0.22;
          headRotX = -0.06 + Math.sin(t * 3.2) * 0.06;
          headRotY = Math.sin(t * 1.9) * 0.08;
          break;
        }
        case 'TASK_RECEIVED': {
          // Excited hop & arm reach toward Kanban sticky notes
          bodyY = Math.abs(Math.sin(t * 7.5)) * 0.14;
          rArmX = -1.65 + Math.sin(t * 8) * 0.2;
          lArmX = -0.35;
          headRotX = -0.18;
          break;
        }
        case 'THINKING': {
          // Leaning slightly back, chin-scratch pose, thoughtful head tilt
          bodyY = (seatedState ? -0.14 : 0) + Math.sin(st * 2.2) * 0.015;
          bodyTiltX = -0.06;
          rArmX = -1.35;
          rArmZ = 0.48;
          lArmX = seatedState ? -0.65 : -0.1;
          headRotZ = Math.sin(st * 1.6) * 0.14;
          headRotX = -0.12;
          break;
        }
        case 'WORKING': {
          // Leaning into desk, rapid alternating typing hands!
          bodyY = (seatedState ? -0.14 : 0) + Math.sin(t * 10) * 0.012;
          bodyTiltX = 0.14;
          lArmX = -1.1 + Math.sin(t * 18) * 0.18;
          rArmX = -1.1 + Math.sin(t * 18 + Math.PI) * 0.18;
          lArmZ = -0.15;
          rArmZ = 0.15;
          headRotX = 0.16;
          headRotY = Math.sin(t * 2.5) * 0.14;
          break;
        }
        case 'COLLABORATING': {
          // Animated standing conversation gestures + nodding
          bodyY = Math.sin(st * 3.5) * 0.025;
          lArmX = -0.6 + Math.sin(st * 5.5) * 0.35;
          rArmX = -0.75 + Math.cos(st * 5.5) * 0.35;
          lArmZ = 0.25;
          rArmZ = -0.25;
          headRotX = Math.sin(st * 4.5) * 0.14;
          headRotY = Math.sin(st * 2.1) * 0.18;
          break;
        }
        case 'HAS_QUESTION': {
          // Standing tall, waving right arm enthusiastically to flag down the CEO!
          bodyY = Math.abs(Math.sin(t * 4.6)) * 0.1;
          rArmX = -2.55;
          rArmZ = -0.35 + Math.sin(t * 9.5) * 0.42;
          lArmX = -0.25;
          lArmZ = 0.22;
          headRotZ = Math.sin(t * 4.8) * 0.1;
          break;
        }
        case 'TASK_FINISHED': {
          // Joyful celebratory jumps + double-arm fist pumps!
          bodyY = Math.abs(Math.sin(t * 8.2)) * 0.28;
          lArmX = -2.5 + Math.sin(t * 12) * 0.22;
          rArmX = -2.5 + Math.cos(t * 12) * 0.22;
          lArmZ = 0.35;
          rArmZ = -0.35;
          headRotX = -0.16;
          break;
        }
        case 'ERROR': {
          // Shaking head in frustration
          headRotY = Math.sin(t * 11) * 0.32;
          lArmX = seatedState ? -0.7 : -0.2;
          rArmX = seatedState ? -0.7 : -0.2;
          break;
        }
        default: {
          // IDLE: breathing + subtle look around (+ coffee sipping motion in lounge!)
          bodyY = (seatedState ? -0.14 : 0) + Math.sin(st * 2.0) * 0.015;
          headRotY = Math.sin(st * 0.85) * 0.22;
          if (agent.targetZone === 'coffee_lounge') {
            const sip = Math.max(0, Math.sin(st * 1.1) - 0.35);
            rArmX = -0.7 - sip * 0.8;
            rArmZ = 0.2;
          } else if (seatedState) {
            lArmX = -0.55;
            rArmX = -0.55;
          }
          break;
        }
      }
    }

    const k = Math.min(1, delta * 14);
    body.position.y = THREE.MathUtils.lerp(body.position.y, bodyY, k);
    body.rotation.x = THREE.MathUtils.lerp(body.rotation.x, bodyTiltX, k);
    head.rotation.x = THREE.MathUtils.lerp(head.rotation.x, headRotX, k);
    head.rotation.y = THREE.MathUtils.lerp(head.rotation.y, headRotY, k);
    head.rotation.z = THREE.MathUtils.lerp(head.rotation.z, headRotZ, k);
    lArm.rotation.x = THREE.MathUtils.lerp(lArm.rotation.x, lArmX, k);
    lArm.rotation.z = THREE.MathUtils.lerp(lArm.rotation.z, lArmZ, k);
    rArm.rotation.x = THREE.MathUtils.lerp(rArm.rotation.x, rArmX, k);
    rArm.rotation.z = THREE.MathUtils.lerp(rArm.rotation.z, rArmZ, k);
    lLeg.rotation.x = THREE.MathUtils.lerp(lLeg.rotation.x, lLegX, k);
    rLeg.rotation.x = THREE.MathUtils.lerp(rLeg.rotation.x, rLegX, k);

    // Animate the physical 3D dossier held in front of the agent when DELIVERING!
    if (heldFolderRef.current) {
      const presenting = !walking && agent.visualState === 'DELIVERING';
      const targetZ = presenting ? 0.56 : 0.38;
      const targetY = presenting ? 0.94 + Math.sin(t * 3.8) * 0.03 : 0.78;
      const targetRotX = presenting ? -0.35 + Math.sin(t * 3.8) * 0.06 : 0.12;
      heldFolderRef.current.position.z = THREE.MathUtils.lerp(heldFolderRef.current.position.z, targetZ, k);
      heldFolderRef.current.position.y = THREE.MathUtils.lerp(heldFolderRef.current.position.y, targetY, k);
      heldFolderRef.current.rotation.x = THREE.MathUtils.lerp(heldFolderRef.current.rotation.x, targetRotX, k);
    }
  });

  const showCoffeeCup = agent.targetZone === 'coffee_lounge' && agent.visualState === 'IDLE';
  const isDelivering = agent.visualState === 'DELIVERING';

  return (
    <group
      ref={rootRef}
      position={[initialSlot.x, 0.03, initialSlot.z]}
      onClick={(e) => {
        e.stopPropagation();
        if (agent.visualState === 'HAS_QUESTION') {
          onQuestionClick(agent.id);
        } else if (agent.visualState === 'DELIVERING') {
          onDeliveryClick(agent.id);
        } else {
          onSelect(agent.id);
        }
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
      {/* Selection / Hover Ring on floor */}
      {(isSelected || hovered || agent.visualState === 'HAS_QUESTION' || isDelivering) && (
        <mesh position={[0, 0.02, 0]} rotation={[-Math.PI / 2, 0, 0]}>
          <ringGeometry args={[0.38, 0.49, 24]} />
          <meshStandardMaterial
            color={
              agent.visualState === 'HAS_QUESTION' || isDelivering ? '#fbbf24' : agent.accentColor
            }
            emissive={
              agent.visualState === 'HAS_QUESTION' || isDelivering ? '#f59e0b' : agent.accentColor
            }
            emissiveIntensity={isDelivering ? 1.5 : 1.1}
            side={THREE.DoubleSide}
          />
        </mesh>
      )}

      {/* Celebratory 3D Confetti Burst */}
      <ConfettiBurst active={agent.visualState === 'TASK_FINISHED'} />

      {/* Articulated Stylized Character Body */}
      <group ref={bodyRef}>
        {/* Legs */}
        <group ref={leftLegRef} position={[-0.11, 0.44, 0]}>
          <mesh position={[0, -0.2, 0]} castShadow>
            <capsuleGeometry args={[0.075, 0.24, 6, 10]} />
            <meshStandardMaterial color="#1e293b" roughness={0.8} />
          </mesh>
          <mesh position={[0, -0.39, 0.04]} castShadow>
            <boxGeometry args={[0.14, 0.08, 0.21]} />
            <meshStandardMaterial color="#f8fafc" roughness={0.6} />
          </mesh>
        </group>
        <group ref={rightLegRef} position={[0.11, 0.44, 0]}>
          <mesh position={[0, -0.2, 0]} castShadow>
            <capsuleGeometry args={[0.075, 0.24, 6, 10]} />
            <meshStandardMaterial color="#1e293b" roughness={0.8} />
          </mesh>
          <mesh position={[0, -0.39, 0.04]} castShadow>
            <boxGeometry args={[0.14, 0.08, 0.21]} />
            <meshStandardMaterial color="#f8fafc" roughness={0.6} />
          </mesh>
        </group>

        {/* Torso / Outfit */}
        <mesh position={[0, 0.72, 0]} castShadow>
          <capsuleGeometry args={[0.2, 0.28, 8, 12]} />
          <meshStandardMaterial color={agent.shirtColor} roughness={0.72} />
        </mesh>
        {/* Role outfit detail (lanyard badge / scarf / hoodie collar) */}
        {agent.role === 'designer' ? (
          <mesh position={[0, 0.96, 0.02]} rotation={[0.1, 0, 0]} castShadow>
            <torusGeometry args={[0.17, 0.045, 8, 16]} />
            <meshStandardMaterial color="#fde047" roughness={0.8} />
          </mesh>
        ) : (
          <mesh position={[0.07, 0.78, 0.195]}>
            <boxGeometry args={[0.08, 0.11, 0.02]} />
            <meshStandardMaterial color={agent.accentColor} emissive={agent.accentColor} emissiveIntensity={0.35} />
          </mesh>
        )}

        {/* Left Arm */}
        <group ref={leftArmRef} position={[-0.26, 0.89, 0]}>
          <mesh position={[0, -0.17, 0]} castShadow>
            <capsuleGeometry args={[0.062, 0.22, 6, 10]} />
            <meshStandardMaterial color={agent.shirtColor} roughness={0.72} />
          </mesh>
          <mesh position={[0, -0.33, 0]} castShadow>
            <sphereGeometry args={[0.068, 10, 10]} />
            <meshStandardMaterial color={agent.skinTone} roughness={0.65} />
          </mesh>
        </group>

        {/* Right Arm */}
        <group ref={rightArmRef} position={[0.26, 0.89, 0]}>
          <mesh position={[0, -0.17, 0]} castShadow>
            <capsuleGeometry args={[0.062, 0.22, 6, 10]} />
            <meshStandardMaterial color={agent.shirtColor} roughness={0.72} />
          </mesh>
          <mesh position={[0, -0.33, 0]} castShadow>
            <sphereGeometry args={[0.068, 10, 10]} />
            <meshStandardMaterial color={agent.skinTone} roughness={0.65} />
          </mesh>
          {/* Coffee mug when relaxing in lounge */}
          {showCoffeeCup && (
            <mesh position={[0, -0.35, 0.11]} castShadow>
              <cylinderGeometry args={[0.052, 0.046, 0.11, 10]} />
              <meshStandardMaterial color="#f8fafc" roughness={0.3} />
            </mesh>
          )}
        </group>

        {/* Physical 3D Deliverable Manila File Folder carried & presented to the CEO */}
        {isDelivering && (
          <group ref={heldFolderRef} position={[0, 0.85, 0.45]} rotation={[0, 0, 0]}>
            {/* Bottom kraft cover */}
            <mesh castShadow>
              <boxGeometry args={[0.42, 0.026, 0.31]} />
              <meshStandardMaterial
                color="#e5b869"
                emissive="#f59e0b"
                emissiveIntensity={0.35}
                roughness={0.58}
              />
            </mesh>
            {/* White document sheets peeking inside */}
            <mesh position={[0, 0.017, 0.01]}>
              <boxGeometry args={[0.37, 0.014, 0.27]} />
              <meshStandardMaterial color="#fffbeb" roughness={0.85} />
            </mesh>
            {/* Top kraft cover with role-colored spine & index tab */}
            <mesh position={[0, 0.03, 0]} rotation={[-0.08, 0, 0]} castShadow>
              <boxGeometry args={[0.42, 0.016, 0.31]} />
              <meshStandardMaterial
                color="#edd096"
                emissive="#f59e0b"
                emissiveIntensity={0.28}
                roughness={0.55}
              />
            </mesh>
            {/* Index tab on folder edge */}
            <mesh position={[0.11, 0.01, -0.17]}>
              <boxGeometry args={[0.15, 0.022, 0.04]} />
              <meshStandardMaterial color={agent.accentColor} emissive={agent.accentColor} emissiveIntensity={0.4} />
            </mesh>
            {/* Warm golden delivery glow */}
            <pointLight position={[0, 0.22, 0.15]} color="#fbbf24" intensity={1.5} distance={2.5} />
          </group>
        )}

        {/* Head & Distinct Role Styling */}
        <group ref={headRef} position={[0, 1.18, 0]}>
          {/* Head sphere */}
          <mesh castShadow>
            <sphereGeometry args={[0.24, 16, 16]} />
            <meshStandardMaterial color={agent.skinTone} roughness={0.62} />
          </mesh>
          {/* Blinking Eyes */}
          <group ref={eyesRef} position={[0, 0.02, 0.215]}>
            <mesh position={[-0.08, 0, 0]}>
              <sphereGeometry args={[0.028, 8, 8]} />
              <meshStandardMaterial color="#0f172a" roughness={0.2} />
            </mesh>
            <mesh position={[0.08, 0, 0]}>
              <sphereGeometry args={[0.028, 8, 8]} />
              <meshStandardMaterial color="#0f172a" roughness={0.2} />
            </mesh>
          </group>
          {/* Subtle cheeks */}
          <mesh position={[-0.13, -0.04, 0.19]}>
            <sphereGeometry args={[0.026, 8, 8]} />
            <meshStandardMaterial color="#fda4af" transparent opacity={0.5} />
          </mesh>
          <mesh position={[0.13, -0.04, 0.19]}>
            <sphereGeometry args={[0.026, 8, 8]} />
            <meshStandardMaterial color="#fda4af" transparent opacity={0.5} />
          </mesh>

          {/* Hair Cap */}
          <mesh position={[0, 0.07, -0.02]} castShadow>
            <sphereGeometry args={[0.252, 16, 14, 0, Math.PI * 2, 0, Math.PI * 0.56]} />
            <meshStandardMaterial color={agent.hairColor} roughness={0.78} />
          </mesh>

          {/* Role-Specific Hair & Accessories */}
          {agent.role === 'pm' && (
            /* Neat top bun for Maya */
            <mesh position={[0, 0.27, -0.09]} castShadow>
              <sphereGeometry args={[0.105, 12, 12]} />
              <meshStandardMaterial color={agent.hairColor} roughness={0.78} />
            </mesh>
          )}
          {agent.role === 'designer' && (
            /* Flowing back hair for Sofia */
            <mesh position={[0, -0.06, -0.18]} castShadow>
              <capsuleGeometry args={[0.14, 0.22, 6, 10]} />
              <meshStandardMaterial color={agent.hairColor} roughness={0.78} />
            </mesh>
          )}
          {agent.role === 'engineer' && (
            /* Over-ear headphones for Liam */
            <group>
              <mesh position={[0, 0.05, 0]} rotation={[0, 0, 0]}>
                <torusGeometry args={[0.255, 0.025, 8, 20, Math.PI]} />
                <meshStandardMaterial color="#38bdf8" roughness={0.35} />
              </mesh>
              <mesh position={[-0.255, 0.01, 0]} rotation={[0, 0, Math.PI / 2]}>
                <cylinderGeometry args={[0.075, 0.075, 0.05, 12]} />
                <meshStandardMaterial color="#0f172a" roughness={0.4} />
              </mesh>
              <mesh position={[0.255, 0.01, 0]} rotation={[0, 0, Math.PI / 2]}>
                <cylinderGeometry args={[0.075, 0.075, 0.05, 12]} />
                <meshStandardMaterial color="#0f172a" roughness={0.4} />
              </mesh>
            </group>
          )}
          {agent.role === 'qa' && (
            /* Round glasses for Noah */
            <group position={[0, 0.02, 0.235]}>
              <mesh position={[-0.082, 0, 0]}>
                <torusGeometry args={[0.052, 0.01, 8, 16]} />
                <meshStandardMaterial color="#18181b" metalness={0.6} roughness={0.3} />
              </mesh>
              <mesh position={[0.082, 0, 0]}>
                <torusGeometry args={[0.052, 0.01, 8, 16]} />
                <meshStandardMaterial color="#18181b" metalness={0.6} roughness={0.3} />
              </mesh>
              <mesh position={[0, 0, 0]}>
                <boxGeometry args={[0.055, 0.012, 0.01]} />
                <meshStandardMaterial color="#18181b" />
              </mesh>
            </group>
          )}
        </group>
      </group>
    </group>
  );
}

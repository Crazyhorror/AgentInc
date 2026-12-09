import { FolderOpen, Sparkles, X } from 'lucide-react';
import type { WorkDelivery } from '../../shared/types';

interface DeliveryHandoffBannerProps {
  delivery: WorkDelivery | null;
  onTakeAndOpen: (delivery: WorkDelivery) => void;
  onLeaveOnDesk: () => void;
}

/**
 * Slides smoothly up onto the user's desk view the moment a 3D agent finishes walking
 * over and extends the physical deliverable folder toward the CEO.
 */
export function DeliveryHandoffBanner({
  delivery,
  onTakeAndOpen,
  onLeaveOnDesk,
}: DeliveryHandoffBannerProps) {
  if (!delivery) return null;

  const primaryFile = delivery.deliverablePaths[0] ?? delivery.taskTitle;

  return (
    <div className="handoff-banner-wrap" role="region" aria-label="Incoming work handoff">
      <div className="handoff-desk-card">
        {/* Mini 3D tilted manila folder visual */}
        <button
          type="button"
          className="handoff-mini-folder"
          onClick={() => onTakeAndOpen(delivery)}
          aria-label={`Open delivered folder: ${delivery.taskTitle}`}
        >
          <span
            className="mini-folder-tab"
            style={{ backgroundColor: delivery.agentAccent }}
          />
          <span className="mini-folder-paper" />
          <span className="mini-folder-front">
            <FolderOpen size={18} />
          </span>
        </button>

        <div className="handoff-copy">
          <div className="handoff-kicker">
            <Sparkles size={12} />
            <span>
              <strong>{delivery.agentName}</strong> walked over to hand you completed work
            </span>
          </div>
          <div className="handoff-title">{delivery.taskTitle}</div>
          <div className="handoff-sub" title={primaryFile}>
            {delivery.deliverablePaths.length > 0
              ? `${delivery.deliverablePaths.length} ${
                  delivery.deliverablePaths.length === 1 ? 'file' : 'files'
                } enclosed · ${primaryFile}`
              : delivery.summary}
          </div>
        </div>

        <div className="handoff-actions">
          <button
            type="button"
            className="studio-btn primary handoff-open-btn"
            onClick={() => onTakeAndOpen(delivery)}
          >
            <FolderOpen size={15} />
            <span>Take &amp; Open 3D File</span>
          </button>
          <button
            type="button"
            className="studio-icon-btn"
            onClick={onLeaveOnDesk}
            aria-label="Leave it on your desk for later"
            title="Leave on your desk for later"
          >
            <X size={15} />
          </button>
        </div>
      </div>
    </div>
  );
}

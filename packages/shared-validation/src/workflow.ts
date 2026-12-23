import {
  PRODUCTION_STAGE_SEQUENCE,
  STAGE_ALLOWED_NEXT,
  STAGE_REQUIRED_DEPARTMENT,
} from '@mms/shared-constants';
import type { ProductionStage, UserProfile } from '@mms/shared-types';

export interface StageTransitionCheck {
  allowed: boolean;
  reason?: string;
  overrideRequired: boolean;
}

export function canTransitionProductionStage(params: {
  currentStage: ProductionStage;
  targetStage: ProductionStage;
  actor: Pick<UserProfile, 'role' | 'departmentName' | 'permissions'>;
  overrideRequested?: boolean;
}): StageTransitionCheck {
  const { currentStage, targetStage, actor, overrideRequested = false } = params;

  if (currentStage === targetStage) {
    return { allowed: false, reason: 'Order is already at this stage', overrideRequired: false };
  }

  const isAdminOrManager = actor.role === 'admin' || actor.role === 'manager';
  const canOverride =
    isAdminOrManager || actor.permissions.includes('override_production_stage');

  const allowedNext = STAGE_ALLOWED_NEXT[currentStage] ?? [];
  const isSequentialNext = allowedNext.includes(targetStage);

  if (!isSequentialNext) {
    if (!overrideRequested || !canOverride) {
      return {
        allowed: false,
        reason: `Cannot skip from "${currentStage}" to "${targetStage}" without manager override.`,
        overrideRequired: true,
      };
    }
    return { allowed: true, overrideRequired: true };
  }

  if (!isAdminOrManager) {
    if (!actor.permissions.includes('update_production_status')) {
      return {
        allowed: false,
        reason: 'Worker lacks update_production_status permission.',
        overrideRequired: false,
      };
    }
    const requiredDept = STAGE_REQUIRED_DEPARTMENT[targetStage];
    if (requiredDept && actor.departmentName && actor.departmentName !== requiredDept) {
      return {
        allowed: false,
        reason: `Stage "${targetStage}" belongs to the ${requiredDept} department.`,
        overrideRequired: false,
      };
    }
  }

  return { allowed: true, overrideRequired: false };
}

export function getAvailableNextStagesForActor(
  currentStage: ProductionStage,
  actor: Pick<UserProfile, 'role' | 'departmentName' | 'permissions'>
): ProductionStage[] {
  const isAdminOrManager = actor.role === 'admin' || actor.role === 'manager';
  const canOverride =
    isAdminOrManager || actor.permissions.includes('override_production_stage');

  if (canOverride) {
    return PRODUCTION_STAGE_SEQUENCE.filter((s) => s !== currentStage);
  }

  const next = STAGE_ALLOWED_NEXT[currentStage] ?? [];
  return next.filter(
    (target) =>
      canTransitionProductionStage({
        currentStage,
        targetStage: target,
        actor,
        overrideRequested: false,
      }).allowed
  );
}

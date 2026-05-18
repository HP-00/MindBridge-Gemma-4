/**
 * Adapter between session selectors' AppStep discriminated union
 * and the navigator's typed RootStackParamList route shapes.
 *
 * Selectors return AppStep (e.g., { kind: 'screeningItem', scale,
 * index }); screens convert that to navigator-shaped { name, params }
 * via stepToNavTarget. Keeps reducer + selectors free of nav coupling.
 *
 * Usage in screens:
 *   const next = selectNextStep(currentStep, projectedState);
 *   if (next) {
 *     const target = stepToNavTarget(next, sessionId);
 *     navigation.navigate(target.name, target.params as any);
 *   }
 *
 * The `as any` is because the navigator's typed `navigate<K>` rejects
 * union-typed params; we widen at the call site since `stepToNavTarget`
 * already produces type-safe shapes per discriminant.
 */

import type { AppStep } from '../state/session/selectors';
import type { ScreenName, RootStackParamList } from './RootNavigator';

export type NavTarget = {
  [K in ScreenName]: { name: K; params?: RootStackParamList[K] };
}[ScreenName];

export function stepToNavTarget(step: AppStep, sessionId: string): NavTarget {
  switch (step.kind) {
    case 'splash':
      return { name: 'Splash' };
    case 'modelDownload':
      return { name: 'ModelDownload' };
    case 'ethics':
      return { name: 'EthicsAck' };
    case 'consent':
      return { name: 'Consent' };
    case 'sessionStart':
      return { name: 'SessionStartChecklist' };
    case 'screeningItem':
      return {
        name: 'ScreeningItem',
        params: { itemIndex: step.index, scale: step.scale },
      };
    case 'item9Blocker':
      return { name: 'Item9Blocker' };
    case 'referral':
      return { name: 'ReferralPreview', params: { sessionId } };
    case 'end':
      return { name: 'EndOfSession' };
    default: {
      const _exhaustive: never = step;
      throw new Error(`stepToNavTarget: unhandled step kind`);
    }
  }
}

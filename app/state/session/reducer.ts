/**
 * MindBridge session reducer — pure.
 *
 * Key invariants:
 *
 * 1. Item-9 trigger predicate (clinical safety contract):
 *    The reducer ALWAYS re-derives `phq9.item9Positive` from
 *    `responses[ITEM9_INDEX] >= 1` on every SET_LIKERT, so the
 *    flag flips correctly on revision via back-navigation.
 *    Triggering the Item-9 blocker route is selector logic
 *    (selectNextStep), not reducer logic — see selectors.ts.
 *
 * 2. `safety.item9AckAt` is set-once monotonic:
 *    First ITEM9_ACK sets the timestamp; subsequent acknowledgments
 *    are no-ops on the timestamp. Even if ASHA revises Item 9
 *    below 1 after acknowledgment, the audit trail persists.
 *    Per FDA digital-health audit-log norms.
 *
 * 3. RESET_SESSION returns INITIAL_STATE — no partial reset.
 *
 * 4. MODEL_READY / ETHICS_ACKED / CONSENT_CONFIRMED carry no data
 *    payload yet (Day 3 scope). They exist as type-checked event
 *    markers; future iterations may persist timestamps on them.
 *
 * 5. LM_SCORED (Day 5) appends to `lmHistory` only; does NOT touch
 *    phq9.responses / gad7.responses / safety. Score commit happens
 *    via SET_LIKERT (user-driven). LM informs the ASHA's decision;
 *    doesn't make it. Item-9 trigger remains rule-engine pre-LM
 *    (project safety doc + scoring.ts:18).
 */

import {
  type SessionState,
  type SessionAction,
  INITIAL_STATE,
} from './types';
import { sumLikertResponses, isItem9Positive } from '../../lib/scoring';

export function sessionReducer(state: SessionState, action: SessionAction): SessionState {
  switch (action.type) {
    case 'START_SESSION':
      return {
        ...INITIAL_STATE,
        sessionStartedAt: new Date().toISOString(),
      };

    case 'MODEL_READY':
    case 'ETHICS_ACKED':
    case 'CONSENT_CONFIRMED':
      return state;

    case 'BEGIN_SCREENING':
      return { ...state, scalesEnabled: action.scales };

    case 'SET_LIKERT': {
      const { scale, index, value } = action;
      if (scale === 'phq9') {
        const responses = [...state.phq9.responses];
        responses[index] = value;
        return {
          ...state,
          phq9: {
            responses,
            score: sumLikertResponses(responses),
            item9Positive: isItem9Positive(responses),
          },
        };
      }
      const responses = [...state.gad7.responses];
      responses[index] = value;
      return {
        ...state,
        gad7: {
          ...state.gad7,
          responses,
          score: sumLikertResponses(responses),
        },
      };
    }

    case 'ITEM9_ACK':
      return {
        ...state,
        safety: {
          ...state.safety,
          item9AckAt: state.safety.item9AckAt ?? new Date().toISOString(),
        },
      };

    case 'ITEM9_RULE_ENGINE_FIRED':
      // Set-once monotonic + Day 6 M5 design.
      // Preserves item9AckAt + (future) any other safety-slice fields.
      // Re-dispatch on subsequent matches is a no-op (idempotent).
      if (state.safety.keywordTriggerFired) return state;
      return {
        ...state,
        safety: {
          ...state.safety,
          keywordTriggerFired: true,
        },
      };

    case 'SHARE_REFERRAL':
      // Placeholder for Phase 4 PDF generation. Today: no-op.
      return state;

    case 'LM_SCORED': {
      const { scale, index, payload } = action;
      const key = `${scale}-${index}`;
      return {
        ...state,
        lmHistory: {
          ...state.lmHistory,
          [key]: payload,
        },
      };
    }

    case 'SET_MICROPHONE_PERMISSION':
      return {
        ...state,
        permissions: { microphone: action.status },
      };

    case 'SET_AUDIO_MODE':
      return {
        ...state,
        audioMode: action.mode,
      };

    case 'RESET_SESSION':
      return INITIAL_STATE;

    default: {
      // Exhaustive check — TypeScript narrows to `never` if all
      // SessionAction variants are handled above.
      const _exhaustive: never = action;
      return state;
    }
  }
}

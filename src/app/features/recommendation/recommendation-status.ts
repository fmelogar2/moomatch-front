import { StatusTone } from '../../shared/ui/status-pill/status-pill';
import { RecommendationStatus } from './recommendation.service';

export const STATUS_TONE: Record<RecommendationStatus, StatusTone> = {
  DRAFT: 'neutral',
  SCORED: 'info',
  REVIEWED: 'warning',
  CONFIRMED: 'success',
  DISCARDED: 'error',
  NO_MATCH: 'error',
  CLOSED: 'neutral',
};

export const STATUS_LABEL_KEY: Record<RecommendationStatus, string> = {
  DRAFT: 'recommendationHistory.status.draft',
  SCORED: 'recommendationHistory.status.scored',
  REVIEWED: 'recommendationHistory.status.pending',
  CONFIRMED: 'recommendationHistory.status.confirmed',
  DISCARDED: 'recommendationHistory.status.discarded',
  NO_MATCH: 'recommendationHistory.status.noMatch',
  CLOSED: 'recommendationHistory.status.closed',
};

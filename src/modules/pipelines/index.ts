// Public surface for other modules (C1 leads list, C2 lead record, C4 routing).
export { REQUIRED_FIELDS, REQUIRED_FIELD_KEYS, missingFields, type RequiredFieldKey } from './fields';
export { checkMove, statusForStage, leadValuePaise } from './service';
export type { BoardCard, BoardData, PipelineDTO, StageDTO, LostReasonDTO, CalendarItem } from './types';
export type { StageChangedEvent } from './hooks';

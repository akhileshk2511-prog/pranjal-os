import type { TimelineFilter, TimelineSubject } from './types';

export const timelineKey = (subject: TimelineSubject, filter: TimelineFilter) => ['timeline', subject.type, subject.id, filter] as const;
export const timelineRootKey = (subject: TimelineSubject) => ['timeline', subject.type, subject.id] as const;

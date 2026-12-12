// Inventory interface for other modules (the M10 booking engine). Server only.
//   const unit = await getUnit(tx, unitId, { forUpdate: true });
//   const change = await markBooked(tx, unitId, { leadId });          // inside the booking transaction
//   after(() => publishUnitChanges(orgId, [change]));                  // repaint every open grid
//   await releaseHold(tx, unitId, 'manual');                            // drop a hold without booking
//   await releaseBooked(tx, unitId);                                    // booking cancelled: unit back on sale
export { getUnit, markBooked, releaseBooked, releaseHold, releaseExpiredHolds, publishUnitChanges, projectTopic, type UnitChange, type UnitDetail } from './core';
export { canBook, canHold, effectiveStatus, UNIT_STATUS_LABEL, type UnitStatus } from './service';

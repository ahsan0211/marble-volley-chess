import { bookshelfDrop } from "./bookshelfDrop";
import { crownRun } from "./crownRun";
import { gemGrab } from "./gemGrab";
import { spinCycle } from "./spinCycle";

export { bookshelfDrop, crownRun, gemGrab, spinCycle };
export const STAGES = [bookshelfDrop, gemGrab, spinCycle, crownRun];

// Physical speeds shared by the match, AI positioning and receive guidance.
// Keep the simulation clock unchanged so network snapshots remain deterministic.
export const MOVEMENT=Object.freeze({
 human:8.91*1.2,
 ai:5.643*1.2,
 dive:14.256*1.2,
 ball:1.188*1.21,
});

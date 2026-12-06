// Equivalent to the original 0.045 blend at 60 Hz, independent of frame rate.
export function cameraBlend(seconds){
 return -Math.expm1(Math.log(.955)*60*Math.max(0,Math.min(1,seconds)));
}

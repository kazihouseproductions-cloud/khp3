// Each tab hosts one active editor. The timebase follows that workspace.
export let fps = 24;
export function setFrameRate(value: number) {
  fps = [12, 15, 24, 25, 30, 48, 50, 60].includes(value) ? value : 24;
}

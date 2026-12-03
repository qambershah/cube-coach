/** The six shots, in the order the user takes them, each with how to hold the cube. Faces: U0 R1 F2 D3 L4 B5. */
export interface ScanStep {
  readonly face: number;
  readonly title: string;
  readonly hold: string;
}

export const SCAN_STEPS: readonly ScanStep[] = [
  {
    face: 2,
    title: "Front (green centre)",
    hold: "Hold the cube with white on top and the green centre facing the camera.",
  },
  {
    face: 1,
    title: "Right (red centre)",
    hold: "Turn the whole cube a quarter turn to the left, so the red centre faces the camera. Keep white on top.",
  },
  {
    face: 5,
    title: "Back (blue centre)",
    hold: "Another quarter turn to the left: the blue centre faces the camera. Keep white on top.",
  },
  {
    face: 4,
    title: "Left (orange centre)",
    hold: "Another quarter turn to the left: the orange centre faces the camera. Keep white on top.",
  },
  {
    face: 0,
    title: "Top (white centre)",
    hold: "Turn the cube back so green faces you, then tip the white top towards the camera. The blue side should be at the top of the picture.",
  },
  {
    face: 3,
    title: "Bottom (yellow centre)",
    hold: "Go back to green facing you with white on top, then tip the yellow bottom towards the camera. The green side should be at the top of the picture.",
  },
];

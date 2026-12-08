import * as THREE from 'three';

type CameraView = {
  position: THREE.Vector3;
  target: THREE.Vector3;
};

type Transition = {
  start: CameraView;
  end: CameraView;
  startOffset: THREE.Spherical;
  endOffset: THREE.Spherical;
  translateOnly: boolean;
  interpolateDirection: boolean;
  startedAt: number;
  duration: number;
};

export class CameraTransition {
  private transition: Transition | null = null;

  start(
    start: CameraView,
    end: CameraView,
    translateOnly: boolean,
    duration: number,
    now: number,
    interpolateDirection = false,
  ) {
    const startOffset = new THREE.Spherical().setFromVector3(start.position.clone().sub(start.target));
    const endOffset = new THREE.Spherical().setFromVector3(end.position.clone().sub(end.target));
    const angleDelta = THREE.MathUtils.euclideanModulo(endOffset.theta - startOffset.theta + Math.PI, 2 * Math.PI) - Math.PI;
    endOffset.theta = startOffset.theta + angleDelta;
    this.transition = { start, end, startOffset, endOffset, translateOnly, interpolateDirection, startedAt: now, duration };
  }

  cancel(): boolean {
    const wasActive = this.transition !== null;
    this.transition = null;
    return wasActive;
  }

  update(now: number): (CameraView & { finished: boolean }) | null {
    const transition = this.transition;
    if (!transition) return null;
    const progress = transition.duration === 0 ? 1 :
      THREE.MathUtils.clamp((now - transition.startedAt) / transition.duration, 0, 1);
    const eased = THREE.MathUtils.smoothstep(progress, 0, 1);
    let target = transition.start.target.clone().lerp(transition.end.target, eased);
    let position: THREE.Vector3;
    if (transition.translateOnly && !transition.interpolateDirection) {
      position = transition.start.position.clone().lerp(transition.end.position, eased);
    } else {
      const offset = new THREE.Spherical(
        THREE.MathUtils.lerp(transition.startOffset.radius, transition.endOffset.radius, eased),
        THREE.MathUtils.lerp(transition.startOffset.phi, transition.endOffset.phi, eased),
        THREE.MathUtils.lerp(transition.startOffset.theta, transition.endOffset.theta, eased),
      );
      const direction = new THREE.Vector3().setFromSpherical(offset);
      if (transition.interpolateDirection) {
        position = transition.start.position.clone().lerp(transition.end.position, eased);
        target = position.clone().sub(direction);
      } else {
        position = direction.add(target);
      }
    }
    const finished = progress === 1;
    if (finished) this.transition = null;
    return { position, target, finished };
  }
}

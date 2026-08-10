import * as THREE from 'three';

export class RoomNavigator {
  constructor(houseLoader, sceneManager) {
    this.houseLoader = houseLoader;
    this.sceneManager = sceneManager;
  }

  focusRoom(roomId) {
    const bounds = this.houseLoader.getRoomBounds(roomId);
    if (bounds.isEmpty()) {
      return false;
    }

    const center = bounds.getCenter(new THREE.Vector3());
    const sphere = bounds.getBoundingSphere(new THREE.Sphere());
    const camera = this.sceneManager.camera;
    const verticalFov = THREE.MathUtils.degToRad(camera?.fov ?? 40);
    const horizontalFov = 2 * Math.atan(Math.tan(verticalFov / 2) * (camera?.aspect ?? 1));
    const limitingFov = Math.min(verticalFov, horizontalFov);
    const distance = Math.max(sphere.radius / Math.sin(limitingFov / 2) * 1.15, 2.5);
    const size = bounds.getSize(new THREE.Vector3());
    const maxDimension = Math.max(size.x, size.y, size.z);
    const direction = new THREE.Vector3(1, 0.8, 1).normalize();
    const position = center.clone().addScaledVector(direction, distance);

    camera.near = Math.max(distance - sphere.radius * 2, maxDimension * 0.001, 0.01);
    camera.far = Math.max(distance + sphere.radius * 4, camera.near + maxDimension * 4);
    camera.updateProjectionMatrix();

    this.sceneManager.animateCameraTo(position, center);
    return true;
  }
}

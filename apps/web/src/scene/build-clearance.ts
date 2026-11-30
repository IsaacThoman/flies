import * as THREE from "three";

/** Opens a small window through foreground food and kit pieces in the builder's picture. */
export class BuildClearance {
  readonly #focus = { value: new THREE.Vector3() };

  apply(material: THREE.MeshStandardMaterial) {
    const before = material.onBeforeCompile;
    const cacheKey = material.customProgramCacheKey();
    const focus = this.#focus;
    material.onBeforeCompile = (shader, renderer) => {
      before.call(material, shader, renderer);
      shader.uniforms.uBuildFocus = focus;
      shader.fragmentShader = shader.fragmentShader
        .replace("#include <common>", "#include <common>\nuniform vec3 uBuildFocus;")
        .replace("#include <alphatest_fragment>", `#include <alphatest_fragment>
          if (uBuildFocus.z > 0.0 && vViewPosition.z < uBuildFocus.z - 1.0) {
            float depth = vViewPosition.z / uBuildFocus.z;
            float distanceFromFly = length(vViewPosition.xy / depth - uBuildFocus.xy);
            float clearFly = 0.87 * (1.0 - smoothstep(1.3, 2.5, distanceFromFly));
            float clearNear = 1.0 - smoothstep(0.06, 0.22, depth);
            float noise = fract(52.9829189 * fract(dot(gl_FragCoord.xy, vec2(0.06711056, 0.00583715))));
            if (noise < max(clearFly, clearNear)) discard;
          }`);
    };
    material.customProgramCacheKey = () => cacheKey + ":build-clearance";
  }

  show(camera: THREE.Camera, x: number, y: number, z: number) {
    this.#focus.value.set(x, y, z).applyMatrix4(camera.matrixWorldInverse).negate();
  }

  hide() {
    this.#focus.value.z = 0;
  }
}

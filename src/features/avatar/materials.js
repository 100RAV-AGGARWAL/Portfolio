import * as THREE from 'three';

// The reference views already contain soft lighting. Let the studio supply
// directional response while keeping the eye sockets and beard legible.
export function applyAvatarMaterials(model, maxAnisotropy) {
  const maps = [];
  model.traverse((node) => {
    if (!node.isMesh) return;
    let material = node.material;
    if (
      material.name === 'Portrait' ||
      material.name === 'Eyelids' ||
      material.name === 'Ear' ||
      material.name === 'Warm skin' ||
      material.name === 'Neck' ||
      material.name === 'Forearms'
    ) {
      const physical = new THREE.MeshPhysicalMaterial();
      THREE.MeshStandardMaterial.prototype.copy.call(physical, material);
      physical.defines = { STANDARD: '', PHYSICAL: '' };
      material.dispose();
      node.material = material = physical;
      material.specularIntensity = 0.45;
      material.roughness = 0.64;
      if (material.name === 'Portrait' || material.name === 'Eyelids') {
        material.color.setRGB(0.54, 0.41, 0.37);
        material.emissiveMap = material.map;
        material.emissive.setRGB(0.42, 0.32, 0.28);
      } else if (material.name === 'Ear') {
        // Keep a warm base under the helix even when it faces away from the key.
        material.specularIntensity = 0.2;
        material.color.setRGB(0.57, 0.5, 0.49);
        material.emissive.setRGB(0.285, 0.109, 0.066);
      } else {
        material.emissive.copy(material.color).multiplyScalar(0.17);
        material.color.multiplyScalar(0.88);
      }
    }
    if (['Ivory cotton', 'Ribbed cotton', 'Sleeves'].includes(material.name)) {
      material.roughness = 0.82;
    }
    if (material.map) {
      material.map.anisotropy = Math.min(maxAnisotropy, 8);
      material.map.colorSpace = THREE.SRGBColorSpace;
    }
    maps.push({
      name: material.name,
      type: material.type,
      roughness: material.roughness,
      metalness: material.metalness,
      colorMap: material.map && {
        size: [material.map.image.width, material.map.image.height],
        colorSpace: material.map.colorSpace,
      },
    });
  });
  return { maps };
}

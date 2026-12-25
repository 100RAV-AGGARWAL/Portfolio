import * as THREE from 'three';
import { RoomEnvironment } from 'three/addons/environments/RoomEnvironment.js';

const marks = {
  python: 'Py',
  javascript: 'JS',
  typescript: 'TS',
  sql: 'SQL',
  cpp: 'C++',
  react: 'react',
  angular: 'A',
  vite: 'V',
  html: '</>',
  css: '#',
  ckeditor: 'CK',
  officejs: 'O',
  flutter: 'F',
  'react-native': 'react',
  fastapi: '↯',
  node: 'node',
  sqlalchemy: 'SQL',
  pydantic: 'P',
  apscheduler: 'AP',
  postgres: 'PG',
  mongodb: 'M',
  mysql: 'my',
  redis: 'R',
  opensearch: 'OS',
  pytest: 'py',
  jest: 'J',
  pylint: 'py',
  sonarqube: 'SQ',
  trufflehog: 'TH',
  precommit: 'git',
  aws: 'aws',
  rest: '{ }',
  sse: 'SSE',
  oauth: 'O',
  saml: 'SAML',
  rbac: 'RB',
  pingone: 'P',
};

function ballTexture(item) {
  const canvas = document.createElement('canvas');
  canvas.width = 1024;
  canvas.height = 512;
  const ctx = canvas.getContext('2d');
  ctx.fillStyle = item.color;
  ctx.fillRect(0, 0, 1024, 512);
  ctx.fillStyle = '#162110';
  ctx.strokeStyle = '#162110';
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  for (const x of [256, 768]) {
    if (marks[item.id] === 'react') {
      ctx.save();
      ctx.translate(x, 244);
      ctx.lineWidth = 5;
      for (let i = 0; i < 3; i++) {
        ctx.beginPath();
        ctx.ellipse(0, 0, 47, 17, (i * Math.PI) / 3, 0, Math.PI * 2);
        ctx.stroke();
      }
      ctx.beginPath();
      ctx.arc(0, 0, 7, 0, Math.PI * 2);
      ctx.fill();
      ctx.restore();
    } else {
      ctx.font = 'bold 66px Arial';
      ctx.fillText(marks[item.id] || item.name.slice(0, 2), x, 244, 130);
    }
    ctx.font = '500 23px Arial';
    ctx.fillText(item.name, x, 302, 155);
  }
  const texture = new THREE.CanvasTexture(canvas);
  texture.colorSpace = THREE.SRGBColorSpace;
  return texture;
}

export function createStackRenderer(canvas, items) {
  const renderer = new THREE.WebGLRenderer({
    canvas,
    alpha: true,
    antialias: true,
    powerPreference: 'low-power',
  });
  renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, 1.75));
  renderer.outputColorSpace = THREE.SRGBColorSpace;
  renderer.toneMapping = THREE.ACESFilmicToneMapping;
  renderer.toneMappingExposure = 1.0;
  renderer.shadowMap.enabled = true;
  renderer.shadowMap.type = THREE.PCFSoftShadowMap;
  const scene = new THREE.Scene();
  const camera = new THREE.OrthographicCamera(-1, 1, 1, -1, 1, 5000);
  camera.position.z = 2000;
  const room = new RoomEnvironment();
  const pmrem = new THREE.PMREMGenerator(renderer);
  const environment = pmrem.fromScene(room, 0.06);
  room.dispose();
  pmrem.dispose();
  scene.environment = environment.texture;
  scene.environmentIntensity = 0.45;
  scene.add(new THREE.HemisphereLight('#fff8e6', '#34432b', 0.7));
  const key = new THREE.DirectionalLight('#fff5df', 2.2);
  key.position.set(-400, 500, 800);
  key.castShadow = true;
  key.shadow.mapSize.set(1024, 1024);
  Object.assign(key.shadow.camera, {
    left: -650,
    right: 650,
    top: 650,
    bottom: -650,
    near: 1,
    far: 2400,
  });
  key.shadow.camera.updateProjectionMatrix();
  key.shadow.normalBias = 0.5;
  key.shadow.bias = -0.0002;
  scene.add(key);
  const rim = new THREE.DirectionalLight('#fff1d6', 1.2);
  rim.position.set(400, -100, -300);
  scene.add(rim);
  const geometry = new THREE.SphereGeometry(1, 40, 32);
  const meshes = items.map((item) => {
    const map = ballTexture(item);
    map.anisotropy = Math.min(4, renderer.capabilities.getMaxAnisotropy());
    const material = new THREE.MeshStandardMaterial({ map, roughness: 0.42, metalness: 0.02 });
    const mesh = new THREE.Mesh(geometry, material);
    mesh.castShadow = true;
    mesh.receiveShadow = true;
    scene.add(mesh);
    return mesh;
  });
  return {
    resize(width, height) {
      renderer.setSize(width, height, false);
      Object.assign(camera, {
        left: -width / 2,
        right: width / 2,
        top: height / 2,
        bottom: -height / 2,
      });
      camera.updateProjectionMatrix();
    },
    paint(world, selected) {
      world.bodies.forEach((body, index) => {
        const mesh = meshes[index];
        mesh.position.set(body.x - world.width / 2, world.height / 2 - body.y, body.z);
        mesh.scale.setScalar(body.radius);
        mesh.rotation.set(0.06 * Math.sin(body.angle), -0.12, -body.angle);
        mesh.material.emissive.set(body.id === selected?.id ? '#52651e' : '#000000');
        mesh.material.emissiveIntensity = 0.24;
      });
      renderer.render(scene, camera);
    },
    dispose() {
      for (const mesh of meshes) {
        mesh.material.map.dispose();
        mesh.material.dispose();
      }
      geometry.dispose();
      environment.dispose();
      key.shadow.map?.dispose();
      renderer.dispose();
    },
  };
}

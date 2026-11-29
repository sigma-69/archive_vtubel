import { useEffect, useRef } from "react";
import * as THREE from "three";
import { TWEMOJI_SEAL_BODY_PATH } from "@/components/icons/SealMonogram";
import { getSiteContent, type PopupLetterContent } from "@/config/siteConfig";
import { useI18n } from "@/i18n/I18nContext";

interface DeskEnvelopeSceneProps {
  isOpen: boolean;
}

function createOrigamiAirplaneGeometry(): THREE.BufferGeometry {
  const geometry = new THREE.BufferGeometry();

  const nose = [0.76, 0.05, 0.0];
  const leftTip = [-0.64, 0.19, -0.48];
  const leftCrease = [-0.58, 0.05, -0.075];
  const keelBottom = [-0.52, -0.14, 0.0];
  const rightCrease = [-0.58, 0.05, 0.075];
  const rightTip = [-0.64, 0.19, 0.48];

  const vertices = new Float32Array([
    ...nose, ...leftTip, ...leftCrease,
    ...nose, ...leftCrease, ...keelBottom,
    ...nose, ...keelBottom, ...rightCrease,
    ...nose, ...rightCrease, ...rightTip,
  ]);

  geometry.setAttribute("position", new THREE.BufferAttribute(vertices, 3));
  geometry.computeVertexNormals();
  return geometry;
}

function drawWrappedText(
  ctx: CanvasRenderingContext2D,
  text: string,
  x: number,
  startY: number,
  maxWidth: number,
  lineHeight: number
): number {
  const words = text.split(" ");
  let line = "";
  let y = startY;

  for (let n = 0; n < words.length; n++) {
    const testLine = line ? `${line} ${words[n]}` : words[n];
    if (ctx.measureText(testLine).width > maxWidth && n > 0) {
      ctx.fillText(line, x, y);
      line = words[n];
      y += lineHeight;
    } else {
      line = testLine;
    }
  }
  if (line) {
    ctx.fillText(line, x, y);
    y += lineHeight;
  }
  return y;
}

function paintLetterTextures(
  topCanvas: HTMLCanvasElement,
  bottomCanvas: HTMLCanvasElement,
  letter: PopupLetterContent
) {
  // Supersample 1.5x to keep canvas text sharp after perspective projection.
  const S = 1.5;

  topCanvas.width = 1536 * S;
  topCanvas.height = 520 * S;
  const tCtx = topCanvas.getContext("2d")!;
  tCtx.scale(S, S);

  const topGrad = tCtx.createLinearGradient(0, 0, 0, 520);
  topGrad.addColorStop(0, "#ffffff");
  topGrad.addColorStop(1, "#f7fbff");
  tCtx.fillStyle = topGrad;
  tCtx.fillRect(0, 0, 1536, 520);

  tCtx.strokeStyle = "#cde0f0";
  tCtx.lineWidth = 5;
  tCtx.strokeRect(28, 28, 1480, 492);

  tCtx.save();
  tCtx.translate(96, 86);
  tCtx.scale(1.45, 1.45);
  tCtx.fillStyle = "#1d5b8c";
  tCtx.fill(new Path2D(TWEMOJI_SEAL_BODY_PATH));
  tCtx.restore();

  tCtx.fillStyle = "#1d5b8c";
  tCtx.font = '600 28px "JetBrains Mono Variable", monospace';
  tCtx.fillText(letter.code, 166, 122);

  tCtx.fillStyle = "#0a1624";
  tCtx.font = '700 80px "Cormorant Garamond Variable", "Instrument Serif", Georgia, serif';
  drawWrappedText(tCtx, letter.title, 96, 256, 1130, 86);

  tCtx.save();
  tCtx.translate(1290, 78);

  tCtx.save();
  tCtx.translate(-26, 56);
  tCtx.rotate(-0.22);
  tCtx.strokeStyle = "rgba(92, 134, 172, 0.55)";
  tCtx.lineWidth = 3;
  tCtx.beginPath();
  tCtx.arc(0, 0, 46, 0, Math.PI * 2);
  tCtx.stroke();
  tCtx.fillStyle = "rgba(92, 134, 172, 0.72)";
  tCtx.font = '600 16px "JetBrains Mono Variable", monospace';
  tCtx.textAlign = "center";
  tCtx.fillText("SEAL · 2026", 0, 6);
  tCtx.restore();

  tCtx.rotate(0.05);
  tCtx.fillStyle = "#1d5b8c";
  tCtx.fillRect(0, 0, 126, 148);
  tCtx.strokeStyle = "#f4f9fe";
  tCtx.lineWidth = 5;
  tCtx.setLineDash([9, 6]);
  tCtx.strokeRect(7, 7, 112, 134);
  tCtx.setLineDash([]);
  tCtx.translate(28, 44);
  tCtx.scale(1.95, 1.95);
  tCtx.fillStyle = "#ffffff";
  tCtx.fill(new Path2D(TWEMOJI_SEAL_BODY_PATH));
  tCtx.restore();

  tCtx.strokeStyle = "rgba(148, 182, 212, 0.65)";
  tCtx.lineWidth = 3;
  tCtx.beginPath();
  tCtx.moveTo(32, 518);
  tCtx.lineTo(1504, 518);
  tCtx.stroke();

  bottomCanvas.width = 1536 * S;
  bottomCanvas.height = 640 * S;
  const bCtx = bottomCanvas.getContext("2d")!;
  bCtx.scale(S, S);

  const botGrad = bCtx.createLinearGradient(0, 0, 0, 640);
  botGrad.addColorStop(0, "#f9fcff");
  botGrad.addColorStop(1, "#eef5fc");
  bCtx.fillStyle = botGrad;
  bCtx.fillRect(0, 0, 1536, 640);

  bCtx.strokeStyle = "rgba(29, 91, 140, 0.085)";
  bCtx.lineWidth = 2;
  for (let lineY = 74; lineY < 500; lineY += 58) {
    bCtx.beginPath();
    bCtx.moveTo(96, lineY);
    bCtx.lineTo(1440, lineY);
    bCtx.stroke();
  }

  bCtx.strokeStyle = "#cde0f0";
  bCtx.lineWidth = 5;
  bCtx.strokeRect(28, 0, 1480, 612);

  bCtx.fillStyle = "#0b1a2b";
  bCtx.font = '600 42px "Plus Jakarta Sans Variable", sans-serif';
  let curY = 70;
  for (const para of letter.paragraphs) {
    curY = drawWrappedText(bCtx, para, 96, curY, 1340, 62);
    curY += 26;
  }

  bCtx.fillStyle = "#154e7a";
  bCtx.font = 'italic 700 50px "Cormorant Garamond Variable", "Instrument Serif", Georgia, serif';
  bCtx.fillText(`— ${letter.signature}`, 96, 566);
}

function createEnvelopeFrontPocketTexture(): THREE.CanvasTexture {
  const canvas = document.createElement("canvas");
  canvas.width = 1024;
  canvas.height = 600;
  const ctx = canvas.getContext("2d")!;

  ctx.clearRect(0, 0, 1024, 600);

  ctx.fillStyle = "#e8f2fb";
  ctx.beginPath();
  ctx.moveTo(0, 40);
  ctx.lineTo(512, 275);
  ctx.lineTo(1024, 40);
  ctx.lineTo(1024, 600);
  ctx.lineTo(0, 600);
  ctx.closePath();
  ctx.fill();

  ctx.strokeStyle = "#c2daee";
  ctx.lineWidth = 6;
  ctx.beginPath();
  ctx.moveTo(0, 40);
  ctx.lineTo(512, 275);
  ctx.lineTo(1024, 40);
  ctx.stroke();

  ctx.strokeStyle = "#d1e4f3";
  ctx.lineWidth = 4;
  ctx.beginPath();
  ctx.moveTo(0, 600);
  ctx.lineTo(430, 235);
  ctx.moveTo(1024, 600);
  ctx.lineTo(594, 235);
  ctx.stroke();

  const texture = new THREE.CanvasTexture(canvas);
  texture.colorSpace = THREE.SRGBColorSpace;
  texture.anisotropy = 8;
  return texture;
}

function createEnvelopeLiningTexture(): THREE.CanvasTexture {
  const canvas = document.createElement("canvas");
  canvas.width = 512;
  canvas.height = 320;
  const ctx = canvas.getContext("2d")!;

  ctx.fillStyle = "#d9eaf8";
  ctx.fillRect(0, 0, 512, 320);

  ctx.strokeStyle = "#c4ddf1";
  ctx.lineWidth = 14;
  for (let i = -320; i < 840; i += 36) {
    ctx.beginPath();
    ctx.moveTo(i, 0);
    ctx.lineTo(i + 320, 320);
    ctx.stroke();
  }

  const texture = new THREE.CanvasTexture(canvas);
  texture.colorSpace = THREE.SRGBColorSpace;
  return texture;
}

function createEnvelopeTopFlapGeometry(
  width: number,
  height: number
): THREE.BufferGeometry {
  // Hinge sits at y = 0; rotates from 0 to -PI when opening.
  const shape = new THREE.Shape();
  shape.moveTo(-width / 2, 0);
  shape.lineTo(width / 2, 0);
  shape.lineTo(0, -height);
  shape.closePath();
  const geo = new THREE.ShapeGeometry(shape);
  geo.computeVertexNormals();
  return geo;
}

function createPolaroidTexture(): THREE.CanvasTexture {
  const canvas = document.createElement("canvas");
  canvas.width = 512;
  canvas.height = 560;
  const ctx = canvas.getContext("2d")!;

  ctx.fillStyle = "#fbfdff";
  ctx.fillRect(0, 0, 512, 560);

  const sky = ctx.createLinearGradient(0, 36, 0, 430);
  sky.addColorStop(0, "#cfe6f7");
  sky.addColorStop(0.55, "#8dbbe0");
  sky.addColorStop(1, "#2b6796");
  ctx.fillStyle = sky;
  ctx.fillRect(36, 36, 440, 396);

  ctx.fillStyle = "#f4f9fe";
  ctx.beginPath();
  ctx.ellipse(256, 356, 148, 34, 0, 0, Math.PI * 2);
  ctx.fill();

  ctx.save();
  ctx.translate(198, 258);
  ctx.scale(3.3, 3.3);
  ctx.fillStyle = "#ffffff";
  ctx.fill(new Path2D(TWEMOJI_SEAL_BODY_PATH));
  ctx.restore();

  ctx.fillStyle = "#324d67";
  ctx.font = "600 22px Georgia, serif";
  ctx.textAlign = "center";
  ctx.fillText("Offline Memories", 256, 496);

  const texture = new THREE.CanvasTexture(canvas);
  texture.colorSpace = THREE.SRGBColorSpace;
  texture.anisotropy = 8;
  return texture;
}

function createSilverCardTexture(): THREE.CanvasTexture {
  const canvas = document.createElement("canvas");
  canvas.width = 512;
  canvas.height = 320;
  const ctx = canvas.getContext("2d")!;

  const grad = ctx.createLinearGradient(0, 0, 512, 320);
  grad.addColorStop(0, "#c8dceb");
  grad.addColorStop(0.48, "#f6fbff");
  grad.addColorStop(1, "#acc7dd");
  ctx.fillStyle = grad;
  ctx.fillRect(0, 0, 512, 320);

  ctx.strokeStyle = "rgba(255,255,255,0.88)";
  ctx.lineWidth = 6;
  ctx.strokeRect(12, 12, 488, 296);

  ctx.save();
  ctx.translate(212, 108);
  ctx.scale(2.5, 2.5);
  ctx.fillStyle = "rgba(62, 98, 128, 0.45)";
  ctx.fill(new Path2D(TWEMOJI_SEAL_BODY_PATH));
  ctx.translate(-1.5, -1.5);
  ctx.fillStyle = "rgba(255, 255, 255, 0.92)";
  ctx.fill(new Path2D(TWEMOJI_SEAL_BODY_PATH));
  ctx.restore();

  const texture = new THREE.CanvasTexture(canvas);
  texture.colorSpace = THREE.SRGBColorSpace;
  return texture;
}

export function DeskEnvelopeScene({ isOpen }: DeskEnvelopeSceneProps) {
  const { locale } = useI18n();
  const containerRef = useRef<HTMLDivElement>(null);
  const openTargetRef = useRef(isOpen ? 1 : 0);
  const localeRef = useRef(locale);
  const repaintLetterRef = useRef<(() => void) | null>(null);

  useEffect(() => {
    openTargetRef.current = isOpen ? 1 : 0;
  }, [isOpen]);

  useEffect(() => {
    localeRef.current = locale;
    repaintLetterRef.current?.();
  }, [locale]);

  useEffect(() => {
    const container = containerRef.current;
    if (!container) return;

    const scene = new THREE.Scene();
    scene.background = new THREE.Color("#7998b4");

    const camera = new THREE.PerspectiveCamera(26, 4, 0.1, 60);
    camera.position.set(0, 1.98, 5.45);
    camera.lookAt(0, 0.28, 0.15);

    const renderer = new THREE.WebGLRenderer({
      antialias: true,
      powerPreference: "high-performance",
    });
    renderer.setPixelRatio(Math.min(window.devicePixelRatio, 2));
    renderer.shadowMap.enabled = true;
    renderer.shadowMap.type = THREE.PCFSoftShadowMap;
    renderer.toneMapping = THREE.ACESFilmicToneMapping;
    renderer.toneMappingExposure = 1.04;
    container.appendChild(renderer.domElement);

    const hemiLight = new THREE.HemisphereLight(0xf9fcff, 0x8aaac6, 1.42);
    scene.add(hemiLight);

    const keyLight = new THREE.DirectionalLight(0xfffefa, 1.55);
    keyLight.position.set(-2.6, 6.8, 5.2);
    keyLight.castShadow = true;
    keyLight.shadow.mapSize.width = 2048;
    keyLight.shadow.mapSize.height = 2048;
    keyLight.shadow.camera.near = 1;
    keyLight.shadow.camera.far = 20;
    keyLight.shadow.camera.left = -6.5;
    keyLight.shadow.camera.right = 6.5;
    keyLight.shadow.camera.top = 4.5;
    keyLight.shadow.camera.bottom = -4;
    keyLight.shadow.bias = -0.0005;
    keyLight.shadow.radius = 3.5;
    scene.add(keyLight);

    const rimLight = new THREE.DirectionalLight(0xd9eeff, 0.45);
    rimLight.position.set(4.2, 3.2, -1.8);
    scene.add(rimLight);

    const floorGeo = new THREE.PlaneGeometry(16, 7.2);
    const floorMat = new THREE.MeshStandardMaterial({
      color: 0xe4eff9,
      roughness: 0.92,
      metalness: 0.02,
    });
    const floor = new THREE.Mesh(floorGeo, floorMat);
    floor.rotation.x = -Math.PI / 2;
    floor.position.y = -0.58;
    floor.receiveShadow = true;
    scene.add(floor);

    const backWallGeo = new THREE.PlaneGeometry(16, 5.2);
    const backWallMat = new THREE.MeshStandardMaterial({
      color: 0x7494b0,
      roughness: 0.95,
    });
    const backWall = new THREE.Mesh(backWallGeo, backWallMat);
    backWall.position.set(0, 1.75, -2.05);
    backWall.receiveShadow = true;
    scene.add(backWall);

    const deskGroup = new THREE.Group();
    scene.add(deskGroup);

    const texturesToDispose: THREE.Texture[] = [];
    const geometriesToDispose: THREE.BufferGeometry[] = [floorGeo, backWallGeo];
    const materialsToDispose: THREE.Material[] = [floorMat, backWallMat];

    const addSheet = (
      w: number,
      d: number,
      x: number,
      y: number,
      z: number,
      rotY: number,
      colorHex: number
    ) => {
      const g = new THREE.BoxGeometry(w, 0.02, d);
      const m = new THREE.MeshStandardMaterial({
        color: colorHex,
        roughness: 0.88,
      });
      const mesh = new THREE.Mesh(g, m);
      mesh.position.set(x, y, z);
      mesh.rotation.y = rotY;
      mesh.castShadow = true;
      mesh.receiveShadow = true;
      deskGroup.add(mesh);
      geometriesToDispose.push(g);
      materialsToDispose.push(m);
    };

    addSheet(2.0, 1.4, -3.75, -0.55, 0.1, 0.26, 0xdbeaf6);
    addSheet(1.75, 1.3, -2.85, -0.53, -0.25, -0.16, 0x0b4f7c);
    addSheet(0.52, 0.22, -3.0, -0.515, -0.82, -0.16, 0xf3e2a9);

    addSheet(2.2, 1.5, 2.95, -0.55, -0.18, 0.14, 0xe8f3fb);
    addSheet(2.3, 1.5, 3.75, -0.53, 0.12, -0.12, 0xf6faff);

    const silverTex = createSilverCardTexture();
    texturesToDispose.push(silverTex);
    const silverGeo = new THREE.BoxGeometry(1.18, 0.024, 0.74);
    const silverMat = new THREE.MeshStandardMaterial({
      map: silverTex,
      roughness: 0.3,
      metalness: 0.35,
    });
    const silverCard = new THREE.Mesh(silverGeo, silverMat);
    silverCard.position.set(-3.52, -0.49, 0.45);
    silverCard.rotation.set(0.03, -0.32, -0.02);
    silverCard.castShadow = true;
    silverCard.receiveShadow = true;
    deskGroup.add(silverCard);
    geometriesToDispose.push(silverGeo);
    materialsToDispose.push(silverMat);

    const polaroidTex = createPolaroidTexture();
    texturesToDispose.push(polaroidTex);
    const polaroidGeo = new THREE.BoxGeometry(1.06, 0.024, 1.18);
    const polaroidMat = new THREE.MeshStandardMaterial({
      map: polaroidTex,
      roughness: 0.55,
    });
    const polaroid = new THREE.Mesh(polaroidGeo, polaroidMat);
    polaroid.position.set(-2.42, -0.49, 0.68);
    polaroid.rotation.y = -0.24;
    polaroid.castShadow = true;
    polaroid.receiveShadow = true;
    deskGroup.add(polaroid);
    geometriesToDispose.push(polaroidGeo);
    materialsToDispose.push(polaroidMat);

    const bookPagesGeo = new THREE.BoxGeometry(1.22, 0.11, 1.66);
    const bookPagesMat = new THREE.MeshStandardMaterial({
      color: 0xe3eff9,
      roughness: 0.9,
    });
    const bookPages = new THREE.Mesh(bookPagesGeo, bookPagesMat);
    bookPages.position.set(2.62, -0.49, 0.48);
    bookPages.rotation.y = -0.26;
    bookPages.castShadow = true;
    bookPages.receiveShadow = true;
    deskGroup.add(bookPages);

    const bookCoverGeo = new THREE.BoxGeometry(1.26, 0.035, 1.7);
    const bookCoverMat = new THREE.MeshStandardMaterial({
      color: 0x0d2238,
      roughness: 0.68,
      metalness: 0.08,
    });
    const bookCover = new THREE.Mesh(bookCoverGeo, bookCoverMat);
    bookCover.position.set(2.63, -0.43, 0.48);
    bookCover.rotation.y = -0.26;
    bookCover.castShadow = true;
    bookCover.receiveShadow = true;
    deskGroup.add(bookCover);
    geometriesToDispose.push(bookPagesGeo, bookCoverGeo);
    materialsToDispose.push(bookPagesMat, bookCoverMat);

    const heroEnvelopeGroup = new THREE.Group();
    heroEnvelopeGroup.position.set(0, -0.35, 0.8);
    heroEnvelopeGroup.rotation.x = -0.22;
    deskGroup.add(heroEnvelopeGroup);

    const envW = 2.78;
    const envH = 0.98;

    const liningTex = createEnvelopeLiningTexture();
    texturesToDispose.push(liningTex);
    const envBackGeo = new THREE.PlaneGeometry(envW, envH);
    const envBackMat = new THREE.MeshStandardMaterial({
      map: liningTex,
      roughness: 0.88,
      side: THREE.DoubleSide,
    });
    const envBackMesh = new THREE.Mesh(envBackGeo, envBackMat);
    envBackMesh.position.set(0, 0, -0.05);
    envBackMesh.castShadow = true;
    envBackMesh.receiveShadow = true;
    heroEnvelopeGroup.add(envBackMesh);

    // Front pocket is offset slightly forward (+z) so the letter slides cleanly out of the middle.
    const pocketTex = createEnvelopeFrontPocketTexture();
    texturesToDispose.push(pocketTex);
    const envPocketGeo = new THREE.PlaneGeometry(envW, envH);
    const envPocketMat = new THREE.MeshStandardMaterial({
      map: pocketTex,
      transparent: true,
      roughness: 0.84,
      side: THREE.DoubleSide,
    });
    const envPocketMesh = new THREE.Mesh(envPocketGeo, envPocketMat);
    envPocketMesh.position.set(0, 0, 0.055);
    envPocketMesh.castShadow = true;
    envPocketMesh.receiveShadow = true;
    heroEnvelopeGroup.add(envPocketMesh);

    const waxGeo = new THREE.CylinderGeometry(0.11, 0.125, 0.032, 32);
    const waxMat = new THREE.MeshStandardMaterial({
      color: 0xdfc474,
      roughness: 0.38,
      metalness: 0.18,
    });
    const waxSeal = new THREE.Mesh(waxGeo, waxMat);
    waxSeal.rotation.x = Math.PI / 2;
    waxSeal.position.set(0, 0.04, 0.072);
    waxSeal.castShadow = true;
    heroEnvelopeGroup.add(waxSeal);

    const flapPivot = new THREE.Group();
    flapPivot.position.set(0, envH / 2, 0.01);
    heroEnvelopeGroup.add(flapPivot);

    const flapGeo = createEnvelopeTopFlapGeometry(envW, 0.52);
    const flapMat = new THREE.MeshStandardMaterial({
      color: 0xf4f9fe,
      emissive: 0xffffff,
      emissiveIntensity: 0.14,
      roughness: 0.85,
      side: THREE.DoubleSide,
    });
    const flapMesh = new THREE.Mesh(flapGeo, flapMat);
    flapMesh.castShadow = true;
    flapPivot.add(flapMesh);

    geometriesToDispose.push(envBackGeo, envPocketGeo, waxGeo, flapGeo);
    materialsToDispose.push(envBackMat, envPocketMat, waxMat, flapMat);

    const letterRig = new THREE.Group();
    scene.add(letterRig);

    const topCanvas = document.createElement("canvas");
    const bottomCanvas = document.createElement("canvas");
    paintLetterTextures(
      topCanvas,
      bottomCanvas,
      getSiteContent(localeRef.current).popupLetter
    );

    const topLetterTex = new THREE.CanvasTexture(topCanvas);
    topLetterTex.colorSpace = THREE.SRGBColorSpace;
    topLetterTex.anisotropy = renderer.capabilities.getMaxAnisotropy();

    const botLetterTex = new THREE.CanvasTexture(bottomCanvas);
    botLetterTex.colorSpace = THREE.SRGBColorSpace;
    botLetterTex.anisotropy = renderer.capabilities.getMaxAnisotropy();

    texturesToDispose.push(topLetterTex, botLetterTex);

    const repaintLetter = () => {
      paintLetterTextures(
        topCanvas,
        bottomCanvas,
        getSiteContent(localeRef.current).popupLetter
      );
      topLetterTex.needsUpdate = true;
      botLetterTex.needsUpdate = true;
    };
    repaintLetterRef.current = repaintLetter;

    // Repaint once custom webfonts finish loading to avoid fallback system metrics.
    if ("fonts" in document) {
      document.fonts.ready.then(repaintLetter);
    }

    const sheetW = 2.68;
    const topH = 0.88;
    const botH = 1.06;

    const botSheetGeo = new THREE.PlaneGeometry(sheetW, botH);
    const botSheetMat = new THREE.MeshStandardMaterial({
      map: botLetterTex,
      color: 0xf4f7fa,
      roughness: 0.9,
      metalness: 0,
      toneMapped: false,
      side: THREE.DoubleSide,
    });
    const botSheetMesh = new THREE.Mesh(botSheetGeo, botSheetMat);
    botSheetMesh.position.set(0, -botH / 2, 0);
    botSheetMesh.castShadow = true;
    botSheetMesh.receiveShadow = true;
    letterRig.add(botSheetMesh);

    const topFoldPivot = new THREE.Group();
    topFoldPivot.position.set(0, 0, 0);
    letterRig.add(topFoldPivot);

    const topSheetGeo = new THREE.PlaneGeometry(sheetW, topH);
    const topSheetMat = new THREE.MeshStandardMaterial({
      map: topLetterTex,
      color: 0xf4f7fa,
      roughness: 0.9,
      metalness: 0,
      toneMapped: false,
      side: THREE.DoubleSide,
    });
    const topSheetMesh = new THREE.Mesh(topSheetGeo, topSheetMat);
    topSheetMesh.position.set(0, topH / 2, 0);
    topSheetMesh.castShadow = true;
    topSheetMesh.receiveShadow = true;
    topFoldPivot.add(topSheetMesh);

    geometriesToDispose.push(botSheetGeo, topSheetGeo);
    materialsToDispose.push(botSheetMat, topSheetMat);

    const planeGeo = createOrigamiAirplaneGeometry();
    const planeMat = new THREE.MeshStandardMaterial({
      color: 0xfafdff,
      roughness: 0.76,
      metalness: 0.02,
      side: THREE.DoubleSide,
    });
    geometriesToDispose.push(planeGeo);
    materialsToDispose.push(planeMat);

    const planeConfigs = [
      {
        mesh: new THREE.Mesh(planeGeo, planeMat),
        startPos: new THREE.Vector3(4.2, 1.5, -1.2),
        endPos: new THREE.Vector3(2.45, -0.26, -0.05),
        startRot: new THREE.Euler(0.18, -0.55, -0.28),
        endRot: new THREE.Euler(0.05, -0.22, -0.06),
        delay: 0.1,
      },
      {
        mesh: new THREE.Mesh(planeGeo, planeMat),
        startPos: new THREE.Vector3(-4.2, 0.85, 2.0),
        endPos: new THREE.Vector3(-2.28, -0.34, 0.82),
        startRot: new THREE.Euler(-0.15, 0.35, 0.25),
        endRot: new THREE.Euler(0.04, -0.26, 0.05),
        delay: 0.18,
      },
      {
        mesh: new THREE.Mesh(planeGeo, planeMat),
        startPos: new THREE.Vector3(-3.8, 1.25, -1.4),
        endPos: new THREE.Vector3(-2.72, -0.36, -0.45),
        startRot: new THREE.Euler(0.12, 0.2, 0.22),
        endRot: new THREE.Euler(0.02, -0.08, 0.04),
        delay: 0.05,
      },
    ];

    for (const cfg of planeConfigs) {
      cfg.mesh.castShadow = true;
      cfg.mesh.receiveShadow = true;
      cfg.mesh.scale.setScalar(0.92);
      deskGroup.add(cfg.mesh);
    }

    let pointerX = 0;
    let pointerY = 0;
    const onPointerMove = (e: PointerEvent) => {
      const rect = container.getBoundingClientRect();
      if (rect.height <= 20) return;
      pointerX = ((e.clientX - rect.left) / rect.width - 0.5) * 2;
      pointerY = ((e.clientY - rect.top) / rect.height - 0.5) * 2;
    };
    window.addEventListener("pointermove", onPointerMove, { passive: true });

    const resize = () => {
      const w = container.clientWidth || 960;
      const h = Math.max(container.clientHeight, 260);
      camera.aspect = w / h;
      camera.updateProjectionMatrix();
      renderer.setSize(w, h, false);
    };
    resize();
    const ro = new ResizeObserver(resize);
    ro.observe(container);

    let progress = openTargetRef.current;
    let rafId = 0;
    const clock = new THREE.Clock();

    const animate = () => {
      rafId = requestAnimationFrame(animate);
      const elapsed = clock.getElapsedTime();
      const target = openTargetRef.current;
      progress += (target - progress) * 0.075;

      deskGroup.position.y = (1 - progress) * -0.42;

      const flapT = THREE.MathUtils.clamp(progress / 0.48, 0, 1);
      const flapEase = 1 - Math.pow(1 - flapT, 3);
      flapPivot.rotation.x = THREE.MathUtils.lerp(0.06, -3.02, flapEase);

      const emergeT = THREE.MathUtils.clamp((progress - 0.2) / 0.8, 0, 1);
      const emergeEase = 1 - Math.pow(1 - emergeT, 3);
      const gentleFloat = Math.sin(elapsed * 1.8) * 0.018 * emergeEase;

      letterRig.position.set(
        pointerX * 0.045 * emergeEase,
        THREE.MathUtils.lerp(-0.46, 0.62, emergeEase) + gentleFloat,
        THREE.MathUtils.lerp(0.78, 0.74, emergeEase)
      );
      letterRig.scale.setScalar(THREE.MathUtils.lerp(0.58, 0.91, emergeEase));

      letterRig.rotation.set(
        THREE.MathUtils.lerp(-0.32, -0.24, emergeEase) - pointerY * 0.03 * emergeEase,
        pointerX * 0.06 * emergeEase,
        0
      );

      const unfoldT = THREE.MathUtils.clamp((progress - 0.34) / 0.66, 0, 1);
      const unfoldEase = 1 - Math.pow(1 - unfoldT, 3);
      topFoldPivot.rotation.x = THREE.MathUtils.lerp(-2.25, 0.0, unfoldEase);

      for (const cfg of planeConfigs) {
        const localT = THREE.MathUtils.clamp(
          (progress - cfg.delay) / (1 - cfg.delay),
          0,
          1
        );
        const eased = 1 - Math.pow(1 - localT, 3);
        cfg.mesh.position.lerpVectors(cfg.startPos, cfg.endPos, eased);
        cfg.mesh.position.y += Math.sin(eased * Math.PI) * 0.32;

        cfg.mesh.rotation.x = THREE.MathUtils.lerp(
          cfg.startRot.x,
          cfg.endRot.x,
          eased
        );
        cfg.mesh.rotation.y = THREE.MathUtils.lerp(
          cfg.startRot.y,
          cfg.endRot.y,
          eased
        );
        cfg.mesh.rotation.z = THREE.MathUtils.lerp(
          cfg.startRot.z,
          cfg.endRot.z,
          eased
        );
      }

      camera.position.x += (pointerX * 0.14 - camera.position.x) * 0.06;
      camera.position.y += (1.98 - pointerY * 0.06 - camera.position.y) * 0.06;
      camera.lookAt(0, 0.28, 0.15);

      renderer.render(scene, camera);
    };
    animate();

    return () => {
      cancelAnimationFrame(rafId);
      ro.disconnect();
      window.removeEventListener("pointermove", onPointerMove);
      for (const t of texturesToDispose) t.dispose();
      for (const g of geometriesToDispose) g.dispose();
      for (const m of materialsToDispose) m.dispose();
      renderer.dispose();
      renderer.domElement.remove();
    };
  }, []);

  return (
    <div
      ref={containerRef}
      className="relative w-full h-[360px] sm:h-[430px] overflow-hidden select-none"
      aria-label={getSiteContent(locale).popupLetter.title}
    />
  );
}

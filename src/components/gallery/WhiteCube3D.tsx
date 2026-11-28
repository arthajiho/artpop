'use client';

import React, { useEffect, useRef } from 'react';
import * as THREE from 'three';
import { Artist, Artwork, CharacterCustom } from '@/types';
import { useUser } from '@/context/UserContext';
import { CHAR_SKIN_PRESETS, DEFAULT_CHAR_CUSTOM } from '@/components/auth/CharacterCustomizerCard';

interface WhiteCube3DProps {
  artist: Artist;
  onSelectArtwork: (artwork: Artwork) => void;
  selectedArtwork: Artwork | null;
  sponsorships: any[];
  onSelectSponsorProp: (prop: any) => void;
  onOpenGuestbook?: () => void;
  onExitGallery?: () => void;
  onOpenStatement?: () => void;
  chatMessage?: { id: number; text: string } | null;
}

export const WhiteCube3D: React.FC<WhiteCube3DProps> = ({
  artist,
  onSelectArtwork,
  sponsorships,
  onSelectSponsorProp,
  onOpenGuestbook,
  onExitGallery,
  onOpenStatement,
  chatMessage,
}) => {
  const mountRef = useRef<HTMLDivElement>(null);
  const { user, playSfx } = useUser();

  const GW = 6.0, GD = 6.0, GH = 3.2;

  const clickableObjectsRef = useRef<{ mesh: THREE.Mesh; type: 'artwork' | 'prop' | 'guestbook' | 'door' | 'poster'; data: any }[]>([]);
  const isMouseDownRef = useRef(false);
  const prevMousePosRef = useRef({ x: 0, y: 0 });
  const cameraOrbitRef = useRef(
    artist.isPlaza ? { yaw: 0.62, pitch: 0.48, distance: 4.2 } : { yaw: 0, pitch: 0.28, distance: 3.0 }
  );
  const charPosRef = useRef(
    artist.isPlaza ? { x: 0, z: 0.35, angle: Math.PI } : { x: 0, z: 1.5, angle: Math.PI }
  );
  const keysPressedRef = useRef<{ [key: string]: boolean }>({});
  const showSpeechBubbleRef = useRef<((text: string) => void) | null>(null);

  useEffect(() => {
    if (chatMessage?.text) {
      showSpeechBubbleRef.current?.(chatMessage.text);
    }
  }, [chatMessage]);

  useEffect(() => {
    const container = mountRef.current;
    if (!container) return;

    const isUserRoom = Boolean(artist.isUserRoom);
    const isCafe = Boolean(artist.isCafe);
    const isPlaza = Boolean(artist.isPlaza);

    // 1. Scene
    const scene = new THREE.Scene();
    scene.background = new THREE.Color(
      isPlaza ? 0xdbeafe : isCafe ? 0xf5ead8 : isUserRoom ? 0xfdf3e1 : 0xe8e5de
    );

    // 2. Camera
    const aspect = container.clientWidth / container.clientHeight;
    const camera = new THREE.PerspectiveCamera(54, aspect, 0.1, isPlaza ? 90 : 30);

    // 3. Renderer
    const renderer = new THREE.WebGLRenderer({ antialias: true });
    renderer.setSize(container.clientWidth, container.clientHeight);
    renderer.setPixelRatio(Math.min(window.devicePixelRatio, 2));
    renderer.shadowMap.enabled = true;
    container.innerHTML = '';
    container.appendChild(renderer.domElement);

    // 4. Lighting
    const ambientLight = new THREE.AmbientLight(
      isPlaza ? 0xfffbeb : isCafe ? 0xfff1dc : isUserRoom ? 0xfff6e5 : 0xfaf8f5,
      isPlaza ? 0.92 : isCafe ? 0.86 : isUserRoom ? 0.92 : 0.68
    );
    scene.add(ambientLight);

    const ceilingLight = new THREE.HemisphereLight(
      isPlaza ? 0xe0f2fe : isCafe ? 0xfff7e6 : 0xf7f5f0,
      isPlaza ? 0x9ca3af : isCafe ? 0xc2956e : isUserRoom ? 0xd9b99b : 0xcfcdd2,
      isPlaza ? 0.55 : isCafe ? 0.45 : isUserRoom ? 0.45 : 0.32
    );
    ceilingLight.position.set(0, isPlaza ? 12 : GH, 0);
    scene.add(ceilingLight);

    if (isPlaza) {
      const sunDirLight = new THREE.DirectionalLight(0xfff7ed, 0.95);
      sunDirLight.position.set(-8, 16, 10);
      sunDirLight.castShadow = true;
      scene.add(sunDirLight);
    } else if (isCafe) {
      [
        [-0.85, GH - 0.55, -2.0],
        [-1.85, GH - 0.55, 0.95],
        [1.85, GH - 0.55, 0.85],
      ].forEach(([lx, ly, lz]) => {
        const cafeLight = new THREE.PointLight(0xffd28a, 0.72, 6.8);
        cafeLight.position.set(lx, ly, lz);
        scene.add(cafeLight);
      });
    } else if (!isUserRoom) {
      const spotNorth = new THREE.SpotLight(0xfff8ee, 0.85, 7.5, Math.PI / 4, 0.4);
      spotNorth.position.set(0, GH - 0.15, 0.6);
      spotNorth.target.position.set(0, 1.7, -GD / 2);
      scene.add(spotNorth); scene.add(spotNorth.target);

      const spotEast = new THREE.SpotLight(0xfff8ee, 0.75, 7.5, Math.PI / 4, 0.4);
      spotEast.position.set(0.6, GH - 0.15, 0);
      spotEast.target.position.set(GW / 2, 1.7, 0);
      scene.add(spotEast); scene.add(spotEast.target);

      const spotWest = new THREE.SpotLight(0xfff8ee, 0.75, 7.5, Math.PI / 4, 0.4);
      spotWest.position.set(-0.6, GH - 0.15, 0);
      spotWest.target.position.set(-GW / 2, 1.7, 0);
      scene.add(spotWest); scene.add(spotWest.target);
    } else {
      const warmLampLight = new THREE.PointLight(0xffe0a3, 0.9, 8.5);
      warmLampLight.position.set(0, GH - 0.35, 0);
      scene.add(warmLampLight);
    }

    // 5. ARCHITECTURE (Gallery White Cube OR Outdoor City Plaza OR Village Cafe OR Cozy User Bedroom/Study Cube)
    const floorCanvas = document.createElement('canvas');
    floorCanvas.width = 512; floorCanvas.height = 512;
    const fCtx = floorCanvas.getContext('2d')!;
    if (isPlaza) {
      fCtx.fillStyle = '#d6d3cd';
      fCtx.fillRect(0, 0, 512, 512);
      for (let py = 0; py < 512; py += 64) {
        const row = py / 64;
        for (let px = 0; px < 512; px += 64) {
          const offset = (row % 2) * 32;
          const xPos = (px + offset) % 512;
          fCtx.fillStyle = (row + px / 64) % 2 === 0 ? '#dcd9d2' : '#cecac2';
          fCtx.fillRect(xPos + 2, py + 2, 60, 60);
          fCtx.strokeStyle = '#b5b0a6';
          fCtx.lineWidth = 2;
          fCtx.strokeRect(xPos + 2, py + 2, 60, 60);
        }
      }
    } else if (isCafe) {
      fCtx.fillStyle = '#b57c4a';
      fCtx.fillRect(0, 0, 512, 512);
      for (let py = 0; py < 512; py += 64) {
        const row = py / 64;
        for (let px = 0; px < 512; px += 128) {
          const offsetX = row % 2 === 0 ? 0 : 64;
          const xPos = (px + offsetX) % 512;
          fCtx.fillStyle = (row + px / 128) % 2 === 0 ? '#b57c4a' : '#a36c3d';
          fCtx.fillRect(xPos, py, 126, 62);
          fCtx.strokeStyle = '#784b25';
          fCtx.lineWidth = 2;
          fCtx.strokeRect(xPos, py, 126, 62);
        }
      }
    } else if (isUserRoom) {
      fCtx.fillStyle = '#d4a373';
      fCtx.fillRect(0, 0, 512, 512);
      for (let py = 0; py < 512; py += 64) {
        fCtx.fillStyle = (py / 64) % 2 === 0 ? '#d9ab7e' : '#cc9966';
        fCtx.fillRect(0, py, 512, 62);
        fCtx.strokeStyle = '#a87644';
        fCtx.lineWidth = 2;
        fCtx.beginPath();
        fCtx.moveTo(0, py + 63);
        fCtx.lineTo(512, py + 63);
        fCtx.stroke();
        const jointX = ((py * 3) % 256) + 96;
        fCtx.beginPath();
        fCtx.moveTo(jointX, py);
        fCtx.lineTo(jointX, py + 64);
        fCtx.stroke();
      }
    } else {
      fCtx.fillStyle = '#e5e7eb';
      fCtx.fillRect(0, 0, 512, 512);
    }

    const floorTexture = new THREE.CanvasTexture(floorCanvas);
    floorTexture.colorSpace = THREE.SRGBColorSpace;
    floorTexture.wrapS = THREE.RepeatWrapping;
    floorTexture.wrapT = THREE.RepeatWrapping;
    floorTexture.repeat.set(isPlaza ? 6 : isCafe ? 4 : isUserRoom ? 3 : 4, isPlaza ? 6 : isCafe ? 4 : isUserRoom ? 3 : 4);

    const floorMat = new THREE.MeshStandardMaterial({
      map: floorTexture,
      roughness: isPlaza ? 0.75 : isCafe ? 0.48 : 0.58,
      metalness: 0.04,
    });
    const floor = new THREE.Mesh(new THREE.PlaneGeometry(GW, GD), floorMat);
    floor.rotation.x = -Math.PI / 2;
    floor.receiveShadow = true;
    scene.add(floor);

    if (!isPlaza) {
      const edgeLineMat = new THREE.MeshBasicMaterial({ color: isCafe ? 0x5c3718 : isUserRoom ? 0xb08968 : 0xa1a1aa });
      const edgeT = 0.0035;
      const addBoundaryLine = (w: number, h: number, d: number, x: number, y: number, z: number) => {
        const lineMesh = new THREE.Mesh(new THREE.BoxGeometry(w, h, d), edgeLineMat);
        lineMesh.position.set(x, y, z);
        scene.add(lineMesh);
      };
      addBoundaryLine(GW, edgeT, edgeT, 0, edgeT / 2, -GD / 2 + edgeT / 2);
      addBoundaryLine(GW, edgeT, edgeT, 0, edgeT / 2, GD / 2 - edgeT / 2);
      addBoundaryLine(edgeT, edgeT, GD, GW / 2 - edgeT / 2, edgeT / 2, 0);
      addBoundaryLine(edgeT, edgeT, GD, -GW / 2 + edgeT / 2, edgeT / 2, 0);
      addBoundaryLine(GW, edgeT, edgeT, 0, GH - edgeT / 2, -GD / 2 + edgeT / 2);
      addBoundaryLine(GW, edgeT, edgeT, 0, GH - edgeT / 2, GD / 2 - edgeT / 2);
      addBoundaryLine(edgeT, edgeT, GD, GW / 2 - edgeT / 2, GH - edgeT / 2, 0);
      addBoundaryLine(edgeT, edgeT, GD, -GW / 2 + edgeT / 2, GH - edgeT / 2, 0);
      addBoundaryLine(edgeT, GH, edgeT, -GW / 2 + edgeT / 2, GH / 2, -GD / 2 + edgeT / 2);
      addBoundaryLine(edgeT, GH, edgeT, GW / 2 - edgeT / 2, GH / 2, -GD / 2 + edgeT / 2);
      addBoundaryLine(edgeT, GH, edgeT, -GW / 2 + edgeT / 2, GH / 2, GD / 2 - edgeT / 2);
      addBoundaryLine(edgeT, GH, edgeT, GW / 2 - edgeT / 2, GH / 2, GD / 2 - edgeT / 2);

      const wallMat = new THREE.MeshStandardMaterial({
        color: isCafe ? 0xf5ede0 : isUserRoom ? 0xfaf0dc : 0xf0ede6,
        roughness: 0.88,
      });
      const wallN = new THREE.Mesh(new THREE.PlaneGeometry(GW, GH), wallMat);
      wallN.position.set(0, GH / 2, -GD / 2);
      scene.add(wallN);

      const wallS = new THREE.Mesh(new THREE.PlaneGeometry(GW, GH), wallMat);
      wallS.rotation.y = Math.PI;
      wallS.position.set(0, GH / 2, GD / 2);
      scene.add(wallS);

      const wallE = new THREE.Mesh(new THREE.PlaneGeometry(GD, GH), wallMat);
      wallE.rotation.y = -Math.PI / 2;
      wallE.position.set(GW / 2, GH / 2, 0);
      scene.add(wallE);

      const wallW = new THREE.Mesh(new THREE.PlaneGeometry(GD, GH), wallMat);
      wallW.rotation.y = Math.PI / 2;
      wallW.position.set(-GW / 2, GH / 2, 0);
      scene.add(wallW);

      const ceilMat = new THREE.MeshStandardMaterial({
        color: isCafe ? 0xfbf7f0 : isUserRoom ? 0xfffcf5 : 0xf3f0ea,
        roughness: 0.92,
      });
      const ceiling = new THREE.Mesh(new THREE.PlaneGeometry(GW, GD), ceilMat);
      ceiling.rotation.x = Math.PI / 2;
      ceiling.position.y = GH;
      scene.add(ceiling);
    }

    if (isPlaza) {
      // === CRISP-OUTLINED 4-WAY CITY INTERSECTION, ZEBRA CROSSWALKS, GRID SIDEWALKS & URBAN SKYLINE ===
      floor.visible = false;

      const darkEdgeMat = new THREE.LineBasicMaterial({ color: 0x1e293b });
      const addOutlinedBox = (
        parent: THREE.Object3D,
        w: number,
        h: number,
        d: number,
        x: number,
        y: number,
        z: number,
        mat: THREE.Material,
        edgeMat: THREE.LineBasicMaterial = darkEdgeMat
      ) => {
        const m = new THREE.Mesh(new THREE.BoxGeometry(w, h, d), mat);
        m.position.set(x, y, z);
        m.castShadow = true;
        m.receiveShadow = true;
        parent.add(m);
        const edges = new THREE.LineSegments(
          new THREE.EdgesGeometry(new THREE.BoxGeometry(w + 0.005, h + 0.005, d + 0.005)),
          edgeMat
        );
        edges.position.set(x, y, z);
        parent.add(edges);
        return m;
      };

      // 1. 1024x1024 High-Resolution 4-Way Asphalt Road Intersection & Zebra Crosswalks Canvas
      const roadCv = document.createElement('canvas');
      roadCv.width = 1024;
      roadCv.height = 1024;
      const rCtx = roadCv.getContext('2d')!;
      rCtx.fillStyle = '#475569';
      rCtx.fillRect(0, 0, 1024, 1024);

      rCtx.strokeStyle = '#1e293b';
      rCtx.lineWidth = 6;
      const rA = 416, rB = 608;
      [
        [0, rA, rA, rA], [rB, rA, 1024, rA],
        [0, rB, rA, rB], [rB, rB, 1024, rB],
        [rA, 0, rA, rA], [rA, rB, rA, 1024],
        [rB, 0, rB, rA], [rB, rB, rB, 1024],
      ].forEach(([x1, y1, x2, y2]) => {
        rCtx.beginPath(); rCtx.moveTo(x1, y1); rCtx.lineTo(x2, y2); rCtx.stroke();
      });

      rCtx.strokeStyle = '#f8fafc';
      rCtx.lineWidth = 7;
      rCtx.setLineDash([28, 22]);
      [
        [0, 512, 318, 512], [706, 512, 1024, 512],
        [512, 0, 512, 318], [512, 706, 512, 1024],
      ].forEach(([x1, y1, x2, y2]) => {
        rCtx.beginPath(); rCtx.moveTo(x1, y1); rCtx.lineTo(x2, y2); rCtx.stroke();
      });
      rCtx.setLineDash([]);

      rCtx.fillStyle = '#f8fafc';
      rCtx.fillRect(324, rA + 10, 10, rB - rA - 20);
      rCtx.fillRect(690, rA + 10, 10, rB - rA - 20);
      rCtx.fillRect(rA + 10, 324, rB - rA - 20, 10);
      rCtx.fillRect(rA + 10, 690, rB - rA - 20, 10);

      for (let s = 0; s < 6; s++) {
        const offset = rA + 16 + s * 28;
        [346, 618].forEach((cx) => {
          rCtx.fillStyle = '#f8fafc';
          rCtx.fillRect(cx, offset, 58, 18);
          rCtx.strokeStyle = '#1e293b';
          rCtx.lineWidth = 2.5;
          rCtx.strokeRect(cx, offset, 58, 18);
        });
        [346, 618].forEach((cy) => {
          rCtx.fillStyle = '#f8fafc';
          rCtx.fillRect(offset, cy, 18, 58);
          rCtx.strokeStyle = '#1e293b';
          rCtx.lineWidth = 2.5;
          rCtx.strokeRect(offset, cy, 18, 58);
        });
      }

      rCtx.save();
      rCtx.translate(512, 512);
      rCtx.rotate(-Math.PI / 5.5);
      rCtx.font = '900 34px sans-serif';
      rCtx.textAlign = 'center';
      rCtx.textBaseline = 'middle';
      rCtx.lineWidth = 7;
      rCtx.strokeStyle = '#1e293b';
      rCtx.strokeText('ART VILLAGE CITY', 0, 0);
      rCtx.fillStyle = '#fef3c7';
      rCtx.fillText('ART VILLAGE CITY', 0, 0);
      rCtx.restore();

      const roadTex = new THREE.CanvasTexture(roadCv);
      roadTex.colorSpace = THREE.SRGBColorSpace;
      const intersectionPlane = new THREE.Mesh(
        new THREE.PlaneGeometry(18, 18),
        new THREE.MeshStandardMaterial({ map: roadTex, roughness: 0.85 })
      );
      intersectionPlane.rotation.x = -Math.PI / 2;
      intersectionPlane.position.y = 0.002;
      intersectionPlane.receiveShadow = true;
      scene.add(intersectionPlane);

      // 2. Grid-Lined Raised Sidewalk Texture & 4 Double-Curbed Corner Sidewalk Blocks
      const swCv = document.createElement('canvas');
      swCv.width = 512;
      swCv.height = 512;
      const swCtx = swCv.getContext('2d')!;
      swCtx.fillStyle = '#f3f1ec';
      swCtx.fillRect(0, 0, 512, 512);
      swCtx.strokeStyle = '#cbd5e1';
      swCtx.lineWidth = 3;
      for (let g = 0; g <= 512; g += 64) {
        swCtx.beginPath(); swCtx.moveTo(g, 0); swCtx.lineTo(g, 512); swCtx.stroke();
        swCtx.beginPath(); swCtx.moveTo(0, g); swCtx.lineTo(512, g); swCtx.stroke();
      }
      const swTex = new THREE.CanvasTexture(swCv);
      swTex.wrapS = THREE.RepeatWrapping;
      swTex.wrapT = THREE.RepeatWrapping;
      swTex.repeat.set(4, 4);
      swTex.colorSpace = THREE.SRGBColorSpace;

      const sidewalkTopMat = new THREE.MeshStandardMaterial({ map: swTex, roughness: 0.72 });
      const curbStoneMat = new THREE.MeshStandardMaterial({ color: 0xd6d3cd, roughness: 0.65 });
      const wallIvoryMat = new THREE.MeshStandardMaterial({ color: 0xfaf8f5, roughness: 0.68 });
      const wallStoneMat = new THREE.MeshStandardMaterial({ color: 0xe2e8f0, roughness: 0.68 });
      const wallSandMat = new THREE.MeshStandardMaterial({ color: 0xf3efe6, roughness: 0.70 });
      const corniceSlateMat = new THREE.MeshStandardMaterial({ color: 0xcbd5e1, roughness: 0.58 });
      const darkFrameMat = new THREE.MeshStandardMaterial({ color: 0x1e293b, roughness: 0.45 });
      const winLitMat = new THREE.MeshStandardMaterial({
        color: 0xfef9c3,
        emissive: 0xfde047,
        emissiveIntensity: 0.35,
        roughness: 0.2,
      });
      const winSkyMat = new THREE.MeshStandardMaterial({
        color: 0xe0f2fe,
        emissive: 0xbae6fd,
        emissiveIntensity: 0.18,
        roughness: 0.18,
      });

      [
        [-5.35, -5.35],
        [5.35, -5.35],
        [-5.35, 5.35],
        [5.35, 5.35],
      ].forEach(([sx, sz]) => {
        addOutlinedBox(scene, 7.36, 0.05, 7.36, sx, 0.025, sz, curbStoneMat);
        addOutlinedBox(scene, 7.20, 0.05, 7.20, sx, 0.065, sz, sidewalkTopMat);
      });

      const createBillboardMesh = (w: number, h: number, title: string, subtitle: string, accentColor: string) => {
        const bCv = document.createElement('canvas');
        bCv.width = 512;
        bCv.height = 384;
        const bCtx = bCv.getContext('2d')!;
        bCtx.fillStyle = '#faf8f5';
        bCtx.fillRect(0, 0, 512, 384);
        bCtx.strokeStyle = '#1e293b';
        bCtx.lineWidth = 14;
        bCtx.strokeRect(10, 10, 492, 364);
        bCtx.strokeStyle = accentColor;
        bCtx.lineWidth = 6;
        bCtx.strokeRect(28, 28, 456, 328);

        const grad = bCtx.createLinearGradient(36, 36, 476, 348);
        grad.addColorStop(0, '#e2e8f0');
        grad.addColorStop(1, '#cbd5e1');
        bCtx.fillStyle = grad;
        bCtx.fillRect(34, 34, 444, 316);

        bCtx.fillStyle = accentColor;
        bCtx.beginPath();
        bCtx.arc(170, 190, 82, 0, Math.PI * 2);
        bCtx.fill();
        bCtx.strokeStyle = '#1e293b';
        bCtx.lineWidth = 6;
        bCtx.stroke();

        bCtx.fillStyle = '#1e293b';
        bCtx.font = '900 38px sans-serif';
        bCtx.textAlign = 'left';
        bCtx.fillText(title, 272, 172);
        bCtx.fillStyle = '#475569';
        bCtx.font = 'bold 24px sans-serif';
        bCtx.fillText(subtitle, 272, 222);

        const grp = new THREE.Group();
        addOutlinedBox(grp, w + 0.16, h + 0.16, 0.10, 0, 0, 0, wallIvoryMat);
        const screen = new THREE.Mesh(
          new THREE.PlaneGeometry(w, h),
          new THREE.MeshBasicMaterial({ map: new THREE.CanvasTexture(bCv) })
        );
        screen.position.z = 0.056;
        grp.add(screen);
        return grp;
      };

      const buildOutlinedCityBuilding = (
        bx: number,
        bz: number,
        bw: number,
        bh: number,
        bd: number,
        bodyMat: THREE.Material,
        trimMat: THREE.Material,
        hasPilasters = true
      ) => {
        const bGrp = new THREE.Group();
        bGrp.position.set(bx, 0.08, bz);

        addOutlinedBox(bGrp, bw, bh, bd, 0, bh / 2, 0, bodyMat);
        addOutlinedBox(bGrp, bw + 0.20, 0.16, bd + 0.20, 0, bh + 0.08, 0, trimMat);
        addOutlinedBox(bGrp, bw - 0.24, 0.18, bd - 0.24, 0, bh + 0.25, 0, bodyMat);

        if (hasPilasters) {
          const pCount = Math.max(3, Math.floor(bw / 0.65) + 1);
          for (let i = 0; i < pCount; i++) {
            const px = -bw / 2 + 0.12 + (i * (bw - 0.24)) / Math.max(1, pCount - 1);
            addOutlinedBox(bGrp, 0.12, bh - 0.12, 0.08, px, bh / 2, bd / 2 + 0.03, trimMat);
          }
          const sCount = Math.max(3, Math.floor(bd / 0.65) + 1);
          for (let i = 0; i < sCount; i++) {
            const pz = -bd / 2 + 0.12 + (i * (bd - 0.24)) / Math.max(1, sCount - 1);
            const sideX = bx < 0 ? bw / 2 + 0.03 : -bw / 2 - 0.03;
            addOutlinedBox(bGrp, 0.08, bh - 0.12, 0.12, sideX, bh / 2, pz, trimMat);
          }
        }

        const floors = Math.max(2, Math.floor((bh - 0.5) / 1.05));
        const cols = Math.max(2, Math.floor((bw - 0.4) / 0.72));
        for (let f = 0; f < floors; f++) {
          const wy = 0.85 + f * 1.05;
          if (wy > bh - 0.45) continue;
          for (let c = 0; c < cols; c++) {
            const wx = (c - (cols - 1) / 2) * 0.72;
            const wMat = (f + c) % 2 === 0 ? winLitMat : winSkyMat;
            addOutlinedBox(bGrp, 0.42, 0.62, 0.05, wx, wy, bd / 2 + 0.025, wMat);
            const sideX = bx < 0 ? bw / 2 + 0.025 : -bw / 2 - 0.025;
            addOutlinedBox(bGrp, 0.05, 0.62, 0.42, sideX, wy, wx * (bd / bw), wMat);
          }
        }

        scene.add(bGrp);
        return bGrp;
      };

      // === CORNER 1: NORTH-WEST BLOCK ===
      const nwArch = new THREE.Group();
      nwArch.position.set(-2.55, 0.08, -3.25);
      nwArch.rotation.y = Math.PI / 6;
      [-1.05, 1.05].forEach((px) => {
        addOutlinedBox(nwArch, 0.28, 2.15, 0.28, px, 1.075, 0, wallIvoryMat);
        addOutlinedBox(nwArch, 0.36, 0.12, 0.36, px, 0.06, 0, corniceSlateMat);
        addOutlinedBox(nwArch, 0.36, 0.12, 0.36, px, 2.12, 0, corniceSlateMat);
      });
      addOutlinedBox(nwArch, 2.65, 0.48, 0.38, 0, 2.40, 0, wallIvoryMat);
      addOutlinedBox(nwArch, 2.78, 0.10, 0.46, 0, 2.69, 0, corniceSlateMat);

      const archSignCv = document.createElement('canvas');
      archSignCv.width = 512;
      archSignCv.height = 96;
      const asCtx = archSignCv.getContext('2d')!;
      asCtx.fillStyle = '#faf8f5';
      asCtx.fillRect(0, 0, 512, 96);
      asCtx.strokeStyle = '#1e293b';
      asCtx.lineWidth = 8;
      asCtx.strokeRect(4, 4, 504, 88);
      asCtx.fillStyle = '#1e293b';
      asCtx.font = '900 42px sans-serif';
      asCtx.textAlign = 'center';
      asCtx.textBaseline = 'middle';
      asCtx.fillText('ART VILLAGE CITY', 256, 48);
      const archSignMesh = new THREE.Mesh(
        new THREE.PlaneGeometry(2.48, 0.38),
        new THREE.MeshBasicMaterial({ map: new THREE.CanvasTexture(archSignCv) })
      );
      archSignMesh.position.set(0, 2.40, 0.196);
      nwArch.add(archSignMesh);
      scene.add(nwArch);

      buildOutlinedCityBuilding(-4.85, -4.55, 2.8, 4.6, 2.4, wallIvoryMat, corniceSlateMat, true);
      const nwBillboard = createBillboardMesh(1.85, 1.32, 'ART CITY', 'EXHIBITION', '#0284c7');
      nwBillboard.position.set(-4.85, 2.65, -3.28);
      scene.add(nwBillboard);

      const hydrant = new THREE.Group();
      hydrant.position.set(-3.45, 0.08, -2.25);
      const hydMat = new THREE.MeshStandardMaterial({ color: 0xef4444, roughness: 0.4 });
      addOutlinedBox(hydrant, 0.18, 0.34, 0.18, 0, 0.17, 0, hydMat);
      addOutlinedBox(hydrant, 0.24, 0.07, 0.24, 0, 0.36, 0, hydMat);
      addOutlinedBox(hydrant, 0.26, 0.08, 0.10, 0, 0.22, 0, hydMat);
      scene.add(hydrant);

      // === CORNER 2: NORTH-EAST BLOCK ===
      buildOutlinedCityBuilding(2.65, -2.75, 1.75, 3.85, 1.75, wallIvoryMat, corniceSlateMat, true);

      const sculptBldg = buildOutlinedCityBuilding(4.55, -4.45, 2.2, 2.65, 2.2, wallSandMat, corniceSlateMat, false);
      const roofSculpt = new THREE.Group();
      roofSculpt.position.set(0, 3.35, 0);
      roofSculpt.rotation.z = -0.44;
      roofSculpt.rotation.x = 0.22;
      addOutlinedBox(roofSculpt, 0.56, 1.55, 0.56, 0, 0, 0, wallIvoryMat);
      addOutlinedBox(roofSculpt, 0.62, 0.28, 0.62, 0, 0.55, 0, darkFrameMat);
      const penTipMat = new THREE.MeshStandardMaterial({ color: 0xd97706, roughness: 0.35 });
      addOutlinedBox(roofSculpt, 0.38, 0.52, 0.38, 0, 0.95, 0, penTipMat);
      addOutlinedBox(roofSculpt, 0.16, 0.28, 0.16, 0, 1.32, 0, darkFrameMat);
      sculptBldg.add(roofSculpt);

      const vending = new THREE.Group();
      vending.position.set(3.68, 0.08, -2.35);
      addOutlinedBox(vending, 0.48, 0.92, 0.38, 0, 0.46, 0, wallStoneMat);
      addOutlinedBox(vending, 0.34, 0.48, 0.04, 0, 0.56, 0.19, winSkyMat);
      scene.add(vending);
      buildOutlinedCityBuilding(5.35, -2.45, 2.1, 3.2, 1.8, wallStoneMat, corniceSlateMat, true);

      // === CORNER 3: SOUTH-WEST BLOCK ===
      const swBldg = buildOutlinedCityBuilding(-3.55, 3.45, 2.5, 3.6, 2.3, wallSandMat, corniceSlateMat, true);
      addOutlinedBox(swBldg, 1.65, 0.14, 0.48, 0, 1.25, 1.28, corniceSlateMat);
      addOutlinedBox(swBldg, 0.95, 1.05, 0.08, 0, 0.55, 1.16, winLitMat);
      const swBillboard = createBillboardMesh(1.45, 1.15, 'GALLERY', 'OPEN NOW', '#0f766e');
      swBillboard.rotation.y = Math.PI / 2;
      swBillboard.position.set(-2.22, 2.35, 3.45);
      scene.add(swBillboard);

      // === CORNER 4: SOUTH-EAST / FOREGROUND BLOCK ===
      const glassBooth = new THREE.Group();
      glassBooth.position.set(2.35, 0.08, 2.85);
      const boothGlassMat = new THREE.MeshStandardMaterial({
        color: 0xe0f2fe,
        transparent: true,
        opacity: 0.36,
        roughness: 0.12,
      });
      addOutlinedBox(glassBooth, 1.48, 0.14, 1.32, 0, 0.07, 0, wallIvoryMat);
      addOutlinedBox(glassBooth, 1.38, 1.12, 1.22, 0, 0.70, 0, boothGlassMat);
      addOutlinedBox(glassBooth, 1.52, 0.16, 1.36, 0, 1.34, 0, wallIvoryMat);
      addOutlinedBox(glassBooth, 0.72, 0.42, 0.56, 0, 0.35, 0, winLitMat);
      scene.add(glassBooth);

      buildOutlinedCityBuilding(4.85, 3.65, 2.4, 4.4, 2.4, wallIvoryMat, corniceSlateMat, true);
      const seBillboard = createBillboardMesh(1.35, 1.65, 'MODERN', 'ART FAIR', '#b45309');
      seBillboard.rotation.y = -Math.PI / 2;
      seBillboard.position.set(3.56, 2.45, 3.65);
      scene.add(seBillboard);

      // === 5. ROUND NAVY/WHITE CITY LOGO TOTEM SIGNS ===
      const totemCv = document.createElement('canvas');
      totemCv.width = 128;
      totemCv.height = 128;
      const tCtx = totemCv.getContext('2d')!;
      tCtx.fillStyle = '#1e293b';
      tCtx.beginPath(); tCtx.arc(64, 64, 58, 0, Math.PI * 2); tCtx.fill();
      tCtx.strokeStyle = '#faf8f5';
      tCtx.lineWidth = 6;
      tCtx.stroke();
      tCtx.fillStyle = '#faf8f5';
      tCtx.font = '900 44px sans-serif';
      tCtx.textAlign = 'center';
      tCtx.textBaseline = 'middle';
      tCtx.fillText('AV', 64, 66);
      const totemFaceMat = new THREE.MeshBasicMaterial({ map: new THREE.CanvasTexture(totemCv), transparent: true });

      [
        [-3.85, -1.95],
        [1.95, -2.05],
        [-2.05, 2.05],
        [1.95, 3.75],
      ].forEach(([tx, tz]) => {
        const totem = new THREE.Group();
        totem.position.set(tx, 0.08, tz);
        const post = new THREE.Mesh(new THREE.CylinderGeometry(0.035, 0.045, 0.95, 10), darkFrameMat);
        post.position.y = 0.475;
        totem.add(post);
        const disc = new THREE.Mesh(new THREE.CylinderGeometry(0.28, 0.28, 0.06, 20), darkFrameMat);
        disc.rotation.x = Math.PI / 2;
        disc.position.y = 1.05;
        totem.add(disc);
        const faceF = new THREE.Mesh(new THREE.PlaneGeometry(0.50, 0.50), totemFaceMat);
        faceF.position.set(0, 1.05, 0.035);
        totem.add(faceF);
        const faceB = new THREE.Mesh(new THREE.PlaneGeometry(0.50, 0.50), totemFaceMat);
        faceB.rotation.y = Math.PI;
        faceB.position.set(0, 1.05, -0.035);
        totem.add(faceB);
        scene.add(totem);
      });

      // === 6. CURVED CITY STREETLIGHTS WITH TRANSLUCENT LIGHT CONE BEAMS & GROUND POOLS ===
      const lampHeadGlowMat = new THREE.MeshStandardMaterial({
        color: 0xfffbeb,
        emissive: 0xfde047,
        emissiveIntensity: 0.9,
        roughness: 0.2,
      });
      const lightConeMat = new THREE.MeshBasicMaterial({
        color: 0xfffbeb,
        transparent: true,
        opacity: 0.17,
        side: THREE.DoubleSide,
        depthWrite: false,
      });
      const lightPoolMat = new THREE.MeshBasicMaterial({
        color: 0xfef9c3,
        transparent: true,
        opacity: 0.24,
        depthWrite: false,
      });

      (
        [
          [-2.05, -2.05, 1, 1],
          [2.05, -3.55, -1, 0],
          [-2.05, 2.85, 1, 0],
          [3.25, 2.05, 0, -1],
          [-4.25, -2.05, 0, 1],
          [4.45, -2.05, 0, 1],
        ] as [number, number, number, number][]
      ).forEach(([lx, lz, armDx, armDz]) => {
        const lamp = new THREE.Group();
        lamp.position.set(lx, 0.08, lz);
        addOutlinedBox(lamp, 0.16, 0.14, 0.16, 0, 0.07, 0, corniceSlateMat);
        const pole = new THREE.Mesh(new THREE.CylinderGeometry(0.035, 0.045, 2.25, 10), darkFrameMat);
        pole.position.y = 1.18;
        pole.castShadow = true;
        lamp.add(pole);

        const armX = armDx * 0.22;
        const armZ = armDz * 0.22;
        addOutlinedBox(
          lamp,
          armDx !== 0 ? 0.48 : 0.05,
          0.045,
          armDz !== 0 ? 0.48 : 0.05,
          armX,
          2.28,
          armZ,
          darkFrameMat
        );
        const headX = armDx * 0.42;
        const headZ = armDz * 0.42;
        addOutlinedBox(lamp, 0.16, 0.05, 0.12, headX, 2.24, headZ, lampHeadGlowMat);

        const cone = new THREE.Mesh(new THREE.ConeGeometry(0.68, 2.20, 20, 1, true), lightConeMat);
        cone.position.set(headX, 1.12, headZ);
        lamp.add(cone);

        const pool = new THREE.Mesh(new THREE.CircleGeometry(0.68, 24), lightPoolMat);
        pool.rotation.x = -Math.PI / 2;
        pool.position.set(headX, 0.006, headZ);
        lamp.add(pool);

        scene.add(lamp);
      });

      // === 7. TRAFFIC LIGHTS AT CROSSWALK CORNERS ===
      const sigRedMat = new THREE.MeshBasicMaterial({ color: 0xef4444 });
      const sigYelMat = new THREE.MeshBasicMaterial({ color: 0xfacc15 });
      const sigGrnMat = new THREE.MeshBasicMaterial({ color: 0x22c55e });
      (
        [
          [-1.78, -1.78, 0],
          [1.78, -1.78, -Math.PI / 2],
          [-1.78, 1.78, Math.PI / 2],
          [1.78, 1.78, Math.PI],
        ] as [number, number, number][]
      ).forEach(([tx, tz, rotY]) => {
        const tGrp = new THREE.Group();
        tGrp.position.set(tx, 0.08, tz);
        tGrp.rotation.y = rotY;
        const tPole = new THREE.Mesh(new THREE.CylinderGeometry(0.03, 0.038, 1.65, 10), darkFrameMat);
        tPole.position.y = 0.825;
        tGrp.add(tPole);
        addOutlinedBox(tGrp, 0.14, 0.38, 0.12, 0, 1.52, 0, darkFrameMat);
        (
          [
            [1.63, sigRedMat],
            [1.52, sigYelMat],
            [1.41, sigGrnMat],
          ] as [number, THREE.Material][]
        ).forEach(([sy, sMat]) => {
          const lens = new THREE.Mesh(new THREE.SphereGeometry(0.034, 8, 8), sMat);
          lens.position.set(0, sy, 0.066);
          tGrp.add(lens);
        });
        scene.add(tGrp);
      });

      // === 8. BOXY MINI CITY CAR STOPPED AT THE WEST CROSSWALK ===
      const miniCar = new THREE.Group();
      miniCar.position.set(-2.55, 0.01, -0.46);
      const carBodyMat = new THREE.MeshStandardMaterial({ color: 0xdc2626, roughness: 0.35 });
      addOutlinedBox(miniCar, 1.15, 0.36, 0.64, 0, 0.28, 0, carBodyMat);
      addOutlinedBox(miniCar, 0.68, 0.30, 0.58, -0.06, 0.60, 0, wallIvoryMat);
      addOutlinedBox(miniCar, 0.04, 0.24, 0.50, 0.29, 0.59, 0, winSkyMat);
      [
        [-0.36, -0.32],
        [0.36, -0.32],
        [-0.36, 0.32],
        [0.36, 0.32],
      ].forEach(([wx, wz]) => {
        const wheel = new THREE.Mesh(new THREE.CylinderGeometry(0.14, 0.14, 0.08, 14), darkFrameMat);
        wheel.rotation.x = Math.PI / 2;
        wheel.position.set(wx, 0.14, wz);
        miniCar.add(wheel);
      });
      [-0.20, 0.20].forEach((hz) => {
        addOutlinedBox(miniCar, 0.04, 0.09, 0.11, 0.58, 0.30, hz, lampHeadGlowMat);
      });
      scene.add(miniCar);
    } else if (isCafe) {
      // Cozy Roastery & Dessert Cafe Interior
      const walnutMat = new THREE.MeshStandardMaterial({ color: 0x4a2f1d, roughness: 0.68 });
      const oakCafeMat = new THREE.MeshStandardMaterial({ color: 0x7c4f2b, roughness: 0.65 });
      const marbleTopMat = new THREE.MeshStandardMaterial({ color: 0xf5f3ef, roughness: 0.35 });
      const cafeBrassMat = new THREE.MeshStandardMaterial({ color: 0xd4af37, metalness: 0.78, roughness: 0.25 });
      const chromeMat = new THREE.MeshStandardMaterial({ color: 0xe4e4e7, metalness: 0.85, roughness: 0.2 });
      const cupCeramicMat = new THREE.MeshStandardMaterial({ color: 0xfffdf8, roughness: 0.25 });
      const darkEspressoMat = new THREE.MeshStandardMaterial({ color: 0x3b1e0a, roughness: 0.3 });
      const cafeGlassMat = new THREE.MeshStandardMaterial({ color: 0xe0f2fe, transparent: true, opacity: 0.32, roughness: 0.1 });
      const cafeGlowMat = new THREE.MeshStandardMaterial({ color: 0xfef3c7, emissive: 0xfbbf24, emissiveIntensity: 0.65, roughness: 0.3 });

      // Dark Walnut Wainscoting + Brass Molding Rail (inward PlaneGeometry so 360 orbit never clips)
      const wainscotPanels: [number, number, number, number, number][] = [
        [GW, 0, 0.475, -GD / 2 + 0.008, 0],
        [GW, 0, 0.475, GD / 2 - 0.008, Math.PI],
        [GD, GW / 2 - 0.008, 0.475, 0, -Math.PI / 2],
        [GD, -GW / 2 + 0.008, 0.475, 0, Math.PI / 2],
      ];
      wainscotPanels.forEach(([pw, px, py, pz, ry]) => {
        const wainscot = new THREE.Mesh(new THREE.PlaneGeometry(pw, 0.95), walnutMat);
        wainscot.position.set(px, py, pz);
        wainscot.rotation.y = ry;
        scene.add(wainscot);
        const rail = new THREE.Mesh(new THREE.PlaneGeometry(pw, 0.035), cafeBrassMat);
        rail.position.set(px, 0.96, pz);
        rail.rotation.y = ry;
        scene.add(rail);
      });

      // 3 Hanging Warm Brass & Frosted Glass Pendant Lights
      [
        [-0.85, -2.05],
        [-1.95, 0.95],
        [1.95, 0.85],
      ].forEach(([px, pz]) => {
        const cord = new THREE.Mesh(new THREE.CylinderGeometry(0.01, 0.01, 0.56, 8), walnutMat);
        cord.position.set(px, GH - 0.28, pz);
        scene.add(cord);
        const cap = new THREE.Mesh(new THREE.CylinderGeometry(0.05, 0.14, 0.09, 16), cafeBrassMat);
        cap.position.set(px, GH - 0.56, pz);
        scene.add(cap);
        const bulb = new THREE.Mesh(new THREE.SphereGeometry(0.11, 16, 16), cafeGlowMat);
        bulb.position.set(px, GH - 0.64, pz);
        scene.add(bulb);
      });

      // Barista Counter & Espresso Bar (North-West: x = -0.85, z = -2.25)
      const counterGroup = new THREE.Group();
      counterGroup.position.set(-0.85, 0, -2.25);

      const counterBody = new THREE.Mesh(new THREE.BoxGeometry(2.50, 0.88, 0.68), walnutMat);
      counterBody.position.y = 0.44;
      counterBody.castShadow = true;
      counterGroup.add(counterBody);

      for (let i = -11; i <= 11; i++) {
        const slat = new THREE.Mesh(new THREE.BoxGeometry(0.045, 0.84, 0.025), oakCafeMat);
        slat.position.set(i * 0.105, 0.44, 0.348);
        counterGroup.add(slat);
      }

      const counterTop = new THREE.Mesh(new THREE.BoxGeometry(2.58, 0.06, 0.76), marbleTopMat);
      counterTop.position.y = 0.91;
      counterGroup.add(counterTop);

      // 3D Chrome 2-Group Espresso Machine
      const espGroup = new THREE.Group();
      espGroup.position.set(-0.72, 0.94, 0.02);
      const espBase = new THREE.Mesh(new THREE.BoxGeometry(0.62, 0.06, 0.38), chromeMat);
      espBase.position.y = 0.03;
      espGroup.add(espBase);
      const espBack = new THREE.Mesh(new THREE.BoxGeometry(0.62, 0.36, 0.24), chromeMat);
      espBack.position.set(0, 0.24, -0.07);
      espGroup.add(espBack);
      const espHead = new THREE.Mesh(new THREE.BoxGeometry(0.62, 0.12, 0.38), cafeBrassMat);
      espHead.position.set(0, 0.37, 0);
      espGroup.add(espHead);
      [-0.14, 0.14].forEach((gx) => {
        const grpHead = new THREE.Mesh(new THREE.CylinderGeometry(0.045, 0.045, 0.08, 12), chromeMat);
        grpHead.position.set(gx, 0.27, 0.12);
        espGroup.add(grpHead);
        const pfHandle = new THREE.Mesh(new THREE.CylinderGeometry(0.014, 0.014, 0.12, 8), walnutMat);
        pfHandle.rotation.x = Math.PI / 2;
        pfHandle.position.set(gx, 0.25, 0.21);
        espGroup.add(pfHandle);
        const cup = new THREE.Mesh(new THREE.CylinderGeometry(0.042, 0.034, 0.06, 12), cupCeramicMat);
        cup.position.set(gx, 0.46, -0.04);
        espGroup.add(cup);
      });
      counterGroup.add(espGroup);

      // Coffee Bean Grinder & Hand-Drip Carafe Stand
      const grinderBody = new THREE.Mesh(new THREE.BoxGeometry(0.18, 0.24, 0.20), walnutMat);
      grinderBody.position.set(-0.20, 1.06, 0.02);
      counterGroup.add(grinderBody);
      const beanHopper = new THREE.Mesh(new THREE.CylinderGeometry(0.10, 0.05, 0.18, 14), cafeGlassMat);
      beanHopper.position.set(-0.20, 1.27, 0.02);
      counterGroup.add(beanHopper);
      const beansFill = new THREE.Mesh(new THREE.CylinderGeometry(0.075, 0.045, 0.09, 12), darkEspressoMat);
      beansFill.position.set(-0.20, 1.23, 0.02);
      counterGroup.add(beansFill);

      const dripStand = new THREE.Mesh(new THREE.BoxGeometry(0.24, 0.03, 0.18), oakCafeMat);
      dripStand.position.set(0.12, 0.955, 0.05);
      counterGroup.add(dripStand);
      const carafe = new THREE.Mesh(new THREE.CylinderGeometry(0.04, 0.065, 0.13, 12), cafeGlassMat);
      carafe.position.set(0.12, 1.035, 0.05);
      counterGroup.add(carafe);
      const carafeCoffee = new THREE.Mesh(new THREE.CylinderGeometry(0.052, 0.06, 0.055, 12), darkEspressoMat);
      carafeCoffee.position.set(0.12, 1.00, 0.05);
      counterGroup.add(carafeCoffee);

      // Illuminated Glass Dessert Showcase (East side of counter)
      const scGroup = new THREE.Group();
      scGroup.position.set(0.74, 0.94, 0);
      const scBase = new THREE.Mesh(new THREE.BoxGeometry(0.78, 0.05, 0.48), oakCafeMat);
      scBase.position.y = 0.025;
      scGroup.add(scBase);
      const scGlass = new THREE.Mesh(new THREE.BoxGeometry(0.76, 0.44, 0.44), cafeGlassMat);
      scGlass.position.y = 0.27;
      scGroup.add(scGlass);
      const scMidShelf = new THREE.Mesh(new THREE.BoxGeometry(0.72, 0.02, 0.38), cafeGlassMat);
      scMidShelf.position.y = 0.26;
      scGroup.add(scMidShelf);
      [
        [-0.20, 0.11, 0xfef3c7, 0xf43f5e],
        [0.0, 0.11, 0x451a03, 0x92400e],
        [0.20, 0.11, 0x86efac, 0x166534],
      ].forEach(([cx, cy, bodyCol, topCol]) => {
        const cake = new THREE.Mesh(
          new THREE.CylinderGeometry(0.065, 0.065, 0.075, 14),
          new THREE.MeshStandardMaterial({ color: bodyCol, roughness: 0.65 })
        );
        cake.position.set(cx, cy, 0.02);
        scGroup.add(cake);
        const icing = new THREE.Mesh(
          new THREE.CylinderGeometry(0.066, 0.066, 0.02, 14),
          new THREE.MeshStandardMaterial({ color: topCol, roughness: 0.4 })
        );
        icing.position.set(cx, cy + 0.042, 0.02);
        scGroup.add(icing);
      });
      [-0.18, 0.0, 0.18].forEach((px) => {
        const croissant = new THREE.Mesh(
          new THREE.SphereGeometry(0.055, 10, 8),
          new THREE.MeshStandardMaterial({ color: 0xd97706, roughness: 0.6 })
        );
        croissant.scale.set(1.3, 0.72, 0.85);
        croissant.position.set(px, 0.31, 0.03);
        scGroup.add(croissant);
      });
      counterGroup.add(scGroup);
      scene.add(counterGroup);

      // 3 High Wooden Bar Stools in front of Counter
      [-1.65, -0.85, -0.05].forEach((sx) => {
        const stool = new THREE.Group();
        stool.position.set(sx, 0, -1.66);
        const seat = new THREE.Mesh(new THREE.CylinderGeometry(0.17, 0.17, 0.05, 16), oakCafeMat);
        seat.position.y = 0.62;
        stool.add(seat);
        const stem = new THREE.Mesh(new THREE.CylinderGeometry(0.035, 0.045, 0.60, 10), walnutMat);
        stem.position.y = 0.30;
        stool.add(stem);
        const base = new THREE.Mesh(new THREE.CylinderGeometry(0.18, 0.20, 0.035, 16), walnutMat);
        base.position.y = 0.018;
        stool.add(base);
        scene.add(stool);
      });

      // North Wall Chalkboard Menu + Back-Bar Shelf
      const menuCv = document.createElement('canvas');
      menuCv.width = 640;
      menuCv.height = 360;
      const mCtx = menuCv.getContext('2d')!;
      mCtx.fillStyle = '#1f2937';
      mCtx.fillRect(0, 0, 640, 360);
      mCtx.strokeStyle = '#92400e';
      mCtx.lineWidth = 14;
      mCtx.strokeRect(7, 7, 626, 346);
      mCtx.fillStyle = '#fef3c7';
      mCtx.font = 'bold 30px sans-serif';
      mCtx.textAlign = 'center';
      mCtx.fillText('☕  ART VILLAGE CAFE MENU', 320, 58);
      mCtx.strokeStyle = '#d97706';
      mCtx.lineWidth = 2;
      mCtx.beginPath();
      mCtx.moveTo(60, 78);
      mCtx.lineTo(580, 78);
      mCtx.stroke();
      const menuItems: [string, string][] = [
        ['에스프레소 / 아메리카노', '4.0'],
        ['시그니처 바닐라 빈 라떼', '5.5'],
        ['오늘의 스페셜티 핸드드립', '6.0'],
        ['허니버터 크루아상 · 딸기 쇼트케이크', '5.8'],
      ];
      mCtx.textAlign = 'left';
      mCtx.font = 'bold 21px sans-serif';
      menuItems.forEach(([label, price], idx) => {
        const yPos = 132 + idx * 54;
        mCtx.fillStyle = '#f9fafb';
        mCtx.fillText(label, 68, yPos);
        mCtx.textAlign = 'right';
        mCtx.fillStyle = '#fbbf24';
        mCtx.fillText(price, 572, yPos);
        mCtx.textAlign = 'left';
      });
      const menuBoard = new THREE.Mesh(
        new THREE.BoxGeometry(1.90, 1.06, 0.04),
        new THREE.MeshBasicMaterial({ map: new THREE.CanvasTexture(menuCv) })
      );
      menuBoard.position.set(-0.85, 1.92, -GD / 2 + 0.03);
      scene.add(menuBoard);

      const backShelf = new THREE.Mesh(new THREE.BoxGeometry(0.95, 0.04, 0.24), oakCafeMat);
      backShelf.position.set(0.85, 1.82, -GD / 2 + 0.14);
      scene.add(backShelf);
      [-0.30, -0.10, 0.12, 0.30].forEach((bx, bi) => {
        const jar = new THREE.Mesh(
          new THREE.CylinderGeometry(0.055, 0.055, 0.14 + (bi % 2) * 0.04, 12),
          bi % 2 === 0 ? cupCeramicMat : cafeBrassMat
        );
        jar.position.set(0.85 + bx, 1.92, -GD / 2 + 0.14);
        scene.add(jar);
      });

      // Helper for Cafe Bistro Table Sets (Table + 2 Chairs + Drinks/Desserts)
      const buildCafeTableSet = (tx: number, tz: number, variant: 'latte' | 'iced' | 'lounge') => {
        const tGroup = new THREE.Group();
        tGroup.position.set(tx, 0, tz);

        const tPedestal = new THREE.Mesh(new THREE.CylinderGeometry(0.05, 0.06, 0.72, 12), walnutMat);
        tPedestal.position.y = 0.36;
        tGroup.add(tPedestal);
        const tFoot = new THREE.Mesh(new THREE.CylinderGeometry(0.24, 0.26, 0.04, 16), walnutMat);
        tFoot.position.y = 0.02;
        tGroup.add(tFoot);
        const tTop = new THREE.Mesh(new THREE.CylinderGeometry(0.42, 0.42, 0.045, 24), oakCafeMat);
        tTop.position.y = 0.73;
        tTop.castShadow = true;
        tGroup.add(tTop);

        const chairMat = variant === 'lounge'
          ? new THREE.MeshStandardMaterial({ color: 0x9a3412, roughness: 0.65 })
          : walnutMat;

        [-1, 1].forEach((side) => {
          const ch = new THREE.Group();
          ch.position.set(side * 0.52, 0, 0);
          ch.rotation.y = side === -1 ? Math.PI / 2 : -Math.PI / 2;
          const seat = new THREE.Mesh(new THREE.BoxGeometry(0.38, 0.06, 0.38), chairMat);
          seat.position.y = 0.44;
          ch.add(seat);
          const back = new THREE.Mesh(new THREE.BoxGeometry(0.38, 0.40, 0.05), chairMat);
          back.position.set(0, 0.66, -0.17);
          ch.add(back);
          [-0.15, 0.15].forEach((lx) => {
            [-0.15, 0.15].forEach((lz) => {
              const leg = new THREE.Mesh(new THREE.CylinderGeometry(0.02, 0.02, 0.44, 8), walnutMat);
              leg.position.set(lx, 0.22, lz);
              ch.add(leg);
            });
          });
          tGroup.add(ch);
        });

        // Drinks & Desserts on Table Top (y = 0.753)
        [-0.15, 0.15].forEach((cx, ci) => {
          if (variant === 'iced' && ci === 0) {
            const glass = new THREE.Mesh(new THREE.CylinderGeometry(0.042, 0.036, 0.13, 12), cafeGlassMat);
            glass.position.set(cx, 0.82, 0.05);
            tGroup.add(glass);
            const icedLatte = new THREE.Mesh(new THREE.CylinderGeometry(0.038, 0.033, 0.10, 12), darkEspressoMat);
            icedLatte.position.set(cx, 0.805, 0.05);
            tGroup.add(icedLatte);
          } else {
            const saucer = new THREE.Mesh(new THREE.CylinderGeometry(0.075, 0.055, 0.015, 14), cupCeramicMat);
            saucer.position.set(cx, 0.76, ci === 0 ? 0.06 : -0.06);
            tGroup.add(saucer);
            const cup = new THREE.Mesh(new THREE.CylinderGeometry(0.048, 0.036, 0.065, 14), cupCeramicMat);
            cup.position.set(cx, 0.798, ci === 0 ? 0.06 : -0.06);
            tGroup.add(cup);
            const coffeeTop = new THREE.Mesh(new THREE.CylinderGeometry(0.043, 0.043, 0.008, 12), darkEspressoMat);
            coffeeTop.position.set(cx, 0.829, ci === 0 ? 0.06 : -0.06);
            tGroup.add(coffeeTop);
          }
        });

        const plate = new THREE.Mesh(new THREE.CylinderGeometry(0.10, 0.08, 0.016, 16), cupCeramicMat);
        plate.position.set(0, 0.76, -0.14);
        tGroup.add(plate);
        const treat = new THREE.Mesh(
          new THREE.BoxGeometry(0.10, 0.065, 0.08),
          new THREE.MeshStandardMaterial({ color: variant === 'latte' ? 0xfda4af : 0xd97706, roughness: 0.6 })
        );
        treat.position.set(0, 0.80, -0.14);
        tGroup.add(treat);

        if (variant === 'latte') {
          const vase = new THREE.Mesh(new THREE.CylinderGeometry(0.035, 0.045, 0.11, 10), cafeGlassMat);
          vase.position.set(0.04, 0.81, 0.14);
          tGroup.add(vase);
          const flower = new THREE.Mesh(
            new THREE.SphereGeometry(0.045, 10, 10),
            new THREE.MeshStandardMaterial({ color: 0xfacc15, roughness: 0.5 })
          );
          flower.position.set(0.04, 0.89, 0.14);
          tGroup.add(flower);
        }

        scene.add(tGroup);
      };

      buildCafeTableSet(-1.95, 0.15, 'latte');
      buildCafeTableSet(-1.95, 1.75, 'iced');
      buildCafeTableSet(1.95, 0.85, 'lounge');

      // West Wall Sunlit Cafe Window (x = -GW/2 + 0.03, y = 1.75, z = 0.45)
      const cafeWin = new THREE.Group();
      cafeWin.position.set(-GW / 2 + 0.03, 1.75, 0.45);
      cafeWin.rotation.y = Math.PI / 2;
      cafeWin.add(new THREE.Mesh(new THREE.BoxGeometry(1.48, 1.12, 0.05), walnutMat));
      const cPane = new THREE.Mesh(new THREE.PlaneGeometry(1.34, 0.98), new THREE.MeshBasicMaterial({ color: 0xdbeafe }));
      cPane.position.z = 0.028;
      cafeWin.add(cPane);
      const cBarV = new THREE.Mesh(new THREE.BoxGeometry(0.04, 1.0, 0.035), walnutMat);
      cBarV.position.z = 0.03;
      cafeWin.add(cBarV);
      const cBarH = new THREE.Mesh(new THREE.BoxGeometry(1.36, 0.04, 0.035), walnutMat);
      cBarH.position.z = 0.03;
      cafeWin.add(cBarH);
      scene.add(cafeWin);

      // North-East Potted Monstera Plant + Vintage Walnut Speaker (x = 1.95, z = -2.55)
      const neCorner = new THREE.Group();
      neCorner.position.set(1.95, 0, -2.55);
      const speaker = new THREE.Mesh(new THREE.BoxGeometry(0.40, 0.62, 0.34), walnutMat);
      speaker.position.set(0.24, 0.31, 0);
      neCorner.add(speaker);
      const cone = new THREE.Mesh(new THREE.CylinderGeometry(0.11, 0.11, 0.02, 16), chromeMat);
      cone.rotation.x = Math.PI / 2;
      cone.position.set(0.24, 0.42, 0.175);
      neCorner.add(cone);

      const planter = new THREE.Mesh(
        new THREE.CylinderGeometry(0.18, 0.13, 0.28, 14),
        new THREE.MeshStandardMaterial({ color: 0xc2410c, roughness: 0.75 })
      );
      planter.position.set(-0.22, 0.14, 0.04);
      neCorner.add(planter);
      const foliageMat = new THREE.MeshStandardMaterial({ color: 0x15803d, roughness: 0.75 });
      [
        [0, 0.48, 0, 0.18],
        [-0.12, 0.62, 0.06, 0.14],
        [0.12, 0.58, -0.05, 0.15],
        [0, 0.72, 0.02, 0.13],
      ].forEach(([lx, ly, lz, lr]) => {
        const leaf = new THREE.Mesh(new THREE.SphereGeometry(lr, 12, 12), foliageMat);
        leaf.position.set(-0.22 + lx, ly, 0.04 + lz);
        neCorner.add(leaf);
      });
      scene.add(neCorner);
    } else if (!isUserRoom) {
      const railMat = new THREE.MeshStandardMaterial({ color: 0x18181b, metalness: 0.7 });
      [0.8, -0.8].forEach((rz) => {
        const rail = new THREE.Mesh(new THREE.BoxGeometry(GW * 0.75, 0.04, 0.04), railMat);
        rail.position.set(0, GH - 0.04, rz);
        scene.add(rail);

        [-1.5, 0, 1.5].forEach((rx) => {
          const fixture = new THREE.Mesh(new THREE.CylinderGeometry(0.04, 0.04, 0.1, 12), railMat);
          fixture.rotation.x = rz > 0 ? Math.PI / 4 : -Math.PI / 4;
          fixture.position.set(rx, GH - 0.09, rz);
          scene.add(fixture);
        });
      });
    } else {
      const oakMat = new THREE.MeshStandardMaterial({ color: 0x855328, roughness: 0.72 });
      const trimMat = new THREE.MeshStandardMaterial({ color: 0x6b4226, roughness: 0.75 });
      const rugMat = new THREE.MeshStandardMaterial({ color: 0xede0d4, roughness: 0.92 });
      const rugTrimMat = new THREE.MeshStandardMaterial({ color: new THREE.Color(artist.themeColor || '#d97706'), roughness: 0.85 });
      const bedSheetMat = new THREE.MeshStandardMaterial({ color: 0xfffdf9, roughness: 0.8 });
      const comforterMat = new THREE.MeshStandardMaterial({ color: new THREE.Color(artist.themeColor || '#d97706'), roughness: 0.85 });
      const sofaMat = new THREE.MeshStandardMaterial({ color: 0xe7d8c9, roughness: 0.88 });
      const curtainMat = new THREE.MeshStandardMaterial({ color: 0xf5ebe0, roughness: 0.85 });
      const lampGlowMat = new THREE.MeshStandardMaterial({ color: 0xfef3c7, emissive: 0xfde047, emissiveIntensity: 0.55, roughness: 0.3 });

      const baseboards: [number, number, number, number, number, number][] = [
        [GW, 0.09, 0.025, 0, 0.045, -GD / 2 + 0.012],
        [GW, 0.09, 0.025, 0, 0.045, GD / 2 - 0.012],
        [0.025, 0.09, GD, GW / 2 - 0.012, 0.045, 0],
        [0.025, 0.09, GD, -GW / 2 + 0.012, 0.045, 0],
      ];
      baseboards.forEach(([bw, bh, bd, bx, by, bz]) => {
        const bb = new THREE.Mesh(new THREE.BoxGeometry(bw, bh, bd), oakMat);
        bb.position.set(bx, by, bz);
        scene.add(bb);
      });

      const cord = new THREE.Mesh(new THREE.CylinderGeometry(0.01, 0.01, 0.42, 8), trimMat);
      cord.position.set(0, GH - 0.21, 0);
      scene.add(cord);
      const shade = new THREE.Mesh(new THREE.SphereGeometry(0.16, 18, 18), lampGlowMat);
      shade.position.set(0, GH - 0.42, 0);
      scene.add(shade);

      const rugOuter = new THREE.Mesh(new THREE.CircleGeometry(1.38, 36), rugTrimMat);
      rugOuter.rotation.x = -Math.PI / 2;
      rugOuter.position.y = 0.004;
      scene.add(rugOuter);
      const rugInner = new THREE.Mesh(new THREE.CircleGeometry(1.26, 36), rugMat);
      rugInner.rotation.x = -Math.PI / 2;
      rugInner.position.y = 0.007;
      scene.add(rugInner);

      const winGroup = new THREE.Group();
      winGroup.position.set(0.10, 1.78, -GD / 2 + 0.03);
      winGroup.add(new THREE.Mesh(new THREE.BoxGeometry(1.48, 1.12, 0.05), oakMat));
      const pane = new THREE.Mesh(new THREE.PlaneGeometry(1.34, 0.98), new THREE.MeshBasicMaterial({ color: 0xcbeafe }));
      pane.position.z = 0.028;
      winGroup.add(pane);
      const barV = new THREE.Mesh(new THREE.BoxGeometry(0.04, 1.0, 0.035), oakMat);
      barV.position.z = 0.03;
      winGroup.add(barV);
      const barH = new THREE.Mesh(new THREE.BoxGeometry(1.36, 0.04, 0.035), oakMat);
      barH.position.z = 0.03;
      winGroup.add(barH);
      [-0.68, 0.68].forEach((cx) => {
        const curtain = new THREE.Mesh(new THREE.BoxGeometry(0.26, 1.24, 0.06), curtainMat);
        curtain.position.set(cx, -0.04, 0.04);
        winGroup.add(curtain);
      });
      const curtainRod = new THREE.Mesh(new THREE.CylinderGeometry(0.018, 0.018, 1.80, 10), trimMat);
      curtainRod.rotation.z = Math.PI / 2;
      curtainRod.position.set(0, 0.62, 0.05);
      winGroup.add(curtainRod);
      scene.add(winGroup);

      const bedGroup = new THREE.Group();
      bedGroup.position.set(-2.08, 0, -2.05);
      const bedBase = new THREE.Mesh(new THREE.BoxGeometry(0.96, 0.24, 1.78), oakMat);
      bedBase.position.y = 0.12;
      bedGroup.add(bedBase);
      const headboard = new THREE.Mesh(new THREE.BoxGeometry(0.98, 0.72, 0.08), trimMat);
      headboard.position.set(0, 0.36, -0.88);
      bedGroup.add(headboard);
      const mattress = new THREE.Mesh(new THREE.BoxGeometry(0.90, 0.16, 1.70), bedSheetMat);
      mattress.position.set(0, 0.31, 0);
      bedGroup.add(mattress);
      const blanket = new THREE.Mesh(new THREE.BoxGeometry(0.93, 0.17, 1.12), comforterMat);
      blanket.position.set(0, 0.32, 0.28);
      bedGroup.add(blanket);
      const pillow = new THREE.Mesh(new THREE.BoxGeometry(0.56, 0.10, 0.32), bedSheetMat);
      pillow.position.set(0, 0.43, -0.60);
      bedGroup.add(pillow);
      scene.add(bedGroup);

      const nightstand = new THREE.Mesh(new THREE.BoxGeometry(0.42, 0.46, 0.42), oakMat);
      nightstand.position.set(-1.26, 0.23, -2.58);
      scene.add(nightstand);
      const lampStem = new THREE.Mesh(new THREE.CylinderGeometry(0.02, 0.03, 0.16, 10), trimMat);
      lampStem.position.set(-1.26, 0.54, -2.58);
      scene.add(lampStem);
      const lampShade = new THREE.Mesh(new THREE.CylinderGeometry(0.09, 0.14, 0.16, 16), lampGlowMat);
      lampShade.position.set(-1.26, 0.66, -2.58);
      scene.add(lampShade);

      const shelfGroup = new THREE.Group();
      shelfGroup.position.set(1.92, 0, -2.72);
      const shelfBack = new THREE.Mesh(new THREE.BoxGeometry(0.96, 1.48, 0.04), trimMat);
      shelfBack.position.set(0, 0.74, -0.14);
      shelfGroup.add(shelfBack);
      [-0.46, 0.46].forEach((sx) => {
        const sideP = new THREE.Mesh(new THREE.BoxGeometry(0.04, 1.48, 0.32), oakMat);
        sideP.position.set(sx, 0.74, 0);
        shelfGroup.add(sideP);
      });
      [0.08, 0.52, 0.96, 1.44].forEach((sy) => {
        const plank = new THREE.Mesh(new THREE.BoxGeometry(0.92, 0.04, 0.32), oakMat);
        plank.position.set(0, sy, 0);
        shelfGroup.add(plank);
      });
      const bookCols = [0xef4444, 0x3b82f6, 0xfacc15, 0x10b981, 0xa855f7, 0xf97316, 0xf43f5e];
      [0.54, 0.98].forEach((rowY, rIdx) => {
        for (let b = 0; b < 7; b++) {
          const bh = 0.22 + ((b + rIdx) % 3) * 0.04;
          const bk = new THREE.Mesh(
            new THREE.BoxGeometry(0.075, bh, 0.20),
            new THREE.MeshStandardMaterial({ color: bookCols[(b + rIdx * 2) % bookCols.length], roughness: 0.7 })
          );
          bk.position.set(-0.32 + b * 0.095, rowY + bh / 2 + 0.02, 0);
          shelfGroup.add(bk);
        }
      });
      scene.add(shelfGroup);

      const sofaGroup = new THREE.Group();
      sofaGroup.position.set(-2.48, 0, 0.85);
      sofaGroup.rotation.y = Math.PI / 2;
      const sofaSeat = new THREE.Mesh(new THREE.BoxGeometry(1.36, 0.28, 0.62), sofaMat);
      sofaSeat.position.y = 0.16;
      sofaGroup.add(sofaSeat);
      const sofaBack = new THREE.Mesh(new THREE.BoxGeometry(1.36, 0.56, 0.16), sofaMat);
      sofaBack.position.set(0, 0.38, -0.24);
      sofaGroup.add(sofaBack);
      [-0.64, 0.64].forEach((ax) => {
        const arm = new THREE.Mesh(new THREE.BoxGeometry(0.14, 0.42, 0.64), sofaMat);
        arm.position.set(ax, 0.24, 0);
        sofaGroup.add(arm);
      });
      [-0.36, 0.36].forEach((cx) => {
        const cushion = new THREE.Mesh(new THREE.BoxGeometry(0.30, 0.26, 0.10), comforterMat);
        cushion.position.set(cx, 0.42, -0.10);
        cushion.rotation.x = 0.2;
        sofaGroup.add(cushion);
      });
      scene.add(sofaGroup);
    }

    // Lower Center Pedestal + Subtle Edge Coloring + Clickable Open Guestbook Notebook
    clickableObjectsRef.current = [];
    const pbX = isPlaza ? 2.35 : 0;
    const pbY = isPlaza ? 0.08 : 0;
    const pbZ = isPlaza ? 1.85 : 0;
    const plinthMat = new THREE.MeshStandardMaterial({ color: 0xedeae4, roughness: 0.35, metalness: 0.02 });
    const plinth = new THREE.Mesh(new THREE.BoxGeometry(0.60, 0.405, 0.60), plinthMat);
    plinth.position.set(pbX, pbY + 0.2025, pbZ);
    scene.add(plinth);

    const plinthTopPlateMat = new THREE.MeshStandardMaterial({ color: 0xdad5cc, roughness: 0.32 });
    const plinthTopPlate = new THREE.Mesh(new THREE.BoxGeometry(0.62, 0.018, 0.62), plinthTopPlateMat);
    plinthTopPlate.position.set(pbX, pbY + 0.411, pbZ);
    scene.add(plinthTopPlate);

    const plinthEdgeMat = new THREE.LineBasicMaterial({ color: isPlaza ? 0x1e293b : 0xb5afa4 });
    const plinthEdges = new THREE.LineSegments(
      new THREE.EdgesGeometry(new THREE.BoxGeometry(0.602, 0.406, 0.602)),
      plinthEdgeMat
    );
    plinthEdges.position.set(pbX, pbY + 0.203, pbZ);
    scene.add(plinthEdges);

    const plinthTopEdges = new THREE.LineSegments(
      new THREE.EdgesGeometry(new THREE.BoxGeometry(0.622, 0.020, 0.622)),
      plinthEdgeMat
    );
    plinthTopEdges.position.set(pbX, pbY + 0.411, pbZ);
    scene.add(plinthTopEdges);

    const guestbookGroup = new THREE.Group();
    guestbookGroup.position.set(pbX, pbY, pbZ);
    const gbCover = new THREE.Mesh(
      new THREE.BoxGeometry(0.36, 0.022, 0.26),
      new THREE.MeshStandardMaterial({ color: 0x4a3525, roughness: 0.6 })
    );
    gbCover.position.set(0, 0.431, 0);
    guestbookGroup.add(gbCover);

    const gbPageMat = new THREE.MeshStandardMaterial({ color: 0xfffdf7, roughness: 0.85 });
    const gbPageL = new THREE.Mesh(new THREE.BoxGeometry(0.16, 0.016, 0.22), gbPageMat);
    gbPageL.position.set(-0.085, 0.444, 0);
    guestbookGroup.add(gbPageL);

    const gbPageR = new THREE.Mesh(new THREE.BoxGeometry(0.16, 0.016, 0.22), gbPageMat);
    gbPageR.position.set(0.085, 0.444, 0);
    guestbookGroup.add(gbPageR);

    const gbRibbon = new THREE.Mesh(
      new THREE.BoxGeometry(0.018, 0.02, 0.24),
      new THREE.MeshStandardMaterial({ color: 0xdc2626, roughness: 0.4 })
    );
    gbRibbon.position.set(0, 0.446, 0.01);
    guestbookGroup.add(gbRibbon);

    const gbCanvas = document.createElement('canvas');
    gbCanvas.width = 256; gbCanvas.height = 64;
    const gbCtx = gbCanvas.getContext('2d')!;
    gbCtx.fillStyle = '#7c4f24';
    gbCtx.roundRect(8, 8, 240, 48, 20);
    gbCtx.fill();
    gbCtx.strokeStyle = '#543110';
    gbCtx.lineWidth = 4;
    gbCtx.stroke();
    gbCtx.fillStyle = '#fff9e6';
    gbCtx.font = 'bold 21px sans-serif';
    gbCtx.textAlign = 'center';
    gbCtx.textBaseline = 'middle';
    gbCtx.fillText('📖 방명록 노트 (클릭)', 128, 32);

    const guestbookLabelMesh = new THREE.Mesh(
      new THREE.PlaneGeometry(0.44, 0.115),
      new THREE.MeshBasicMaterial({ map: new THREE.CanvasTexture(gbCanvas), transparent: true, side: THREE.DoubleSide })
    );
    guestbookLabelMesh.position.set(0, 0.62, 0);
    guestbookGroup.add(guestbookLabelMesh);

    scene.add(guestbookGroup);
    clickableObjectsRef.current.push({ mesh: plinth, type: 'guestbook', data: null });
    guestbookGroup.traverse((child) => {
      if ((child as THREE.Mesh).isMesh) {
        clickableObjectsRef.current.push({
          mesh: child as THREE.Mesh,
          type: 'guestbook',
          data: null,
        });
      }
    });

    // Realistic Architectural Exit Door on East Wall (Click to Exit to Roadmap)
    const doorGroup = new THREE.Group();
    doorGroup.position.set(GW / 2 - 0.01, 0, -1.85);
    doorGroup.rotation.y = -Math.PI / 2;

    const doorFrameMat = new THREE.MeshStandardMaterial({ color: 0x4a321f, roughness: 0.55 });
    const doorLeafMat = new THREE.MeshStandardMaterial({ color: 0x6b472b, roughness: 0.5 });
    const doorTrimMat = new THREE.MeshStandardMaterial({ color: 0x523620, roughness: 0.5 });
    const doorPanelMat = new THREE.MeshStandardMaterial({ color: 0x785133, roughness: 0.45 });
    const brassMat = new THREE.MeshStandardMaterial({ color: 0xd4af37, metalness: 0.85, roughness: 0.2 });
    const handleGripMat = new THREE.MeshStandardMaterial({ color: 0xfbbf24, metalness: 0.85, roughness: 0.2 });
    const hingeMat = new THREE.MeshStandardMaterial({ color: 0x71717a, metalness: 0.7, roughness: 0.3 });
    const closerMat = new THREE.MeshStandardMaterial({ color: 0x52525b, metalness: 0.6, roughness: 0.35 });

    const addDoorPart = (w: number, h: number, d: number, x: number, y: number, z: number, mat: THREE.Material) => {
      const m = new THREE.Mesh(new THREE.BoxGeometry(w, h, d), mat);
      m.position.set(x, y, z);
      doorGroup.add(m);
    };

    addDoorPart(0.07, 2.08, 0.045, -0.485, 1.04, 0.01, doorFrameMat);
    addDoorPart(0.07, 2.08, 0.045, 0.485, 1.04, 0.01, doorFrameMat);
    addDoorPart(1.06, 0.08, 0.05, 0, 2.08, 0.01, doorFrameMat);
    addDoorPart(0.90, 2.02, 0.03, 0, 1.01, 0.005, doorLeafMat);
    addDoorPart(0.64, 0.68, 0.036, 0, 1.48, 0.008, doorTrimMat);
    addDoorPart(0.54, 0.58, 0.038, 0, 1.48, 0.009, new THREE.MeshStandardMaterial({
      color: 0xe0f2fe, emissive: 0xbae6fd, emissiveIntensity: 0.25, roughness: 0.15,
    }));
    addDoorPart(0.54, 0.025, 0.042, 0, 1.48, 0.01, doorFrameMat);
    addDoorPart(0.025, 0.58, 0.042, 0, 1.48, 0.01, doorFrameMat);
    addDoorPart(0.64, 0.66, 0.036, 0, 0.58, 0.008, doorTrimMat);
    addDoorPart(0.54, 0.56, 0.04, 0, 0.58, 0.01, doorPanelMat);
    addDoorPart(0.045, 0.16, 0.045, -0.35, 0.98, 0.015, brassMat);
    addDoorPart(0.025, 0.025, 0.05, -0.35, 1.00, 0.045, handleGripMat);
    addDoorPart(0.11, 0.022, 0.022, -0.31, 1.00, 0.065, handleGripMat);
    addDoorPart(0.014, 0.028, 0.048, -0.35, 0.93, 0.015, new THREE.MeshStandardMaterial({ color: 0x18181b }));
    [0.35, 1.0, 1.75].forEach((hy) => addDoorPart(0.02, 0.08, 0.045, 0.44, hy, 0.012, hingeMat));
    addDoorPart(0.18, 0.045, 0.05, 0.24, 1.96, 0.025, closerMat);

    const exitCanvas = document.createElement('canvas');
    exitCanvas.width = 256; exitCanvas.height = 64;
    const exitCtx = exitCanvas.getContext('2d')!;
    exitCtx.fillStyle = '#059669';
    exitCtx.roundRect(4, 4, 248, 56, 12);
    exitCtx.fill();
    exitCtx.strokeStyle = '#ffffff';
    exitCtx.lineWidth = 4;
    exitCtx.stroke();
    exitCtx.fillStyle = '#ffffff';
    exitCtx.font = 'bold 20px sans-serif';
    exitCtx.textAlign = 'center';
    exitCtx.textBaseline = 'middle';
    exitCtx.fillText('🚪 EXIT 로드맵 나가기 (클릭)', 128, 32);

    const exitSignMat = new THREE.MeshBasicMaterial({ map: new THREE.CanvasTexture(exitCanvas) });
    addDoorPart(0.56, 0.14, 0.03, 0, 2.24, 0.02, exitSignMat);

    scene.add(doorGroup);
    doorGroup.traverse((child) => {
      if ((child as THREE.Mesh).isMesh) {
        clickableObjectsRef.current.push({
          mesh: child as THREE.Mesh,
          type: 'door',
          data: null,
        });
      }
    });

    // Large Wall Exhibition Poster OR Cozy Room Welcome Board OR Cafe/Plaza Poster on West Wall
    const posterCanvas = document.createElement('canvas');
    posterCanvas.width = 720;
    posterCanvas.height = 980;
    const pCtx = posterCanvas.getContext('2d')!;
    const posterAccent = isPlaza ? '#0369a1' : isCafe ? '#78350f' : (artist.themeColor || '#2b3c53');

    pCtx.fillStyle = isPlaza ? '#f0f9ff' : isCafe ? '#fcf6ec' : isUserRoom ? '#fffdf7' : '#fcf9f3';
    pCtx.fillRect(0, 0, 720, 980);

    pCtx.strokeStyle = isPlaza ? '#0284c7' : isCafe ? '#b45309' : isUserRoom ? '#d4a373' : '#dfd5c5';
    pCtx.lineWidth = 4;
    pCtx.strokeRect(24, 24, 672, 932);

    pCtx.fillStyle = posterAccent;
    pCtx.fillRect(24, 24, 672, 168);

    pCtx.fillStyle = 'rgba(255,255,255,0.85)';
    pCtx.font = 'bold 20px sans-serif';
    pCtx.fillText(
      isPlaza
        ? '⛲ CENTRAL CITY PLAZA  •  중앙 광장 안내'
        : isCafe
        ? '☕ VILLAGE ROASTERY  •  마을 카페 안내'
        : isUserRoom
        ? 'MY COZY CUBE  •  마이룸 아지트'
        : 'EXHIBITION POSTER  •  기획 초대전',
      58,
      72
    );

    pCtx.fillStyle = '#ffffff';
    pCtx.font = 'bold 46px sans-serif';
    pCtx.fillText(
      isPlaza || isCafe ? `${artist.name}` : isUserRoom ? `${artist.name} 님의 방` : `${artist.name} 작가전`,
      58,
      128
    );

    pCtx.fillStyle = 'rgba(255,255,255,0.92)';
    pCtx.font = '600 22px sans-serif';
    pCtx.fillText(artist.buildingName || '', 58, 166);

    const drawPosterWrappedText = (
      ctx: CanvasRenderingContext2D,
      text: string,
      x: number,
      startY: number,
      maxWidth: number,
      lineHeight: number,
      maxLines: number
    ): number => {
      if (!text) return startY;
      const lines: string[] = [];
      let currentLine = '';
      for (let i = 0; i < text.length; i++) {
        const ch = text[i];
        const testLine = currentLine + ch;
        if (ctx.measureText(testLine).width > maxWidth && currentLine.length > 0) {
          lines.push(currentLine.trimStart());
          currentLine = ch === ' ' ? '' : ch;
          if (lines.length >= maxLines) break;
        } else {
          currentLine = testLine;
        }
      }
      if (currentLine.trim().length > 0 && lines.length < maxLines) {
        lines.push(currentLine.trimStart());
      } else if (lines.length === maxLines && currentLine.trim().length > 0) {
        lines[maxLines - 1] = lines[maxLines - 1].slice(0, -1) + '…';
      }
      lines.forEach((line, idx) => {
        ctx.fillText(line, x, startY + idx * lineHeight);
      });
      return startY + lines.length * lineHeight;
    };

    pCtx.fillStyle = '#8c735e';
    pCtx.font = 'bold 21px sans-serif';
    pCtx.fillText(
      isPlaza
        ? '광장 소개  (PLAZA INFO)'
        : isCafe
        ? '카페 소개  (CAFE INFO)'
        : isUserRoom
        ? '방주인 소개  (OWNER BIO)'
        : '작가 소개  (ARTIST BIO)',
      58,
      244
    );

    pCtx.fillStyle = posterAccent;
    pCtx.fillRect(58, 258, 64, 4);

    pCtx.fillStyle = '#292524';
    pCtx.font = '26px sans-serif';
    const afterBioY = drawPosterWrappedText(pCtx, artist.bio, 58, 304, 604, 40, 5);

    const stmtBoxY = Math.max(afterBioY + 26, 480);
    const stmtBoxH = 868 - stmtBoxY;
    pCtx.fillStyle = '#f2ece1';
    pCtx.roundRect(48, stmtBoxY, 624, stmtBoxH, 16);
    pCtx.fill();
    pCtx.strokeStyle = '#e3d2b9';
    pCtx.lineWidth = 2;
    pCtx.stroke();

    pCtx.fillStyle = '#7c4f24';
    pCtx.font = 'bold 21px sans-serif';
    pCtx.fillText(
      isPlaza
        ? '광장 인사말  (WELCOME NOTE)'
        : isCafe
        ? '오늘의 추천 & 안내  (CAFE NOTE)'
        : isUserRoom
        ? '환영 인사말  (WELCOME)'
        : '전시 서문  (ARTIST STATEMENT)',
      74,
      stmtBoxY + 46
    );

    pCtx.fillStyle = '#3f2e21';
    pCtx.font = '25px serif';
    drawPosterWrappedText(pCtx, `"${artist.statement}"`, 74, stmtBoxY + 96, 572, 40, 5);

    pCtx.strokeStyle = '#e5ddd0';
    pCtx.lineWidth = 2;
    pCtx.beginPath();
    pCtx.moveTo(58, 892);
    pCtx.lineTo(662, 892);
    pCtx.stroke();

    pCtx.fillStyle = '#78716c';
    pCtx.font = 'bold 21px sans-serif';
    pCtx.fillText(
      isPlaza
        ? '⛲ 중앙 광장  •  클릭 시 선물·포스트잇 남기기'
        : isCafe
        ? '☕ 아트 빌리지 카페  •  클릭 시 선물·포스트잇 남기기'
        : isUserRoom
        ? '🏠 마이룸 큐브  •  클릭 시 선물·포스트잇 남기기'
        : `전시 작품 ${artist.artworks.length}점  •  포스터 클릭 시 상세 보기`,
      58,
      932
    );

    const posterGroup = new THREE.Group();
    posterGroup.position.set(-GW / 2 + 0.015, 1.56, -1.85);
    posterGroup.rotation.y = Math.PI / 2;

    const posterBack = new THREE.Mesh(
      new THREE.BoxGeometry(1.16, 1.56, 0.014),
      new THREE.MeshStandardMaterial({ color: isCafe || isUserRoom ? 0x6b4226 : 0x27272a, roughness: 0.45 })
    );
    posterGroup.add(posterBack);

    const posterFront = new THREE.Mesh(
      new THREE.PlaneGeometry(1.12, 1.52),
      new THREE.MeshBasicMaterial({ map: new THREE.CanvasTexture(posterCanvas) })
    );
    posterFront.position.set(0, 0, 0.009);
    posterGroup.add(posterFront);

    scene.add(posterGroup);
    posterGroup.traverse((child) => {
      if ((child as THREE.Mesh).isMesh) {
        clickableObjectsRef.current.push({
          mesh: child as THREE.Mesh,
          type: 'poster',
          data: null,
        });
      }
    });

    // 6. BUILD TRUE 360° 3D CHIBI CHARACTER & 3D CALICO CAT COMPANION
    const shCanvas = document.createElement('canvas');
    shCanvas.width = 128;
    shCanvas.height = 64;
    const shCtx = shCanvas.getContext('2d')!;
    const shGrad = shCtx.createRadialGradient(64, 32, 4, 64, 32, 60);
    shGrad.addColorStop(0, 'rgba(0,0,0,0.34)');
    shGrad.addColorStop(1, 'rgba(0,0,0,0)');
    shCtx.fillStyle = shGrad;
    shCtx.fillRect(0, 0, 128, 64);

    const activeCharCustom: CharacterCustom = user?.characterCustom || DEFAULT_CHAR_CUSTOM;
    const activeSkinPreset = CHAR_SKIN_PRESETS[activeCharCustom.skinColor] || CHAR_SKIN_PRESETS.cream;

    const createDetailed3DFaceTexture = (customCfg: CharacterCustom): THREE.CanvasTexture => {
      const skinP = CHAR_SKIN_PRESETS[customCfg?.skinColor] || CHAR_SKIN_PRESETS.cream;
      const eyeShape = customCfg?.eyeShape || 'lucid';
      const cv = document.createElement('canvas');
      cv.width = 1024;
      cv.height = 512;
      const ctx = cv.getContext('2d')!;

      const bgGrad = ctx.createLinearGradient(0, 110, 0, 420);
      bgGrad.addColorStop(0, skinP.top);
      bgGrad.addColorStop(0.55, skinP.mid);
      bgGrad.addColorStop(1, skinP.bot);
      ctx.fillStyle = bgGrad;
      ctx.fillRect(0, 0, 1024, 512);

      [442, 582].forEach((ex) => {
        const es = ctx.createRadialGradient(ex, 222, 6, ex, 224, 48);
        es.addColorStop(0, 'rgba(205, 120, 95, 0.28)');
        es.addColorStop(1, 'rgba(205, 120, 95, 0)');
        ctx.fillStyle = es;
        ctx.beginPath();
        ctx.ellipse(ex, 224, 48, 28, 0, 0, Math.PI * 2);
        ctx.fill();
      });

      [406, 618].forEach((bx) => {
        const bGrad = ctx.createRadialGradient(bx, 304, 5, bx, 304, 46);
        bGrad.addColorStop(0, 'rgba(255, 128, 152, 0.62)');
        bGrad.addColorStop(0.65, 'rgba(255, 156, 174, 0.28)');
        bGrad.addColorStop(1, 'rgba(255, 156, 174, 0)');
        ctx.fillStyle = bGrad;
        ctx.beginPath();
        ctx.ellipse(bx, 304, 46, 25, 0, 0, Math.PI * 2);
        ctx.fill();

        ctx.fillStyle = 'rgba(255, 248, 250, 0.85)';
        ctx.beginPath();
        ctx.ellipse(bx - 10, 302, 4.5, 2.2, -0.55, 0, Math.PI * 2);
        ctx.fill();
        ctx.beginPath();
        ctx.ellipse(bx + 6, 304, 4.5, 2.2, -0.55, 0, Math.PI * 2);
        ctx.fill();
      });

      ctx.strokeStyle = '#1d1b27';
      ctx.lineWidth = 6;
      ctx.lineCap = 'round';
      ctx.beginPath();
      ctx.moveTo(414, 188);
      ctx.quadraticCurveTo(442, 174, 470, 187);
      ctx.stroke();
      ctx.beginPath();
      ctx.moveTo(554, 187);
      ctx.quadraticCurveTo(582, 174, 610, 188);
      ctx.stroke();

      const drawStar4 = (sx: number, sy: number, rOut: number, rIn: number, color: string) => {
        ctx.fillStyle = color;
        ctx.beginPath();
        for (let i = 0; i < 8; i++) {
          const ang = (i * Math.PI) / 4;
          const r = i % 2 === 0 ? rOut : rIn;
          const px = sx + Math.cos(ang) * r;
          const py = sy + Math.sin(ang) * r;
          if (i === 0) ctx.moveTo(px, py);
          else ctx.lineTo(px, py);
        }
        ctx.closePath();
        ctx.fill();
      };

      const drawMapleEye = (cx: number, cy: number, isLeft: boolean) => {
        if (eyeShape === 'smile') {
          ctx.strokeStyle = '#14131c';
          ctx.lineWidth = 10;
          ctx.lineCap = 'round';
          ctx.beginPath();
          ctx.arc(cx, cy + 12, 26, Math.PI * 1.15, Math.PI * 1.85);
          ctx.stroke();
          ctx.lineWidth = 5;
          ctx.beginPath();
          if (isLeft) {
            ctx.moveTo(cx - 24, cy + 2);
            ctx.lineTo(cx - 34, cy - 6);
          } else {
            ctx.moveTo(cx + 24, cy + 2);
            ctx.lineTo(cx + 34, cy - 6);
          }
          ctx.stroke();
          return;
        }

        const isQuiet = eyeShape === 'quiet';
        const isSparkle = eyeShape === 'sparkle';

        ctx.strokeStyle = 'rgba(155, 102, 86, 0.45)';
        ctx.lineWidth = 2.6;
        ctx.beginPath();
        ctx.moveTo(cx - 28, cy - (isQuiet ? 21 : 27));
        ctx.quadraticCurveTo(cx, cy - (isQuiet ? 31 : 41), cx + 28, cy - (isQuiet ? 21 : 27));
        ctx.stroke();

        ctx.fillStyle = '#dde4f0';
        ctx.beginPath();
        ctx.ellipse(cx, cy + (isQuiet ? 7 : 3), 33, isQuiet ? 26 : 35, 0, 0, Math.PI * 2);
        ctx.fill();

        ctx.fillStyle = '#ffffff';
        ctx.beginPath();
        ctx.ellipse(cx, cy + (isQuiet ? 8 : 5), 31, isQuiet ? 24 : 32, 0, 0, Math.PI * 2);
        ctx.fill();

        const irisX = cx + (isLeft ? 2 : -2);
        const irisY = cy + (isQuiet ? 9 : 5);
        const irisRy = isQuiet ? 22 : 30;
        const irisGrad = ctx.createLinearGradient(irisX, irisY - irisRy, irisX, irisY + irisRy);
        if (isSparkle) {
          irisGrad.addColorStop(0, '#0a1e47');
          irisGrad.addColorStop(0.38, '#1d4ed8');
          irisGrad.addColorStop(0.74, '#38bdf8');
          irisGrad.addColorStop(1, '#fde68a');
        } else if (isQuiet) {
          irisGrad.addColorStop(0, '#0f172a');
          irisGrad.addColorStop(0.45, '#312e81');
          irisGrad.addColorStop(0.85, '#6366f1');
          irisGrad.addColorStop(1, '#a5b4fc');
        } else {
          irisGrad.addColorStop(0, '#0c0a1d');
          irisGrad.addColorStop(0.35, '#2b2454');
          irisGrad.addColorStop(0.68, '#5b4b8a');
          irisGrad.addColorStop(0.90, '#9c7eb8');
          irisGrad.addColorStop(1, '#d8b4fe');
        }
        ctx.fillStyle = irisGrad;
        ctx.beginPath();
        ctx.ellipse(irisX, irisY, 24, irisRy, 0, 0, Math.PI * 2);
        ctx.fill();

        ctx.save();
        ctx.beginPath();
        ctx.ellipse(irisX, irisY, 23, irisRy - 1, 0, 0, Math.PI * 2);
        ctx.clip();
        ctx.strokeStyle = 'rgba(232, 213, 255, 0.24)';
        ctx.lineWidth = 2;
        for (let a = 0; a < 14; a++) {
          const ang = (a / 14) * Math.PI * 2;
          ctx.beginPath();
          ctx.moveTo(irisX + Math.cos(ang) * 9, irisY + Math.sin(ang) * 10);
          ctx.lineTo(irisX + Math.cos(ang) * 24, irisY + Math.sin(ang) * irisRy);
          ctx.stroke();
        }
        const glowGrad = ctx.createLinearGradient(irisX, irisY + 10, irisX, irisY + irisRy);
        glowGrad.addColorStop(0, 'rgba(253, 230, 138, 0.0)');
        glowGrad.addColorStop(1, 'rgba(254, 240, 199, 0.65)');
        ctx.fillStyle = glowGrad;
        ctx.beginPath();
        ctx.ellipse(irisX, irisY + irisRy * 0.62, 17, 8, 0, 0, Math.PI * 2);
        ctx.fill();

        if (isQuiet) {
          ctx.fillStyle = skinP.mid;
          ctx.fillRect(cx - 40, cy - 35, 80, 26);
        }
        ctx.restore();

        ctx.fillStyle = '#070612';
        ctx.beginPath();
        ctx.ellipse(irisX, irisY + 1, 11.5, isQuiet ? 11.5 : 15, 0, 0, Math.PI * 2);
        ctx.fill();

        if (isSparkle) {
          drawStar4(irisX - 7, irisY - 9, 10.5, 3.8, '#ffffff');
          drawStar4(irisX + 9, irisY + 11, 6.2, 2.2, '#fef08a');
          ctx.fillStyle = '#ffffff';
          ctx.beginPath();
          ctx.arc(irisX - 10, irisY + 13, 2.8, 0, Math.PI * 2);
          ctx.fill();
        } else {
          ctx.fillStyle = '#ffffff';
          ctx.beginPath();
          ctx.ellipse(irisX - 9, irisY - (isQuiet ? 5 : 12), 9, isQuiet ? 6.5 : 11, -0.25, 0, Math.PI * 2);
          ctx.fill();
          ctx.beginPath();
          ctx.arc(irisX + 10, irisY + 12, 4.5, 0, Math.PI * 2);
          ctx.fill();
          ctx.beginPath();
          ctx.arc(irisX - 10, irisY + 13, 2.5, 0, Math.PI * 2);
          ctx.fill();
        }

        ctx.strokeStyle = '#0b0a14';
        ctx.lineWidth = isQuiet ? 9.5 : 9;
        ctx.lineCap = 'round';
        ctx.beginPath();
        if (isQuiet) {
          ctx.moveTo(cx - 35, cy - 8);
          ctx.quadraticCurveTo(cx, cy - 12, cx + 35, cy - 8);
        } else if (isLeft) {
          ctx.moveTo(cx - 36, cy - 4);
          ctx.quadraticCurveTo(cx, cy - 34, cx + 30, cy - 4);
        } else {
          ctx.moveTo(cx - 30, cy - 4);
          ctx.quadraticCurveTo(cx, cy - 34, cx + 36, cy - 4);
        }
        ctx.stroke();

        if (!isQuiet) {
          ctx.lineWidth = 4.6;
          ctx.beginPath();
          if (isLeft) {
            ctx.moveTo(cx - 33, cy - 10);
            ctx.lineTo(cx - 44, cy - 19);
            ctx.moveTo(cx - 27, cy - 17);
            ctx.lineTo(cx - 36, cy - 27);
          } else {
            ctx.moveTo(cx + 33, cy - 10);
            ctx.lineTo(cx + 44, cy - 19);
            ctx.moveTo(cx + 27, cy - 17);
            ctx.lineTo(cx + 36, cy - 27);
          }
          ctx.stroke();
        }

        ctx.strokeStyle = 'rgba(110, 72, 70, 0.55)';
        ctx.lineWidth = 2.8;
        ctx.beginPath();
        ctx.moveTo(cx - 20, cy + (isQuiet ? 32 : 34));
        ctx.quadraticCurveTo(cx, cy + (isQuiet ? 35 : 38), cx + 20, cy + (isQuiet ? 32 : 34));
        ctx.stroke();
      };

      drawMapleEye(442, 246, true);
      drawMapleEye(582, 246, false);

      const noseBlush = ctx.createRadialGradient(512, 290, 2, 512, 290, 14);
      noseBlush.addColorStop(0, 'rgba(244, 140, 130, 0.35)');
      noseBlush.addColorStop(1, 'rgba(244, 140, 130, 0)');
      ctx.fillStyle = noseBlush;
      ctx.beginPath();
      ctx.arc(512, 290, 14, 0, Math.PI * 2);
      ctx.fill();

      ctx.fillStyle = '#d98a78';
      ctx.beginPath();
      ctx.ellipse(512, 293, 4.2, 2.8, 0, 0, Math.PI * 2);
      ctx.fill();

      ctx.strokeStyle = '#e11d48';
      ctx.lineWidth = 4.8;
      ctx.lineCap = 'round';
      ctx.beginPath();
      ctx.moveTo(494, 323);
      ctx.quadraticCurveTo(504, 332, 512, 325);
      ctx.quadraticCurveTo(520, 332, 530, 323);
      ctx.stroke();

      const tex = new THREE.CanvasTexture(cv);
      tex.colorSpace = THREE.SRGBColorSpace;
      tex.needsUpdate = true;
      return tex;
    };

    const createHairTexture = (): THREE.CanvasTexture => {
      const cv = document.createElement('canvas');
      cv.width = 512;
      cv.height = 512;
      const ctx = cv.getContext('2d')!;
      ctx.fillStyle = '#171722';
      ctx.fillRect(0, 0, 512, 512);
      for (let i = 0; i < 260; i++) {
        const x = (i * 1.98) % 512;
        ctx.strokeStyle = i % 4 === 0 ? '#2b2d42' : i % 3 === 0 ? '#0e0e16' : i % 2 === 0 ? '#1f2030' : '#232436';
        ctx.lineWidth = 1.8;
        ctx.beginPath();
        ctx.moveTo(x, 0);
        ctx.lineTo(x + (i % 5) - 2, 512);
        ctx.stroke();
      }
      const glossGrad = ctx.createLinearGradient(0, 128, 0, 210);
      glossGrad.addColorStop(0, 'rgba(180, 188, 232, 0)');
      glossGrad.addColorStop(0.5, 'rgba(198, 206, 250, 0.34)');
      glossGrad.addColorStop(1, 'rgba(180, 188, 232, 0)');
      ctx.fillStyle = glossGrad;
      ctx.beginPath();
      ctx.moveTo(0, 152);
      for (let x = 0; x <= 512; x += 32) {
        ctx.quadraticCurveTo(x + 16, x % 64 === 0 ? 132 : 164, x + 32, 150);
      }
      ctx.lineTo(512, 198);
      for (let x = 512; x >= 0; x -= 32) {
        ctx.quadraticCurveTo(x - 16, x % 64 === 0 ? 212 : 182, x - 32, 196);
      }
      ctx.closePath();
      ctx.fill();
      const tex = new THREE.CanvasTexture(cv);
      tex.colorSpace = THREE.SRGBColorSpace;
      tex.needsUpdate = true;
      return tex;
    };

    const createKnitTexture = (): THREE.CanvasTexture => {
      const cv = document.createElement('canvas');
      cv.width = 256;
      cv.height = 256;
      const ctx = cv.getContext('2d')!;
      ctx.fillStyle = '#d4aa7c';
      ctx.fillRect(0, 0, 256, 256);
      for (let x = 0; x < 256; x += 16) {
        ctx.strokeStyle = '#bc9060';
        ctx.lineWidth = 2.2;
        ctx.beginPath();
        ctx.moveTo(x, 0);
        ctx.lineTo(x, 256);
        ctx.stroke();

        ctx.strokeStyle = 'rgba(255,244,228,0.28)';
        ctx.lineWidth = 2;
        for (let y = 0; y < 256; y += 24) {
          ctx.beginPath();
          ctx.moveTo(x + 2, y);
          ctx.lineTo(x + 14, y + 12);
          ctx.lineTo(x + 2, y + 24);
          ctx.stroke();
        }
      }
      const tex = new THREE.CanvasTexture(cv);
      tex.wrapS = THREE.RepeatWrapping;
      tex.wrapT = THREE.RepeatWrapping;
      tex.colorSpace = THREE.SRGBColorSpace;
      tex.needsUpdate = true;
      return tex;
    };

    const createCatFaceTexture = (): THREE.CanvasTexture => {
      const cv = document.createElement('canvas');
      cv.width = 512;
      cv.height = 256;
      const ctx = cv.getContext('2d')!;
      ctx.fillStyle = '#ffffff';
      ctx.fillRect(0, 0, 512, 256);

      // Calico brown & orange patches on crown/sides
      ctx.fillStyle = '#78350f';
      ctx.beginPath();
      ctx.ellipse(160, 62, 74, 48, 0.2, 0, Math.PI * 2);
      ctx.fill();
      ctx.fillStyle = '#ea580c';
      ctx.beginPath();
      ctx.ellipse(348, 66, 68, 46, -0.2, 0, Math.PI * 2);
      ctx.fill();

      // Happy ^ ^ eyes
      ctx.strokeStyle = '#18181b';
      ctx.lineWidth = 6.5;
      ctx.lineCap = 'round';
      ctx.beginPath();
      ctx.arc(216, 134, 18, Math.PI * 1.15, Math.PI * 1.85);
      ctx.stroke();
      ctx.beginPath();
      ctx.arc(296, 134, 18, Math.PI * 1.15, Math.PI * 1.85);
      ctx.stroke();

      // Pink blush cheeks
      [196, 316].forEach((cx) => {
        const bg = ctx.createRadialGradient(cx, 152, 2, cx, 152, 20);
        bg.addColorStop(0, 'rgba(251, 146, 165, 0.65)');
        bg.addColorStop(1, 'rgba(251, 146, 165, 0)');
        ctx.fillStyle = bg;
        ctx.beginPath();
        ctx.ellipse(cx, 152, 20, 12, 0, 0, Math.PI * 2);
        ctx.fill();
      });

      // Pink nose & 'w' smile
      ctx.fillStyle = '#fb7185';
      ctx.beginPath();
      ctx.moveTo(250, 144);
      ctx.lineTo(262, 144);
      ctx.lineTo(256, 152);
      ctx.closePath();
      ctx.fill();

      ctx.strokeStyle = '#18181b';
      ctx.lineWidth = 4;
      ctx.beginPath();
      ctx.arc(246, 154, 10, 0.1 * Math.PI, 0.9 * Math.PI);
      ctx.stroke();
      ctx.beginPath();
      ctx.arc(266, 154, 10, 0.1 * Math.PI, 0.9 * Math.PI);
      ctx.stroke();

      // Whiskers
      ctx.lineWidth = 2.5;
      [
        [182, 140, 144, 134],
        [182, 150, 142, 152],
        [330, 140, 368, 134],
        [330, 150, 370, 152],
      ].forEach(([x1, y1, x2, y2]) => {
        ctx.beginPath();
        ctx.moveTo(x1, y1);
        ctx.lineTo(x2, y2);
        ctx.stroke();
      });

      const tex = new THREE.CanvasTexture(cv);
      tex.colorSpace = THREE.SRGBColorSpace;
      tex.needsUpdate = true;
      return tex;
    };

    const characterGroup = new THREE.Group();

    const shadowMesh = new THREE.Mesh(
      new THREE.PlaneGeometry(0.36, 0.22),
      new THREE.MeshBasicMaterial({ map: new THREE.CanvasTexture(shCanvas), transparent: true, depthWrite: false })
    );
    shadowMesh.rotation.x = -Math.PI / 2;
    shadowMesh.position.y = 0.008;
    characterGroup.add(shadowMesh);

    const girlBodyRoot = new THREE.Group();
    characterGroup.add(girlBodyRoot);

    const isMaleChar = activeCharCustom.gender === 'male';
    const customHair = activeCharCustom.hairStyle || (isMaleChar ? 'leaf' : 'bob');

    const skinMat = new THREE.MeshStandardMaterial({ color: activeSkinPreset.three, roughness: 0.72, metalness: 0.02 });
    const faceMat = new THREE.MeshStandardMaterial({ map: createDetailed3DFaceTexture(activeCharCustom), roughness: 0.72, metalness: 0.02 });
    const hairMat = new THREE.MeshStandardMaterial({ map: createHairTexture(), roughness: 0.42, metalness: 0.08, side: THREE.DoubleSide });
    const sweaterMat = new THREE.MeshStandardMaterial({ map: createKnitTexture(), roughness: 0.82 });
    const sweaterRibMat = new THREE.MeshStandardMaterial({ color: 0xb08658, roughness: 0.85 });
    const whiteMat = new THREE.MeshStandardMaterial({ color: 0xffffff, roughness: 0.65 });
    const skirtMat = new THREE.MeshStandardMaterial({ color: 0x181922, roughness: 0.78, side: THREE.DoubleSide });
    const pantsMat = new THREE.MeshStandardMaterial({ color: 0x1e293b, roughness: 0.8 });
    const tightsMat = new THREE.MeshStandardMaterial({ color: 0x1e202b, roughness: 0.8 });
    const bootMat = new THREE.MeshStandardMaterial({ color: 0x7c3810, roughness: 0.42, metalness: 0.05 });
    const soleMat = new THREE.MeshStandardMaterial({ color: 0x261408, roughness: 0.8 });
    const leatherMat = new THREE.MeshStandardMaterial({ color: 0x4a210a, roughness: 0.48 });
    const goldMat = new THREE.MeshStandardMaterial({ color: 0xfbbf24, metalness: 0.85, roughness: 0.2 });
    const pearlMat = new THREE.MeshStandardMaterial({ color: 0xffffff, roughness: 0.14, metalness: 0.12 });
    const beretMat = new THREE.MeshStandardMaterial({ color: isMaleChar ? 0x1e3a5f : 0x9f1239, roughness: 0.75 });
    const beretBrimMat = new THREE.MeshStandardMaterial({ color: isMaleChar ? 0x0f172a : 0x4c0519, roughness: 0.82 });
    const ribbonMat = new THREE.MeshStandardMaterial({ color: isMaleChar ? 0x1e3a8a : 0xbe123c, roughness: 0.55 });
    const pomMat = new THREE.MeshStandardMaterial({ color: 0xfef3c7, roughness: 0.9 });

    // 1. Head Group (MapleStory 2-Head SD Proportions)
    const girlHeadGroup = new THREE.Group();
    girlHeadGroup.position.set(0, 0.326, 0);
    girlHeadGroup.scale.set(1.14, 1.12, 1.12);
    girlBodyRoot.add(girlHeadGroup);

    const neck = new THREE.Mesh(new THREE.CylinderGeometry(0.026, 0.030, 0.036, 16), skinMat);
    neck.position.set(0, 0.014, 0);
    girlHeadGroup.add(neck);

    const headMesh = new THREE.Mesh(new THREE.SphereGeometry(0.112, 48, 48), faceMat);
    headMesh.scale.set(1.09, 0.97, 0.97);
    headMesh.position.set(0, 0.105, 0);
    headMesh.rotation.y = -Math.PI / 2;
    girlHeadGroup.add(headMesh);

    [-1, 1].forEach((side) => {
      const ear = new THREE.Mesh(new THREE.SphereGeometry(0.022, 16, 16), skinMat);
      ear.scale.set(0.65, 1.0, 0.55);
      ear.position.set(side * 0.119, 0.095, -0.004);
      girlHeadGroup.add(ear);
    });

    // Crown & Custom 360 Hairstyle Variants
    const hairTop = new THREE.Mesh(new THREE.SphereGeometry(0.122, 36, 36), hairMat);
    hairTop.scale.set(1.09, 0.96, 1.05);
    hairTop.position.set(0, 0.128, -0.014);
    girlHeadGroup.add(hairTop);

    if (customHair === 'long') {
      const longBack = new THREE.Mesh(
        new THREE.CylinderGeometry(0.120, 0.146, 0.285, 36, 1, false, Math.PI * 0.32, Math.PI * 1.36),
        hairMat
      );
      longBack.scale.set(1.08, 1.0, 1.04);
      longBack.position.set(0, 0.016, -0.018);
      girlHeadGroup.add(longBack);

      const longBackPad = new THREE.Mesh(new THREE.SphereGeometry(0.124, 24, 24), hairMat);
      longBackPad.scale.set(1.06, 1.45, 0.68);
      longBackPad.position.set(0, 0.004, -0.068);
      girlHeadGroup.add(longBackPad);

      [-1, 1].forEach((side) => {
        const shoulderLock = new THREE.Mesh(new THREE.SphereGeometry(0.034, 16, 16), hairMat);
        shoulderLock.scale.set(0.68, 3.1, 0.80);
        shoulderLock.position.set(side * 0.110, 0.018, 0.046);
        shoulderLock.rotation.z = side * -0.10;
        girlHeadGroup.add(shoulderLock);
      });
    } else if (customHair === 'twintail') {
      const baseBack = new THREE.Mesh(
        new THREE.CylinderGeometry(0.120, 0.126, 0.135, 32, 1, false, Math.PI * 0.35, Math.PI * 1.30),
        hairMat
      );
      baseBack.scale.set(1.06, 1.0, 1.04);
      baseBack.position.set(0, 0.090, -0.015);
      girlHeadGroup.add(baseBack);

      [-1, 1].forEach((side) => {
        const tieRibbon = new THREE.Mesh(new THREE.TorusGeometry(0.022, 0.008, 10, 18), ribbonMat);
        tieRibbon.position.set(side * 0.124, 0.134, -0.010);
        tieRibbon.rotation.y = side * 0.9;
        girlHeadGroup.add(tieRibbon);

        const twinGroup = new THREE.Group();
        twinGroup.position.set(side * 0.132, 0.128, -0.014);
        twinGroup.rotation.z = side * 0.34;
        const twinUpper = new THREE.Mesh(new THREE.SphereGeometry(0.036, 18, 18), hairMat);
        twinUpper.scale.set(0.85, 1.5, 0.85);
        twinUpper.position.y = -0.042;
        twinGroup.add(twinUpper);
        const twinLower = new THREE.Mesh(new THREE.ConeGeometry(0.034, 0.145, 14), hairMat);
        twinLower.rotation.x = Math.PI;
        twinLower.position.y = -0.118;
        twinGroup.add(twinLower);
        girlHeadGroup.add(twinGroup);
      });
    } else if (isMaleChar || customHair === 'leaf' || customHair === 'comma' || customHair === 'fluffy') {
      const shortBack = new THREE.Mesh(
        new THREE.CylinderGeometry(0.119, 0.115, 0.125, 32, 1, false, Math.PI * 0.36, Math.PI * 1.28),
        hairMat
      );
      shortBack.scale.set(1.07, 1.0, 1.04);
      shortBack.position.set(0, 0.095, -0.014);
      girlHeadGroup.add(shortBack);

      const napeCap = new THREE.Mesh(new THREE.SphereGeometry(0.108, 22, 22), hairMat);
      napeCap.scale.set(1.0, 0.88, 0.65);
      napeCap.position.set(0, 0.088, -0.064);
      girlHeadGroup.add(napeCap);

      [-1, 1].forEach((side) => {
        const sideburn = new THREE.Mesh(new THREE.ConeGeometry(0.018, 0.068, 10), hairMat);
        sideburn.scale.set(0.65, 1.0, 0.8);
        sideburn.rotation.x = Math.PI;
        sideburn.position.set(side * 0.111, 0.072, 0.036);
        girlHeadGroup.add(sideburn);
      });
    } else {
      const hairCurtain = new THREE.Mesh(
        new THREE.CylinderGeometry(0.120, 0.135, 0.175, 36, 1, false, Math.PI * 0.34, Math.PI * 1.32),
        hairMat
      );
      hairCurtain.scale.set(1.08, 1.0, 1.05);
      hairCurtain.position.set(0, 0.072, -0.014);
      girlHeadGroup.add(hairCurtain);

      const hairBackPad = new THREE.Mesh(new THREE.SphereGeometry(0.114, 24, 24), hairMat);
      hairBackPad.scale.set(1.02, 1.05, 0.68);
      hairBackPad.position.set(0, 0.062, -0.065);
      girlHeadGroup.add(hairBackPad);

      const hairCurlRimGroup = new THREE.Group();
      hairCurlRimGroup.position.set(0, -0.012, -0.014);
      const hairCurlRim = new THREE.Mesh(new THREE.TorusGeometry(0.123, 0.016, 12, 36, Math.PI * 1.34), hairMat);
      hairCurlRim.rotation.x = -Math.PI / 2;
      hairCurlRim.rotation.z = -Math.PI * 0.17;
      hairCurlRimGroup.add(hairCurlRim);
      girlHeadGroup.add(hairCurlRimGroup);

      for (let i = 0; i < 12; i++) {
        const ang = Math.PI * 0.56 + (i / 11) * Math.PI * 0.88;
        const lock = new THREE.Mesh(new THREE.ConeGeometry(0.021, 0.056, 10), hairMat);
        lock.scale.set(1.1, 1.0, 0.65);
        lock.position.set(Math.sin(ang) * 0.128, -0.004 + (i % 2) * 0.008, Math.cos(ang) * 0.124 - 0.014);
        lock.rotation.set(Math.PI + 0.15, 0, (i - 5.5) * -0.05);
        girlHeadGroup.add(lock);
      }

      [-1, 1].forEach((side) => {
        const sideLock = new THREE.Mesh(new THREE.SphereGeometry(0.032, 16, 16), hairMat);
        sideLock.scale.set(0.65, 2.38, 0.80);
        sideLock.position.set(side * 0.110, 0.054, 0.048);
        sideLock.rotation.z = side * -0.12;
        girlHeadGroup.add(sideLock);

        const curlTip = new THREE.Mesh(new THREE.SphereGeometry(0.019, 12, 12), hairMat);
        curlTip.scale.set(0.85, 1.1, 0.9);
        curlTip.position.set(side * 0.098, -0.014, 0.056);
        girlHeadGroup.add(curlTip);
      });
    }

    // Crown Ahoge (MapleStory cute top hair sprout)
    const ahoge = new THREE.Mesh(new THREE.TorusGeometry(0.025, 0.0065, 10, 20, Math.PI * 1.15), hairMat);
    ahoge.position.set(0.014, 0.236, 0.008);
    ahoge.rotation.set(0.18, 0.35, -0.45);
    girlHeadGroup.add(ahoge);

    if (customHair === 'fluffy') {
      [
        { x: -0.072, y: 0.172, z: 0.082, r: 0.028 },
        { x: -0.042, y: 0.184, z: 0.096, r: 0.030 },
        { x: -0.008, y: 0.188, z: 0.102, r: 0.032 },
        { x: 0.028, y: 0.185, z: 0.098, r: 0.030 },
        { x: 0.062, y: 0.175, z: 0.086, r: 0.028 },
        { x: -0.022, y: 0.214, z: 0.058, r: 0.034 },
        { x: 0.024, y: 0.214, z: 0.058, r: 0.034 },
      ].forEach((p) => {
        const puff = new THREE.Mesh(new THREE.SphereGeometry(p.r, 14, 14), hairMat);
        puff.scale.set(1.05, 0.92, 0.85);
        puff.position.set(p.x, p.y, p.z);
        girlHeadGroup.add(puff);
      });
    } else if (customHair === 'comma') {
      const commaCurl = new THREE.Mesh(new THREE.TorusGeometry(0.032, 0.012, 10, 20, Math.PI * 1.15), hairMat);
      commaCurl.position.set(-0.028, 0.156, 0.104);
      commaCurl.rotation.set(0.2, 0, -0.5);
      girlHeadGroup.add(commaCurl);

      [
        { x: 0.024, y: 0.159, z: 0.103, rx: 0.22, rz: 0.12, h: 0.070 },
        { x: 0.050, y: 0.154, z: 0.094, rx: 0.25, rz: 0.18, h: 0.072 },
        { x: 0.074, y: 0.146, z: 0.084, rx: 0.28, rz: 0.24, h: 0.076 },
        { x: -0.074, y: 0.148, z: 0.084, rx: 0.28, rz: -0.22, h: 0.074 },
      ].forEach((b) => {
        const bang = new THREE.Mesh(new THREE.ConeGeometry(0.021, b.h, 10), hairMat);
        bang.scale.set(1.0, 1.0, 0.55);
        bang.rotation.set(Math.PI - b.rx, 0, b.rz);
        bang.position.set(b.x, b.y, b.z);
        girlHeadGroup.add(bang);
      });
    } else {
      [
        { x: -0.084, y: 0.145, z: 0.082, rx: 0.30, rz: -0.22, h: 0.078 },
        { x: -0.064, y: 0.152, z: 0.094, rx: 0.26, rz: -0.14, h: 0.072 },
        { x: -0.042, y: 0.158, z: 0.102, rx: 0.22, rz: -0.07, h: 0.068 },
        { x: -0.019, y: 0.161, z: 0.106, rx: 0.20, rz: -0.02, h: 0.064 },
        { x: 0.003, y: 0.162, z: 0.107, rx: 0.20, rz: 0.02, h: 0.063 },
        { x: 0.024, y: 0.160, z: 0.105, rx: 0.21, rz: 0.05, h: 0.067 },
        { x: 0.045, y: 0.157, z: 0.100, rx: 0.23, rz: 0.09, h: 0.071 },
        { x: 0.066, y: 0.151, z: 0.092, rx: 0.27, rz: 0.15, h: 0.075 },
        { x: 0.085, y: 0.144, z: 0.080, rx: 0.30, rz: 0.22, h: 0.078 },
      ].forEach((b) => {
        const bang = new THREE.Mesh(new THREE.ConeGeometry(0.018, b.h, 10), hairMat);
        bang.scale.set(1.0, 1.0, 0.55);
        bang.rotation.set(Math.PI - b.rx, 0, b.rz);
        bang.position.set(b.x, b.y, b.z);
        girlHeadGroup.add(bang);
      });
    }

    // Jaunty Slanted Artist Beret + Gold Star Pin
    const beretGroup = new THREE.Group();
    beretGroup.position.set(-0.038, 0.218, -0.010);
    beretGroup.rotation.set(0.10, 0.08, 0.28);
    const beretBrim = new THREE.Mesh(new THREE.TorusGeometry(0.092, 0.013, 12, 32), beretBrimMat);
    beretBrim.rotation.x = Math.PI / 2;
    beretGroup.add(beretBrim);
    const beretDome = new THREE.Mesh(new THREE.SphereGeometry(0.112, 32, 24), beretMat);
    beretDome.scale.set(1.12, 0.44, 1.12);
    beretDome.position.y = 0.022;
    beretGroup.add(beretDome);
    const beretStem = new THREE.Mesh(new THREE.CylinderGeometry(0.005, 0.007, 0.022, 10), beretBrimMat);
    beretStem.position.set(-0.006, 0.072, -0.004);
    beretStem.rotation.z = 0.22;
    beretGroup.add(beretStem);
    const beretPin = new THREE.Mesh(new THREE.OctahedronGeometry(0.013, 0), goldMat);
    beretPin.scale.set(1.0, 1.0, 0.45);
    beretPin.position.set(-0.052, 0.018, 0.095);
    beretGroup.add(beretPin);
    girlHeadGroup.add(beretGroup);

    if (!isMaleChar) {
      const clipBase = new THREE.Mesh(new THREE.BoxGeometry(0.008, 0.006, 0.028), hairMat);
      clipBase.position.set(0.109, 0.126, 0.064);
      clipBase.rotation.set(-0.35, 0.4, 0);
      girlHeadGroup.add(clipBase);

      const pearl1 = new THREE.Mesh(new THREE.SphereGeometry(0.011, 14, 14), pearlMat);
      pearl1.position.set(0.112, 0.130, 0.070);
      girlHeadGroup.add(pearl1);

      const pearl2 = new THREE.Mesh(new THREE.SphereGeometry(0.009, 14, 14), pearlMat);
      pearl2.position.set(0.114, 0.116, 0.060);
      girlHeadGroup.add(pearl2);
    }

    // 2. Torso: Camel Cable-Knit Sweater + Collared Shirt + Bow or Necktie + Buttons & Brooch
    const torso = new THREE.Mesh(new THREE.CylinderGeometry(0.066, 0.080, 0.136, 28), sweaterMat);
    torso.scale.set(1.12, 1.0, 0.82);
    torso.position.set(0, 0.262, 0);
    girlBodyRoot.add(torso);

    const sweaterHem = new THREE.Mesh(new THREE.CylinderGeometry(0.082, 0.079, 0.024, 28), sweaterRibMat);
    sweaterHem.scale.set(1.12, 1.0, 0.82);
    sweaterHem.position.set(0, 0.192, 0);
    girlBodyRoot.add(sweaterHem);

    const shirtV = new THREE.Mesh(new THREE.ConeGeometry(0.036, 0.056, 16), whiteMat);
    shirtV.scale.set(1.1, 1.0, 0.65);
    shirtV.rotation.x = Math.PI;
    shirtV.position.set(0, 0.308, 0.036);
    girlBodyRoot.add(shirtV);

    [-1, 1].forEach((side) => {
      const collarFlap = new THREE.Mesh(new THREE.BoxGeometry(0.034, 0.012, 0.028), whiteMat);
      collarFlap.position.set(side * 0.025, 0.324, 0.044);
      collarFlap.rotation.set(0.32, side * -0.25, side * -0.35);
      girlBodyRoot.add(collarFlap);
    });

    if (isMaleChar) {
      const tieKnot = new THREE.Mesh(new THREE.BoxGeometry(0.016, 0.014, 0.010), ribbonMat);
      tieKnot.position.set(0, 0.302, 0.058);
      girlBodyRoot.add(tieKnot);
      const tieBlade = new THREE.Mesh(new THREE.BoxGeometry(0.015, 0.052, 0.006), ribbonMat);
      tieBlade.position.set(0, 0.270, 0.060);
      girlBodyRoot.add(tieBlade);
    } else {
      const bowKnot = new THREE.Mesh(new THREE.SphereGeometry(0.012, 12, 12), ribbonMat);
      bowKnot.position.set(0, 0.300, 0.058);
      girlBodyRoot.add(bowKnot);
      [-1, 1].forEach((side) => {
        const bowWing = new THREE.Mesh(new THREE.ConeGeometry(0.016, 0.032, 10), ribbonMat);
        bowWing.scale.set(0.85, 1.0, 0.45);
        bowWing.position.set(side * 0.019, 0.302, 0.056);
        bowWing.rotation.z = side * Math.PI * 0.45;
        girlBodyRoot.add(bowWing);

        const bowTail = new THREE.Mesh(new THREE.BoxGeometry(0.012, 0.030, 0.005), ribbonMat);
        bowTail.position.set(side * 0.011, 0.281, 0.059);
        bowTail.rotation.z = side * 0.22;
        girlBodyRoot.add(bowTail);
      });
    }

    [0.256, 0.232, 0.208].forEach((by, bi) => {
      const btn = new THREE.Mesh(new THREE.SphereGeometry(0.006, 10, 10), goldMat);
      btn.position.set(0, by, 0.062 + bi * 0.002);
      girlBodyRoot.add(btn);
    });
    const chestBrooch = new THREE.Mesh(new THREE.OctahedronGeometry(0.010, 0), goldMat);
    chestBrooch.scale.set(1.0, 1.0, 0.45);
    chestBrooch.position.set(-0.042, 0.284, 0.056);
    girlBodyRoot.add(chestBrooch);

    // 3. Crossbody Brown Leather Bag, Strap Rings & Plush Pom-Pom Charm
    const bagStrapGroup = new THREE.Group();
    bagStrapGroup.position.set(0.008, 0.258, 0);
    bagStrapGroup.rotation.z = -0.74;
    const bagStrap = new THREE.Mesh(new THREE.TorusGeometry(0.092, 0.0075, 10, 40), leatherMat);
    bagStrap.rotation.x = Math.PI / 2;
    bagStrap.scale.set(1.18, 0.74, 1.0);
    bagStrapGroup.add(bagStrap);
    girlBodyRoot.add(bagStrapGroup);

    const bagBody = new THREE.Mesh(new THREE.BoxGeometry(0.036, 0.064, 0.070), leatherMat);
    bagBody.position.set(0.094, 0.192, 0.006);
    girlBodyRoot.add(bagBody);

    const bagFlap = new THREE.Mesh(new THREE.BoxGeometry(0.040, 0.030, 0.072), leatherMat);
    bagFlap.position.set(0.095, 0.208, 0.006);
    girlBodyRoot.add(bagFlap);

    const bagBuckle = new THREE.Mesh(new THREE.BoxGeometry(0.010, 0.014, 0.014), goldMat);
    bagBuckle.position.set(0.114, 0.196, 0.006);
    girlBodyRoot.add(bagBuckle);

    [-0.032, 0.032].forEach((dz) => {
      const ring = new THREE.Mesh(new THREE.TorusGeometry(0.008, 0.0022, 8, 16), goldMat);
      ring.rotation.y = Math.PI / 2;
      ring.position.set(0.096, 0.224, 0.006 + dz);
      girlBodyRoot.add(ring);
    });

    const bagPom = new THREE.Mesh(new THREE.SphereGeometry(0.014, 12, 12), pomMat);
    bagPom.position.set(0.112, 0.184, 0.042);
    girlBodyRoot.add(bagPom);
    const bagCharm = new THREE.Mesh(new THREE.OctahedronGeometry(0.0085, 0), goldMat);
    bagCharm.position.set(0.114, 0.166, 0.042);
    girlBodyRoot.add(bagCharm);

    // 4. Articulated 3D Left & Right Arms
    const createArm = (side: number): THREE.Group => {
      const armPivot = new THREE.Group();
      armPivot.position.set(side * 0.092, 0.312, 0);
      armPivot.rotation.z = side * 0.18;

      const sleeve = new THREE.Mesh(new THREE.CylinderGeometry(0.023, 0.026, 0.082, 16), sweaterMat);
      sleeve.position.set(0, -0.040, 0);
      armPivot.add(sleeve);

      const cuff = new THREE.Mesh(new THREE.CylinderGeometry(0.027, 0.025, 0.015, 16), sweaterRibMat);
      cuff.position.set(0, -0.082, 0);
      armPivot.add(cuff);

      const shirtCuff = new THREE.Mesh(new THREE.CylinderGeometry(0.021, 0.021, 0.016, 16), whiteMat);
      shirtCuff.position.set(0, -0.094, 0);
      armPivot.add(shirtCuff);

      const hand = new THREE.Mesh(new THREE.SphereGeometry(0.020, 14, 14), skinMat);
      hand.position.set(0, -0.110, 0);
      armPivot.add(hand);

      girlBodyRoot.add(armPivot);
      return armPivot;
    };

    const leftArmGroup = createArm(1);
    const rightArmGroup = createArm(-1);

    // 5. Lower Garment (Female 24-Pleat Skirt vs Male Tailored Slacks Waist)
    if (isMaleChar) {
      const pantsWaist = new THREE.Mesh(new THREE.CylinderGeometry(0.078, 0.082, 0.068, 28), pantsMat);
      pantsWaist.scale.set(1.10, 1.0, 0.85);
      pantsWaist.position.set(0, 0.152, 0);
      girlBodyRoot.add(pantsWaist);

      const beltBand = new THREE.Mesh(new THREE.CylinderGeometry(0.081, 0.081, 0.014, 28), leatherMat);
      beltBand.scale.set(1.10, 1.0, 0.85);
      beltBand.position.set(0, 0.180, 0);
      girlBodyRoot.add(beltBand);

      const beltBuckle = new THREE.Mesh(new THREE.BoxGeometry(0.022, 0.014, 0.010), goldMat);
      beltBuckle.position.set(0, 0.180, 0.068);
      girlBodyRoot.add(beltBuckle);
    } else {
      const skirtBase = new THREE.Mesh(new THREE.CylinderGeometry(0.076, 0.116, 0.128, 32), skirtMat);
      skirtBase.scale.set(1.08, 1.0, 0.90);
      skirtBase.position.set(0, 0.124, 0);
      girlBodyRoot.add(skirtBase);

      for (let i = 0; i < 24; i++) {
        const a = (i / 24) * Math.PI * 2;
        const pleat = new THREE.Mesh(new THREE.BoxGeometry(0.009, 0.128, 0.008), skirtMat);
        const rMid = 0.098;
        pleat.position.set(Math.sin(a) * rMid * 1.08, 0.124, Math.cos(a) * rMid * 0.90);
        pleat.rotation.y = a;
        pleat.rotation.x = -0.26;
        girlBodyRoot.add(pleat);
      }

      const skirtStripeWhite = new THREE.Mesh(new THREE.TorusGeometry(0.114, 0.0032, 8, 36), whiteMat);
      skirtStripeWhite.rotation.x = Math.PI / 2;
      skirtStripeWhite.scale.set(1.08, 0.90, 1.0);
      skirtStripeWhite.position.set(0, 0.074, 0);
      girlBodyRoot.add(skirtStripeWhite);

      const skirtStripeGold = new THREE.Mesh(new THREE.TorusGeometry(0.116, 0.0024, 8, 36), goldMat);
      skirtStripeGold.rotation.x = Math.PI / 2;
      skirtStripeGold.scale.set(1.08, 0.90, 1.0);
      skirtStripeGold.position.set(0, 0.067, 0);
      girlBodyRoot.add(skirtStripeGold);
    }

    // 6. Articulated 3D Legs & Cognac Gold-Buckle Ankle Boots
    const createLeg = (side: number): THREE.Group => {
      const legPivot = new THREE.Group();
      legPivot.position.set(side * 0.038, 0.095, 0);

      if (isMaleChar) {
        const trouserLeg = new THREE.Mesh(new THREE.CylinderGeometry(0.030, 0.026, 0.068, 16), pantsMat);
        trouserLeg.position.set(0, 0.002, 0);
        legPivot.add(trouserLeg);
      } else {
        const thigh = new THREE.Mesh(new THREE.CylinderGeometry(0.020, 0.018, 0.052, 14), tightsMat);
        thigh.position.set(0, -0.020, 0);
        legPivot.add(thigh);

        const sockCuff = new THREE.Mesh(new THREE.TorusGeometry(0.022, 0.0065, 8, 18), whiteMat);
        sockCuff.rotation.x = Math.PI / 2;
        sockCuff.position.set(0, -0.031, 0);
        legPivot.add(sockCuff);
      }

      const bootShaft = new THREE.Mesh(new THREE.CylinderGeometry(0.023, 0.022, 0.048, 16), bootMat);
      bootShaft.position.set(0, -0.052, 0);
      legPivot.add(bootShaft);

      const bootBuckle = new THREE.Mesh(new THREE.BoxGeometry(0.006, 0.011, 0.012), goldMat);
      bootBuckle.position.set(side * 0.023, -0.046, 0.004);
      legPivot.add(bootBuckle);

      [-0.052, -0.062].forEach((ly) => {
        const lace = new THREE.Mesh(new THREE.BoxGeometry(0.016, 0.003, 0.006), whiteMat);
        lace.position.set(0, ly, 0.022);
        legPivot.add(lace);
      });

      const bootFoot = new THREE.Mesh(new THREE.BoxGeometry(0.042, 0.022, 0.056), bootMat);
      bootFoot.position.set(0, -0.079, 0.010);
      legPivot.add(bootFoot);

      const bootToe = new THREE.Mesh(new THREE.SphereGeometry(0.021, 14, 14), bootMat);
      bootToe.scale.set(1.0, 0.65, 1.0);
      bootToe.position.set(0, -0.078, 0.036);
      legPivot.add(bootToe);

      const bootSole = new THREE.Mesh(new THREE.BoxGeometry(0.045, 0.010, 0.074), soleMat);
      bootSole.position.set(0, -0.090, 0.014);
      legPivot.add(bootSole);

      girlBodyRoot.add(legPivot);
      return legPivot;
    };

    const leftLegGroup = createLeg(1);
    const rightLegGroup = createLeg(-1);

    // MapleStory-Style Dark Translucent Gold-Trimmed Nametag above head
    const tagCanvas = document.createElement('canvas');
    tagCanvas.width = 256;
    tagCanvas.height = 64;
    const tagCtx = tagCanvas.getContext('2d')!;
    tagCtx.fillStyle = 'rgba(20, 16, 24, 0.84)';
    tagCtx.roundRect(10, 10, 236, 44, 18);
    tagCtx.fill();
    tagCtx.strokeStyle = '#fbbf24';
    tagCtx.lineWidth = 3.5;
    tagCtx.stroke();
    tagCtx.fillStyle = '#fffbeb';
    tagCtx.font = 'bold 22px sans-serif';
    tagCtx.textAlign = 'center';
    tagCtx.textBaseline = 'middle';
    tagCtx.fillText('🍁 ' + (user?.nickname || '관람객'), 128, 32);

    const tagTex = new THREE.CanvasTexture(tagCanvas);
    const tagMesh = new THREE.Mesh(
      new THREE.PlaneGeometry(0.42, 0.105),
      new THREE.MeshBasicMaterial({ map: tagTex, transparent: true, side: THREE.DoubleSide })
    );
    tagMesh.position.set(0, 0.72, 0);
    characterGroup.add(tagMesh);

    // Overhead Speech Bubble (visible for 2.5s when user sends chat)
    const speechCanvas = document.createElement('canvas');
    speechCanvas.width = 512;
    speechCanvas.height = 180;
    const speechTex = new THREE.CanvasTexture(speechCanvas);
    const charSpeechBubbleMesh = new THREE.Mesh(
      new THREE.PlaneGeometry(0.76, 0.27),
      new THREE.MeshBasicMaterial({
        map: speechTex,
        transparent: true,
        side: THREE.DoubleSide,
        depthTest: false,
      })
    );
    charSpeechBubbleMesh.position.set(0, 0.94, 0);
    charSpeechBubbleMesh.visible = false;
    charSpeechBubbleMesh.renderOrder = 999;
    characterGroup.add(charSpeechBubbleMesh);

    let speechTimer: ReturnType<typeof setTimeout> | null = null;
    showSpeechBubbleRef.current = (text: string) => {
      const sCtx = speechCanvas.getContext('2d');
      if (!sCtx) return;
      sCtx.clearRect(0, 0, 512, 180);

      // Rounded speech pill + pointer tail
      sCtx.fillStyle = '#fffdf9';
      sCtx.beginPath();
      sCtx.roundRect(14, 10, 484, 132, 34);
      sCtx.fill();
      sCtx.strokeStyle = '#7c4f24';
      sCtx.lineWidth = 6;
      sCtx.stroke();

      sCtx.beginPath();
      sCtx.moveTo(234, 139);
      sCtx.lineTo(256, 172);
      sCtx.lineTo(278, 139);
      sCtx.closePath();
      sCtx.fillStyle = '#fffdf9';
      sCtx.fill();
      sCtx.beginPath();
      sCtx.moveTo(232, 141);
      sCtx.lineTo(256, 172);
      sCtx.lineTo(280, 141);
      sCtx.strokeStyle = '#7c4f24';
      sCtx.lineWidth = 6;
      sCtx.lineJoin = 'round';
      sCtx.stroke();

      // Word/char wrap up to 2 lines with "닉네임: 대화"
      sCtx.fillStyle = '#292524';
      sCtx.textAlign = 'center';
      sCtx.textBaseline = 'middle';
      const nick = user?.nickname || '관람객';
      const displayMsg = `${nick}: ${text}`;
      const maxW = 436;
      sCtx.font = 'bold 26px sans-serif';
      let lines: string[] = [];
      if (sCtx.measureText(displayMsg).width <= maxW) {
        lines = [displayMsg];
      } else {
        sCtx.font = 'bold 22px sans-serif';
        let cur = '';
        for (let i = 0; i < displayMsg.length; i++) {
          const next = cur + displayMsg[i];
          if (sCtx.measureText(next).width > maxW && cur.length > 0) {
            lines.push(cur);
            cur = displayMsg[i];
            if (lines.length === 1) {
              const rest = displayMsg.slice(i);
              let trimmedRest = rest;
              while (sCtx.measureText(trimmedRest).width > maxW && trimmedRest.length > 1) {
                trimmedRest = trimmedRest.slice(0, -1);
              }
              if (trimmedRest.length < rest.length) {
                trimmedRest = trimmedRest.slice(0, -1) + '…';
              }
              lines.push(trimmedRest);
              cur = '';
              break;
            }
          } else {
            cur = next;
          }
        }
        if (cur && lines.length < 2) lines.push(cur);
      }

      if (lines.length === 1) {
        sCtx.fillText(lines[0], 256, 76);
      } else {
        sCtx.fillText(lines[0], 256, 56);
        sCtx.fillText(lines[1], 256, 98);
      }

      speechTex.needsUpdate = true;
      charSpeechBubbleMesh.visible = true;
      if (speechTimer) clearTimeout(speechTimer);
      speechTimer = setTimeout(() => {
        charSpeechBubbleMesh.visible = false;
      }, 2500);
    };

    // 7. True 360° 3D Smiling Calico Cat Companion
    const catGroup = new THREE.Group();
    catGroup.position.set(0.24, 0, -0.02);
    characterGroup.add(catGroup);

    const catShadow = new THREE.Mesh(
      new THREE.PlaneGeometry(0.20, 0.12),
      new THREE.MeshBasicMaterial({ map: new THREE.CanvasTexture(shCanvas), transparent: true, depthWrite: false })
    );
    catShadow.rotation.x = -Math.PI / 2;
    catShadow.position.y = 0.008;
    catGroup.add(catShadow);

    const catBodyRoot = new THREE.Group();
    catGroup.add(catBodyRoot);

    const catOrangeMat = new THREE.MeshStandardMaterial({ color: 0xea580c, roughness: 0.72 });
    const catBrownMat = new THREE.MeshStandardMaterial({ color: 0x78350f, roughness: 0.75 });
    const pinkMat = new THREE.MeshStandardMaterial({ color: 0xfda4af, roughness: 0.7 });
    const redCollarMat = new THREE.MeshStandardMaterial({ color: 0xef4444, roughness: 0.45 });
    const catFaceMat = new THREE.MeshStandardMaterial({ map: createCatFaceTexture(), roughness: 0.72 });

    const catTorso = new THREE.Mesh(new THREE.SphereGeometry(0.052, 24, 24), whiteMat);
    catTorso.scale.set(0.95, 1.0, 1.15);
    catTorso.position.set(0, 0.070, -0.015);
    catBodyRoot.add(catTorso);

    const catSpotBack = new THREE.Mesh(new THREE.SphereGeometry(0.026, 16, 16), catBrownMat);
    catSpotBack.scale.set(1.1, 0.5, 1.2);
    catSpotBack.position.set(-0.018, 0.108, -0.036);
    catBodyRoot.add(catSpotBack);

    const catSpotSide = new THREE.Mesh(new THREE.SphereGeometry(0.024, 16, 16), catOrangeMat);
    catSpotSide.scale.set(0.55, 0.9, 1.0);
    catSpotSide.position.set(0.034, 0.072, -0.025);
    catBodyRoot.add(catSpotSide);

    const catCollar = new THREE.Mesh(new THREE.TorusGeometry(0.040, 0.007, 10, 24), redCollarMat);
    catCollar.rotation.x = Math.PI / 2;
    catCollar.position.set(0, 0.106, 0.016);
    catBodyRoot.add(catCollar);

    const catBell = new THREE.Mesh(new THREE.SphereGeometry(0.009, 12, 12), goldMat);
    catBell.position.set(0, 0.100, 0.056);
    catBodyRoot.add(catBell);

    const catHead = new THREE.Mesh(new THREE.SphereGeometry(0.058, 32, 32), catFaceMat);
    catHead.scale.set(1.12, 0.94, 0.98);
    catHead.position.set(0, 0.145, 0.026);
    catHead.rotation.y = -Math.PI / 2;
    catBodyRoot.add(catHead);

    [-1, 1].forEach((side) => {
      const ear = new THREE.Mesh(new THREE.ConeGeometry(0.020, 0.040, 12), side < 0 ? whiteMat : catOrangeMat);
      ear.position.set(side * 0.038, 0.194, 0.022);
      ear.rotation.z = side * -0.24;
      catBodyRoot.add(ear);

      const innerEar = new THREE.Mesh(new THREE.ConeGeometry(0.011, 0.024, 10), pinkMat);
      innerEar.position.set(side * 0.038, 0.191, 0.029);
      innerEar.rotation.z = side * -0.24;
      catBodyRoot.add(innerEar);
    });

    const catPaws: THREE.Mesh[] = [
      [0.025, 0.018],
      [-0.025, 0.018],
      [0.026, -0.044],
      [-0.026, -0.044],
    ].map(([px, pz]) => {
      const paw = new THREE.Mesh(new THREE.CylinderGeometry(0.012, 0.013, 0.036, 12), whiteMat);
      paw.position.set(px, 0.018, pz);
      catBodyRoot.add(paw);
      return paw;
    });

    const catTailPivot = new THREE.Group();
    catTailPivot.position.set(0, 0.068, -0.070);
    catBodyRoot.add(catTailPivot);

    const tailSeg1 = new THREE.Mesh(new THREE.CylinderGeometry(0.008, 0.010, 0.048, 10), catOrangeMat);
    tailSeg1.position.set(0, 0.020, -0.012);
    tailSeg1.rotation.x = -0.55;
    catTailPivot.add(tailSeg1);

    const tailTip = new THREE.Mesh(new THREE.SphereGeometry(0.011, 12, 12), catBrownMat);
    tailTip.position.set(0, 0.044, -0.026);
    catTailPivot.add(tailTip);

    characterGroup.position.set(charPosRef.current.x, 0, charPosRef.current.z);
    characterGroup.rotation.y = charPosRef.current.angle;
    scene.add(characterGroup);

    // 7. Hang Large Artworks on Walls (Only in artist galleries, never in user rooms, village cafe, or plaza)
    if (!isUserRoom && !isCafe && !isPlaza && Array.isArray(artist.artworks)) {
      const textureLoader = new THREE.TextureLoader();

      artist.artworks.forEach((art) => {
        let pos = new THREE.Vector3(0, 1.7, 0);
        let rotY = 0;

        if (art.wall === 'north') {
          pos.set(art.wallPosition * (GW * 0.35), 1.7, -GD / 2 + 0.03);
          rotY = 0;
        } else if (art.wall === 'east') {
          pos.set(GW / 2 - 0.03, 1.7, art.wallPosition * (GD * 0.35));
          rotY = -Math.PI / 2;
        } else if (art.wall === 'west') {
          pos.set(-GW / 2 + 0.03, 1.7, art.wallPosition * (GD * 0.35));
          rotY = Math.PI / 2;
        }

        const frameGeo = new THREE.BoxGeometry(art.widthMeter + 0.1, art.heightMeter + 0.1, 0.04);
        const frameMat = new THREE.MeshStandardMaterial({ color: 0x2b1d0c, roughness: 0.5 });
        const frameMesh = new THREE.Mesh(frameGeo, frameMat);
        frameMesh.position.copy(pos);
        frameMesh.rotation.y = rotY;
        scene.add(frameMesh);

        const canvasGeo = new THREE.PlaneGeometry(art.widthMeter, art.heightMeter);
        const canvasMat = new THREE.MeshStandardMaterial({ color: 0xf4f4f5 });
        textureLoader.load(art.imageUrl, (loadedTex) => {
          canvasMat.map = loadedTex;
          canvasMat.needsUpdate = true;
        });

        const canvasMesh = new THREE.Mesh(canvasGeo, canvasMat);
        const offset = new THREE.Vector3(0, 0, 0.022).applyAxisAngle(new THREE.Vector3(0, 1, 0), rotY);
        canvasMesh.position.copy(pos).add(offset);
        canvasMesh.rotation.y = rotY;
        scene.add(canvasMesh);

        clickableObjectsRef.current.push({
          mesh: canvasMesh,
          type: 'artwork',
          data: art,
        });
      });
    }

    // 8. Place True 360° 3D Sculpted Sponsored Props on Floor (bouquet, pot, coffee, paint)
    const createLatteArtTexture = (): THREE.CanvasTexture => {
      const cv = document.createElement('canvas');
      cv.width = 256;
      cv.height = 256;
      const lCtx = cv.getContext('2d')!;
      lCtx.fillStyle = '#5c2d14';
      lCtx.fillRect(0, 0, 256, 256);

      const crema = lCtx.createRadialGradient(128, 128, 18, 128, 128, 118);
      crema.addColorStop(0, '#c2783a');
      crema.addColorStop(0.75, '#92400e');
      crema.addColorStop(1, '#451a03');
      lCtx.fillStyle = crema;
      lCtx.beginPath();
      lCtx.arc(128, 128, 120, 0, Math.PI * 2);
      lCtx.fill();

      // White milk-foam heart latte art
      lCtx.fillStyle = '#fffbeb';
      lCtx.beginPath();
      lCtx.moveTo(128, 178);
      lCtx.bezierCurveTo(64, 134, 72, 74, 112, 82);
      lCtx.bezierCurveTo(124, 85, 128, 98, 128, 102);
      lCtx.bezierCurveTo(128, 98, 132, 85, 144, 82);
      lCtx.bezierCurveTo(184, 74, 192, 134, 128, 178);
      lCtx.fill();

      const tex = new THREE.CanvasTexture(cv);
      tex.colorSpace = THREE.SRGBColorSpace;
      tex.needsUpdate = true;
      return tex;
    };

    const latteArtTex = createLatteArtTexture();

    const createDetailed3DSponsorProp = (propType: string): THREE.Group => {
      const model = new THREE.Group();

      if (propType === 'coffee') {
        const porcelainMat = new THREE.MeshStandardMaterial({ color: 0xfafaf9, roughness: 0.25 });
        const saucerRimMat = new THREE.MeshStandardMaterial({ color: 0xe7e5e4, roughness: 0.3 });
        const ceramicBrownMat = new THREE.MeshStandardMaterial({ color: 0x92400e, roughness: 0.35 });
        const cookieMat = new THREE.MeshStandardMaterial({ color: 0xd97706, roughness: 0.78 });
        const chipMat = new THREE.MeshStandardMaterial({ color: 0x451a03, roughness: 0.7 });
        const steamMat = new THREE.MeshStandardMaterial({ color: 0xffffff, transparent: true, opacity: 0.42, roughness: 0.9 });

        const saucer = new THREE.Mesh(new THREE.CylinderGeometry(0.118, 0.088, 0.015, 28), porcelainMat);
        saucer.position.y = 0.008;
        model.add(saucer);

        const saucerRing = new THREE.Mesh(new THREE.TorusGeometry(0.062, 0.004, 8, 24), saucerRimMat);
        saucerRing.rotation.x = Math.PI / 2;
        saucerRing.position.y = 0.016;
        model.add(saucerRing);

        const mug = new THREE.Mesh(new THREE.CylinderGeometry(0.068, 0.056, 0.122, 28), porcelainMat);
        mug.position.y = 0.074;
        model.add(mug);

        const mugLip = new THREE.Mesh(new THREE.TorusGeometry(0.068, 0.004, 8, 28), saucerRimMat);
        mugLip.rotation.x = Math.PI / 2;
        mugLip.position.y = 0.135;
        model.add(mugLip);

        const handle = new THREE.Mesh(new THREE.TorusGeometry(0.032, 0.0085, 10, 20), porcelainMat);
        handle.position.set(0.064, 0.076, 0);
        model.add(handle);

        [-0.008, 0.008].forEach((hx) => {
          const hTop = new THREE.Mesh(new THREE.SphereGeometry(0.009, 10, 10), ceramicBrownMat);
          hTop.position.set(hx, 0.076, 0.061);
          model.add(hTop);
        });
        const hTip = new THREE.Mesh(new THREE.ConeGeometry(0.014, 0.018, 10), ceramicBrownMat);
        hTip.rotation.x = Math.PI;
        hTip.position.set(0, 0.066, 0.061);
        model.add(hTip);

        const latteTop = new THREE.Mesh(
          new THREE.CircleGeometry(0.063, 24),
          new THREE.MeshBasicMaterial({ map: latteArtTex })
        );
        latteTop.rotation.x = -Math.PI / 2;
        latteTop.position.y = 0.136;
        model.add(latteTop);

        const cookie = new THREE.Mesh(new THREE.CylinderGeometry(0.026, 0.026, 0.011, 16), cookieMat);
        cookie.position.set(-0.078, 0.020, 0.044);
        cookie.rotation.z = -0.15;
        model.add(cookie);

        [
          [-0.084, 0.025, 0.040],
          [-0.072, 0.026, 0.050],
        ].forEach(([cx, cy, cz]) => {
          const chip = new THREE.Mesh(new THREE.SphereGeometry(0.004, 6, 6), chipMat);
          chip.position.set(cx, cy, cz);
          model.add(chip);
        });

        [
          { y: 0.178, r: 0.014, x: -0.014 },
          { y: 0.214, r: 0.011, x: 0.012 },
          { y: 0.246, r: 0.009, x: -0.006 },
        ].forEach((st) => {
          const puff = new THREE.Mesh(new THREE.SphereGeometry(st.r, 12, 12), steamMat);
          puff.position.set(st.x, st.y, 0);
          model.add(puff);
        });
      } else if (propType === 'pot') {
        const clayDarkMat = new THREE.MeshStandardMaterial({ color: 0x9a3412, roughness: 0.78 });
        const clayMat = new THREE.MeshStandardMaterial({ color: 0xc2410c, roughness: 0.74 });
        const clayRimMat = new THREE.MeshStandardMaterial({ color: 0xea580c, roughness: 0.68 });
        const soilMat = new THREE.MeshStandardMaterial({ color: 0x3e2723, roughness: 0.95 });
        const stemMat = new THREE.MeshStandardMaterial({ color: 0x15803d, roughness: 0.7 });
        const leafMats = [
          new THREE.MeshStandardMaterial({ color: 0x16a34a, roughness: 0.55 }),
          new THREE.MeshStandardMaterial({ color: 0x22c55e, roughness: 0.55 }),
          new THREE.MeshStandardMaterial({ color: 0x4ade80, roughness: 0.55 }),
        ];

        const saucer = new THREE.Mesh(new THREE.CylinderGeometry(0.098, 0.084, 0.018, 24), clayDarkMat);
        saucer.position.y = 0.009;
        model.add(saucer);

        const potBody = new THREE.Mesh(new THREE.CylinderGeometry(0.088, 0.062, 0.132, 24), clayMat);
        potBody.position.y = 0.084;
        model.add(potBody);

        const potRim = new THREE.Mesh(new THREE.CylinderGeometry(0.098, 0.092, 0.028, 24), clayRimMat);
        potRim.position.y = 0.155;
        model.add(potRim);

        const soil = new THREE.Mesh(new THREE.CylinderGeometry(0.085, 0.085, 0.008, 20), soilMat);
        soil.position.y = 0.170;
        model.add(soil);

        [
          { a: 0.0, pitch: 0.58, h: 0.125, s: 1.0, m: 0 },
          { a: 1.05, pitch: 0.65, h: 0.115, s: 0.9, m: 1 },
          { a: 2.15, pitch: 0.52, h: 0.130, s: 1.05, m: 0 },
          { a: 3.25, pitch: 0.62, h: 0.115, s: 0.9, m: 2 },
          { a: 4.30, pitch: 0.54, h: 0.125, s: 1.0, m: 1 },
          { a: 5.30, pitch: 0.68, h: 0.105, s: 0.85, m: 2 },
        ].forEach((lf) => {
          const leafPivot = new THREE.Group();
          leafPivot.position.set(0, 0.168, 0);
          leafPivot.rotation.y = lf.a;

          const stem = new THREE.Mesh(new THREE.CylinderGeometry(0.005, 0.007, lf.h, 8), stemMat);
          stem.position.set(0, lf.h * 0.45, lf.h * 0.25);
          stem.rotation.x = 0.42;
          leafPivot.add(stem);

          const leafBlade = new THREE.Mesh(new THREE.SphereGeometry(0.052 * lf.s, 14, 14), leafMats[lf.m]);
          leafBlade.scale.set(1.05, 0.14, 1.38);
          leafBlade.position.set(0, lf.h * 0.92, lf.h * 0.68);
          leafBlade.rotation.x = lf.pitch;
          leafPivot.add(leafBlade);

          model.add(leafPivot);
        });

        const flowerStem = new THREE.Mesh(new THREE.CylinderGeometry(0.004, 0.005, 0.14, 8), stemMat);
        flowerStem.position.set(0, 0.23, 0);
        model.add(flowerStem);
        const budWhite = new THREE.Mesh(
          new THREE.SphereGeometry(0.018, 12, 12),
          new THREE.MeshStandardMaterial({ color: 0xffffff, roughness: 0.4 })
        );
        budWhite.position.set(0, 0.305, 0);
        model.add(budWhite);
      } else if (propType === 'paint') {
        const standMat = new THREE.MeshStandardMaterial({ color: 0x855328, roughness: 0.72 });
        const birchMat = new THREE.MeshStandardMaterial({ color: 0xdeb887, roughness: 0.65 });
        const ferruleMat = new THREE.MeshStandardMaterial({ color: 0xcbd5e1, metalness: 0.8, roughness: 0.25 });
        const brushWoodMat = new THREE.MeshStandardMaterial({ color: 0x9a3412, roughness: 0.55 });
        const blueMat = new THREE.MeshStandardMaterial({ color: 0x2563eb, roughness: 0.4 });
        const goldMat = new THREE.MeshStandardMaterial({ color: 0xfacc15, metalness: 0.7, roughness: 0.25 });
        const whiteMat = new THREE.MeshStandardMaterial({ color: 0xf8fafc, roughness: 0.35 });

        const stand = new THREE.Mesh(new THREE.BoxGeometry(0.12, 0.045, 0.08), standMat);
        stand.position.set(0, 0.022, -0.025);
        model.add(stand);

        const palettePivot = new THREE.Group();
        palettePivot.position.set(0, 0.125, 0);
        palettePivot.rotation.x = 0.58;
        model.add(palettePivot);

        const paletteBoard = new THREE.Mesh(new THREE.CylinderGeometry(0.125, 0.125, 0.014, 28), birchMat);
        paletteBoard.scale.set(1.22, 1.0, 0.90);
        palettePivot.add(paletteBoard);

        const thumbHole = new THREE.Mesh(
          new THREE.CylinderGeometry(0.019, 0.019, 0.016, 16),
          new THREE.MeshStandardMaterial({ color: 0xd4d4d8, roughness: 0.5 })
        );
        thumbHole.position.set(-0.072, 0.001, 0.045);
        palettePivot.add(thumbHole);

        [
          { x: -0.082, z: -0.032, col: 0xef4444 },
          { x: -0.036, z: -0.074, col: 0xfacc15 },
          { x: 0.026, z: -0.078, col: 0x22c55e },
          { x: 0.082, z: -0.044, col: 0x3b82f6 },
          { x: 0.095, z: 0.014, col: 0xa855f7 },
          { x: 0.048, z: 0.062, col: 0xf97316 },
        ].forEach((d) => {
          const dab = new THREE.Mesh(
            new THREE.SphereGeometry(0.018, 14, 14),
            new THREE.MeshStandardMaterial({ color: d.col, roughness: 0.22, metalness: 0.05 })
          );
          dab.scale.set(1.1, 0.52, 1.1);
          dab.position.set(d.x, 0.011, d.z);
          palettePivot.add(dab);
        });

        [
          { rz: 0.62, ry: 0.35, tipCol: 0x3b82f6, yOff: 0.018 },
          { rz: -0.68, ry: -0.25, tipCol: 0xef4444, yOff: 0.028 },
        ].forEach((br) => {
          const brush = new THREE.Group();
          brush.position.set(0, br.yOff, 0);
          brush.rotation.set(Math.PI / 2, br.ry, br.rz);

          const bShaft = new THREE.Mesh(new THREE.CylinderGeometry(0.006, 0.008, 0.21, 10), brushWoodMat);
          brush.add(bShaft);
          const bFerrule = new THREE.Mesh(new THREE.CylinderGeometry(0.0085, 0.0085, 0.026, 10), ferruleMat);
          bFerrule.position.y = 0.115;
          brush.add(bFerrule);
          const bTip = new THREE.Mesh(
            new THREE.ConeGeometry(0.010, 0.032, 10),
            new THREE.MeshStandardMaterial({ color: br.tipCol, roughness: 0.45 })
          );
          bTip.position.y = 0.144;
          brush.add(bTip);

          palettePivot.add(brush);
        });

        const tubePivot = new THREE.Group();
        tubePivot.position.set(0.055, 0.016, 0.095);
        tubePivot.rotation.set(Math.PI / 2, 0, 0.55);
        const tubeBody = new THREE.Mesh(new THREE.CylinderGeometry(0.012, 0.015, 0.075, 12), whiteMat);
        tubePivot.add(tubeBody);
        const tubeBand = new THREE.Mesh(new THREE.CylinderGeometry(0.0135, 0.0145, 0.032, 12), blueMat);
        tubePivot.add(tubeBand);
        const tubeCap = new THREE.Mesh(new THREE.CylinderGeometry(0.008, 0.008, 0.014, 10), goldMat);
        tubeCap.position.y = 0.044;
        tubePivot.add(tubeCap);
        model.add(tubePivot);
      } else {
        // 'bouquet' (3D 축하의 꽃다발)
        const stemMat = new THREE.MeshStandardMaterial({ color: 0x15803d, roughness: 0.75 });
        const kraftMat = new THREE.MeshStandardMaterial({ color: 0xc8925a, roughness: 0.8, side: THREE.DoubleSide });
        const laceMat = new THREE.MeshStandardMaterial({ color: 0xffffff, roughness: 0.75, side: THREE.DoubleSide });
        const ribbonMat = new THREE.MeshStandardMaterial({ color: 0xe11d48, roughness: 0.35 });
        const crimsonMat = new THREE.MeshStandardMaterial({ color: 0xbe123c, roughness: 0.45 });
        const roseMat = new THREE.MeshStandardMaterial({ color: 0xf43f5e, roughness: 0.45 });
        const pinkMat = new THREE.MeshStandardMaterial({ color: 0xf472b6, roughness: 0.45 });
        const yellowMat = new THREE.MeshStandardMaterial({ color: 0xfacc15, roughness: 0.4 });
        const lavenderMat = new THREE.MeshStandardMaterial({ color: 0x7c3aed, roughness: 0.6 });
        const leafMat = new THREE.MeshStandardMaterial({ color: 0x22c55e, roughness: 0.6 });

        const stems = new THREE.Mesh(new THREE.CylinderGeometry(0.022, 0.025, 0.06, 12), stemMat);
        stems.position.y = 0.03;
        model.add(stems);

        const kraftCone = new THREE.Mesh(new THREE.CylinderGeometry(0.115, 0.032, 0.21, 24, 1, true), kraftMat);
        kraftCone.position.y = 0.145;
        model.add(kraftCone);

        const laceCone = new THREE.Mesh(new THREE.CylinderGeometry(0.110, 0.038, 0.195, 20, 1, true), laceMat);
        laceCone.position.y = 0.156;
        model.add(laceCone);

        const waist = new THREE.Mesh(new THREE.TorusGeometry(0.048, 0.010, 10, 24), ribbonMat);
        waist.rotation.x = Math.PI / 2;
        waist.position.y = 0.088;
        model.add(waist);

        [-1, 1].forEach((side) => {
          const loop = new THREE.Mesh(new THREE.TorusGeometry(0.021, 0.006, 8, 16), ribbonMat);
          loop.position.set(side * 0.024, 0.088, 0.050);
          loop.rotation.z = side * 0.3;
          model.add(loop);

          const tail = new THREE.Mesh(new THREE.BoxGeometry(0.013, 0.064, 0.006), ribbonMat);
          tail.position.set(side * 0.016, 0.056, 0.052);
          tail.rotation.z = side * 0.28;
          model.add(tail);
        });

        // Hero Crimson Center Rose + Pink/Yellow Blooms + Lavender + Eucalyptus Leaves
        const heroRose = new THREE.Mesh(new THREE.SphereGeometry(0.042, 16, 16), crimsonMat);
        heroRose.position.set(0, 0.258, 0);
        model.add(heroRose);
        const heroInner = new THREE.Mesh(new THREE.SphereGeometry(0.026, 12, 12), roseMat);
        heroInner.position.set(0, 0.278, 0.010);
        model.add(heroInner);

        [
          { x: -0.056, y: 0.238, z: 0.026, mat: pinkMat, r: 0.034 },
          { x: 0.058, y: 0.236, z: 0.024, mat: yellowMat, r: 0.033 },
          { x: -0.042, y: 0.235, z: -0.048, mat: yellowMat, r: 0.031 },
          { x: 0.044, y: 0.238, z: -0.046, mat: pinkMat, r: 0.033 },
          { x: 0, y: 0.228, z: 0.062, mat: roseMat, r: 0.030 },
        ].forEach((fl) => {
          const bloom = new THREE.Mesh(new THREE.SphereGeometry(fl.r, 14, 14), fl.mat);
          bloom.position.set(fl.x, fl.y, fl.z);
          model.add(bloom);
        });

        [-0.034, 0.034].forEach((lx) => {
          const lav = new THREE.Mesh(new THREE.CylinderGeometry(0.009, 0.013, 0.075, 10), lavenderMat);
          lav.position.set(lx, 0.292, -0.025);
          lav.rotation.z = lx > 0 ? -0.18 : 0.18;
          model.add(lav);
        });

        for (let i = 0; i < 6; i++) {
          const a = (i / 6) * Math.PI * 2;
          const euc = new THREE.Mesh(new THREE.SphereGeometry(0.030, 10, 10), i % 2 === 0 ? stemMat : leafMat);
          euc.scale.set(0.9, 0.25, 1.4);
          euc.position.set(Math.sin(a) * 0.095, 0.225, Math.cos(a) * 0.095);
          euc.rotation.y = a;
          euc.rotation.x = 0.45;
          model.add(euc);
        }
      }

      if (propType === 'postit') {
        // Re-build with cute 3D wooden easel stand + colorful sticky-notes board (10P)
        while (model.children.length > 0) model.remove(model.children[0]);
        const woodMat = new THREE.MeshStandardMaterial({ color: 0x855328, roughness: 0.72 });
        const corkMat = new THREE.MeshStandardMaterial({ color: 0xd4a373, roughness: 0.9 });
        const notePinkMat = new THREE.MeshStandardMaterial({ color: 0xfbcfe8, roughness: 0.65 });
        const pinRedMat = new THREE.MeshStandardMaterial({ color: 0xe11d48, roughness: 0.35 });

        const base = new THREE.Mesh(new THREE.BoxGeometry(0.16, 0.018, 0.09), woodMat);
        base.position.set(0, 0.009, 0);
        model.add(base);

        const easelPivot = new THREE.Group();
        easelPivot.position.set(0, 0.11, 0);
        easelPivot.rotation.x = -0.22;
        model.add(easelPivot);

        const board = new THREE.Mesh(new THREE.BoxGeometry(0.17, 0.17, 0.014), corkMat);
        easelPivot.add(board);

        const noteCv = document.createElement('canvas');
        noteCv.width = 128;
        noteCv.height = 128;
        const nCtx = noteCv.getContext('2d')!;
        nCtx.fillStyle = '#fef08a';
        nCtx.fillRect(0, 0, 128, 128);
        nCtx.strokeStyle = 'rgba(202, 138, 4, 0.28)';
        nCtx.lineWidth = 2;
        for (let y = 34; y <= 106; y += 18) {
          nCtx.beginPath();
          nCtx.moveTo(16, y);
          nCtx.lineTo(112, y);
          nCtx.stroke();
        }
        nCtx.fillStyle = '#e11d48';
        nCtx.font = 'bold 28px sans-serif';
        nCtx.textAlign = 'center';
        nCtx.fillText('♥', 64, 62);
        const noteTex = new THREE.CanvasTexture(noteCv);
        noteTex.colorSpace = THREE.SRGBColorSpace;

        const mainNote = new THREE.Mesh(
          new THREE.BoxGeometry(0.105, 0.105, 0.006),
          new THREE.MeshStandardMaterial({ map: noteTex, roughness: 0.7 })
        );
        mainNote.position.set(-0.014, 0.008, 0.010);
        mainNote.rotation.z = 0.07;
        easelPivot.add(mainNote);

        const sideNote = new THREE.Mesh(new THREE.BoxGeometry(0.068, 0.068, 0.004), notePinkMat);
        sideNote.position.set(0.036, -0.026, 0.008);
        sideNote.rotation.z = -0.14;
        easelPivot.add(sideNote);

        const pushPin = new THREE.Mesh(new THREE.SphereGeometry(0.010, 12, 12), pinRedMat);
        pushPin.position.set(-0.014, 0.052, 0.016);
        easelPivot.add(pushPin);
      } else if (propType === 'wreath') {
        // Replace fallback with Grand Standing Congratulatory Wreath (~1.05m tall, much larger than other items!)
        while (model.children.length > 0) model.remove(model.children[0]);
        const woodStandMat = new THREE.MeshStandardMaterial({ color: 0x5c3714, roughness: 0.7 });
        const foliageMat = new THREE.MeshStandardMaterial({ color: 0x15803d, roughness: 0.75 });
        const leafBrightMat = new THREE.MeshStandardMaterial({ color: 0x22c55e, roughness: 0.65 });
        const goldAccentMat = new THREE.MeshStandardMaterial({ color: 0xfbbf24, metalness: 0.75, roughness: 0.25 });
        const satinRedMat = new THREE.MeshStandardMaterial({ color: 0xe11d48, roughness: 0.35 });
        const bloomMats = [
          new THREE.MeshStandardMaterial({ color: 0xf43f5e, roughness: 0.45 }),
          new THREE.MeshStandardMaterial({ color: 0xf472b6, roughness: 0.45 }),
          new THREE.MeshStandardMaterial({ color: 0xfacc15, roughness: 0.4 }),
          new THREE.MeshStandardMaterial({ color: 0xffffff, roughness: 0.45 }),
          new THREE.MeshStandardMaterial({ color: 0xfb923c, roughness: 0.45 }),
        ];

        // 3-legged A-frame easel stand (~0.98m tall)
        [
          { x: -0.17, z: 0.08, rz: -0.18, rx: 0.14 },
          { x: 0.17, z: 0.08, rz: 0.18, rx: 0.14 },
          { x: 0, z: -0.16, rz: 0, rx: -0.26 },
        ].forEach((leg) => {
          const legMesh = new THREE.Mesh(new THREE.CylinderGeometry(0.015, 0.018, 0.96, 10), woodStandMat);
          legMesh.position.set(leg.x * 0.55, 0.47, leg.z * 0.55);
          legMesh.rotation.set(leg.rx, 0, leg.rz);
          model.add(legMesh);
        });

        const crossBar = new THREE.Mesh(new THREE.CylinderGeometry(0.012, 0.012, 0.34, 10), goldAccentMat);
        crossBar.rotation.z = Math.PI / 2;
        crossBar.position.set(0, 0.32, 0.03);
        model.add(crossBar);

        // Large Lower Floral Wreath Ring
        const lowerRing = new THREE.Mesh(new THREE.TorusGeometry(0.24, 0.056, 14, 32), foliageMat);
        lowerRing.position.set(0, 0.60, 0.02);
        model.add(lowerRing);

        for (let i = 0; i < 16; i++) {
          const a = (i / 16) * Math.PI * 2;
          const bloom = new THREE.Mesh(new THREE.SphereGeometry(0.044, 12, 12), bloomMats[i % bloomMats.length]);
          bloom.position.set(Math.cos(a) * 0.24, 0.60 + Math.sin(a) * 0.24, 0.052 + (i % 2) * 0.014);
          model.add(bloom);

          const lf = new THREE.Mesh(new THREE.SphereGeometry(0.034, 8, 8), leafBrightMat);
          lf.scale.set(1.4, 0.3, 0.7);
          lf.position.set(Math.cos(a + 0.19) * 0.27, 0.60 + Math.sin(a + 0.19) * 0.27, 0.025);
          lf.rotation.z = a;
          model.add(lf);
        }

        // Upper Crown Floral Ring
        const upperRing = new THREE.Mesh(new THREE.TorusGeometry(0.135, 0.042, 12, 24), foliageMat);
        upperRing.position.set(0, 0.90, 0.02);
        model.add(upperRing);

        for (let i = 0; i < 10; i++) {
          const a = (i / 10) * Math.PI * 2;
          const bloom = new THREE.Mesh(new THREE.SphereGeometry(0.036, 12, 12), bloomMats[(i + 2) % bloomMats.length]);
          bloom.position.set(Math.cos(a) * 0.135, 0.90 + Math.sin(a) * 0.135, 0.048);
          model.add(bloom);
        }

        // Grand Crimson Bow Centerpiece
        [-1, 1].forEach((side) => {
          const bowLoop = new THREE.Mesh(new THREE.TorusGeometry(0.042, 0.012, 10, 18), satinRedMat);
          bowLoop.position.set(side * 0.048, 0.80, 0.072);
          bowLoop.rotation.z = side * 0.35;
          model.add(bowLoop);
        });

        // Vertical White Congratulatory Silk Ribbon Banners
        ['축 전 시 성 황', '작 가 님 응 원'].forEach((bannerTxt, idx) => {
          const bCv = document.createElement('canvas');
          bCv.width = 96;
          bCv.height = 384;
          const bCtx = bCv.getContext('2d')!;
          bCtx.fillStyle = '#fffdf9';
          bCtx.fillRect(0, 0, 96, 384);
          bCtx.strokeStyle = '#d4af37';
          bCtx.lineWidth = 6;
          bCtx.strokeRect(4, 4, 88, 376);
          bCtx.fillStyle = idx === 0 ? '#be123c' : '#1e293b';
          bCtx.font = 'bold 30px sans-serif';
          bCtx.textAlign = 'center';
          bCtx.textBaseline = 'middle';
          const chars = bannerTxt.split(' ');
          chars.forEach((ch, ci) => {
            bCtx.fillText(ch, 48, 56 + ci * 64);
          });
          const bTex = new THREE.CanvasTexture(bCv);
          bTex.colorSpace = THREE.SRGBColorSpace;
          const ribbon = new THREE.Mesh(
            new THREE.BoxGeometry(0.088, 0.48, 0.008),
            new THREE.MeshStandardMaterial({ map: bTex, roughness: 0.45 })
          );
          ribbon.position.set(idx === 0 ? -0.078 : 0.078, 0.38, 0.074);
          ribbon.rotation.z = idx === 0 ? 0.06 : -0.06;
          model.add(ribbon);
        });
      }

      return model;
    };

    const propGroups: THREE.Group[] = [];
    const propTagMeshes: THREE.Mesh[] = [];

    const createWallMountedPostitMesh = (
      propItem: any,
      senderNick: string,
      noteText: string,
      slotIdx: number
    ) => {
      const group = new THREE.Group();
      const palette = ['#fef08a', '#fed7aa', '#fbcfe8', '#bfdbfe', '#bbf7d0', '#fde68a'];
      const noteBg = palette[slotIdx % palette.length];

      const canvas = document.createElement('canvas');
      canvas.width = 256;
      canvas.height = 256;
      const ctx = canvas.getContext('2d')!;

      // Sticky note body & subtle bottom fold gradient
      ctx.fillStyle = noteBg;
      ctx.fillRect(0, 0, 256, 256);
      const grad = ctx.createLinearGradient(0, 190, 0, 256);
      grad.addColorStop(0, 'rgba(0,0,0,0)');
      grad.addColorStop(1, 'rgba(0,0,0,0.08)');
      ctx.fillStyle = grad;
      ctx.fillRect(0, 190, 256, 66);

      // Subtle paper border & top header tape strip
      ctx.strokeStyle = 'rgba(0,0,0,0.12)';
      ctx.lineWidth = 4;
      ctx.strokeRect(2, 2, 252, 252);
      ctx.fillStyle = 'rgba(255,255,255,0.45)';
      ctx.fillRect(0, 0, 256, 48);

      // Sender name
      ctx.fillStyle = '#78350f';
      ctx.font = 'bold 24px sans-serif';
      ctx.textAlign = 'center';
      ctx.textBaseline = 'middle';
      const safeNick = senderNick.length > 10 ? senderNick.slice(0, 10) + '..' : senderNick;
      ctx.fillText(`📌 ${safeNick}`, 128, 28);

      // Wrapped handwritten-style message
      ctx.fillStyle = '#1f2937';
      ctx.font = 'bold 21px sans-serif';
      const cleanMsg = (noteText || '응원해요! 💛').replace(/\s+/g, ' ').trim();
      const lines: string[] = [];
      let line = '';
      for (const ch of cleanMsg) {
        if (ctx.measureText(line + ch).width > 212) {
          lines.push(line);
          line = ch;
          if (lines.length >= 4) break;
        } else {
          line += ch;
        }
      }
      if (line && lines.length < 4) lines.push(line);
      if (lines.length === 0) lines.push('응원합니다!');
      lines.forEach((ln, li) => {
        ctx.fillText(ln, 128, 92 + li * 34);
      });

      const noteTex = new THREE.CanvasTexture(canvas);
      const noteMesh = new THREE.Mesh(
        new THREE.BoxGeometry(0.28, 0.28, 0.012),
        new THREE.MeshStandardMaterial({ map: noteTex, roughness: 0.72 })
      );
      group.add(noteMesh);

      // Red push-pin at top center
      const pinHead = new THREE.Mesh(
        new THREE.SphereGeometry(0.016, 10, 10),
        new THREE.MeshStandardMaterial({ color: 0xe11d48, roughness: 0.35 })
      );
      pinHead.position.set(0, 0.115, 0.016);
      group.add(pinHead);

      // Slight deterministic playful tilt so mosaic feels organic
      group.rotation.z = (((slotIdx * 37) % 11) - 5) * 0.024;
      group.userData = { propData: propItem };
      return group;
    };

    // Sort chronologically so newly added gifts never shift earlier gifts
    const orderedSponsorships = [...sponsorships].sort((a: any, b: any) => {
      const tA = a?.createdAt ? new Date(a.createdAt).getTime() : 0;
      const tB = b?.createdAt ? new Date(b.createdAt).getTime() : 0;
      return tA - tB;
    });

    const wallNames: Array<'north' | 'east' | 'west'> = ['north', 'east', 'west'];
    const wallPostitCounts: Record<'north' | 'east' | 'west', number> = { north: 0, east: 0, west: 0 };
    const wallFloorCounts: Record<'north' | 'east' | 'west', number> = { north: 0, east: 0, west: 0 };
    let floorGlobalIdx = 0;

    orderedSponsorships.forEach((prop: any, idx: number) => {
      const propType = prop.itemType || prop.type || 'bouquet';
      const senderNick = prop.senderNickname || prop.sender || '관람객';
      const matchedArt = !isUserRoom && !isCafe && !isPlaza && prop.artworkId && Array.isArray(artist.artworks)
        ? artist.artworks.find((a) => a.id === prop.artworkId)
        : undefined;
      const rawWall = prop.wall || matchedArt?.wall;
      const targetWall: 'north' | 'east' | 'west' =
        rawWall === 'north' || rawWall === 'east' || rawWall === 'west'
          ? rawWall
          : wallNames[idx % 3];

      // 1) Wall-mounted Post-it Mosaic (sticks onto room/gallery walls without overlap)
      if (propType === 'postit') {
        const wIdx = wallPostitCounts[targetWall]++;
        const cols = targetWall === 'north' ? 11 : 7;
        const col = wIdx % cols;
        const row = Math.floor(wIdx / cols);
        const yBands = [0.64, 2.74, 0.94, 3.04, 2.42];
        const py = yBands[row % yBands.length];
        const stagger = ((row % 2) - 0.5) * 0.14;

        const postitGroup = createWallMountedPostitMesh(
          prop,
          senderNick,
          prop.message || prop.note || '응원해요! 💛',
          wIdx
        );

        const wallDepthBump = 0.025 + (row % 2) * 0.002;
        if (targetWall === 'north') {
          const span = GW * 0.84;
          const u = (col / (cols - 1) - 0.5) * span + stagger;
          postitGroup.position.set(u, py, -GD / 2 + wallDepthBump);
          postitGroup.rotation.y = 0;
        } else if (targetWall === 'east') {
          const span = GD * 0.78;
          const u = (col / (cols - 1) - 0.5) * span + stagger;
          postitGroup.position.set(GW / 2 - wallDepthBump, py, u);
          postitGroup.rotation.y = -Math.PI / 2;
        } else {
          const span = GD * 0.78;
          const u = (col / (cols - 1) - 0.5) * span + stagger;
          postitGroup.position.set(-GW / 2 + wallDepthBump, py, u);
          postitGroup.rotation.y = Math.PI / 2;
        }

        scene.add(postitGroup);
        postitGroup.traverse((child) => {
          if ((child as THREE.Mesh).isMesh) {
            clickableObjectsRef.current.push({
              mesh: child as THREE.Mesh,
              type: 'prop',
              data: prop,
            });
          }
        });
        return;
      }

      // 2) Floor Sponsored Props (multi-row brick-staggered terraces + staggered nameplates)
      const propGroup = new THREE.Group();
      const isWreath = propType === 'wreath';
      const fIdx = floorGlobalIdx++;

      const propShadow = new THREE.Mesh(
        new THREE.PlaneGeometry(isWreath ? 0.70 : 0.36, isWreath ? 0.40 : 0.22),
        new THREE.MeshBasicMaterial({ map: new THREE.CanvasTexture(shCanvas), transparent: true, depthWrite: false })
      );
      propShadow.rotation.x = -Math.PI / 2;
      propShadow.position.y = 0.01;
      propGroup.add(propShadow);

      const prop3DModel = createDetailed3DSponsorProp(propType);
      propGroup.add(prop3DModel);

      const pCanvas = document.createElement('canvas');
      pCanvas.width = 220;
      pCanvas.height = 54;
      const pCtx = pCanvas.getContext('2d')!;
      pCtx.fillStyle = isWreath ? '#9f1239' : '#7c4f24';
      pCtx.roundRect(6, 6, 208, 42, 18);
      pCtx.fill();
      pCtx.strokeStyle = isWreath ? '#fbbf24' : '#543110';
      pCtx.lineWidth = 3;
      pCtx.stroke();
      pCtx.fillStyle = '#fff9e6';
      pCtx.font = 'bold 20px sans-serif';
      pCtx.textAlign = 'center';
      pCtx.textBaseline = 'middle';
      pCtx.fillText((isWreath ? '🏵️ ' : '💝 ') + senderNick + ' 님', 110, 27);

      const pTex = new THREE.CanvasTexture(pCanvas);
      const pTag = new THREE.Mesh(
        new THREE.PlaneGeometry(isWreath ? 0.50 : 0.44, isWreath ? 0.13 : 0.115),
        new THREE.MeshBasicMaterial({ map: pTex, transparent: true, side: THREE.DoubleSide })
      );
      const baseTagY = isWreath ? 1.18 : 0.42;
      pTag.position.y = baseTagY + (fIdx % 3) * 0.13;
      propGroup.add(pTag);
      propTagMeshes.push(pTag);

      // 벽면에서 최대 약 90cm(0.86m) 이내로만 배치하고, 개수가 많아지면 옆으로 살짝 겹치며 쌓이도록 제한
      const slot = wallFloorCounts[targetWall]++;
      let px = 0;
      let pz = -2.45;
      if (targetWall === 'north') {
        const cols = 16;
        const col = slot % cols;
        const pass = Math.floor(slot / cols);
        const depthTier = pass % 3;
        const wallDist = 0.36 + depthTier * 0.23 + (slot % 2) * 0.04; // 0.36m ~ 0.86m (<= 0.90m)
        const lateralShift = ((pass * 0.13) % 0.30) - 0.15;
        px = Math.max(-2.52, Math.min(2.52, -2.40 + col * 0.32 + lateralShift));
        pz = -GD / 2 + wallDist;
      } else {
        const cols = 11;
        const col = slot % cols;
        const pass = Math.floor(slot / cols);
        const depthTier = pass % 3;
        const wallDist = 0.36 + depthTier * 0.23 + (slot % 2) * 0.04; // 0.36m ~ 0.86m (<= 0.90m)
        const lateralShift = ((pass * 0.12) % 0.28) - 0.14;
        const sign = targetWall === 'east' ? 1 : -1;
        px = sign * (GW / 2 - wallDist);
        pz = Math.max(-0.80, Math.min(2.48, -0.70 + col * 0.31 + lateralShift));
      }

      propGroup.position.set(px, 0, pz);

      scene.add(propGroup);
      propGroups.push(propGroup);

      propGroup.traverse((child) => {
        if ((child as THREE.Mesh).isMesh && child !== propShadow) {
          clickableObjectsRef.current.push({
            mesh: child as THREE.Mesh,
            type: 'prop',
            data: prop,
          });
        }
      });
    });

    // 9. Controls Handlers
    const raycaster = new THREE.Raycaster();
    const mouse = new THREE.Vector2();
    let mouseDownPos = { x: 0, y: 0 };
    let dragDistance = 0;
    let isPointerDownOnCanvas = false;

    const handlePointerDown = (e: MouseEvent) => {
      if (document.activeElement instanceof HTMLElement && ['INPUT', 'TEXTAREA', 'SELECT'].includes(document.activeElement.tagName)) {
        document.activeElement.blur();
      }
      isMouseDownRef.current = true;
      isPointerDownOnCanvas = true;
      dragDistance = 0;
      mouseDownPos = { x: e.clientX, y: e.clientY };
      prevMousePosRef.current = { x: e.clientX, y: e.clientY };
    };

    const handlePointerMove = (e: MouseEvent) => {
      const rect = container.getBoundingClientRect();
      mouse.x = ((e.clientX - rect.left) / rect.width) * 2 - 1;
      mouse.y = -((e.clientY - rect.top) / rect.height) * 2 + 1;

      if (isMouseDownRef.current) {
        const deltaX = e.clientX - prevMousePosRef.current.x;
        const deltaY = e.clientY - prevMousePosRef.current.y;
        dragDistance += Math.hypot(deltaX, deltaY);
        prevMousePosRef.current = { x: e.clientX, y: e.clientY };

        cameraOrbitRef.current.yaw -= deltaX * 0.006;
        cameraOrbitRef.current.pitch = Math.max(-1.15, Math.min(0.8, cameraOrbitRef.current.pitch + deltaY * 0.0055));
      }
    };

    const handleWheel = (e: WheelEvent) => {
      e.preventDefault();
      cameraOrbitRef.current.distance = Math.max(
        1.15,
        Math.min(isPlaza ? 7.8 : 4.5, cameraOrbitRef.current.distance + e.deltaY * 0.0022)
      );
      camera.fov = Math.max(
        30,
        Math.min(74, 54 + (cameraOrbitRef.current.distance - 3.0) * (isPlaza ? 6 : 14))
      );
      camera.updateProjectionMatrix();
    };

    const handlePointerUp = (e: MouseEvent) => {
      const wasClick =
        isPointerDownOnCanvas &&
        dragDistance <= 5 &&
        Math.hypot(e.clientX - mouseDownPos.x, e.clientY - mouseDownPos.y) <= 5;

      isMouseDownRef.current = false;
      isPointerDownOnCanvas = false;

      if (!wasClick) return;
      if (e.target instanceof Node && !container.contains(e.target)) return;

      const rect = container.getBoundingClientRect();
      mouse.x = ((e.clientX - rect.left) / rect.width) * 2 - 1;
      mouse.y = -((e.clientY - rect.top) / rect.height) * 2 + 1;

      raycaster.setFromCamera(mouse, camera);
      const targets = clickableObjectsRef.current.map((o) => o.mesh);
      const intersects = raycaster.intersectObjects(targets);

      if (intersects.length > 0) {
        const hit = clickableObjectsRef.current.find((o) => o.mesh === intersects[0].object);
        if (hit) {
          playSfx('click');
          if (hit.type === 'artwork') {
            onSelectArtwork(hit.data);
          } else if (hit.type === 'prop') {
            onSelectSponsorProp(hit.data);
          } else if (hit.type === 'guestbook') {
            onOpenGuestbook?.();
          } else if (hit.type === 'door') {
            onExitGallery?.();
          } else if (hit.type === 'poster') {
            onOpenStatement?.();
          }
        }
      }
    };

    let jumpY = 0;
    let jumpVel = 0;

    const obstacleBoxes: Array<{ minX: number; maxX: number; minZ: number; maxZ: number }> = [
      { minX: pbX - 0.53, maxX: pbX + 0.53, minZ: pbZ - 0.53, maxZ: pbZ + 0.53 }, // 방명록 탁상
    ];
    if (isPlaza) {
      obstacleBoxes.push(
        { minX: -6.40, maxX: -3.30, minZ: -5.90, maxZ: -3.20 },   // 북서 코너 빌딩
        { minX: 1.65, maxX: 3.65, minZ: -3.75, maxZ: -1.75 },     // 북동 코너 기둥 타워
        { minX: 3.35, maxX: 5.75, minZ: -5.65, maxZ: -3.25 },     // 북동 대형 오브제 빌딩
        { minX: -4.90, maxX: -2.20, minZ: 2.15, maxZ: 4.75 },     // 남서 아케이드 빌딩
        { minX: 1.50, maxX: 3.20, minZ: 2.08, maxZ: 3.62 },       // 남동 유리 팝업 부스
        { minX: 3.55, maxX: 6.15, minZ: 2.35, maxZ: 4.95 },       // 남동 클래식 빌딩
        { minX: -3.22, maxX: -1.88, minZ: -0.88, maxZ: -0.04 }    // 서쪽 횡단보도 정차 미니카
      );
    } else if (isCafe) {
      obstacleBoxes.push(
        { minX: -2.25, maxX: 0.55, minZ: -2.85, maxZ: -1.45 },   // 바리스타 카운터 & 바 스툴
        { minX: -2.65, maxX: -1.25, minZ: -0.45, maxZ: 0.75 },   // 카페 테이블 1
        { minX: -2.65, maxX: -1.25, minZ: 1.15, maxZ: 2.35 },    // 카페 테이블 2
        { minX: 1.25, maxX: 2.65, minZ: 0.25, maxZ: 1.45 },      // 카페 테이블 3 (라운지)
        { minX: 1.50, maxX: 2.40, minZ: -2.95, maxZ: -2.18 }     // 북동쪽 스피커 & 몬스테라 화분
      );
    } else if (isUserRoom) {
      obstacleBoxes.push(
        { minX: -2.79, maxX: -1.37, minZ: -3.18, maxZ: -0.92 }, // 침대
        { minX: -1.69, maxX: -0.83, minZ: -3.01, maxZ: -2.15 }, // 협탁
        { minX: 1.22, maxX: 2.62, minZ: -3.11, maxZ: -2.33 },   // 책장
        { minX: -3.02, maxX: -1.94, minZ: -0.05, maxZ: 1.75 }   // 소파
      );
    }

    const isPositionBlocked = (nx: number, nz: number, curX: number, curZ: number): boolean => {
      for (let i = 0; i < obstacleBoxes.length; i++) {
        const b = obstacleBoxes[i];
        if (nx >= b.minX && nx <= b.maxX && nz >= b.minZ && nz <= b.maxZ) {
          const wasInside = curX >= b.minX && curX <= b.maxX && curZ >= b.minZ && curZ <= b.maxZ;
          if (!wasInside) return true;
          const cx = (b.minX + b.maxX) * 0.5;
          const cz = (b.minZ + b.maxZ) * 0.5;
          if (Math.hypot(nx - cx, nz - cz) < Math.hypot(curX - cx, curZ - cz)) return true;
        }
      }
      for (let i = 0; i < propGroups.length; i++) {
        const pg = propGroups[i];
        const dNew = Math.hypot(nx - pg.position.x, nz - pg.position.z);
        const dCur = Math.hypot(curX - pg.position.x, curZ - pg.position.z);
        if (dNew < 0.28 && dNew < dCur) return true;
      }
      return false;
    };

    const handleKeyDown = (e: KeyboardEvent) => {
      const targetTag = (e.target as HTMLElement | null)?.tagName;
      const activeTag = document.activeElement?.tagName;
      if (
        (targetTag && ['INPUT', 'TEXTAREA', 'SELECT'].includes(targetTag)) ||
        (activeTag && ['INPUT', 'TEXTAREA', 'SELECT'].includes(activeTag))
      ) {
        return;
      }
      if (e.key === 'Enter') {
        keysPressedRef.current = {};
        return;
      }
      if (e.code === 'Space' || e.key === ' ') {
        if (activeTag && ['BUTTON', 'A'].includes(activeTag) && document.activeElement instanceof HTMLElement) {
          document.activeElement.blur();
        }
        e.preventDefault();
        if (jumpY <= 0.001) {
          jumpVel = 3.5;
          playSfx('click');
        }
        return;
      }
      keysPressedRef.current[e.key.toLowerCase()] = true;
    };

    const handleKeyUp = (e: KeyboardEvent) => {
      keysPressedRef.current[e.key.toLowerCase()] = false;
    };

    const handleWindowBlur = () => {
      keysPressedRef.current = {};
    };

    container.addEventListener('mousedown', handlePointerDown);
    container.addEventListener('wheel', handleWheel, { passive: false });
    window.addEventListener('mousemove', handlePointerMove);
    window.addEventListener('mouseup', handlePointerUp);
    window.addEventListener('keydown', handleKeyDown);
    window.addEventListener('keyup', handleKeyUp);
    window.addEventListener('blur', handleWindowBlur);

    // 10. Animation Loop
    let animationFrameId: number;
    const clock = new THREE.Clock();
    let walkAnimTime = 0;
    let idleTime = 0;

    const animate = () => {
      animationFrameId = requestAnimationFrame(animate);
      const dt = Math.min(clock.getDelta(), 0.05);
      idleTime += dt;

      if (jumpY > 0 || jumpVel > 0) {
        jumpY += jumpVel * dt;
        jumpVel -= 11.0 * dt;
        if (jumpY <= 0) {
          jumpY = 0;
          jumpVel = 0;
        }
      }
      const isAirborne = jumpY > 0.02;

      const moveSpeed = 2.4 * dt;
      let inputFwd = 0;
      let inputRight = 0;
      const keys = keysPressedRef.current;

      if (keys['w'] || keys['arrowup']) inputFwd += 1;
      if (keys['s'] || keys['arrowdown']) inputFwd -= 1;
      if (keys['a'] || keys['arrowleft']) inputRight -= 1;
      if (keys['d'] || keys['arrowright']) inputRight += 1;

      if (inputFwd !== 0 || inputRight !== 0) {
        const camFwdX = -Math.sin(cameraOrbitRef.current.yaw);
        const camFwdZ = -Math.cos(cameraOrbitRef.current.yaw);
        const camRightX = Math.cos(cameraOrbitRef.current.yaw);
        const camRightZ = -Math.sin(cameraOrbitRef.current.yaw);

        const moveDirX = camFwdX * inputFwd + camRightX * inputRight;
        const moveDirZ = camFwdZ * inputFwd + camRightZ * inputRight;
        const moveLen = Math.hypot(moveDirX, moveDirZ);

        if (moveLen > 0) {
          const ndx = moveDirX / moveLen;
          const ndz = moveDirZ / moveLen;
          const bound = isPlaza ? 4.35 : GW / 2 - 0.42;

          const candX = Math.max(-bound, Math.min(bound, charPosRef.current.x + ndx * moveSpeed));
          if (!isPositionBlocked(candX, charPosRef.current.z, charPosRef.current.x, charPosRef.current.z)) {
            charPosRef.current.x = candX;
          }
          const candZ = Math.max(-bound, Math.min(bound, charPosRef.current.z + ndz * moveSpeed));
          if (!isPositionBlocked(charPosRef.current.x, candZ, charPosRef.current.x, charPosRef.current.z)) {
            charPosRef.current.z = candZ;
          }

          const targetAngle = Math.atan2(ndx, ndz);
          let diff = targetAngle - charPosRef.current.angle;
          while (diff > Math.PI) diff -= Math.PI * 2;
          while (diff < -Math.PI) diff += Math.PI * 2;
          charPosRef.current.angle += diff * Math.min(1, dt * 14);

          walkAnimTime += dt * 11;
          const swing = Math.sin(walkAnimTime);
          leftArmGroup.rotation.x = isAirborne ? -0.72 : swing * 0.52;
          rightArmGroup.rotation.x = isAirborne ? 0.72 : -swing * 0.52;
          leftLegGroup.rotation.x = isAirborne ? 0.72 : -swing * 0.58;
          rightLegGroup.rotation.x = isAirborne ? -0.72 : swing * 0.58;
          girlBodyRoot.position.y = jumpY + (isAirborne ? 0 : Math.abs(Math.sin(walkAnimTime)) * 0.016);
          girlHeadGroup.rotation.z = swing * 0.03;

          catPaws[0].position.y = 0.018 + Math.max(0, Math.sin(walkAnimTime)) * 0.014;
          catPaws[1].position.y = 0.018 + Math.max(0, -Math.sin(walkAnimTime)) * 0.014;
          catPaws[2].position.y = 0.018 + Math.max(0, -Math.sin(walkAnimTime)) * 0.014;
          catPaws[3].position.y = 0.018 + Math.max(0, Math.sin(walkAnimTime)) * 0.014;
          catBodyRoot.position.y = jumpY * 0.85 + (isAirborne ? 0 : Math.abs(Math.sin(walkAnimTime + 0.8)) * 0.014);
          catTailPivot.rotation.z = Math.sin(walkAnimTime * 0.9) * 0.35;
        }
      } else {
        const settle = Math.min(1, dt * 12);
        leftArmGroup.rotation.x = isAirborne ? -0.72 : leftArmGroup.rotation.x * (1 - settle);
        rightArmGroup.rotation.x = isAirborne ? 0.72 : rightArmGroup.rotation.x * (1 - settle);
        leftLegGroup.rotation.x = isAirborne ? 0.72 : leftLegGroup.rotation.x * (1 - settle);
        rightLegGroup.rotation.x = isAirborne ? -0.72 : rightLegGroup.rotation.x * (1 - settle);
        girlHeadGroup.rotation.z *= 1 - settle;
        girlBodyRoot.position.y = jumpY + (isAirborne ? 0 : Math.sin(idleTime * 2.2) * 0.004);
        catBodyRoot.position.y = jumpY * 0.85 + (isAirborne ? 0 : Math.sin(idleTime * 2.6 + 1) * 0.003);
        catTailPivot.rotation.z = Math.sin(idleTime * 4.5) * 0.28;
        catPaws.forEach((paw) => {
          paw.position.y = 0.018;
        });
      }

      leftArmGroup.rotation.z = 0.18;
      rightArmGroup.rotation.z = -0.18;
      const shadowScale = Math.max(0.55, 1 - jumpY * 0.85);
      shadowMesh.scale.set(shadowScale, shadowScale, 1);
      catShadow.scale.set(shadowScale, shadowScale, 1);

      characterGroup.position.x = charPosRef.current.x;
      characterGroup.position.z = charPosRef.current.z;
      characterGroup.rotation.y = charPosRef.current.angle;
      tagMesh.position.y = 0.72 + jumpY;
      tagMesh.rotation.y = cameraOrbitRef.current.yaw - charPosRef.current.angle;
      charSpeechBubbleMesh.position.y = 0.94 + jumpY;
      charSpeechBubbleMesh.rotation.y = cameraOrbitRef.current.yaw - charPosRef.current.angle;
      guestbookLabelMesh.rotation.y = cameraOrbitRef.current.yaw;
      propTagMeshes.forEach((pTag) => {
        pTag.rotation.y = cameraOrbitRef.current.yaw;
      });

      const camOrbit = cameraOrbitRef.current;
      const charPos = charPosRef.current;
      const rawCamX = charPos.x + Math.sin(camOrbit.yaw) * camOrbit.distance * Math.cos(camOrbit.pitch);
      const rawCamZ = charPos.z + Math.cos(camOrbit.yaw) * camOrbit.distance * Math.cos(camOrbit.pitch);
      const wallMargin = 0.14;
      const camX = isPlaza ? rawCamX : Math.max(-GW / 2 + wallMargin, Math.min(GW / 2 - wallMargin, rawCamX));
      const camZ = isPlaza ? rawCamZ : Math.max(-GD / 2 + wallMargin, Math.min(GD / 2 - wallMargin, rawCamZ));

      const upRatio = camOrbit.pitch < 0 ? Math.min(1, -camOrbit.pitch / 1.15) : 0;
      const maxCamY = isPlaza ? 8.5 : GH - 0.12;
      const camY =
        camOrbit.pitch < 0
          ? 1.0 - upRatio * 0.58
          : Math.min(maxCamY, 1.0 + Math.sin(camOrbit.pitch) * camOrbit.distance);
      const lookAtY = camOrbit.pitch < 0 ? 0.62 + upRatio * 3.15 : 0.62;

      camera.position.set(camX, camY, camZ);
      camera.lookAt(charPos.x, lookAtY, charPos.z);

      renderer.render(scene, camera);
    };

    animate();

    return () => {
      cancelAnimationFrame(animationFrameId);
      if (speechTimer) clearTimeout(speechTimer);
      showSpeechBubbleRef.current = null;
      container.removeEventListener('mousedown', handlePointerDown);
      container.removeEventListener('wheel', handleWheel);
      window.removeEventListener('mousemove', handlePointerMove);
      window.removeEventListener('mouseup', handlePointerUp);
      window.removeEventListener('keydown', handleKeyDown);
      window.removeEventListener('keyup', handleKeyUp);
      window.removeEventListener('blur', handleWindowBlur);
      renderer.dispose();
    };
  }, [artist, onSelectArtwork, sponsorships, onSelectSponsorProp, onOpenGuestbook, onExitGallery, onOpenStatement, playSfx, user]);

  return (
    <div className="relative w-full h-full select-none overflow-hidden bg-stone-100">
      <div ref={mountRef} className="w-full h-full cursor-grab" />
    </div>
  );
};

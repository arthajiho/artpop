'use client';

import React, { useState, useRef, useEffect } from 'react';
import { useRouter } from 'next/navigation';
import { Artist } from '@/types';
import { useUser } from '@/context/UserContext';
import { Search } from 'lucide-react';
import * as THREE from 'three';
import { build3DCharacterRig } from './build3DCharacterRig';

interface WorldMapProps {
  artists: Artist[];
  onOpenNewGalleryModal: () => void;
}

export const WorldMapCanvas: React.FC<WorldMapProps> = ({ artists }) => {
  const router = useRouter();
  const { user, playSfx } = useUser();

  const [searchTerm, setSearchTerm] = useState('');
  const [mapZoom, setMapZoom] = useState(1.0);
  const [chatInput, setChatInput] = useState('');
  const zoomRef = useRef(1.0);
  const cameraRef = useRef<THREE.PerspectiveCamera | null>(null);
  const mapRef = useRef<HTMLDivElement>(null);
  const threeMapRef = useRef<HTMLDivElement>(null);
  const chatInputRef = useRef<HTMLInputElement>(null);
  const showSpeechBubbleRef = useRef<((text: string) => void) | null>(null);
  const charPosRef = useRef({ x: 0, z: 1.8, angle: Math.PI });
  const wmOrbitRef = useRef({ yaw: 0.56, pitch: 0.46, distance: 4.8 });
  const keysPressedRef = useRef<{ [key: string]: boolean }>({});
  const dragDistRef = useRef(0);
  const cottageDomRefs = useRef<Record<string, HTMLDivElement | null>>({});
  const clickableMeshesRef = useRef<Array<{ mesh: THREE.Mesh; artist: Artist }>>([]);

  const handleChatSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    const trimmed = chatInput.trim();
    keysPressedRef.current = {};
    if (!trimmed) {
      chatInputRef.current?.blur();
      setTimeout(() => chatInputRef.current?.blur(), 0);
      return;
    }
    playSfx('click');
    showSpeechBubbleRef.current?.(trimmed);
    setChatInput('');
    chatInputRef.current?.blur();
    setTimeout(() => chatInputRef.current?.blur(), 0);
  };

  const handleEnterRandomUserRoom = () => {
    const userRooms = artists.filter((a) => a.isUserRoom);
    const pool = userRooms.length > 0 ? userRooms : artists;
    if (pool.length === 0) return;
    const picked = pool[Math.floor(Math.random() * pool.length)];
    playSfx('enter');
    router.push(`/gallery/${picked.id}`);
  };

  const clampZoom = (z: number) => Math.max(0.25, Math.min(1.80, Number(z.toFixed(3))));

  useEffect(() => {
    zoomRef.current = mapZoom;
    if (mapZoom <= 0.65) {
      wmOrbitRef.current.distance = 25.5;
      wmOrbitRef.current.pitch = 0.84;
      wmOrbitRef.current.yaw = 0;
    } else if (Math.abs(mapZoom - 0.88) < 0.02 || Math.abs(mapZoom - 1.0) < 0.02) {
      wmOrbitRef.current.distance = 5.2;
      wmOrbitRef.current.pitch = 0.48;
    } else {
      wmOrbitRef.current.distance = Math.max(1.2, Math.min(32.0, 5.2 / mapZoom));
    }
    if (cameraRef.current) {
      cameraRef.current.fov = Math.max(32, Math.min(72, 54 + (wmOrbitRef.current.distance - 5.2) * 0.7));
      cameraRef.current.updateProjectionMatrix();
    }
  }, [mapZoom]);

  useEffect(() => {
    const el = mapRef.current;
    if (!el) return;
    const onWheel = (e: WheelEvent) => {
      e.preventDefault();
      wmOrbitRef.current.distance = Math.max(1.2, Math.min(32.0, wmOrbitRef.current.distance + e.deltaY * 0.0075));
      const pct = clampZoom(5.2 / wmOrbitRef.current.distance);
      zoomRef.current = pct;
      setMapZoom(pct);
    };
    el.addEventListener('wheel', onWheel, { passive: false });
    return () => el.removeEventListener('wheel', onWheel);
  }, []);

  const handleMapClick = (e: React.MouseEvent<HTMLDivElement>) => {
    if (!mapRef.current || dragDistRef.current > 5) return;
    if (cameraRef.current && clickableMeshesRef.current.length > 0) {
      const rect = mapRef.current.getBoundingClientRect();
      const raycaster = new THREE.Raycaster();
      const mouseVec = new THREE.Vector2(
        ((e.clientX - rect.left) / rect.width) * 2 - 1,
        -((e.clientY - rect.top) / rect.height) * 2 + 1
      );
      raycaster.setFromCamera(mouseVec, cameraRef.current);
      const hits = raycaster.intersectObjects(clickableMeshesRef.current.map((b) => b.mesh));
      if (hits.length > 0) {
        const found = clickableMeshesRef.current.find((b) => b.mesh === hits[0].object);
        if (found) {
          handleEnterGallery(found.artist);
          return;
        }
      }
    }
    playSfx('click');
  };

  const handleEnterGallery = (artist: Artist) => {
    playSfx('enter');
    router.push(`/gallery/${artist.id}`);
  };

  const searchResults = searchTerm.trim()
    ? artists.filter(
        (a) =>
          a.name.toLowerCase().includes(searchTerm.toLowerCase()) ||
          a.nickname.toLowerCase().includes(searchTerm.toLowerCase()) ||
          a.buildingName.toLowerCase().includes(searchTerm.toLowerCase()) ||
          a.bio.toLowerCase().includes(searchTerm.toLowerCase())
      )
    : [];

  // 로드맵에는 기본적으로 작가 갤러리만 표시 (유저 큐브는 검색 또는 랜덤 유저방으로 입장)
  const filteredArtists = artists.filter((a) => {
    if (a.isUserRoom) return false;
    const matchesQuery =
      !searchTerm.trim() ||
      a.name.toLowerCase().includes(searchTerm.toLowerCase()) ||
      a.nickname.toLowerCase().includes(searchTerm.toLowerCase()) ||
      a.buildingName.toLowerCase().includes(searchTerm.toLowerCase()) ||
      a.bio.toLowerCase().includes(searchTerm.toLowerCase());
    return matchesQuery;
  });

  // Build & Sync 3D Autumn Cottage Village Roadmap Diorama
  useEffect(() => {
    const container = threeMapRef.current;
    if (!container) return;

    const scene = new THREE.Scene();
    scene.background = new THREE.Color(0x93c5fd);

    const w = container.clientWidth || 1200;
    const h = container.clientHeight || 800;
    const aspect = w / h;
    const halfH = 13.5;
    let halfW = halfH * aspect;
    const WORLD_HALF_X = 24.0;
    const WORLD_HALF_Z = 20.0;

    const snapPctOffRoad = (pct: number) => {
      const roadLines = [14, 38, 62, 86];
      const minClear = 6.5;
      let val = Math.round(Math.min(95, Math.max(5, pct)));
      for (const rl of roadLines) {
        if (Math.abs(val - rl) < minClear) {
          val = val < rl ? Math.round(rl - minClear) : Math.round(rl + minClear);
        }
      }
      return Math.min(95, Math.max(5, val));
    };

    // 3rd-Person Perspective Camera Following Character (Supports Wide Multi-Block Bird's-Eye Zoom!)
    const camera = new THREE.PerspectiveCamera(54, aspect, 0.1, 220);
    cameraRef.current = camera;

    const renderer = new THREE.WebGLRenderer({ antialias: true });
    renderer.setSize(w, h);
    renderer.setPixelRatio(Math.min(window.devicePixelRatio, 2));
    renderer.shadowMap.enabled = true;
    container.innerHTML = '';
    container.appendChild(renderer.domElement);

    const ambientLight = new THREE.AmbientLight(0xfff8eb, 0.94);
    scene.add(ambientLight);

    const sunLight = new THREE.DirectionalLight(0xfff3db, 0.88);
    sunLight.position.set(-22, 38, 24);
    sunLight.castShadow = true;
    sunLight.shadow.mapSize.width = 2048;
    sunLight.shadow.mapSize.height = 2048;
    sunLight.shadow.camera.near = 1;
    sunLight.shadow.camera.far = 120;
    sunLight.shadow.camera.left = -38;
    sunLight.shadow.camera.right = 38;
    sunLight.shadow.camera.top = 32;
    sunLight.shadow.camera.bottom = -32;
    scene.add(sunLight);

    const groundCv = document.createElement('canvas');
    groundCv.width = 1024;
    groundCv.height = 768;
    const gCtx = groundCv.getContext('2d')!;
    gCtx.fillStyle = '#65a30d';
    gCtx.fillRect(0, 0, 1024, 768);

    for (let i = 0; i < 650; i++) {
      const lx = (Math.sin(i * 12.9898) * 0.5 + 0.5) * 1024;
      const ly = (Math.cos(i * 78.233) * 0.5 + 0.5) * 768;
      if (i % 5 === 0) {
        gCtx.fillStyle = 'rgba(132, 204, 22, 0.35)';
        gCtx.beginPath();
        gCtx.ellipse(lx, ly, 28, 18, i * 0.4, 0, Math.PI * 2);
        gCtx.fill();
      } else {
        gCtx.fillStyle = i % 3 === 0 ? '#84cc16' : i % 3 === 1 ? '#4d7c0f' : '#a3e635';
        gCtx.globalAlpha = 0.45;
        gCtx.beginPath();
        gCtx.ellipse(lx, ly, 4.0, 2.5, i, 0, Math.PI * 2);
        gCtx.fill();
        gCtx.globalAlpha = 1.0;
      }
    }

    const groundTex = new THREE.CanvasTexture(groundCv);
    groundTex.wrapS = THREE.RepeatWrapping;
    groundTex.wrapT = THREE.RepeatWrapping;
    groundTex.repeat.set(8, 8);
    groundTex.colorSpace = THREE.SRGBColorSpace;

    const groundPlane = new THREE.Mesh(
      new THREE.PlaneGeometry(160, 140),
      new THREE.MeshStandardMaterial({ map: groundTex, roughness: 0.92 })
    );
    groundPlane.rotation.x = -Math.PI / 2;
    groundPlane.receiveShadow = true;
    scene.add(groundPlane);

    const riverCliffMat = new THREE.MeshStandardMaterial({ color: 0xa6733b, roughness: 0.9 });
    const riverMat = new THREE.MeshStandardMaterial({ color: 0x38bdf8, roughness: 0.25, metalness: 0.1 });
    const waveMat = new THREE.MeshBasicMaterial({ color: 0xbae6fd, transparent: true, opacity: 0.75 });

    const cliffBank = new THREE.Mesh(new THREE.CylinderGeometry(8.5, 9.2, 0.45, 24), riverCliffMat);
    cliffBank.position.set(39.0, -0.08, -24.0);
    cliffBank.scale.set(1.4, 1.0, 0.9);
    scene.add(cliffBank);

    const riverWater = new THREE.Mesh(new THREE.CylinderGeometry(7.8, 7.8, 0.25, 24), riverMat);
    riverWater.position.set(39.2, -0.06, -24.0);
    riverWater.scale.set(1.4, 1.0, 0.9);
    scene.add(riverWater);

    const riverWaves: THREE.Mesh[] = [];
    for (let i = 0; i < 8; i++) {
      const wave = new THREE.Mesh(new THREE.BoxGeometry(0.95, 0.02, 0.14), waveMat);
      wave.position.set(34.5 + i * 1.1, 0.08, -26.0 + (i % 3) * 1.3);
      wave.rotation.y = -0.35;
      scene.add(wave);
      riverWaves.push(wave);
    }

    const toRawWorldX = (xPct: number) => ((xPct - 50) / 50) * WORLD_HALF_X;
    const toRawWorldZ = (yPct: number) => ((yPct - 50) / 50) * WORLD_HALF_Z;
    const toWorldX = (xPct: number) => toRawWorldX(snapPctOffRoad(xPct));
    const toWorldZ = (yPct: number) => toRawWorldZ(snapPctOffRoad(yPct));

    // 3D Scenery Builders
    const woodMat = new THREE.MeshStandardMaterial({ color: 0x854d0e, roughness: 0.85 });
    const darkWoodMat = new THREE.MeshStandardMaterial({ color: 0x5c3714, roughness: 0.85 });

    const animatedCrowns: THREE.Group[] = [];
    const buildAppleTree = (xPct: number, yPct: number, colorHex: number, scale = 1) => {
      const tree = new THREE.Group();
      const trunk = new THREE.Mesh(new THREE.CylinderGeometry(0.18, 0.24, 0.95, 10), woodMat);
      trunk.position.y = 0.48;
      trunk.castShadow = true;
      tree.add(trunk);

      const crown = new THREE.Group();
      crown.position.y = 1.25;
      const leafMat = new THREE.MeshStandardMaterial({ color: colorHex, roughness: 0.82 });
      const blobs: [number, number, number, number][] = [
        [0, 0.12, 0, 0.62],
        [-0.36, -0.08, 0.12, 0.45],
        [0.36, -0.04, 0.10, 0.46],
        [0, 0.0, -0.32, 0.45],
        [0, 0.38, 0.08, 0.42],
      ];
      blobs.forEach(([bx, by, bz, br]) => {
        const m = new THREE.Mesh(new THREE.SphereGeometry(br, 14, 14), leafMat);
        m.position.set(bx, by, bz);
        m.castShadow = true;
        crown.add(m);
      });

      tree.add(crown);
      animatedCrowns.push(crown);
      tree.scale.setScalar(scale);
      tree.position.set(toRawWorldX(xPct), 0.10, toRawWorldZ(yPct));
      scene.add(tree);
    };

    const outerTrees: [number, number, number, number][] = [
      [2, 5, 0x15803d, 0.95], [98, 5, 0x16a34a, 1.0], [2, 95, 0x15803d, 0.95], [98, 95, 0x16a34a, 1.0],
      [26, 26, 0x16a34a, 0.85], [50, 26, 0x15803d, 0.85], [74, 26, 0x16a34a, 0.85],
      [26, 50, 0x15803d, 0.85], [74, 50, 0x16a34a, 0.85],
      [26, 74, 0x16a34a, 0.85], [50, 74, 0x15803d, 0.85], [74, 74, 0x16a34a, 0.85],
    ];
    outerTrees.forEach(([tx, ty, tcol, ts]) => buildAppleTree(tx, ty, tcol, ts));

    // 3D Notice Board
    const noticeBoard = new THREE.Group();
    [-0.32, 0.32].forEach((px) => {
      const post = new THREE.Mesh(new THREE.CylinderGeometry(0.05, 0.05, 0.9, 8), darkWoodMat);
      post.position.set(px, 0.45, 0);
      noticeBoard.add(post);
    });
    const boardPanel = new THREE.Mesh(new THREE.BoxGeometry(0.90, 0.58, 0.08), woodMat);
    boardPanel.position.set(0, 0.72, 0);
    boardPanel.castShadow = true;
    noticeBoard.add(boardPanel);
    const boardInner = new THREE.Mesh(
      new THREE.BoxGeometry(0.76, 0.44, 0.09),
      new THREE.MeshStandardMaterial({ color: 0xe0b987, roughness: 0.9 })
    );
    boardInner.position.set(0, 0.72, 0);
    noticeBoard.add(boardInner);
    const boardRoof = new THREE.Mesh(
      new THREE.BoxGeometry(1.02, 0.14, 0.24),
      new THREE.MeshStandardMaterial({ color: 0x2c4c3e, roughness: 0.8 })
    );
    boardRoof.position.set(0, 1.06, 0);
    noticeBoard.add(boardRoof);
    noticeBoard.position.set(toRawWorldX(48), 0.10, toRawWorldZ(53));
    scene.add(noticeBoard);

    // 3D Wooden Park Bench
    const bench = new THREE.Group();
    const benchSeat = new THREE.Mesh(new THREE.BoxGeometry(1.1, 0.08, 0.42), woodMat);
    benchSeat.position.set(0, 0.34, 0);
    benchSeat.castShadow = true;
    bench.add(benchSeat);
    const benchBack = new THREE.Mesh(new THREE.BoxGeometry(1.1, 0.36, 0.07), woodMat);
    benchBack.position.set(0, 0.56, -0.18);
    benchBack.rotation.x = -0.14;
    bench.add(benchBack);
    [-0.44, 0.44].forEach((lx) => {
      [-0.15, 0.15].forEach((lz) => {
        const leg = new THREE.Mesh(new THREE.BoxGeometry(0.07, 0.34, 0.07), darkWoodMat);
        leg.position.set(lx, 0.17, lz);
        bench.add(leg);
      });
    });
    bench.position.set(toRawWorldX(52), 0.10, toRawWorldZ(53));
    scene.add(bench);

    // 3D Log Fence
    const fence = new THREE.Group();
    for (let i = 0; i < 4; i++) {
      const fPost = new THREE.Mesh(new THREE.CylinderGeometry(0.08, 0.08, 0.55, 10), darkWoodMat);
      fPost.position.set((i - 1.5) * 0.65, 0.275, 0);
      fPost.castShadow = true;
      fence.add(fPost);
    }
    [0.24, 0.42].forEach((ry) => {
      const rail = new THREE.Mesh(new THREE.CylinderGeometry(0.045, 0.045, 2.2, 8), woodMat);
      rail.rotation.z = Math.PI / 2;
      rail.position.set(0, ry, 0);
      fence.add(rail);
    });
    fence.position.set(toRawWorldX(96), 0.10, toRawWorldZ(96));
    fence.rotation.y = 0.28;
    scene.add(fence);

    // 3D Flower Beds
    const buildFlowerCluster = (xPct: number, yPct: number, colors: number[]) => {
      const patch = new THREE.Group();
      const stemM = new THREE.MeshStandardMaterial({ color: 0x15803d, roughness: 0.8 });
      colors.forEach((col, i) => {
        const fx = ((i % 3) - 1) * 0.24;
        const fz = (Math.floor(i / 3) - 0.5) * 0.22;
        const stem = new THREE.Mesh(new THREE.CylinderGeometry(0.02, 0.02, 0.18, 6), stemM);
        stem.position.set(fx, 0.09, fz);
        patch.add(stem);
        const blossom = new THREE.Mesh(
          new THREE.SphereGeometry(0.09, 10, 10),
          new THREE.MeshStandardMaterial({ color: col, roughness: 0.6 })
        );
        blossom.position.set(fx, 0.20, fz);
        patch.add(blossom);
      });
      patch.position.set(toRawWorldX(xPct), 0.10, toRawWorldZ(yPct));
      scene.add(patch);
    };
    buildFlowerCluster(26, 24, [0xf43f5e, 0xfef08a, 0xa855f7, 0xfb7185, 0xffffff, 0xfacc15]);
    buildFlowerCluster(50, 24, [0xffffff, 0xfef08a, 0xf472b6]);
    buildFlowerCluster(26, 76, [0xfef08a, 0xf43f5e, 0xffffff, 0xfacc15]);
    buildFlowerCluster(74, 76, [0xa855f7, 0xf472b6, 0xffffff, 0xfef08a]);

    // Awning Texture for 3D Cottages
    const awnCv = document.createElement('canvas');
    awnCv.width = 256;
    awnCv.height = 64;
    const aCtx = awnCv.getContext('2d')!;
    for (let s = 0; s < 8; s++) {
      aCtx.fillStyle = s % 2 === 0 ? '#fff8eb' : '#fde68a';
      aCtx.fillRect(s * 32, 0, 32, 64);
    }
    const awningTex = new THREE.CanvasTexture(awnCv);
    awningTex.colorSpace = THREE.SRGBColorSpace;
    const awningMat = new THREE.MeshStandardMaterial({ map: awningTex, roughness: 0.7 });

    // Shared Cottage Materials
    const wallCreamMat = new THREE.MeshStandardMaterial({ color: 0xfdf6e9, roughness: 0.82 });
    const marbleMat = new THREE.MeshStandardMaterial({ color: 0xf5f5f4, roughness: 0.45 });
    const marbleColumnMat = new THREE.MeshStandardMaterial({ color: 0xffffff, roughness: 0.35 });
    const pilasterMat = new THREE.MeshStandardMaterial({ color: 0xe7e5e4, roughness: 0.5 });
    const winGlowMat = new THREE.MeshStandardMaterial({
      color: 0xfef08a,
      emissive: 0xfacc15,
      emissiveIntensity: 0.45,
      roughness: 0.3,
    });
    const doorBlueMat = new THREE.MeshStandardMaterial({ color: 0x2563eb, roughness: 0.55 });
    const mahoganyMat = new THREE.MeshStandardMaterial({ color: 0x451a03, roughness: 0.45 });
    const redCarpetMat = new THREE.MeshStandardMaterial({ color: 0x991b1b, roughness: 0.85 });
    const stoneMat = new THREE.MeshStandardMaterial({ color: 0xd1d5db, roughness: 0.85 });
    const goldMat = new THREE.MeshStandardMaterial({ color: 0xfbbf24, metalness: 0.8, roughness: 0.25 });
    const potClayMat = new THREE.MeshStandardMaterial({ color: 0xc2410c, roughness: 0.75 });
    const potGreenMat = new THREE.MeshStandardMaterial({ color: 0x16a34a, roughness: 0.7 });

    const cottageEntries: { group: THREE.Group; artist: Artist }[] = [];

    const build3DCottage = (artist: Artist) => {
      const cottage = new THREE.Group();
      const roofColor = new THREE.Color(artist.themeColor || '#2b3c53');
      const roofMat = new THREE.MeshStandardMaterial({ color: roofColor, roughness: 0.65 });

      if (artist.isGrand) {
        const terrace = new THREE.Mesh(new THREE.BoxGeometry(1.56, 0.14, 1.32), marbleMat);
        terrace.position.set(0, 0.07, 0.04);
        terrace.castShadow = true;
        terrace.receiveShadow = true;
        cottage.add(terrace);

        const goldTrim = new THREE.Mesh(new THREE.BoxGeometry(1.60, 0.035, 1.36), goldMat);
        goldTrim.position.set(0, 0.13, 0.04);
        cottage.add(goldTrim);

        const stepLow = new THREE.Mesh(new THREE.BoxGeometry(0.68, 0.05, 0.26), marbleMat);
        stepLow.position.set(0, 0.025, 0.74);
        cottage.add(stepLow);
        const stepMid = new THREE.Mesh(new THREE.BoxGeometry(0.58, 0.08, 0.18), marbleMat);
        stepMid.position.set(0, 0.06, 0.66);
        cottage.add(stepMid);
        const carpet = new THREE.Mesh(new THREE.BoxGeometry(0.32, 0.025, 0.44), redCarpetMat);
        carpet.position.set(0, 0.09, 0.68);
        carpet.rotation.x = 0.18;
        cottage.add(carpet);

        const body = new THREE.Mesh(new THREE.BoxGeometry(1.36, 1.06, 1.02), wallCreamMat);
        body.position.set(0, 0.67, -0.02);
        body.castShadow = true;
        body.receiveShadow = true;
        cottage.add(body);

        [-0.64, 0.64].forEach((px) => {
          [-0.49, 0.45].forEach((pz) => {
            const pilaster = new THREE.Mesh(new THREE.BoxGeometry(0.10, 1.06, 0.10), pilasterMat);
            pilaster.position.set(px, 0.67, pz);
            cottage.add(pilaster);
          });
        });

        const midBelt = new THREE.Mesh(new THREE.BoxGeometry(1.42, 0.055, 1.08), goldMat);
        midBelt.position.set(0, 0.72, -0.02);
        cottage.add(midBelt);
        const topBelt = new THREE.Mesh(new THREE.BoxGeometry(1.44, 0.06, 1.10), marbleMat);
        topBelt.position.set(0, 1.21, -0.02);
        cottage.add(topBelt);

        [-0.27, 0.27].forEach((cx) => {
          const col = new THREE.Mesh(new THREE.CylinderGeometry(0.052, 0.062, 0.64, 14), marbleColumnMat);
          col.position.set(cx, 0.46, 0.62);
          col.castShadow = true;
          cottage.add(col);
          const colBase = new THREE.Mesh(new THREE.BoxGeometry(0.15, 0.05, 0.15), marbleMat);
          colBase.position.set(cx, 0.16, 0.62);
          cottage.add(colBase);
        });
        const balconyDeck = new THREE.Mesh(new THREE.BoxGeometry(0.76, 0.06, 0.30), marbleMat);
        balconyDeck.position.set(0, 0.80, 0.58);
        cottage.add(balconyDeck);
        const balconyRail = new THREE.Mesh(new THREE.BoxGeometry(0.74, 0.08, 0.03), goldMat);
        balconyRail.position.set(0, 0.87, 0.71);
        cottage.add(balconyRail);

        const doubleDoor = new THREE.Mesh(new THREE.BoxGeometry(0.36, 0.54, 0.05), mahoganyMat);
        doubleDoor.position.set(0, 0.41, 0.49);
        cottage.add(doubleDoor);
        [-0.04, 0.04].forEach((kx) => {
          const knob = new THREE.Mesh(new THREE.SphereGeometry(0.022, 8, 8), goldMat);
          knob.position.set(kx, 0.40, 0.525);
          cottage.add(knob);
        });

        [-0.46, 0.46].forEach((wx) => {
          const w1Frame = new THREE.Mesh(new THREE.BoxGeometry(0.24, 0.32, 0.05), pilasterMat);
          w1Frame.position.set(wx, 0.44, 0.49);
          cottage.add(w1Frame);
          const w1Pane = new THREE.Mesh(new THREE.BoxGeometry(0.18, 0.25, 0.06), winGlowMat);
          w1Pane.position.set(wx, 0.44, 0.495);
          cottage.add(w1Pane);
        });
        [-0.44, 0, 0.44].forEach((wx, idx) => {
          const w2W = idx === 1 ? 0.28 : 0.22;
          const w2Frame = new THREE.Mesh(new THREE.BoxGeometry(w2W + 0.06, 0.32, 0.05), goldMat);
          w2Frame.position.set(wx, 0.99, 0.49);
          cottage.add(w2Frame);
          const w2Pane = new THREE.Mesh(new THREE.BoxGeometry(w2W, 0.26, 0.06), winGlowMat);
          w2Pane.position.set(wx, 0.99, 0.495);
          cottage.add(w2Pane);
        });

        const gable = new THREE.Mesh(new THREE.CylinderGeometry(0.76, 0.76, 1.02, 3), wallCreamMat);
        gable.rotation.x = -Math.PI / 2;
        gable.scale.set(1.0, 1.0, 0.48);
        gable.position.set(0, 1.38, -0.02);
        cottage.add(gable);
        const rosette = new THREE.Mesh(new THREE.SphereGeometry(0.075, 12, 12), goldMat);
        rosette.position.set(0, 1.36, 0.51);
        cottage.add(rosette);

        const gSlopeAngle = Math.atan2(0.56, 0.70);
        const gSlabW = Math.hypot(0.56, 0.70) + 0.16;
        [-1, 1].forEach((side) => {
          const slab = new THREE.Mesh(new THREE.BoxGeometry(gSlabW, 0.09, 1.24), roofMat);
          slab.position.set(side * 0.36, 1.44, -0.02);
          slab.rotation.z = side * -gSlopeAngle;
          slab.castShadow = true;
          cottage.add(slab);
        });

        const cupolaBase = new THREE.Mesh(new THREE.BoxGeometry(0.40, 0.28, 0.40), marbleColumnMat);
        cupolaBase.position.set(0, 1.74, -0.02);
        cupolaBase.castShadow = true;
        cottage.add(cupolaBase);
        const cupolaGlow = new THREE.Mesh(new THREE.BoxGeometry(0.42, 0.16, 0.42), winGlowMat);
        cupolaGlow.position.set(0, 1.75, -0.02);
        cottage.add(cupolaGlow);
        const cupolaDome = new THREE.Mesh(new THREE.ConeGeometry(0.32, 0.28, 4), goldMat);
        cupolaDome.position.set(0, 2.00, -0.02);
        cupolaDome.rotation.y = Math.PI / 4;
        cottage.add(cupolaDome);
        const finial = new THREE.Mesh(new THREE.SphereGeometry(0.06, 12, 12), goldMat);
        finial.position.set(0, 2.16, -0.02);
        cottage.add(finial);

        [-0.58, 0.58].forEach((ux) => {
          const urn = new THREE.Mesh(new THREE.CylinderGeometry(0.09, 0.07, 0.16, 12), marbleColumnMat);
          urn.position.set(ux, 0.22, 0.58);
          cottage.add(urn);
          const bush1 = new THREE.Mesh(new THREE.SphereGeometry(0.11, 12, 12), potGreenMat);
          bush1.position.set(ux, 0.36, 0.58);
          cottage.add(bush1);
          const bush2 = new THREE.Mesh(new THREE.SphereGeometry(0.075, 12, 12), potGreenMat);
          bush2.position.set(ux, 0.49, 0.58);
          cottage.add(bush2);
        });

        cottage.scale.setScalar(0.95);
      } else if (artist.isCafe) {
        // Cozy Village Roastery & Dessert Cafe Exterior
        const cafeDeckMat = new THREE.MeshStandardMaterial({ color: 0x7c4a26, roughness: 0.78 });
        const cafeWainscotMat = new THREE.MeshStandardMaterial({ color: 0x4e2d18, roughness: 0.72 });
        const cafeAwningGreenMat = new THREE.MeshStandardMaterial({ color: 0x166534, roughness: 0.65 });
        const cafeCupMat = new THREE.MeshStandardMaterial({ color: 0xfffdf8, roughness: 0.3 });
        const cafeCoffeeMat = new THREE.MeshStandardMaterial({ color: 0x3b1d0a, roughness: 0.25 });

        const deck = new THREE.Mesh(new THREE.BoxGeometry(1.62, 0.10, 1.46), cafeDeckMat);
        deck.position.set(0, 0.05, 0.16);
        deck.castShadow = true;
        deck.receiveShadow = true;
        cottage.add(deck);

        const body = new THREE.Mesh(new THREE.BoxGeometry(1.38, 0.84, 1.02), wallCreamMat);
        body.position.set(0, 0.52, -0.05);
        body.castShadow = true;
        body.receiveShadow = true;
        cottage.add(body);

        const wainscot = new THREE.Mesh(new THREE.BoxGeometry(1.40, 0.30, 1.04), cafeWainscotMat);
        wainscot.position.set(0, 0.25, -0.05);
        cottage.add(wainscot);

        // Flat Roastery Roof + Trim
        const roofBase = new THREE.Mesh(new THREE.BoxGeometry(1.52, 0.16, 1.16), roofMat);
        roofBase.position.set(0, 1.02, -0.05);
        roofBase.castShadow = true;
        cottage.add(roofBase);
        const signboard = new THREE.Mesh(new THREE.BoxGeometry(1.04, 0.16, 0.10), cafeWainscotMat);
        signboard.position.set(0, 1.18, 0.42);
        cottage.add(signboard);

        // Rooftop Giant 3D Coffee Cup & Saucer Sign + Steam
        const signSaucer = new THREE.Mesh(new THREE.CylinderGeometry(0.28, 0.20, 0.04, 18), cafeCupMat);
        signSaucer.position.set(0, 1.14, -0.08);
        cottage.add(signSaucer);
        const signCup = new THREE.Mesh(new THREE.CylinderGeometry(0.20, 0.14, 0.24, 18), cafeCupMat);
        signCup.position.set(0, 1.28, -0.08);
        signCup.castShadow = true;
        cottage.add(signCup);
        const signCoffee = new THREE.Mesh(new THREE.CylinderGeometry(0.175, 0.175, 0.02, 16), cafeCoffeeMat);
        signCoffee.position.set(0, 1.395, -0.08);
        cottage.add(signCoffee);
        const signHandle = new THREE.Mesh(new THREE.TorusGeometry(0.08, 0.025, 8, 14, Math.PI), cafeCupMat);
        signHandle.rotation.z = -Math.PI / 2;
        signHandle.position.set(0.20, 1.28, -0.08);
        cottage.add(signHandle);
        [0, 1, 2].forEach((si) => {
          const steam = new THREE.Mesh(
            new THREE.SphereGeometry(0.045 - si * 0.008, 8, 8),
            new THREE.MeshStandardMaterial({ color: 0xffffff, transparent: true, opacity: 0.72, roughness: 0.9 })
          );
          steam.position.set((si - 1) * 0.05, 1.50 + si * 0.09, -0.08);
          cottage.add(steam);
        });

        // Striped Cafe Awning (Green & Cream)
        const awningFrame = new THREE.Mesh(new THREE.BoxGeometry(1.42, 0.05, 0.42), awningMat);
        awningFrame.position.set(0, 0.78, 0.62);
        awningFrame.rotation.x = 0.34;
        cottage.add(awningFrame);
        for (let s = 0; s < 7; s++) {
          if (s % 2 === 0) {
            const stripe = new THREE.Mesh(new THREE.BoxGeometry(0.19, 0.058, 0.43), cafeAwningGreenMat);
            stripe.position.set((s - 3) * 0.20, 0.78, 0.62);
            stripe.rotation.x = 0.34;
            cottage.add(stripe);
          }
        }

        // Wide Cafe Display Window & Glass Entry Door
        const winFrame = new THREE.Mesh(new THREE.BoxGeometry(0.68, 0.42, 0.05), darkWoodMat);
        winFrame.position.set(-0.24, 0.50, 0.46);
        cottage.add(winFrame);
        const winPane = new THREE.Mesh(new THREE.BoxGeometry(0.60, 0.34, 0.06), winGlowMat);
        winPane.position.set(-0.24, 0.50, 0.465);
        cottage.add(winPane);

        const cafeDoor = new THREE.Mesh(new THREE.BoxGeometry(0.32, 0.56, 0.05), cafeWainscotMat);
        cafeDoor.position.set(0.36, 0.38, 0.46);
        cottage.add(cafeDoor);
        const doorGlass = new THREE.Mesh(new THREE.BoxGeometry(0.20, 0.26, 0.06), winGlowMat);
        doorGlass.position.set(0.36, 0.48, 0.465);
        cottage.add(doorGlass);

        // Outdoor Bistro Terrace Table & 2 Mini Cups on Front Deck
        const patioLeg = new THREE.Mesh(new THREE.CylinderGeometry(0.03, 0.04, 0.22, 8), darkWoodMat);
        patioLeg.position.set(-0.36, 0.21, 0.66);
        cottage.add(patioLeg);
        const patioTop = new THREE.Mesh(new THREE.CylinderGeometry(0.20, 0.20, 0.03, 14), cafeCupMat);
        patioTop.position.set(-0.36, 0.33, 0.66);
        cottage.add(patioTop);
        [-0.07, 0.07].forEach((cx) => {
          const tinyCup = new THREE.Mesh(new THREE.CylinderGeometry(0.03, 0.025, 0.05, 8), cafeCupMat);
          tinyCup.position.set(-0.36 + cx, 0.37, 0.66);
          cottage.add(tinyCup);
        });

        [-0.64, 0.64].forEach((px) => {
          const pot = new THREE.Mesh(new THREE.CylinderGeometry(0.08, 0.06, 0.14, 10), potClayMat);
          pot.position.set(px, 0.17, 0.64);
          cottage.add(pot);
          const bush = new THREE.Mesh(new THREE.SphereGeometry(0.10, 10, 10), potGreenMat);
          bush.position.set(px, 0.29, 0.64);
          cottage.add(bush);
        });

        cottage.scale.setScalar(0.95);
      } else if (artist.isPlaza) {
        // === 3D CENTRAL CITY PLAZA LANDMARK (CRISP-OUTLINED ARCHWAY + GLASS PAVILION + STREETLIGHT CONES) ===
        const plazaEdgeMat = new THREE.LineBasicMaterial({ color: 0x1e293b });
        const addPlazaOutlinedBox = (
          parent: THREE.Object3D,
          w: number,
          h: number,
          d: number,
          x: number,
          y: number,
          z: number,
          mat: THREE.Material
        ) => {
          const m = new THREE.Mesh(new THREE.BoxGeometry(w, h, d), mat);
          m.position.set(x, y, z);
          m.castShadow = true;
          m.receiveShadow = true;
          parent.add(m);
          const edges = new THREE.LineSegments(
            new THREE.EdgesGeometry(new THREE.BoxGeometry(w + 0.005, h + 0.005, d + 0.005)),
            plazaEdgeMat
          );
          edges.position.set(x, y, z);
          parent.add(edges);
          return m;
        };

        const plazaSidewalkMat = new THREE.MeshStandardMaterial({ color: 0xf3f1ec, roughness: 0.65 });
        const plazaCurbMat = new THREE.MeshStandardMaterial({ color: 0xd6d3cd, roughness: 0.6 });
        const plazaGlassMat = new THREE.MeshStandardMaterial({
          color: 0xe0f2fe,
          transparent: true,
          opacity: 0.42,
          roughness: 0.15,
        });
        const ironLampMat = new THREE.MeshStandardMaterial({ color: 0x1e293b, metalness: 0.5, roughness: 0.35 });

        addPlazaOutlinedBox(cottage, 1.88, 0.07, 1.56, 0, 0.035, 0.06, plazaCurbMat);
        addPlazaOutlinedBox(cottage, 1.74, 0.06, 1.42, 0, 0.085, 0.06, plazaSidewalkMat);

        [-0.64, 0.64].forEach((px) => {
          addPlazaOutlinedBox(cottage, 0.22, 1.22, 0.22, px, 0.72, -0.36, marbleColumnMat);
          addPlazaOutlinedBox(cottage, 0.28, 0.09, 0.28, px, 0.15, -0.36, plazaCurbMat);
          addPlazaOutlinedBox(cottage, 0.28, 0.09, 0.28, px, 1.30, -0.36, plazaCurbMat);
        });
        addPlazaOutlinedBox(cottage, 1.66, 0.32, 0.28, 0, 1.48, -0.36, wallCreamMat);
        addPlazaOutlinedBox(cottage, 1.74, 0.08, 0.34, 0, 1.68, -0.36, roofMat);

        const pSignCv = document.createElement('canvas');
        pSignCv.width = 512;
        pSignCv.height = 112;
        const psCtx = pSignCv.getContext('2d');
        if (psCtx) {
          psCtx.fillStyle = '#faf8f5';
          psCtx.fillRect(0, 0, 512, 112);
          psCtx.strokeStyle = '#1e293b';
          psCtx.lineWidth = 8;
          psCtx.strokeRect(4, 4, 504, 104);
          psCtx.fillStyle = '#1e293b';
          psCtx.font = '900 40px sans-serif';
          psCtx.textAlign = 'center';
          psCtx.textBaseline = 'middle';
          psCtx.fillText('ART VILLAGE CITY', 256, 56);
        }
        const pSignPlane = new THREE.Mesh(
          new THREE.PlaneGeometry(1.54, 0.25),
          new THREE.MeshBasicMaterial({ map: new THREE.CanvasTexture(pSignCv) })
        );
        pSignPlane.position.set(0, 1.48, -0.215);
        cottage.add(pSignPlane);

        addPlazaOutlinedBox(cottage, 0.88, 0.10, 0.76, 0, 0.16, 0.22, wallCreamMat);
        addPlazaOutlinedBox(cottage, 0.82, 0.64, 0.70, 0, 0.53, 0.22, plazaGlassMat);
        addPlazaOutlinedBox(cottage, 0.92, 0.10, 0.80, 0, 0.90, 0.22, wallCreamMat);
        addPlazaOutlinedBox(cottage, 0.44, 0.24, 0.36, 0, 0.32, 0.22, winGlowMat);

        const coneBeamMat = new THREE.MeshBasicMaterial({
          color: 0xfffbeb,
          transparent: true,
          opacity: 0.18,
          side: THREE.DoubleSide,
          depthWrite: false,
        });
        [-0.74, 0.74].forEach((lx) => {
          const pole = new THREE.Mesh(new THREE.CylinderGeometry(0.025, 0.035, 1.12, 8), ironLampMat);
          pole.position.set(lx, 0.67, 0.48);
          cottage.add(pole);
          const arm = new THREE.Mesh(new THREE.BoxGeometry(0.22, 0.03, 0.03), ironLampMat);
          arm.position.set(lx > 0 ? lx - 0.09 : lx + 0.09, 1.22, 0.48);
          cottage.add(arm);
          const headX = lx > 0 ? lx - 0.18 : lx + 0.18;
          const globe = new THREE.Mesh(new THREE.BoxGeometry(0.10, 0.04, 0.07), winGlowMat);
          globe.position.set(headX, 1.20, 0.48);
          cottage.add(globe);
          const beam = new THREE.Mesh(new THREE.ConeGeometry(0.32, 1.08, 16, 1, true), coneBeamMat);
          beam.position.set(headX, 0.66, 0.48);
          cottage.add(beam);
        });

        cottage.scale.setScalar(0.95);
      } else {
        // Main house wall
        const body = new THREE.Mesh(new THREE.BoxGeometry(1.16, 0.76, 1.02), wallCreamMat);
        body.position.set(0, 0.38, 0);
        body.castShadow = true;
        body.receiveShadow = true;
        cottage.add(body);

        // Pitched Gable Wall
        const gable = new THREE.Mesh(new THREE.CylinderGeometry(0.67, 0.67, 1.00, 3), wallCreamMat);
        gable.rotation.x = -Math.PI / 2;
        gable.scale.set(1.0, 1.0, 0.55);
        gable.position.set(0, 0.94, 0);
        cottage.add(gable);

        // Two Pitched Roof Slabs + Ridge
        const slopeAngle = Math.atan2(0.56, 0.58);
        const slabW = Math.hypot(0.56, 0.58) + 0.16;
        [-1, 1].forEach((side) => {
          const slab = new THREE.Mesh(new THREE.BoxGeometry(slabW, 0.08, 1.24), roofMat);
          slab.position.set(side * 0.31, 1.04, 0);
          slab.rotation.z = side * -slopeAngle;
          slab.castShadow = true;
          cottage.add(slab);
        });
        const ridge = new THREE.Mesh(new THREE.BoxGeometry(0.10, 0.08, 1.26), roofMat);
        ridge.position.set(0, 1.30, 0);
        cottage.add(ridge);

        // Striped Front Awning
        const awning = new THREE.Mesh(new THREE.BoxGeometry(1.10, 0.06, 0.34), awningMat);
        awning.position.set(0, 0.68, 0.60);
        awning.rotation.x = 0.35;
        cottage.add(awning);

        // Glowing Front Window & Lantern
        const winFrame = new THREE.Mesh(new THREE.BoxGeometry(0.34, 0.32, 0.05), darkWoodMat);
        winFrame.position.set(-0.26, 0.42, 0.51);
        cottage.add(winFrame);
        const winPane = new THREE.Mesh(new THREE.BoxGeometry(0.27, 0.25, 0.06), winGlowMat);
        winPane.position.set(-0.26, 0.42, 0.515);
        cottage.add(winPane);

        const lantern = new THREE.Mesh(new THREE.SphereGeometry(0.055, 10, 10), winGlowMat);
        lantern.position.set(0.42, 0.54, 0.56);
        cottage.add(lantern);

        // Blue Front Door + Gold Handle + Doorstep
        const door = new THREE.Mesh(new THREE.BoxGeometry(0.30, 0.48, 0.05), doorBlueMat);
        door.position.set(0.16, 0.25, 0.51);
        cottage.add(door);
        const knob = new THREE.Mesh(new THREE.SphereGeometry(0.025, 8, 8), goldMat);
        knob.position.set(0.25, 0.24, 0.545);
        cottage.add(knob);
        const step = new THREE.Mesh(new THREE.BoxGeometry(0.42, 0.06, 0.24), stoneMat);
        step.position.set(0.16, 0.03, 0.62);
        cottage.add(step);

        // Flanking Miniature Flower Pots
        [-0.46, 0.46].forEach((px, idx) => {
          const pot = new THREE.Mesh(new THREE.CylinderGeometry(0.08, 0.06, 0.14, 10), potClayMat);
          pot.position.set(px, 0.07, 0.60);
          cottage.add(pot);
          const bush = new THREE.Mesh(new THREE.SphereGeometry(0.09, 10, 10), potGreenMat);
          bush.position.set(px, 0.18, 0.60);
          cottage.add(bush);
          const flower = new THREE.Mesh(
            new THREE.SphereGeometry(0.045, 8, 8),
            new THREE.MeshStandardMaterial({ color: idx === 0 ? 0xf472b6 : 0xfef08a })
          );
          flower.position.set(px, 0.25, 0.60);
          cottage.add(flower);
        });

        cottage.scale.setScalar(0.88);
      }

      cottage.position.set(toWorldX(artist.coordinates.x), 0.10, toWorldZ(artist.coordinates.y));
      scene.add(cottage);
      cottageEntries.push({ group: cottage, artist });
    };

    filteredArtists.forEach(build3DCottage);

    clickableMeshesRef.current = [];
    cottageEntries.forEach(({ group, artist }) => {
      group.traverse((child) => {
        if ((child as THREE.Mesh).isMesh) {
          clickableMeshesRef.current.push({ mesh: child as THREE.Mesh, artist });
        }
      });
    });

    // Add Crisp Architectural Dark Outlines (EdgesGeometry) to All Village Buildings & Landmarks
    const wmOutlineEdgeMat = new THREE.LineBasicMaterial({ color: 0x1e293b });
    cottageEntries.forEach(({ group, artist }) => {
      if (artist.isPlaza) return;
      const boxChildren: THREE.Mesh[] = [];
      group.traverse((child) => {
        const m = child as THREE.Mesh;
        if (m.isMesh && m.geometry && m.geometry.type === 'BoxGeometry') {
          boxChildren.push(m);
        }
      });
      boxChildren.forEach((m) => {
        const edges = new THREE.LineSegments(new THREE.EdgesGeometry(m.geometry), wmOutlineEdgeMat);
        edges.position.copy(m.position);
        edges.rotation.copy(m.rotation);
        edges.scale.copy(m.scale);
        if (m.parent) m.parent.add(edges);
      });
    });

    // === WIDE MULTI-BLOCK CITY ROAD NETWORK (4 VERTICAL & 4 HORIZONTAL 2-LANE STREETS + 64 ZEBRA CROSSWALKS + 25 RAISED CITY BLOCKS) ===
    const cityGridW = 64.0;
    const cityGridD = 52.0;
    const pctToCvX = (xPct: number) => ((toRawWorldX(xPct) + cityGridW / 2) / cityGridW) * 2048;
    const pctToCvY = (yPct: number) => ((toRawWorldZ(yPct) + cityGridD / 2) / cityGridD) * 2048;

    const roadGridCv = document.createElement('canvas');
    roadGridCv.width = 2048;
    roadGridCv.height = 2048;
    const rgCtx = roadGridCv.getContext('2d');
    if (rgCtx) {
      rgCtx.fillStyle = '#475569';
      rgCtx.fillRect(0, 0, 2048, 2048);

      const roadPcts = [14, 38, 62, 86];
      const roadHalfPct = 3.2;
      const rPxW = ((roadHalfPct * 2) / 100) * WORLD_HALF_X * 2 * (2048 / cityGridW);
      const rPxH = ((roadHalfPct * 2) / 100) * WORLD_HALF_Z * 2 * (2048 / cityGridD);

      rgCtx.strokeStyle = '#f8fafc';
      rgCtx.lineWidth = 5;
      rgCtx.setLineDash([22, 18]);
      roadPcts.forEach((rxPct) => {
        const cx = pctToCvX(rxPct);
        rgCtx.beginPath();
        rgCtx.moveTo(cx, 0);
        rgCtx.lineTo(cx, 2048);
        rgCtx.stroke();
      });
      roadPcts.forEach((ryPct) => {
        const cy = pctToCvY(ryPct);
        rgCtx.beginPath();
        rgCtx.moveTo(0, cy);
        rgCtx.lineTo(2048, cy);
        rgCtx.stroke();
      });
      rgCtx.setLineDash([]);

      roadPcts.forEach((rxPct) => {
        const cx = pctToCvX(rxPct);
        roadPcts.forEach((ryPct) => {
          const cy = pctToCvY(ryPct);
          rgCtx.fillStyle = '#475569';
          rgCtx.fillRect(cx - rPxW * 0.85, cy - rPxH * 0.85, rPxW * 1.7, rPxH * 1.7);

          rgCtx.fillStyle = '#f8fafc';
          rgCtx.fillRect(cx - rPxW * 0.82, cy - rPxH * 0.44, 5, rPxH * 0.88);
          rgCtx.fillRect(cx + rPxW * 0.82 - 5, cy - rPxH * 0.44, 5, rPxH * 0.88);
          rgCtx.fillRect(cx - rPxW * 0.44, cy - rPxH * 0.82, rPxW * 0.88, 5);
          rgCtx.fillRect(cx - rPxW * 0.44, cy + rPxH * 0.82 - 5, rPxW * 0.88, 5);

          for (let s = 0; s < 5; s++) {
            const frac = -0.36 + s * 0.18;
            [-0.64, 0.50].forEach((side) => {
              rgCtx.fillStyle = '#f8fafc';
              rgCtx.fillRect(cx + side * rPxW, cy + frac * rPxH - 4, rPxW * 0.16, 8);
            });
            [-0.64, 0.50].forEach((side) => {
              rgCtx.fillStyle = '#f8fafc';
              rgCtx.fillRect(cx + frac * rPxW - 4, cy + side * rPxH, 8, rPxH * 0.16);
            });
          }
        });
      });
    }

    const roadGridTex = new THREE.CanvasTexture(roadGridCv);
    roadGridTex.colorSpace = THREE.SRGBColorSpace;
    const cityRoadPlane = new THREE.Mesh(
      new THREE.PlaneGeometry(cityGridW, cityGridD),
      new THREE.MeshStandardMaterial({ map: roadGridTex, roughness: 0.85 })
    );
    cityRoadPlane.rotation.x = -Math.PI / 2;
    cityRoadPlane.position.set(0, 0.006, 0);
    cityRoadPlane.receiveShadow = true;
    scene.add(cityRoadPlane);

    const wmCurbMat = new THREE.MeshStandardMaterial({ color: 0xd6d3cd, roughness: 0.68 });
    const wmSidewalkMat = new THREE.MeshStandardMaterial({ color: 0xe5e7eb, roughness: 0.72 });
    const wmLawnMat = new THREE.MeshStandardMaterial({ color: 0x65a30d, roughness: 0.85 });
    const wmLawnLightMat = new THREE.MeshStandardMaterial({ color: 0x84cc16, roughness: 0.85 });
    const addWmOutlinedBox = (
      parent: THREE.Object3D,
      bw: number,
      bh: number,
      bd: number,
      bx: number,
      by: number,
      bz: number,
      mat: THREE.Material
    ) => {
      const m = new THREE.Mesh(new THREE.BoxGeometry(bw, bh, bd), mat);
      m.position.set(bx, by, bz);
      m.castShadow = true;
      m.receiveShadow = true;
      parent.add(m);
      const edges = new THREE.LineSegments(
        new THREE.EdgesGeometry(new THREE.BoxGeometry(bw + 0.006, bh + 0.006, bd + 0.006)),
        wmOutlineEdgeMat
      );
      edges.position.set(bx, by, bz);
      parent.add(edges);
      return m;
    };

    const blockColsPct: [number, number][] = [
      [-14.5, 10.4],
      [17.6, 34.4],
      [41.6, 58.4],
      [65.6, 82.4],
      [89.6, 114.5],
    ];
    const blockRowsPct: [number, number][] = [
      [-12.5, 10.4],
      [17.6, 34.4],
      [41.6, 58.4],
      [65.6, 82.4],
      [89.6, 112.5],
    ];

    blockColsPct.forEach(([xMinP, xMaxP], ci) => {
      const wx1 = toRawWorldX(xMinP);
      const wx2 = toRawWorldX(xMaxP);
      const bw = wx2 - wx1;
      const bcx = (wx1 + wx2) * 0.5;
      blockRowsPct.forEach(([yMinP, yMaxP], ri) => {
        const wz1 = toRawWorldZ(yMinP);
        const wz2 = toRawWorldZ(yMaxP);
        const bd = wz2 - wz1;
        const bcz = (wz1 + wz2) * 0.5;

        addWmOutlinedBox(scene, bw, 0.08, bd, bcx, 0.04, bcz, wmSidewalkMat);

        const isCenterPlazaBlock = ci === 2 && ri === 2;
        addWmOutlinedBox(
          scene,
          Math.max(1.0, bw - 0.85),
          0.03,
          Math.max(1.0, bd - 0.85),
          bcx,
          0.095,
          bcz,
          isCenterPlazaBlock ? wmCurbMat : (ci + ri) % 2 === 0 ? wmLawnMat : wmLawnLightMat
        );
      });
    });

    const extraBuildingObstacles: Array<{ minX: number; maxX: number; minZ: number; maxZ: number }> = [];
    const bldgPalette = [0xc2593f, 0xe7e5e4, 0xd97706, 0x9a5b32, 0x64748b, 0xf5f0e6, 0xb45309];
    const roofDarkMat = new THREE.MeshStandardMaterial({ color: 0x334155, roughness: 0.65 });
    const roofTerraMat = new THREE.MeshStandardMaterial({ color: 0x9a3412, roughness: 0.6 });
    const roofBrownMat = new THREE.MeshStandardMaterial({ color: 0x5c3714, roughness: 0.65 });
    const winDayMat = new THREE.MeshStandardMaterial({
      color: 0xe0f2fe,
      emissive: 0xbae6fd,
      emissiveIntensity: 0.22,
      roughness: 0.2,
    });
    const winWarmMat = new THREE.MeshStandardMaterial({
      color: 0xfef9c3,
      emissive: 0xfde047,
      emissiveIntensity: 0.35,
      roughness: 0.2,
    });
    const solarMat = new THREE.MeshStandardMaterial({ color: 0x1d4ed8, metalness: 0.5, roughness: 0.25 });
    const hvacMat = new THREE.MeshStandardMaterial({ color: 0xcbd5e1, roughness: 0.5 });
    const hedgeGreenMat = new THREE.MeshStandardMaterial({ color: 0x15803d, roughness: 0.78 });
    const parkPathMat = new THREE.MeshStandardMaterial({ color: 0xe6ccb2, roughness: 0.82 });

    const buildDecorativeCityLot = (wx: number, wz: number, seedIdx: number, isOuterBlock: boolean) => {
      const lotGrp = new THREE.Group();
      lotGrp.position.set(wx, 0.10, wz);
      const styleType = seedIdx % 5;
      const wallCol = bldgPalette[seedIdx % bldgPalette.length];
      const wallMat = new THREE.MeshStandardMaterial({ color: wallCol, roughness: 0.72 });

      if (!isOuterBlock && styleType === 4) {
        addWmOutlinedBox(lotGrp, 2.2, 0.025, 0.42, 0, 0.015, 0, parkPathMat);
        addWmOutlinedBox(lotGrp, 0.42, 0.025, 2.0, 0, 0.015, 0, parkPathMat);
        addWmOutlinedBox(lotGrp, 0.75, 0.03, 0.75, 0, 0.02, 0, wmCurbMat);

        const trunk = new THREE.Mesh(new THREE.CylinderGeometry(0.12, 0.16, 0.75, 8), woodMat);
        trunk.position.y = 0.38;
        lotGrp.add(trunk);
        const crown = new THREE.Mesh(new THREE.SphereGeometry(0.52, 12, 12), hedgeGreenMat);
        crown.position.y = 0.95;
        lotGrp.add(crown);

        [
          [-0.78, -0.68],
          [0.78, -0.68],
          [-0.78, 0.68],
          [0.78, 0.68],
        ].forEach(([hx, hz]) => {
          const bush = new THREE.Mesh(new THREE.SphereGeometry(0.22, 10, 10), hedgeGreenMat);
          bush.position.set(hx, 0.20, hz);
          lotGrp.add(bush);
        });
        scene.add(lotGrp);
        extraBuildingObstacles.push({ minX: wx - 0.45, maxX: wx + 0.45, minZ: wz - 0.45, maxZ: wz + 0.45 });
        return;
      }

      if (styleType === 0 || styleType === 2 || isOuterBlock) {
        const bw = isOuterBlock ? 2.15 : 1.72;
        const bd = isOuterBlock ? 1.85 : 1.48;
        const floors = isOuterBlock ? 3 + (seedIdx % 3) : 2 + (seedIdx % 2);
        const bh = floors * 0.78 + 0.25;

        addWmOutlinedBox(lotGrp, bw, bh, bd, 0, bh / 2, 0, wallMat);
        addWmOutlinedBox(lotGrp, bw + 0.14, 0.12, bd + 0.14, 0, bh + 0.06, 0, wmCurbMat);
        addWmOutlinedBox(lotGrp, bw - 0.16, 0.06, bd - 0.16, 0, bh + 0.13, 0, roofDarkMat);

        addWmOutlinedBox(lotGrp, 0.38, 0.22, 0.32, -bw * 0.22, bh + 0.24, -bd * 0.18, hvacMat);
        const solarPanel = addWmOutlinedBox(lotGrp, 0.48, 0.04, 0.34, bw * 0.20, bh + 0.22, 0.12, solarMat);
        solarPanel.rotation.x = 0.28;

        for (let f = 0; f < floors; f++) {
          const wy = 0.52 + f * 0.76;
          [-bw * 0.26, 0, bw * 0.26].forEach((wxOff, wi) => {
            const wMat = (f + wi + seedIdx) % 2 === 0 ? winWarmMat : winDayMat;
            addWmOutlinedBox(lotGrp, 0.28, 0.38, 0.04, wxOff, wy, bd / 2 + 0.02, wMat);
            addWmOutlinedBox(lotGrp, 0.28, 0.38, 0.04, wxOff, wy, -bd / 2 - 0.02, wMat);
          });
        }

        scene.add(lotGrp);
        extraBuildingObstacles.push({
          minX: wx - bw * 0.56,
          maxX: wx + bw * 0.56,
          minZ: wz - bd * 0.56,
          maxZ: wz + bd * 0.56,
        });
      } else if (styleType === 1) {
        [-0.58, 0.58].forEach((hxOff, hi) => {
          const subH = new THREE.Group();
          subH.position.set(hxOff, 0, hi === 0 ? -0.12 : 0.12);
          const hMat = new THREE.MeshStandardMaterial({
            color: bldgPalette[(seedIdx + hi * 2) % bldgPalette.length],
            roughness: 0.75,
          });
          addWmOutlinedBox(subH, 0.92, 0.72, 0.86, 0, 0.36, 0, hMat);
          const rMat = hi === 0 ? roofTerraMat : roofBrownMat;
          [-1, 1].forEach((side) => {
            const rSlab = addWmOutlinedBox(subH, 0.62, 0.07, 0.96, side * 0.24, 0.88, 0, rMat);
            rSlab.rotation.z = side * -0.58;
          });
          addWmOutlinedBox(subH, 0.22, 0.26, 0.04, -0.18, 0.40, 0.44, winWarmMat);
          addWmOutlinedBox(subH, 0.18, 0.38, 0.04, 0.20, 0.20, 0.44, roofBrownMat);
          lotGrp.add(subH);
        });
        const yardTree = new THREE.Mesh(new THREE.SphereGeometry(0.24, 10, 10), hedgeGreenMat);
        yardTree.position.set(0, 0.32, 0.52);
        lotGrp.add(yardTree);

        scene.add(lotGrp);
        extraBuildingObstacles.push({ minX: wx - 1.15, maxX: wx + 1.15, minZ: wz - 0.75, maxZ: wz + 0.75 });
      } else {
        const bw = 1.95, bh = 1.45, bd = 1.38;
        addWmOutlinedBox(lotGrp, bw, bh, bd, 0, bh / 2, 0, wallMat);
        addWmOutlinedBox(lotGrp, 0.68, bh + 0.28, bd + 0.10, 0, (bh + 0.28) / 2, 0.04, wallMat);
        addWmOutlinedBox(lotGrp, bw + 0.14, 0.12, bd + 0.14, 0, bh + 0.06, 0, wmCurbMat);
        addWmOutlinedBox(lotGrp, 0.78, 0.12, bd + 0.18, 0, bh + 0.34, 0.04, roofDarkMat);
        [-0.62, 0.62].forEach((wxOff) => {
          addWmOutlinedBox(lotGrp, 0.32, 0.36, 0.04, wxOff, 0.48, bd / 2 + 0.02, winDayMat);
          addWmOutlinedBox(lotGrp, 0.32, 0.36, 0.04, wxOff, 1.02, bd / 2 + 0.02, winWarmMat);
        });
        addWmOutlinedBox(lotGrp, 0.36, 0.48, 0.05, 0, 0.25, bd / 2 + 0.06, roofBrownMat);

        scene.add(lotGrp);
        extraBuildingObstacles.push({ minX: wx - 1.08, maxX: wx + 1.08, minZ: wz - 0.80, maxZ: wz + 0.80 });
      }
    };

    const blockSubLotPctsX: [number, number][] = [
      [-7, 5],
      [22, 30],
      [46, 54],
      [70, 78],
      [95, 107],
    ];
    const blockSubLotPctsY: [number, number][] = [
      [-5, 5],
      [22, 30],
      [46, 54],
      [70, 78],
      [95, 105],
    ];

    let lotSeed = 0;
    blockSubLotPctsX.forEach((xPair, bci) => {
      blockSubLotPctsY.forEach((yPair, bri) => {
        const isOuter = bci === 0 || bci === 4 || bri === 0 || bri === 4;
        const isCenterBlock = bci === 2 && bri === 2;
        xPair.forEach((lxPct) => {
          yPair.forEach((lyPct) => {
            lotSeed++;
            if (isCenterBlock) return;
            const wx = toRawWorldX(lxPct);
            const wz = toRawWorldZ(lyPct);
            const occupied = cottageEntries.some(({ artist }) => {
              const ax = toWorldX(artist.coordinates.x);
              const az = toWorldZ(artist.coordinates.y);
              return Math.hypot(ax - wx, az - wz) < 2.15;
            });
            if (!occupied) {
              buildDecorativeCityLot(wx, wz, lotSeed, isOuter);
            }
          });
        });
      });
    });

    const carWinMat = new THREE.MeshStandardMaterial({ color: 0xbae6fd, roughness: 0.2 });
    const wheelDarkMat = new THREE.MeshStandardMaterial({ color: 0x1e293b, roughness: 0.6 });
    const buildRoadVehicle = (wx: number, wz: number, rotY: number, colorHex: number, isBus = false) => {
      const vGrp = new THREE.Group();
      vGrp.position.set(wx, 0.01, wz);
      vGrp.rotation.y = rotY;
      const bodyMat = new THREE.MeshStandardMaterial({ color: colorHex, roughness: 0.35 });
      const len = isBus ? 1.55 : 0.86;
      const wid = isBus ? 0.54 : 0.46;
      const hgt = isBus ? 0.52 : 0.28;
      addWmOutlinedBox(vGrp, len, hgt, wid, 0, hgt / 2 + 0.08, 0, bodyMat);
      if (!isBus) {
        addWmOutlinedBox(vGrp, len * 0.55, 0.22, wid * 0.88, -0.05, hgt + 0.18, 0, bodyMat);
        addWmOutlinedBox(vGrp, len * 0.58, 0.18, wid * 0.82, -0.05, hgt + 0.18, 0, carWinMat);
      } else {
        addWmOutlinedBox(vGrp, len * 0.88, 0.22, wid * 0.94, 0, hgt * 0.72 + 0.08, 0, carWinMat);
      }
      [-len * 0.32, len * 0.32].forEach((wxOff) => {
        [-wid * 0.48, wid * 0.48].forEach((wzOff) => {
          const wh = new THREE.Mesh(new THREE.CylinderGeometry(0.10, 0.10, 0.06, 10), wheelDarkMat);
          wh.rotation.x = Math.PI / 2;
          wh.position.set(wxOff, 0.10, wzOff);
          vGrp.add(wh);
        });
      });
      scene.add(vGrp);
    };

    (
      [
        [26, 37.1, 0, 0xfacc15, false],
        [50, 38.9, Math.PI, 0x3b82f6, false],
        [74, 37.1, 0, 0xef4444, false],
        [26, 62.9, Math.PI, 0xf8fafc, true],
        [50, 61.1, 0, 0xfacc15, false],
        [74, 62.9, Math.PI, 0x10b981, true],
        [26, 13.1, 0, 0xef4444, false],
        [74, 86.9, Math.PI, 0xfacc15, false],
        [37.1, 26, Math.PI / 2, 0x3b82f6, false],
        [38.9, 50, -Math.PI / 2, 0xef4444, false],
        [37.1, 74, Math.PI / 2, 0xfacc15, false],
        [62.9, 26, -Math.PI / 2, 0xf8fafc, true],
        [61.1, 50, Math.PI / 2, 0x3b82f6, false],
        [62.9, 74, -Math.PI / 2, 0xef4444, false],
        [13.1, 50, Math.PI / 2, 0xfacc15, false],
        [86.9, 50, -Math.PI / 2, 0x3b82f6, false],
      ] as [number, number, number, number, boolean][]
    ).forEach(([vxPct, vyPct, rotY, col, isBus]) => {
      buildRoadVehicle(toRawWorldX(vxPct), toRawWorldZ(vyPct), rotY, col, isBus);
    });

    const wmPoleMat = new THREE.MeshStandardMaterial({ color: 0x1e293b, metalness: 0.45, roughness: 0.35 });
    const wmLampGlowMat = new THREE.MeshStandardMaterial({ color: 0xfffbeb, emissive: 0xfde047, emissiveIntensity: 0.85 });
    const wmConeMat = new THREE.MeshBasicMaterial({
      color: 0xfffbeb,
      transparent: true,
      opacity: 0.14,
      side: THREE.DoubleSide,
      depthWrite: false,
    });
    (
      [
        [34.2, 34.2, 1],
        [41.8, 34.2, -1],
        [58.2, 34.2, 1],
        [65.8, 34.2, -1],
        [34.2, 65.8, 1],
        [41.8, 65.8, -1],
        [58.2, 65.8, 1],
        [65.8, 65.8, -1],
      ] as [number, number, number][]
    ).forEach(([lxPct, lzPct, dirX]) => {
      const sLamp = new THREE.Group();
      sLamp.position.set(toRawWorldX(lxPct), 0.08, toRawWorldZ(lzPct));
      const pole = new THREE.Mesh(new THREE.CylinderGeometry(0.03, 0.04, 1.85, 8), wmPoleMat);
      pole.position.y = 0.92;
      sLamp.add(pole);
      addWmOutlinedBox(sLamp, 0.38, 0.04, 0.04, dirX * 0.18, 1.86, 0, wmPoleMat);
      addWmOutlinedBox(sLamp, 0.14, 0.04, 0.09, dirX * 0.34, 1.83, 0, wmLampGlowMat);
      const cone = new THREE.Mesh(new THREE.ConeGeometry(0.54, 1.80, 14, 1, true), wmConeMat);
      cone.position.set(dirX * 0.34, 0.92, 0);
      sLamp.add(cone);
      scene.add(sLamp);
    });

    const skyCloudMat = new THREE.MeshBasicMaterial({ color: 0xffffff });
    [
      [-16, 13.5, -18],
      [2, 14.2, -20],
      [18, 13.0, -16],
      [-20, 12.8, 4],
      [20, 13.4, 6],
    ].forEach(([cx, cy, cz]) => {
      const cl = new THREE.Group();
      cl.position.set(cx, cy, cz);
      [
        [0, 0, 0, 1.15],
        [-0.85, -0.1, 0.1, 0.85],
        [0.85, -0.08, -0.1, 0.88],
      ].forEach(([px, py, pz, pr]) => {
        const puff = new THREE.Mesh(new THREE.SphereGeometry(pr, 12, 12), skyCloudMat);
        puff.position.set(px, py, pz);
        cl.add(puff);
      });
      scene.add(cl);
    });

    // Build 3D MapleStory Character & Calico Cat Companion on the Village Map (Same 1.0 Scale as Gallery!)
    const charRig = build3DCharacterRig(user, 1.0);
    charRig.characterGroup.position.set(charPosRef.current.x, 0.08, charPosRef.current.z);
    charRig.characterGroup.rotation.y = charPosRef.current.angle;
    scene.add(charRig.characterGroup);
    showSpeechBubbleRef.current = charRig.showSpeechBubble;

    // Build Obstacle Collision Boxes for All Village Houses, Extra City Buildings, Trees & River
    const obstacleBoxes: Array<{ minX: number; maxX: number; minZ: number; maxZ: number }> = [];
    const syncObstacles = () => {
      obstacleBoxes.length = 0;
      cottageEntries.forEach(({ artist }) => {
        const wx = toWorldX(artist.coordinates.x);
        const wz = toWorldZ(artist.coordinates.y);
        const rx = artist.isGrand || artist.isCafe || artist.isPlaza ? 0.85 : 0.68;
        const rz = artist.isGrand || artist.isCafe || artist.isPlaza ? 0.72 : 0.58;
        obstacleBoxes.push({ minX: wx - rx, maxX: wx + rx, minZ: wz - rz, maxZ: wz + rz });
      });
      extraBuildingObstacles.forEach((ob) => obstacleBoxes.push(ob));
      outerTrees.forEach(([tx, ty]) => {
        const wx = toRawWorldX(tx);
        const wz = toRawWorldZ(ty);
        obstacleBoxes.push({ minX: wx - 0.45, maxX: wx + 0.45, minZ: wz - 0.45, maxZ: wz + 0.45 });
      });
    };
    syncObstacles();

    const isPositionBlocked = (nx: number, nz: number, curX: number, curZ: number): boolean => {
      if (Math.hypot(nx - 39.0, nz + 24.0) < 9.2) {
        return true;
      }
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
      return false;
    };

    // Mouse Drag Camera Orbit on Village Map
    let isPointerDown = false;
    let prevMouse = { x: 0, y: 0 };
    const mapAreaEl = mapRef.current;

    const onMouseDown = (e: MouseEvent) => {
      if (e.button !== 0) return;
      if (
        document.activeElement instanceof HTMLElement &&
        ['INPUT', 'TEXTAREA', 'SELECT'].includes(document.activeElement.tagName)
      ) {
        document.activeElement.blur();
      }
      isPointerDown = true;
      dragDistRef.current = 0;
      prevMouse = { x: e.clientX, y: e.clientY };
    };

    const onMouseMove = (e: MouseEvent) => {
      if (!isPointerDown) return;
      const dx = e.clientX - prevMouse.x;
      const dy = e.clientY - prevMouse.y;
      dragDistRef.current += Math.hypot(dx, dy);
      prevMouse = { x: e.clientX, y: e.clientY };
      wmOrbitRef.current.yaw -= dx * 0.006;
      wmOrbitRef.current.pitch = Math.max(-0.65, Math.min(1.15, wmOrbitRef.current.pitch + dy * 0.0055));
    };

    const onMouseUp = () => {
      isPointerDown = false;
    };

    // Keyboard Movement, Spacebar Jump & Enter Chat Focus
    let jumpY = 0;
    let jumpVel = 0;

    const onKeyDown = (e: KeyboardEvent) => {
      const targetTag = (e.target as HTMLElement | null)?.tagName;
      const activeTag = document.activeElement?.tagName;
      if (
        (targetTag && ['INPUT', 'TEXTAREA', 'SELECT'].includes(targetTag)) ||
        (activeTag && ['INPUT', 'TEXTAREA', 'SELECT'].includes(activeTag))
      ) {
        return;
      }
      if (e.key === 'Enter') {
        if (activeTag && ['BUTTON', 'A'].includes(activeTag) && document.activeElement instanceof HTMLElement) {
          document.activeElement.blur();
        }
        e.preventDefault();
        keysPressedRef.current = {};
        chatInputRef.current?.focus();
        return;
      }
      if (e.code === 'Space' || e.key === ' ') {
        if (activeTag && ['BUTTON', 'A'].includes(activeTag) && document.activeElement instanceof HTMLElement) {
          document.activeElement.blur();
        }
        e.preventDefault();
        if (jumpY <= 0.001) {
          jumpVel = 3.8;
          playSfx('click');
        }
        return;
      }
      keysPressedRef.current[e.key.toLowerCase()] = true;
    };

    const onKeyUp = (e: KeyboardEvent) => {
      keysPressedRef.current[e.key.toLowerCase()] = false;
    };

    const onWindowBlur = () => {
      keysPressedRef.current = {};
    };

    mapAreaEl?.addEventListener('mousedown', onMouseDown);
    window.addEventListener('mousemove', onMouseMove);
    window.addEventListener('mouseup', onMouseUp);
    window.addEventListener('keydown', onKeyDown);
    window.addEventListener('keyup', onKeyUp);
    window.addEventListener('blur', onWindowBlur);

    // Floating Autumn Maple Leaves
    const mapleMat = new THREE.MeshBasicMaterial({ color: 0xea580c, side: THREE.DoubleSide });
    const mapleLeaves = Array.from({ length: 24 }).map((_, i) => {
      const m = new THREE.Mesh(new THREE.PlaneGeometry(0.16, 0.16), mapleMat);
      m.position.set(
        ((i * 4.3) % 44) - 22,
        2 + (i % 4),
        ((i * 3.1) % 34) - 17
      );
      scene.add(m);
      return m;
    });

    const handleResize = () => {
      const nw = container.clientWidth || 1200;
      const nh = container.clientHeight || 800;
      halfW = halfH * (nw / nh);
      camera.aspect = nw / nh;
      camera.updateProjectionMatrix();
      renderer.setSize(nw, nh);
      cottageEntries.forEach(({ group, artist }) => {
        group.position.set(toWorldX(artist.coordinates.x), 0.10, toWorldZ(artist.coordinates.y));
      });
      syncObstacles();
    };
    window.addEventListener('resize', handleResize);

    let animId = 0;
    let walkAnimTime = 0;
    const clock = new THREE.Clock();
    const projVec = new THREE.Vector3();

    const animateMap = () => {
      animId = requestAnimationFrame(animateMap);
      const dt = Math.min(clock.getDelta(), 0.05);
      const t = clock.getElapsedTime();

      // Jump physics
      if (jumpY > 0 || jumpVel > 0) {
        jumpY += jumpVel * dt;
        jumpVel -= 11.0 * dt;
        if (jumpY <= 0) {
          jumpY = 0;
          jumpVel = 0;
        }
      }
      const isAirborne = jumpY > 0.02;

      // Character WASD / Arrow movement relative to camera yaw
      const moveSpeed = 3.8 * dt;
      let inputFwd = 0;
      let inputRight = 0;
      const keys = keysPressedRef.current;
      if (keys['w'] || keys['arrowup']) inputFwd += 1;
      if (keys['s'] || keys['arrowdown']) inputFwd -= 1;
      if (keys['a'] || keys['arrowleft']) inputRight -= 1;
      if (keys['d'] || keys['arrowright']) inputRight += 1;

      const orbit = wmOrbitRef.current;
      const cPos = charPosRef.current;

      if (inputFwd !== 0 || inputRight !== 0) {
        const camFwdX = -Math.sin(orbit.yaw);
        const camFwdZ = -Math.cos(orbit.yaw);
        const camRightX = Math.cos(orbit.yaw);
        const camRightZ = -Math.sin(orbit.yaw);

        const moveDirX = camFwdX * inputFwd + camRightX * inputRight;
        const moveDirZ = camFwdZ * inputFwd + camRightZ * inputRight;
        const moveLen = Math.hypot(moveDirX, moveDirZ);

        if (moveLen > 0) {
          const ndx = moveDirX / moveLen;
          const ndz = moveDirZ / moveLen;
          const boundX = 27.5;
          const boundZ = 22.5;

          const candX = Math.max(-boundX, Math.min(boundX, cPos.x + ndx * moveSpeed));
          if (!isPositionBlocked(candX, cPos.z, cPos.x, cPos.z)) {
            cPos.x = candX;
          }
          const candZ = Math.max(-boundZ, Math.min(boundZ, cPos.z + ndz * moveSpeed));
          if (!isPositionBlocked(cPos.x, candZ, cPos.x, cPos.z)) {
            cPos.z = candZ;
          }

          const targetAngle = Math.atan2(ndx, ndz);
          let diff = targetAngle - cPos.angle;
          while (diff > Math.PI) diff -= Math.PI * 2;
          while (diff < -Math.PI) diff += Math.PI * 2;
          cPos.angle += diff * Math.min(1, dt * 14);

          walkAnimTime += dt * 11;
          const swing = Math.sin(walkAnimTime);
          charRig.leftArmGroup.rotation.x = isAirborne ? -0.72 : swing * 0.52;
          charRig.rightArmGroup.rotation.x = isAirborne ? 0.72 : -swing * 0.52;
          charRig.leftLegGroup.rotation.x = isAirborne ? 0.72 : -swing * 0.58;
          charRig.rightLegGroup.rotation.x = isAirborne ? -0.72 : swing * 0.58;
          charRig.girlBodyRoot.position.y = jumpY + (isAirborne ? 0 : Math.abs(Math.sin(walkAnimTime)) * 0.016);
          charRig.girlHeadGroup.rotation.z = swing * 0.03;

          charRig.catPaws[0].position.y = 0.018 + Math.max(0, Math.sin(walkAnimTime)) * 0.014;
          charRig.catPaws[1].position.y = 0.018 + Math.max(0, -Math.sin(walkAnimTime)) * 0.014;
          charRig.catPaws[2].position.y = 0.018 + Math.max(0, -Math.sin(walkAnimTime)) * 0.014;
          charRig.catPaws[3].position.y = 0.018 + Math.max(0, Math.sin(walkAnimTime)) * 0.014;
          charRig.catBodyRoot.position.y = jumpY * 0.85 + (isAirborne ? 0 : Math.abs(Math.sin(walkAnimTime + 0.8)) * 0.014);
          charRig.catTailPivot.rotation.z = Math.sin(walkAnimTime * 0.9) * 0.35;
        }
      } else {
        const settle = Math.min(1, dt * 12);
        charRig.leftArmGroup.rotation.x = isAirborne ? -0.72 : charRig.leftArmGroup.rotation.x * (1 - settle);
        charRig.rightArmGroup.rotation.x = isAirborne ? 0.72 : charRig.rightArmGroup.rotation.x * (1 - settle);
        charRig.leftLegGroup.rotation.x = isAirborne ? 0.72 : charRig.leftLegGroup.rotation.x * (1 - settle);
        charRig.rightLegGroup.rotation.x = isAirborne ? -0.72 : charRig.rightLegGroup.rotation.x * (1 - settle);
        charRig.girlHeadGroup.rotation.z *= 1 - settle;
        charRig.girlBodyRoot.position.y = jumpY + (isAirborne ? 0 : Math.sin(t * 2.2) * 0.004);
        charRig.catBodyRoot.position.y = jumpY * 0.85 + (isAirborne ? 0 : Math.sin(t * 2.6 + 1) * 0.003);
        charRig.catTailPivot.rotation.z = Math.sin(t * 4.5) * 0.28;
        charRig.catPaws.forEach((paw) => {
          paw.position.y = 0.018;
        });
      }

      charRig.leftArmGroup.rotation.z = 0.18;
      charRig.rightArmGroup.rotation.z = -0.18;
      const shadowScale = Math.max(0.55, 1 - jumpY * 0.85);
      charRig.shadowMesh.scale.set(shadowScale, shadowScale, 1);
      charRig.catShadow.scale.set(shadowScale, shadowScale, 1);

      charRig.characterGroup.position.x = cPos.x;
      charRig.characterGroup.position.z = cPos.z;
      charRig.characterGroup.rotation.y = cPos.angle;
      charRig.tagMesh.position.y = 0.72 + jumpY;
      charRig.tagMesh.rotation.y = orbit.yaw - cPos.angle;
      charRig.charSpeechBubbleMesh.position.y = 0.94 + jumpY;
      charRig.charSpeechBubbleMesh.rotation.y = orbit.yaw - cPos.angle;

      // Update 3rd-Person Perspective Camera Following Character (Just Like Gallery!)
      const upRatio = orbit.pitch < 0 ? Math.min(1, -orbit.pitch / 0.65) : 0;
      const camX = cPos.x + Math.sin(orbit.yaw) * orbit.distance * Math.cos(orbit.pitch);
      const camZNow = cPos.z + Math.cos(orbit.yaw) * orbit.distance * Math.cos(orbit.pitch);
      const camYNow =
        orbit.pitch < 0
          ? Math.max(0.28, 1.08 - upRatio * 0.55)
          : Math.min(38.0, 1.08 + Math.sin(orbit.pitch) * orbit.distance);
      const lookAtY = orbit.pitch < 0 ? 0.70 + upRatio * 2.2 : 0.70;
      camera.position.set(camX, camYNow, camZNow);
      camera.lookAt(cPos.x, lookAtY, cPos.z);

      // Sync Floating Cottage HTML Nametags with 3D Roof Positions
      cottageEntries.forEach(({ group, artist }) => {
        const domEl = cottageDomRefs.current[artist.id];
        if (!domEl) return;
        const roofH = artist.isGrand || artist.isCafe || artist.isPlaza ? 1.85 : 1.45;
        projVec.set(group.position.x, roofH, group.position.z);
        projVec.project(camera);
        if (projVec.z > 1.0 || projVec.z < -1.0) {
          domEl.style.display = 'none';
        } else {
          domEl.style.display = 'block';
          const sx = (projVec.x * 0.5 + 0.5) * 100;
          const sy = (-projVec.y * 0.5 + 0.5) * 100;
          domEl.style.left = `${sx}%`;
          domEl.style.top = `${sy}%`;
        }
      });

      animatedCrowns.forEach((cr, i) => {
        cr.rotation.z = Math.sin(t * 1.4 + i) * 0.03;
      });
      riverWaves.forEach((wMesh, i) => {
        wMesh.position.x += Math.sin(t * 1.8 + i) * 0.002;
      });
      mapleLeaves.forEach((leaf, i) => {
        leaf.position.y -= 0.015;
        leaf.position.x += Math.sin(t * 2 + i) * 0.01;
        leaf.rotation.z += 0.03;
        if (leaf.position.y < 0.05) leaf.position.y = 4.5;
      });
      renderer.render(scene, camera);
    };
    animateMap();

    return () => {
      cancelAnimationFrame(animId);
      charRig.disposeSpeechTimer();
      showSpeechBubbleRef.current = null;
      mapAreaEl?.removeEventListener('mousedown', onMouseDown);
      window.removeEventListener('mousemove', onMouseMove);
      window.removeEventListener('mouseup', onMouseUp);
      window.removeEventListener('keydown', onKeyDown);
      window.removeEventListener('keyup', onKeyUp);
      window.removeEventListener('blur', onWindowBlur);
      window.removeEventListener('resize', handleResize);
      cameraRef.current = null;
      renderer.dispose();
    };
  }, [filteredArtists, user, playSfx]);

  return (
    <div className="relative w-full h-[calc(100vh-64px)] overflow-hidden bg-[#d8ab6b] select-none">
      {/* Top Search & Zoom HUD */}
      <div className="absolute top-4 left-6 right-6 z-20 flex flex-wrap items-start justify-between gap-2.5 pointer-events-none">
        {/* Left: Zoom Controls */}
        <div className="pointer-events-auto bg-[#fffdf9]/95 backdrop-blur-md px-2.5 py-1.5 rounded-2xl shadow-md border border-[#dfd2be] flex items-center gap-1.5 text-xs font-bold text-[#543b24]">
          <button
            type="button"
            onClick={(e) => {
              e.stopPropagation();
              setMapZoom((z) => clampZoom(z - 0.12));
            }}
            className="w-7 h-7 rounded-xl bg-[#f3ead8] hover:bg-[#e5d5b5] flex items-center justify-center transition-colors"
            title="축소"
          >
            ➖
          </button>
          <span className="min-w-[42px] text-center font-mono text-[11px] text-stone-700">
            {Math.round(mapZoom * 100)}%
          </span>
          <button
            type="button"
            onClick={(e) => {
              e.stopPropagation();
              setMapZoom((z) => clampZoom(z + 0.12));
            }}
            className="w-7 h-7 rounded-xl bg-[#f3ead8] hover:bg-[#e5d5b5] flex items-center justify-center transition-colors"
            title="확대"
          >
            ➕
          </button>
          <div className="w-px h-4 bg-[#dfd2be] mx-0.5" />
          <button
            type="button"
            onClick={(e) => {
              e.stopPropagation();
              setMapZoom(0.62);
            }}
            className="px-2.5 py-1 rounded-xl bg-amber-600 hover:bg-amber-500 text-white text-[11px] transition-colors"
          >
            전체보기
          </button>
          <button
            type="button"
            onClick={(e) => {
              e.stopPropagation();
              setMapZoom(0.88);
            }}
            className="px-2 py-1 rounded-xl bg-stone-100 hover:bg-stone-200 text-stone-700 text-[11px] transition-colors"
          >
            기본
          </button>
        </div>

        {/* Right: Search Input + Random User Room Directly Underneath */}
        <div className="flex flex-col items-end gap-2 pointer-events-auto ml-auto">
          <div className="relative w-64 sm:w-72">
            <div className="bg-[#fffdf9]/95 backdrop-blur-md px-3.5 py-2 rounded-2xl shadow-md border border-[#dfd2be] flex items-center gap-2 w-full">
              <Search className="w-4 h-4 text-stone-400 flex-shrink-0" />
              <input
                type="text"
                placeholder="유저(닉네임) 또는 갤러리 검색..."
                value={searchTerm}
                onChange={(e) => setSearchTerm(e.target.value)}
                className="w-full text-xs bg-transparent outline-none text-stone-800"
              />
              {searchTerm && (
                <button
                  type="button"
                  onClick={() => setSearchTerm('')}
                  className="text-[11px] text-stone-400 hover:text-stone-700"
                >
                  ✕
                </button>
              )}
            </div>

            {searchTerm.trim() && (
              <div className="absolute top-full right-0 mt-1.5 w-72 max-h-64 overflow-y-auto bg-[#fffdf9]/98 backdrop-blur-md rounded-2xl shadow-xl border border-[#dfd2be] p-1.5 z-40 space-y-1 text-xs">
                {searchResults.length === 0 ? (
                  <div className="p-3 text-center text-stone-400">일치하는 유저나 갤러리가 없습니다.</div>
                ) : (
                  searchResults.map((res) => (
                    <button
                      key={res.id}
                      type="button"
                      onClick={(e) => {
                        e.stopPropagation();
                        handleEnterGallery(res);
                      }}
                      className="w-full flex items-center justify-between gap-2 px-3 py-2 rounded-xl hover:bg-[#f3ead8] text-left transition-colors"
                    >
                      <div className="min-w-0">
                        <div className="font-bold text-[#4a3525] truncate flex items-center gap-1.5">
                          <span>{res.isPlaza ? '⛲' : res.isCafe ? '☕' : res.isUserRoom ? '🏠' : res.isGrand ? '🏛️' : '🎨'}</span>
                          <span>{res.name}</span>
                          <span
                            className={`text-[9px] px-1.5 py-0.5 rounded-full font-bold ${
                              res.isPlaza
                                ? 'bg-sky-200 text-sky-900'
                                : res.isCafe
                                ? 'bg-amber-200 text-amber-900'
                                : res.isUserRoom
                                ? 'bg-emerald-100 text-emerald-800'
                                : 'bg-amber-100 text-amber-800'
                            }`}
                          >
                            {res.isPlaza ? '광장' : res.isCafe ? '카페' : res.isUserRoom ? '유저큐브' : '갤러리'}
                          </span>
                        </div>
                        <div className="text-[11px] text-[#8c735e] truncate">{res.buildingName}</div>
                      </div>
                      <span className="text-[10px] text-amber-700 font-semibold flex-shrink-0">입장 ➔</span>
                    </button>
                  ))
                )}
              </div>
            )}
          </div>

          <button
            type="button"
            onClick={(e) => {
              e.stopPropagation();
              handleEnterRandomUserRoom();
            }}
            className="w-64 sm:w-72 flex items-center justify-center gap-1.5 px-3.5 py-2 rounded-2xl bg-gradient-to-r from-emerald-600 to-teal-600 hover:from-emerald-500 hover:to-teal-500 text-white text-xs font-bold shadow-md transition-all active:scale-95"
          >
            <span>🎲</span>
            <span>랜덤 유저방 들어가기</span>
          </button>
        </div>
      </div>

      {/* Main 3D Map & Clickable Cottages Area */}
      <div
        ref={mapRef}
        onClick={handleMapClick}
        className="relative w-full h-full cursor-crosshair overflow-hidden"
      >
        {/* Three.js 3D Village Diorama Canvas */}
        <div ref={threeMapRef} className="absolute inset-0 pointer-events-none" />

        {/* Floating Wood Nametags & Clickable Hitboxes Aligned Over 3D Cottages */}
        <div className="relative w-full h-full pointer-events-none z-10">
          {filteredArtists.map((artist) => (
            <div
              key={artist.id}
              ref={(el) => {
                cottageDomRefs.current[artist.id] = el;
              }}
              style={{
                left: `${artist.coordinates.x}%`,
                top: `${artist.coordinates.y}%`,
                transform: 'translate(-50%, -60%)',
              }}
              className="absolute z-10 group pointer-events-auto cursor-pointer"
              onClick={(e) => {
                e.stopPropagation();
                if (dragDistRef.current > 5) return;
                handleEnterGallery(artist);
              }}
            >
              {/* Floating Wood/Grand/Cafe/Plaza/Cube Nametag Above 3D Cottage */}
              <div className={`absolute ${artist.isGrand || artist.isCafe || artist.isPlaza ? '-top-12' : '-top-8'} left-1/2 -translate-x-1/2 flex flex-col items-center whitespace-nowrap animate-float z-30`}>
                <div
                  className={`flex items-center gap-1 px-2.5 py-0.5 rounded-full shadow-md group-hover:scale-110 transition-all text-[10px] font-bold ${
                    artist.isPlaza
                      ? 'bg-gradient-to-r from-sky-800 via-indigo-800 to-sky-800 text-sky-50 border-2 border-sky-300'
                      : artist.isCafe
                      ? 'bg-gradient-to-r from-[#4a2c11] via-[#78350f] to-[#4a2c11] text-[#fef3c7] border-2 border-amber-400'
                      : artist.isGrand
                      ? 'bg-gradient-to-r from-[#5a3714] via-[#7c4f24] to-[#5a3714] text-[#fff9e6] border-2 border-amber-400'
                      : artist.isUserRoom
                      ? 'bg-gradient-to-r from-emerald-700 to-teal-700 text-white border border-emerald-300'
                      : 'bg-[#7c4f24] text-[#fff9e6] border border-[#543110] group-hover:bg-[#925d2b]'
                  }`}
                >
                  <span>{artist.isPlaza ? '⛲' : artist.isCafe ? '☕' : artist.isGrand ? '🏛️' : artist.isUserRoom ? '🏠' : '🏡'}</span>
                  <span>{artist.name}</span>
                  <span className="text-[#e0b987] text-[9px]">|</span>
                  <span className="text-white text-[10px]">{artist.buildingName}</span>
                  {artist.isPlaza && (
                    <span className="text-[8px] bg-sky-300 text-sky-950 px-1 rounded-full font-extrabold">
                      PLAZA
                    </span>
                  )}
                  {artist.isCafe && (
                    <span className="text-[8px] bg-amber-300 text-amber-950 px-1 rounded-full font-extrabold">
                      CAFE
                    </span>
                  )}
                  {artist.isGrand && (
                    <span className="text-[8px] bg-amber-400 text-amber-950 px-1 rounded-full font-extrabold">
                      GRAND
                    </span>
                  )}
                  {artist.isUserRoom && (
                    <span className="text-[8px] bg-emerald-300 text-emerald-950 px-1 rounded-full font-extrabold">
                      CUBE
                    </span>
                  )}
                  <span className="text-[9px] bg-black/30 px-1 py-0.2 rounded-full">
                    👁️{artist.visitorCount}
                  </span>
                </div>
                <div
                  className={`w-2 h-2 rotate-45 -mt-1 ${
                    artist.isPlaza
                      ? 'bg-sky-300 border-r border-b border-sky-700'
                      : artist.isCafe || artist.isGrand
                      ? 'bg-amber-400 border-r border-b border-amber-700'
                      : artist.isUserRoom
                      ? 'bg-emerald-700 border-r border-b border-emerald-950'
                      : 'bg-[#543110] border-r border-b border-black'
                  }`}
                ></div>
              </div>

              {/* Transparent 3D Cottage Click Hitbox (No Yellow Hover Ring) */}
              <div
                className={`${
                  artist.isGrand || artist.isCafe || artist.isPlaza ? 'w-24 h-24' : 'w-20 h-20'
                } rounded-2xl`}
              />
            </div>
          ))}
        </div>
      </div>

      {/* Bottom Center: Character Chat Input Bar on Village Roadmap */}
      <form
        onSubmit={handleChatSubmit}
        className="absolute bottom-6 left-1/2 -translate-x-1/2 z-30 flex items-center gap-2 bg-white/95 backdrop-blur-md px-3.5 py-2 rounded-2xl shadow-xl border border-stone-200 w-72 sm:w-96"
      >
        <span className="text-sm">💬</span>
        <input
          ref={chatInputRef}
          type="text"
          value={chatInput}
          onChange={(e) => setChatInput(e.target.value)}
          onKeyDown={(e) => {
            if (e.key === 'Escape') {
              e.preventDefault();
              e.stopPropagation();
              (e.currentTarget as HTMLInputElement).blur();
            } else if (e.key === 'Enter') {
              e.stopPropagation();
            }
          }}
          maxLength={40}
          placeholder="대화를 입력하면 캐릭터 위에 말풍선이 떠요 (Enter)..."
          className="flex-1 text-xs bg-transparent outline-none text-stone-800 placeholder-stone-400"
        />
        <button
          type="submit"
          className="px-3 py-1.5 rounded-xl bg-[#7c4f24] hover:bg-[#5e3a19] text-[#fff9e6] text-xs font-semibold transition-all active:scale-95"
        >
          말하기
        </button>
      </form>
    </div>
  );
};

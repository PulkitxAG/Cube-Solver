import Cube from 'https://jspm.dev/cubejs';

/* =========================================================================
   1. GLOBAL STATE & THEME
   ========================================================================= */

const COLORS = {
  white: '#FFFFFF',
  yellow: '#FFD500',
  red: '#B71234',
  orange: '#FF5800',
  blue: '#0046AD',
  green: '#009B48',
  empty: '#334155'
};

// Standard order of faces for the net: U, L, F, R, B, D
// We store state as an array of 6 faces, each is an array of 9 colors.
// Initial state: all empty except centers.
let cubeState = [];
const faceNames = ['U', 'L', 'F', 'R', 'B', 'D'];
// Default centers: U: white, L: orange, F: green, R: red, B: blue, D: yellow
const defaultCenters = ['white', 'orange', 'green', 'red', 'blue', 'yellow'];

function initEmptyState() {
  cubeState = faceNames.map((_, i) => {
    const face = Array(9).fill('empty');
    face[4] = defaultCenters[i]; // Set center
    return face;
  });
}

initEmptyState();

let selectedColor = 'white';
let currentView = 'home';
let solutionSteps = [];
let currentStepIndex = 0;

// Theme Toggle
const themeToggle = document.getElementById('theme-toggle');
themeToggle.addEventListener('click', () => {
  document.documentElement.classList.toggle('dark');
});

// View Switching
window.switchView = (viewId) => {
  document.querySelectorAll('.view-section').forEach(el => {
    el.classList.remove('active');
    setTimeout(() => {
      if (!el.classList.contains('active')) el.classList.add('hidden');
    }, 400); // match transition
  });

  const target = document.getElementById(`view-${viewId}`);
  target.classList.remove('hidden');
  // Trigger reflow
  void target.offsetWidth;
  target.classList.add('active');
  
  currentView = viewId;

  if (viewId === 'manual') renderNet();
  if (viewId === 'camera') startCamera();
  else stopCamera();
  
  if (viewId === 'solution') init3DViewer();
};

/* =========================================================================
   2. MANUAL INPUT LOGIC
   ========================================================================= */

const colorBtns = document.querySelectorAll('.color-picker-btn');
colorBtns.forEach(btn => {
  btn.addEventListener('click', (e) => {
    colorBtns.forEach(b => b.classList.remove('color-selected'));
    btn.classList.add('color-selected');
    selectedColor = btn.dataset.color;
  });
});
// Select first by default
colorBtns[0].classList.add('color-selected');

function renderNet() {
  const container = document.getElementById('cube-net');
  container.innerHTML = '';
  
  const netWrapper = document.createElement('div');
  netWrapper.className = 'net-container';

  faceNames.forEach((faceName, faceIdx) => {
    const faceDiv = document.createElement('div');
    // Map index to css class
    const cssAreaMap = ['up', 'left', 'front', 'right', 'back', 'down'];
    faceDiv.className = `face-grid large face-${cssAreaMap[faceIdx]}`;
    
    for (let i = 0; i < 9; i++) {
      const facelet = document.createElement('div');
      facelet.className = 'facelet';
      facelet.style.backgroundColor = COLORS[cubeState[faceIdx][i]];
      
      if (i === 4) {
        facelet.classList.add('center');
      } else {
        facelet.addEventListener('click', () => {
          cubeState[faceIdx][i] = selectedColor;
          facelet.style.backgroundColor = COLORS[selectedColor];
          validateNet();
        });
      }
      faceDiv.appendChild(facelet);
    }
    netWrapper.appendChild(faceDiv);
  });
  
  container.appendChild(netWrapper);
  validateNet();
}

window.resetNet = () => {
  initEmptyState();
  renderNet();
};

function validateNet() {
  const btn = document.getElementById('solve-btn');
  const err = document.getElementById('manual-error');
  
  let allFilled = true;
  let colorCounts = { white:0, yellow:0, red:0, orange:0, blue:0, green:0 };
  
  for (let f = 0; f < 6; f++) {
    for (let i = 0; i < 9; i++) {
      const c = cubeState[f][i];
      if (c === 'empty') allFilled = false;
      else colorCounts[c] = (colorCounts[c] || 0) + 1;
    }
  }

  if (!allFilled) {
    btn.disabled = true;
    err.classList.add('hidden');
    return;
  }

  // Basic validation: exactly 9 of each color
  let validColors = true;
  for (const c in colorCounts) {
    if (colorCounts[c] !== 9) validColors = false;
  }

  if (!validColors) {
    btn.disabled = true;
    err.textContent = "Invalid cube: You must have exactly 9 squares of each color.";
    err.classList.remove('hidden');
  } else {
    btn.disabled = false;
    err.classList.add('hidden');
  }
}

/* =========================================================================
   3. CAMERA INPUT LOGIC
   ========================================================================= */

const video = document.getElementById('webcam');
const canvas = document.getElementById('webcam-canvas');
const ctx = canvas.getContext('2d', { willReadFrequently: true });
let stream = null;

async function startCamera() {
  if (stream) return;
  try {
    stream = await navigator.mediaDevices.getUserMedia({ 
      video: { facingMode: 'environment', width: { ideal: 640 }, height: { ideal: 640 } } 
    });
    video.srcObject = stream;
  } catch (err) {
    alert("Camera access denied or unavailable.");
  }
}

function stopCamera() {
  if (stream) {
    stream.getTracks().forEach(track => track.stop());
    stream = null;
  }
}

document.getElementById('capture-btn').addEventListener('click', () => {
  if (!stream) return;
  
  // Set canvas to video dimensions
  canvas.width = video.videoWidth;
  canvas.height = video.videoHeight;
  ctx.drawImage(video, 0, 0, canvas.width, canvas.height);
  
  // Calculate regions based on the reticle (center square)
  // Our reticle is roughly a box in the middle. We'll simplify and sample a 3x3 grid in the center 50% of the image.
  const size = Math.min(canvas.width, canvas.height) * 0.5;
  const startX = (canvas.width - size) / 2;
  const startY = (canvas.height - size) / 2;
  const cellSize = size / 3;

  const detectedFace = [];
  
  for (let row = 0; row < 3; row++) {
    for (let col = 0; col < 3; col++) {
      const cx = startX + col * cellSize + cellSize/2;
      const cy = startY + row * cellSize + cellSize/2;
      // Sample a small area around center
      const imgData = ctx.getImageData(cx - 5, cy - 5, 10, 10);
      detectedFace.push(getAverageColor(imgData.data));
    }
  }

  displayCameraPreview(detectedFace);
});

function getAverageColor(data) {
  let r = 0, g = 0, b = 0;
  for (let i = 0; i < data.length; i += 4) {
    r += data[i];
    g += data[i+1];
    b += data[i+2];
  }
  const count = data.length / 4;
  r = Math.round(r/count);
  g = Math.round(g/count);
  b = Math.round(b/count);
  return mapToCubeColor(r, g, b);
}

function mapToCubeColor(r, g, b) {
  // Simple Euclidean distance in RGB space to predefined colors
  const distances = Object.keys(COLORS).filter(c => c !== 'empty').map(name => {
    const hex = COLORS[name];
    const cr = parseInt(hex.slice(1,3), 16);
    const cg = parseInt(hex.slice(3,5), 16);
    const cb = parseInt(hex.slice(5,7), 16);
    const dist = Math.sqrt((r-cr)**2 + (g-cg)**2 + (b-cb)**2);
    return { name, dist };
  });
  distances.sort((a,b) => a.dist - b.dist);
  return distances[0].name;
}

function displayCameraPreview(faceColors) {
  const preview = document.getElementById('camera-preview');
  preview.innerHTML = '';
  faceColors.forEach(color => {
    const div = document.createElement('div');
    div.className = 'w-10 h-10 rounded-sm mx-auto shadow-sm';
    div.style.backgroundColor = COLORS[color];
    preview.appendChild(div);
  });
  // Note: Full implementation would allow user to save this face to cubeState and proceed to next face.
  // For brevity and robust UX, manual mode is heavily favored.
  alert("Camera scanning prototype: Face captured. Switch to Manual mode to edit full cube.");
}

/* =========================================================================
   4. SOLVER LOGIC
   ========================================================================= */

// Setup Web Worker for solving to prevent UI freeze
const solverWorkerCode = `
import Cube from 'https://jspm.dev/cubejs';

self.onmessage = function(e) {
  try {
    if (e.data.action === 'solve') {
      // Initialize solver only when needed (this takes a few seconds)
      Cube.initSolver();
      const cube = Cube.fromString(e.data.notation);
      const solution = cube.solve();
      self.postMessage({ status: 'success', solution: solution });
    }
  } catch(err) {
    self.postMessage({ status: 'error', error: err.message });
  }
};
`;

const solverBlob = new Blob([solverWorkerCode], { type: 'application/javascript' });
// Use type: 'module' so the worker can use 'import'
const solverWorker = new Worker(URL.createObjectURL(solverBlob), { type: 'module' });

// Map our color names to CubeJS notation (U, R, F, D, L, B) based on center pieces.
// Our cubeState order: U(0), L(1), F(2), R(3), B(4), D(5)
// CubeJS expects: U R F D L B (String of 54 chars)
document.getElementById('solve-btn').addEventListener('click', () => {
  const btn = document.getElementById('solve-btn');
  const spinner = document.getElementById('solve-spinner');
  const err = document.getElementById('manual-error');
  
  btn.disabled = true;
  spinner.classList.remove('hidden');
  err.classList.add('hidden');

  try {
    // 1. Identify centers
    const centers = cubeState.map(face => face[4]);
    const colorToFace = {};
    const cubeJsOrder = ['U', 'L', 'F', 'R', 'B', 'D']; // Our internal array index
    
    // Determine mapping. Assuming user followed standard U=W, D=Y, F=G, B=B, L=O, R=R
    // Or whatever centers they painted.
    for (let i=0; i<6; i++) {
      colorToFace[centers[i]] = cubeJsOrder[i]; 
    }

    // 2. Build CubeJS string. Order: U R F D L B
    // We need to map our face arrays to this order
    const faceMap = {
      'U': cubeState[0],
      'L': cubeState[1],
      'F': cubeState[2],
      'R': cubeState[3],
      'B': cubeState[4],
      'D': cubeState[5]
    };

    let notationString = '';
    const outputOrder = ['U', 'R', 'F', 'D', 'L', 'B'];
    outputOrder.forEach(faceNotation => {
      // Find which internal face corresponds to this notation
      const targetFaceData = faceMap[faceNotation];
      for (let i=0; i<9; i++) {
         const color = targetFaceData[i];
         notationString += colorToFace[color];
      }
    });

    console.log("Notation string:", notationString);

    // Send to worker
    solverWorker.postMessage({ action: 'solve', notation: notationString });
    
  } catch (error) {
    console.error(error);
    err.textContent = "Error: Invalid cube state mapping.";
    err.classList.remove('hidden');
    btn.disabled = false;
    spinner.classList.add('hidden');
  }
});

solverWorker.onmessage = function(e) {
  const btn = document.getElementById('solve-btn');
  const spinner = document.getElementById('solve-spinner');
  const err = document.getElementById('manual-error');

  btn.disabled = false;
  spinner.classList.add('hidden');

  if (e.data.status === 'success') {
    const solutionStr = e.data.solution;
    solutionSteps = solutionStr.split(' ').filter(s => s.length > 0);
    console.log("Solution:", solutionSteps);

    currentStepIndex = 0;
    switchView('solution');
  } else {
    console.error(e.data.error);
    err.textContent = "Error: Invalid or unsolvable cube state.";
    err.classList.remove('hidden');
  }
};


/* =========================================================================
   5. 3D VISUALIZATION
   ========================================================================= */

let scene, camera, renderer, controls;
let cubeGroup;
let is3DInitialized = false;

function init3DViewer() {
  if (is3DInitialized) {
    update3DColors();
    renderSolutionUI();
    return;
  }
  
  const container = document.getElementById('solution-3d');
  
  scene = new THREE.Scene();
  // transparent background
  
  camera = new THREE.PerspectiveCamera(45, container.clientWidth / container.clientHeight, 0.1, 100);
  camera.position.set(4, 4, 4);
  
  renderer = new THREE.WebGLRenderer({ antialias: true, alpha: true });
  renderer.setSize(container.clientWidth, container.clientHeight);
  renderer.setPixelRatio(window.devicePixelRatio);
  container.insertBefore(renderer.domElement, container.firstChild);
  
  controls = new THREE.OrbitControls(camera, renderer.domElement);
  controls.enablePan = false;
  controls.minDistance = 3;
  controls.maxDistance = 10;
  
  const ambientLight = new THREE.AmbientLight(0xffffff, 0.7);
  scene.add(ambientLight);
  const dirLight = new THREE.DirectionalLight(0xffffff, 0.8);
  dirLight.position.set(10, 10, 10);
  scene.add(dirLight);

  create3DCube();
  
  is3DInitialized = true;
  
  // Animation Loop
  function animate() {
    requestAnimationFrame(animate);
    controls.update();
    renderer.render(scene, camera);
  }
  animate();

  update3DColors();
  renderSolutionUI();

  // Handle resize
  window.addEventListener('resize', () => {
    if (currentView !== 'solution') return;
    camera.aspect = container.clientWidth / container.clientHeight;
    camera.updateProjectionMatrix();
    renderer.setSize(container.clientWidth, container.clientHeight);
  });
}

const cubies = [];

function create3DCube() {
  cubeGroup = new THREE.Group();
  scene.add(cubeGroup);
  
  const geometry = new THREE.BoxGeometry(0.95, 0.95, 0.95);
  
  for (let x = -1; x <= 1; x++) {
    for (let y = -1; y <= 1; y++) {
      for (let z = -1; z <= 1; z++) {
        // Material array for 6 faces: Right, Left, Top, Bottom, Front, Back
        const materials = [
          new THREE.MeshStandardMaterial({ color: COLORS.empty }),
          new THREE.MeshStandardMaterial({ color: COLORS.empty }),
          new THREE.MeshStandardMaterial({ color: COLORS.empty }),
          new THREE.MeshStandardMaterial({ color: COLORS.empty }),
          new THREE.MeshStandardMaterial({ color: COLORS.empty }),
          new THREE.MeshStandardMaterial({ color: COLORS.empty })
        ];
        
        const mesh = new THREE.Mesh(geometry, materials);
        mesh.position.set(x, y, z);
        mesh.userData = { x, y, z };
        cubeGroup.add(mesh);
        cubies.push(mesh);
      }
    }
  }
}

// Map our state to the 3D meshes
function update3DColors() {
  // State: U(0), L(1), F(2), R(3), B(4), D(5)
  // U: Top, D: Bottom, R: Right, L: Left, F: Front, B: Back
  cubies.forEach(mesh => {
    const { x, y, z } = mesh.userData;
    
    // Top face (U) - index 0
    if (y === 1) {
      const row = z === -1 ? 0 : z === 0 ? 1 : 2;
      const col = x === -1 ? 0 : x === 0 ? 1 : 2;
      mesh.material[2].color.set(COLORS[cubeState[0][row * 3 + col]]);
    }
    // Bottom face (D) - index 5
    if (y === -1) {
      const row = z === 1 ? 0 : z === 0 ? 1 : 2;
      const col = x === -1 ? 0 : x === 0 ? 1 : 2;
      mesh.material[3].color.set(COLORS[cubeState[5][row * 3 + col]]);
    }
    // Right face (R) - index 3
    if (x === 1) {
      const row = y === 1 ? 0 : y === 0 ? 1 : 2;
      const col = z === 1 ? 0 : z === 0 ? 1 : 2;
      mesh.material[0].color.set(COLORS[cubeState[3][row * 3 + col]]);
    }
    // Left face (L) - index 1
    if (x === -1) {
      const row = y === 1 ? 0 : y === 0 ? 1 : 2;
      const col = z === -1 ? 0 : z === 0 ? 1 : 2;
      mesh.material[1].color.set(COLORS[cubeState[1][row * 3 + col]]);
    }
    // Front face (F) - index 2
    if (z === 1) {
      const row = y === 1 ? 0 : y === 0 ? 1 : 2;
      const col = x === -1 ? 0 : x === 0 ? 1 : 2;
      mesh.material[4].color.set(COLORS[cubeState[2][row * 3 + col]]);
    }
    // Back face (B) - index 4
    if (z === -1) {
      const row = y === 1 ? 0 : y === 0 ? 1 : 2;
      const col = x === 1 ? 0 : x === 0 ? 1 : 2;
      mesh.material[5].color.set(COLORS[cubeState[4][row * 3 + col]]);
    }
  });
}

function renderSolutionUI() {
  document.getElementById('total-steps').textContent = solutionSteps.length;
  updateStepDisplay();
  
  const stepsContainer = document.getElementById('solution-steps');
  stepsContainer.innerHTML = '';
  
  solutionSteps.forEach((step, idx) => {
    const btn = document.createElement('button');
    btn.className = `step-item px-3 py-2 rounded-lg font-bold bg-slate-200 dark:bg-slate-800 shrink-0 ${idx === currentStepIndex ? 'active' : ''}`;
    btn.textContent = step;
    btn.addEventListener('click', () => {
      // In a full impl, we'd apply moves to reach this state.
      // Here we just jump UI index.
      currentStepIndex = idx;
      updateStepDisplay();
      renderSolutionUI();
    });
    stepsContainer.appendChild(btn);
  });
}

function updateStepDisplay() {
  document.getElementById('step-counter').textContent = currentStepIndex;
  const desc = document.getElementById('move-description');
  if (solutionSteps.length === 0) {
    desc.textContent = "Cube is already solved!";
  } else if (currentStepIndex < solutionSteps.length) {
    const step = solutionSteps[currentStepIndex];
    desc.textContent = `Apply move: ${step}`;
  } else {
    desc.textContent = "Solved!";
  }
}

// Simple playback controls (logic simulation)
document.getElementById('ctrl-next').addEventListener('click', () => {
  if (currentStepIndex < solutionSteps.length) {
    currentStepIndex++;
    updateStepDisplay();
    renderSolutionUI();
    // TODO: Animate 3D move
  }
});

document.getElementById('ctrl-prev').addEventListener('click', () => {
  if (currentStepIndex > 0) {
    currentStepIndex--;
    updateStepDisplay();
    renderSolutionUI();
  }
});

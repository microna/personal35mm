//Import the THREE.js library
import * as THREE from "https://esm.sh/three@0.129.0";
import { OrbitControls } from "https://esm.sh/three@0.129.0/examples/jsm/controls/OrbitControls";
import { GLTFLoader } from "https://esm.sh/three@0.129.0/examples/jsm/loaders/GLTFLoader";
import { RoomEnvironment } from "https://esm.sh/three@0.129.0/examples/jsm/environments/RoomEnvironment";

//Create a Three.JS Scene
const scene = new THREE.Scene();
//create a new camera with positions and angles
const camera = new THREE.PerspectiveCamera(
  75,
  window.innerWidth / window.innerHeight,
  0.1,
  1000
);

//Keep track of the mouse position, so we can make the eye move
let mouseX = window.innerWidth / 2;
let mouseY = window.innerHeight / 2;

//Keep the 3D object on a global variable so we can access it later
let object;

//OrbitControls allow the camera to move around the scene
let controls;

// Radius of the model's bounding sphere, used to fit the camera to the container
let fitRadius;

//Set which object to render
let objToRender = "camera_kiev-4am__helios";

// Phones and tablets get 1K textures (≈0.8 MB, light on GPU memory);
// desktops get 2K. The original 4K PNGs (33 MB) crashed mobile WebGL.
const isTouch = window.matchMedia("(pointer: coarse)").matches;
const isSmall = isTouch || window.innerWidth < 768;
const sceneFile = isSmall ? "scene-1k.gltf" : "scene-2k.gltf";

//Instantiate a loader for the .gltf file
const loader = new GLTFLoader();

// Only download the model when its section is about to scroll into view
const containerEl = document.getElementById("container3D");
let loadStarted = false;
new IntersectionObserver(
  (entries, obs) => {
    if (loadStarted || !entries.some((e) => e.isIntersecting)) return;
    loadStarted = true;
    obs.disconnect();
    loadModel();
  },
  { rootMargin: "800px 0px" }
).observe(containerEl);

//Load the file
function loadModel() {
loader.load(
  `./model/${objToRender}/${sceneFile}`,
  function (gltf) {
    //If the file is loaded, add it to the scene
    object = gltf.scene;

    // Center the model on the origin so it orbits around its own middle
    const box = new THREE.Box3().setFromObject(object);
    object.position.sub(box.getCenter(new THREE.Vector3()));
    fitRadius = box.getBoundingSphere(new THREE.Sphere()).radius;

    // Apply smoothing to the model and its materials
    object.traverse(function (child) {
      if (child.isMesh) {
        // Smooth the geometry
        child.geometry.computeVertexNormals();

        // Enhance materials for smoother appearance
        if (child.material) {
          // Set material properties for smoother look
          child.material.flatShading = false;
          child.material.needsUpdate = true;

          if (child.material.isMeshStandardMaterial) {
            child.material.envMapIntensity = 1.0;
          }
        }
      }
    });

    scene.add(object);
    frameModel();
  },
  function (xhr) {
    // loading progress — intentionally silent
  },
  function (error) {
    //If there is an error, log it
    console.error(error);
  }
);
}

//Instantiate a new renderer and set its size
const renderer = new THREE.WebGLRenderer({
  alpha: true,
  antialias: !isSmall, // MSAA is costly on phone GPUs at high pixel ratios
  powerPreference: isSmall ? "default" : "high-performance",
});

// Cap pixel ratio: phones report 3, which renders 9× the pixels for no visible gain
renderer.setPixelRatio(Math.min(window.devicePixelRatio, isSmall ? 1.5 : 2));
renderer.setSize(window.innerWidth, window.innerHeight);

// Enable physically correct lighting and shadows
renderer.physicallyCorrectLights = true;
renderer.toneMapping = THREE.ACESFilmicToneMapping;
renderer.toneMappingExposure = 1.35;
renderer.outputEncoding = THREE.sRGBEncoding;

// Soft studio surroundings for the metal and chrome to reflect — this is what
// makes the body read as natural daylight instead of dark, flat metal
const pmrem = new THREE.PMREMGenerator(renderer);
scene.environment = pmrem.fromScene(new RoomEnvironment(), 0.04).texture;
pmrem.dispose();

//Add the renderer to the DOM
document.getElementById("container3D").appendChild(renderer.domElement);

let lastW = 0, lastH = 0;

// Function to handle responsive adjustments
function handleResize() {
  // Get the current dimensions of the container
  const container = document.getElementById("container3D");
  const width = container.clientWidth;
  const height = container.clientHeight;
  if (!width || !height) return;
  // Skip no-op resizes (mobile address bar show/hide fires resize constantly)
  if (width === lastW && height === lastH) return;
  lastW = width;
  lastH = height;

  // Update camera aspect ratio
  camera.aspect = width / height;
  camera.updateProjectionMatrix();

  // Update renderer size to match container
  renderer.setSize(width, height);

  frameModel();
}

// Move the camera so the model's bounding sphere fits the container on both axes
function frameModel() {
  if (!fitRadius) return;
  const vFov = THREE.MathUtils.degToRad(camera.fov);
  const hFov = 2 * Math.atan(Math.tan(vFov / 2) * camera.aspect);
  const distance = fitRadius / Math.sin(Math.min(vFov, hFov) / 2);
  if (camera.position.lengthSq() === 0) camera.position.set(0, 0, 1);
  camera.position.setLength(distance);
}

// Initial setup
handleResize();

// Key light — soft daylight from upper-right, casts shadows
const keyLight = new THREE.DirectionalLight(0xfffaf2, 1.6);
keyLight.position.set(4, 6, 4);
scene.add(keyLight);

// Fill light — neutral, from the left, lifts the shadow side
const fillLight = new THREE.DirectionalLight(0xffffff, 0.8);
fillLight.position.set(-4, 2, 2);
scene.add(fillLight);

// Rim light — from behind to outline the camera body and create depth
const rimLight = new THREE.DirectionalLight(0xffffff, 0.9);
rimLight.position.set(-2, 4, -5);
scene.add(rimLight);

// Hemisphere — bright sky above, soft neutral bounce from below
const hemiLight = new THREE.HemisphereLight(0xffffff, 0x8a877e, 0.6);
scene.add(hemiLight);

//This adds controls to the camera, so we can rotate / zoom it with the mouse
// Enable OrbitControls for all models
controls = new OrbitControls(camera, renderer.domElement);
controls.enableDamping = true; // Add smooth damping effect
controls.dampingFactor = 0.05;
controls.enableZoom = false; // Disable zooming
controls.enablePan = true; // Allow panning
controls.autoRotate = true; // Enable auto-rotation
controls.autoRotateSpeed = 1.0; // Set a slow rotation speed (default is 2.0)

// On touch screens, dragging the model would trap the finger and stop the page
// from scrolling (the model fills half the screen). Keep it auto-rotating only.
if (isTouch) {
  controls.enabled = false;
  renderer.domElement.style.touchAction = "auto";
}

// Don't render while the section is off screen — saves battery and keeps scrolling smooth
let inView = false;
new IntersectionObserver((entries) => {
  inView = entries.some((e) => e.isIntersecting);
}).observe(containerEl);

//Render the scene
function animate() {
  requestAnimationFrame(animate);
  if (!inView || !object) return;
  //Here we could add some code to update the scene, adding some automatic movement

  //Make the eye move
  if (object && objToRender === "eye") {
    //I've played with the constants here until it looked good
    object.rotation.y = -3 + (mouseX / window.innerWidth) * 3;
    object.rotation.x = -1.2 + (mouseY * 2.5) / window.innerHeight;
  }

  // Update controls in each frame
  controls.update(); // This will handle the auto-rotation

  renderer.render(scene, camera);
}

// Debounced resize so Locomotive Scroll's internal recalculations don't spam repaints
let resizeTimer;
window.addEventListener("resize", () => {
  clearTimeout(resizeTimer);
  resizeTimer = setTimeout(handleResize, 150);
});
window.addEventListener("orientationchange", handleResize);
// Container size can change without a window resize (layout shifts, fonts, scroll libs)
new ResizeObserver(handleResize).observe(document.getElementById("container3D"));

//add mouse position listener, so we can make the eye move
document.onmousemove = (e) => {
  mouseX = e.clientX;
  mouseY = e.clientY;
};

//Start the 3D rendering
animate();
